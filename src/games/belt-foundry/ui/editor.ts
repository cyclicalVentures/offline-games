import {
  CELL,
  GRID_MIN,
  GRID_MAX,
  MODULES,
  MODULE_TYPES,
  bomOf,
  boundsOf,
  boxOf,
  GROUP_NAMES,
  materialsFor,
  type Pose,
  type ModuleType,
  type OwnShipView,
  type Command,
  type View,
  type Placed,
} from '../shared';
import {
  Plan,
  intended,
  recoverable,
  rotated,
  validate,
  mark,
  suggested,
  placed,
  type Kind,
  type Piece,
} from './plan';
import { skinFor, underbody, rim, doors } from './hull-skin';
import { Camera, clamp } from './gestures';
import { brush, dragGrid } from './manipulate';
import { surface, room, outline, readout } from './cutaway';
import { brass, coral, box, line, mint, frost, stamp, stockKinds, badge, lettering, deckFont } from './atlas';
import { button, tool, esc, icon, type Icon } from './icons';
import { botText, contents } from './presentation';
import { paint } from './dom';
import { bill } from './parts';

export function category(t: ModuleType) {
  return GROUP_NAMES[MODULES[t].group];
}
const groups: Record<string, Icon> = {
  Structure: 'layers',
  Command: 'ship',
  Bots: 'bot',
  Power: 'power',
  Propulsion: 'move',
  Mining: 'mine',
  Industry: 'build',
  Storage: 'cargo',
  Combat: 'shield',
  Megaproject: 'project',
};
const parts = MODULE_TYPES;
const thumbnails = new Map<ModuleType, string>();
export function thumbnail(t: ModuleType) {
  if (typeof document === 'undefined') return '';
  let url = thumbnails.get(t);
  if (!url) {
    const img = document.createElement('canvas');
    img.width = img.height = 96;
    const { w, h } = MODULES[t],
      a = 94 / Math.max(w, h);
    img.getContext('2d')!.drawImage(stamp(t, a), 48 - (a * w) / 2, 48 - (a * h) / 2, a * w, a * h);
    thumbnails.set(t, (url = img.toDataURL()));
  }
  return `<img width="42" height="42" draggable="false" alt="" src="${url}">`;
}
export function facts(t: ModuleType) {
  const d = MODULES[t];
  const lines = [
    d.w + ' × ' + d.h + ' cells',
    d.mass + ' mass',
    d.bots && d.bots + ' bots',
    d.storage && d.storage.slots * d.storage.size + ' storage',
    d.reactor && d.reactor.output + ' energy/s',
    d.energy && d.energy.use + ' energy/s · ' + d.energy.store + ' capacity',
    d.posts && d.posts.length + (d.posts.length === 1 ? ' operator' : ' operators'),
    d.thrust && d.thrust.main + ' thrust',
    d.drill && d.drill.range / CELL + ' cells reach',
    d.sight && d.sight / CELL + ' cells sight',
    d.weapon && d.weapon.range / CELL + ' cells range',
    d.weapon?.steel && d.weapon.steel + ' steel per shot',
  ];
  return `<div class="line">${thumbnail(t)}<b>${lines.filter(Boolean).join(' · ')}</b></div><p>${esc(botText(d.about))}</p>`;
}

export function initial(kind: Kind, s: OwnShipView): Piece[] {
  if (kind === 'refit') return intended(s);
  return [
    { type: 'command', x: 0, y: -2, rot: 0 },
    { type: 'quarters', x: -3, y: -2, rot: 0 },
    { type: 'storage', x: -3, y: 0, rot: 0 },
    { type: 'reactor', x: 0, y: 0, rot: 0 },
    { type: 'airlock', x: -1, y: 2, rot: 1 },
    ...(kind === 'ship' ? [{ type: 'thruster' as const, x: -5, y: 0, rot: 2 as const }] : []),
  ];
}
export class Editor {
  readonly cam = new Camera();
  readonly plan: Plan;

  private canvas: HTMLCanvasElement;
  private preview?: Piece[];
  private hover?: Piece;
  private tip = '';
  private choice?: Piece;
  private opened = '';
  private treeKey = '';
  private observer: ResizeObserver;
  private controller = new AbortController();
  private folded = false;
  info?: ModuleType;
  ghost?: Piece;
  pan = false;
  get pieces() {
    return this.plan.pieces;
  }
  get current() {
    return this.ghost ?? this.choice;
  }
  get ship() {
    return this.view.ships[this.id] as OwnShipView;
  }
  constructor(
    private el: HTMLElement,
    private view: View,
    readonly id: number,
    readonly kind: Kind,
    private practice: boolean,
    private preferred?: Placed,
  ) {
    this.plan = new Plan(view, id, kind, initial(kind, this.ship));
    this.plan.name ||= kind === 'ship' ? 'Courier' : kind === 'station' ? 'Foundry' : this.ship.name;
    el.innerHTML = `<div class="drydock"><header></header><aside class="tree"></aside><div class="drawing"><canvas tabindex="0" data-surface="builder" aria-label="Edit Ship. Drag rooms to move them or drag a part here."></canvas><output></output></div><footer></footer></div>`;
    this.canvas = el.querySelector('canvas')!;
    const aside = el.querySelector<HTMLElement>('aside')!;
    dragGrid(this.canvas, aside, this.cam, this, this.controller.signal);
    this.observer = new ResizeObserver(() => this.camera());
    this.observer.observe(this.canvas);
    if (preferred) this.opened = category(preferred.type);
    this.refresh(view);
    this.fit();
    if (preferred) this.pickPart(preferred.type, false);
  }
  close() {
    this.observer.disconnect();
    this.controller.abort();
    this.el.replaceChildren();
  }
  fit() {
    const { cam } = this;
    surface(this.canvas, cam);
    const { x, y, w, h } = boundsOf([...this.pieces, ...(this.ghost ? [this.ghost] : [])]);
    cam.min = 3;
    cam.max = 144;
    cam.scale = clamp(Math.min((cam.width - 24) / (w + 2), (cam.height - 32) / (h + 1.7)), 3, 82);
    cam.center = { x: x + w / 2, y: y + h / 2 + 0.3 };
    this.camera();
  }
  get issue() {
    const { plan, ship: s } = this;
    if (plan.stale(s)) return 'Hull changed. Reset the draft to get current rooms.';
    if (!s.still && this.kind === 'refit') return 'Stop this ship to apply changes.';
    const invalid = validate(this.pieces, this.kind).problem;
    if (invalid) return invalid;
    const { move } = plan.change;
    for (const m of move) if (this.lock(m)) return this.lock(m);
    return '';
  }
  command(location?: Pose): Command | undefined {
    if (this.issue || this.ghost) return;
    if (this.kind !== 'refit')
      return (
        location && {
          type: 'buildShip',
          near: this.id,
          ...location,
          blueprint: { name: this.plan.name, modules: this.pieces.map(placed) },
        }
      );
    return {
      type: 'refit',
      ship: this.id,
      modules: this.pieces.map((m) => ({ ...placed(m), id: m.id ?? null })),
    };
  }
  lock(m: Piece) {
    const part = m.id === undefined ? undefined : this.ship.modules[m.id];
    return part && part.health < 100
      ? 'Repair to 100% before moving or rotating. Bots repair with replacement parts.'
      : '';
  }
  show(next?: Piece[], focus?: Piece, note = '') {
    this.preview = next;
    this.hover = focus;
    this.tip = note;
    this.camera();
  }
  commit(next: Piece[], focus?: Piece, keepBrush = false) {
    if (keepBrush && next.length === this.pieces.length) {
      this.show(undefined, undefined, 'Paint empty cells along the hull.');
      return;
    }
    this.plan.edit(next);
    this.choice = focus;
    if (!keepBrush) this.ghost = undefined;
    this.show();
    this.refresh(this.view);
  }
  choose(p?: Piece) {
    this.ghost = undefined;
    this.choice = p;
    this.pan = false;
    this.show();
    this.refresh(this.view);
  }
  pickPart(t: ModuleType, drag: boolean) {
    const piece = suggested(t, this.pieces, this.preferred?.type === t ? this.preferred : undefined);
    if (!drag) {
      this.choice = undefined;
      this.pan = false;
      this.ghost = piece;
      this.show();
      this.refresh(this.view);
      const p = this.cam.project(piece);
      if (
        p.x < 10 ||
        p.y < 10 ||
        p.x + boxOf(piece).w * this.cam.scale > this.cam.width ||
        p.y + boxOf(piece).h * this.cam.scale > this.cam.height
      )
        this.fit();
    }
    return piece;
  }
  act(key: string, arg: string) {
    const m = this.current;
    switch (key) {
      case 'fold':
        this.folded = !this.folded;
        break;
      case 'category':
        this.opened = this.opened === arg ? '' : arg;
        break;
      case 'part':
        this.pickPart(arg as ModuleType, false);
        break;
      case 'pan':
        this.pan = !this.pan;
        this.ghost = this.choice = undefined;
        break;
      case 'clearTool':
        this.choose();
        break;
      case 'rotate':
        if (m) {
          if (this.lock(m)) {
            this.show(undefined, m, this.lock(m));
            return;
          }
          const next = rotated(m);
          if (this.ghost) this.ghost = next;
          else
            this.commit(
              this.pieces.map((p) => (p === m ? next : p)),
              next,
            );
        }
        break;
      case 'erase':
        if (this.choice) this.commit(this.pieces.filter((p) => p !== this.choice));
        break;
      case 'place':
        if (this.ghost) this.commit([...this.pieces, this.ghost], this.ghost);
        break;
      case 'undo':
      case 'redo':
        this.plan.history(key === 'undo');
        this.choose();
        break;
      case 'resetPlan':
        this.plan.discard();
        this.plan.pieces = initial(this.kind, this.ship);
        this.plan.original = this.kind === 'refit' ? this.pieces : [];
        this.plan.undo.length = this.plan.redo.length = 0;
        this.plan.saved = '';
        this.choose();
        this.fit();
        break;
      case 'fitGrid':
        this.fit();
        break;
      case 'inGrid':
      case 'outGrid':
        this.cam.zoom(key === 'inGrid' ? 1.35 : 1 / 1.35);
        break;
    }
    this.refresh(this.view);
    if (key === 'category')
      this.el.querySelector(`[data-do="category:${arg}"]`)?.scrollIntoView({ block: 'start' });
  }
  panel(t?: ModuleType) {
    const { view, plan } = this;
    const data = t ? bomOf(t, view.project) : plan.cost(view);
    const d = validate(this.pieces, this.kind).report;
    const { move, remove } = plan.change;
    return (
      (t
        ? facts(t)
        : `<h3>${esc(plan.name)}</h3>
      <div>${d.mass} mass · ${d.bots} bots · ${d.storage} storage · ${d.output} energy/s</div>
      <p>${move.length} moved at no cost · ${remove.length} removed.</p>
      ${remove.length ? `<p>Parts recovered · ${this.returns}<br>Parts and stock that won’t fit float beside the hull.</p>` : ''}
      `) +
      bill(view, this.id, data, this.practice) +
      (t ? '' : button('resetPlan', 'Reset draft', 'clear', 'danger'))
    );
  }
  get returns() {
    return contents(recoverable(this.ship, this.view.project, this.plan.change.remove));
  }
  get missing() {
    return materialsFor(this.view, this.id, this.plan.cost(this.view)).reduce((sum, r) => sum + r.missing, 0);
  }
  refresh(view: View, busy = false) {
    this.view = view;
    const { plan, ghost, current: m } = this,
      delta = plan.change;
    const changed = !!(delta.move.length || delta.add.length || delta.remove.length);
    const issue = this.issue;
    this.el.firstElementChild!.classList.toggle('folded', this.folded);
    const treeKey = [this.opened, ghost?.type, view.project.variant].join('/');
    if (treeKey !== this.treeKey) {
      this.treeKey = treeKey;
      const tab = Object.keys(groups)
        .map((group) => {
          const expanded = group === this.opened;
          return (
            `<button class="branch ${expanded ? 'active' : ''}" data-do="category:${group}" aria-expanded="${expanded}">${icon(groups[group])}<span>${group}</span>${icon('next')}</button>` +
            (expanded
              ? parts
                  .filter((t) => category(t) === group)
                  .map((t) => {
                    const d = MODULES[t],
                      cost = bomOf(t, view.project);
                    return `<div class="partrow"><button type="button" data-part="${t}" data-do="part:${t}" class="${ghost?.type === t ? 'active' : ''}">${thumbnail(t)}<span>${esc(d.name)}
            <small><span>${d.w}×${d.h}</span> ${stockKinds(cost)
              .map((g) => '<span>' + badge(g) + cost[g] + '</span>')
              .join(' ')}</small></span></button>
            ${tool('partInfo:' + t, 'About ' + d.name, 'info', 'plain')}</div>`;
                  })
                  .join('')
              : '')
          );
        })
        .join('');
      paint(this.el.querySelector('aside')!, tab);
    }
    const missing = this.missing;
    paint(
      this.el.querySelector('header')!,
      `${tool('fold', this.folded ? 'Show parts' : 'Hide parts', 'layers')}
      <div class="grow cut"><b>${this.kind === 'refit' ? 'Edit Ship · ' + esc(this.ship.name) : this.kind === 'ship' ? 'New ship' : 'New station'}</b><small>${plan.saved || 'Drag parts to the grid'}</small></div>
      ${button('materials', missing ? missing + ' missing' : 'Parts', 'cargo', missing ? 'warn' : '')}
      ${!this.ship.still && this.kind === 'refit' ? button('stop', 'Stop', 'pause', 'danger') : ''}${button('leaveGrid', 'Back', 'back')}${button('apply', this.kind === 'refit' ? 'Apply' : 'Position', 'check', 'hot', !!issue || !changed || !!ghost || busy)}`,
    );
    paint(
      this.el.querySelector('footer')!,
      `
      ${tool('undo', 'Undo', 'undo', '', !plan.undo.length)}${tool('redo', 'Redo', 'redo', '', !plan.redo.length)}
      ${tool('fitGrid', 'Fit hull', 'fit')}${tool('outGrid', 'Zoom out', 'minus')}${tool('inGrid', 'Zoom in', 'plus')}
      ${tool('pan', 'Pan', 'move', this.pan ? 'active' : '')}<span class="grow cut">${m ? esc(MODULES[m.type].name) : 'Drag to move'}</span>
      ${m ? tool('partInfo:' + m.type, 'Part info', 'info') + tool('rotate', 'Rotate', 'rotate') + (ghost ? (brush(ghost.type) ? button('clearTool', 'Done', 'check', 'go') : tool('clearTool', 'Cancel placement', 'close')) + button('place', 'Place', 'check', brush(ghost.type) ? '' : 'go') : tool('erase', 'Remove', 'clear', 'danger')) : ''}`,
    );
    this.camera();
  }
  camera() {
    const { cam, preview, ghost } = this;
    const c = surface(this.canvas, cam),
      s = cam.scale;
    const origin = cam.project({ x: 0, y: 0 });
    box(c, 0, 0, cam.width, cam.height, '#091d31');
    c.save();
    c.fillStyle = '#9ccbe2';
    c.font = deckFont(lettering.grid);
    c.textBaseline = 'top';
    for (let i = GRID_MIN; i <= GRID_MAX + 1; i++) {
      const major = i % 4 === 0;
      const color = i === 0 ? '#6396b7' : major ? '#355f80' : '#1c3b57';
      const x = origin.x + i * s,
        y = origin.y + i * s;
      line(c, color, 1, x, 0, x, cam.height);
      line(c, color, 1, 0, y, cam.width, y);
    }
    if (s >= 12)
      for (let i = GRID_MIN; i <= GRID_MAX + 1; i += 4) {
        const x = origin.x + i * s,
          y = origin.y + i * s;
        const mark = (a: number, b: number) => {
          c.lineWidth = 4;
          c.strokeStyle = '#091d31';
          c.strokeText(String(i), a, b);
          c.fillText(String(i), a, b);
        };
        line(c, '#8abed8', 2, x, 0, x, 6);
        line(c, '#8abed8', 2, 0, y, 6, y);
        if (x > 29 && x < cam.width - 26) mark(x + 4, 3);
        if (y > 16 && y < cam.height - 18) mark(6, y + 3);
      }
    c.restore();
    c.save();
    c.translate(origin.x, origin.y);

    c.globalAlpha = 1;
    const list = preview ?? (ghost ? [...this.pieces, ghost] : this.pieces);
    const { problem, warning: warn, marked } = validate(list, this.kind);
    const skin = skinFor(list);
    underbody(c, skin, s, frost);
    for (const p of list) {
      const part = p.id === undefined ? undefined : this.ship.modules[p.id];
      if (p === ghost || p === this.hover || (p.id !== undefined && !part)) c.globalAlpha = 0.68;
      room(c, p, s, part);
      c.globalAlpha = 1;
    }
    doors(c, skin, s);
    rim(c, skin, s);
    for (const p of list) {
      const part = p.id !== undefined ? this.ship.modules[p.id] : undefined;
      if (part) readout(c, { ...part, ...placed(p) }, s, 0);
    }
    for (const p of list) {
      const conflict = marked.has(mark(p));
      const selected = p === (this.hover ?? this.current);
      if (conflict || selected || p.id === undefined || this.ship.ghosts[p.id]) {
        const color = conflict ? coral : selected ? brass : mint;
        outline(c, p, s, color, !selected && !conflict);
        if (conflict || selected) box(c, p.x * s, p.y * s, boxOf(p).w * s, boxOf(p).h * s, color + '30');
      }
    }
    c.restore();
    const output = this.el.querySelector('output')!;
    const warning = this.tip || problem || this.issue || warn;
    output.classList.toggle('error', !!warning);
    output.textContent =
      warning ||
      (ghost
        ? brush(ghost.type)
          ? 'Drag to paint · Tap Done to finish'
          : 'Tap a cell or use Place'
        : this.pan
          ? 'Drag to pan'
          : 'Drag a room · Pinch to zoom');
    if (ghost) output.title = contents(bomOf(ghost.type, this.view.project));
  }
}
