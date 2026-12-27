import { describe, expect, it, vi } from 'vitest';
import { CHANGE, MODULES, distance, inspect, type ModuleDef, type Placed } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { REFERENCE, bag } from '../../src/games/belt-foundry/core/bag';
import { MAP, FIRMS } from '../../src/games/belt-foundry/core/rules';
import { hullsOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { shift } from './lab/yards';

vi.setConfig({ testTimeout: 120_000 });

const put = (type: Placed['type'], x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const walk = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, 0));
const recipes = ['steel', 'wire', 'wafer'] as const;
/** The same rooms, the machines at the far end of a long corridor or right beside the storage room and the reactor. */
const LONG = FIRMS.plans[0].modules;
const SHORT = [
  put('airlock', -6, 0, 2),
  ...walk(-5, 5),
  put('storage', -5, -2),
  put('reactor', -5, 1, 2),
  put('quarters', 4, -2),
  put('command', 4, 1),
  put('fab1', -2, -2),
  put('fab1', 0, -2),
  put('fab1', 2, -2),
  put('thruster', 6, 0),
];
const stock = { iron: 1200, copper: 800, silica: 800, carbon: 800 };

/** Ticks in which nobody at the table does anything, and how much each factory traded and ran in the last ten minutes. */
function quiet(minutes: number) {
  const state = newMatch({ match: 'quiet', seed: 11004, players: ['A', 'B', 'C'].map((name) => ({ name, human: true })) });
  const last = state.firms!.map(() => ({ ran: 0, trades: 0, changes: 0 }));
  const from = (minutes - 10) * 600;
  let before: number[] = [];
  const look = () => state.firms!.map(({ hull }) => planOf(hull).fabs.map((p) => ({ ...p.fab! })));
  let was = look();
  while (state.tick < minutes * 600) {
    if (state.tick === from) before = state.firms!.map((f) => state.accounts[f.account].nextFill);
    step(state);
    const now = look();
    state.firms!.forEach(({ hull, makes }, i) => {
      if (state.tick > from && now[i].some((f) => f.left)) last[i].ran++;
      planOf(hull).fabs.forEach(({ type }, k) => {
        const { good, until } = now[i][k];
        if (good === was[i][k].good) return;
        last[i].changes++;
        // Never in the middle of a batch, and setting it up takes as long as a player waits for it.
        expect(was[i][k].left).toBe(0);
        const wait = CHANGE[(MODULES[type] as ModuleDef).fab!.tier] * 10;
        expect(until ?? state.tick).toBe(state.tick + wait);
        expect(makes).toContain(good);
      });
    });
    was = now;
  }
  state.firms!.forEach((f, i) => (last[i].trades = state.accounts[f.account].nextFill - before[i]));
  return { state, last };
}

describe('a neutral factory', () => {
  it.each(FIRMS.plans.map((p) => [p.name, p] as const))('is a ship like any other: %s', (_, { modules, recipes }) => {
    const { issues, bots, posts } = inspect(modules);
    expect(issues).toEqual([]);
    expect(posts).toBeLessThan(bots);
    expect(modules.filter((m) => m.type.startsWith('fab'))).toHaveLength(recipes.length);
  });

  it('makes as much as the same factory of a player, and the way through it decides how much', () => {
    const make = (owner: 'player' | 'firm', modules: readonly Placed[]) => {
      const { made, brought, state } = shift({ owner, modules, recipes, stock, ticks: 6000 });
      expect(problems(state)).toEqual([]);
      return { made, brought };
    };
    const long = make('firm', LONG),
      short = make('firm', SHORT);
    expect(make('player', LONG)).toEqual(long);
    expect(make('player', SHORT)).toEqual(short);
    const all = (goods: object) => Object.values(goods).reduce((a: number, b: number) => a + b, 0);
    expect(all(short.brought)).toBeGreaterThan(all(long.brought) * 1.1);
  });

  it.each(FIRMS.plans.slice(1).map((p) => [p.name, p] as const))('makes as much for a player as for nobody: %s', (_, { modules, recipes }) => {
    const stock = { steel: 400, wire: 600, polymer: 200, wafer: 300, control: 200, stellium: 80 };
    const [firm, player] = (['firm', 'player'] as const).map((owner) => shift({ owner, modules, recipes, stock, ticks: 3000 }));
    expect(problems(firm.state)).toEqual([]);
    expect(problems(player.state)).toEqual([]);
    expect(Object.values(firm.made).every((n) => n > 0)).toBe(true);
    expect([player.made, player.brought]).toEqual([firm.made, firm.brought]);
  });

  const begin = (seats: number) => newMatch({ match: 'firms', seed: 11001, players: Array.from({ length: seats }, (_, i) => ({ name: 'P' + i, human: true })) });

  it.each([[1, 1], [2, 2], [4, 3], [8, 3]])('is there in small numbers: with %i companies there are %i', (seats, firms) => {
    const state = begin(seats);
    expect(state.firms).toHaveLength(firms);
    expect(problems(state)).toEqual([]);
    for (const { hull, station } of state.firms!) {
      const at = state.world.stations[station];
      expect(distance(hull.x, hull.y, at.x, at.y)).toBeGreaterThan(at.radius);
      // Nobody else's ship is there, and none looks for its place there.
      const { ok } = perform(state, 0, { type: 'visitDepot', ship: hullsOf(state, 0)[0].id, station, queue: false });
      expect(ok).toBe(true);
      const [goal] = hullsOf(state, 0)[0].route;
      expect(distance(goal.x, goal.y, hull.x, hull.y)).toBeGreaterThan(planOf(hull).radius + planOf(hullsOf(state, 0)[0]).radius);
    }
  });
  it('is not in the practice game, nor in a match that began without any', () => {
    expect(newMatch({ match: 'p', seed: 1, players: [{ name: 'A', human: true }], practice: true }).firms).toBeUndefined();
    const { firms: _, ...without } = MAP;
    const state = newMatch({ match: 'o', seed: 1, players: [{ name: 'A', human: true }] }, without);
    for (let i = 0; i < 50; i++) step(state);
    expect(viewFor(state, 0).factories).toBeUndefined();
  });

  it('is known to everybody and in nobody\'s race, sight or aim', () => {
    const state = begin(4);
    for (let i = 0; i < 300; i++) step(state);
    const views = [0, 1, 2, 3].map((seat) => viewFor(state, seat));
    for (const v of views) {
      expect(v.factories).toEqual(views[0].factories);
      expect(Object.keys(v.corps)).toHaveLength(4);
      for (const { hull } of state.firms!) {
        expect(v.ships[hull.id]).toBeUndefined();
        expect(v.contacts[hull.id]).toBeUndefined();
        expect(perform(state, v.seat, { type: 'attack', ship: hullsOf(state, v.seat)[0].id, target: hull.id, module: hull.parts[0].id }).ok).toBe(false);
        expect(perform(state, v.seat, { type: 'setRecipe', ship: hull.id, module: hull.parts[0].id, good: null, limit: null }).ok).toBe(false);
      }
    }
    expect(Object.values(views[0].factories!).map((f) => f.makes)).toEqual(FIRMS.plans.map((p) => [...p.recipes]));
  });

  it('still works and trades after half an hour in which no company sells anything, and changes to what pays, at the same cost as a player', () => {
    const { state, last } = quiet(30);
    expect(problems(state)).toEqual([]);
    for (const [i, { name }] of state.firms!.entries()) {
      expect(last[i].ran, name).toBeGreaterThan(300);
      expect(last[i].trades, name).toBeGreaterThan(0);
    }
    expect(last.reduce((n, l) => n + l.changes, 0)).toBeGreaterThan(2);
  });
  it('and the traders tell what they earned when the match is over, and nobody before', () => {
    const state = begin(2);
    for (let i = 0; i < 3000; i++) step(state);
    expect(viewFor(state, 0).report).toBeUndefined();
    for (const seat of [0, 1]) perform(state, seat, { type: 'concede' });
    step(state);
    const { neutral } = viewFor(state, 1).report!;
    expect(neutral!.map((n) => n.kind).sort()).toEqual(['firm', 'firm', 'maker', 'maker', 'quant', 'quant']);
    for (const { name, cash, goods, bought, sold } of neutral!) {
      const { deals, cash: now } = state.accounts.find((a) => a.name === name)!;
      expect(cash).toBe(now - deals!.cash);
      expect(Number.isFinite(goods)).toBe(true);
      if (!Object.keys(bought).length && !Object.keys(sold).length) expect(cash).toBe(0);
    }
  });

  it('makes again what it had given up, once buyers offer more for it', () => {
    const state = begin(2);
    const [firm] = state.firms!;
    const account = state.accounts[firm.account];
    // It remembers a bad price for everything it can make, and has nothing left to sell that could teach it better.
    account.memory = { gets: bag(), seen: account.nextFill - 1 };
    for (const g of firm.makes) (account.memory as { gets: number[] }).gets[g] = Math.round(REFERENCE[g] / 2);
    account.stock[firm.station] = bag();
    for (const part of firm.hull.parts) {
      if (part.store) part.store.fill(null);
      if (part.input) part.input = bag();
      if (part.output) part.output = bag();
    }
    let ran = 0;
    for (let i = 0; i < 9000; i++) {
      step(state);
      if (i > 6000 && planOf(firm.hull).fabs.some((p) => p.fab!.left)) ran++;
    }
    expect(ran).toBeGreaterThan(300);
  });

  it('works with what it has, trades in the one book, and goes on to the last unit after a save', () => {
    let state = begin(4);
    const money = state.firms!.map((f) => state.accounts[f.account].cash);
    const copies: State[] = [];
    for (let i = 0; i < 3600; i++) {
      step(state);
      if (i === 700 || i === 2111) copies.push(JSON.parse(JSON.stringify(state)));
    }
    expect(problems(state)).toEqual([]);
    for (const copy of copies) {
      while (copy.tick < state.tick) step(copy);
      expect(hashOf(copy)).toBe(hashOf(state));
    }
    for (const [i, firm] of state.firms!.entries()) {
      const { cash, fills } = state.accounts[firm.account];
      expect(fills.length, firm.name).toBeGreaterThan(0);
      expect(cash).toBeGreaterThanOrEqual(0);
      // No money but what others paid for its goods.
      const sum = fills.reduce((n, l) => n + (l.side === 'sell' ? 1 : -1) * l.qty * l.price, 0);
      if (state.accounts[firm.account].nextFill <= 40) expect(cash).toBe(money[i] + sum);
    }
  });
});
