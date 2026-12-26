import { GOODS, TICK_RATE, type OrderKind, type RejectCode, type Side, type Unfilled } from '../shared';
import { bag, total, type Bag } from './bag';
import { claimsOf } from './claims';
import { notify } from './notices';
import { countTrade } from './tally';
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
  station: number;
  qty: number;
  /** Null takes any price. */
  limit: number | null;
  stop: number | null;
  maxSpend: number | null;
}

export const newBooks = (): Book[] =>
  GOODS.map(() => ({ bids: [], asks: [], stops: [], last: null, volume: 0, trades: [], candles: [] }));

export function newAccount(
  kind: Account['kind'],
  cash: number,
  capacity: number,
  stock: Bag[] = [bag()],
): Account {
  return {
    kind,
    cash,
    cashHeld: 0,
    stock,
    held: stock.map(() => bag()),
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

/** Stock at each station and space that bots already on a job will take or fill. */
export function botClaims(state: State, owner: number): { out: ReadonlyMap<number, Bag>; space: number } {
  const corp = state.corps[owner] ?? state.firms?.find((f) => f.account === owner)?.corp;
  if (!corp) return { out: new Map(), space: 0 };
  const { depotOut, depotIn } = claimsOf(corp);
  return { out: depotOut, space: depotIn };
}
export const freeCash = (account: Account) => account.cash - account.cashHeld;
export const freeGoods = (state: State, owner: number, station: number, good: number) => {
  const { stock, held } = state.accounts[owner];
  return stock[station][good] - held[station][good] - (botClaims(state, owner).out.get(station)?.[good] ?? 0);
};
/** Units an account has at all stations together. */
export const storedBy = ({ stock }: Account) => stock.reduce((sum, here) => sum + total(here), 0);
export const freeSpace = (state: State, owner: number) => {
  const account = state.accounts[owner];
  return account.capacity - storedBy(account) - account.incoming - botClaims(state, owner).space;
};

const open = (order: Order) => order.qty - order.filled;
const better = (a: Order, b: Order) =>
  a.limit === b.limit ? a.sequence < b.sequence : a.side === 'buy' ? a.limit! > b.limit! : a.limit! < b.limit!;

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
  const { kind, side, good, station, qty, limit, stop, maxSpend } = ticket;
  if (account.kind === 'corp' && [...ordersOf(state, owner)].length >= MAX_OPEN)
    return { ok: false, code: 'tooManyOrders' };
  let hold = 0;
  if (side === 'buy') {
    const free = freeCash(account);
    // An order without a price limit holds its budget. A stop without a budget holds
    // nothing until it wakes up, or it would tie up all the cash.
    hold = limit !== null ? qty * limit : (maxSpend ?? (stop === null ? free : 0));
    if (hold > free || free <= 0) return { ok: false, code: 'noCash' };
    if (freeSpace(state, owner) < qty) return { ok: false, code: 'depotFull' };
    account.cashHeld += hold;
    account.incoming += qty;
  } else {
    if (freeGoods(state, owner, station, good) < qty) return { ok: false, code: 'noGoods' };
    account.held[station][good] += qty;
  }
  const order: Order = {
    id: account.nextOrder++,
    owner,
    kind,
    side,
    good,
    station,
    qty,
    filled: 0,
    limit,
    stop,
    maxSpend,
    hold,
    cash: 0,
    placed: state.tick,
    sequence: state.sequence++,
    state: stop === null ? 'open' : 'waiting',
    why: null,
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
      if (order.side === 'buy' && order.limit === null && order.maxSpend === null) {
        const account = state.accounts[order.owner];
        order.hold = Math.max(0, freeCash(account));
        account.cashHeld += order.hold;
      }
    }
    const why = match(state, book, order, queue);
    if (woken && order.filled) report(state, order);
    if (!open(order)) close(state, order, 'filled');
    else if (order.limit === null || why === 'ownOrder') {
      // Nothing without a price of its own waits on the book.
      if (woken)
        notify(state, order.owner, { code: 'orderCut', urgent: false, good: order.good, n: open(order) });
      close(state, order, 'cancelled', why);
    } else {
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

/** Trades with the best offers at its station for as long as it can, and returns what stopped it. */
function match(state: State, book: Book, order: Order, queue: Order[]): Unfilled | null {
  const others = order.side === 'buy' ? book.asks : book.bids;
  while (open(order)) {
    const resting = others.find((o) => o.station === order.station);
    if (!resting) return 'noOffers';
    const price = resting.limit!;
    if (order.limit !== null && (order.side === 'buy' ? price > order.limit : price < order.limit))
      return 'price';
    if (resting.owner === order.owner) return 'ownOrder';
    let n = Math.min(open(order), open(resting));
    if (order.limit === null && order.side === 'buy') n = Math.min(n, Math.floor(order.hold / price));
    if (!n) return 'budget';
    const untouched = !resting.filled;
    fill(state, order, resting, n, price);
    fill(state, resting, order, n, price);
    record(state, book, order, n, price);
    if (untouched || !open(resting)) report(state, resting);
    if (!open(resting)) {
      others.splice(others.indexOf(resting), 1);
      close(state, resting, 'filled');
    }
    const woken = book.stops.filter((s) => s.station === order.station && (s.side === 'buy' ? price >= s.stop! : price <= s.stop!));
    if (woken.length) {
      book.stops = book.stops.filter((s) => !woken.includes(s));
      for (const { owner, good, stop } of woken)
        notify(state, owner, { code: 'stopTriggered', urgent: false, good, price: stop! });
      queue.push(...woken);
    }
  }
  return null;
}

function fill(state: State, order: Order, other: Order, n: number, price: number) {
  countTrade(state, order.owner, other.owner, order.side === 'buy', { good: order.good, n, price, station: order.station });
  const account = state.accounts[order.owner];
  const cash = n * price;
  if (order.side === 'buy') {
    const release = order.limit === null ? cash : n * order.limit;
    order.hold -= release;
    account.cashHeld -= release;
    account.cash -= cash;
    account.incoming -= n;
    account.stock[order.station][order.good] += n;
  } else {
    account.held[order.station][order.good] -= n;
    account.stock[order.station][order.good] -= n;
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
    station: order.station,
    qty: n,
    price,
  });
  if (account.fills.length > KEEP_FILLS) account.fills.shift();
}

function record(state: State, book: Book, { side, station }: Order, qty: number, price: number) {
  book.last = { price, qty, tick: state.tick };
  book.volume += qty;
  book.trades.push([state.tick, price, qty, side, station]);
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
function close(state: State, order: Order, end: 'filled' | 'cancelled', why: Unfilled | null = null) {
  const account = state.accounts[order.owner];
  if (order.side === 'buy') {
    account.cashHeld -= order.hold;
    account.incoming -= open(order);
    order.hold = 0;
  } else account.held[order.station][order.good] -= open(order);
  order.state = end;
  order.why = end === 'filled' ? null : why;
  if (account.kind !== 'corp' && account.kind !== 'institution') return;
  account.closed.push(order);
  if (account.closed.length > KEEP_CLOSED) account.closed.shift();
}

export function cancelOrder(state: State, owner: number, id: number): boolean {
  for (const book of state.books)
    for (const side of ['bids', 'asks', 'stops'] as const) {
      const order = book[side].find((o) => o.owner === owner && o.id === id);
      if (!order) continue;
      book[side] = book[side].filter((o) => o !== order);
      close(state, order, 'cancelled', 'cancelled');
      return true;
    }
  return false;
}

/** Total units at each price and station, best first, with up to `levels` prices for every station. */
export function depth(orders: readonly Order[], levels: number): [price: number, qty: number, station: number][] {
  const found: [number, number, number][] = [];
  const last: [number, number, number][] = [];
  const count: number[] = [];
  for (const order of orders) {
    const { station } = order;
    if (last[station]?.[0] === order.limit) last[station][1] += open(order);
    else if ((count[station] ?? 0) < levels) {
      found.push((last[station] = [order.limit!, open(order), station]));
      count[station] = (count[station] ?? 0) + 1;
    }
  }
  return found;
}

/** All units on one side of a book, for each station. */
export function depthOf(orders: readonly Order[], stations: number): number[] {
  const sum = Array<number>(stations).fill(0);
  for (const order of orders) sum[order.station] += open(order);
  return sum;
}

/** Every held cent, unit and space must belong to an open order. For tests and diagnostics. */
export function marketProblems(state: State): string[] {
  const problems: string[] = [];
  state.accounts.forEach((account, owner) => {
    let cash = 0,
      incoming = 0;
    const held = account.stock.map(() => bag());
    for (const order of ordersOf(state, owner)) {
      if (open(order) <= 0) problems.push(`account ${owner} order ${order.id} is open but full`);
      if (order.side === 'buy') {
        cash += order.hold;
        incoming += open(order);
      } else held[order.station][order.good] += open(order);
    }
    if (cash !== account.cashHeld)
      problems.push(`account ${owner} holds ${account.cashHeld}, orders ${cash}`);
    if (incoming !== account.incoming)
      problems.push(`account ${owner} space ${account.incoming}, orders ${incoming}`);
    held.forEach((here, station) =>
      here.forEach((n, good) => {
        const { stock, held } = account;
        if (n !== held[station][good])
          problems.push(`account ${owner} ${GOODS[good]} held ${held[station][good]} at station ${station}, orders ${n}`);
        if (n > stock[station][good])
          problems.push(`account ${owner} promised more ${GOODS[good]} than it owns at station ${station}`);
      }),
    );
    if (account.cashHeld < 0 || account.cashHeld > account.cash) problems.push(`account ${owner} cash`);
    if (storedBy(account) + account.incoming > account.capacity)
      problems.push(`account ${owner} is over capacity`);
  });
  state.books.forEach((book, good) => {
    for (const { station, limit } of book.bids)
      if (limit! >= (book.asks.find((o) => o.station === station)?.limit ?? Infinity))
        problems.push(`${GOODS[good]} book is crossed at station ${station}`);
    for (const side of [book.bids, book.asks])
      for (let i = 1; i < side.length; i++)
        if (!better(side[i - 1], side[i])) problems.push(`${GOODS[good]} book is out of order`);
  });
  return problems;
}
