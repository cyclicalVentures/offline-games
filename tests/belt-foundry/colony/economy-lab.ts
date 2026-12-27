/**
 * tsx tests/belt-foundry/colony/economy-lab.ts roster=mixed minutes=40 seed=11
 *
 * What the colony's money and prices do over a whole match, and which line of business pays. The match is real: its
 * clock, exchanges, makers, factories, freighters, the colony with its treasury, and every unit and cent. Only the
 * companies are made up. Each has a few lines of business that go by the clock: buy or make something, be away for as
 * long as a real ship took, hand over, come back. Nobody fights, and no bot walks anywhere.
 *
 * With grows=1 companies buy more ships while the match runs, of the kind that pays best at the prices of that moment.
 *
 * With json=file it adds one line with all numbers to that file.
 */
import { appendFileSync } from 'node:fs';
import { CELL, FULL, GOODS, GOOD_INFO, MODULES, TURN, flightTime, isRaw, stackSize, wantedBy, type Good, type MatchMinutes, type Stock } from '../../../src/games/belt-foundry/shared';
import { problems } from '../../../src/games/belt-foundry/core/audit';
import { indexOf as g } from '../../../src/games/belt-foundry/core/bag';
import { extend } from '../../../src/games/belt-foundry/core/colony/clock';
import { MINUTE } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { quotesOf, settleArrivals, tradeAtColony } from '../../../src/games/belt-foundry/core/colony/town';
import { cancelOrder, freeCash, freeGoods, freeSpace, ordersOf, placeOrder } from '../../../src/games/belt-foundry/core/market';
import { below, roll, streamSeed, type Streams } from '../../../src/games/belt-foundry/core/random';
import { step } from '../../../src/games/belt-foundry/core/step';
import { COLONY_FAR } from '../../../src/games/belt-foundry/core/colony/setup';
import { colonyMatch } from './fixture';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const { roster = 'mixed', seed = '11', json = '', every = '5', grows = '' } = args;
const minutes = Number(args.minutes ?? 40) as MatchMinutes;
const longer = Number(args.longer ?? 0);

// --- What companies do ---

/**
 * `stay` is minutes at each end. `needs` is for everybody aboard and one way: air, meals and washing for a day of two minutes. Both
 * and how people arrive were measured for the express and the liner with real ships and real people, see `economy-trip.ts`. `parts` is what the parts of such a ship are worth, in credits.
 */
interface Ship {
  way: number;
  stay: number;
  /** For freight, beside what its passengers need. */
  slots: number;
  seats: number;
  needs: Stock;
  health: number;
  happiness: number;
  parts: number;
}
/**
 * Minutes for one way, by the game's own sum for what pushes a ship and what it weighs. The integration lane flew all of them but
 * the freighter in the real game, out and back, and they took 5 to 20 % longer than the sum because of rocks and other ships.
 */
const LONGER = 1.12;
const way = (type: 'thruster' | 'mediumThruster' | 'largeThruster', n: number, weight: number) => {
  const { main, side } = MODULES[type].thrust!;
  const each = (push: number) => Math.round((push / weight) * CELL);
  return (flightTime({ ahead: each(main * n), astern: each(side * n), turn: TURN / 40 }, COLONY_FAR - 60 * CELL)! * LONGER) / 60;
};
const SHIPS = {
  // The first ship with two cabins, two small generators and a counter in place of its drill and its gun.
  starter: { way: way('thruster', 2, 136), stay: 1, slots: 2, seats: 4, needs: { food: 20, water: 15 }, health: 1, happiness: 0.75, parts: 720 },
  // Nobody eats or washes on it. They arrive hungry.
  express: { way: way('mediumThruster', 6, 430), stay: 1.2, slots: 4, seats: 4, needs: { water: 2 }, health: 0.95, happiness: 0.66, parts: 8200 },
  // It keeps food for the way there and has the holds for freight on the way back, and beside its passengers a few of them.
  liner: { way: way('thruster', 4, 613), stay: 3, slots: 24, seats: 20, needs: { food: 250, water: 217 }, health: 0.99, happiness: 0.9, parts: 10600 },
  // Five large storage rooms, three reactors and sixteen bots, with its goods. Nobody flew it yet.
  freight: { way: way('mediumThruster', 2, 290), stay: 2, slots: 80, seats: 0, needs: {}, health: 1, happiness: 1, parts: 4700 },
} satisfies Record<string, Ship>;
type Name = keyof typeof SHIPS;

/** Units a minute out of a ship that stays at home, to begin with and at its best, and when. */
const WORKS: Record<string, { makes: Stock; from: number }> = {
  mine: { makes: { iron: 14, copper: 8, silica: 8, carbon: 12, ice: 8 }, from: 1 },
  smelter: { makes: { steel: 10, wire: 8, polymer: 3 }, from: 5 },
  parts: { makes: { truss: 2, control: 2, wafer: 6, polymer: 3 }, from: 9 },
  water: { makes: { water: 40 }, from: 7 },
  farm: { makes: { food: 20, water: 10 }, from: 9 },
  deep: { makes: { stellium: 6 }, from: 12 },
};
interface Plan {
  /** Each ship is ready at a minute. */
  ships: [Name, number][];
  works: (keyof typeof WORKS)[];
}
const ROSTERS: Record<string, Plan[]> = {
  mixed: [
    { ships: [['express', 9], ['express', 16]], works: ['mine', 'smelter'] },
    { ships: [['liner', 14]], works: ['mine', 'farm', 'parts'] },
    { ships: [['freight', 9]], works: ['mine', 'water', 'smelter'] },
    { ships: [['starter', 5], ['freight', 18]], works: ['mine', 'parts', 'deep'] },
  ],
  two: [
    { ships: [['express', 9], ['express', 16]], works: ['mine', 'smelter', 'parts'] },
    { ships: [['freight', 9], ['liner', 16]], works: ['mine', 'water', 'farm'] },
  ],
  people: [
    { ships: [['express', 8], ['express', 12], ['express', 16]], works: ['mine', 'farm'] },
    { ships: [['liner', 12], ['express', 16]], works: ['mine', 'farm', 'water'] },
    { ships: [['liner', 14], ['liner', 20]], works: ['mine', 'water', 'farm'] },
    { ships: [['express', 8], ['express', 12], ['freight', 16]], works: ['mine', 'smelter', 'water'] },
  ],
  nobody: [
    { ships: [['freight', 9]], works: ['mine', 'smelter'] },
    { ships: [['freight', 12]], works: ['mine', 'parts', 'water'] },
  ],
  late: [
    { ships: [['express', 24], ['express', 26]], works: ['mine', 'smelter'] },
    { ships: [['freight', 12], ['liner', 26]], works: ['mine', 'parts', 'farm', 'water'] },
  ],
  hungry: [
    { ships: [['express', 8], ['express', 12]], works: ['mine', 'smelter'] },
    { ships: [['liner', 14], ['freight', 12]], works: ['mine', 'parts', 'deep'] },
  ],
  // One company lives from a liner alone and grows its food. The others are what it has to live beside.
  liner: [
    { ships: [['liner', 12]], works: ['mine', 'farm', 'water'] },
    { ships: [['express', 9], ['express', 16]], works: ['mine', 'smelter', 'water'] },
    { ships: [['freight', 9], ['freight', 20]], works: ['mine', 'farm', 'water', 'parts'] },
  ],
  // The same with nobody else who carries people.
  alone: [
    { ships: [['liner', 12]], works: ['mine', 'farm', 'water'] },
    { ships: [['freight', 9], ['freight', 20]], works: ['mine', 'farm', 'water', 'parts'] },
  ],
};

interface Line {
  /** The tick at which it was ready. */
  from: number;
  seat: number;
  name: Name;
  ship: Ship;
  station: number;
  at: 'home' | 'out' | 'there' | 'back';
  due: number;
  hold: Map<number, number>;
  aboard: number[];
  since: number;
  /** The minutes at which it left home. */
  left: number[];
  trips: number;
  people: number;
  /** For goods it bought, and what its own goods would have brought at the exchange. */
  paid: number;
  own: number;
  fares: number;
  sales: number;
  returns: number;
}

// --- The match ---

const plans = ROSTERS[roster];
const state = colonyMatch({ seats: plans.length, seed: Number(seed), minutes });
const colony = state.colony!;
const streams: Streams = { lab: streamSeed(Number(seed), 'lab') };
const exchanges = colony.station;
const newLine = (seat: number, name: Name, from: number): Line => ({ from, seat, name, ship: SHIPS[name], station: seat % exchanges, at: 'home', due: from, hold: new Map(), aboard: [], since: from, left: [], trips: 0, people: 0, paid: 0, own: 0, fares: 0, sales: 0, returns: 0 });
const lines: Line[] = plans.flatMap(({ ships }, seat) => ships.map(([name, from]) => newLine(seat, name, from * MINUTE)));
// Their goods lie aboard their ships and stations as well, and not only in the depot.
for (const corp of state.corps) state.accounts[corp.seat].capacity = 4000;
const waiting = Array.from({ length: exchanges }, () => 0);
/** What ships brought home from the colony and nobody has bought yet, by company and good. */
const fetched = plans.map(() => new Map<number, number>());
const fraction = plans.map(() => new Map<number, number>());
let persons = 0;

/** Goods that leave the match with a made-up ship, or come back from it. The ledger is told, so the audit still counts. */
function move(seat: number, station: number, good: number, n: number) {
  state.accounts[seat].stock[station][good] += n;
  state.ledger.start[good] += n;
  state.ledger.stations[station][n > 0 ? 'brought' : 'taken'][good] += Math.abs(n);
}
const has = (line: Line, good: number) => line.hold.get(good) ?? 0;
/** What a unit would bring there at once, or half of what it is usually worth if nobody asks for any. */
const worthAtHome = (station: number, good: number) => state.books[good].bids.find((o) => o.station === station)?.limit ?? GOOD_INFO[GOODS[good]].reference / 2;
const change = (line: Line, good: number, n: number) => line.hold.set(good, has(line, good) + n);
/** Takes own goods first, and buys the rest up to a price. Returns what is aboard now of the units asked for. */
function load(line: Line, good: number, n: number, most: number): number {
  const { seat, station } = line;
  const account = state.accounts[seat];
  const take = (bought = 0) => {
    const units = Math.min(n - got, freeGoods(state, seat, station, good));
    if (units > 0) {
      move(seat, station, good, -units);
      line.own += Math.max(0, units - bought) * worthAtHome(station, good);
      change(line, good, units);
      got += units;
    }
  };
  let got = 0;
  take();
  const step = 10;
  const limit = Math.max(step, Math.floor(most / step) * step);
  const want = Math.min(n - got, Math.max(0, freeSpace(state, seat)), Math.floor(freeCash(account) / limit));
  if (want > 0) {
    const before = account.cash;
    const had = freeGoods(state, seat, station, good);
    const placed = placeOrder(state, seat, { kind: 'limit', side: 'buy', good, station, qty: want, limit, stop: null, maxSpend: null });
    if (placed.ok) cancelOrder(state, seat, placed.order.id);
    line.paid += before - account.cash;
    // What lies at the other station comes with a freighter and is there for the next trip.
    take(freeGoods(state, seat, station, good) - had);
  }
  return got;
}
/** Sells what lies there to whoever pays `floor` of what it is usually worth, and puts the rest up for a little more than that. */
function sellOff(seat: number, station: number, good: number, floor: number, most = 60) {
  const account = state.accounts[seat];
  const mine = [...ordersOf(state, seat)].filter((o) => o.good === good && o.side === 'sell');
  for (const order of mine) if (state.tick - order.placed > 2 * MINUTE) cancelOrder(state, seat, order.id);
  const n = Math.min(60, most, freeGoods(state, seat, station, good));
  if (n <= 0) return 0;
  const before = account.cash;
  const usual = GOOD_INFO[GOODS[good]].reference;
  const sell = (qty: number, part: number, stays: boolean) => {
    const placed = placeOrder(state, seat, { kind: 'limit', side: 'sell', good, station, qty, limit: Math.max(10, Math.round((usual * part) / 10) * 10), stop: null, maxSpend: null });
    if (placed.ok && !stays) cancelOrder(state, seat, placed.order.id);
  };
  sell(n, floor, false);
  const left = Math.min(60, most, freeGoods(state, seat, station, good));
  if (left > 0 && !mine.length) sell(left, 1.1, true);
  return account.cash - before;
}
/** Fills the hold with what brings most for the room, by what is asked here and offered there right now. Returns credits it hopes for. */
function fill(line: Line) {
  let slots = line.ship.slots;
  const { bids } = quotesOf(state, colony);
  const others = lines.filter((l) => l !== line && l.at === 'out');
  const chances = (Object.entries(bids) as [Good, [number, number][]][])
    .map(([good, tiers]) => {
      const i = g[good];
      const coming = others.reduce((n, l) => n + has(l, i), 0);
      const all = tiers.reduce((n, [, qty]) => n + qty, 0);
      const pays = tiers.reduce((sum, [price, qty]) => sum + price * qty, 0) / Math.max(1, all);
      return { good, i, wants: all - coming, pays, gain: (pays - (state.books[i].asks[0]?.limit ?? GOOD_INFO[good].reference)) * stackSize(good) };
    })
    .filter((c) => c.wants > 0 && c.pays > 0)
    .sort((a, b) => b.gain - a.gain);
  let worth = 0;
  for (const { good, i, wants, pays } of chances) {
    if (slots <= 0) break;
    const n = load(line, i, Math.min(wants, slots * stackSize(good)), pays * 0.8);
    slots -= Math.ceil(n / stackSize(good));
    worth += (n * pays) / 100;
  }
  return worth;
}
function atHome(line: Line) {
  const { ship, seat, station } = line;
  const { asks } = quotesOf(state, colony);
  const unload = () => {
    for (const [good, n] of line.hold)
      if (n) {
        move(seat, station, good, n);
        line.own -= n * worthAtHome(station, good);
        line.hold.set(good, 0);
      }
  };
  if (!ship.seats) {
    unload();
    const worth = fill(line);
    // It goes for a hold that pays, or for something to fetch.
    if (worth > 250 || (worth > 0 && (asks.lattice || asks.cultures) && state.tick - line.since > 3 * MINUTE)) return true;
    unload();
    return false;
  }
  // Nobody flies for less than the trip is worth: food and water, and something for the time.
  const { fares } = quotesOf(state, colony);
  const next = fares.reduce((sum, [price, n]) => sum + price * n, 0) / Math.max(1, fares.reduce((n, [, qty]) => n + qty, 0));
  if (state.tick > 10 * MINUTE && next < 4000) return false;
  const needs = Object.entries(ship.needs) as [Good, number][];
  // As many as it can feed. A liner goes with half its seats taken once it has waited four minutes for more.
  let fed = ship.seats;
  for (const [good, n] of needs) {
    load(line, g[good], n - has(line, g[good]), GOOD_INFO[good].reference * 3);
    fed = Math.min(fed, Math.floor((has(line, g[good]) * ship.seats) / n));
  }
  const n = Math.min(fed, waiting[station]);
  if (n < ship.seats / 2 || (fed < ship.seats && state.tick - line.since < 4 * MINUTE)) return false;
  waiting[station] -= n;
  for (let i = 0; i < n; i++) {
    // Below zero, so that nobody takes them for one of the real people who wait at the exchanges.
    const id = -++persons;
    line.aboard.push(id);
    // The colony counts people who are under way. Nothing else of them matters here.
    colony.people.list.push({ id, owner: seat, at: { on: 'hull' } } as unknown as (typeof colony.people.list)[number]);
  }
  // Used up on the way.
  for (const [good, all] of needs) line.hold.set(g[good], has(line, g[good]) - Math.ceil((all * n) / ship.seats));
  fill(line);
  return true;
}
function there(line: Line) {
  const { seat, ship } = line;
  if (line.aboard.length) {
    const list = line.aboard.map((person) => ({ person, seat, health: Math.round(ship.health * FULL), happiness: Math.round(ship.happiness * FULL), least: null }));
    const cash = state.accounts[seat].cash;
    const bases = settleArrivals(state, colony, list);
    bases.forEach((base, i) => {
      if (base === null) return;
      const person = colony.people.list.find((p) => p.id === list[i].person)!;
      Object.assign(person, { owner: null, at: { on: 'colony' } });
      colony.people.tallies[seat].delivered++;
      line.people++;
    });
    line.aboard = line.aboard.filter((_, i) => bases[i] === null);
    line.fares += state.accounts[seat].cash - cash;
    // Before the tenth minute nobody gets off, so it waits there.
    if (line.aboard.length) return false;
  }
  for (const [good, n] of line.hold) {
    if (!n) continue;
    const deal = tradeAtColony(state, colony, { seat, side: 'sell', good, n, limit: null });
    line.sales += deal.cash;
    state.ledger.start[good] += deal.n;
    change(line, good, -deal.n);
  }
  // Something for the way back, if it brings more at home.
  for (const good of ['lattice', 'cultures'] as const) {
    const bid = state.books[g[good]].bids[0]?.limit ?? 0;
    const deal = tradeAtColony(state, colony, { seat, side: 'buy', good: g[good], n: 40, limit: Math.max(bid * 0.9, GOOD_INFO[good].reference * 0.95) });
    line.paid += deal.cash;
    state.ledger.start[g[good]] -= deal.n;
    change(line, g[good], deal.n);
  }
  return true;
}
function run(line: Line) {
  if (state.tick < line.due) return;
  const next = (at: Line['at'], wait: number) => {
    line.at = at;
    line.due = state.tick + Math.round(wait * MINUTE);
  };
  if (line.at === 'home') {
    if (!atHome(line)) return void (line.due = state.tick + 100);
    line.left.push(Math.round(state.tick / MINUTE));
    next('out', line.ship.stay + line.ship.way);
  } else if (line.at === 'out') next('there', 0);
  else if (line.at === 'there') {
    if (!there(line)) return void (line.due = state.tick + 100);
    line.trips++;
    next('back', line.ship.stay + line.ship.way);
  } else {
    line.since = state.tick;
    for (const [good, n] of line.hold)
      if (n) {
        fetched[line.seat].set(good, (fetched[line.seat].get(good) ?? 0) + n);
        move(line.seat, line.station, good, n);
        line.hold.set(good, 0);
      }
    next('home', 0);
  }
}
/**
 * What companies build in takes cultures and lattice: a greenhouse or a large oxygen generator, and one of the five rooms with
 * lattice in them, every few minutes. They buy them where they get them, and pay up to twice the usual price.
 */
const BUILDS = { from: 12, every: 5, takes: { cultures: 4, lattice: 4 } };
const built = { cultures: 0, lattice: 0 };
function builds(seat: number) {
  const age = state.tick / MINUTE;
  if (age < BUILDS.from || (state.tick / 100 + seat * 7) % (BUILDS.every * 6) !== 0) return;
  for (const [good, n] of Object.entries(BUILDS.takes) as ['cultures' | 'lattice', number][]) {
    const i = g[good];
    const station = seat % exchanges;
    const lacks = n - freeGoods(state, seat, station, i);
    const limit = Math.round((GOOD_INFO[good].reference * 2) / 100) * 100;
    const qty = Math.min(lacks, Math.floor(freeCash(state.accounts[seat]) / 2 / limit));
    if (qty > 0) {
      const placed = placeOrder(state, seat, { kind: 'limit', side: 'buy', good: i, station, qty, limit, stop: null, maxSpend: null });
      if (placed.ok) cancelOrder(state, seat, placed.order.id);
    }
    const has = Math.min(n, freeGoods(state, seat, station, i));
    if (has > 0) move(seat, station, i, -has);
    built[good] += has;
  }
}
const income = plans.map(() => 0);
function industry(seat: number) {
  const age = state.tick / MINUTE;
  const station = seat % exchanges;
  for (const name of plans[seat].works) {
    const { makes, from } = WORKS[name];
    if (age < from) continue;
    for (const [good, n] of Object.entries(makes) as [Good, number][]) {
      const i = g[good];
      const sum = (fraction[seat].get(i) ?? 0) + n / 6;
      const whole = Math.floor(sum);
      fraction[seat].set(i, sum - whole);
      // It makes no more of what nobody takes.
      if (whole && freeSpace(state, seat) >= whole && freeGoods(state, seat, station, i) < (isRaw(good) && good !== 'stellium' ? 60 : n * 8)) move(seat, station, i, whole);
      // It keeps what its own ships will take out next.
      const own = lines.some((l) => l.seat === seat && (l.ship.seats === 0 || good === 'food' || good === 'water'));
      if (freeGoods(state, seat, station, i) > n * (own ? 5 : 0)) income[seat] += sellOff(seat, station, i, 0.7);
    }
  }
  for (const good of ['lattice', 'cultures'] as const) {
    const n = fetched[seat].get(g[good]) ?? 0;
    if (!n) continue;
    const before = freeGoods(state, seat, station, g[good]);
    const cash = sellOff(seat, station, g[good], 0.8, n);
    fetched[seat].set(g[good], Math.max(0, n - Math.max(0, before - freeGoods(state, seat, station, g[good]))));
    // Whoever of its ships was home last brought it.
    lines.filter((l) => l.seat === seat).sort((a, b) => b.since - a.since)[0].returns += cash;
  }
}

/**
 * What one more ship of a kind would bring a minute, in cents, if prices stayed as they are now. It counts what others of the
 * kind already have on the way, as whoever looks at the map does.
 */
function promise(name: Name, station: number): number {
  const ship: Ship = SHIPS[name];
  const { fares, bids } = quotesOf(state, colony);
  const cost = (good: Good) => state.books[g[good]].asks.find((o) => o.station === station)?.limit ?? GOOD_INFO[good].reference * 1.5;
  const sum = (tiers: readonly (readonly [number, number])[], skip: number, n: number) => {
    let left = n,
      total = 0;
    for (const [price, qty] of tiers) {
      const past = Math.min(skip, qty);
      skip -= past;
      const take = Math.min(left, qty - past);
      total += take * price;
      left -= take;
    }
    return { total, n: n - left };
  };
  let gain = 0;
  if (ship.seats) {
    const last = fares[fares.length - 1]?.[0] ?? 0;
    const paid = sum(fares, 0, ship.seats);
    gain += (paid.total + (ship.seats - paid.n) * last * 0.8) * (ship.health + ship.happiness / 2) * 0.8;
    for (const [good, n] of Object.entries(ship.needs) as [Good, number][]) gain -= n * cost(good);
  }
  let slots = ship.slots;
  const goods = (Object.entries(bids) as [Good, [number, number][]][]).map(([good, tiers]) => {
    const coming = lines.reduce((n, l) => n + (l.at === 'out' ? has(l, g[good]) : 0), 0);
    return { good, each: ((tiers[0]?.[0] ?? 0) - cost(good)) * stackSize(good), tiers, coming };
  });
  for (const { good, each, tiers, coming } of goods.sort((a, b) => b.each - a.each)) {
    if (slots <= 0 || each <= 0) break;
    const { total, n } = sum(tiers, coming, slots * stackSize(good));
    gain += Math.max(0, total - n * cost(good));
    slots -= Math.ceil(n / stackSize(good));
  }
  return gain / (2 * (ship.way + ship.stay) + 1);
}
/** Buys the ship that earns its price back soonest, if that is well before the end. What it costs goes to those who sell parts. */
function invest(seat: number) {
  const left = (minutes + longer) * MINUTE - state.tick;
  if (state.tick < 14 * MINUTE || left < 15 * MINUTE || lines.some((l) => l.seat === seat && l.from > state.tick)) return;
  const account = state.accounts[seat];
  const station = seat % exchanges;
  const best = (['express', 'liner', 'freight'] as const)
    .map((name) => ({ name, cost: SHIPS[name].parts * 100, back: (SHIPS[name].parts * 100) / Math.max(1, promise(name, station)) }))
    .filter(({ cost, back }) => freeCash(account) > cost + 80_000 && back * MINUTE < left / 2)
    .sort((a, b) => a.back - b.back)[0];
  if (!best) return;
  const sellers = state.accounts.filter((_, i) => i >= state.corps.length && i !== town.account);
  const share = Math.floor(best.cost / sellers.length);
  account.cash -= share * sellers.length;
  for (const seller of sellers) seller.cash += share;
  // It takes three minutes to build.
  lines.push(newLine(seat, best.name, state.tick + 3 * MINUTE));
}

// --- Running it ---

const { town } = colony;
const all = state.accounts.reduce((sum, a) => sum + a.cash, 0);
const rows: Record<string, unknown>[] = [];
const prices = new Map<string, number[]>();
let weakest = 10_000,
  worst = 0;
const end = (minutes + longer) * MINUTE;
while (state.tick < end) {
  if (state.result) extend(state, colony);
  step(state);
  if (state.tick % 100 === 0) plans.forEach((_, seat) => (industry(seat), builds(seat)));
  for (let i = 0; i < exchanges; i++)
    if (roll(streams, 'lab') < 1 / 700 && waiting[i] < 60) waiting[i] += 1 + below(streams, 'lab', 6);
  if (state.tick % 10 === 0) for (const line of lines) run(line);
  if (grows && state.tick % MINUTE === 0) plans.forEach((_, seat) => invest(seat));
  if (town.people) weakest = Math.min(weakest, town.strength);
  if (state.tick % 300 === 5) {
    const { bids, fares } = quotesOf(state, colony);
    for (const [good, tiers] of [...Object.entries(bids), ['person', fares] as const]) prices.set(good, [...(prices.get(good) ?? []), tiers![0]?.[0] ?? 0]);
  }
  if (state.tick % (Number(every) * MINUTE) === 0) {
    const { people } = colony,
      { list } = people;
    people.list = list.filter((p) => p.id > 0);
    const wrong = problems(state);
    people.list = list;
    worst += wrong.length;
    if (wrong.length) console.log(wrong.slice(0, 3).join('; '));
    const q = quotesOf(state, colony);
    const stock = state.accounts[town.account].stock[colony.station];
    rows.push({
      minute: state.tick / MINUTE,
      treasury: Math.round(state.accounts[town.account].cash / 100),
      people: town.people,
      wanted: Math.floor(wantedBy(state.tick)),
      homes: town.homes,
      farms: town.farms,
      fare: (q.fares[0]?.[0] ?? 0) / 100,
      food: stock[g.food],
      water: stock[g.water],
      'food cr': (q.bids.food?.[0]?.[0] ?? 0) / 100,
      'steel cr': (q.bids.steel?.[0]?.[0] ?? 0) / 100,
      'stellium cr': (q.bids.stellium?.[0]?.[0] ?? 0) / 100,
      // What it asks for cultures and lattice, and what they cost and bring at the exchanges.
      asks: (['cultures', 'lattice'] as const).map((good) => `${Math.round((q.asks[good]?.[0]?.[0] ?? 0) / 100)} (${Math.round((state.books[g[good]].asks[0]?.limit ?? 0) / 100)}/${Math.round((state.books[g[good]].bids[0]?.limit ?? 0) / 100)})`).join(' '),
      made: town.made.join('+'),
      unsold: `${stock[g.cultures]}+${stock[g.lattice]}`,
      strong: Math.round(town.strength / 100),
      companies: state.corps.map((c) => Math.round(state.accounts[c.seat].cash / 100)).join(' '),
    });
  }
}
console.log(`\n${roster}, ${minutes}${longer ? '+' + longer : ''} minutes, seed ${seed}`);
console.log('minutes one way:', Object.entries(SHIPS).map(([name, { way }]) => `${name} ${way.toFixed(1)}`).join(', '));
console.table(rows);
const cr = (cents: number) => Math.round(cents / 100);
const results = lines.map((l) => {
  const active = Math.max(1, minutes + longer - l.from / MINUTE);
  const profit = l.fares + l.sales + l.returns - l.paid - l.own;
  return { line: `${l.seat + 1} ${l.name}`, trips: l.trips, left: l.left.join(' '), people: l.people, fares: cr(l.fares), 'a person': l.people ? cr(l.fares / l.people) : 0, sales: cr(l.sales), 'sold at home': cr(l.returns), spent: cr(l.paid), 'own goods': cr(l.own), profit: cr(profit), 'a minute': +(profit / 100 / active).toFixed(1), 'minutes to earn the ship': Math.round((l.ship.parts * active * 100) / Math.max(1, profit)) };
});
console.table(results);
console.log('sold at the exchanges:', income.map((n, i) => `${i + 1}: ${cr(n)}`).join(', '));
const swing = [...prices].map(([good, list]) => {
  const seen = list.filter((n) => n > 0);
  const jumps = list.slice(1).map((n, i) => (n && list[i] ? Math.abs(n - list[i]) / list[i] : 0));
  return { good, lowest: Math.min(...seen) / 100, highest: Math.max(...seen) / 100, 'mean change': +((100 * jumps.reduce((a, b) => a + b, 0)) / Math.max(1, jumps.length)).toFixed(1) + '%', 'largest change': Math.round(100 * Math.max(0, ...jumps)) + '%', 'without a price': Math.round((100 * (list.length - seen.length)) / list.length) + '%' };
});
console.table(swing);
const cash = state.accounts.reduce((sum, a) => sum + a.cash, 0);
const kept = plans.map((_, i) => state.accounts[i].stock.map((here) => here.reduce((a, b) => a + b, 0)).join('+'));
console.log('units left at the exchanges:', kept.join(' '), '| people waiting there:', waiting.join(' '));
console.log(`problems ${worst}, cents gained or lost ${cash - all}, weakest ${Math.round(weakest / 100)}%, companies built in ${built.cultures} cultures and ${built.lattice} lattice, and bought from the colony ${town.dealings.map((d) => `${d.bought[g.cultures]}+${d.bought[g.lattice]}`).join(' ')}`);
if (json) appendFileSync(json, JSON.stringify({ roster, minutes, longer, seed: Number(seed), rows, lines: results, swing, worst, moved: cash - all }) + '\n');
