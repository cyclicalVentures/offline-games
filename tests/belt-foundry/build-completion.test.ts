import { describe, expect, it } from 'vitest';
import { CELL, STARTER, addStock, inspect, coreBill, ghostBill, repairBill, payloadHash, units, type Command, type OwnShipView, type GameMode, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, inventory, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { STEEL, bag, pour } from '../../src/games/belt-foundry/core/bag';
import { stationBy } from '../../src/games/belt-foundry/core/claims';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { cargoOf, partCentre } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { outcome } from '../../src/games/belt-foundry/ui/outcome';
import { Plan, intended } from '../../src/games/belt-foundry/ui/plan';
import { siteBill, outstanding, budget } from '../../src/games/belt-foundry/ui/parts';
import { ghostInfo, plannedRoom, status } from '../../src/games/belt-foundry/ui/inspection';
import { at } from './scene';
import { perform } from '../../src/games/belt-foundry/core/orders';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { put, roomFor } from '../../src/games/belt-foundry/core/store';
import { countGift, takeStock } from '../../src/games/belt-foundry/core/tally';
import { shipAt } from './colony/people-ships';

function yard(mode: GameMode) {
  const state = newMatch({ match: 'yard', seed: 11, mode, players: [{ name: 'Builder', human: true }] });
  const ship = shipAt(state, 0, STARTER.modules);
  const depot = state.world.stations[0];
  Object.assign(ship, { x: depot.x + depot.radius + 28 * CELL, y: depot.y, heading: 0 });
  expect(stationBy(state, ship)).toBe(0);
  return { state, ship };
}
function deliver(state: State, stock: Stock) {
  const added = bag(stock);
  pour(state.accounts[0].stock[0], added);
  pour(state.ledger.start, added);
  pour(state.ledger.stations[0].start, added);
  countGift(state.corps[0], added);
}
const own = (state: State, ship: Hull) => viewFor(state, 0).ships[ship.id] as OwnShipView;
const extend = (ship: Hull): Command => ({
  type: 'refit', ship: ship.id,
  modules: [
    ...ship.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot })),
    ...[at('smallStorage', -4, 3), at('corridor', -5, 3), at('corridor', -5, 4)].map(p => ({ ...p, id: null })),
  ],
});
const check = (state: State) => expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
describe.each(['warp', 'colony'] as const)('%s construction', (mode) => {
  it('counts each delivery once through a host restore and a duplicate Apply', async () => {
    const { state, ship } = yard(mode);
    const store = new MemoryStore();
    const host = new Authority(state, [{ last: 0, receipts: [] }], {
      match: state.match, phase: 'playing', tick: 0, title: '', mode: 'solo', names: ['Builder'], updated: 0, devices: [],
    }, store);
    const command = extend(ship);
    const envelope = { match: state.match, id: 'apply', seq: 1, seat: 0, hash: payloadHash(command), command };
    const submitted = host.submit(0, envelope);
    await host.flush(true);
    const receipt = await submitted;
    expect(receipt.ok).toBe(true);
    expect(ship.ghosts).toHaveLength(3);
    expect(await host.submit(0, envelope)).toEqual(receipt);
    for (let i = 0; i < 50; i++) host.tick();
    expect(ship.ghosts).toHaveLength(3);
    deliver(state, { steel: 3 });
    const initial = own(state, ship);
    const rooms = Object.values(initial.ghosts);
    expect(rooms.reduce((n, g) => n + units(g.supply!.available), 0)).toBe(3);
    expect(rooms.reduce((n, g) => n + units(g.supply!.owned), 0)).toBe(12); // Nine more aboard the distant starter.
    expect(plannedRoom(rooms[1])).not.toContain('Missing');
    expect(siteBill(viewFor(state, 0), ship.id, initial)).toContain('Bring 9');
    for (let i = 0; i < 100 && !state.corps[0].bots.some(b => b.job?.task === 'build' && b.n); i++) host.tick();
    const carried = own(state, ship);
    expect(units(outstanding(carried))).toBe(9);
    expect(carried.shortfall).toEqual({ steel: 9 });
    const botRoom = Object.values(carried.ghosts).find(g => g.incoming.steel === 2)!;
    expect(ghostBill(botRoom)).toEqual({});
    expect(ghostInfo(botRoom)).toContain('On the way');
    expect(ghostInfo(botRoom)).toContain('Nothing to buy or make');
    await host.flush(true);
    const resume = await Authority.restore(store, state.match);
    expect(await resume.submit(0, envelope)).toEqual(receipt);
    const copy = resume.state.hulls.find(h => h.id === ship.id)!;
    expect(own(resume.state, copy).ghosts).toEqual(carried.ghosts);
    for (let i = 0; i < 500; i++) resume.tick();
    expect(copy.ghosts.length).toBeGreaterThan(0);
    expect(outstanding(own(resume.state, copy))).toEqual({ steel: 9 });
    deliver(resume.state, { steel: 9 });
    for (let i = 0; i < 800 && copy.ghosts.length; i++) resume.tick();
    expect(copy.ghosts).toHaveLength(0);
    expect(copy.parts.length).toBe(ship.parts.length + 3);
    expect(await resume.submit(0, envelope)).toEqual(receipt);
    check(resume.state);
  });

  function staged() {
    const { state, ship } = yard(mode);
    const modules = ship.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
    const drop: Command = { type: 'refit', ship: ship.id, modules };
    deliver(state, { steel: 12 });
    expect(perform(state, 0, { ...drop, modules: [...modules, { ...at('largeStorage', -5, 3), id: null }] }).ok).toBe(true);
    const [plan] = ship.ghosts;
    for (let i = 0; i < 600 && plan.made[STEEL] < 12; i++) step(state);
    expect(plan.made[STEEL]).toBe(12);
    expect(own(state, ship).ghosts[plan.id].wanting).toEqual({ steel: 4 });
    expect(cargoOf(ship)[STEEL]).toBe(0);
    // Reconcile while the goods are built into the plan, as happens at a trade.
    const [corp] = state.corps;
    expect(takeStock(state, corp, corp.tally!)[STEEL]).toBe(0);
    expect(corp.tally!.returned[STEEL]).toBe(0);
    check(state);
    return { state, ship, drop, corp };
  }

  it('returns the twelve staged steel once through a plan edit, journal replay and checkpoint restore', async () => {
    const { state, ship, drop, corp } = staged();
    const before = inventory(state);
    const partial = structuredClone(state);
    expect(perform(partial, 0, { type: 'concede' }).ok).toBe(true);
    const during = viewFor(partial, 0).report!.companies[0];
    expect(during.tally!.returned).toEqual({});
    const store = new MemoryStore();
    const host = new Authority(state, [{ last: 0, receipts: [] }], {
      match: state.match, phase: 'playing', tick: state.tick, title: '', mode: 'solo', names: ['Builder'], updated: 0, devices: [],
    }, store);
    await host.flush(true);
    const envelope = { match: state.match, id: 'drop', seq: 1, seat: 0, hash: payloadHash(drop), command: drop };
    const submitted = host.submit(0, envelope);
    await host.flush();
    const receipt = await submitted;
    expect(receipt.ok).toBe(true);
    expect(cargoOf(ship)[STEEL]).toBe(12);
    expect(inventory(state)).toEqual(before);
    check(state);
    expect(corp.tally!.returned[STEEL]).toBe(12);

    expect((await store.load(state.match))!.journal).toHaveLength(1);
    const replay = await Authority.restore(store, state.match);
    expect(await replay.submit(0, envelope)).toEqual(receipt);
    expect(hashOf(replay.state)).toBe(hashOf(state));
    await replay.flush(true);
    const restored = await Authority.restore(store, state.match);
    expect(await restored.submit(0, envelope)).toEqual(receipt);
    expect(hashOf(restored.state)).toBe(hashOf(state));
    check(restored.state);
    expect(viewFor(restored.state, 0).report).toBeUndefined();
    expect(perform(restored.state, 0, { type: 'concede' }).ok).toBe(true);
    const view = viewFor(restored.state, 0);
    const after = view.report!.companies[0];
    expect(after.tally!.returned).toEqual({ steel: 12 });
    expect(after.tally!.made).toEqual({});
    expect(after.tally!.gathered).toEqual({});
    expect(after.goods.steel).toBe(during.goods.steel! + 12);
    const value = 12 * view.report!.prices.steel!;
    expect(after.worth.goods - during.worth.goods).toBe(value);
    expect(during.worth.ships - after.worth.ships).toBe(value);
    expect(outcome(view, 'goods')).toMatch(/Materials from ship edits.*Steel<\/th><td>12<\/td>/);
  });

  it('counts only the part of a dropped plan that fits and leaves the rest for pickup', () => {
    const { state, ship, drop, corp } = staged();
    const [store, other] = ship.parts.filter(p => p.store);
    expect(perform(state, 0, { type: 'setStorage', ship: ship.id, module: other.id, allow: [] }).ok).toBe(true);
    const fill = put(store, STEEL, roomFor(store, STEEL) - 5);
    state.ledger.start[STEEL] += fill;
    countGift(corp, bag({ steel: fill }));
    const before = inventory(state);
    expect(perform(state, 0, drop).ok).toBe(true);
    expect(cargoOf(ship)[STEEL]).toBe(fill + 5);
    expect(corp.tally!.returned[STEEL]).toBe(5);
    expect(state.piles.filter(p => p.good === STEEL).reduce((n, p) => n + p.n, 0)).toBe(7);
    expect(inventory(state)).toEqual(before);
    check(state);
  });

  it('keeps the separate cancel-all command a spill, with no return aboard', () => {
    const { state, ship, corp } = staged();
    const before = inventory(state);
    expect(perform(state, 0, { type: 'cancelRefit', ship: ship.id }).ok).toBe(true);
    expect(cargoOf(ship)[STEEL]).toBe(0);
    expect(corp.tally!.returned[STEEL]).toBe(0);
    expect(state.piles.filter(p => p.good === STEEL).reduce((n, p) => n + p.n, 0)).toBe(12);
    expect(inventory(state)).toEqual(before);
    check(state);
  });

  it('does not spend a bot pickup twice or complete a cancelled plan', () => {
    const { state, ship } = yard(mode);
    deliver(state, { steel: 4 });
    expect(perform(state, 0, { type: 'transfer', from: 'depot', to: ship.id, goods: { steel: 4 } }).ok).toBe(true);
    for (let i = 0; i < 100 && !state.corps[0].bots.some(b => b.job?.task === 'transfer' && b.n); i++) step(state);
    expect(state.corps[0].bots.some(b => b.job?.task === 'transfer' && b.n)).toBe(true);
    expect(perform(state, 0, extend(ship)).ok).toBe(true);
    expect(own(state, ship).buildStock?.steel).toBeUndefined();
    const initial = ship.parts.length;
    for (let i = 0; i < 500; i++) step(state);
    expect(ship.parts.length).toBe(initial + 2);
    expect(outstanding(own(state, ship))).toEqual({ steel: 8 });
    deliver(state, { steel: 8 });
    for (let i = 0; i < 100 && !state.corps[0].bots.some(b => b.job?.task === 'build' && b.n); i++) step(state);
    expect(state.corps[0].bots.some(b => b.job?.task === 'build' && b.n)).toBe(true);
    expect(perform(state, 0, { type: 'cancelRefit', ship: ship.id }).ok).toBe(true);
    for (let i = 0; i < 400; i++) step(state);
    expect(ship.parts.length).toBe(initial + 2);
    expect(ship.ghosts).toHaveLength(0);
    check(state);
  });

  it('uses one depot share across the construction panel and both edit previews', () => {
    const { state, ship } = yard(mode);
    const second = shipAt(state, 0, STARTER.modules);
    Object.assign(second, { x: ship.x, y: ship.y + 18 * CELL, heading: 0 });
    expect(stationBy(state, second)).toBe(0);
    for (const h of [ship, second]) expect(perform(state, 0, extend(h)).ok).toBe(true);
    deliver(state, { steel: 3 });
    const v = viewFor(state, 0);
    const shares = [ship, second].map(({ id }) => {
      const s = v.ships[id] as OwnShipView;
      const edit = new Plan(v, id, 'refit', intended(s));
      const { funds } = budget(v, id, edit);
      expect(funds.near.steel ?? 0).toBe(Object.values(s.ghosts).reduce((n, g) => n + (g.supply?.available.steel ?? 0), 0));
      return funds.near.steel ?? 0;
    });
    expect(shares[0] + shares[1]).toBe(3);
    check(state);
  });

  it('subtracts parts promised to repairs without putting them into machine bins', () => {
    const { state, ship } = yard(mode);
    ship.collect = false;
    const drill = ship.parts.find(p => p.type === 'drill')!;
    hurt(state, ship, drill, 160, partCentre(ship, drill));
    const bill = own(state, ship).modules[drill.id].lacks!;
    expect(units(bill)).toBeGreaterThan(0);
    deliver(state, bill);
    for (let i = 0; i < 120 && !state.corps[0].bots.some(b => b.job?.task === 'repair' && b.n); i++) step(state);
    const pending = own(state, ship);
    const m = pending.modules[drill.id];
    expect(units(m.repairing!)).toBeGreaterThan(0);
    expect(units(repairBill(m)) + units(m.repairing!)).toBe(units(m.lacks!));
    expect(outstanding(pending)).toEqual(repairBill(m));
    for (let i = 0; i < 1200 && drill.hp < 200; i++) step(state);
    expect(drill.hp).toBe(200);
    expect(outstanding(own(state, ship))).toEqual({});
    check(state);
  });

  it('waits out of range and resumes from shared stock when the ship returns', () => {
    const { state, ship } = yard(mode);
    const home = ship.x;
    ship.x += 150 * CELL;
    expect(perform(state, 0, extend(ship)).ok).toBe(true);
    deliver(state, { steel: 12 });
    for (let i = 0; i < 230; i++) step(state);
    expect(ship.ghosts).toHaveLength(3);
    expect(outstanding(own(state, ship))).toEqual({ steel: 12 });
    expect(siteBill(viewFor(state, 0), ship.id, own(state, ship))).toContain('Bring 12');
    ship.x = home;
    for (let i = 0; i < 900 && ship.ghosts.length; i++) step(state);
    expect(ship.ghosts).toHaveLength(0);
    check(state);
  });

  it('keeps the original builder hauling from its depot when the new crew cannot reach it', () => {
    const { state, ship } = yard(mode);
    const order = { type: 'buildShip' as const, near: ship.id, x: ship.x + 32 * CELL, y: ship.y, heading: 0, blueprint: STARTER };
    expect(perform(state, 0, order)).toEqual({ ok: false, code: 'coreShort' });
    deliver(state, coreBill(STARTER.modules, state.project));
    expect(perform(state, 0, order)).toMatchObject({ ok: true });
    const site = state.hulls.at(-1)!;
    for (let i = 0; i < 3600 && site.foundation; i++) step(state);
    check(state);
    expect(stationBy(state, site)).toBeNull();
    expect(site.foundation).toBe(false);
    expect(site.ghosts.length).toBeGreaterThan(0);
    const full = inspect(STARTER.modules, state.project).bom;
    deliver(state, addStock({ ...full }, coreBill(STARTER.modules, state.project), -1));
    for (let i = 0; i < 3600 && site.ghosts.length; i++) step(state);
    check(state);
    expect(site.ghosts).toHaveLength(0);
  });
});

it('separates the next batch from what is loaded or in transit to the machine', () => {
  const machine: OwnShipView['modules'][number] = {
    type: 'fab1', x: 0, y: 0, rot: 0, health: 100, on: true, priority: 'medium',
    status: { state: 'blocked', blockers: [{ code: 'noMaterial', good: 'iron', have: 2, need: 6, supply: 'coming' }] },
    input: { stock: { iron: 2 }, incoming: { iron: 3 }, want: { iron: 12 } },
  };
  const text = status(machine);
  expect(text).toContain('2 iron ore loaded of 6');
  expect(text).toContain('3 on the way');
  expect(text).toContain('1 still needed');
});
