import { describe, expect, it, vi } from 'vitest';
import { CELL, GOODS, quote, type Command, type Good } from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch, upgrade } from '../../src/games/belt-foundry/core/match';
import { freeSpace, storedBy } from '../../src/games/belt-foundry/core/market';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { ONE_STATION } from './scene';

vi.setConfig({ testTimeout: 60_000 });

const g = (good: Good) => GOODS.indexOf(good);
const setup = { match: 'm', seed: 5, practice: false, players: [0, 1, 2, 3].map((i) => ({ name: 'P' + i, human: true })) };
const start = () => newMatch(setup);
const ok = (state: State, command: Command, seat = 0) => expect(perform(state, seat, command)).toMatchObject({ ok: true });
const buy = (good: Good, station: number, qty: number): Command => ({ type: 'placeOrder', kind: 'market', side: 'buy', good, station, qty, limit: null, stop: null, maxSpend: null });
/** Puts the first ship of a seat beside a station, at rest. */
const bring = (state: State, station: number, seat = 0) => {
  const hull = state.hulls.find((h) => h.owner === seat)!;
  const s = state.world.stations[station];
  Object.assign(hull, { x: s.x + s.radius + 22 * CELL, y: s.y, vx: 0, vy: 0, route: [] });
  return hull;
};
const run = (state: State, ticks: number) => {
  for (let i = 0; i < ticks; i++) step(state);
};

describe('goods at several stations', () => {
  it('traders split what they have, and have as much together as with one station', () => {
    const one = newMatch(setup, ONE_STATION),
      two = start();
    expect(two.world.stations).toHaveLength(2);
    two.accounts.forEach((account, i) => {
      expect(account.stock).toHaveLength(2);
      expect(account.cash).toBe(one.accounts[i].cash);
      GOODS.forEach((_, k) => expect(account.stock.reduce((n, here) => n + here[k], 0)).toBe(one.accounts[i].stock[0][k]));
    });
    expect(problems(two)).toEqual([]);
  });

  it('a buy only takes what lies at its own station, though it is cheaper somewhere else', () => {
    const state = start();
    run(state, 60);
    // At station 1 somebody sells iron far cheaper than anybody.
    state.accounts[1].stock[1][g('iron')] += 10;
    state.ledger.start[g('iron')] += 10;
    state.ledger.stations[1].start[g('iron')] += 10;
    ok(state, { type: 'placeOrder', kind: 'limit', side: 'sell', good: 'iron', station: 1, qty: 10, limit: 1, stop: null, maxSpend: null }, 1);
    const cash = state.accounts[1].cash;
    const before = state.accounts[0].cash;
    ok(state, buy('iron', 0, 5));
    expect(state.accounts[0].stock.map((here) => here[g('iron')])).toEqual([5, 0]);
    expect(before - state.accounts[0].cash).toBeGreaterThan(5);
    expect(state.accounts[1].cash).toBe(cash);
    expect(problems(state)).toEqual([]);
  });

  it('what was bought at one station cannot be picked up or sold at another one', () => {
    const state = start();
    run(state, 60);
    ok(state, buy('iron', 1, 6));
    const hull = bring(state, 0);
    run(state, 5);
    expect(viewFor(state, 0).ships[hull.id]).toMatchObject({ near: { station: 0 } });
    expect(perform(state, 0, { type: 'transfer', from: 'depot', to: hull.id, goods: { iron: 6 } })).toEqual({ ok: false, code: 'noGoods' });
    expect(perform(state, 0, { ...buy('iron', 0, 6), side: 'sell' } as Command)).toEqual({ ok: false, code: 'noGoods' });
    bring(state, 1);
    run(state, 5);
    const had = cargoOf(hull)[g('iron')];
    ok(state, { type: 'transfer', from: 'depot', to: hull.id, goods: { iron: 6 } });
    run(state, 600);
    expect(cargoOf(hull)[g('iron')]).toBe(had + 6);
    expect(state.accounts[0].stock.every((here) => !here[g('iron')])).toBe(true);
    expect(problems(state)).toEqual([]);
  });

  it('a load that was begun at one station does not go on at the next one', () => {
    const state = start();
    run(state, 60);
    ok(state, buy('iron', 0, 6));
    ok(state, buy('iron', 1, 6));
    const hull = bring(state, 0);
    run(state, 5);
    ok(state, { type: 'transfer', from: 'depot', to: hull.id, goods: { iron: 6 } });
    bring(state, 1);
    run(state, 600);
    expect(state.accounts[0].stock.map((here) => here[g('iron')])).toEqual([6, 6]);
    expect(Object.values(viewFor(state, 0).me.transfers)).toMatchObject([{ station: 0, state: 'outOfRange' }]);
  });

  it('there is one limit for the goods at all stations together', () => {
    const state = start();
    const [account] = state.accounts;
    account.stock.forEach((here, i) => {
      here[g('iron')] += 180;
      state.ledger.start[g('iron')] += 180;
      state.ledger.stations[i].start[g('iron')] += 180;
    });
    expect(storedBy(account)).toBe(360);
    expect(freeSpace(state, 0)).toBe(account.capacity - 360);
    const more = { type: 'placeOrder', kind: 'limit', side: 'buy', good: 'iron', qty: account.capacity - 359, limit: 1, stop: null, maxSpend: null } as const;
    for (let station = 0; station < 2; station++) expect(perform(state, 0, { ...more, station })).toEqual({ ok: false, code: 'depotFull' });
    ok(state, { ...more, station: 1, qty: account.capacity - 360 });
    expect(problems(state)).toEqual([]);
  });

  it('notices goods that got from one station to another by themselves', () => {
    const state = start();
    run(state, 60);
    const maker = state.accounts.find((a) => a.kind === 'maker')!;
    maker.stock[0][g('ice')] -= 1;
    maker.stock[1][g('ice')] += 1;
    expect(problems(state).filter((p) => p.startsWith('ice at station'))).toHaveLength(2);
  });

  it('refuses a station that is not there', () => {
    const state = start();
    const [hull] = state.hulls;
    expect(perform(state, 0, buy('iron', 2, 1))).toEqual({ ok: false, code: 'noTarget' });
    expect(perform(state, 0, { type: 'visitDepot', ship: hull.id, station: 2, queue: false })).toEqual({ ok: false, code: 'noTarget' });
    ok(state, { type: 'visitDepot', ship: hull.id, station: 1, queue: false });
    const s = state.world.stations[1];
    expect(Math.hypot(hull.route[0].x - s.x, hull.route[0].y - s.y)).toBeLessThan(s.safe);
  });

  it('shows every offer with its station, best price first', () => {
    const state = start();
    run(state, 200);
    const { asks, depth } = viewFor(state, 0).market.iron;
    expect(asks.map(([p]) => p)).toEqual([...asks.map(([p]) => p)].sort((a, b) => a - b));
    expect([...new Set(asks.map(([, , s]) => s))].sort()).toEqual([0, 1]);
    expect(depth.asks).toHaveLength(2);
    const all = quote({ ...viewFor(state, 0).market.iron }, 'buy', 1, 1e4);
    expect(all).toMatchObject({ filled: depth.asks[0] + depth.asks[1], apart: depth.asks[0] });
  });

  it('a match with stations is not changed by what brings older ones into shape', () => {
    const state = start();
    const before = JSON.stringify(state);
    upgrade(state);
    expect(JSON.stringify(state)).toBe(before);
  });
});
