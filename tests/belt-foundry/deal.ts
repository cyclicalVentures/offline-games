import {
  CELL,
  GOODS,
  RECIPES,
  STARTER,
  isRaw,
  quote,
  type Command,
  type DesignPart,
  type Good,
  type MadeGood,
  type ModuleType,
  type Placed,
  type Stock,
  type View,
} from '../../src/games/belt-foundry/shared';
import { bag, pour, total, type Bag } from '../../src/games/belt-foundry/core/bag';
import { wanting } from '../../src/games/belt-foundry/core/claims';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { insideOf } from '../../src/games/belt-foundry/core/industry';
import { takeFrom } from '../../src/games/belt-foundry/core/crew';
import { letterOf, makeAsteroid, oreIn } from '../../src/games/belt-foundry/core/rocks';
import { streamSeed } from '../../src/games/belt-foundry/core/random';
import { assemble, newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { decide, newMind } from '../../src/games/belt-foundry/core/rivals';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/growth';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { ONE_STATION } from './scene';

/**
 * One lot of goods between two companies, to see whether there is a price that is good for both. The seller has the
 * ingredients and spare time on its Fabricator II. The buyer keeps its own busy with something it needs more. Everything
 * else is a real match: the way to the depot, bots, energy, and the makers' offers as they stand. Only the rocks at home
 * give way to one large rock with every kind of ore, so that a minute away from it costs the same in every try.
 *
 * Whoever decides for a company can be exchanged, see `Decider`. The scripted ones below only do what they are told.
 */
export interface Lot {
  good: MadeGood;
  n: number;
  /** What the buyer's Fabricator II is busy with. */
  busy: MadeGood;
}
export const LOT: Lot = { good: 'motor', n: 12, busy: 'control' };
export const SELLER = 0,
  BUYER = 1;
/** Aboard at the beginning, enough for either of them to make the lot. */
export const STOCK: Record<'seller' | 'buyer', Stock> = {
  seller: { steel: 60, wire: 60, control: 20 },
  buyer: { steel: 40, wire: 100, polymer: 80, wafer: 100, control: 20 },
};
/** What the two Fabricators I of each make all the time. */
export const LINES = [
  ['steel', 'wire'],
  ['wire', 'wafer'],
] as const;
/** Everything above this many units of a good goes into something else at once, so that storage is never what stops them. */
export const KEPT = 40;
/** Looks every two seconds, like the game's own rivals. */
export type Decider = (view: View, seat: number) => Command[];

/** Both companies with the same ship: two Fabricators I, one II, two drills and two reactors. */
export const SHIP: Placed[] = [
  ...STARTER.modules,
  ...GROWTH.slice(0, GROWTH.findIndex((s) => s.name === 'a radar')).flatMap((s) => s.modules),
];
const put = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
/** Without its Fabricator II, and what it takes to put one there. */
export const FAB2 = SHIP.filter((m) => m.type === 'fab2');
export const PLAIN = SHIP.filter((m) => m.type !== 'fab2');
/** One more Fabricator II, where a rival would put its Fabricator III. */
export const TWICE: Placed[] = [...SHIP, put('corridor', -1, 5), put('corridor', 0, 5), put('corridor', 1, 5), put('fab2', -1, 6)];
/** The smallest ship that can carry something without help: 240 units, ten bots of its own, a reactor and two thrusters. */
export const COURIER: Placed[] = [
  ...[1, 2, 3].map((y) => put('corridor', 0, y)),
  ...[1, 2, 3, 4].map((x) => put('corridor', x, 2)),
  put('thruster', -2, 1, 2),
  put('thruster', -2, 3, 2),
  put('quarters', 1, 0),
  put('storage', 1, 3),
  put('command', 4, 0),
  put('reactor', 4, 3),
  put('airlock', 5, 2),
];
export interface Setup {
  /**
   * How far the homes of the two lie from the station where the lot changes hands, in cells. Without it they are as the map
   * has them. The lot lies where the seller unloads it and has to be picked up there. So with a station each, the seller's
   * way is the one to its own station, and the buyer's the one to the seller's: short at the same one, long across the belt.
   */
  away?: readonly [number, number];
  stock?: Record<'seller' | 'buyer', Stock>;
  ships?: readonly [Placed[], Placed[]];
  /** Who has a courier beside its works. */
  couriers?: readonly [boolean, boolean];
  /** Another number gives both of them another rock at home, with the same ore in it. */
  rock?: number;
  /** An ore that does not exist at the home of one of them. */
  lacks?: readonly [Good | null, Good | null];
  /** Money that both of them have earned already, in cents. */
  cash?: number;
}
const EVERY: Good[] = ['iron', 'copper', 'silica', 'carbon', 'iron', 'copper', 'silica', 'carbon', 'iron', 'ice'];
export function dealMatch(seed: number, { away, stock = STOCK, ships = [SHIP, SHIP], couriers = [false, false], rock: nth = 0, lacks = [null, null], cash = 0 }: Setup = {}): State {
  const state = newMatch({ match: 'deal', seed, players: ['Seller', 'Buyer'].map((name) => ({ name, human: true })) }, ONE_STATION);
  for (const corp of state.corps) {
    state.accounts[corp.seat].cash += cash;
    state.ledger.cashStart += cash;
    const old = state.hulls.find((h) => h.owner === corp.seat)!;
    for (const part of old.parts) {
      part.made.forEach((n, g) => (state.ledger.start[g] -= n));
      insideOf(part).forEach((n, g) => (state.ledger.start[g] -= n));
      state.ledger.energyLost += part.energy;
    }
    state.hulls = state.hulls.filter((h) => h !== old);
    corp.bots = corp.bots.filter((b) => b.home !== old.id);
    const cargo = corp.seat === SELLER ? stock.seller : stock.buyer;
    const hull = assemble(state, corp.seat, 'Works', ships[corp.seat], cargo);
    const far = away ? away[corp.seat] * CELL : Math.hypot(old.x, old.y);
    const out = far / Math.hypot(old.x, old.y);
    const home = { x: Math.round(old.x * out), y: Math.round(old.y * out) };
    Object.assign(hull, { ...home, heading: old.heading });
    pour(state.ledger.start, bag(cargo));
    if (couriers[corp.seat]) {
      const side = beside(home);
      Object.assign(assemble(state, corp.seat, 'Courier', COURIER), { ...side, heading: old.heading });
    }
    for (const h of state.hulls) if (h.owner === corp.seat) for (const part of h.parts) pour(state.ledger.start, part.made);
    // One rock at home, away from the depot, instead of all the others.
    const at = { x: home.x * (1 + (36 * CELL) / far), y: home.y * (1 + (36 * CELL) / far) };
    const near = (r: { x: number; y: number }) => [old, home].some((h) => Math.hypot(r.x - h.x, r.y - h.y) < 120 * CELL);
    for (const rock of state.rocks.filter(near)) oreIn(rock).forEach((n, g) => (state.ledger.start[g] -= n));
    state.rocks = state.rocks.filter((r) => !near(r));
    const rock = makeAsteroid({ rock: streamSeed(seed, 'rock' + (nth || '')) }, 'rock', state.nextBody++, at.x, at.y, 19, 0.45, { iron: 1 });
    // Every kind lies everywhere in it, so it does not matter where somebody has cut.
    const mix = EVERY.map((good) => GOODS.indexOf(good === lacks[corp.seat] ? 'iron' : good));
    let cell = 0;
    rock.rows = rock.rows.map((row) => row.replace(/a/g, () => letterOf(mix[(cell++ * 7) % 10])));
    state.rocks.push(rock);
    pour(state.ledger.start, oreIn(rock));
    corp.finds = [];
  }
  return state;
}
/** Where a courier waits: near enough for the bots, towards the depot and to the side, out of the way of the drills. */
const beside = ({ x, y }: { x: number; y: number }) => {
  const far = Math.hypot(x, y),
    [ux, uy] = [x / far, y / far];
  return { x: Math.round(x - (ux * 10 - uy * 24) * CELL), y: Math.round(y - (uy * 10 + ux * 24) * CELL) };
};
/** Takes what is more than `KEPT` out of the storage rooms of a company and counts it, but for the goods that are to be carried
 *  and for what a room that is being built still lacks. */
export function spend(state: State, seat: number, spent: Bag, but: readonly Good[] = []) {
  for (const hull of state.hulls) {
    if (hull.owner !== seat) continue;
    const kept = bag();
    for (const ghost of hull.ghosts) pour(kept, wanting(state, ghost));
    cargoOf(hull).forEach((n, g) => {
      if (but.includes(GOODS[g])) return;
      let over = n - KEPT - kept[g] - (seat === BUYER && ['wire', 'wafer', 'polymer'].includes(GOODS[g]) ? KEPT : 0);
      for (const part of hull.parts)
        if (over > 0 && part.store) {
          const taken = takeFrom(part, g, over);
          over -= taken;
          spent[g] += taken;
          state.ledger.start[g] -= taken;
        }
    });
  }
}
/** Lets both decide and time pass. `each` sees the match after every tick. */
export function play(state: State, who: readonly (Decider | null)[], ticks: number, each: (state: State) => void = () => {}) {
  for (const end = state.tick + ticks; state.tick < end; ) {
    who.forEach((decides, seat) => {
      if (!decides || (state.tick + 1 + seat * 7) % 20) return;
      for (const command of decides(viewFor(state, seat), seat)) {
        const answer = perform(state, seat, command);
        // A script asks only once, so an order that is turned down would spoil the whole try without a word.
        if (!answer.ok && ['transfer', 'placeOrder', 'buildShip', 'refit', 'visitDepot'].includes(command.type)) console.log('REFUSED', state.tick, seat, answer.code, JSON.stringify(command).slice(0, 120));
      }
    });
    step(state);
    each(state);
  }
}
/** The game's own rival in place of a script. */
export function rival(): Decider {
  const mind = newMind();
  return (view) => decide(view, mind);
}

// --- What a script can be told to do ---

export interface Task {
  /** What its Fabricators II make, one after the other, each until there are so many more than at the beginning. */
  make: [MadeGood, number | null][];
  /** Puts these up first, on its works. */
  build?: Placed[];
  /** Has its bots build a courier beside its works. */
  launch?: boolean;
  /** Goes to the depot once it has these aboard, and sells them there for no less than `price` cents each. */
  sell?: { good: Good; n: number; price: number };
  /** Goes to the depot, buys these for at most `price` cents each and brings them aboard. Null takes any price. */
  buy?: { good: Good; n: number; price: number | null };
  /** Takes these along as well, and leaves them there. */
  out?: Stock;
  /** Brings these home that lie there already. */
  fetch?: Stock;
  /** Ticks after which it leaves for the depot. */
  leave?: number;
}
const shipsOf = (view: View, seat: number) =>
  Object.entries(view.ships)
    .flatMap(([id, s]) => (s.own && s.owner === seat ? [{ id: Number(id), ship: s }] : []))
    .sort((a, b) => a.id - b.id);
const has = (stock: Stock, wanted: Stock) => (Object.entries(wanted) as [Good, number][]).every(([g, n]) => (stock[g] ?? 0) >= n);
const less = (stock: Stock, held: Stock) => Object.fromEntries(Object.entries(stock).map(([g, n]) => [g, n! - (held[g as Good] ?? 0)])) as Stock;
/**
 * Mines at home, keeps both Fabricators I on their goods, and does its errand once. A company with a courier sends that
 * one while its works go on. Bots load it and empty it again beside the works, through the airlocks, like any other transfer.
 */
export function script(task: Task): Decider & { over(): boolean } {
  let home: { x: number; y: number } | null = null,
    first: Stock | null = null,
    made = 0,
    phase: 'home' | 'load' | 'there' | 'back' | 'done' = 'home',
    asked = false,
    sold = false,
    begun = false;
  const { sell, buy, fetch } = task;
  const out: Stock = { ...task.out, ...(sell ? { [sell.good]: sell.n } : {}) },
    back: Stock = { ...fetch, ...(buy ? { [buy.good]: buy.n } : {}) };
  const errand = !!(Object.keys(out).length + Object.keys(back).length);
  const decide: Decider = (view, seat) => {
    const [works, courier] = shipsOf(view, seat);
    if (!works) return [];
    const { id, ship } = works,
      carrier = courier ?? works;
    home ??= { x: ship.x, y: ship.y };
    first ??= { ...view.me.owned };
    const list: Command[] = [];
    if (task.build && !begun) {
      begun = true;
      const design: DesignPart[] = Object.entries(ship.modules).map(([key, { type, x, y, rot }]) => ({ id: Number(key), type, x, y, rot }));
      list.push({ type: 'refit', ship: id, modules: [...design, ...task.build.map((m) => ({ ...m, id: null }))] });
    }
    if (task.launch && !begun) {
      begun = true;
      list.push({ type: 'buildShip', near: id, ...beside(home), heading: ship.heading, blueprint: { name: 'Courier', modules: COURIER } });
    }
    // Its bots carry the load and nothing else, or it would fill up with ore.
    if (courier?.ship.collect) list.push({ type: 'setCollect', ship: courier.id, on: false });
    const fabs = Object.entries(ship.modules).filter(([, m]) => m.fab);
    const recipe = (module: string, good: MadeGood | null) => {
      if (ship.modules[Number(module)].fab!.good !== good) list.push({ type: 'setRecipe', ship: id, module: Number(module), good, limit: null });
    };
    // A Fabricator II takes more steel than the buyer has, and then there would be none for the lot.
    const waits = !!task.build && !made;
    fabs.filter(([, m]) => m.type === 'fab1').forEach(([module], i) => recipe(module, waits && !i ? 'steel' : LINES[seat][i % 2]));
    // What is sold later is still made only once.
    while (task.make[made]?.[1] && (view.me.owned[task.make[made][0]] ?? 0) >= (first[task.make[made][0]] ?? 0) + task.make[made][1]!) made++;
    const now = task.make[made];
    for (const [module, m] of fabs)
      if (m.type === 'fab2') {
        recipe(module, now ? now[0] : null);
        // Bots go there first, for that is what it cannot do without.
        if (m.priority !== 'high') list.push({ type: 'setPriority', ship: id, module: Number(module), priority: 'high' });
      }

    const { depot } = view.me;
    const moving = Object.keys(view.me.transfers).length > 0;
    /** Asks once, and is through when nothing of it is left to do. */
    const move = (from: number | 'depot', to: number | 'depot', goods: Stock) => {
      if (!Object.keys(goods).length) return true;
      if (asked) return !moving;
      asked = true;
      list.push({ type: 'transfer', from, to, goods });
      return false;
    };
    const next = (to: typeof phase) => {
      phase = to;
      asked = false;
    };
    if (phase === 'home' && errand && view.tick >= (task.leave ?? 0) && has(less(ship.cargo.stock, ship.cargo.held), out)) next(courier ? 'load' : 'there');
    /** The works follow the ore, so a courier has to come beside them again before bots can cross. */
    const alongside = () => {
      if (!courier || ship.near.ships.includes(courier.id)) return true;
      if (!courier.ship.route.length) list.push({ type: 'move', ship: courier.id, ...beside(ship), heading: null, queue: false });
      return false;
    };
    if (phase === 'load' && (asked || alongside()) && move(id, carrier.id, out)) next('there');
    if (phase === 'there') {
      if (carrier.ship.near.station === null) {
        if (!carrier.ship.route.some((w) => w.kind === 'depot')) list.push({ type: 'visitDepot', ship: carrier.id, station: 0, queue: false });
      } else if (!sold) {
        if (move(carrier.id, 'depot', out)) {
          sold = true;
          asked = false;
          // The offer stays there by itself, so nobody has to wait beside it.
          if (sell) list.push({ type: 'placeOrder', kind: 'limit', side: 'sell', good: sell.good, station: 0, qty: sell.n, limit: sell.price, stop: null, maxSpend: null });
          if (buy) list.push({ type: 'placeOrder', kind: buy.price === null ? 'market' : 'limit', side: 'buy', good: buy.good, station: 0, qty: buy.n, limit: buy.price, stop: null, maxSpend: null });
        }
      } else if (asked || has(less(depot.stations[0].stock, depot.stations[0].held), back)) if (move('depot', carrier.id, back)) next('back');
    }
    if (phase === 'back') {
      if (!courier) next('done');
      else if ((asked || alongside()) && move(courier.id, id, back)) next('done');
    }
    // At work: the nearest rock at home that still has ore.
    if ((phase !== 'there' || courier) && !ship.route.some((w) => w.kind === 'mine')) {
      const rocks = Object.entries(view.rocks)
        .filter(([, r]) => Object.values(r.stock ?? {}).some(Boolean) && Math.hypot(r.x - home!.x, r.y - home!.y) < 100 * CELL)
        .sort(([, a], [, b]) => Math.hypot(a.x - ship.x, a.y - ship.y) - Math.hypot(b.x - ship.x, b.y - ship.y));
      // From far away it does not see them.
      if (!rocks.length && !ship.route.length && Math.hypot(ship.x - home.x, ship.y - home.y) > 20 * CELL)
        list.push({ type: 'move', ship: id, ...home, heading: null, queue: false });
      if (rocks.length) list.push({ type: 'mine', ship: id, rock: Number(rocks[0][0]), queue: false });
    }
    return list;
  };
  /** Everything is where it should be, and whoever carried it is back. */
  return Object.assign(decide, { over: () => phase === 'done' });
}

// --- What it came to ---

/** Everything a company has that it could use or sell, wherever it is, and its money. Half-made goods count as their ingredients. */
export function holdings(state: State, seat: number): { goods: Bag; cash: number } {
  const goods = bag();
  for (const hull of state.hulls) if (hull.owner === seat) for (const part of hull.parts) insideOf(part, goods);
  for (const bot of state.corps[seat].bots) if (bot.n) goods[bot.good!] += bot.n;
  for (const here of state.accounts[seat].stock) pour(goods, here);
  return { goods, cash: state.accounts[seat].cash };
}
/** In the storage rooms of its works. What still lies in a courier has not arrived. */
export const aboard = (state: State, seat: number, good: Good) => cargoOf(worksOf(state, seat))[GOODS.indexOf(good)];
export const worksOf = (state: State, seat: number) => state.hulls.find((h) => h.owner === seat)!;
export const bids = (view: View, good: Good, n: number) => quote(view.market[good], 'sell', 0, n);
export const asks = (view: View, good: Good, n: number) => quote(view.market[good], 'buy', 0, n);
/**
 * What a difference in goods comes to with the offers that stand in the book, in cents: what the goods would fetch, and
 * what it would cost to buy them again. `short` is what the book cannot take or give, at the last price it had.
 */
export function worth(view: View, goods: Bag): { fetch: number; replace: number; short: Stock } {
  let fetch = 0,
    replace = 0;
  const short: Stock = {};
  goods.forEach((n, g) => {
    if (!n) return;
    const good = GOODS[g];
    const sign = Math.sign(n),
      many = Math.abs(n);
    const sold = bids(view, good, many),
      bought = asks(view, good, many);
    fetch += sign * sold.cash;
    replace += sign * (bought.cash + (many - bought.filled) * (bought.worst ?? 0));
    if (bought.filled < many || sold.filled < many) short[good] = sign * Math.max(many - bought.filled, many - sold.filled);
  });
  return { fetch, replace, short };
}
export const units = total;
/** Units of ore in a list of goods, those in finished goods included. */
export const ore = (goods: Bag) => goods.reduce((sum, n, g) => sum + n * rawIn(GOODS[g]), 0);
const rawIn = (good: Good): number => {
  if (isRaw(good)) return 1;
  const { inputs, output } = RECIPES[good as MadeGood];
  return Object.entries(inputs).reduce((sum, [g, n]) => sum + n! * rawIn(g as Good), 0) / output;
};
