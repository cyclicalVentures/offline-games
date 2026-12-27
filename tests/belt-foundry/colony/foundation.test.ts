import { describe, expect, it, vi } from 'vitest';
import { hashOf, problems } from '../../../src/games/belt-foundry/core/audit';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import {
  COLONY_MODULES,
  COLONY_STARTER,
  GOODS,
  MODULES,
  TREASURY,
  bomOf,
  buildableIn,
  distance,
  exchanges,
  goodsIn,
  inspect,
  parseCommand,
  stackSize,
  strangersIn,
  ticks,
  type Command,
  type ModuleDef,
} from '../../../src/games/belt-foundry/shared';
import { colonyMatch, pass, reopened } from './fixture';

const players = [{ name: 'A', human: true }, { name: 'B', human: true }];

// Whole matches with several companies take longer than five seconds on a busy computer.
vi.setConfig({ testTimeout: 60_000 });

describe('two games', () => {
  it('keeps the warp race free of everything that belongs to the colony', () => {
    const state = newMatch({ match: 'w', seed: 3, players });
    expect(state.mode).toBe('warp');
    expect(state.colony).toBeUndefined();
    expect(state.world.stations).toHaveLength(2);
    expect(state.world.reach).toBeUndefined();
    expect(state.accounts.some((a) => a.kind === 'colony')).toBe(false);
    for (const good of ['water', 'food', 'cultures', 'lattice'] as const) {
      expect(goodsIn('warp')).not.toContain(good);
      expect(state.ledger.start[GOODS.indexOf(good)]).toBe(0);
    }
    for (const type of COLONY_MODULES) expect(buildableIn('warp')).not.toContain(type);
    const view = viewFor(state, 0);
    expect(view.mode).toBe('warp');
    expect(view.colony).toBeUndefined();
  });
  it('refuses orders of the other game', () => {
    const state = newMatch({ match: 'w', seed: 3, players });
    const [hull] = state.hulls;
    const orders: Command[] = [
      { type: 'board', ship: hull.id, count: 1 },
      { type: 'disembark', ship: hull.id, people: null, least: null },
      { type: 'deal', ship: hull.id, side: 'sell', good: 'steel', qty: 1, limit: null },
      { type: 'rescue', ship: hull.id, rock: null },
      { type: 'extend' },
      { type: 'placeOrder', kind: 'limit', side: 'buy', good: 'food', station: 0, qty: 1, limit: 100, stop: null, maxSpend: null },
      { type: 'refit', ship: hull.id, modules: [...hull.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot })), { id: null, type: 'cabin', x: 3, y: 3, rot: 0 }] },
    ];
    for (const order of orders) {
      expect(parseCommand(order), order.type).toEqual(order);
      expect(perform(state, 0, order), order.type).toMatchObject({ ok: false, code: 'notInMode' });
    }
    const storage = hull.parts.find((p) => p.store)!;
    expect(perform(state, 0, { type: 'setStorage', ship: hull.id, module: storage.id, allow: ['iron', 'food'] })).toMatchObject({ ok: false, code: 'notInMode' });
    expect(perform(state, 0, { type: 'setStorage', ship: hull.id, module: storage.id, allow: ['iron'] }).ok).toBe(true);
  });
  it('has no warp drive and no old storage room in a colony match', () => {
    const rooms = buildableIn('colony');
    for (const type of ['storage', 'batteryRoom', 'warpCore', 'manifold', 'warpGnc'] as const) expect(rooms).not.toContain(type);
    for (const type of COLONY_MODULES) expect(rooms).toContain(type);
    expect(strangersIn('colony', [{ type: 'corridor' }, { type: 'storage' }, { type: 'storage' }])).toEqual(['storage']);
    const state = colonyMatch();
    const [hull] = state.hulls;
    const modules = [...hull.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot })), { id: null, type: 'corridor' as const, x: -5, y: 3, rot: 0 as const }, { id: null, type: 'storage' as const, x: -4, y: 3, rot: 0 as const }];
    expect(perform(state, 0, { type: 'refit', ship: hull.id, modules })).toMatchObject({ ok: false, code: 'badLayout', layout: 'oldRoom' });
  });
});

describe('the catalogue of a colony match', () => {
  const def = (type: keyof typeof MODULES) => MODULES[type] as ModuleDef;
  it('has the sizes that were decided', () => {
    expect(def('cabin')).toMatchObject({ w: 2, h: 2, berths: 2 });
    expect(def('cafeteria').service!.places).toHaveLength(5);
    expect(def('cafeteria').bins).toEqual({ food: 10, water: 5 });
    expect(def('recHall')).toMatchObject({ w: 8, h: 4, mass: 120 });
    expect(def('recHall').service!.places).toHaveLength(4);
    expect([def('smallStorage').storage!.slots, def('largeStorage').storage!.slots, def('denseStorage').storage!.slots]).toEqual([8, 16, 40]);
    expect([def('smallBattery').battery!.store, def('latticeBattery').battery!.store]).toEqual([1500, 3000]);
    expect([stackSize('food'), stackSize('water'), stackSize('cultures'), stackSize('iron')]).toEqual([5, 5, 20, 20]);
  });
  it('takes lattice for five rooms, and only there', () => {
    const { project } = colonyMatch();
    const warp = newMatch({ match: 'w', seed: 7, players }).project;
    const more = { bigReactor: 6, fab3: 8, largeThruster: 6, heavyBeam: 4, heavyShield: 4 } as const;
    for (const [type, lattice] of Object.entries(more) as [keyof typeof more, number][]) {
      expect(bomOf(type, project)).toEqual({ ...MODULES[type].bom, lattice });
      expect(bomOf(type, warp)).toEqual(MODULES[type].bom);
    }
  });
  it('starts with a ship that works', () => {
    expect(inspect(COLONY_STARTER.modules, colonyMatch().project).issues).toEqual([]);
  });
});

describe('a colony match', () => {
  it('has a colony as far from one exchange as from the other', () => {
    for (const seats of [1, 2, 3, 4]) {
      const { world } = colonyMatch({ seats });
      expect(exchanges(world)).toBe(2);
      const [a, b, colony] = world.stations;
      expect(colony.colony).toBe(true);
      expect(Math.abs(distance(a.x, a.y, colony.x, colony.y) - distance(b.x, b.y, colony.x, colony.y))).toBeLessThan(10);
      expect(distance(0, 0, colony.x, colony.y)).toBeLessThan(world.reach!);
    }
  });
  it('has all of its money from the start, and never gets more', () => {
    const state = colonyMatch({ seats: 4, humans: 1 });
    expect(state.accounts.find((a) => a.kind === 'colony')!.cash).toBe(TREASURY);
    const all = state.accounts.reduce((sum, a) => sum + a.cash, 0);
    pass(state, 1500);
    expect(state.accounts.reduce((sum, a) => sum + a.cash, 0)).toBe(all);
    expect([state.ledger.cashIn, state.ledger.cashOut]).toEqual([0, 0]);
  });
  it('goes on after a save as if nothing had happened', () => {
    const state = pass(colonyMatch({ seats: 3, humans: 1 }), 300);
    const other = reopened(state);
    expect(hashOf(pass(other, 700))).toBe(hashOf(pass(state, 700)));
  });
  it('keeps no goods for companies at the colony and takes no orders there', () => {
    const state = colonyMatch();
    const { station } = state.colony!;
    expect(perform(state, 0, { type: 'placeOrder', kind: 'limit', side: 'buy', good: 'steel', station, qty: 1, limit: 5000, stop: null, maxSpend: null })).toMatchObject({ ok: false, code: 'noTarget' });
    expect(perform(state, 0, { type: 'expandDepot', station })).toMatchObject({ ok: false, code: 'noTarget' });
  });
  it('ends when the time is up. The most money wins, and only the host can make it longer', () => {
    const state = colonyMatch({ minutes: 30 });
    expect(state.colony!.clock.ends).toBe(ticks(30 * 60));
    expect(perform(state, 0, { type: 'extend' })).toMatchObject({ ok: false, code: 'notOver' });
    state.colony!.clock.ends = 40;
    pass(state, 60);
    expect(state.result).toEqual({ tick: 40, winners: [0, 1], reason: 'cash' });
    expect(state.tick).toBe(40);
    const before = { ...structuredClone(state), result: null };
    expect(perform(state, 1, { type: 'extend' })).toMatchObject({ ok: false, code: 'notHost' });
    expect(perform(state, 0, { type: 'extend' }).ok).toBe(true);
    // Nothing but the clock is any different, and the news about it.
    expect(state.colony!.clock).toMatchObject({ ends: 40 + ticks(20 * 60), extended: [40] });
    expect({ ...state, colony: 0, corps: 0 }).toEqual({ ...before, colony: 0, corps: 0 });
    pass(reopened(state), 30);
    expect(problems(state)).toEqual([]);
  });
});
