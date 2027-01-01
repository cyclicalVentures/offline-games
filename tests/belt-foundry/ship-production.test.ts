import { describe, expect, it, vi } from 'vitest';
import { CELL, expand, parseCommand, payloadHash, type Command, type FabGood, type OwnShipView, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { cargoOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch, upgrade } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import type { State } from '../../src/games/belt-foundry/core/state';
import { Authority, goesBack, RULES } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { shipAt } from './colony/people-ships';
import { former } from './former';
import { validEvent } from '../../src/games/belt-foundry/debug/format';
import { at, g } from './scene';

vi.setConfig({ testTimeout: 30_000 });
const works: Placed[] = [
  ...Array.from({ length: 13 }, (_, i) => at('corridor', i - 6, 0)),
  at('airlock', 7, 0), at('thruster', -8, 0, 2), at('quarters', -5, -2), at('command', -2, -2),
  at('reactor', 0, -2), at('largeStorage', 2, -2), at('fab2', -4, 1),
];
const parallel = [...works, at('fab1', -1, 1), at('fab1', 1, 1), at('quarters', 3, 1)];
const ore = { iron: 12, carbon: 8, copper: 20, silica: 8 };
function check(state: State) {
  expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
}
function setup(stock: Stock, modules = works, mode: 'warp' | 'colony' = 'warp') {
  const state = newMatch({ mode, seed: 3, match: 'factory', players: [{ name: 'Test', human: true }] });
  const ship = shipAt(state, 0, modules, stock);
  const fabs = planOf(ship).fabs;
  const view = () => (viewFor(state, 0).ships[ship.id] as OwnShipView).production ?? [];
  const ok = (command: Command) => expect(perform(state, 0, command)).toMatchObject({ ok: true });
  const make = (good: FabGood, qty: number, kind: 'make' | 'maintain' = 'make') =>
    ok({ type: 'produce', ship: ship.id, kind, good, qty });
  const control = (action: 'pause' | 'resume' | 'cancel', order = 1) =>
    ok({ type: 'productionOrder', ship: ship.id, order, action });
  function run(ticks: number) { for (let i = 0; i < ticks; i++) step(state); }
  function until(done: () => unknown, max = 3500) {
    for (let i = 0; i < max; i++) {
      if (done()) { check(state); return; }
      step(state);
    }
    check(state);
    throw Error(JSON.stringify({ tick: state.tick, orders: view(), fabs: fabs.map(p => [p.fab, p.input, p.output]), cargo: cargoOf(ship) }));
  }
  return { state, ship, fabs, view, ok, make, control, run, until };
}

describe.each(['warp', 'colony'] as const)('%s ship production', (mode) => {
  it('makes 20 motors from raw inputs in parallel with physical hauls and whole lots', () => {
    const { state, ship, view, make, until, fabs } = setup(ore, parallel, mode);
    const cash = state.accounts[0].cash;
    make('motor', 20);
    expect(view()[0]).toMatchObject({ batches: { steel: 2, wafer: 2, wire: 5, motor: 5 }, missing: {}, made: 0 });
    until(() => fabs.filter(p => p.fab!.left).length >= 2);
    expect(state.ledger.produced[g('motor')]).toBe(0);
    until(() => cargoOf(ship)[g('motor')] === 20);
    expect(view()[0]).toMatchObject({ made: 20, status: 'done', aboard: 20 });
    expect(fabs.every(p => !p.fab!.work && p.fab!.good === null)).toBe(true);
    expect([cargoOf(ship)[g('wafer')], cargoOf(ship)[g('steel')]]).toEqual([2, 2]);
    expect(state.accounts[0].cash).toBe(cash);
  });
});

it('retools one room for a three-stage order and keeps a delivery across save and restore', () => {
  const { state, ship, fabs, make, view, until } = setup({ iron: 6, carbon: 4, copper: 4, silica: 4 });
  make('motor', 1);
  until(() => state.corps[0].bots.some(b => b.home === ship.id && b.job?.task === 'supply' && b.n));
  const copy: State = JSON.parse(JSON.stringify(state));
  upgrade(copy);
  const [part] = fabs;
  until(() => part.fab!.until && part.fab!.until > state.tick);
  const ready = part.fab!.until!;
  expect(ready - state.tick).toBe(100);
  until(() => cargoOf(ship)[g('motor')] === 4);
  expect(view()[0]).toMatchObject({ made: 4, status: 'done' });
  expect(state.tick).toBeGreaterThan(ready + 120);
  while (copy.tick < state.tick) step(copy);
  check(copy);
  expect(hashOf(copy)).toBe(hashOf(state));
});

it('keeps stock, tops it up only after consumption, and counts only new output for Make', () => {
  const { state, ship, make, view, until, run, control } = setup({ wire: 8, copper: 12, wafer: 2, steel: 2 }, parallel);
  make('wire', 8, 'maintain');
  run(30);
  expect(view()[0]).toMatchObject({ status: 'stocked', made: 0, aboard: 8 });
  make('motor', 4);
  until(() => cargoOf(ship)[g('motor')] === 4 && cargoOf(ship)[g('wire')] === 8);
  run(120);
  expect(view()[0]).toMatchObject({ status: 'stocked', made: 8 });
  control('cancel');
  make('wire', 9);
  until(() => cargoOf(ship)[g('wire')] === 24);
  expect(state.corps[0].tally!.made[g('wire')]).toBe(24);
});

it('never spends the last carbon twice, and releases stock to the next order on cancellation', () => {
  const { state, ship, make, view, control, run, until } = setup({ iron: 6, carbon: 2, silica: 4 }, parallel);
  make('steel', 6);
  make('wafer', 6);
  expect(view()[1].missing).toEqual({ carbon: 2 });
  run(1);
  expect(view()[1].machines).toHaveLength(0);
  until(() => state.corps[0].bots.some(b => b.home === ship.id && b.job?.task === 'supply' && b.n));
  control('cancel');
  until(() => cargoOf(ship)[g('wafer')] === 6);
  expect(state.ledger.produced[g('steel')]).toBe(0);
  expect(cargoOf(ship)[g('iron')]).toBe(6);
});

it('leaves manual work alone, waits out an active batch and restores it on pause, resume and cancel', () => {
  const { state, ship, make, view, control, ok, fabs, until, run } = setup({ ice: 4, copper: 8 });
  const part = fabs[0], fab = part.fab!, module = part.id;
  ok({ type: 'setRecipe', ship: ship.id, module, good: 'coolant', limit: 6 });
  until(() => fab.left);
  make('wire', 8);
  expect(view()[0].status).toBe('manual');
  ok({ type: 'setFabAuto', ship: ship.id, module, on: true });
  run(1);
  expect(fab.good).toBe(g('coolant'));
  until(() => fab.good === g('wire') && fab.left);
  expect(state.ledger.produced[g('coolant')]).toBe(6);
  control('pause');
  const left = fab.left;
  run(90);
  expect(fab.left).toBe(left);
  expect(view()[0].status).toBe('paused');
  control('resume');
  until(() => fab.left < left);
  control('cancel');
  expect(fab).toMatchObject({ good: g('coolant'), limit: 6, left: 0, auto: true });
  expect(view()).toEqual([]);
  expect(state.corps[0].tally!.made[g('wire')]).toBe(0);
  until(() => cargoOf(ship)[g('copper')] === 8);
  make('wire', 8);
  until(() => fab.left && fab.work);
  ok({ type: 'setFabAuto', ship: ship.id, module, on: false });
  expect(fab).toMatchObject({ good: g('coolant'), limit: 6, left: 0, auto: false });
  expect(view()[0].status).toBe('manual');
  run(120);
  check(state);
});

it('prioritizes committed construction after finishing the active lot and resumes the general order', () => {
  const { state, ship, make, view, ok, fabs, until } = setup({ ice: 8, steel: 6, copper: 8, carbon: 6, silica: 6 });
  const part = fabs[0], fab = part.fab!;
  make('coolant', 12);
  until(() => fab.left);
  const old = ship.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
  ok({ type: 'refit', ship: ship.id, modules: [...old, { ...at('radar', 1, 1), id: null }] });
  ok({ type: 'queueParts', ship: ship.id, module: part.id, action: 'start' });
  // The job is there and the machine still works on its general order.
  expect(ship.construction).toEqual({ made: 0 });
  expect(fab).toMatchObject({ good: g('coolant'), left: expect.any(Number), work: { ship: ship.id, order: 1 } });
  until(() => fab.good === g('wire'));
  expect(view()[0]).toMatchObject({ status: 'building', made: 6 });
  until(() => !ship.ghosts.length && !ship.construction && cargoOf(ship)[g('coolant')] === 12);
  expect(state.ledger.produced[g('coolant')]).toBe(12);
  expect(fab.good).toBeNull();
});

it('keeps the owner setting on a destroyed room and never credits the unfinished batch', () => {
  const { state, ship, make, view, ok, fabs, until, run } = setup({ copper: 4 });
  const part = fabs[0], module = part.id;
  ok({ type: 'setRecipe', ship: ship.id, module, good: 'coolant', limit: 6 });
  ok({ type: 'setFabAuto', ship: ship.id, module, on: true });
  make('wire', 8);
  until(() => part.fab!.left);
  hurt(state, ship, part, 999, ship);
  run(5);
  expect(ship.ghosts.find(p => p.id === module)?.fab).toMatchObject({ good: g('coolant'), limit: 6, auto: true });
  expect(view()[0]).toMatchObject({ status: 'tier', made: 0 });
  check(state);
});

it('validates exact production messages, rejects ore, impossible tiers, repeated and stale commands', () => {
  const { state, ship, view, make, control } = setup({});
  const c = { type: 'produce', ship: ship.id, good: 'motor', qty: 20, kind: 'make' } as const;
  expect(parseCommand(c)).toEqual(c);
  for (const bad of [{ qty: -1 }, { qty: 0.1 }, { qty: 100001 }, { good: 'copper' }, { kind: 'buy' }, { made: 5 }])
    expect(parseCommand({ ...c, ...bad })).toBeNull();
  expect(parseCommand({ type: 'setFabAuto', ship: ship.id, module: 0, on: 1 })).toBeNull();
  expect(parseCommand({ type: 'productionOrder', ship: ship.id, order: 1, action: 'start' })).toBeNull();
  expect(perform(state, 0, { ...c, good: 'core' })).toMatchObject({ ok: false, code: 'wrongFab' });
  make('motor', 20);
  expect(perform(state, 0, c)).toMatchObject({ ok: false, code: 'nothingToDo' });
  expect(view()[0]).toMatchObject({ status: 'inputs', missing: ore });
  control('cancel');
  make('motor', 4);
  expect(perform(state, 0, { type: 'productionOrder', ship: ship.id, order: 1, action: 'cancel' })).toMatchObject({ ok: false });
  expect(view().map(o => o.id)).toEqual([2]);
});

it('shares a donor once, only with an open route and permission, without assigning its machine', () => {
  const { state, ship, view, make, run, ok, until } = setup({});
  const second = shipAt(state, 0, works);
  const donor = shipAt(state, 0, works, { copper: 4 });
  second.y += 19 * CELL;
  donor.y += 38 * CELL;
  ok({ type: 'setSharing', ship: donor.id, on: false });
  make('wire', 8);
  ok({ type: 'produce', ship: second.id, good: 'wire', qty: 8, kind: 'make' });
  run(10);
  expect(view()[0].missing).toEqual({ copper: 4 });
  const before = donor.y;
  donor.y += 500 * CELL;
  ok({ type: 'setSharing', ship: donor.id, on: true });
  expect(view()[0].missing).toEqual({ copper: 4 });
  donor.y = before;
  const peers = viewFor(state, 0).ships;
  const missing = [ship, second].map(h => (peers[h.id] as OwnShipView).production![0].missing.copper ?? 0);
  expect(missing).toEqual([0, 4]);
  until(() => state.corps[0].bots.some(b => b.job?.shared && b.n));
  expect(cargoOf(ship)[g('wire')]).toBe(0);
  until(() => cargoOf(ship)[g('wire')] === 8);
  expect(cargoOf(second)[g('wire')]).toBe(0);
  expect(donor.production).toBeUndefined();
  expect(planOf(donor).fabs[0].fab!.good).toBeNull();
});

it('shows power, crew, disabled room and full storage blockers without fabricating through them', () => {
  const { state, ship, view, make, run, ok, until, fabs } = setup({ copper: 12 });
  const p = fabs[0];
  ok({ type: 'setActive', ship: ship.id, module: p.id, on: false });
  make('wire', 24);
  expect(view()[0].status).toBe('off');
  ok({ type: 'setActive', ship: ship.id, module: p.id, on: true });
  ok({ type: 'setStorage', ship: ship.id, module: planOf(ship).stores[0].id, allow: ['copper'] });
  for (const part of [p, ...planOf(ship).reactors]) {
    state.ledger.energyLost += part.energy;
    part.energy = 0;
  }
  const gen = planOf(ship).reactors[0];
  ok({ type: 'setActive', ship: ship.id, module: gen.id, on: false });
  run(100);
  expect(view()[0]).toMatchObject({ status: 'power', made: 0 });
  ok({ type: 'setActive', ship: ship.id, module: gen.id, on: true });
  until(() => view()[0].status === 'storage', 600);
  expect(view()[0].made).toBe(16);
  expect(p.output![g('wire')]).toBe(16);
  ok({ type: 'setStorage', ship: ship.id, module: planOf(ship).stores[0].id, allow: null });
  until(() => cargoOf(ship)[g('wire')] === 24);
  const noCrew = setup({ copper: 4 }, works.filter(p => p.type !== 'quarters'));
  noCrew.make('wire', 8);
  noCrew.run(20);
  expect(noCrew.view()[0]).toMatchObject({ status: 'crew', made: 0 });
  check(noCrew.state);
});

it('never gives the order to a new ship when a working room breaks off with its own command', () => {
  const split = [...works.filter(m => m.type !== 'airlock' && m.type !== 'fab2'),
    ...Array.from({ length: 7 }, (_, i) => at('corridor', 7 + i, 0)),
    at('command', 10, -2), at('fab2', 10, 1), at('airlock', 14, 0)];
  const { state, ship, make, view, run, until, fabs } = setup({ copper: 4 }, split);
  make('wire', 8);
  until(() => fabs[0].fab!.left);
  const spine = ship.parts.find(p => p.type === 'corridor' && p.x === 8)!;
  hurt(state, ship, spine, 999, ship);
  run(2);
  const piece = state.hulls.find(h => h !== ship && h.parts.includes(fabs[0]))!;
  expect(piece).toBeDefined();
  expect(piece.production).toBeUndefined();
  expect(fabs[0].fab).toMatchObject({ good: null, left: 0 });
  expect(view()[0]).toMatchObject({ status: 'tier', made: 0 });
  check(state);
});

it.each(['warp', 'colony'] as const)('%s guest owns its orders across disconnect and host reload', async mode => {
  const table = openTable();
  let ship = 0, module = 0;
  await table.start({ mode, rivals: 0 }, state => {
    const h = shipAt(state, 0, works, { copper: 4 }, 1);
    ship = h.id;
    module = planOf(h).fabs[0].id;
  });
  const own = () => table.guest.view!.ships[ship] as OwnShipView;
  const cmd = { type: 'produce', ship, good: 'wire', kind: 'make', qty: 8 } as const;
  const control = { type: 'productionOrder', ship, order: 1, action: 'pause' } as const;
  for (const c of [cmd, control, { type: 'setFabAuto', ship, module, on: true } as const]) {
    const other = table.host.send(c);
    const sent = table.guest.send(c);
    await table.advance(6);
    expect(await other).toMatchObject({ ok: false, code: 'noShip' });
    const response = await sent;
    expect(response, c.type + JSON.stringify(response)).toMatchObject({ ok: true });
  }
  expect((table.host.view!.ships[ship] as OwnShipView | undefined)?.production).toBeUndefined();
  await table.host.close();
  await table.advance(3);
  await table.reopenHost();
  await table.pair();
  await table.advance(4);
  table.host.resume();
  table.guest.resume();
  await table.advance(40);
  expect(own().production).toMatchObject([{ id: 1, paused: true, made: 0 }]);
  const answer = table.guest.send({ ...control, action: 'cancel' });
  await table.advance(5);
  const response = await answer;
  expect(response, JSON.stringify(response)).toMatchObject({ ok: true });
  expect(own().production ?? []).toEqual([]);
  await table.guest.close();
  await table.host.close();
});

it('replays .19 through the last journal tick and deduplicates the same new envelope after restoring', async () => {
  const { state, ship } = setup({ copper: 4 });
  const { match } = state;
  const store = new MemoryStore();
  await store.commit(match, {
    slot: { match, title: '', mode: 'solo', names: [], updated: 0, tick: 0, phase: 'playing', devices: [] },
    checkpoint: { state: JSON.stringify({ ...state, schema: 21 }), tick: 0, after: 0, rules: '21.44',
      seats: state.corps.map(() => ({ last: 0, receipts: [] })) },
    journal: [{ n: 1, tick: 42, action: null }],
  });
  expect(goesBack((await store.load(match))!)).toBe(0);
  const host = await Authority.restore(store, match);
  while (state.tick < 42) step(state);
  expect(hashOf(host.state)).toBe(hashOf(state));
  const command = { type: 'produce', ship: ship.id, good: 'wire', kind: 'make', qty: 8 } as const;
  const envelope = { command, match, seat: 0, seq: 1, id: 'order', hash: payloadHash(command) };
  const pending = host.submit(0, envelope);
  await host.flush(true);
  const receipt = await pending;
  expect(receipt).toMatchObject({ ok: true });
  for (let i = 0; i < 48; i++) host.tick();
  await host.flush();
  expect((await store.load(match))!.checkpoint!.rules).toBe(RULES);
  const resumed = await Authority.restore(store, match);
  expect(await resumed.submit(0, envelope)).toEqual(receipt);
  expect(resumed.state.hulls.find(h => h.id === ship.id)!.production!.orders).toHaveLength(1);
  expect(hashOf(resumed.state)).toBe(hashOf(host.state));
  check(resumed.state);
});

it('counts the existing bin when an opted-in manual room is ordered to make the same product', () => {
  const { state, ship, ok, make, until, view, fabs } = setup({ copper: 4 });
  const part = fabs[0], module = part.id;
  ok({ type: 'setRecipe', ship: ship.id, module, good: 'wire', limit: 8 });
  until(() => part.input![g('copper')] === 4 && !part.fab!.left);
  ok({ type: 'setFabAuto', ship: ship.id, module, on: true });
  make('wire', 8);
  expect(view()[0].missing).toEqual({});
  until(() => cargoOf(ship)[g('wire')] === 8);
  expect(view()[0]).toMatchObject({ made: 8, status: 'done' });
  expect(part.fab).toMatchObject({ good: g('wire'), limit: 8, auto: true });
  expect(state.corps[0].tally!.made[g('wire')]).toBe(8);
});

it('uses the saved motor bill, even after looking at another match, and does not change recipe timing', () => {
  const old = setup({ steel: 4, wire: 4, control: 2 });
  former(old.state);
  const fresh = setup({ steel: 4, wire: 4, control: 2 });
  old.make('motor', 4);
  fresh.make('motor', 4);
  expect(fresh.view()[0].missing).toMatchObject({ copper: 4, silica: 4, carbon: 2 });
  expect(old.view()[0].missing).toEqual({});
  old.until(() => old.fabs[0].fab!.left);
  expect(old.fabs[0].fab!.left).toBe(119);
  old.until(() => cargoOf(old.ship)[g('motor')] === 4);
  expect(old.view()[0].made).toBe(4);
  expect(fresh.view()[0].made).toBe(0);
});

it('makes water only in Colony at the saved first-tier speed, with local command validation for replay', () => {
  const warp = setup({ ice: 1 });
  expect(perform(warp.state, 0, { type: 'produce', ship: warp.ship.id, good: 'water', qty: 4, kind: 'make' }))
    .toMatchObject({ ok: false, code: 'notInMode' });
  const { ship, fabs, make, until, state } = setup({ ice: 1 }, [...works.slice(0, -1), at('fab1', -4, 1)], 'colony');
  make('water', 4);
  until(() => fabs[0].fab!.left);
  expect(fabs[0].fab!.left).toBe(59);
  until(() => cargoOf(ship)[g('water')] === 4);
  expect(state.corps[0].tally!.made[g('water')]).toBe(4);
  const commands: Command[] = [
    { type: 'produce', ship: ship.id, good: 'water', qty: 4, kind: 'make' },
    { type: 'productionOrder', ship: ship.id, order: 1, action: 'pause' },
    { type: 'setFabAuto', ship: ship.id, module: fabs[0].id, on: true },
  ];
  for (const command of commands) {
    const recorded = (c: unknown) => validEvent([0, 1, 'order', 0, 1, 1, c, 'ok', []]);
    expect(recorded(command)).toBe(true);
    expect(recorded({ ...command, extra: true })).toBe(false);
  }
});

it('routes a checked transfer through the bots before spending its inputs and shares the output with the next order', () => {
  const { state, ship, ok, make, run, view, until } = setup({ steel: 2, wafer: 2 }, parallel);
  const donor = shipAt(state, 0, works, { copper: 4 });
  donor.y += 25 * CELL;
  ok({ type: 'transfer', from: donor.id, to: ship.id, goods: { copper: 4 } });
  make('wire', 8);
  make('motor', 4);
  run(2);
  expect(view().every(o => !o.made && !o.machines.length)).toBe(true);
  expect(state.corps[0].bots.some(b => b.job?.shared)).toBe(false);
  until(() => cargoOf(ship)[g('motor')] === 4);
  const made = state.corps[0].tally!.made;
  expect([made[g('wire')], made[g('motor')]]).toEqual([8, 4]);
  expect(cargoOf(donor)[g('copper')]).toBe(0);
});

it('combines third-tier demand before whole-batch rounding and reserves shared raw stock only once', () => {
  const { ship, state, make, view, run } = setup({}, [...works.slice(0, -1), at('fab3', -4, 1)]);
  make('nav', 8);
  const bill = expand({ nav: 8 });
  expect(view()[0]).toMatchObject({ batches: bill.batches, missing: bill.raw, status: 'inputs' });
  run(10);
  expect(view()[0].machines).toHaveLength(0);
  expect(state.corps[0].tally!.made[g('nav')]).toBe(0);
  expect(ship.production?.orders).toHaveLength(1);
});

it('leaves an explicitly locked idle fab untouched and gives a new manual recipe the final say', () => {
  const { state, ship, make, view, ok, fabs, run, until } = setup({ copper: 4 });
  const part = fabs[0], module = part.id;
  ok({ type: 'setFabAuto', ship: ship.id, module, on: false });
  make('wire', 8);
  run(15);
  expect(view()[0].status).toBe('manual');
  expect(part.fab!.good).toBeNull();
  ok({ type: 'setFabAuto', ship: ship.id, module, on: true });
  until(() => part.fab!.left);
  ok({ type: 'setRecipe', ship: ship.id, module, good: 'coolant', limit: 12 });
  until(() => cargoOf(ship)[g('copper')] === 4);
  expect(part.fab).toMatchObject({ good: g('coolant'), limit: 12 });
  expect(part.fab!.work).toBeUndefined();
  expect(view()[0]).toMatchObject({ made: 0, status: 'manual' });
  check(state);
});
