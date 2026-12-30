import { GOODS, TICK_RATE, exchanges, saleFloor, type SaleLevel, type Level, type OrderKind, type RejectCode, type Side, type Unfilled } from '../shared';
import { bag, total, type Bag } from './bag';
import { claimsOf } from './claims';
import { send, underWay } from './freight';
import { hear } from './hearsay';
import { notify } from './notices';
import { recordVolume } from './volume';
import { useDepotParcels } from './parcels';
import { countTrade } from './tally';
import type { Account, Book, Order, State } from './state';

export const MAX_OPEN = 40;
const KEEP_FILLS = 40;
const KEEP_CLOSED = 20;
const KEEP_TRADES = 20;
const KEEP_CANDLES = 60;
const CANDLE = 60 * TICK_RATE;

// Older journals discarded history beyond the last 60 trading minutes.
let recentOnly = false;
export function withMarket60<T>(run: () => T): T {
  const previous = recentOnly;
  recentOnly = true;
  try { return run(); } finally { recentOnly = previous; }
}

export interface Ticket {
  destination?: number | null;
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

export const newBooks = (weighed = false): Book[] =>
  GOODS.map(() => ({ bids: [], asks: [], stops: [], last: null, volume: 0, trades: [], candles: [], ...(weighed && { talk: { pairs: {}, sides: {} } }) }));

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

/** Whose bots fetch the goods, if anybody's. Such an account says where it wants them, and a freighter brings them there. */
const shipsFor = (state: State, owner: number) => state.corps[owner] ?? state.firms?.find((f) => f.account === owner)?.corp;

/** Stock at each station and space that bots already on a job will take or fill. */
export function botClaims(state: State, owner: number): { out: ReadonlyMap<number, Bag>; space: number } {
  const corp = shipsFor(state, owner);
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
  protection?: SaleLevel[],
): { ok: true; order: Order } | { ok: false; code: RejectCode } {
  const account = state.accounts[owner];
  const { kind, side, good, station, qty, limit, stop, maxSpend } = ticket;
  if (ticket.destination !== undefined && (side !== 'buy' || !state.corps[owner] ||
    (ticket.destination !== null && !state.hulls.some((h) => h.id === ticket.destination && h.owner === owner))))
    return { ok: false, code: 'noShip' };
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
  // Register before matching. Both incoming and resting orders may fill
  // synchronously, including stops woken by the same trade.
  if (ticket.destination !== undefined) (state.corps[owner].purchases ??= []).push({
    order: order.id, station, good, ship: ticket.destination, paid: 0, delivered: 0, open: true, parcels: [],
  });
  if (stop !== null) state.books[good].stops.push(order);
  else settle(state, [order], protection);
  return { ok: true, order };
}

/** Works through an incoming order, then any stops its trades wake, in order. */
function settle(state: State, queue: Order[], protection?: SaleLevel[]) {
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
    const previous = order.filled;
    const why = match(state, book, order, queue, protection);
    protection = undefined; // Triggered stops have their own terms.
    if (!open(order)) close(state, order, 'filled');
    else if (order.limit === null || why === 'ownOrder') {
      // Nothing without a price of its own waits on the book.
      close(state, order, 'cancelled', why);
      if (woken) reportUnfilled(state, order);
    } else {
      const side = order.side === 'buy' ? book.bids : book.asks;
      const at = side.findIndex((other) => better(order, other));
      side.splice(at < 0 ? side.length : at, 0, order);
    }
    // All tiers of this execution share one exact cash total.
    if (order.filled > previous) report(state, order);
  }
}

/**
 * For a match from before there was one book for all stations. Traders take back what they offered, and look at every good
 * again within seconds. Then those who want to buy come in again in the order in which they came, and get what is on offer
 * at the other station at its price, if that is not above theirs.
 */
export function joinBooks(state: State) {
  state.accounts.forEach(({ kind }, owner) => {
    if (kind === 'maker' || kind === 'quant') for (const { id } of [...ordersOf(state, owner)]) cancelOrder(state, owner, id);
  });
  for (const book of state.books) {
    const wanted = book.bids.splice(0).sort((a, b) => a.sequence - b.sequence);
    for (const order of wanted) {
      settle(state, [order]);
      reportUnfilled(state, order);
    }
  }
}

/** Delayed placements have no immediate receipt to explain why nothing sold. */
export function reportUnfilled(state: State, { owner, id, side, qty, good, state: status, why, filled }: Order) {
  if (status === 'cancelled' && !filled)
    notify(state, owner, { code: 'orderCut', urgent: false, good, n: qty, order: { id, side, qty, ...(why && { cut: why }) } });
}

function report(state: State, { owner, id, side, good, qty, filled, cash, why }: Order) {
  if (!state.corps[owner]?.human) return;
  notify(state, owner, {
    code: filled < qty ? 'orderPartial' : 'orderFilled',
    urgent: true, good, n: filled, price: Math.round(cash / filled),
    order: { id, side, qty, cash, ...(why && { cut: why }) },
  });
}

/** The best offer, wherever it lies. At the same price a company or a factory gets first what lies where it wants to fetch it. */
function bestFor(state: State, order: Order, others: readonly Order[]): Order | undefined {
  const [best] = others;
  if (order.side === 'buy' && shipsFor(state, order.owner))
    for (const other of others) {
      if (other.limit !== best.limit) break;
      if (other.station === order.station) return other;
    }
  return best;
}

/** Trades with the best offers for as long as it can, and returns what stopped it. */
function match(state: State, book: Book, order: Order, queue: Order[], protection?: SaleLevel[]): Unfilled | null {
  const others = order.side === 'buy' ? book.asks : book.bids;
  while (open(order)) {
    const resting = bestFor(state, order, others);
    if (!resting) return 'noOffers';
    const price = resting.limit!;
    if (order.limit !== null && (order.side === 'buy' ? price > order.limit : price < order.limit))
      return 'price';
    if (resting.owner === order.owner) return 'ownOrder';
    if (protection && price < saleFloor(protection, order.filled)) return 'price';
    let n = Math.min(open(order), open(resting));
    if (order.limit === null && order.side === 'buy') n = Math.min(n, Math.floor(order.hold / price));
    if (!n) return 'budget';
    fill(state, order, resting, n, price);
    fill(state, resting, order, n, price);
    recordVolume(state, 'market', order.good, n);
    record(state, book, order.side, order.side === 'buy' ? resting.station : order.station, n, price);
    if (order.side === 'buy') hear(state, order.good, order.owner, resting.owner, n, price);
    else hear(state, order.good, resting.owner, order.owner, n, price);
    report(state, resting);
    if (!open(resting)) {
      others.splice(others.indexOf(resting), 1);
      close(state, resting, 'filled');
    }
    const woken = book.stops.filter((s) => (s.side === 'buy' ? price >= s.stop! : price <= s.stop!));
    if (woken.length) {
      book.stops = book.stops.filter((s) => !woken.includes(s));
      for (const { owner, good, stop, side, qty, id } of woken)
        notify(state, owner, { code: 'stopTriggered', urgent: true, good, price: stop!, order: { id, side, qty, hit: price } });
      queue.push(...woken);
    }
  }
  return null;
}

/** The only place where goods and money change hands. Both sides of a trade go through it, one after the other. */
function fill(state: State, order: Order, other: Order, n: number, price: number) {
  const [buyer, seller] = order.side === 'buy' ? [order, other] : [other, order];
  const from = seller.station,
    to = shipsFor(state, buyer.owner) ? buyer.station : from;
  countTrade(state, order.owner, other.owner, order.side === 'buy', { good: order.good, n, price, from, to });
  const account = state.accounts[order.owner];
  const cash = n * price;
  if (order.side === 'buy') {
    const release = order.limit === null ? cash : n * order.limit;
    order.hold -= release;
    account.cashHeld -= release;
    account.cash -= cash;
    const purchase = state.corps[order.owner]?.purchases?.find((p) => p.order === order.id);
    if (purchase) purchase.paid += n;
    if (from === to) {
      account.incoming -= n;
      account.stock[to][order.good] += n;
      purchase?.parcels.push({ order: order.id, fill: account.nextFill, trip: 0, qty: n });
    } else send(state, order.owner, order.good, n, from, to, price, purchase);
  } else {
    useDepotParcels(state.corps[order.owner], from, order.good, n);
    account.held[from][order.good] -= n;
    account.stock[from][order.good] -= n;
    account.cash += cash;
  }
  order.filled += n;
  order.cash += cash;
  if (account.deals) account.deals[order.side === 'buy' ? 'bought' : 'sold'][order.good] += n;
  if (account.kind === 'institution') return;
  account.fills.push({
    id: account.nextFill++,
    tick: state.tick,
    order: order.id,
    side: order.side,
    good: order.good,
    // Maker bids use a placeholder station on the shared book. They take
    // possession where the seller is. Preserve historical two-depot journals.
    station: order.side === 'buy' && to !== order.station && exchanges(state.world) > 2 ? to : order.station,
    qty: n,
    price,
  });
  if (account.fills.length > KEEP_FILLS) account.fills.shift();
}

/** The normal order book keeps its most recent 60 active minutes intact.
 * Save the overflow by time interval so extensions retain the opening too.
 * Keep at most 60 older points. Neither quotes nor account data enter it. */
function archive(book: Book, [start, , , , close, volume]: Book['candles'][number]) {
  const history = book.earlier ??= { span: CANDLE, bars: [] };
  const add = (time: number, price: number, qty: number) => {
    const base = time - time % history.span;
    const prev = history.bars.at(-1);
    if (prev && prev[0] === base) {
      prev[1] = price;
      prev[2] += qty;
    } else history.bars.push([base, price, qty]);
  };
  add(start, close, volume);
  while (history.bars.length > KEEP_CANDLES) {
    history.span *= 2;
    const old = history.bars;
    history.bars = [];
    for (const point of old) add(...point);
  }
}

function record(state: State, book: Book, side: Side, station: number, qty: number, price: number) {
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
    if (book.candles.length > KEEP_CANDLES) {
      const oldest = book.candles.shift()!;
      if (!recentOnly) archive(book, oldest);
    }
  }
}

/** Gives back whatever the unfilled part still holds. */
function close(state: State, order: Order, end: 'filled' | 'cancelled', why: Unfilled | null = null) {
  const account = state.accounts[order.owner];
  if (order.side === 'buy') {
    const purchase = state.corps[order.owner]?.purchases?.find((p) => p.order === order.id);
    if (purchase) purchase.open = false;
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

/** Total units at the best `levels` prices, best first. What is on offer is told apart by the station where it lies. */
export function depth(orders: readonly Order[], levels: number): Level[] {
  const found: Level[] = [];
  let same: Level[] = [];
  for (const order of orders) {
    const { side, limit, station } = order;
    if (same[0]?.[0] !== limit) {
      if (!levels--) break;
      same = [];
    }
    const row = same.find((l) => side === 'buy' || l[2] === station);
    if (row) row[1] += open(order);
    else {
      const level: Level = side === 'buy' ? [limit!, open(order)] : [limit!, open(order), station];
      same.push(level);
      found.push(level);
    }
  }
  return found;
}

/** All units that are wanted, in one number, or that are on offer at each station. */
export function depthOf(orders: readonly Order[], stations: number): number[] {
  const sum = Array<number>(orders[0]?.side === 'buy' ? 1 : stations).fill(0);
  for (const order of orders) sum[order.side === 'buy' ? 0 : order.station] += open(order);
  return sum;
}

/** Every held cent, unit and space must belong to an order, delivery or freight. For tests and diagnostics. */
export function marketProblems(state: State): string[] {
  const problems: string[] = [];
  state.accounts.forEach((account, owner) => {
    let cash = 0,
      incoming = 0;
    const held = account.stock.map(() => bag());
    for (const t of state.corps[owner]?.transfers ?? []) {
      if (t.sale) held[t.station!][t.sale.good] += t.sale.ready + t.moved;
    }
    for (const order of ordersOf(state, owner)) {
      if (open(order) <= 0) problems.push(`account ${owner} order ${order.id} is open but full`);
      if (order.side === 'buy') {
        cash += order.hold;
        incoming += open(order);
      } else held[order.station][order.good] += open(order);
    }
    for (const { n } of underWay(state, owner)) incoming += n;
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
    if (freeSpace(state, owner) < 0)
      problems.push(`account ${owner} is over capacity`);
  });
  state.books.forEach((book, good) => {
    if ((book.bids[0]?.limit ?? -1) >= (book.asks[0]?.limit ?? Infinity)) problems.push(`${GOODS[good]} book is crossed`);
    for (const side of [book.bids, book.asks])
      for (let i = 1; i < side.length; i++)
        if (!better(side[i - 1], side[i])) problems.push(`${GOODS[good]} book is out of order`);
  });
  return problems;
}
