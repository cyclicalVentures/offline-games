import { afterEach, describe, expect, it, vi } from 'vitest';
import { hashOf } from '../../../src/games/belt-foundry/core/audit';
import { stockOf } from '../../../src/games/belt-foundry/core/colony/economy/accounts';
import { MINUTE, OPENING, PLAN, WATER, usual } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { reserve, tiersNow } from '../../../src/games/belt-foundry/core/colony/economy/offers';
import { HOLD, SUPPLY, WANTED, mostFor, newScarce, priceAt, watch, worthAt } from '../../../src/games/belt-foundry/core/colony/economy/supply';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { alone, busy, cashIn, hereOf, match, sell, wrong } from './economy-hands';

vi.setConfig({ testTimeout: 120_000 });
const on = { ...SUPPLY };
afterEach(() => void Object.assign(SUPPLY, on));

const LOOK = PLAN.every / MINUTE;
const bid = (state: State) => tiersNow(hereOf(state), WATER, 'buy')[0]?.[0] ?? 0;
/** So many people, and so much water. What is taken away or added counts as if it had always been like that. */
function town(people: number, water: number, tick = 12 * MINUTE) {
  const state = match(3, 50);
  alone(state, tick);
  const { town, station } = state.colony!;
  const more = water - state.accounts[town.account].stock[station][WATER];
  town.people = people;
  town.homes = 60;
  state.accounts[town.account].stock[station][WATER] += more;
  state.ledger.start[WATER] += more;
  state.ledger.stations[station].start[WATER] += more;
  return state;
}

describe('the price for a store that runs out', () => {
  const look = { stock: 20, use: { must: 10, more: 0, floor: 0 }, inbound: 0, had: 0, base: 200, most: 20_000 };
  const looks = (n: number, change: Partial<typeof look> = {}, from = newScarce(WATER)) => {
    let s = from;
    for (let i = 0; i < n; i++) s = watch(s, { ...look, ...change }, LOOK);
    return s;
  };
  it('is higher the fewer minutes are left, and nothing with enough in store', () => {
    const parts = [0, 1, 3, 6, 10, 15, WANTED - 0.1].map(worthAt);
    parts.forEach((p, i) => i && expect(p).toBeLessThan(parts[i - 1]));
    expect(parts.at(-1)).toBeGreaterThan(1);
    expect(worthAt(WANTED)).toBe(0);
    expect(priceAt(10 * WANTED, 10, 200, 5, 1e6)).toBe(0);
  });
  it('goes up only while nobody comes, a little at every look, and not on the first ones', () => {
    expect(looks(3).urgent).toBe(1000);
    const after = [5, 10, 20].map((n) => looks(n).urgent);
    expect(after[0]).toBeGreaterThan(1000);
    expect(after[1]).toBeGreaterThan(after[0]);
    expect(after[2]).toBeGreaterThan(after[1]);
    // Never by more than a tenth at once.
    expect(looks(11).urgent / looks(10).urgent).toBeLessThanOrEqual(1.1 + 1e-3);
    // With enough in store it never starts.
    expect(looks(40, { stock: 400 }).urgent).toBe(1000);
  });
  it('comes down step by step once somebody has brought enough, and holds while bots carry it in', () => {
    const high = looks(25);
    const eased = [1, 5, 20].map((n) => looks(n, { stock: 400, had: 380 }, high).urgent);
    expect(eased[0]).toBeLessThan(high.urgent);
    expect(eased[0]).toBeGreaterThan(high.urgent * 0.8);
    expect(eased[1]).toBeLessThan(eased[0]);
    // After ten minutes a tenth of it is left at most.
    expect(eased[2] - 1000).toBeLessThan((high.urgent - 1000) / 10);
    expect(looks(1, { inbound: 300 }, high).urgent).toBeLessThanOrEqual(high.urgent);
    // A few barrels do not end it. They only make it wait.
    const few = looks(1, { had: 5 }, high);
    expect(few.urgent).toBeLessThan(high.urgent);
    expect(few.urgent).toBeGreaterThan(high.urgent * 0.9);
  });
  it('is limited by what the colony can go on paying, and by nothing else', () => {
    const [rich, poor] = [5_000_000, 100_000].map((cash) => {
      const most = mostFor(WATER, cash, 20, 4);
      return priceAt(0, 10, 200, looks(200, { most }).urgent / 1000, most);
    });
    expect(rich).toBeGreaterThan(200 * 4.5 * 3);
    expect(poor).toBeLessThan(rich / 2);
    // Twice as many people, about half as much for each barrel.
    expect(mostFor(WATER, 5_000_000, 40, 4)).toBeLessThan(mostFor(WATER, 5_000_000, 20, 4) * 0.7);
  });
  it('hardly notices an offer at the exchange that is only there for a moment', () => {
    const calm = looks(10);
    const flash = watch(calm, { ...look, base: 280 }, LOOK);
    expect(flash.base - calm.base).toBeLessThanOrEqual(8);
    // What stays there for long does count.
    expect(looks(60, { base: 280 }).base).toBeGreaterThan(270);
  });
});

describe('a colony that nobody brings water', () => {
  it('starts to pay more before the time that a trip takes, and goes on until the last barrel and after it', () => {
    const state = town(10, 200);
    const bids: { water: number; bid: number }[] = [];
    for (let i = 0; i < 30; i++) {
      alone(state, MINUTE);
      bids.push({ water: stockOf(hereOf(state), WATER), bid: bid(state) });
    }
    const at = (water: number) => bids.find((b) => b.water <= water)!.bid;
    expect(at(100)).toBeGreaterThan(at(180) * 1.5);
    expect(at(50)).toBeGreaterThan(at(100) * 1.3);
    expect(at(0)).toBeGreaterThan(usual(WATER) * 9);
    expect(wrong(state)).toEqual([]);
  });
  it('gets nothing out of thin air, and pays with the money it has', () => {
    const state = town(20, 100);
    const all = cashIn(state);
    for (let i = 0; i < 14; i++) {
      const before = stockOf(hereOf(state), WATER);
      alone(state, MINUTE);
      expect(stockOf(hereOf(state), WATER)).toBeLessThanOrEqual(before);
    }
    const high = bid(state);
    const { n, cash } = sell(state, 0, 'water', 60);
    expect(n).toBe(60);
    expect(cash).toBeGreaterThan(60 * usual(WATER) * 2);
    expect(cash).toBeLessThan(60 * high);
    expect(cashIn(state)).toBe(all);
    // With water for some minutes in store it takes back a part of it at once, and more with every look.
    expect(bid(state)).toBeLessThan(high);
    sell(state, 1, 'water', 300);
    alone(state, 8 * MINUTE);
    expect(bid(state)).toBeLessThan(high / 2);
    expect(cashIn(state)).toBe(all);
    expect(wrong(state)).toEqual([]);
  });
  it('keeps the money for it back from everything else, more of it when water is dear', () => {
    const state = town(20, 100);
    const calm = reserve(state.colony!.town);
    alone(state, 14 * MINUTE);
    expect(reserve(state.colony!.town)).toBeGreaterThan(calm * 1.5);
    expect(reserve(state.colony!.town)).toBeLessThan(state.accounts[state.colony!.town.account].cash / 2);
  });
  it('has books in which every cent is a sale, a purchase or a fare', () => {
    const state = town(10, 120);
    const { town: folk } = state.colony!;
    const account = state.accounts[folk.account];
    const opening = account.cash;
    busy(state, 30 * MINUTE);
    const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
    const [exports, imports, fares] = [sum(folk.dealings.map((d) => d.paid)), sum(folk.dealings.map((d) => d.earned)), sum(folk.fares)];
    expect(Math.min(imports, fares)).toBeGreaterThan(0);
    expect(opening + exports - imports - fares).toBe(account.cash);
  });
  it('goes on the same after it was saved in the middle, with the prices as they were', () => {
    const plain = busy(town(15, 80), 20 * MINUTE);
    expect(plain.colony!.town.supply![WATER].urgent).toBeGreaterThan(1000);
    const saved = JSON.parse(JSON.stringify(plain)) as State;
    expect(hashOf(busy(saved, 26 * MINUTE))).toBe(hashOf(busy(plain, 26 * MINUTE)));
  });
  it('goes on with an older save that knows nothing of this, and gives it no water', () => {
    SUPPLY.holds = false;
    const old = JSON.parse(JSON.stringify(busy(town(15, 80), 20 * MINUTE))) as State;
    expect(old.colony!.town.supply).toBeUndefined();
    SUPPLY.holds = true;
    const [water, all] = [stockOf(hereOf(old), WATER), cashIn(old)];
    alone(old, PLAN.every);
    expect(stockOf(hereOf(old), WATER)).toBeLessThanOrEqual(water);
    expect(old.colony!.town.supply![WATER].urgent).toBe(1000);
    expect(cashIn(old)).toBe(all);
    alone(old, 8 * MINUTE);
    expect(old.colony!.town.supply![WATER].urgent).toBeGreaterThan(1000);
    expect(wrong(old)).toEqual([]);
  });
  it('has more to begin with only in a new match', () => {
    const state = match();
    const { town, station } = state.colony!;
    expect(state.accounts[town.account].stock[station][WATER]).toBe(OPENING.stock.water);
    expect(HOLD.minutes).toBe(15);
  });
});
