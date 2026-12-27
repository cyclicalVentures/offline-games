/**
 * tsx tests/belt-foundry/colony/economy-trip.ts ship=express|liner|brewer|garden|freighter seed=11 begin=14 end=50 json=file look=30 market=240 settlers=70 energy=1
 *
 * One company with one ship and real money, trip after trip, as a player could do it. Nothing is filled or put aboard by hand:
 * supplies and cargo are bought at the exchange, bots carry them aboard and fill the rooms for people, the passengers are those who came to
 * the exchange by themselves, the ship flies, the colony pays, and pirates come when they come. Only three things are made up:
 * the ship and `cash` credits are given to the company at the start, and a script gives the orders. No other company takes part.
 * It takes no more people aboard than the food and the water will do for. `liner` buys all of that. `brewer`
 * makes the water out of ice in a Fabricator I. `garden` does that too and grows its food aboard. `market` tries another amount of food and of water at the exchanges.
 * With `energy` it says what the ship uses on the way there and back. The factories are left out of the match for that, because everybody's
 * energy is counted together.
 * With `settlers` so many people live in the colony when the ship begins. Those are made up too: nobody brought them.
 */
import { appendFileSync } from 'node:fs';
import { CELL, GOODS, GOOD_INFO, MODULES, POINT, bomOf, handlingOf, inspect, stackSize, type Good, type ModuleType, type Placed, type Stock } from '../../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { BINS } from '../../../src/games/belt-foundry/core/bag';
import { MARKET } from '../../../src/games/belt-foundry/core/colony/market';
import { moveIn } from '../../../src/games/belt-foundry/core/colony/economy/growth';
import { WHOLE } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { quotesOf } from '../../../src/games/belt-foundry/core/colony/town';
import { peopleOn } from '../../../src/games/belt-foundry/core/colony/people';
import { cancelOrder, freeCash, freeGoods, freeSpace, placeOrder } from '../../../src/games/belt-foundry/core/market';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { defOf } from '../../../src/games/belt-foundry/core/hull';
import { step } from '../../../src/games/belt-foundry/core/step';
import { stored } from '../../../src/games/belt-foundry/core/store';
import { colonyMatch } from './fixture';
import { shipAt } from './people-ships';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const { ship: which = 'express', seed = '11', begin = '14', end = '50', cash: given = '15000', json = '', look = '', market = '', settlers = '0', energy = '' } = args;

// --- The ships ---

const put = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const hall = (from: number, to: number, y = 0) => Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));
/** Rooms side by side along the corridor, above it or below. */
const row = (types: readonly ModuleType[], below: boolean) => {
  let x = 0;
  return types.map((type) => {
    const { w, h } = MODULES[type];
    const at = put(type, x, below ? 1 : -h);
    x += w;
    return at;
  });
};
/** One corridor with rooms along it, engines behind, and an airlock and a small thruster to brake with in front. */
const ship = (up: readonly ModuleType[], down: readonly ModuleType[], engines: readonly Placed[]) => {
  const long = (types: readonly ModuleType[]) => types.reduce((n, t) => n + MODULES[t].w, 0);
  const to = Math.max(long(up), long(down));
  return [...hall(-1, to), ...[-3, -2, -1, 1, 2, 3].map((y) => put('corridor', -1, y)), put('airlock', to + 1, 0), put('corridor', to, 1), put('thruster', to + 1, 1), ...row(up, false), ...row(down, true), ...engines];
};
const times = (n: number, type: ModuleType) => Array.from({ length: n }, () => type);
/** `supplies` are bought for each trip. `needs` has to be aboard before all the beds are taken, if that is something else. */
const SHIPS: Record<string, { modules: Placed[]; beds: number; supplies: Stock; needs?: Stock }> = {
  express: {
    modules: ship(['quarters', 'quarters', ...times(2, 'cabin'), 'command'], ['bigReactor', 'bigReactor', 'oxygen', 'oxygen', 'smallStorage'], [put('largeThruster', -5, -3, 2), put('largeThruster', -5, 1, 2)]),
    beds: 4,
    supplies: { water: 10 },
  },
  liner: {
    // The third row hangs on a corridor of its own above the first one.
    modules: [
      ...ship(
        ['quarters', 'quarters', ...times(8, 'cabin'), 'largeStorage'],
        ['reactor', 'reactor', 'reactor', 'bigOxygen', 'bigOxygen', 'cafeteria', 'bathroom', 'bathroom', 'command', 'recHall'],
        [-3, -2, 2, 3].map((y) => put('thruster', -3, y, 2)),
      ),
      ...hall(0, 21, -3),
      ...row([...times(2, 'cabin'), 'smallStorage', ...times(4, 'largeStorage')], false).map((room) => ({ ...room, y: room.y - 3 })),
    ],
    beds: 20,
    supplies: { food: 250, water: 220 },
  },
  brewer: {
    modules: [
      ...ship(
        ['quarters', 'quarters', ...times(8, 'cabin'), 'largeStorage'],
        ['reactor', 'reactor', 'reactor', 'bigOxygen', 'bigOxygen', 'cafeteria', 'bathroom', 'bathroom', 'command', 'recHall'],
        [-3, -2, 2, 3].map((y) => put('thruster', -3, y, 2)),
      ),
      ...hall(0, 21, -3),
      ...row([...times(2, 'cabin'), 'fab1', ...times(4, 'largeStorage')], false).map((room) => ({ ...room, y: room.y - 3 })),
    ],
    beds: 20,
    supplies: { food: 240, ice: 48 },
    needs: { food: 230, water: 180 },
  },
  garden: {
    modules: [
      ...ship(
        [...times(3, 'quarters'), ...times(8, 'cabin')],
        [...times(3, 'reactor'), 'bigOxygen', 'bigOxygen', 'cafeteria', 'bathroom', 'bathroom', 'command', 'recHall'],
        [-3, -2, 2, 3].map((y) => put('thruster', -3, y, 2)),
      ),
      ...hall(0, 24, -3),
      ...row([...times(2, 'cabin'), 'reactor', 'fab1', ...times(3, 'greenhouse'), ...times(2, 'largeStorage')], false).map((room) => ({ ...room, y: room.y - 3 })),
    ],
    beds: 20,
    supplies: { ice: 65 },
    // The greenhouses make 12 food a minute on the way, and need water for it. With only 20 bots people starve beside full storage rooms.
    needs: { food: 90, water: 240 },
  },
  freighter: {
    modules: ship(['quarters', 'quarters', 'command', ...times(2, 'largeStorage')], ['reactor', 'reactor', 'reactor', ...times(3, 'largeStorage')], [put('mediumThruster', -4, -3, 2), put('mediumThruster', -4, 1, 2)]),
    beds: 0,
    supplies: {},
  },
};
const { modules, beds, supplies, needs = supplies } = SHIPS[which];
const brews = needs !== supplies;
const { issues } = inspect(modules);
if (issues.length) throw Error('This ship is not legal: ' + JSON.stringify(issues.slice(0, 6)));

// --- The match ---

const cr = (cents: number) => Math.round(cents / 100);
const at = (good: string) => GOODS.indexOf(good as Good);
if (market) Object.assign(MARKET.stock, { food: Number(market), water: Number(market) });
const state = colonyMatch({ seats: 1, seed: Number(seed), minutes: 50 });
const colony = state.colony!;
const me = state.accounts[0];
const HOME = 0;
const began = Date.now();
let wrong = 0;
const second: (() => void)[] = [];
function tick() {
  step(state);
  if (state.tick % 10 === 0) second.forEach((f) => f());
  if (state.tick % 600 === 0) wrong += problems(state).length + tallyProblems(state).length;
}
while (state.tick < Number(begin) * 600) tick();
const hull = shipAt(state, HOME, modules);
me.cash += Number(given) * 100;
state.ledger.cashIn += Number(given) * 100;
const parts = modules.reduce((sum, { type }) => sum + Object.entries(bomOf(type, state.project)).reduce((n, [good, k]) => n + k! * GOOD_INFO[good as Good].reference, 0), 0);
const slots = hull.parts.reduce((n, p) => n + (p.store?.length ?? 0), 0);

const minutes = (from: number) => +((state.tick - from) / 600).toFixed(2);
/** Runs until something is so. False if it took too long, or the ship is gone. */
function until(so: () => boolean, most: number): boolean {
  const from = state.tick;
  while (!so()) {
    if (state.tick - from > most || state.result || !state.hulls.includes(hull)) return false;
    tick();
  }
  return true;
}
const inStores = (good: string) => hull.parts.reduce((n, p) => n + (p.store ? stored(p, at(good)) : 0), 0);
const inBins = (good: string) => hull.parts.reduce((n, p) => n + (BINS[p.type] ? p.input![at(good)] : 0), 0);
const inHands = (good: string) => state.corps[0].bots.reduce((n, b) => n + (b.good === at(good) ? b.n : 0), 0);
const near = (station: number) => () => {
  const to = state.world.stations[station];
  return Math.hypot(hull.x - to.x, hull.y - to.y) < to.radius + 60 * CELL && !hull.route.length && Math.hypot(hull.vx, hull.vy) < CELL / 5;
};
const waitingHere = () => colony.people.list.filter((p) => p.at.on === 'exchange' && p.at.station === HOME).length;
const refused: Record<string, number> = {};
const order = (command: Parameters<typeof perform>[2]) => {
  const answer = perform(state, 0, command);
  if (!answer.ok) refused[command.type + ' ' + answer.code] = (refused[command.type + ' ' + answer.code] ?? 0) + 1;
  return answer.ok;
};
/** Buys at the exchange up to a price for each good, and lets bots carry it aboard, until all of it is there or time is up. */
function stock(want: Stock, dearest: (good: Good) => number, most: number): { full: boolean; spent: number } {
  const before = me.cash;
  const goods = Object.entries(want) as [Good, number][];
  const have = (good: Good) => inStores(good) + inBins(good) + inHands(good);
  let next = 0;
  /** When it last ordered some. What lies at the other exchange takes a while to come. */
  const asked: Partial<Record<Good, number>> = {};
  const full = until(() => {
    if (state.tick >= next) {
      next = state.tick + 20;
      for (const [good, n] of goods) {
        const lacks = n - have(good) - me.stock.reduce((sum, here) => sum + here[at(good)], 0);
        const limit = dearest(good);
        const qty = Math.min(lacks, freeSpace(state, 0), Math.floor(freeCash(me) / limit));
        if (qty > 0 && (!me.incoming || state.tick - (asked[good] ?? -1200) >= 1200)) {
          asked[good] = state.tick;
          const placed = placeOrder(state, 0, { kind: 'limit', side: 'buy', good: at(good), station: HOME, qty, limit, stop: null, maxSpend: null });
          if (placed.ok) cancelOrder(state, 0, placed.order.id);
        }
        const here = freeGoods(state, 0, HOME, at(good));
        if (here > 0 && !state.corps[0].transfers.some((t) => t.left[at(good)])) order({ type: 'transfer', from: 'depot', to: hull.id, goods: { [good]: Math.min(here, Math.max(1, n - have(good))) } });
      }
    }
    return goods.every(([good, n]) => have(good) >= n);
  }, most);
  return { full, spent: before - me.cash };
}
/** What fills the rest of the hold at the best gain for each slot, at the prices of this moment. */
function cargo(free: number): { want: Stock; pays: Partial<Record<Good, number>> } {
  const { bids } = quotesOf(state, colony);
  const want: Stock = {},
    pays: Partial<Record<Good, number>> = {};
  const list = (Object.entries(bids) as [Good, [number, number][]][])
    .map(([good, tiers]) => {
      const wanted = tiers.reduce((n, [, qty]) => n + qty, 0);
      const mean = tiers.reduce((n, [price, qty]) => n + price * qty, 0) / wanted;
      // Only what lies here already. The rest would come with a freighter after the ship has left.
      const here = state.books[at(good)].asks.filter((o) => o.station === HOME && o.limit! <= mean * 0.85);
      const lies = here.reduce((n, o) => n + o.qty, 0);
      // The makers show only some of what they have, and offer more once that is sold.
      const all = Math.min(wanted, lies * 3);
      const ask = here[0]?.limit ?? Infinity;
      return { good, all, mean, gain: (mean - ask) * stackSize(good) };
    })
    .filter((c) => c.gain > 0)
    .sort((a, b) => b.gain - a.gain);
  for (const { good, all, mean } of list) {
    const n = Math.min(all, free * stackSize(good));
    if (n <= 0) break;
    want[good] = n + (supplies[good] ?? 0);
    pays[good] = Math.max(1, Math.floor(mean * 0.85));
    free -= Math.ceil(n / stackSize(good));
  }
  return { want, pays };
}
/** Orders the supplies for the next trip while the ship is away, as far as the depot has room for them. */
function ahead() {
  for (const [good, n] of Object.entries(supplies) as [Good, number][]) {
    const limit = GOOD_INFO[good].reference * 2;
    const qty = Math.min(n - me.stock.reduce((sum, here) => sum + here[at(good)], 0), Math.floor(freeSpace(state, 0) / (good === 'food' ? 2 : 1)), Math.floor(freeCash(me) / limit));
    if (qty <= 0) continue;
    const placed = placeOrder(state, 0, { kind: 'limit', side: 'buy', good: at(good), station: HOME, qty, limit, stop: null, maxSpend: null });
    if (placed.ok) cancelOrder(state, 0, placed.order.id);
  }
}
const settled = (most: number) => {
  // As long as something still changes hands.
  let last = state.tick,
    seen = -1;
  until(() => {
    const now = state.corps[0].transfers.reduce((n, t) => n + t.moved, 0) + state.corps[0].transfers.length * 1e6;
    if (now !== seen) [seen, last] = [now, state.tick];
    return !state.corps[0].transfers.length || state.tick - last > 350;
  }, most);
  for (const t of [...state.corps[0].transfers]) order({ type: 'cancelTransfer', transfer: t.id });
};

const tally = colony.people.tallies[0];
const books = colony.town.dealings[0];
const rows: Record<string, unknown>[] = [];
const lies = (good: string) => state.accounts[colony.town.account].stock[colony.station][at(good)];
/** What the colony pays for the next unit, in credits. */
const bid = (good: Good) => (quotesOf(state, colony).bids[good]?.[0]?.[0] ?? 0) / 100;
/** The lowest that any need, the health and the mood of anybody aboard has been. */
let worst: Record<string, number> = {};
let empty = 0;
second.push(() => {
  if (!state.hulls.includes(hull)) return;
  for (const p of peopleOn(state, hull)) for (const [k, v] of Object.entries({ ...p.needs, health: p.health, mood: p.happiness })) worst[k] = Math.min(worst[k] ?? 100, Math.round(v / POINT));
  if (peopleOn(state, hull).length && hull.parts.some((p) => BINS[p.type]?.some((n, g) => n && !p.input![g]))) empty++;
});
if (look)
  second.push(() => {
    if (state.tick % (Number(look) * 10) || !state.hulls.includes(hull)) return;
    const aboard = peopleOn(state, hull);
    const kinds = [...new Set(hull.parts.filter((p) => BINS[p.type] || p.energy || defOf(p).reactor).map((p) => p.type))];
    const rooms = kinds.map((type) => type + ' ' + hull.parts.filter((p) => p.type === type).map((p) => `${p.energy}${p.on ? '' : ' off'}${BINS[type] ? '/' + BINS[type]!.flatMap((n, g) => (n ? [p.input![g]] : [])).join('+') : ''}`).join(', '));
    const doing = new Map<string, number>();
    for (const b of state.corps[0].bots) if (b.home === hull.id) doing.set(b.job?.task ?? 'nothing', (doing.get(b.job?.task ?? 'nothing') ?? 0) + 1);
    console.log(`  ${minutes(0)} aboard ${aboard.length}, air ${hull.air ?? 0}, lowest oxygen ${Math.round(Math.min(...aboard.map((p) => p.needs.oxygen)) / POINT)}, stores ${GOODS.filter((good) => inStores(good)).map((good) => inStores(good) + ' ' + good).join(' ')}, depot ${GOODS.flatMap((good, g) => (me.stock.some((here) => here[g]) ? [me.stock.map((here) => here[g]).join('+') + ' ' + good] : [])).join(' ')}, ${rooms.join('; ')}; bots ${[...doing].map(([k, n]) => `${n} ${k}`).join(', ')}`);
  });
console.log(`${which}: weight ${Math.round(handlingOf(modules, 0).mass)}, parts ${cr(parts)} cr, ${beds} beds, ${slots} slots, ${state.corps[0].bots.filter((b) => b.home === hull.id).length} bots, given ${given} cr`);
const cash0 = me.cash;
if (energy) state.firms = [];
for (let i = 0; i < Number(settlers); i++) moveIn(colony.town, WHOLE);
for (const part of hull.parts) if (part.fab) order({ type: 'setRecipe', ship: hull.id, module: part.id, good: 'water', limit: which === 'garden' ? 50 : 120 });
while (state.tick < (Number(end) - 4) * 600 && !state.result && state.hulls.includes(hull)) {
  const from = state.tick,
    money = me.cash,
    old = { fares: tally.fares, earned: books.earned, paid: books.paid, delivered: tally.delivered, dead: tally.dead, boarded: tally.boarded, sold: [...books.sold], parts: hull.parts.length };
  worst = {};
  empty = 0;
  const provisions = stock(supplies, (good) => GOOD_INFO[good].reference * 5, 3600);
  const used = brews ? 30 : Object.entries(supplies).reduce((n, [good, k]) => n + Math.ceil(k! / stackSize(good as Good)), 0);
  const { want, pays } = cargo(slots - used - (beds > 4 ? 2 : 1));
  const freight = stock(want, (good) => pays[good]!, 1200);
  // Four barrels come out of one ice.
  const has = (good: string) => inStores(good) + inBins(good) + inHands(good) + (brews && good === 'water' ? 4 * inStores('ice') : 0);
  const share = () => Math.min(1, ...Object.entries(needs).map(([good, n]) => has(good) / n!));
  if (brews) until(() => share() === 1 && inStores('water') >= 40, 6000);
  settled(300);
  const loaded = minutes(from);
  // Bots fill the rooms for people out of the storage rooms.
  const ready = until(() => hull.parts.every((p) => !BINS[p.type] || BINS[p.type]!.every((n, g) => p.input![g] >= n * 0.8)), 1200);
  if (beds) {
    const fed = Math.floor(beds * share());
    until(() => waitingHere() >= fed, 1800);
    if (fed) order({ type: 'board', ship: hull.id, count: fed });
    const coming = state.tick;
    until(() => state.tick - coming > 50 && !colony.people.list.some((p) => p.owner === 0 && p.errand?.do === 'board'), 1500);
  }
  const left = minutes(from);
  const got = tally.boarded - old.boarded;
  order({ type: 'visitDepot', ship: hull.id, station: colony.station, queue: false });
  const flight = state.tick,
    full = state.ledger.energyUsed;
  const paid = me.cash;
  ahead();
  const before = paid - me.cash;
  if (!until(near(colony.station), 12_000)) console.log('did not get there');
  const there = minutes(flight),
    usedThere = state.ledger.energyUsed - full;
  const arrived = state.tick;
  const quotes = quotesOf(state, colony);
  const found = `food ${lies('food')}, water ${lies('water')}, bids ${bid('food')} and ${bid('water')}, strength ${Math.round(colony.town.strength / 100)}%`;
  if (tally.boarded > tally.delivered + tally.dead) order({ type: 'disembark', ship: hull.id, people: null, least: null });
  for (const good of Object.keys(quotes.bids) as Good[]) {
    // What is left of the supplies is sold as well. Nobody is aboard on the way back. Only what was grown is kept for the next trip.
    const n = inStores(good) - (brews ? (good === 'water' ? 60 : (needs[good] ?? supplies[good] ?? 0)) : good === 'water' && beds ? 10 : 0);
    if (n > 0) order({ type: 'deal', ship: hull.id, side: 'sell', good, qty: n, limit: Math.max(1, Math.round(GOOD_INFO[good].reference * 0.7)) });
  }
  until(() => tally.delivered + tally.dead >= tally.boarded, 1800);
  settled(1800);
  for (const good of ['lattice', 'cultures'] as const) {
    const ask = quotesOf(state, colony).asks[good]?.[0]?.[0],
      home = state.books[at(good)].bids[0]?.limit ?? 0;
    if (ask && home > ask) order({ type: 'deal', ship: hull.id, side: 'buy', good, qty: 40, limit: Math.floor(home * 0.95) });
  }
  if (state.corps[0].transfers.length) settled(900);
  const stay = minutes(arrived);
  order({ type: 'visitDepot', ship: hull.id, station: HOME, queue: false });
  const homeward = state.tick,
    rest = state.ledger.energyUsed;
  until(near(HOME), 12_000);
  const back = minutes(homeward),
    usedBack = state.ledger.energyUsed - rest;
  const atHome = me.cash;
  for (const good of ['lattice', 'cultures'] as const) {
    const n = inStores(good);
    if (n && order({ type: 'transfer', from: hull.id, to: 'depot', goods: { [good]: n } })) settled(300);
    const here = freeGoods(state, 0, HOME, at(good));
    if (here > 0) {
      const placed = placeOrder(state, 0, { kind: 'limit', side: 'sell', good: at(good), station: HOME, qty: here, limit: Math.round((GOOD_INFO[good].reference * 0.7) / 10) * 10, stop: null, maxSpend: null });
      if (placed.ok) cancelOrder(state, 0, placed.order.id);
    }
  }
  const people = tally.delivered - old.delivered;
  const took = minutes(from);
  const line = {
    leaves: +((from + left * 600) / 600).toFixed(1),
    'to load': loaded,
    'whole trip': took,
    there,
    stay,
    back,
    people: `${people} of ${got}` + (tally.dead - old.dead ? `, ${tally.dead - old.dead} died` : ''),
    fares: cr(tally.fares - old.fares),
    each: people ? cr((tally.fares - old.fares) / people) : 0,
    supplies: cr(provisions.spent) + (provisions.full ? '' : ' (not all)'),
    'for the next trip': cr(before),
    cargo: cr(freight.spent),
    sold: cr(books.earned - old.earned),
    units: GOODS.flatMap((good, g) => (books.sold[g] > old.sold[g] ? [`${books.sold[g] - old.sold[g]} ${good}`] : [])).join(' '),
    'bought there': cr(books.paid - old.paid),
    'brought home for': cr(me.cash - atHome),
    ...(energy ? { 'energy there': Math.round(usedThere), 'energy back': Math.round(usedBack) } : {}),
    seconds: `${Math.round(there * 60)} there, ${Math.round(back * 60)} back`,
    left: `${GOODS.filter((good) => inStores(good)).map((good) => inStores(good) + ' ' + good).join(' ')}`,
    'more cash': cr(me.cash - money),
    'a minute': Math.round(cr(me.cash - money) / took),
    'rooms ready': ready,
    'seconds with an empty bin': empty,
    'lowest needs': Object.entries(worst).map(([k, v]) => `${k} ${v}`).join(' '),
    'found there': found,
    'rooms lost': old.parts - hull.parts.length,
    town: `${colony.town.people} settlers, food ${lies('food')}, water ${lies('water')}, bids ${bid('food')} and ${bid('water')}, strength ${Math.round(colony.town.strength / 100)}%`,
  };
  rows.push(line);
  console.log(JSON.stringify(line));
}
const long = (state.tick - Number(begin) * 600) / 600;
const end0 = { trips: rows.length, minutes: +long.toFixed(1), cash: cr(me.cash - cash0), 'a minute': Math.round(cr(me.cash - cash0) / long), parts: cr(parts), 'ship still there': state.hulls.includes(hull), refused, faults: wrong, seconds: Math.round((Date.now() - began) / 1000) };
console.log('all', JSON.stringify(end0));
if (json) appendFileSync(json, JSON.stringify({ which, seed, market, settlers, rows, ...end0 }) + '\n');
