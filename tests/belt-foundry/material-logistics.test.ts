import { describe, expect, it, vi } from 'vitest';
import { CARRY, CELL, TURN, parseCommand, type OwnShipView, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { claimsFor } from '../../src/games/belt-foundry/core/claims';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { upgrade } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { step } from '../../src/games/belt-foundry/core/step';
import type { State } from '../../src/games/belt-foundry/core/state';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { shipAt } from './colony/people-ships';
import { Scene, at, g } from './scene';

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
  const shared = () => state.corps[0].bots.filter((b) => b.job?.shared);
  return { scene, ship, donor, part, make, state, job, shared };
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
    make('wire', 8);
    scene.until(() => shared().some((b) => b.at.on === 'depot'));
    scene.until(() => scene.stock(ship, 'wire') === 8);
    expect(own.stock[0][g('copper')]).toBe(2);
    expect(own.cash).toBe(before);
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
  it('expands a pooled two-tier bill, uses one fabricator, builds the room and restores the manual limit', () => {
    const { scene, ship, make, job, part, state } = setup({ steel: 6, copper: 8, carbon: 6, silica: 6 });
    make('coolant', 12);
    expect(scene.add(ship, at('radar', 1, 1))).toMatchObject({ ok: true });
    expect(scene.own(ship).materials?.batches).toEqual({ wire: 2, polymer: 1, wafer: 1, control: 1 });
    job();
    expect(part.fab!.until).toBe(state.tick + 100);
    scene.until(() => part.fab!.left);
    replay(state, 220);
    scene.until(() => !ship.ghosts.length && !part.fab!.queue, 3000);
    expect(scene.part(ship, 'radar')).toBeDefined();
    expect(part.fab).toMatchObject({ good: g('coolant'), limit: 12 });
    expect(state.ledger.produced[g('wire')]).toBe(16);
    expect(state.ledger.produced[g('control')]).toBe(4);
  });

  it('rejects a draft, pauses a batch, resumes it, and gives priority to a manual rewrite or cancellation', () => {
    const { scene, state, ship, make, job, part } = setup({ copper: 8 });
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
    expect(part.fab!.queue).toBeUndefined();
    job();
    make('steel', 11);
    scene.run(5);
    expect(part.fab!.queue).toBeUndefined();
    job();
    scene.ok({ type: 'cancelRefit', ship: ship.id });
    expect(part.fab).toMatchObject({ good: g('steel'), limit: 11 });
    expect(part.fab!.queue).toBeUndefined();
    expect(problems(state)).toEqual([]);
  });
});

describe.each(['warp', 'colony'] as const)('%s table', (mode) => {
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
