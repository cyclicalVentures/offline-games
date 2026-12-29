import { describe, expect, it } from 'vitest';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { bomOf, parseCommand, type Command, type GameMode, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { Automation, automationAction, destinations, lockedAutomation } from '../../src/games/belt-foundry/ui/automation';
import { chipFor, jobStatus } from '../../src/games/belt-foundry/ui/automation-state';
import { recipesIn } from '../../src/games/belt-foundry/ui/goods';
import { roomInfo } from '../../src/games/belt-foundry/ui/inspection';
import { drive } from '../../src/games/belt-foundry/ui/motion';
import { signsOf } from '../../src/games/belt-foundry/ui/signs';
import { along, shipAt } from './colony/people-ships';

function factory(mode: GameMode) {
  const state = newMatch({ mode, seed: 7, match: 'automation-ui', players: [{ name: 'One', human: true }] });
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
  it('explains the lock with the real shortage and keeps basic work available', () => {
    const { view, state } = factory(mode);
    const v = view();
    const first = state.hulls.find(h => h.owner === 0)!.id;
    const ship = v.ships[first] as OwnShipView;
    expect(automationAction(ship)).toContain('aria-disabled="true"');
    const panel = lockedAutomation(v, first);
    expect(bomOf('automationCore', v.project)).toEqual({ steel: 8, wire: 4, control: 2, wafer: 2, niu: 1 });
    expect(panel.body).toContain('Basic Make and Maintain');
    expect(panel.body).toMatch(/Neural Intelligence Unit<\/td><td>1<\/td><td>0<\/td><td>0<\/td><td class="coral">1/);
    expect(panel.body).toContain(mode === 'warp' ? 'Fabricator III' : 'Colony');
    expect(recipesIn(mode).some(r => r.good === 'niu')).toBe(mode === 'warp');
    expect(new Automation(v, first).act(v, ship, 'auto', 'submit', '')).toBeUndefined();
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
    expect(manager.html(v, own(), false)).toContain(v.map.regions![0].name);
    manager.pick('autoRegion', '999999');
    expect(manager.plan(v)).toBeUndefined();
  });

  it('waits for pickup by default, distinguishes returning routes and never substitutes a lost destination', () => {
    const { manager, view, own, ship, tap, html } = factory(mode);
    const v = view();
    manager.act(v, own(), 'autoType', 'mine', '');
    const wait = { kind: 'mine', ore: 'iron', region: 0, to: null };
    expect(manager.plan(v)).toEqual(wait);
    expect(html()).toContain('Wait for pickup');
    const other = destinations(v, ship).find(o => o.value.startsWith('s'))!;
    manager.pick('autoMineTo', other.value);
    expect(manager.plan(v)).toEqual({ ...wait, to: { ship: +other.value.slice(1) } });
    expect(html()).toContain('Unload at ' + other.label + ', then return');
    manager.pick('autoMineTo', 'd2');
    expect(manager.plan(v)).toEqual({ ...wait, to: { station: 2 } });
    manager.pick('autoMineTo', 's' + ship);
    expect(manager.plan(v)).toBeUndefined();
    manager.pick('autoMineTo', 'wait');
    expect(tap('submit')).toEqual({ type: 'automate', ship, plan: wait });
    expect(own().automation!.jobs[0].plan).toEqual(wait);
    expect(html()).toContain('Starting zone · Wait for pickup');
    expect(jobStatus({ ...own().automation!.jobs[0], status: 'cargoFull' })).toBe('Full · Waiting for pickup');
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
