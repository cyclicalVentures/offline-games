import { BOT_RANGE, CELL, CREDIT, GOODS, TURN, cosine, distance, exchanges, headingTo, sine, wrapHeading, type Tier, type FactoryView, type MadeGood, type Stock } from '../shared';
import { BATCHES, KINDS, REFERENCE, bag, batchTicks, indexOf, pour, type Bag } from './bag';
import { claimsOf } from './claims';
import { runCrew } from './crew';
import { underWay } from './freight';
import { asPlaced, defOf, doorstep, planOf } from './hull';
import { insideOf, runIndustry } from './industry';
import { cancelOrder, freeCash, freeGoods, freeSpace, newAccount, ordersOf, placeOrder } from './market';
import { assemble } from './match';
import { perform } from './orders';
import type { FirmPlan, Firms } from './rules';
import { countPosts } from './staff';
import { looksBusy } from './status';
import type { Account, Corp, Firm, Order, State } from './state';
import { priceStep } from './traders';

/**
 * Neutral factories. Each is a real ship beside a station, with rooms, bots, goods and money like everybody has, and no
 * more of them than it began with. It buys, makes and sells, and that is all it does. It is not one of the companies of
 * the match: nothing that is about the race, about sight or about fights ever finds it, because it is not in the lists
 * those go through.
 */

/**
 * The part of the match that the bots and machines of a firm live in. The same code that runs the ships of the companies
 * runs over it, with this one ship and this one company in it. So whose factory it is cannot make a difference.
 */
const yards = new WeakMap<Firm, { of: State; yard: State }>();
export function yardOf(state: State, firm: Firm): State {
  let known = yards.get(firm);
  if (known?.of !== state) {
    const { world, project, streams, books, ledger } = state;
    const yard = {
      ...{ schema: state.schema, match: state.match, seed: state.seed, practice: false, mode: state.mode, streams, project, world, books, ledger },
      tick: state.tick,
      corps: [firm.corp],
      accounts: [state.accounts[firm.account]],
      hulls: [firm.hull],
      piles: firm.piles,
      nextPile: firm.nextPile,
      // What a freighter brings it goes by the accounts of the whole match, see `runFreight`.
      freight: { next: 1, trips: [] },
      ...{ rocks: [], arrivals: [], contracts: [], shots: [], nextBody: 0, nextModule: 0, nextBot: 0, nextShot: 1, sequence: 0, result: null },
    } satisfies State;
    known = { of: state, yard };
    yards.set(firm, known);
  }
  known.yard.tick = state.tick;
  return known.yard;
}

/** Call every tick, after the ships of the companies had theirs. */
export function runFirms(state: State) {
  state.firms?.forEach((firm, i) => {
    const yard = yardOf(state, firm);
    countPosts(yard);
    runIndustry(yard);
    runCrew(yard);
    firm.piles = yard.piles;
    firm.nextPile = yard.nextPile;
    if (firm.decides && (state.tick + i * 7) % LOOK === 0) manage(state, firm, yard);
  });
}

// --- What it does with its factory ---

/** Ticks between two looks at its goods and prices. */
const LOOK = 30;
/** Seconds of work that it wants to have the ingredients for, all in all and aboard. */
const STOCKED = 180;
const ABOARD = 90;
/** Batches that it buys the ingredients for ahead of the one that is hardest to get. */
const SETS = 4;
/** What it wants to earn on a batch when it buys the ingredients. */
const MARGIN = 0.06;
/** It pays this much more than the going price at most, however well its goods sell. */
const DEAREST = 1.25;
/** How fast it learns from its own sales, for each unit, and how fast from what is offered without a sale, at every look. */
const LEARNS = 0.02;
const FORGETS = 0.01;
/** It asks for this much more than it reckons with. */
const HOPES = 1.05;
/** As near to an offer as this it takes it. */
const NEAR = 1.03;
/** Fewer units than this are not worth an order or a walk. Of dear goods every single one is. */
const LOT = 4;
const DEAR = 20 * CREDIT;
const lotOf = (good: number) => (REFERENCE[good] >= DEAR ? 1 : LOT);

/** Every unit of its own that can still be used or sold, wherever it is. */
export function goodsOf(firm: Firm, stock: Bag): Bag {
  const sum = [...stock];
  for (const part of firm.hull.parts) insideOf(part, sum);
  for (const bot of firm.corp.bots) if (bot.n) sum[bot.good!] += bot.n;
  return sum;
}

interface Prices {
  bid: number | null;
  ask: number | null;
  /** What a unit goes for, as far as anybody can tell from the book. */
  value: number;
}
function pricesOf(state: State, firm: Firm, good: number): Prices {
  const { bids, asks, last } = state.books[good];
  const first = (list: readonly Order[]) => list.find((o) => o.owner !== firm.account)?.limit ?? null;
  const bid = first(bids),
    ask = first(asks);
  return { bid, ask, value: bid !== null && ask !== null ? (bid + ask) / 2 : (bid ?? ask ?? last?.price ?? REFERENCE[good]) };
}

/** What a unit of what it makes has brought lately, in cents, and up to which of its own trades it has looked. */
interface FirmMemory {
  gets: number[];
  seen: number;
}
function learn(account: Account, { prices, made, lying }: { prices: Prices[]; made: Iterable<number>; lying: Bag }): number[] {
  const memory = (account.memory ??= { gets: bag(), seen: 0 }) as FirmMemory;
  const { gets } = memory;
  for (const g of new Set([...made, ...gets.flatMap((n, g) => (n ? [g] : []))])) {
    const { bid, value } = prices[g];
    if (!gets[g]) gets[g] = Math.round(value);
    // Whatever lies there and finds no buyer will have to go for what is offered.
    else if (bid !== null && lying[g] >= lotOf(g) && bid < gets[g]) gets[g] -= Math.ceil((gets[g] - bid) * FORGETS);
    // And when more is offered than it remembers, it takes heart. It would never make again what it once gave up otherwise.
    else if (bid !== null && bid > gets[g]) gets[g] += Math.ceil((bid - gets[g]) * FORGETS);
  }
  for (const { id, side, good, qty, price } of account.fills) {
    if (id <= memory.seen || side !== 'sell' || !gets[good]) continue;
    gets[good] = Math.round(gets[good] + (price - gets[good]) * Math.min(0.5, qty * LEARNS));
  }
  memory.seen = account.nextFill - 1;
  return gets;
}

function manage(state: State, firm: Firm, yard: State) {
  const { hull, corp, station, account: owner } = firm;
  const account = state.accounts[owner];
  const fabs = planOf(hull).fabs.filter((p) => p.fab!.good !== null);
  if (!fabs.length) return;
  const have = goodsOf(firm, account.stock[station]);
  /** With what freighters bring. */
  const due = [...have];
  for (const { good, n } of underWay(state, owner)) due[good] += n;
  const prices = GOODS.map((_, g) => pricesOf(state, firm, g));
  const makes = () => new Set(fabs.map((p) => p.fab!.good!));
  const gets = learn(account, { prices, made: makes(), lying: account.stock[station] });
  retool(state, firm, yard, { prices, gets, due });
  const made = makes();
  /** Units a second of each good that its machines take when all of them run, and how many it wants to have. */
  const uses = bag();
  const wants = bag();
  /** How much of the going price for its ingredients the best use of them pays for. */
  const pays = bag();
  for (const part of fabs) {
    const { fab } = part;
    const batch = BATCHES[fab!.good!]!;
    const { inputs, output } = batch;
    const ticks = batchTicks(batch, defOf(part).fab!.tier);
    const worth = output * gets[fab!.good!] * (1 - MARGIN);
    const going = inputs.reduce((n, k, i) => n + k * prices[i].value, 0);
    // Whole sets only. A lot of one ingredient is no use as long as another one cannot be had.
    const sets = Math.min(...inputs.flatMap((k, i) => (k ? [Math.floor(due[i] / k)] : [])));
    const batches = Math.min(Math.ceil((STOCKED * 10) / ticks), sets + SETS);
    inputs.forEach((k, i) => {
      if (!k) return;
      uses[i] += (k * 10) / ticks;
      wants[i] += k * batches;
      pays[i] = Math.max(pays[i], Math.min(DEAREST, worth / going));
    });
  }

  // What it sells and buys. One order for each good, which stays as long as it is about right.
  const wanted = uses.flatMap((use, g) => (use && !made.has(g) ? [g] : []));
  /** What it makes, and what is left over from recipes that it had before. */
  const sells = new Set(have.flatMap((n, g) => (made.has(g) || (!uses[g] && n >= lotOf(g)) ? [g] : [])));
  for (const { id, side, good } of [...ordersOf(state, owner)]) if (side === 'buy' ? !wanted.includes(good) : !sells.has(good)) cancelOrder(state, owner, id);
  // What it is shortest of comes first. The machines stand still without it, whatever else there is.
  let money = freeCash(account) + wanted.reduce((sum, g) => sum + holdsOn(state, firm, g), 0);
  for (const g of wanted.sort((a, b) => due[a] / uses[a] - due[b] / uses[b] || a - b)) {
    const step = priceStep(g);
    const limit = Math.max(step, Math.floor((prices[g].value * pays[g]) / step) * step);
    const n = Math.max(0, Math.min(wants[g] - due[g], Math.floor(money / limit)));
    money -= n * limit;
    order(state, firm, 'buy', g, n, limit);
  }
  for (const g of sells) {
    const step = priceStep(g);
    const { bid, ask, value } = prices[g];
    // Always a little cheaper than the others, and down to what is offered when nobody buys for long.
    const hoped = (gets[g] || value) * (bid !== null && (gets[g] || value) <= bid * NEAR ? 1 : HOPES);
    // Ingredients that it has no use for any more only take up room. They go for whatever is offered, if that is not next to nothing.
    const limit = !gets[g] && bid !== null && bid >= REFERENCE[g] * SCRAP ? bid : Math.max(bid ?? 0, Math.min(hoped, ask === null ? Infinity : ask - step));
    order(state, firm, 'sell', g, account.stock[station][g] - keeps(uses[g]), Math.round(limit / step) * step);
  }

  // What no bot works on any more waits for goods that are promised to a buyer or were used up. It asks anew for what it needs now.
  const { fetching, carried } = claimsOf(corp);
  for (const { id } of [...corp.transfers]) if (!fetching.has(id) && !carried.has(id)) perform(yard, 0, { type: 'cancelTransfer', transfer: id });
  // Its bots carry what it bought aboard, and what it made to the station.
  if (!corp.transfers.some((t) => t.from === 'depot')) {
    const aboard = have.map((n, g) => n - account.stock[station][g]);
    const goods = pick((g) => (uses[g] && !made.has(g) ? Math.min(freeGoods(state, owner, station, g), Math.ceil(use(uses[g], ABOARD)) - aboard[g]) : 0));
    if (goods) perform(yard, 0, { type: 'transfer', from: 'depot', to: hull.id, goods });
  }
  if (!corp.transfers.some((t) => t.to === 'depot')) {
    const free = bag();
    for (const part of hull.parts) if (part.store) for (const stack of part.store) if (stack) free[stack[0]] += stack[1];
    let space = freeSpace(state, owner);
    const goods = pick((g) => {
      if (!sells.has(g)) return 0;
      const n = Math.min(space, free[g] - keeps(uses[g]), FULL - account.stock[station][g]);
      if (n >= lotOf(g)) space -= n;
      return n;
    });
    if (goods) perform(yard, 0, { type: 'transfer', from: hull.id, to: 'depot', goods });
  }
}
/** Ticks from the beginning or the last change of a fabricator to the next one, and how much more another recipe has to bring in a second to be worth one. */
const SETTLED = 1200;
const BETTER = 1.3;
/** Units of one good that lie unsold before it makes something else rather than more of that. */
const GLUT = 60;
/** What it reckons with when nobody offers an ingredient: that much more than it usually costs, and days of waiting. */
const NONE = 1.5;
/** Each further machine that makes the same brings the price down by about this. */
const SAME = 0.12;
/** What it reckons to get for something that it has not sold yet, next to what is offered for it. */
const AT_FIRST = 1.05;
/** Leftovers go for no less than this share of what they usually cost. */
const SCRAP = 0.75;
/**
 * Chooses what its fabricators make: whatever brings the most in a second at the prices of the book, out of what it knows
 * how to make. One at a time, never in the middle of a batch, and setting it up takes as long as for everybody.
 */
function retool(state: State, firm: Firm, yard: State, { prices, gets, due }: { prices: Prices[]; gets: readonly number[]; due: Bag }) {
  const { hull, account: owner } = firm;
  const { fabs } = planOf(hull);
  const makers = (good: number, but: number) => fabs.filter((p) => p.id !== but && p.fab!.good === good).length;
  /** Units for sale that are not its own. */
  const offered = (good: number) => state.books[good].asks.reduce((n, o) => (o.owner === owner ? n : n + o.qty - o.filled), 0);
  const earns = (good: number, but: number, tier: Tier) => {
    const batch = BATCHES[good]!;
    const { inputs, output } = batch;
    const ticks = batchTicks(batch, tier);
    if (due[good] >= GLUT) return -Infinity;
    const { bid, value } = prices[good];
    const price = (gets[good] || Math.min(value, bid === null ? value * 0.8 : bid * AT_FIRST)) * (1 - MARGIN - SAME * makers(good, but));
    let cost = 0;
    let there = true;
    inputs.forEach((k, i) => {
      if (!k) return;
      const made = fabs.some((p) => p.id !== but && p.fab!.good === i);
      cost += k * (due[i] >= k * 2 ? prices[i].value : (prices[i].ask ?? prices[i].value * NONE));
      if (!made && due[i] + offered(i) < k * 2) there = false;
    });
    return there ? (output * price - cost) / ticks : -Infinity;
  };
  for (const { id, fab } of fabs) {
    if (fab!.left || fab!.until || state.tick - (firm.chose[id] ?? 0) < SETTLED) continue;
    const { tier } = defOf(hull.parts.find((p) => p.id === id)!).fab!;
    const now = earns(fab!.good!, id, tier);
    const [best] = firm.makes
      .filter((g) => g !== fab!.good && BATCHES[g]!.tier <= tier)
      .map((good) => ({ good, worth: earns(good, id, tier) }))
      .sort((a, b) => b.worth - a.worth || a.good - b.good);
    if (!best || best.worth <= Math.max(0, now * BETTER)) continue;
    if (!perform(yard, 0, { type: 'setRecipe', ship: hull.id, module: id, good: GOODS[best.good] as MadeGood, limit: null }).ok) continue;
    firm.chose[id] = state.tick;
    return;
  }
}
/** It brings no more of one good to the station than this. */
const FULL = 120;
const use = (perSecond: number, seconds: number) => perSecond * seconds;
/** What it makes for its own machines stays with it. */
const keeps = (uses: number) => Math.ceil(use(uses, ABOARD));
/** The goods with enough of them to be worth it, or null for none. */
function pick(count: (good: number) => number): Stock | null {
  const goods: Stock = {};
  for (let g = 0; g < KINDS; g++) {
    const n = Math.floor(count(g));
    if (n >= lotOf(g)) goods[GOODS[g]] = n;
  }
  return Object.keys(goods).length ? goods : null;
}
const mine = (state: State, firm: Firm, side: Order['side'], good: number) =>
  [...ordersOf(state, firm.account)].find((o) => o.good === good && o.side === side);
const holdsOn = (state: State, firm: Firm, good: number) => mine(state, firm, 'buy', good)?.hold ?? 0;
function order(state: State, firm: Firm, side: Order['side'], good: number, qty: number, limit: number) {
  const { account: owner, station } = firm;
  const old = mine(state, firm, side, good);
  const n = Math.max(0, Math.floor(qty));
  if (old) {
    const left = old.qty - old.filled;
    // Not a new order for every small change: others have to be able to count on it. But it takes an offer that is there.
    const { bid, ask } = pricesOf(state, firm, good);
    const meets = side === 'buy' ? ask !== null && ask <= limit : bid !== null && bid >= limit;
    if (n >= lotOf(good) && !meets && Math.abs(old.limit! - limit) <= priceStep(good) && Math.abs(left - n) <= Math.max(LOT, left / 3)) return;
    cancelOrder(state, owner, old.id);
  }
  const most = side === 'buy' ? Math.min(n, freeSpace(state, owner)) : Math.min(n, freeGoods(state, owner, station, good));
  if (most < lotOf(good)) return;
  placeOrder(state, owner, { kind: 'limit', side, good, station, qty: most, limit, stop: null, maxSpend: null });
}

// --- How they come into a match ---

const company = (name: string): Corp => ({
  ...{ seat: 0, name, human: false, conceded: false, offersDraw: false, truce: 0, exposed: false, reliefs: 0, relief: null },
  ...{ nextTransfer: 1, transfers: [], bots: [], waits: {}, fog: [], finds: [], contacts: [], notices: [], nextNotice: 1, mind: null },
});

/** Adds one firm to a match that is being set up. The caller counts what it brings, see `belongings`. */
export function addFirm(state: State, { name, modules, recipes, makes, cargo, stock, cash, capacity }: FirmPlan, station: number): Firm {
  const { stations } = state.world;
  const lying = stations.map((_, i) => bag(i === station ? stock : {}));
  const account = state.accounts.push({ ...newAccount('firm', cash, capacity, lying), name }) - 1;
  const firm: Firm = { name, account, station, corp: company(name), hull: null!, piles: [], nextPile: 1, makes: makes.map((g) => indexOf[g]), chose: {}, decides: true };
  const yard = { ...yardOf(state, firm), hulls: [], nextBody: state.nextBody, nextModule: state.nextModule, nextBot: state.nextBot };
  firm.hull = assemble(yard, 0, name, modules, cargo);
  yards.delete(firm);
  Object.assign(state, { nextBody: yard.nextBody, nextModule: yard.nextModule, nextBot: yard.nextBot });
  Object.assign(firm.hull, berth(state, firm));
  // Set up for these already. Any other recipe takes the time that it takes everybody.
  planOf(firm.hull).fabs.forEach((part, i) => (part.fab!.good = part.fab!.set = recipes[i] ? indexOf[recipes[i]] : null));
  (state.firms ??= []).push(firm);
  return firm;
}
/** One after the other round the stations, as far apart as there are stations. */
export function addFirms(state: State, { plans, count }: Firms, seats: number) {
  const all = exchanges(state.world);
  const list = plans.slice(0, count(seats));
  list.forEach((plan, i) => addFirm(state, plan, list.length < all ? Math.floor((i * all) / list.length) : i % all));
}

/**
 * Where the ship lies: with its airlock at the station, on the side that is furthest round from the ways to the starts and
 * to the middle of the belt. Ships of the companies look for their place elsewhere, see `depotSpot`.
 */
function berth(state: State, firm: Firm) {
  const at = state.world.stations[firm.station];
  const { hull } = firm;
  const r = planOf(hull).radius;
  const ways = [...state.world.zones, { x: 0, y: 0 }].filter((p) => distance(p.x, p.y, at.x, at.y) > at.radius).map((p) => headingTo(p.x - at.x, p.y - at.y));
  const others = (state.firms ?? []).filter((f) => f.station === firm.station).map((f) => f.hull);
  const apart = (a: number, b: number) => Math.min(wrapHeading(a - b), wrapHeading(b - a));
  let best = { x: 0, y: 0, heading: 0, room: -1 };
  for (let i = 0; i < 32; i++) {
    const angle = wrapHeading(Math.round((i * TURN) / 32));
    // The airlock faces the station, and as near as a ship may dock.
    const far = at.radius + BOT_RANGE / 2;
    const heading = wrapHeading(angle + TURN / 2 - (lockSide(hull) * TURN) / 4);
    const spot = settle({ x: at.x + cosine(angle) * far, y: at.y + sine(angle) * far }, heading, hull);
    if (others.some((o) => distance(o.x, o.y, spot.x, spot.y) < planOf(o).radius + r + 4 * CELL)) continue;
    const room = Math.min(TURN, ...ways.map((w) => apart(w, angle)));
    if (room > best.room) best = { ...spot, heading, room };
  }
  const { x, y, heading } = best;
  return { x: Math.round(x), y: Math.round(y), heading };
}
const lockSide = (hull: Firm['hull']) => planOf(hull).airlocks[0].rot;
/** Where the pivot of a hull has to be so that the doorstep of its airlock is at a place. */
function settle(at: { x: number; y: number }, heading: number, hull: Firm['hull']) {
  const step = doorstep({ ...hull, x: 0, y: 0, heading }, planOf(hull).airlocks[0]);
  return { x: at.x - step.x, y: at.y - step.y };
}

/** Everything a firm has when a match begins, built in or not. */
export function belongings(state: State): Bag {
  const sum = bag();
  for (const { hull } of state.firms ?? [])
    for (const part of hull.parts) {
      pour(sum, part.made);
      insideOf(part, sum);
    }
  return sum;
}

const shown = new WeakMap<Firm, FactoryView>();
/** What everybody sees of them: where they lie, their rooms, and which of the machines run. */
export function factoriesOf(state: State): Record<number, FactoryView> | undefined {
  return (
    state.firms &&
    Object.fromEntries(
      state.firms.map((firm) => {
        const { name, hull } = firm;
        const { byId, fabs, radius } = planOf(hull);
        let view = shown.get(firm);
        if (!view) {
          const modules = Object.fromEntries(hull.parts.map((p) => [p.id, { ...asPlaced(p), health: 100, running: !p.fab }]));
          view = { name, x: hull.x, y: hull.y, heading: hull.heading, pivot: hull.pivot, radius: Math.round(radius), makes: [], modules };
          shown.set(firm, view);
        }
        const yard = yardOf(state, firm);
        const makes = [...new Set(fabs.flatMap((p) => (p.fab!.good === null ? [] : [GOODS[p.fab!.good]])))];
        if (makes.join() !== view.makes.join()) shown.set(firm, (view = { ...view, makes }));
        const changed = fabs.filter((p) => looksBusy(yard, hull, p) !== view!.modules[p.id].running);
        // A new one only when something changed. Views are compared with the last one that was sent.
        if (changed.length) {
          const modules = { ...view.modules };
          for (const { id } of changed) modules[id] = { ...modules[id], running: looksBusy(yard, hull, byId.get(id)!) };
          shown.set(firm, (view = { ...view, modules }));
        }
        return [hull.id, view];
      }),
    )
  );
}
