import { GOODS, GOOD_INFO, type Good } from '../../../src/games/belt-foundry/shared';
import { runFreight } from '../../../src/games/belt-foundry/core/freight';
import { cancelOrder, placeOrder } from '../../../src/games/belt-foundry/core/market';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { runTraders } from '../../../src/games/belt-foundry/core/traders';
import { colonyMatch } from './fixture';

/** The exchanges of a colony match and some companies with money, for tests of what traders learn from trades. */

export const at = (good: Good) => GOODS.indexOf(good);
export const usual = (good: number) => GOOD_INFO[GOODS[good]].reference;
export const HOME = 0;
interface Memory {
  anchor?: number[];
  fair?: number[];
  target?: number[];
  heard?: unknown;
}
const memories = (state: State) => state.accounts.flatMap(({ memory }) => (memory ? [memory as Memory] : []));
/** What the traders that keep a good think it is worth, against the usual price. */
export const believed = (state: State, good: number) => Math.max(...memories(state).flatMap((m) => (m.target?.[good] ? [m.anchor![good]] : []))) / usual(good);

/** A match that began before traders weighed what they hear. */
export function asBefore(state: State): State {
  for (const memory of memories(state)) delete memory.heard;
  for (const book of state.books) delete book.talk;
  return state;
}
/** Only the exchanges run. Nothing else has a part in this. */
export const run = (state: State, ticks: number) => {
  for (let i = 0; i < ticks; i++) {
    state.tick++;
    runFreight(state);
    runTraders(state);
  }
  return state;
};
export function exchanges(seats = 2, cash = 2_000_00): State {
  const state = colonyMatch({ seats, minutes: 50 });
  for (let seat = 0; seat < seats; seat++) {
    state.accounts[seat].cash += cash;
    state.accounts[seat].capacity = 100_000;
    state.ledger.cashIn += cash;
  }
  return state;
}
/** Goods that somebody has made. */
export function make(state: State, seat: number, good: number, n: number) {
  state.accounts[seat].stock[HOME][good] += n;
  state.ledger.start[good] += n;
  state.ledger.stations[HOME].start[good] += n;
}
export const limit = (state: State, seat: number, side: 'buy' | 'sell', good: number, qty: number, price: number) =>
  placeOrder(state, seat, { kind: 'limit', side, good, station: HOME, qty, limit: price, stop: null, maxSpend: null });
export function now(state: State, seat: number, side: 'buy' | 'sell', good: number, qty: number, price: number) {
  if (qty <= 0) return;
  const placed = limit(state, seat, side, good, qty, price);
  if (placed.ok) cancelOrder(state, seat, placed.order.id);
}
export const others = (state: State, good: number, side: 'asks' | 'bids') => state.books[good][side].filter((o) => o.owner >= state.corps.length);
export const held = (state: State, seat: number, good: number) => state.accounts[seat].stock.reduce((n, here) => n + here[good], 0) + state.accounts[seat].incoming;
export function buyUp(state: State, good: number, most = Infinity) {
  for (let idle = 0; idle <= 12 && held(state, 0, good) < most; idle++) {
    const had = held(state, 0, good);
    const there = others(state, good, 'asks');
    if (there.length) now(state, 0, 'buy', good, Math.min(most - had, there.reduce((n, o) => n + o.qty - o.filled, 0)), there.at(-1)!.limit!);
    if (held(state, 0, good) > had) idle = 0;
    run(state, 10);
  }
}
export function sellOut(state: State, seat: number, good: number) {
  for (let idle = 0; idle < 60 && held(state, seat, good); idle++) {
    const [bid] = others(state, good, 'bids');
    const lies = state.accounts[seat].stock[HOME][good];
    if (bid && lies) now(state, seat, 'sell', good, Math.min(lies, bid.qty - bid.filled), bid.limit!);
    if (state.accounts[seat].stock[HOME][good] < lies) idle = 0;
    run(state, 5);
  }
}
/** One company sells another some at this price. Whatever anybody else asks less for goes to the buyer first. */
export function deal(state: State, seller: number, buyer: number, good: number, qty: number, price: number) {
  const offer = limit(state, seller, 'sell', good, qty, price);
  if (!offer.ok) return;
  const cheaper = others(state, good, 'asks').reduce((n, o) => n + (o.limit! <= price ? o.qty - o.filled : 0), 0);
  now(state, buyer, 'buy', good, offer.order.qty - offer.order.filled + cheaper, price);
  cancelOrder(state, seller, offer.order.id);
}
/** Two sell each other the same few again and again, far too dear, for everybody to see. */
export function fake(state: State, good: number, { rounds = 15, times = 3, qty = 4, wait = 12 } = {}) {
  for (let round = 0; round < rounds; round++) {
    const from = state.accounts[0].stock[HOME][good] >= qty ? 0 : 1;
    deal(state, from, 1 - from, good, qty, usual(good) * times);
    run(state, wait);
  }
}
export const cash = (state: State) => state.corps.reduce((sum, { seat }) => sum + state.accounts[seat].cash, 0);
