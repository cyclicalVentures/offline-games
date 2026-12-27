import { GOODS, clamp, exponential, type Good, type Stock } from '../shared';
import { BATCHES, REFERENCE as reference, bag, indexOf, kindsIn, pour, total, type Bag } from './bag';
import { cancelOrder, freeCash, freeGoods, freeSpace, newAccount, ordersOf, placeOrder } from './market';
import { notify } from './notices';
import { below, between } from './random';
import { CONTRACTS, MAKERS, QUANTS } from './rules';
import type { Account, Contract, State } from './state';

/** What a market maker believes a good is worth, and the last public trade it learned from. */
interface MakerMemory {
  anchor: number[];
  target: number[];
  seen: number[];
  spread: number;
  /**
   * Goods whose price goes by its stock alone and never by what others paid, and how fast that rises as the stock runs out.
   * Only in colony matches.
   */
  steep?: Record<number, number>;
  /** How far its price for something made goes up with what the ingredients have come to cost, from 0 to 1. Only in colony matches. */
  follows?: number;
}
interface QuantMemory {
  /** Slow average of public trade prices. */
  fair: number[];
  seen: number[];
  /** What it paid on average, and when it last bought. */
  paid: number[];
  bought: number[];
  margin: number;
  /** Not there in a match that began before 0.19.0. Then it does a little of both. */
  style?: 'recipes' | 'contracts';
}

/** Prices a trader would write down: about one twentieth of the value. */
const STEPS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500];
export const priceStep = (good: number) => STEPS.filter((s) => s <= reference[good] / 20).at(-1) ?? 5;

/** What one of several stations gets of an amount. All of them together get exactly that amount. */
export const shareOf = (n: number, good: number, station: number, stations: number) =>
  Math.floor(n / stations) + ((station + good) % stations < n % stations ? 1 : 0);
const split = (all: Bag, stations: number): Bag[] =>
  Array.from({ length: stations }, (_, station) => all.map((n, good) => shareOf(n, good, station, stations)));

/** What is different at the exchanges of a colony match. */
export interface MarketRules {
  /** Besides what the makers always have, all of them together. */
  stock: Stock;
  /** Money of the outside buyers. */
  outside: number;
  /** See `MakerMemory`. */
  steep: Stock;
  follows: number;
  /** Units that the makers would like to have on top of what they begin with, all of them together. They pay for them with their own money. */
  wants: Stock;
}
export function traderAccounts(stations = 1, { stock: more = {}, outside = 0, steep, follows = 0, wants = {} }: Partial<MarketRules> = {}): Account[] {
  const makers = MAKERS.map(({ name, cash, capacity, stock, spread }, i) => {
    const extra = bag(more).map((n, good) => shareOf(n, good, i, MAKERS.length));
    const goods = pour(bag(stock), extra);
    // Only a maker that deals in a good wants more of it.
    const dealers = (good: number) => MAKERS.filter((m) => bag(m.stock)[good]);
    const wanted = bag(wants).map((n, good) => (bag(stock)[good] ? shareOf(n, good, dealers(good).findIndex((m) => m.name === name), dealers(good).length) : 0));
    // As much room for these as it has for the others: twice what it wants to have.
    const account = newAccount('maker', cash, capacity + 2 * total(extra) + 2 * total(wanted), split(goods, stations));
    const memory: MakerMemory = {
      anchor: [...reference],
      target: pour([...goods], wanted),
      seen: GOODS.map(() => 0),
      spread,
    };
    if (follows) memory.follows = follows;
    if (steep) memory.steep = Object.fromEntries(Object.entries(steep).map(([g, k]) => [indexOf[g as Good], k]));
    account.memory = memory;
    return { ...account, name };
  });
  const quants = QUANTS.map(({ name, cash, capacity, margin, style }) => {
    const account = newAccount('quant', cash, capacity, split(bag(), stations));
    const memory: QuantMemory = {
      fair: [...reference],
      seen: GOODS.map(() => 0),
      paid: GOODS.map(() => 0),
      bought: GOODS.map(() => 0),
      margin,
      style,
    };
    account.memory = memory;
    return { ...account, name };
  });
  return [...makers, ...quants, newAccount('institution', outside, 0, split(bag(), stations))];
}

export function runTraders(state: State) {
  runContracts(state);
  const kinds = kindsIn(state);
  state.accounts.forEach((account, owner) => {
    // Everyone looks at a few books each second, never at all of them at once.
    if (account.kind === 'maker' && state.tick % 2 === owner % 2)
      offer(state, owner, account, Math.floor(state.tick / 2) % kinds);
    if (account.kind === 'quant' && state.tick % 7 === owner % 7)
      speculate(state, owner, account, Math.floor(state.tick / 7) % kinds);
  });
}

/** Marginal value of one more unit when `held` are in stock. The last one is worth e to the power of `steep` times the usual. */
export const marginal = (anchor: number, target: number, held: number, steep = 0.4) =>
  anchor * clamp(exponential((steep * (target - held)) / Math.max(target, 2)), 0.5, Math.max(2, exponential(steep)));

/**
 * What a good is worth to a maker before it looks at its stock. Nobody trades much in parts, so without `follows` their price stays where
 * it was when what goes into them costs twice as much, and whoever makes them loses money on each one.
 */
export function worth(memory: MakerMemory, good: number): number {
  const anchor = memory.anchor[good];
  const recipe = BATCHES[good];
  if (!memory.follows || !recipe || memory.steep?.[good]) return anchor;
  let now = 0,
    usual = 0;
  recipe.inputs.forEach((k, i) => {
    if (!k) return;
    now += k * worth(memory, i);
    usual += k * reference[i];
  });
  return Math.max(anchor, Math.round(anchor + ((reference[good] * now) / usual - anchor) * memory.follows));
}

/**
 * One price per unit, so buying several units and selling them straight back
 * always costs money. Every quote is a real order with cash or stock behind it.
 */
export function ladder(
  memory: MakerMemory,
  good: number,
  held: number,
  side: 'buy' | 'sell',
  most: number,
): [price: number, qty: number][] {
  const step = priceStep(good);
  const levels: [number, number][] = [];
  const value = worth(memory, good);
  for (let i = 1; i <= most; i++) {
    const at = marginal(
      value,
      memory.target[good],
      side === 'sell' ? held - i + 0.5 : held + i - 0.5,
      memory.steep?.[good],
    );
    const price =
      side === 'sell'
        ? Math.ceil((at * (1 + memory.spread)) / step) * step
        : Math.floor((at * (1 - memory.spread)) / step) * step;
    if (price <= 0) break;
    const last = levels.at(-1);
    if (last?.[0] === price) last[1]++;
    else levels.push([price, 1]);
  }
  return levels;
}

/** Units at a price and the station where they lie. */
type Offer = [price: number, qty: number, station: number];
/** Each price gets goods from every station, as much as lies there compared to the others. */
function spread(levels: [price: number, qty: number][], stock: readonly number[]): Offer[] {
  const used = stock.map(() => 0);
  return levels.flatMap(([price, qty]) => {
    const from = stock.map(() => 0);
    for (let i = 0; i < qty; i++) {
      let best = 0;
      stock.forEach((n, s) => {
        if (n / (used[s] + 1) > stock[best] / (used[best] + 1)) best = s;
      });
      used[best]++;
      from[best]++;
    }
    return from.map((n, station): Offer => [price, n, station]).filter(([, n]) => n);
  });
}
/** Quotes one good: the same prices for everybody, wherever the goods lie. */
function offer(state: State, owner: number, account: Account, good: number) {
  const memory = account.memory as MakerMemory;
  const target = memory.target[good];
  if (!target) return;
  if (!memory.steep?.[good]) learn(state, account, memory, good);
  const mine = [...ordersOf(state, owner)].filter((o) => o.good === good);
  const there = account.stock.map((here) => here[good]);
  const held = there.reduce((sum, n) => sum + n, 0);
  /** How many units it quotes on each side. */
  const wide = Math.max(10, Math.round(target * 0.6));
  const asks = spread(ladder(memory, good, held, 'sell', Math.min(held, wide)), there);
  // Spread the money over everything it deals in.
  const budget = account.cash / 6;
  const bids: Offer[] = [];
  let spend = 0;
  for (const [price, qty] of ladder(memory, good, held, 'buy', wide)) {
    const n = Math.min(qty, Math.floor((budget - spend) / price));
    if (n <= 0) break;
    spend += n * price;
    bids.push([price, n, 0]);
    if (n < qty) break;
  }
  const same = (side: 'buy' | 'sell', wanted: Offer[]) => {
    const now = mine.filter((o) => o.side === side);
    return (
      now.length === wanted.length &&
      now.every((o, i) => o.limit === wanted[i][0] && o.qty - o.filled === wanted[i][1] && o.station === wanted[i][2])
    );
  };
  if (same('sell', asks) && same('buy', bids)) return;
  for (const order of mine) cancelOrder(state, owner, order.id);
  for (const [limit, qty, station] of asks)
    placeOrder(state, owner, { kind: 'limit', side: 'sell', good, station, qty, limit, stop: null, maxSpend: null });
  for (const [limit, qty, station] of bids) {
    const n = Math.min(qty, freeSpace(state, owner), Math.floor(freeCash(account) / limit));
    if (n > 0)
      placeOrder(state, owner, {
        kind: 'limit',
        side: 'buy',
        good,
        station,
        qty: n,
        limit,
        stop: null,
        maxSpend: null,
      });
  }
}

/** Follows prices that other people agreed on, never its own prints. */
function learn(state: State, account: Account, memory: MakerMemory, good: number) {
  let qty = 0,
    cash = 0;
  const own = account.fills.filter((f) => f.good === good && f.tick > memory.seen[good]);
  for (const [tick, price, n] of state.books[good].trades) {
    if (tick <= memory.seen[good]) continue;
    const mine = own.find((f) => f.tick === tick && f.price === price && f.qty === n);
    if (mine) {
      own.splice(own.indexOf(mine), 1);
      continue;
    }
    qty += n;
    cash += n * price;
  }
  memory.seen[good] = state.tick;
  if (!qty) return;
  const pull = Math.min(0.3, qty * 0.03);
  const next = memory.anchor[good] + (cash / qty - memory.anchor[good]) * pull;
  memory.anchor[good] = Math.round(clamp(next, reference[good] / 3, reference[good] * 3));
}

/** What a unit is worth to one that buys to sell again. */
function worthTo(state: State, { fair, style }: QuantMemory, good: number, news: Contract | undefined): number {
  const wanted = news ? Math.max(fair[good], Math.round(news.price * 0.9)) : fair[good];
  const recipe = BATCHES[good];
  if (style !== 'recipes') return wanted;
  if (!recipe) return fair[good];
  // As much more or less than usual as what goes into it. Half of that is what others paid for it.
  let now = 0,
    usual = 0;
  recipe.inputs.forEach((k, i) => {
    if (!k) return;
    const { bids, asks } = state.books[i];
    const [bid, ask] = [bids[0]?.limit, asks[0]?.limit];
    now += k * (bid && ask ? (bid + ask) / 2 : (ask ?? bid ?? fair[i]));
    usual += k * reference[i];
  });
  return Math.round((fair[good] + (reference[good] * now) / usual) / 2);
}

/** Buys what looks cheap against past trades and funded news, and may be wrong. */
function speculate(state: State, owner: number, account: Account, good: number) {
  const memory = account.memory as QuantMemory;
  const book = state.books[good];
  for (const [tick, price, qty] of book.trades)
    if (tick > memory.seen[good])
      memory.fair[good] = Math.round(
        memory.fair[good] + (price - memory.fair[good]) * Math.min(0.25, qty * 0.02),
      );
  memory.seen[good] = state.tick;
  const news = state.contracts.find(
    (c) => c.good === good && (c.state === 'announced' || c.state === 'open') && c.filled < c.qty,
  );
  const fair = worthTo(state, memory, good, news);
  const free = account.stock.map((_, station) => freeGoods(state, owner, station, good));
  const held = free.reduce((sum, n) => sum + n, 0);
  const [bid] = book.bids,
    [ask] = book.asks;
  if (bid && held > 0 && bid.owner !== owner) {
    const old = state.tick - memory.bought[good] > 3000;
    const profit =
      bid.limit! >= memory.paid[good] * (1 + memory.margin) ||
      (news?.state === 'open' && bid.limit! > memory.paid[good]);
    if (profit || (old && bid.limit! >= memory.paid[good] * 0.8)) {
      const most = Math.max(...free);
      hit(state, owner, 'sell', good, free.indexOf(most), Math.min(most, 12), bid.limit!);
      return;
    }
  }
  if (!ask || ask.owner === owner || ask.limit! > fair * (1 - memory.margin)) return;
  const most = Math.min(12, freeSpace(state, owner), Math.floor(freeCash(account) / 3 / ask.limit!));
  if (most <= 0 || held >= (memory.style === 'contracts' && news ? news.qty : 36)) return;
  const limit = Math.floor(fair * (1 - memory.margin));
  const { filled, cash } = hit(state, owner, 'buy', good, ask.station, most, limit);
  if (!filled) return;
  memory.paid[good] = Math.round((memory.paid[good] * held + cash) / (held + filled));
  memory.bought[good] = state.tick;
}

/** Trades at once up to a price and leaves nothing on the book. */
function hit(state: State, owner: number, side: 'buy' | 'sell', good: number, station: number, qty: number, limit: number) {
  const placed = placeOrder(state, owner, { kind: 'limit', side, good, station, qty, limit, stop: null, maxSpend: null });
  if (!placed.ok) return { filled: 0, cash: 0 };
  if (placed.order.state === 'open') cancelOrder(state, owner, placed.order.id);
  return placed.order;
}

/** Outside buyers with a real, finite budget. */
function runContracts(state: State) {
  const owner = state.accounts.findIndex((a) => a.kind === 'institution');
  const account = state.accounts[owner];
  for (const contract of state.contracts) {
    if (contract.state === 'hidden' && state.tick >= contract.announced) {
      contract.state = 'announced';
      for (const corp of state.corps)
        notify(state, corp.seat, {
          code: 'contractPosted',
          urgent: false,
          good: contract.good,
          n: contract.qty,
          price: contract.price,
        });
    }
    if (contract.state === 'announced' && state.tick >= contract.opens) {
      const budget = contract.qty * contract.price;
      // In a colony match outside buyers have the money they came with, and no more comes from anywhere.
      if (state.colony) {
        if (freeCash(account) < budget) {
          contract.state = 'closed';
          continue;
        }
      } else {
        account.cash += budget;
        state.ledger.cashIn += budget;
      }
      account.capacity += contract.qty;
      const placed = placeOrder(state, owner, {
        kind: 'limit',
        side: 'buy',
        good: contract.good,
        station: 0,
        qty: contract.qty,
        limit: contract.price,
        stop: null,
        maxSpend: null,
      });
      contract.state = 'open';
      if (placed.ok) {
        contract.order = placed.order.id;
        contract.filled = placed.order.filled;
        contract.spent = placed.order.cash;
      }
    }
    if (contract.state !== 'open') continue;
    const order =
      [...ordersOf(state, owner)].find((o) => o.id === contract.order) ??
      account.closed.find((o) => o.id === contract.order);
    if (order) {
      contract.filled = order.filled;
      contract.spent = order.cash;
    }
    if (order?.state === 'open') {
      if (state.tick < contract.closes) continue;
      cancelOrder(state, owner, order.id);
    }
    // Goods leave the belt and unspent money returns to the buyer.
    let rest = contract.filled;
    account.stock.forEach((here, station) => {
      const n = Math.min(rest, here[contract.good]);
      rest -= n;
      here[contract.good] -= n;
      state.ledger.exported[contract.good] += n;
      state.ledger.stations[station].taken[contract.good] += n;
    });
    account.capacity -= contract.qty;
    const back = contract.qty * contract.price - contract.spent;
    if (!state.colony) {
      account.cash -= back;
      state.ledger.cashOut += back;
    }
    contract.order = null;
    contract.state = contract.filled >= contract.qty ? 'filled' : 'closed';
    if (contract.state === 'filled')
      for (const corp of state.corps)
        notify(state, corp.seat, {
          code: 'contractFilled',
          urgent: false,
          good: contract.good,
          n: contract.qty,
        });
  }
  state.contracts = state.contracts.filter(
    (c) => (c.state !== 'filled' && c.state !== 'closed') || state.tick - c.closes < 6000,
  );
  if (!state.contracts.some((c) => c.state === 'hidden')) state.contracts.push(nextContract(state));
}
function nextContract(state: State): Contract {
  const S = 'contracts';
  const last = Math.max(state.tick, ...state.contracts.map((c) => c.announced));
  const { kinds, wait, notice, open } = CONTRACTS;
  const { good, n } = kinds[below(state.streams, S, kinds.length)];
  const announced = last + Math.round(between(state.streams, S, wait * 0.75, wait * 1.25));
  return contractFor(
    state,
    good,
    n,
    between(state.streams, S, 1.4, 1.65),
    announced,
    announced + notice,
    announced + notice + open,
  );
}
export function contractFor(
  state: Pick<State, 'contracts'>,
  good: Good,
  qty: number,
  over: number,
  announced: number,
  opens: number,
  closes: number,
): Contract {
  const g = indexOf[good];
  const step = priceStep(g);
  return {
    id: Math.max(0, ...state.contracts.map((c) => c.id)) + 1,
    good: g,
    qty,
    filled: 0,
    price: Math.round((reference[g] * over) / step) * step,
    spent: 0,
    announced,
    opens,
    closes,
    order: null,
    state: 'hidden',
  };
}
