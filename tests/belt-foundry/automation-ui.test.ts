import { describe, expect, it } from 'vitest';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { bomOf, parseCommand, type Command, type GameMode, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { Automation, automationAction, destinations } from '../../src/games/belt-foundry/ui/automation';
import { forecast } from '../../src/games/belt-foundry/ui/automation-estimate';
import { chipFor, jobStatus } from '../../src/games/belt-foundry/ui/automation-state';
import { recipesIn } from '../../src/games/belt-foundry/ui/goods';
import { roomInfo } from '../../src/games/belt-foundry/ui/inspection';
import { drive } from '../../src/games/belt-foundry/ui/motion';
import { signsOf } from '../../src/games/belt-foundry/ui/signs';
import { along, shipAt } from './colony/people-ships';

function factory(mode: GameMode) {
  const state = newMatch({ mode, seed: 7, match: 'automation-ui', recipes: 2, players: [{ name: 'One', human: true }] });
  const h = shipAt(state, 0, along(['command', 'quarters', 'automationCore', 'reactor', 'fab1', 'largeStorage']),
    { copper: 20, iron: 18, carbon: 12 });
  const ship = h.id;
  const view = () => viewFor(state, 0);
  const own = () => view().ships[ship] as OwnShipView;
  const send = (c: Command) => {
    expect(parseCommand(c)).toBeTruthy();
    expect(perform(state, 0, c)).toMatchObject({ ok: true });
  };
  const manager = new Automation(view(), ship);
  const tap = (action: string, id = '') => {
    const cmd = manager.act(view(), own(), 'auto', action, id);
    if (cmd) {
      const before = own();
      send(cmd);
      manager.accepted(before, cmd);
    }
    return cmd;
  };
  const html = () => manager.html(view(), own(), false);
  const core = h.parts.find(m => m.type === 'automationCore')!.id;
  const fab = h.parts.find(m => m.type === 'fab1')!.id;
  const mark = (id: number) => chipFor(own(), id, own().modules[id]);
  return { state, ship, core, fab, view, own, manager, tap, send, html, mark };
}

describe.each(['warp', 'colony'] as const)('%s automation presentation', mode => {
  it('opens the regular disabled view on ships without a Core and distinguishes a power loss', () => {
    const { view, state } = factory(mode);
    const v = view();
    const first = state.hulls.find(h => h.owner === 0)!.id;
    const ship = v.ships[first] as OwnShipView;
    expect(automationAction(ship)).toContain('data-locked="true"');
    const manager = new Automation(v, first);
    const panel = manager.html(v, ship, false);
    expect(bomOf('automationCore', v.project)).toEqual({ steel: 8, wire: 4, control: 2, wafer: 2, niu: 1 });
    expect(panel).toContain('<fieldset class="auto-body" disabled>');
    expect(panel).toContain('data-do="autoType:freight"');
    expect(panel).toContain('Automations are unlocked by adding an Automation Core to your ship');
    expect(panel).not.toMatch(/Build Core|NIU sources|class="materials"|Power the Automation Core/);
    const off = { ...ship, automation: { cores: 1, powered: 0, slots: 0, jobs: [], used: 0 } };
    expect(manager.html(v, off, false)).toContain('Power the Automation Core');
    expect(manager.html(v, off, false)).not.toMatch(/auto-unlock|auto-body" disabled/);
    expect(manager.act(v, off, 'auto', 'submit', '')).toMatchObject({ type: 'automate', ship: first });
    expect(recipesIn(mode).some(r => r.good === 'niu')).toBe(mode === 'warp');
    expect(new Automation(v, first).act(v, ship, 'auto', 'submit', '')).toBeUndefined();
  });

  it('puts real Command damage and repair first without advertising automation', () => {
    const { view, state, own, ship: equipped } = factory(mode);
    const h = state.hulls.find(h => h.owner === 0)!;
    const cmd = h.parts.find(m => m.type === 'command')!;
    const inspect = () => {
      const v = view();
      return roomInfo(v, h.id, cmd.id, (v.ships[h.id] as OwnShipView).modules[cmd.id]);
    };
    expect(inspect()).not.toMatch(/automation|auto repair/i);
    const room = +Object.keys(own().modules).find(k => own().modules[+k].type === 'command')!;
    expect(roomInfo(view(), equipped, room, own().modules[room])).not.toMatch(/automation/i);
    hurt(state, h, cmd, cmd.hp - 20, partCentre(h, cmd));
    const damaged = inspect();
    expect(damaged).toContain('9% intact');
    expect(damaged).toContain('Auto repair');
    expect(damaged).not.toMatch(/automation|Core required/i);
    expect(damaged.indexOf('Auto repair')).toBeLessThan(damaged.indexOf('A bot flies'));
  });

  it('links only assigned helm and drill jobs and keeps free fabrication available', () => {
    const { view, ship, own, fab } = factory(mode);
    const v = view(), s = v.ships[ship] as OwnShipView;
    const drill = 100000;
    const starter = Object.values(v.ships).find(h => h.own && Object.values(h.modules).some(m => m.type === 'drill')) as OwnShipView;
    s.modules[drill] = Object.values(starter.modules).find(m => m.type === 'drill')!;
    const command = +Object.keys(s.modules).find(k => s.modules[+k].type === 'command')!;
    const inspect = (id: number) => roomInfo(v, ship, id, s.modules[id]);
    expect(inspect(drill)).not.toContain('data-do="automation');
    s.automation!.jobs.push({ id: 45, plan: { kind: 'mine', ore: 'iron', region: 0, to: null },
      paused: false, active: true, status: 'mining', progress: 5, modules: [drill] });
    for (const key of [command, drill]) expect(inspect(key)).toContain('data-do="automation:45"');
    s.automation!.jobs[0].active = false;
    for (const key of [command, drill]) expect(inspect(key)).not.toContain('data-do="automation');
    delete s.automation;
    expect(inspect(fab)).toContain('Use for ship orders');
    expect(inspect(fab)).toContain('data-options="recipe"');
    expect(own().modules[fab].fab).toBeDefined();
  });

  it('offers only other owned ships and exchange accounts, keeps zero reserves and selects known labels', () => {
    const { view, own, ship, manager } = factory(mode);
    const v = view();
    const options = destinations(v, ship);
    expect(options.map(o => o.value).filter(k => k.startsWith('d'))).toEqual(['d0', 'd1', 'd2']);
    expect(options.filter(o => o.value.startsWith('s')).map(o => +o.value.slice(1))).toEqual(
      Object.entries(v.ships).flatMap(([id, s]) => s.own && +id !== ship ? [+id] : []));
    manager.act(v, own(), 'autoType', 'freight', '');
    manager.pick('autoFrom', 'd0');
    manager.pick('autoTo', 'd0');
    expect(manager.plan(v)).toBeUndefined();
    manager.pick('autoTo', 'd2');
    manager.pick('autoGood', 'niu');
    manager.input('autoReserve', 0);
    manager.input('autoMin', 7);
    expect(manager.plan(v)).toEqual({ kind: 'freight', from: { station: 0 }, to: { station: 2 }, good: 'niu', minStock: 0, minCargo: 7 });
    manager.act(v, own(), 'autoType', 'mine', '');
    manager.pick('autoRegion', '1');
    manager.act(v, own(), 'auto', 'details', '');
    expect(manager.html(v, own(), false)).toContain(v.map.regions![0].name);
    manager.pick('autoRegion', '999999');
    expect(manager.plan(v)).toBeUndefined();
  });

  it('waits for pickup by default, distinguishes returning routes and never substitutes a lost destination', () => {
    const { manager, view, own, ship, tap, html } = factory(mode);
    const v = view();
    manager.act(v, own(), 'autoType', 'mine', '');
    const wait = { kind: 'mine', ore: 'iron', region: null, to: null };
    expect(manager.plan(v)).toEqual(wait);
    expect(html()).toContain('data-do="autoFull:wait"');
    const other = destinations(v, ship).find(o => o.value.startsWith('s'))!;
    manager.pick('autoMineTo', other.value);
    expect(manager.plan(v)).toEqual({ ...wait, to: { ship: +other.value.slice(1) } });
    expect(html()).toContain('Unload · ' + other.label);
    manager.pick('autoMineTo', 'd2');
    expect(manager.plan(v)).toEqual({ ...wait, to: { station: 2 } });
    manager.pick('autoMineTo', 's' + ship);
    expect(manager.plan(v)).toBeUndefined();
    manager.pick('autoMineTo', 'wait');
    expect(tap('submit')).toEqual({ type: 'automate', ship, plan: wait });
    expect(own().automation!.jobs[0].plan).toEqual(wait);
    expect(html()).toContain('Nearest deposit · Wait when full');
    expect(jobStatus({ ...own().automation!.jobs[0], status: 'cargoFull' })).toBe('Full · Waiting for pickup');
  });

  it('offers the in-game keypad for existing targets and retains identity, pause and priority', () => {
    const { manager, own, view, tap, send, html } = factory(mode);
    manager.input('autoQty', 60);
    tap('submit');
    expect(html()).toContain('name="autoGoal-1"');
    tap('pause', '1');
    const change = (id: number, qty: number) => manager.act(view(), own(), 'auto', 'quantity', String(id), qty);
    for (const qty of [0, 1.1, 60, 100001]) expect(change(1, qty)).toBeUndefined();
    expect(change(2, 24)).toBeUndefined();
    const before = own().automation!.jobs[0];
    send(change(1, 12)!);
    expect(own().automation!.jobs[0]).toMatchObject({
      id: 1, order: before.order, progress: before.progress, paused: true, plan: { qty: 12 },
    });
    expect(html()).toContain('value="12"');
    expect(html()).not.toContain('≈');
  });

  it('previews whole batches, distinguishes the observed rate and counts reachable inputs just once', () => {
    const { manager, own, ship, view, html, tap } = factory(mode);
    manager.input('autoQty', 601);
    const plan = manager.plan(view())!;
    const data = forecast(view(), ship, own(), plan);
    expect(data.detail[0]).toMatch(/101 batches.*606 units/);
    expect(data.key).toMatch(/short.*iron ore.*carbon/);
    expect(data.wait).toBeUndefined();
    expect(html()).toContain('Queue job');
    expect(html()).toContain('aria-expanded="false"');
    manager.act(view(), own(), 'auto', 'details', '');
    expect(html()).toContain('Needed / free in reach');
    expect(html()).toContain('Make 601 Steel');
    expect(html().match(/101 batches · 606 units/g)).toHaveLength(1);
    expect(html()).toMatch(/Iron ore · 606 \/ \d+/);
    tap('submit');
    expect(own().automation!.jobs[0].remainingMissing?.iron).toBeGreaterThan(0);
    expect(html()).toContain('Target short');
    expect(html()).not.toContain('left at this rate');
  });

  it('keeps a valid route queueable while explaining the reserve and minimum load', () => {
    const { manager, view, own, html, tap } = factory(mode);
    manager.act(view(), own(), 'autoType', 'freight', '');
    manager.pick('autoFrom', 'd0');
    manager.pick('autoTo', 'd2');
    manager.pick('autoGood', 'niu');
    manager.input('autoReserve', 4);
    manager.input('autoMin', 5);
    expect(html()).toContain('Needs 9 more at source');
    expect(html()).toContain('Queue &amp; wait');
    tap('details');
    expect(html()).toMatch(/NIU · Depot 1 → Depot 3/);
    expect(tap('submit')).toMatchObject({ type: 'automate', plan: { minStock: 4, minCargo: 5 } });
  });

  it('keeps freight capacity specific to the good and pickup estimates inside the charted region', () => {
    const { view, ship, own } = factory(mode);
    const s = own(), v = view();
    const f = forecast(v, ship, s, { kind: 'freight', good: 'wire', from: { station: 0 }, to: { station: 1 }, minStock: 4, minCargo: 5 });
    expect(f.key).toContain('short 9');
    expect(f.detail.join(' ')).toContain('Destination fits 2,000');
    expect(f.detail.join(' ')).toContain('share space');
    const p = forecast({ ...v, rocks: {} }, ship, s, { kind: 'mine', ore: 'iron', region: 0, to: null });
    expect(p.key).toContain('No known deposit');
    expect(p.detail.join(' ')).not.toContain('Destination');
  });

  it('follows actual power, active work, shortage discs and manual override independently', () => {
    const { state, own, ship, core, fab, manager, tap, mark, send, view, html } = factory(mode);
    manager.pick('autoProduct', 'wire');
    manager.input('autoQty', 100);
    expect(tap('submit')).toMatchObject({ type: 'automate', plan: { kind: 'industry', good: 'wire', target: 'make', qty: 100 } });
    for (let i = 0; i < 120 && !own().modules[fab].fab?.work?.job; i++) step(state);
    expect(own().modules[fab].fab!.work?.job).toBe(1);
    expect(roomInfo(view(), ship, fab, own().modules[fab])).toContain('automation:1');
    expect(html()).toContain('Make Wire');
    expect(mark(core)).toBe('automated');
    expect(drive(own().modules[core], state.tick).active).toBe(true);
    send({ type: 'setActive', ship, module: core, on: false });
    step(state);
    expect(mark(core)).toBe('waiting');
    expect(drive(own().modules[core], state.tick).active).toBe(false);
    expect(jobStatus(own().automation!.jobs[0])).toMatch(/power/);
    const signs = signsOf(own().modules[core], state.tick);
    expect(signs.some(s => s.mark === 'off')).toBe(true);
    expect(mark(fab)).toBe('waiting');
    send({ type: 'setFabAuto', ship, module: fab, on: false });
    expect(mark(fab)).toBeUndefined();
    expect(roomInfo(view(), ship, fab, own().modules[fab])).not.toContain('automation:1');
  });

  it('uses job IDs, keeps the form on rejection and can queue after removing the last job', () => {
    const { tap, manager, html, own } = factory(mode);
    manager.input('autoQty', 34);
    manager.error = 'Check <host>.';
    expect(html()).toContain('Check &lt;host&gt;.');
    expect(html()).toContain('value="34"');
    tap('submit');
    expect(html()).toContain('auto:cancel:1');
    tap('cancel', '1');
    expect(own().automation!.jobs).toEqual([]);
    expect(html()).toContain('auto:submit');
    expect(tap('submit')).toBeDefined();
    expect(html()).toContain('auto:cancel:2');
    expect(tap('cancel', '1')).toBeUndefined();
    expect(own().automation!.jobs.map(j => j.id)).toEqual([2]);
  });
});
