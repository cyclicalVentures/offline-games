import { describe, expect, it } from 'vitest';
import {
  MODULES, parseCommand, payloadHash, type Command, type FabGood, type OwnShipView, type Placed, type Stock,
} from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { cargoOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { runIndustry } from '../../src/games/belt-foundry/core/industry';
import { newMatch, upgrade } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { withProduction48 } from '../../src/games/belt-foundry/core/worksite';
import { Authority, goesBack, RULES } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { shipAt } from './colony/people-ships';
import { at, g, Scene } from './scene';

const base: Placed[] = [
  ...Array.from({ length: 13 }, (_, i) => at('corridor', i - 6, 0)),
  at('airlock', 7, 0), at('thruster', -8, 0, 2), at('quarters', -5, -2), at('command', -2, -2),
  at('reactor', 0, -2), at('largeStorage', 2, -2), at('fab2', -4, 1),
];
const core = at('automationCore', 3, 1);
const single = [...base, core];
const shop = [...single, at('fab1', -1, 1), at('fab1', 1, 1)];
const ample = { iron: 12, carbon: 8, copper: 20, silica: 8, ice: 8 };
const job = (ship: number, good: FabGood, qty: number, target: 'make' | 'maintain' = 'make') =>
  ({ type: 'automate', ship, plan: { kind: 'industry', target, good, qty } } as const);
function check(state: State) {
  expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
}
function setup(mode: 'warp' | 'colony', stock: Stock = ample, modules = shop) {
  const state = newMatch({ mode, seed: 7, match: 'automate', recipes: 2, players: [{ name: 'Test', human: true }] });
  const h = shipAt(state, 0, modules, stock);
  const ship = h.id, fabs = planOf(h).fabs, cores = h.parts.filter(p => p.type === 'automationCore');
  const own = () => viewFor(state, 0).ships[ship] as OwnShipView;
  const view = () => own().automation!;
  const ok = (c: Command) => expect(perform(state, 0, c), c.type).toMatchObject({ ok: true });
  const order = (good: FabGood, qty: number, target: 'make' | 'maintain' = 'make') => ok(job(ship, good, qty, target));
  const act = (job: number, action: 'up' | 'down' | 'pause' | 'resume' | 'cancel') =>
    ok({ type: 'automationJob', ship, job, action });
  const power = (on: boolean, i = 0) => ok({ type: 'setActive', ship, module: cores[i].id, on });
  const run = (n: number) => { for (let i = 0; i < n; i++) step(state); };
  const until = (test: () => unknown, n = 1800) => {
    for (let i = 0; i < n; i++) {
      if (test()) return;
      step(state);
    }
    throw Error(JSON.stringify({ tick: state.tick, view: view(), cargo: cargoOf(h) }));
  };
  return { state, h, ship, fabs, cores, ok, own, view, order, act, power, run, until };
}

describe.each(['warp', 'colony'] as const)('%s Automation Core', mode => {
  it('physically builds the two-slot module only after bots bring its one missing NIU', () => {
    const scene = new Scene({ mode, recipes: 2 });
    const h = scene.ship(base, { cargo: { steel: 8, wire: 4, wafer: 2, control: 2 } });
    const view = () => (viewFor(scene.state, 0).ships[h.id] as OwnShipView).automation;
    expect(scene.add(h, core)).toMatchObject({ ok: true });
    scene.run(75);
    expect(h.ghosts).toHaveLength(1);
    expect(view()).toMatchObject({ cores: 0, slots: 0 });
    scene.give(h, { niu: 1 });
    scene.until(() => !h.ghosts.length && view()?.slots === 2);
    const p = h.parts.find(p => p.type === 'automationCore')!;
    expect(MODULES.automationCore).toMatchObject({ w: 2, h: 2, energy: { use: 4 } });
    expect(MODULES.automationCore).not.toHaveProperty('posts');
    expect([p.made[g('steel')], p.made[g('wire')], p.made[g('wafer')], p.made[g('control')], p.made[g('niu')]])
      .toEqual([8, 4, 2, 2, 1]);
    expect(cargoOf(h)[g('niu')]).toBe(0);
    const start = p.energy;
    for (let i = 0; i < 10; i++) runIndustry(scene.state);
    expect(p.energy).toBe(start - 4);
    scene.check();
  });

  it('skips an infeasible target, holds two slots across reorder, and admits the next job on pause', () => {
    const { state, h, own, view, cores, order, act, run, until } = setup(mode, { copper: 4, iron: 6, carbon: 2, ice: 4 });
    order('motor', 4); // No silica. Do not consume the raw stock for a partial assembly.
    order('wire', 8);
    order('steel', 6);
    order('coolant', 6);
    const initial = hashOf(state);
    expect(view().used).toBe(0);
    expect(hashOf(state)).toBe(initial);
    run(1);
    expect(view()).toMatchObject({ slots: 2, powered: 1, cores: 1, used: 2 });
    expect(own().modules[cores[0].id].automationPowered).toBe(true);
    expect(view().jobs.map(j => j.active)).toEqual([false, true, true, false]);
    expect(view().jobs[0]).toMatchObject({ status: 'inputs', missing: { silica: 4 } });
    expect(view().jobs[3].status).toBe('queued');
    const assigned = view().jobs[1].modules;
    expect(assigned).toHaveLength(1);
    expect(own().modules[assigned[0]].fab?.work).toMatchObject({ job: 2, order: 2 });
    act(4, 'up');
    run(2);
    expect(view().jobs.filter(j => j.active).map(j => j.id)).toEqual([2, 3]);
    act(3, 'pause');
    run(1);
    expect(view().jobs.filter(j => j.active).map(j => j.id)).toEqual([2, 4]);
    act(1, 'cancel');
    act(3, 'resume');
    until(() => h.production!.orders.every(o => o.made >= o.qty));
    run(2);
    expect(view().used).toBe(0);
    expect(view().jobs.map(j => j.status)).toEqual(['done', 'done', 'done']);
    expect(state.ledger.produced[g('motor')]).toBe(0);
    check(state);
  });

  it('makes 20 motors from ore through parallel, crewed batches and survives a mid-haul save', () => {
    const { state, h, fabs, order, own, view, until } = setup(mode);
    const cash = state.accounts[0].cash;
    order('motor', 20);
    expect(own().production![0]).toMatchObject({ job: 1, batches: { steel: 2, wafer: 2, wire: 5, motor: 5 } });
    until(() => state.corps[0].bots.some(b => b.home === h.id && b.job?.task === 'supply' && b.n));
    const copy: State = JSON.parse(JSON.stringify(state));
    upgrade(copy);
    until(() => fabs.filter(p => p.fab!.left).length > 1);
    expect(view().used).toBe(1);
    until(() => cargoOf(h)[g('motor')] === 20);
    expect(view().jobs[0]).toMatchObject({ status: 'done', active: false, progress: 20 });
    expect(state.accounts[0].cash).toBe(cash);
    while (copy.tick < state.tick) step(copy);
    expect(hashOf(copy)).toEqual(hashOf(state));
    check(state);
  });

  it('pauses a paid lot on loss of power, resumes exactly once and honours manual takeover', () => {
    const { state, ship, h, order, view, ok, power, run, until, fabs, cores } = setup(mode, { copper: 8, ice: 4 }, single);
    const p = fabs[0], module = p.id;
    order('wire', 16);
    until(() => p.fab!.left);
    const remaining = p.fab!.left, stored = cores[0].energy;
    power(false);
    run(35);
    expect(cores[0].energy).toBe(stored);
    expect(view()).toMatchObject({ powered: 0, slots: 0, used: 0, jobs: [{ status: 'corePower' }] });
    expect(p.fab!.left).toBe(remaining);
    power(true);
    until(() => h.production!.orders[0].made === 8 && p.fab!.left);
    power(false);
    ok({ type: 'setRecipe', ship, module, good: 'coolant', limit: 6 });
    until(() => cargoOf(h)[g('coolant')] === 6 && cargoOf(h)[g('copper')] === 4);
    power(true);
    run(10);
    expect(view().jobs[0]).toMatchObject({ status: 'manual', active: false, progress: 8 });
    expect(cargoOf(h)[g('wire')]).toBe(8);
    check(state);
  });
});

it('uses the saved recipes to make the NIU at Fab III only in Warp', () => {
  const rooms = [...base.slice(0, -1), at('fab3', -4, 1), core];
  const parts = { steel: 4, wire: 8, wafer: 12, control: 4, stellium: 6 };
  const warp = setup('warp', parts, rooms);
  const colony = setup('colony', parts, rooms);
  expect(perform(colony.state, 0, job(colony.ship, 'niu', 1))).toMatchObject({ ok: false, code: 'notInMode' });
  expect(colony.view().jobs).toEqual([]);
  warp.order('niu', 1);
  expect(warp.own().production![0]).toMatchObject({ batches: { niu: 1 }, missing: {} });
  warp.until(() => cargoOf(warp.h)[g('niu')] === 1);
  expect(warp.view().jobs[0]).toMatchObject({ status: 'done', progress: 1 });
  check(warp.state);
  check(colony.state);
});

it('keeps basic work available without a Core and permits only one active basic target', () => {
  const { h, ship, order, view, ok, run, until, state } = setup('warp', ample, [...base, at('fab1', -1, 1)]);
  order('wire', 8);
  ok({ type: 'produce', ship, good: 'steel', kind: 'make', qty: 6 });
  ok({ type: 'produce', ship, good: 'coolant', kind: 'make', qty: 6 });
  run(1);
  expect(view().jobs[0]).toMatchObject({ status: 'noCore', active: false });
  expect(planOf(h).fabs.filter(p => p.fab!.work)).toHaveLength(1);
  until(() => cargoOf(h)[g('steel')] === 6 && cargoOf(h)[g('coolant')] === 6);
  expect(cargoOf(h)[g('wire')]).toBe(0);
  expect(cargoOf(h)[g('copper')]).toBe(20);
  check(state);
});

it('adds two slots per powered Core, yields exactly two on damage and shares each unit only once', () => {
  const { state, h, cores, view, order, act, run, until } = setup('warp', ample,
    [...shop, at('automationCore', 5, 1), at('fab1', -6, 1)]);
  order('wire', 8);
  order('steel', 6);
  order('wafer', 6);
  order('coolant', 6);
  run(1);
  expect(view()).toMatchObject({ cores: 2, powered: 2, slots: 4, used: 4 });
  expect(new Set(view().jobs.flatMap(j => j.modules)).size).toBe(4);
  hurt(state, h, cores[1], 999, h);
  run(1);
  expect(view()).toMatchObject({ cores: 1, powered: 1, slots: 2, used: 2 });
  expect(view().jobs.map(j => j.active)).toEqual([true, true, false, false]);
  act(3, 'cancel');
  until(() => h.production!.orders.every(o => o.made === o.qty));
  expect(cargoOf(h)[g('silica')]).toBe(8);
  check(state);
});

it('gives the last carbon to the first lot and releases an in-flight haul on cancel', () => {
  const { state, ship, h, order, view, ok, run, until } = setup('warp', { iron: 6, carbon: 2, silica: 4 });
  order('steel', 6);
  order('wafer', 6);
  run(1);
  expect(view().jobs[1]).toMatchObject({ active: false, status: 'inputs', missing: { carbon: 2 } });
  until(() => state.corps[0].bots.some(b => b.home === ship && b.job?.task === 'supply' && b.n));
  ok({ type: 'productionOrder', ship, order: 1, action: 'cancel' });
  expect(view().jobs.map(j => j.id)).toEqual([2]);
  until(() => cargoOf(h)[g('wafer')] === 6);
  expect(cargoOf(h)[g('iron')]).toBe(6);
  expect(cargoOf(h)[g('steel')]).toBe(0);
  check(state);
});

it('frees stocked Maintain slots and refills once after consumption, then replaces a finished job safely', () => {
  const { state, ship, h, order, view, ok, run, until } = setup('warp', { wire: 8, copper: 8, wafer: 2, steel: 2 });
  order('wire', 8, 'maintain');
  run(10);
  expect(view()).toMatchObject({ used: 0, jobs: [{ status: 'stocked', progress: 8 }] });
  order('motor', 4);
  until(() => cargoOf(h)[g('motor')] === 4 && cargoOf(h)[g('wire')] === 8);
  run(20);
  expect(view()).toMatchObject({ used: 0, jobs: [{ status: 'stocked', progress: 8 }, { status: 'done' }] });
  order('motor', 8);
  expect(view().jobs.map(j => j.id)).toEqual([1, 3]);
  ok({ type: 'automationJob', ship, job: 3, action: 'cancel' });
  expect(cargoOf(h)[g('copper')]).toBe(4);
  check(state);
});

it('allows construction to take a Core-disabled machine without waiting for the paused lot', () => {
  const { state, h, ship, order, ok, until, power, fabs } =
    setup('warp', { ice: 4, steel: 6, copper: 8, carbon: 6, silica: 6 }, single);
  const p = fabs[0];
  order('coolant', 6);
  until(() => p.fab!.left);
  const old = h.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
  ok({ type: 'refit', ship, modules: [...old, { ...at('radar', 1, 1), id: null }] });
  ok({ type: 'queueParts', ship, module: p.id, action: 'start' });
  power(false);
  until(() => !h.ghosts.length && !h.construction);
  expect(h.production!.orders[0].made).toBe(0);
  power(true);
  until(() => cargoOf(h)[g('coolant')] === 6);
  check(state);
});

it('rejects extra fields, fabricated ore, invalid endpoints and out-of-bounds plans', () => {
  const c = job(1, 'wire', 8);
  expect(parseCommand(c)).toEqual(c);
  for (const bad of [{ qty: 0 }, { qty: -1 }, { qty: 1.1 }, { qty: 100001 }, { good: 'copper' },
    { target: 'buy' }, { active: true }, { spend: 1 }]) expect(parseCommand({ ...c, plan: { ...c.plan, ...bad } })).toBeNull();
  const freight = { kind: 'freight', good: 'niu', from: { ship: 4 }, to: { station: 0 }, minStock: 0, minCargo: 1 };
  expect(parseCommand({ ...c, plan: freight })).toBeTruthy();
  for (const bad of [{ from: { ship: 4, station: 2 } }, { to: { station: -1 } }, { minStock: -1 }, { minCargo: 0 }])
    expect(parseCommand({ ...c, plan: { ...freight, ...bad } })).toBeNull();
  expect(parseCommand({ ...c, plan: { kind: 'mine', ore: 'wire', region: 0, to: { ship: 4 } } })).toBeNull();
  expect(parseCommand({ type: 'automationJob', ship: 1, job: 2, action: 'start' })).toBeNull();
});

it.each(['warp', 'colony'] as const)('%s guest alone owns the queue across a dropped session and host restart', async mode => {
  const table = openTable();
  let ship = 0;
  await table.start({ mode, rivals: 0 }, state => {
    state.project.recipes = 2;
    ship = shipAt(state, 0, shop, { copper: 4 }, 1).id;
  });
  const view = () => (table.guest.view!.ships[ship] as OwnShipView).automation!;
  const pause = { type: 'automationJob', ship, job: 1, action: 'pause' } as const;
  for (const c of [job(ship, 'wire', 24), pause]) {
    const other = table.host.send(c);
    const sent = table.guest.send(c);
    await table.advance(6);
    expect(await other).toMatchObject({ ok: false, code: 'noShip' });
    expect(await sent).toMatchObject({ ok: true });
  }
  expect((table.host.view!.ships[ship] as OwnShipView | undefined)?.automation).toBeUndefined();
  expect(view().jobs).toMatchObject([{ id: 1, progress: 0, paused: true, active: false }]);
  await table.host.close();
  await table.advance(3);
  await table.reopenHost();
  await table.pair();
  await table.advance(4);
  table.host.resume();
  table.guest.resume();
  await table.advance(40);
  expect(view().jobs).toMatchObject([{ id: 1, progress: 0, paused: true, active: false }]);
  const resumed = table.guest.send({ ...pause, action: 'resume' });
  await table.advance(8);
  const resumedReceipt = await resumed;
  expect(resumedReceipt, JSON.stringify(resumedReceipt)).toMatchObject({ ok: true });
  expect(view()).toMatchObject({ used: 1, jobs: [{ id: 1, paused: false, active: true }] });
  expect(view().jobs[0].remainingMissing).toEqual({ copper: 8 });
  expect((table.host.view!.ships[ship] as OwnShipView | undefined)?.automation).toBeUndefined();
  const cancel = table.guest.send({ ...pause, action: 'cancel' });
  await table.advance(6);
  expect(await cancel).toMatchObject({ ok: true });
  expect(view().jobs).toHaveLength(0);
  expect((table.guest.view!.ships[ship] as OwnShipView).production ?? []).toEqual([]);
  await table.guest.close();
  await table.host.close();
});

it('replays the concurrent .23 basic queue before switching rules and deduplicates a new job on retry', async () => {
  const { state, ship, ok } = setup('warp', ample, [...base, at('fab1', -1, 1)]);
  ok({ type: 'produce', ship, good: 'wire', kind: 'make', qty: 8 });
  ok({ type: 'produce', ship, good: 'steel', kind: 'make', qty: 6 });
  const { match } = state;
  const store = new MemoryStore();
  await store.commit(match, {
    slot: { match, title: '', mode: 'solo', names: [], updated: 0, tick: 0, phase: 'playing', devices: [] },
    checkpoint: { state: JSON.stringify({ ...state, schema: 25 }), tick: 0, after: 0, rules: '25.48',
      seats: state.corps.map(() => ({ last: 0, receipts: [] })) },
    journal: [{ n: 1, tick: 22, action: null }],
  });
  expect(goesBack((await store.load(match))!)).toBe(0);
  const host = await Authority.restore(store, match);
  withProduction48(() => { while (state.tick < 22) step(state); });
  expect(hashOf(host.state)).toBe(hashOf(state));
  const command = job(ship, 'coolant', 6);
  const envelope = { command, match, seat: 0, seq: 1, id: 'automate-1', hash: payloadHash(command) };
  const result = host.submit(0, envelope);
  await host.flush(true);
  const receipt = await result;
  expect(receipt).toMatchObject({ ok: true });
  // Flush on the next ten-tick journal marker, not an unsaved live frame.
  while (host.state.tick < 30) host.tick();
  await host.flush();
  expect((await store.load(match))!.checkpoint!.rules).toBe(RULES);
  const resumed = await Authority.restore(store, match);
  expect(await resumed.submit(0, envelope)).toEqual(receipt);
  const h = resumed.state.hulls.find(h => h.id === ship)!;
  expect(h.automation!.jobs).toHaveLength(1);
  expect(h.production!.orders.filter(o => o.job)).toHaveLength(1);
  expect(hashOf(resumed.state)).toBe(hashOf(host.state));
  check(resumed.state);
});

it.each(['automatic', 'basic'])('protects the steel for a paid intermediate from a new %s target', kind => {
  const { h, order, until, own, ok, run, state, fabs } = setup('warp',
    { steel: 6, wafer: 2, copper: 4, polymer: 2 }, [...single, at('fab2', -1, 1)]);
  order('motor', 4);
  until(() => fabs.some(p => p.fab!.left && p.fab!.good === g('wire')));
  if (kind === 'basic') ok({ type: 'produce', ship: h.id, kind: 'make', good: 'truss', qty: 4 });
  else order('truss', 4);
  run(2);
  expect(own().production![1].machines).toEqual([]);
  until(() => cargoOf(h)[g('motor')] === 4);
  expect(cargoOf(h)[g('steel')]).toBe(4);
  expect(h.production!.orders[1].made).toBe(0);
  check(state);
});

it('uses the available complete lots in parallel for a larger shortage without crediting unmade goods', () => {
  const { state, h, view, order, run, until, fabs } = setup('warp', { copper: 8 });
  order('wire', 100000);
  run(1);
  expect(view().jobs[0].modules).toHaveLength(2);
  expect(view().jobs[0].missing).toEqual({});
  expect(view().jobs[0].remainingMissing).toEqual({ copper: 49992 });
  expect(view().used).toBe(1);
  expect(fabs.filter(p => p.fab!.work)).toHaveLength(2);
  until(() => cargoOf(h)[g('wire')] === 16);
  run(3);
  expect(view()).toMatchObject({ used: 0, jobs: [{ progress: 16, status: 'inputs', missing: { copper: 4 } }] });
  expect(view().jobs[0].remainingMissing).toEqual({ copper: 49992 });
  check(state);
});

it('keeps unchanged fabrication time, yield and energy cost per lot', () => {
  const trial = (advanced: boolean) => {
    const { state, ship, h, cores, order, ok, until, fabs } = setup('warp', { copper: 4 }, single);
    if (advanced) order('wire', 8);
    else ok({ type: 'produce', ship, good: 'wire', qty: 8, kind: 'make' });
    until(() => fabs[0].fab!.left > 0);
    const first = state.tick;
    until(() => h.production!.orders[0].made);
    check(state);
    return [first, state.tick, h.production!.orders[0].made, fabs[0].energy, cores[0].energy];
  };
  expect(trial(true)).toEqual(trial(false));
});

it('holds a real batch at empty charge, then returns paid inputs to the unlocked manual recipe on opt-out', () => {
  const { state, ship, h, ok, order, view, until, run, cores, fabs } = setup('colony', { copper: 4 }, single);
  const p = fabs[0], module = p.id;
  ok({ type: 'setRecipe', ship, module, good: 'coolant', limit: 6 });
  ok({ type: 'setFabAuto', ship, module, on: true });
  order('wire', 8);
  until(() => p.fab!.left);
  const remaining = p.fab!.left;
  for (const part of [...planOf(h).reactors, ...cores]) {
    state.ledger.energyLost += part.energy;
    part.energy = 0;
  }
  for (const part of planOf(h).reactors) ok({ type: 'setActive', ship, module: part.id, on: false });
  run(15);
  expect(p.fab!.left).toBe(remaining);
  expect(view().used).toBe(0);
  ok({ type: 'setFabAuto', ship, module, on: false });
  until(() => cargoOf(h)[g('copper')] === 4);
  expect(p.fab).toMatchObject({ auto: false, good: g('coolant'), limit: 6, left: 0 });
  expect(h.production!.orders[0].made).toBe(0);
  check(state);
});

describe.each(['warp', 'colony'] as const)('%s editing an industrial job', mode => {
  it('reduces two paid lots to one, then extends the same completed order without paying twice', () => {
    const { state, h, ship, order, ok, view, until, fabs, run } = setup(mode, { copper: 12 });
    const resize = (qty: number) => ok({ type: 'automationJob', ship, job: 1, action: 'quantity', qty });
    order('wire', 16);
    until(() => fabs.filter(p => p.fab!.left).length === 2);
    const left = Math.min(...fabs.filter(p => p.fab!.left).map(p => p.fab!.left));
    resize(8);
    expect(fabs.filter(p => p.fab!.left).map(p => p.fab!.left)).toEqual([left]);
    until(() => cargoOf(h)[g('wire')] === 8 && cargoOf(h)[g('copper')] === 8);
    resize(4);
    expect(view().jobs).toMatchObject([{ id: 1, order: 1, progress: 8, status: 'done', plan: { qty: 4 } }]);
    resize(16);
    run(2);
    const copy = structuredClone(state);
    until(() => cargoOf(h)[g('wire')] === 16);
    while (copy.tick < state.tick) step(copy);
    expect(hashOf(copy)).toBe(hashOf(state));
    expect(cargoOf(h)[g('copper')]).toBe(4);
    expect(h.production!.orders).toMatchObject([{ id: 1, job: 1, qty: 16, made: 16 }]);
    check(state);
  });

  it('shrinks Maintain during supply, keeps pause and cancels only this target', () => {
    const { state, h, ship, order, ok, view, until, run, act } = setup(mode, { wire: 8, copper: 8 });
    const resize = (qty: number) => ok({ type: 'automationJob', ship, job: 1, action: 'quantity', qty });
    order('wire', 24, 'maintain');
    until(() => state.corps[0].bots.some(b => b.home === ship && b.job?.task === 'supply' && b.n));
    resize(8);
    until(() => cargoOf(h)[g('copper')] === 8);
    expect(view().jobs[0]).toMatchObject({ progress: 8, status: 'stocked', active: false });
    act(1, 'pause');
    resize(16);
    run(12);
    expect(view().jobs[0]).toMatchObject({ paused: true, status: 'paused', plan: { qty: 16 } });
    act(1, 'resume');
    until(() => cargoOf(h)[g('wire')] === 16);
    expect(cargoOf(h)[g('copper')]).toBe(4);
    check(state);
  });
});

it('admits quantity only on the exact industry edit and rejects stale or movement jobs', () => {
  const { ship, state, ok } = setup('warp');
  const c = { type: 'automationJob', ship, job: 1, action: 'quantity', qty: 1 } as const;
  for (const qty of [1, 100000]) expect(parseCommand({ ...c, qty })).toEqual({ ...c, qty });
  for (const qty of [0, null, undefined, -1, 1.5, 100001, '1']) expect(parseCommand({ ...c, qty })).toBeNull();
  expect(parseCommand({ ...c, action: 'pause' })).toBeNull();
  expect(parseCommand({ ...c, extra: 0 })).toBeNull();
  expect(parseCommand({ type: 'automationJob', ship, job: 1, action: 'quantity' })).toBeNull();
  expect(perform(state, 0, c)).toMatchObject({ ok: false, code: 'nothingToDo' });
  ok({ type: 'automate', ship, plan: { kind: 'mine', ore: 'iron', region: 0, to: { station: 0 } } });
  const before = hashOf(state);
  expect(perform(state, 0, c)).toMatchObject({ ok: false, code: 'nothingToDo' });
  expect(hashOf(state)).toBe(before);
});

it.each(['warp', 'colony'] as const)('%s reports whole-target shortages before choosing a feasible motor lot', mode => {
  const { state, h, order, ok, own, view, act } = setup(mode, { iron: 6, carbon: 4, copper: 4, silica: 4 });
  order('motor', 20);
  const before = hashOf(state);
  expect(view().jobs[0].missing).toEqual({});
  expect(view().jobs[0].remainingMissing).toEqual({ iron: 6, carbon: 4, copper: 16, silica: 4 });
  expect(own().production![0]).not.toHaveProperty('remainingMissing');
  expect(hashOf(state)).toBe(before);
  ok({ type: 'automationJob', ship: h.id, job: 1, action: 'quantity', qty: 4 });
  expect(view().jobs[0].remainingMissing).toEqual({});
  act(1, 'pause');
  expect(view().jobs[0]).not.toHaveProperty('remainingMissing');
});
