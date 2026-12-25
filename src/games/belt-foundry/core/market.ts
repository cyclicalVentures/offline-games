import { GOODS, TICK_RATE, type OrderKind, type RejectCode, type Side } from '../shared';
import { bag, total, type Bag } from './bag';
import { notify } from './notices';
import type { Account, Book, Order, State } from './state';

const MAX_OPEN = 40;
const KEEP_FILLS = 40;
const KEEP_CLOSED = 20;
const KEEP_TRADES = 20;
const KEEP_CANDLES = 60;
const CANDLE = 60 * TICK_RATE;

export interface Ticket {
  kind: OrderKind;
  side: Side;
  good: number;
  qty: number;
  limit: number;
  stop: number | null;
  maxSpend: number | null;
}

export const newBooks = (): Book[] =>
  GOODS.map(() => ({ bids: [], asks: [], stops: [], last: null, volume: 0, trades: [], candles: [] }));

export function newAccount(
  kind: Account['kind'],
  cash: number,
  capacity: number,
  stock: Bag = bag(),
): Account {
  return {
    kind,
    cash,
    cashHeld: 0,
    stock,
    held: bag(),
    incoming: 0,
    capacity,
    level: 0,
    nextOrder: 1,
    closed: [],
    fills: [],
    nextFill: 1,
    memory: null,
  };
}

/** Depot stock and space that robots already on a job will take or fill. */
export function robotClaims(state: State, owner: number): { out: Bag; space: number } {
  const out = bag();
  let space = 0;
  for (const { job } of state.corps[owner]?.workers ?? []) {
    if (!job || job.good === null) continue;
    if (job.from === 'depot' && (job.step === 'toSource' || job.step === 'loading')) out[job.good] += job.n;
    if (job.to === 'depot') space += job.n;
  }
  return { out, space };
}
export const freeCash = (account: Account) => account.cash - account.cashHeld;
export const freeGoods = (state: State, owner: number, good: number) => {
  const { stock, held } = state.accounts[owner];
  return stock[good] - held[good] - robotClaims(state, owner).out[good];
};
export const freeSpace = (state: State, owner: number) => {
  const { capacity, stock, incoming } = state.accounts[owner];
  return capacity - total(stock) - incoming - robotClaims(state, owner).space;
};

const open = (order: Order) => order.qty - order.filled;
const better = (a: Order, b: Order) =>
  a.limit === b.limit ? a.sequence < b.sequence : a.side === 'buy' ? a.limit > b.limit : a.limit < b.limit;

export function* ordersOf(state: State, owner: number): Generator<Order> {
  for (const book of state.books)
    for (const side of [book.bids, book.asks, book.stops])
      for (const order of side) if (order.owner === owner) yield order;
}

/** Checks and reserves everything the order could use, then lets it trade. */
export function placeOrder(
  state: State,
  owner: number,
  ticket: Ticket,
): { ok: true; order: Order } | { ok: false; code: RejectCode } {
  const account = state.accounts[owner];
  const { kind, side, good, qty, limit, stop, maxSpend } = ticket;
  if (account.kind === 'corp' && [...ordersOf(state, owner)].length >= MAX_OPEN)
    return { ok: false, code: 'tooManyOrders' };
  let hold = 0;
  if (side === 'buy') {
    const free = freeCash(account);
    // A market order never spends past its price limit or its budget. Holding
    // only what it can afford keeps a generous limit from being refused.
    hold = kind === 'market' ? Math.min(qty * limit, maxSpend ?? free) : qty * limit;
    if (hold > free || free <= 0) return { ok: false, code: 'noCash' };
    if (freeSpace(state, owner) < qty) return { ok: false, code: 'depotFull' };
    account.cashHeld += hold;
    account.incoming += qty;
  } else {
    if (freeGoods(state, owner, good) < qty) return { ok: false, code: 'noGoods' };
    account.held[good] += qty;
  }
  const order: Order = {
    id: account.nextOrder++,
    owner,
    kind,
    side,
    good,
    qty,
    filled: 0,
    limit,
    stop,
    hold,
    cash: 0,
    placed: state.tick,
    sequence: state.sequence++,
    state: stop === null ? 'open' : 'waiting',
  };
  if (stop !== null) state.books[good].stops.push(order);
  else settle(state, [order]);
  return { ok: true, order };
}

/** Works through an incoming order, then any stops its trades wake, in order. */
function settle(state: State, queue: Order[]) {
  for (let order = queue.shift(); order; order = queue.shift()) {
    const book = state.books[order.good];
    const woken = order.state === 'waiting';
    if (woken) {
      order.state = 'open';
      order.sequence = state.sequence++;
    }
    const met = match(state, book, order, queue);
    if (woken && order.filled) report(state, order);
    if (!open(order)) close(state, order, 'filled');
    else if (met || order.kind === 'market' || order.kind === 'stop') close(state, order, 'cancelled');
    else {
      const side = order.side === 'buy' ? book.bids : book.asks;
      const at = side.findIndex((other) => better(order, other));
      side.splice(at < 0 ? side.length : at, 0, order);
    }
  }
}

/** Tells the owner about a trade that happened while the order was waiting: its first units, and its end. */
function report(state: State, order: Order) {
  notify(state, order.owner, {
    code: open(order) ? 'orderPartial' : 'orderFilled',
    urgent: false,
    good: order.good,
    n: order.filled,
    price: Math.round(order.cash / order.filled),
  });
}

/** Returns true if the order stopped because it met its owner's own order. */
function match(state: State, book: Book, order: Order, queue: Order[]): boolean {
  const others = order.side === 'buy' ? book.asks : book.bids;
  while (open(order) && others.length) {
    const resting = others[0];
    if (order.side === 'buy' ? resting.limit > order.limit : resting.limit < order.limit) break;
    if (resting.owner === order.owner) return true;
    let n = Math.min(open(order), open(resting));
    if (order.kind === 'market' && order.side === 'buy')
      n = Math.min(n, Math.floor(order.hold / resting.limit));
    if (!n) break;
    const price = resting.limit;
    const untouched = !resting.filled;
    fill(state, order, n, price);
    fill(state, resting, n, price);
    record(state, book, order.side, n, price);
    if (untouched || !open(resting)) report(state, resting);
    if (!open(resting)) {
      others.shift();
      close(state, resting, 'filled');
    }
    const woken = book.stops.filter((s) => (s.side === 'buy' ? price >= s.stop! : price <= s.stop!));
    if (woken.length) {
      book.stops = book.stops.filter((s) => !woken.includes(s));
      for (const { owner, good, stop } of woken)
        notify(state, owner, { code: 'stopTriggered', urgent: false, good, price: stop! });
      queue.push(...woken);
    }
  }
  return false;
}

function fill(state: State, order: Order, n: number, price: number) {
  const account = state.accounts[order.owner];
  const cash = n * price;
  if (order.side === 'buy') {
    const release = order.kind === 'market' ? cash : n * order.limit;
    order.hold -= release;
    account.cashHeld -= release;
    account.cash -= cash;
    account.incoming -= n;
    account.stock[order.good] += n;
  } else {
    account.held[order.good] -= n;
    account.stock[order.good] -= n;
    account.cash += cash;
  }
  order.filled += n;
  order.cash += cash;
  if (account.kind === 'institution') return;
  account.fills.push({
    id: account.nextFill++,
    tick: state.tick,
    order: order.id,
    side: order.side,
    good: order.good,
    qty: n,
    price,
  });
  if (account.fills.length > KEEP_FILLS) account.fills.shift();
}

function record(state: State, book: Book, side: Side, qty: number, price: number) {
  book.last = { price, qty, tick: state.tick };
  book.volume += qty;
  book.trades.push([state.tick, price, qty, side]);
  if (book.trades.length > KEEP_TRADES) book.trades.shift();
  const start = state.tick - (state.tick % CANDLE);
  const candle = book.candles.at(-1);
  if (candle?.[0] === start) {
    candle[2] = Math.max(candle[2], price);
    candle[3] = Math.min(candle[3], price);
    candle[4] = price;
    candle[5] += qty;
  } else {
    book.candles.push([start, price, price, price, price, qty]);
    if (book.candles.length > KEEP_CANDLES) book.candles.shift();
  }
}

/** Gives back whatever the unfilled part still holds. */
function close(state: State, order: Order, end: 'filled' | 'cancelled') {
  const account = state.accounts[order.owner];
  if (order.side === 'buy') {
    account.cashHeld -= order.hold;
    account.incoming -= open(order);
    order.hold = 0;
  } else account.held[order.good] -= open(order);
  order.state = end;
  if (account.kind === 'maker' || account.kind === 'quant') return;
  account.closed.push(order);
  if (account.closed.length > KEEP_CLOSED) account.closed.shift();
}

export function cancelOrder(state: State, owner: number, id: number): boolean {
  for (const book of state.books)
    for (const side of ['bids', 'asks', 'stops'] as const) {
      const order = book[side].find((o) => o.owner === owner && o.id === id);
      if (!order) continue;
      book[side] = book[side].filter((o) => o !== order);
      close(state, order, 'cancelled');
      return true;
    }
  return false;
}

/** Total units at each price, best first. */
export function depth(orders: readonly Order[], levels: number): [price: number, qty: number][] {
  const found: [number, number][] = [];
  for (const order of orders) {
    const level = found.at(-1);
    if (level?.[0] === order.limit) level[1] += open(order);
    else if (found.length === levels) break;
    else found.push([order.limit, open(order)]);
  }
  return found;
}

/** Every held cent, unit and space must belong to an open order. For tests and diagnostics. */
export function marketProblems(state: State): string[] {
  const problems: string[] = [];
  state.accounts.forEach((account, owner) => {
    let cash = 0,
      incoming = 0;
    const held = bag();
    for (const order of ordersOf(state, owner)) {
      if (open(order) <= 0) problems.push(`account ${owner} order ${order.id} is open but full`);
      if (order.side === 'buy') {
        cash += order.hold;
        incoming += open(order);
      } else held[order.good] += open(order);
    }
    if (cash !== account.cashHeld)
      problems.push(`account ${owner} holds ${account.cashHeld}, orders ${cash}`);
    if (incoming !== account.incoming)
      problems.push(`account ${owner} space ${account.incoming}, orders ${incoming}`);
    held.forEach((n, good) => {
      if (n !== account.held[good])
        problems.push(`account ${owner} ${GOODS[good]} held ${account.held[good]}, orders ${n}`);
      if (n > account.stock[good])
        problems.push(`account ${owner} promised more ${GOODS[good]} than it owns`);
    });
    if (account.cashHeld < 0 || account.cashHeld > account.cash) problems.push(`account ${owner} cash`);
    if (total(account.stock) + account.incoming > account.capacity)
      problems.push(`account ${owner} is over capacity`);
  });
  state.books.forEach((book, good) => {
    if (book.bids[0] && book.asks[0] && book.bids[0].limit >= book.asks[0].limit)
      problems.push(`${GOODS[good]} book is crossed`);
    for (const side of [book.bids, book.asks])
      for (let i = 1; i < side.length; i++)
        if (!better(side[i - 1], side[i])) problems.push(`${GOODS[good]} book is out of order`);
  });
  return problems;
}
