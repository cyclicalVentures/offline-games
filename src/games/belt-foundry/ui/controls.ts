import {
  MODULES,
  REASONS,
  targetsOn,
  aimProblem,
  isProtected,
  type ModuleDef,
  type OwnShipView,
  type View,
  type Command,
  type Stance,
} from '../shared';
import { button, esc } from './icons';
import { bounds } from './scene';
import { piece } from './presentation';
import { tile } from './tiles';
import { tabs } from './widgets';

/** Only use the local seat projection, including the host-computed broken status. */
export function helm(ship: OwnShipView) {
  const modules = Object.entries(ship.modules);
  const def = (type: keyof typeof MODULES): ModuleDef => MODULES[type];
  const controls = modules.filter(([, m]) => def(m.type).group === 'core' && def(m.type).sight);
  const intact = controls.filter(([, m]) => m.built && m.status !== 'broken' && m.status !== 'removing');
  const recovery = controls.find(([, m]) => !m.built || m.status === 'broken')?.[1].site;
  const active = intact.filter(([, m]) => m.on && (m.energy?.stored ?? 0) > 0);
  const building = ship.activity === 'underConstruction';
  const disabled = building || !active.length || ship.activity === 'noCommand';
  const station = !modules.some(([, m]) => def(m.type).thrust && m.built && m.on);
  const offline = intact.find(([, m]) => !m.on);
  const guns = modules.some(([, m]) => {
    const w = def(m.type).weapon;
    return w && w.kind !== 'interceptor' && m.built;
  });
  const state = building
    ? 'Building'
    : disabled
      ? !intact.length
        ? 'Derelict'
        : offline
          ? 'Command off'
          : 'No command power'
      : station
        ? 'Station'
        : '';
  const reason = building
    ? 'Finish construction to launch.'
    : disabled
      ? !intact.length
        ? 'Dock another ship with parts, or mine within reach. Bots keep working.'
        : offline
          ? 'Switch a command module back on.'
          : 'Check bot access and energy priority.'
      : station
        ? 'Stationary · Use a working thruster to move.'
        : '';
  return {
    state,
    reason,
    flight: !disabled && !station,
    disabled,
    guns,
    offline: offline?.[0],
    recovery,
    active: active.length,
    total: controls.length,
  };
}

export function stances(s: OwnShipView) {
  return (
    tabs(
      'stance',
      { attack: 'Auto', defend: 'Defend', hold: 'Hold' } satisfies Record<Stance, string>,
      s.stance,
    ) +
    '<small>' +
    {
      attack: 'Auto engages nearby rivals.',
      defend: 'Defend returns fire.',
      hold: 'Hold stops firing and clears the target.',
    }[s.stance] +
    '</small>'
  );
}

export class Contact {
  private selected?: { id: number; type: string };
  constructor(
    readonly target: number,
    private sighting: number,
    private source: number,
  ) {}
  visible(view: View, source: number) {
    const t = view.ships[this.target];
    return this.source === source && t && !t.own && t.sighting === this.sighting;
  }
  pick(view: View, id: number) {
    const m = view.ships[this.target]?.modules[id];
    this.selected = m && targetsOn(view, this.target).includes(id) ? { id, type: m.type } : undefined;
  }
  sync(view: View, source: number) {
    if (!this.visible(view, source)) {
      this.selected = undefined;
      return false;
    }
    const m = this.selected;
    if (
      m &&
      (!targetsOn(view, this.target).includes(m.id) || view.ships[this.target].modules[m.id].type !== m.type)
    )
      this.selected = undefined;
    return true;
  }
  review(view: View, source: number) {
    const s = view.ships[source];
    if (!this.sync(view, source) || !s?.own) return { problem: 'Contact lost.' };
    const module = this.selected?.id;
    if (module === undefined)
      return {
        problem: targetsOn(view, this.target).length ? 'Pick a visible module.' : 'No visible modules.',
      };
    const problem = aimProblem(view, this.target, module);
    if (problem)
      return {
        problem:
          problem === 'protected'
            ? 'Inside a protected zone.'
            : problem === 'truce'
              ? 'Rival has a truce.'
              : REASONS[problem],
      };
    const h = helm(s);
    if (h.disabled) return { problem: h.reason };
    if (view.corps[view.seat].truce !== null) return { problem: 'Your corporation has a truce.' };
    if (isProtected(view.map, s)) return { problem: 'Leave the protected zone to engage.' };
    if (!h.guns) return { problem: REASONS.noWeapon };
    const order: Command = { type: 'attack', target: this.target, ships: [source], module };
    return { order, problem: '' };
  }
  panel(view: View, source: number, busy: boolean) {
    const { order, problem } = this.review(view, source);
    const t = view.ships[this.target];
    if (!this.visible(view, source) || !t || t.own)
      return { body: 'Contact lost.', footer: button('fleet', 'Fleet') };
    const modules = targetsOn(view, this.target).map((id) => ({
      id,
      m: t.modules[id],
      cell: piece(t.modules[id]),
    }));
    const pilot = view.ships[source];
    const current = pilot.own ? pilot.route[0] : undefined;
    const marked = current?.kind === 'attack' && current.target === this.target ? current.module : undefined;
    const chosen = modules.find((p) => p.id === this.selected?.id);
    const box = bounds(modules.map((m) => m.cell));
    const scale = Math.max(44, Math.min(64, Math.floor(376 / box.w)));
    const cells = modules
      .map(({ id, m, cell: c }) => {
        const w = c.w * scale,
          h = c.h * scale;
        const label =
          MODULES[m.type].name + ' · ' + m.health + '%' + (marked === id ? ' · Current target' : '');
        return `<button class="module-target ${marked === id ? 'marked' : ''} ${id === chosen?.id ? 'active' : ''}" aria-label="${esc(label)}" aria-pressed="${id === chosen?.id}" data-do="aim:${id}" style="left:${(c.x - box.x) * scale}px;top:${(c.y - box.y) * scale}px;width:${w}px;height:${h}px"><svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${tile(c.glyph, 0, 0, w, h, c.turn)}</svg></button>`;
      })
      .join('');
    return {
      body: `<div class="row"><h3>${esc(t.name)}</h3><small>${esc(view.corps[t.owner].name)}</small></div>
    <div class="target-chart" data-key="contact-${this.target}-${this.sighting}"><div style="position:relative;width:${box.w * scale}px;height:${box.h * scale}px">${cells}</div></div>`,
      footer:
        `<div class="aim-note" role="status">${chosen ? '<b>' + esc(MODULES[chosen.m.type].name) + ' · ' + chosen.m.health + '%</b><br>' : ''}${esc(problem || 'From ' + view.ships[source].name)}</div>` +
        button('attack', 'Attack module', undefined, 'hot', busy || !order),
    };
  }
}
