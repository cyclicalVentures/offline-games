import { describe, expect, it, vi } from 'vitest';
import { GOODS, GOOD_INFO, payloadHash, type Command, type Envelope, type Good } from '../../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../../src/games/belt-foundry/core/audit';
import { runFreight } from '../../../src/games/belt-foundry/core/freight';
import { cancelOrder, ordersOf, placeOrder } from '../../../src/games/belt-foundry/core/market';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { runTraders } from '../../../src/games/belt-foundry/core/traders';
import { Authority } from '../../../src/games/belt-foundry/net/authority';
import { MemoryStore, type Slot } from '../../../src/games/belt-foundry/net/store';
import { colonyMatch, reopened } from './fixture';

vi.setConfig({ testTimeout: 60_000 });

const at = (good: Good) => GOODS.indexOf(good);
const usual = (good: number) => GOOD_INFO[GOODS[good]].reference;
const HOME = 0;
interface Memory {
  anchor?: number[];
  fair?: number[];
  target?: number[];
  heard?: unknown;
}
const memories = (state: State) => state.accounts.flatMap(({ memory }) => (memory ? [memory as Memory] : []));
/** What the traders that keep a good think it is worth, against the usual price. */
const believed = (state: State, good: number) => Math.max(...memories(state).flatMap((m) => (m.target?.[good] ? [m.anchor![good]] : []))) / usual(good);

/** A match that began before traders weighed what they hear. */
function asBefore(state: State): State {
  for (const memory of memories(state)) delete memory.heard;
  for (const book of state.books) delete book.talk;
  return state;
}
/** Only the exchanges run. Nothing else has a part in this. */
const run = (state: State, ticks: number) => {
  for (let i = 0; i < ticks; i++) {
    state.tick++;
    runFreight(state);
    runTraders(state);
  }
  return state;
};
function exchanges(seats = 2, cash = 2_000_00): State {
  const state = colonyMatch({ seats, minutes: 50 });
  for (let seat = 0; seat < seats; seat++) {
    state.accounts[seat].cash += cash;
    state.accounts[seat].capacity = 100_000;
    state.ledger.cashIn += cash;
  }
  return state;
}
/** Goods that somebody has made. */
function make(state: State, seat: number, good: number, n: number) {
  state.accounts[seat].stock[HOME][good] += n;
  state.ledger.start[good] += n;
  state.ledger.stations[HOME].start[good] += n;
}
const limit = (state: State, seat: number, side: 'buy' | 'sell', good: number, qty: number, price: number) =>
  placeOrder(state, seat, { kind: 'limit', side, good, station: HOME, qty, limit: price, stop: null, maxSpend: null });
function now(state: State, seat: number, side: 'buy' | 'sell', good: number, qty: number, price: number) {
  if (qty <= 0) return;
  const placed = limit(state, seat, side, good, qty, price);
  if (placed.ok) cancelOrder(state, seat, placed.order.id);
}
const others = (state: State, good: number, side: 'asks' | 'bids') => state.books[good][side].filter((o) => o.owner >= state.corps.length);
const held = (state: State, seat: number, good: number) => state.accounts[seat].stock.reduce((n, here) => n + here[good], 0) + state.accounts[seat].incoming;
function buyUp(state: State, good: number, most = Infinity) {
  for (let idle = 0; idle < 12 && held(state, 0, good) < most; idle++) {
    const had = held(state, 0, good);
    const there = others(state, good, 'asks');
    if (there.length) now(state, 0, 'buy', good, Math.min(most - had, there.reduce((n, o) => n + o.qty - o.filled, 0)), there.at(-1)!.limit!);
    if (held(state, 0, good) > had) idle = 0;
    run(state, 10);
  }
}
function sellOut(state: State, seat: number, good: number) {
  for (let idle = 0; idle < 60 && held(state, seat, good); idle++) {
    const [bid] = others(state, good, 'bids');
    const lies = state.accounts[seat].stock[HOME][good];
    if (bid && lies) now(state, seat, 'sell', good, Math.min(lies, bid.qty - bid.filled), bid.limit!);
    if (state.accounts[seat].stock[HOME][good] < lies) idle = 0;
    run(state, 5);
  }
}
/** One company sells another some at this price. Whatever anybody else asks less for goes to the buyer first. */
function deal(state: State, seller: number, buyer: number, good: number, qty: number, price: number) {
  const offer = limit(state, seller, 'sell', good, qty, price);
  if (!offer.ok) return;
  const cheaper = others(state, good, 'asks').reduce((n, o) => n + (o.limit! <= price ? o.qty - o.filled : 0), 0);
  now(state, buyer, 'buy', good, offer.order.qty - offer.order.filled + cheaper, price);
  cancelOrder(state, seller, offer.order.id);
}
/** Two sell each other the same few again and again, far too dear, for everybody to see. */
function fake(state: State, good: number, { rounds = 15, times = 3, qty = 4, wait = 12 } = {}) {
  for (let round = 0; round < rounds; round++) {
    const from = state.accounts[0].stock[HOME][good] >= qty ? 0 : 1;
    deal(state, from, 1 - from, good, qty, usual(good) * times);
    run(state, wait);
  }
}
const cash = (state: State) => state.accounts[0].cash + state.accounts[1].cash;

describe('two companies that sell each other the same few parts again and again', () => {
  /** What the two have in the end, in credits, more or less than they began with. */
  function earned(name: Good, before: boolean, way: (state: State, good: number) => void) {
    const state = exchanges();
    if (before) asBefore(state);
    run(state, 200);
    const good = at(name),
      had = cash(state);
    buyUp(state, good);
    way(state, good);
    for (const seat of [0, 1]) sellOut(state, seat, good);
    expect(problems(state)).toEqual([]);
    return Math.round((cash(state) - had) / 100);
  }
  it.each([
    ['control', 'quickly', {}],
    ['motor', 'slowly, for ten minutes', { rounds: 40, wait: 150 }],
    ['powerAssembly', 'one unit at a time', { rounds: 60, qty: 1, wait: 5 }],
  ] as const)('lose money with %s %s, where they used to gain', (name, _, how) => {
    expect(earned(name, true, (state, good) => fake(state, good, how))).toBeGreaterThan(100);
    expect(earned(name, false, (state, good) => fake(state, good, how))).toBeLessThan(0);
  });

  it('move nobody any further by going on, nor by way of a third one, nor behind a flood of other trades', () => {
    const good = at('motor');
    const start = run(exchanges(3, 50_000_00), 200);
    buyUp(start, good);
    run(start, 300);
    make(start, 0, at('wire'), 100);
    const after = (way: (state: State) => void) => {
      const state = reopened(start);
      way(state);
      return believed(state, good);
    };
    const four = (state: State, from: number, to: number) => {
      deal(state, from, to, good, 4, usual(good) * 3);
      run(state, 60);
    };
    const once = after((state) => four(state, 0, 1));
    expect(once).toBeGreaterThan(1);
    const often = after((state) => {
      for (let i = 0; i < 20; i++) four(state, i % 2, 1 - (i % 2));
    });
    expect(often).toBeLessThan(once * 1.03);
    const round = (laps: number) =>
      after((state) => {
        for (let i = 0; i < laps * 3; i++) four(state, i % 3, (i + 1) % 3);
      });
    expect(round(7)).toBeLessThan(round(1) * 1.03);
    // The list of trades and everybody's own list only go back so far. This is not where they are counted.
    const hidden = after((state) => {
      for (let i = 0; i < 20; i++) {
        deal(state, i % 2, 1 - (i % 2), good, 4, usual(good) * 3);
        for (let k = 0; k < 45; k++) deal(state, k % 2, 1 - (k % 2), at('wire'), 1, others(state, at('wire'), 'bids')[0].limit! + 1);
        run(state, 60);
      }
    });
    expect(hidden).toBeLessThan(once * 1.03);
  });
});

describe('honest trades', () => {
  /** How far traders move when somebody makes motors and sells them for this many times the usual price, a few every quarter of a minute. */
  function sales({ minutes, times = 2, buyers = 1, qty = 4, before = false, name = 'motor' as Good }: { minutes: number; times?: number; buyers?: number; qty?: number; before?: boolean; name?: Good }) {
    const good = at(name);
    const state = exchanges(1 + buyers, 200_000_00);
    if (before) asBefore(state);
    run(state, 100);
    buyUp(state, good);
    const from = believed(state, good);
    for (let i = 0; i < minutes * 4; i++) {
      make(state, 0, good, qty);
      const price = Math.max(usual(good) * times, (others(state, good, 'bids')[0]?.limit ?? 0) + 5);
      deal(state, 0, 1 + (i % buyers), good, qty, price);
      run(state, 150);
    }
    expect(problems(state)).toEqual([]);
    return believed(state, good) / from;
  }
  it('of one pair move the price in minutes, and all the way when they go on', () => {
    const five = sales({ minutes: 5 });
    expect(five).toBeGreaterThan(1.1);
    expect(five).toBeLessThan(sales({ minutes: 5, before: true }));
    expect(sales({ minutes: 20 })).toBeGreaterThan(1.5);
  });
  it('of several buyers move it further than those of one', () => {
    expect(sales({ minutes: 5, buyers: 3 })).toBeGreaterThan(sales({ minutes: 5 }) + 0.05);
  });
  it('have no ceiling of their own: a price three times as high gets nearly there', () => {
    expect(sales({ minutes: 30, times: 3, buyers: 3 })).toBeGreaterThan(2.5);
  });
  it('count the same in one piece and in many small ones, and the more the more there is', () => {
    const good = at('motor');
    const start = run(exchanges(2, 50_000_00), 200);
    buyUp(start, good);
    run(start, 300);
    const after = (...parts: number[]) => {
      const state = reopened(start);
      for (const n of parts) deal(state, 0, 1, good, n, usual(good) * 1.5);
      run(state, 100);
      return believed(state, good);
    };
    const [none, one, six] = [after(), after(1), after(6)];
    expect(one).toBeGreaterThan(none);
    expect(six).toBeGreaterThan(one + 0.02);
    expect(after(1, 1, 1, 1, 1, 1)).toBeCloseTo(six, 2);
  });
});

describe('orders as players give them', () => {
  const slot: Slot = { match: 'colony-test', title: 'Colony', mode: 'solo', names: ['A', 'B', 'C'], updated: 1, tick: 0, phase: 'play', devices: [], rules: '' } as unknown as Slot;
  const motor = at('motor');
  const order = (side: 'buy' | 'sell', qty: number, price: number, stop: number | null = null): Command => ({
    type: 'placeOrder', kind: stop === null ? 'limit' : 'stopLimit', side, good: 'motor', station: HOME, qty, limit: price, stop, maxSpend: null,
  });
  /** A table of three with enough money, in the middle of a match, on the host's phone. */
  function table(before = false) {
    const state = exchanges(3, 5_000_00);
    for (let i = 0; i < 100; i++) step(state);
    if (before) asBefore(state);
    make(state, 0, motor, 12);
    const store = new MemoryStore();
    const seats = state.corps.map(() => ({ last: 0, receipts: [] }));
    return { store, host: new Authority(state, seats, slot, store) };
  }
  async function send(host: Authority, seat: number, command: Command) {
    const seq = host.next(seat);
    const envelope: Envelope = { id: `${seat}-${seq}`, seq, seat, match: host.state.match, hash: payloadHash(command), command } as Envelope;
    const answer = host.submit(seat, envelope);
    await host.flush();
    return answer;
  }
  const between = (state: State) => {
    const { bids, asks } = state.books[motor];
    return Math.round((bids[0].limit! + asks[0].limit!) / 2);
  };

  it('fill, show and set off others exactly as before, and nobody sees who had a say', async () => {
    const seen = [];
    for (const before of [false, true]) {
      const { host } = table(before);
      const { state } = host;
      const price = between(state);
      const paid = state.accounts[1].cash;
      expect(await send(host, 2, order('buy', 1, price * 3, price))).toMatchObject({ ok: true, made: { filled: 0, open: 1 } });
      expect(await send(host, 0, order('sell', 4, price))).toMatchObject({ ok: true, made: { filled: 0, open: 4 } });
      expect(await send(host, 1, order('buy', 4, price))).toMatchObject({ ok: true, made: { filled: 4, cash: 4 * price, open: 0 } });
      expect(state.accounts[1].cash).toBe(paid - 4 * price);
      const views = [0, 1, 2].map((seat) => viewFor(state, seat));
      for (const view of views) expect(view.market.motor.trades.some(([t, p, n]) => t === state.tick && p === price && n === 4)).toBe(true);
      // The third one's order was waiting for a trade at that price.
      expect(Object.values(views[2].me.fills)).toHaveLength(1);
      expect(JSON.stringify(views)).not.toMatch(/"(talk|heard|say|anchor)"/);
      expect(problems(state)).toEqual([]);
      seen.push({ views, state: JSON.stringify(asBefore(reopened(state))) });
    }
    expect(seen[0]).toEqual(seen[1]);
  });

  it('lead to the same match when the phone closes in between', async () => {
    const play = async (closes: boolean) => {
      const { store, host: first } = table();
      let host = first;
      for (let i = 0; i < 12; i++) {
        const { state } = host;
        const seller = state.accounts[0].stock[HOME][motor] >= 4 ? 0 : 1;
        const price = between(state);
        await send(host, seller, order('sell', 4, price));
        await send(host, 1 - seller, order('buy', 4, price));
        for (let t = 0; t < 47; t++) host.tick();
        await host.flush(true);
        if (closes) host = await Authority.restore(store, state.match);
      }
      expect(Object.keys(host.state.books[motor].talk!.sides).length).toBeGreaterThan(1);
      expect(problems(host.state)).toEqual([]);
      return hashOf(host.state);
    };
    expect(await play(true)).toBe(await play(false));
  });
});

it('changes nothing in a race, nor in a colony match that began before', () => {
  const weighs = ({ accounts, books }: State) => /"(talk|heard)"/.test(JSON.stringify([accounts, books]));
  const race = newMatch({ match: 'race', seed: 5, players: [{ name: 'A', human: false }, { name: 'B', human: false }] });
  for (let i = 0; i < 600; i++) step(race);
  expect(weighs(race)).toBe(false);
  const old = asBefore(exchanges());
  for (let i = 0; i < 600; i++) step(old);
  expect(weighs(old)).toBe(false);
  expect(weighs(exchanges())).toBe(true);
  // Traders still take orders like everybody else.
  expect([...ordersOf(old, old.accounts.findIndex((a) => a.kind === 'maker'))].length).toBeGreaterThan(10);
});
