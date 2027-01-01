import { describe, expect, it, vi } from 'vitest';
import { CARRY, CELL, TURN, parseCommand, payloadHash, type OwnShipView, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { claimsFor } from '../../src/games/belt-foundry/core/claims';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch, SCHEMA, upgrade } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { MAP } from '../../src/games/belt-foundry/core/rules';
import { step } from '../../src/games/belt-foundry/core/step';
import type { State } from '../../src/games/belt-foundry/core/state';
import { Authority, goesBack, RULES } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { shipAt } from './colony/people-ships';
import { Scene, at, g } from './scene';
import { endow, limit, quiet } from './settled';

vi.setConfig({ testTimeout: 30_000 });
const works: Placed[] = [
  ...Array.from({ length: 13 }, (_, i) => at('corridor', i - 6, 0)),
  at('airlock', 7, 0), at('thruster', -8, 0, 2), at('quarters', -5, -2), at('command', -2, -2),
  at('reactor', 0, -2), at('largeStorage', 2, -2), at('fab2', -4, 1),
];
function setup(stock: Stock = {}, donorStock: Stock = {}) {
  const scene = new Scene({ players: 2 });
  const ship = scene.ship(works, { cargo: stock });
  const donor = scene.ship(works, { cargo: donorStock });
  const { state } = scene;
  Object.assign(ship, { x: 0, y: 330 * CELL, heading: 0 });
  Object.assign(donor, { x: 0, y: 355 * CELL, heading: 0 });
  const part = scene.part(ship, 'fab2');
  const make = (good: 'wire' | 'steel' | 'coolant' | 'truss' | null, limit: number | null = null) =>
    scene.ok({ type: 'setRecipe', ship: ship.id, module: part.id, good, limit });
  const job = (action: 'start' | 'pause' | 'cancel' | 'resume' = 'start') =>
    scene.ok({ type: 'queueParts', ship: ship.id, module: part.id, action });
  // The idle fabricator of the donor takes part by default. Some tests are about one machine only.
  const alone = () =>
    scene.ok({ type: 'setFabAuto', ship: donor.id, module: scene.part(donor, 'fab2').id, on: false });
  const shared = () => state.corps[0].bots.filter((b) => b.job?.shared);
  return { scene, ship, donor, part, make, state, job, alone, shared };
}
function replay(state: State, ticks: number) {
  const copy = JSON.parse(JSON.stringify(state)) as State;
  upgrade(copy);
  for (let i = 0; i < ticks; i++) {
    step(state);
    step(copy);
  }
  expect(problems(copy)).toEqual([]);
  expect(hashOf(copy)).toEqual(hashOf(state));
}

describe('collecting materials', () => {
  it('uses local stock first and physically fetches only the shortfall, including after a save', () => {
    const { scene, ship, donor, make, state, shared } = setup({ iron: 1, carbon: 2 }, { iron: 12 });
    make('steel', 6);
    scene.until(() => shared().some((b) => b.at.on === 'space' && !b.n));
    expect(scene.stock(donor, 'iron')).toBe(12);
    expect(shared().map((b) => b.job!.n)).toEqual([5]);
    scene.until(() => shared().some((b) => b.at.on === 'space' && b.n === CARRY));
    expect(scene.stock(donor, 'iron')).toBe(7);
    replay(state, 240);
    scene.until(() => scene.stock(ship, 'steel') === 6);
    expect(scene.stock(donor, 'iron')).toBe(7);
    expect(shared()).toHaveLength(0);
  });

  it('ignores enemies, a locked donor, a broken airlock and distant goods, and releases a missed pickup', () => {
    const { scene, ship, donor, make, shared, state } = setup({}, { copper: 8 });
    const enemy = scene.ship(works, { seat: 1, cargo: { copper: 4 } });
    Object.assign(enemy, { x: 0, y: 308 * CELL, stance: 'hold' });
    donor.y += 70 * CELL;
    make('wire', 8);
    scene.run(90);
    expect(shared()).toEqual([]);
    expect(scene.stock(enemy, 'copper')).toBe(4);
    donor.y -= 70 * CELL;
    scene.ok({ type: 'setSharing', ship: donor.id, on: false });
    scene.run(70);
    expect(shared()).toEqual([]);
    scene.ok({ type: 'setSharing', ship: donor.id, on: true });
    scene.until(() => shared().length);
    donor.y += 70 * CELL;
    scene.run(1);
    expect(shared()).toEqual([]);
    expect([...claimsFor(state, state.corps[0]).out.values()].some((b) => b[g('copper')])).toBe(false);
    donor.y -= 70 * CELL;
    scene.until(() => shared().length);
    hurt(state, donor, scene.part(donor, 'airlock'), 999, donor);
    scene.run(80);
    expect(scene.stock(ship, 'wire')).toBe(0);
    expect(scene.stock(donor, 'copper')).toBe(8);
  });

  it('reserves the donor batch for itself and splits only the surplus among competing machines', () => {
    const { scene, ship, donor, make, shared, state } = setup({}, { copper: 6 });
    const second = scene.ship(works);
    Object.assign(second, { x: 22 * CELL, y: ship.y });
    for (const h of [donor, second])
      scene.ok({ type: 'setRecipe', ship: h.id, module: scene.part(h, 'fab2').id, good: 'wire', limit: 8 });
    make('wire', 8);
    scene.run(1);
    expect(shared().reduce((sum, b) => sum + b.job!.n, 0)).toBe(2);
    scene.until(() => scene.stock(donor, 'wire') === 8);
    expect(state.ledger.consumed[g('copper')]).toBe(4);
    expect(scene.stock(ship, 'wire') + scene.stock(second, 'wire')).toBe(0);
  });

  it('takes only unheld goods from its own exchange account with no purchase', () => {
    const { scene, ship, make, state, shared } = setup();
    const depot = state.world.stations[0];
    Object.assign(ship, { x: depot.x - depot.radius - 24 * CELL, y: depot.y });
    const own = state.accounts[0];
    const before = own.cash;
    own.stock[0][g('copper')] += 6;
    state.ledger.start[g('copper')] += 6;
    state.ledger.stations[0].start[g('copper')] += 6;
    scene.ok({ type: 'placeOrder', kind: 'limit', side: 'sell', station: 0, good: 'copper', qty: 2, limit: 50_000, stop: null, maxSpend: null });
    make('wire', 8);
    scene.until(() => shared().some((b) => b.at.on === 'depot'));
    scene.until(() => scene.stock(ship, 'wire') === 8);
    expect(own.stock[0][g('copper')]).toBe(2);
    expect(own.held[0][g('copper')]).toBe(2);
    expect(own.cash).toBe(before);
  });

  it('rechecks the donor before taking the goods and releases the rest after departure', () => {
    const { scene, donor, make, shared, state } = setup({ polymer: 2 }, { steel: 8 });
    make('truss', 4);
    scene.until(() => shared().length);
    expect(scene.add(donor, at('radar', 1, 1))).toMatchObject({ ok: true });
    scene.until(() => shared().some((b) => b.n));
    expect(scene.stock(donor, 'steel')).toBe(6);
    donor.y += 100 * CELL;
    scene.run(1);
    expect(shared()).toEqual([]);
    expect(state.corps[0].bots.some((b) => b.n && b.job?.task === 'store')).toBe(true);
    scene.run(100);
    expect(scene.stock(donor, 'steel')).toBe(8);
  });

  it('does not take the same stock as a checked manual transfer', () => {
    const { scene, donor, ship, make, shared } = setup({}, { copper: 4 });
    scene.ok({ type: 'transfer', from: donor.id, to: ship.id, goods: { copper: 4 } });
    make('wire', 8);
    scene.until(() => scene.stock(ship, 'wire') === 8);
    expect(shared()).toHaveLength(0);
    expect(scene.stock(donor, 'copper')).toBe(0);
  });

  it('delivers real steel from a support ship to a firing cannon', () => {
    const { scene, donor, ship, state, shared } = setup({}, { steel: 6 });
    const gun = scene.ship([...works, at('cannon', 4, 1)]);
    Object.assign(gun, { x: 0, y: 343 * CELL, heading: 0, stance: 'hold' });
    const target = scene.hull(1);
    Object.assign(target, { x: 32 * CELL, y: gun.y, heading: TURN / 2, stance: 'hold' });
    ship.stance = 'hold';
    scene.run(80);
    expect(scene.stock(donor, 'steel')).toBe(6);
    scene.ok({ type: 'setStance', ship: gun.id, stance: 'attack' });
    scene.until(() => shared().some((b) => b.at.on === 'space' && b.n && b.good === g('steel')));
    scene.until(() => state.ledger.fired[g('steel')] > 0);
    expect(scene.stock(donor, 'steel')).toBeLessThan(6);
  });
});

describe('committed fabrication', () => {
  it('counts a paid shipment once across two sites, then follows the stock through landing and delivery', () => {
    const scene = new Scene({ players: 2, plan: MAP });
    const { state } = scene;
    quiet(state);
    scene.ok({ type: 'setSharing', ship: scene.hull().id, on: false });
    const depot = state.world.stations[1];
    const sites = [scene.ship(works), scene.ship(works)];
    for (const [i, h] of sites.entries()) {
      Object.assign(h, { x: depot.x - depot.radius - 25 * CELL, y: depot.y + i * 18 * CELL });
      expect(scene.add(h, at('smallStorage', 1, 1))).toMatchObject({ ok: true });
    }
    endow(state, 1, 'steel', 8);
    limit(scene, 1, 'sell', 'steel', 8, 10);
    limit(scene, 0, 'buy', 'steel', 8, 10, 1);
    expect(state.accounts[0].incoming).toBe(8);
    const plans = sites.map((site) => scene.own(site).materials!);
    expect(plans.map((p) => p.incoming.steel ?? 0)).toEqual([8, 0]);
    expect(plans.map((p) => p.batches.steel ?? 0)).toEqual([0, 2]);
    const cash = state.accounts[0].cash;
    scene.run(750);
    expect(sites.map((h) => h.ghosts.length).sort()).toEqual([0, 1]);
    expect(state.accounts[0].cash).toBe(cash);
    expect(state.accounts[0].incoming).toBe(0);
  });

  it('allocates a single depot balance only once across two previews and their actual jobs', () => {
    const { scene, ship, donor, state } = setup();
    const depot = state.world.stations[0];
    for (const [i, h] of [ship, donor].entries()) {
      Object.assign(h, { x: depot.x - depot.radius - 25 * CELL, y: depot.y + i * 18 * CELL });
      expect(scene.add(h, at('smallStorage', 1, 1))).toMatchObject({ ok: true });
    }
    state.accounts[0].stock[0][g('steel')] += 8;
    state.ledger.stations[0].start[g('steel')] += 8;
    state.ledger.start[g('steel')] += 8;
    const sites = [ship, donor].map((h) => scene.own(h));
    expect(sites.map((s) => s.materials!.depot.steel ?? 0)).toEqual([8, 0]);
    expect(sites.map((s) => s.materials!.batches.steel ?? 0)).toEqual([0, 2]);
    expect(sites.map((s) => Object.values(s.ghosts)[0].supply?.available.steel ?? 0)).toEqual([8, 0]);
    scene.run(350);
    expect(ship.ghosts.length + donor.ghosts.length).toBe(1);
    expect(state.accounts[0].stock[0][g('steel')]).toBe(0);
  });

  it('counts an ingredient on the way and whole batches on a helper without retooling a second fab', () => {
    const { scene, donor, ship, part, state } = setup({ steel: 6, wire: 6 }, { copper: 4, carbon: 6, silica: 6 });
    scene.ok({ type: 'setActive', ship: ship.id, module: part.id, on: false });
    expect(scene.add(ship, at('radar', 1, 1))).toMatchObject({ ok: true });
    const helper = scene.part(donor, 'fab2');
    expect(scene.own(ship).materials?.machine).toMatchObject({ ship: donor.id, module: helper.id });
    scene.ok({ type: 'queueParts', ship: ship.id, module: helper.id, action: 'start' });
    scene.until(() => helper.fab!.good === g('wire') && helper.fab!.left);
    expect(scene.own(ship).materials!.incoming.wire).toBe(8);
    expect(scene.own(ship).materials!.batches.wire).toBeUndefined();
    scene.until(() => !ship.ghosts.length && !helper.fab!.queue, 3000);
    expect(part.fab!.good).toBeNull();
    expect(state.ledger.produced[g('wire')]).toBe(8);
    expect(state.ledger.produced[g('control')]).toBe(4);
  });

  it('does not interrupt a manual batch and restores a limit even after destruction', () => {
    const { scene, state, ship, make, job, part, alone } = setup({ ice: 4, copper: 8 });
    alone();
    make('coolant', 6);
    scene.until(() => part.fab!.left);
    expect(scene.add(ship, at('radar', 1, 1))).toMatchObject({ ok: true });
    job();
    expect(part.fab!.work).toBeUndefined();
    expect(scene.own(ship)).toMatchObject({ materials: { queue: { waiting: true } }, construction: { machines: [] } });
    scene.until(() => part.fab!.good === g('wire'));
    expect(state.ledger.produced[g('coolant')]).toBe(6);
    hurt(state, ship, part, 999, ship);
    expect(ship.ghosts.find((m) => m.id === part.id)?.fab).toMatchObject({ good: g('coolant'), limit: 6 });
    scene.run(20);
    // Without a machine the job waits where its owner can see it.
    expect(scene.own(ship).construction).toMatchObject({ status: 'manual', machines: [] });
  });

  it('honours the manual stock target and never restarts an old plan after a new refit', () => {
    const { scene, ship, make, job, part, state, alone } = setup({ steel: 6, wire: 4, copper: 8, control: 4 });
    alone();
    make('wire', 4);
    expect(scene.add(ship, at('radar', 1, 1))).toMatchObject({ ok: true });
    job();
    scene.run(200);
    expect(state.ledger.produced[g('wire')]).toBe(0);
    expect(scene.stock(ship, 'copper')).toBe(8);
    expect(scene.add(ship, at('radar', 2, 1))).toMatchObject({ ok: true });
    expect(ship.construction).toBeUndefined();
    expect(part.fab!.work).toBeUndefined();
    expect(part.fab).toMatchObject({ good: g('wire'), limit: 4 });
  });

  it('expands a pooled two-tier bill, uses one fabricator, builds the room and restores the manual limit', () => {
    const { scene, ship, make, job, part, state } = setup({ steel: 6, copper: 8, carbon: 6, silica: 6 });
    make('coolant', 12);
    expect(scene.add(ship, at('radar', 1, 1))).toMatchObject({ ok: true });
    expect(scene.own(ship).materials?.batches).toEqual({ wire: 2, polymer: 1, wafer: 1, control: 1 });
    job();
    expect(part.fab!.until).toBe(state.tick + 100);
    scene.until(() => part.fab!.left);
    replay(state, 220);
    scene.until(() => !ship.ghosts.length && !ship.construction && !part.fab!.work, 3000);
    expect(scene.part(ship, 'radar')).toBeDefined();
    expect(part.fab).toMatchObject({ good: g('coolant'), limit: 12 });
    expect(state.ledger.produced[g('wire')]).toBe(16);
    expect(state.ledger.produced[g('control')]).toBe(4);
  });

  it('rejects a draft, pauses a batch, resumes it, and gives priority to a manual rewrite or cancellation', () => {
    const { scene, state, ship, make, job, part, alone } = setup({ copper: 8 });
    alone();
    const command = { type: 'queueParts', ship: ship.id, module: part.id, action: 'start' } as const;
    expect(parseCommand(command)).toEqual(command);
    expect(parseCommand({ ...command, goods: { steel: 100 } })).toBeNull();
    expect(scene.do(command)).toMatchObject({ ok: false });
    make('coolant', 12);
    expect(scene.add(ship, at('radar', 1, 1))).toMatchObject({ ok: true });
    expect(scene.do(command, 1)).toMatchObject({ ok: false });
    job();
    scene.until(() => part.fab!.left);
    job('pause');
    const left = part.fab!.left;
    scene.run(30);
    expect(part.fab!.left).toBe(left);
    job('resume');
    scene.until(() => part.fab!.left < left);
    job('cancel');
    expect(part.fab).toMatchObject({ good: g('coolant'), limit: 12 });
    expect(ship.construction).toBeUndefined();
    expect(part.fab!.work).toBeUndefined();
    job();
    make('steel', 11);
    scene.run(5);
    expect(part.fab!.work).toBeUndefined();
    job();
    scene.ok({ type: 'cancelRefit', ship: ship.id });
    expect(part.fab).toMatchObject({ good: g('steel'), limit: 11 });
    expect(ship.construction).toBeUndefined();
    expect(part.fab!.work).toBeUndefined();
    expect(problems(state)).toEqual([]);
  });
});

describe.each(['warp', 'colony'] as const)('%s table', (mode) => {
  it('uses the same bot work for human and rival seats with balanced inventories', () => {
    for (const human of [true, false]) {
      const state = newMatch({ mode, seed: 3, match: 'supply', players: [{ name: 'Test', human }] });
      const receiver = shipAt(state, 0, works);
      const donor = shipAt(state, 0, works, { copper: 4 });
      donor.y += 25 * CELL;
      const module = receiver.parts.find((p) => p.fab)!.id;
      expect(perform(state, 0, { type: 'setRecipe', ship: receiver.id, module, good: 'wire', limit: 8 })).toMatchObject({ ok: true });
      for (let i = 0; i < 10; i++) step(state);
      const trips = state.corps[0].bots.filter((b) => b.job?.shared);
      expect(trips.map((b) => b.job!.n)).toEqual([4]);
      expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
    }
  });

  it('executes a guest queue once through disconnect and restore and keeps it private', async () => {
    const table = openTable();
    let ship = 0, module = 0;
    await table.start({ mode, rivals: 0 }, (state) => {
      const hull = shipAt(state, 0, works, { steel: 6, copper: 8, carbon: 6, silica: 6 }, 1);
      ship = hull.id;
      module = hull.parts.find((p) => p.fab)!.id;
      const old = hull.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
      expect(perform(state, 1, { type: 'refit', ship, modules: [...old, { ...at('radar', 1, 1), id: null }] })).toMatchObject({ ok: true });
      expect(tallyProblems(state)).toEqual([]);
    });
    const own = () => table.guest.view!.ships[ship] as OwnShipView;
    expect(own().materials?.machine?.module).toBe(module);
    const command = { type: 'queueParts', ship, module, action: 'start' } as const;
    const other = table.host.send(command);
    const answer = table.guest.send(command);
    await table.advance(8);
    expect(await other).toMatchObject({ ok: false, code: 'noShip' });
    expect(await answer).toMatchObject({ ok: true });
    expect(own().materials?.queue).toMatchObject({ paused: false });
    expect((table.host.view!.ships[ship] as OwnShipView | undefined)?.materials).toBeUndefined();
    const pause = table.guest.send({ ...command, action: 'pause' });
    await table.advance(5);
    expect(await pause).toMatchObject({ ok: true });
    await table.host.close();
    await table.advance(3);
    await table.reopenHost();
    await table.pair();
    await table.advance(4);
    table.host.resume();
    table.guest.resume();
    await table.advance(40);
    expect(own().materials?.queue).toMatchObject({ paused: true });
    const stop = table.guest.send({ ...command, action: 'cancel' });
    await table.advance(5);
    expect(await stop).toMatchObject({ ok: true });
    expect(own().materials?.queue).toBeUndefined();
    expect(own().modules[module].fab?.good).toBeNull();
    await table.guest.close();
    await table.host.close();
  });
});

it('replays 15.34 orders without an early shared pickup, then saves one real load on the new rules', async () => {
  const { state, ship, donor, part } = setup({}, { copper: 4 });
  const { match } = state;
  const store = new MemoryStore();
  const command = { type: 'setRecipe', ship: ship.id, module: part.id, good: 'wire', limit: 8 } as const;
  const envelope = { command, match, seat: 0, seq: 1, id: 'recipe', hash: payloadHash(command) };
  const receipt = { id: 'recipe', seq: 1, tick: 0, ok: true, made: null } as const;
  await store.commit(match, {
    slot: { match, title: '', mode: 'solo', names: [], updated: 0, tick: 0, phase: 'playing', devices: [] },
    checkpoint: {
      state: JSON.stringify({ ...state, schema: 15 }), tick: 0, after: 0, rules: '15.34',
      seats: state.corps.map(() => ({ last: 0, receipts: [] })),
    },
    journal: [{ n: 1, tick: 0, action: { envelope, receipt } }, { n: 2, tick: 110, action: null }],
  });
  const old = (await store.load(match))!;
  expect(goesBack(old)).toBe(0);
  const host = await Authority.restore(store, match);
  expect(host.state.schema).toBe(SCHEMA);
  expect(host.state.tick).toBe(110);
  expect(await host.submit(0, envelope)).toEqual(receipt);
  expect(await store.load(match)).toEqual(old);
  const aboard = (s: State) => cargoOf(s.hulls.find((h) => h.id === donor.id)!)[g('copper')];
  expect(aboard(host.state)).toBe(4);
  const loads = (s: State) => s.corps[0].bots.filter((b) => b.job?.shared);
  expect(loads(host.state)).toHaveLength(0);
  for (let i = 0; i < 300 && !loads(host.state).some((b) => b.n); i++) host.tick();
  expect(loads(host.state).map((b) => b.n)).toEqual([4]);
  expect(aboard(host.state)).toBe(0);
  await host.flush();
  expect(await store.load(match)).toMatchObject({ checkpoint: { rules: RULES, after: expect.any(Number) }, journal: [] });
  const resumed = await Authority.restore(store, match);
  expect(await resumed.submit(0, envelope)).toEqual(receipt);
  expect(hashOf(resumed.state)).toBe(hashOf(host.state));
  expect(problems(resumed.state)).toEqual([]);
});
