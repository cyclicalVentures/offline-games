/**
 * node --import tsx tests/belt-foundry/colony/trade-roles.ts role=sitter|miner|refiner|smelter|works|parts|plain|freighter|express seed=1 minutes=50 rivals=3
 *
 * How a company does that earns its money in one way only. It begins like everybody: the usual first ship, its cargo and 600 credits.
 * Nothing is given to it. It buys the parts of every room, its bots carry them and everything else, and the other companies are the
 * game's own rivals. Only the orders come from a script, and the script sees no more than a player does.
 *
 * - `sitter`    sells its first cargo and does nothing more: the zero line for all others.
 * - `miner`     digs and sells ore.
 * - `refiner`   digs, makes parts out of the ore aboard, and sells those.
 * - `smelter`   lies at an exchange, buys ore and sells what a Fabricator I makes of it.
 * - `works`     the same, and goes on to Fabricators II when it can well afford one. Often it never can, and then it is a smelter.
 * - `parts`     buys a Fabricator II as soon as it can at all, and `plain` is the same company with its first two machines and never more.
 *               The two together show whether a Fabricator II pays for itself.
 * - `flipper`   makes nothing, and buys parts near the usual price to sell them for more.
 * - `freighter` buys at the exchanges what the colony wants, and brings home what it sells.
 * - `express`   carries people, four at a time.
 *
 * What counts is the cash at the end, because that is what decides a match. `goods` is what its goods would fetch at the bids of the
 * last moment, and `rooms` what the parts of its rooms usually cost. Neither is money.
 *
 * `cap=2000` lets the account of every company at the exchanges hold that much. The game does not have that yet, so it is a study of
 * something else. `set=a.b:value,...` changes numbers of the market for one run, see `KNOBS`.
 */
import { appendFileSync } from 'node:fs';
import { CELL, GOODS, GOOD_INFO, MODULES, RECIPES, bomOf, distance, inspect, stackSize, units, type DesignPart, type FabGood, type Good, type ModuleType, type Placed, type Stock } from '../../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { BINS } from '../../../src/games/belt-foundry/core/bag';
import { spare, wearing } from '../../../src/games/belt-foundry/core/colony/economy/upkeep';
import { fareAfter } from '../../../src/games/belt-foundry/core/colony/economy/offers';
import { farmsRun, workers } from '../../../src/games/belt-foundry/core/colony/economy/growth';
import { dealingsOf, quotesOf } from '../../../src/games/belt-foundry/core/colony/town';
import { cancelOrder, freeCash, freeGoods, freeSpace, ordersOf, placeOrder } from '../../../src/games/belt-foundry/core/market';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { isStill } from '../../../src/games/belt-foundry/core/refit';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { START_CARGO } from '../../../src/games/belt-foundry/core/rules';
import { step } from '../../../src/games/belt-foundry/core/step';
import { steerable } from '../../../src/games/belt-foundry/core/hull';
import { stored } from '../../../src/games/belt-foundry/core/store';
import { holdings } from '../../../src/games/belt-foundry/core/tally';
import { colonyMatch } from './fixture';
import { apply } from './trade-knobs';
import { atBids } from './trade-value';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split(/=(.*)/s)));
const { role = 'smelter', seed = '1', minutes = '50', rivals = '3', cap = '', json = '', log = '', set = '' } = args;
apply(set);

// --- The match ---

const state = colonyMatch({ seats: 1 + Number(rivals), humans: 1, seed: Number(seed), minutes: Number(minutes) as 50 });
if (cap) for (const account of state.accounts.slice(0, state.corps.length)) account.capacity = Number(cap);
const colony = state.colony!;
const me = state.accounts[0];
const corp = state.corps[0];
const ends = Number(minutes) * 600;
const total = () => state.accounts.reduce((sum, a) => sum + a.cash, 0);
const money = total();
const startCash = me.cash;
const began = Date.now();
let faults = 0;
const at = (good: Good) => GOODS.indexOf(good);
const cr = (cents: number) => Math.round(cents / 100);
const ref = (good: Good) => GOOD_INFO[good].reference;
const minute = () => state.tick / 600;
const say = (...what: unknown[]) => log && console.log(' ', minute().toFixed(1), ...what);
const over = () => !!state.result || state.tick >= ends - 1;
/** From then on it buys nothing more to work with, and in the end it sells whatever it has. */
const LAST = { buy: ends - 4 * 600, all: ends - 90 * 10 };

const curve: number[] = [];
const each: (() => void)[] = [];
const refused: Record<string, number> = {};
let moved = { seen: '', since: 0 };
let seenNotice = 0;
function tick() {
  step(state);
  // What no bot has moved for half a minute was used up or sold meanwhile. A player calls that off.
  if (state.tick % 20 === 0) {
    const now = corp.transfers.map((t) => t.id + ':' + t.moved).join();
    if (now !== moved.seen) moved = { seen: now, since: state.tick };
    else if (now && state.tick - moved.since > 300) for (const t of [...corp.transfers]) perform(state, 0, { type: 'cancelTransfer', transfer: t.id });
  }
  if (log) for (const n of corp.notices) if (n.id > seenNotice && n.urgent) say('!', JSON.stringify(n));
  seenNotice = Math.max(seenNotice, ...corp.notices.map((n) => n.id));
  if (state.tick % 3000 === 0) curve.push(cr(me.cash));
  watch();
  if (state.tick % 600 === 0) {
    faults += problems(state).length + tallyProblems(state).length + (total() === money ? 0 : 1);
    if (log) say('cash', cr(me.cash), 'holds', short(holdings(state, corp)));
  }
  for (const f of each) f();
}
/** Orders that went through: commands to ships, bots and machines, and trades. A script gives more of them than a player would. */
const asked = { commands: 0, trades: 0 };
/** The same as somebody would count them who plays: trades of one kind that follow each other within 15 seconds are one. */
let choices = 0;
const lately: Record<string, number> = {};
/** Cents that the colony paid for parts, by who sold them. */
const soldBy: Record<string, number> = {};
let bought = state.accounts[colony.town.account].nextFill;
/**
 * Every minute: people, homes and farms that wear out parts, their strength in per cent, what parts could have at most and what they
 * had so far, food, water, and the fare for the next one. */
const towns: number[][] = [];
function townNow() {
  const { town } = colony;
  const here = { state, town, station: colony.station };
  const { used = 0, missed = 0, spent: cents = 0 } = town.upkeep ?? {};
  return { people: town.people, homes: workers(town), farms: farmsRun(here) ? town.farms : 0, wearing: wearing(here), strength: Math.round(town.strength / 100), food: state.accounts[town.account].stock[colony.station][at('food')], water: state.accounts[town.account].stock[colony.station][at('water')], treasury: cr(state.accounts[town.account].cash), spare: cr(spare(here)), used, missed, spent: cr(cents), soldBy: Object.fromEntries(Object.entries(soldBy).map(([k, n]) => [k, cr(n)])), made: madeBy(), commands: asked.commands, trades: asked.trades, choices };
}
/** Parts made so far by this company, by its rivals, and by all others: the neutral factories. */
function madeBy() {
  const parts = ['control', 'truss', 'motor', 'exchanger', 'battery'].map((g) => at(g as Good));
  const count = (list: readonly number[]) => parts.reduce((n, g) => n + list[g], 0);
  const [own, ...others] = state.corps.map((c) => count(c.tally!.made));
  const rest = others.reduce((a, b) => a + b, 0);
  return { own, rivals: rest, neutral: count(state.ledger.produced) - own - rest };
}
function sellers() {
  const buyer = state.accounts[colony.town.account];
  if (buyer.nextFill === bought) return;
  const taken = new Set<string>();
  for (const f of buyer.fills) {
    if (f.id < bought || f.side !== 'buy') continue;
    let who = '?';
    state.accounts.some((a, i) => a.fills.some((s) => {
      if (s.side !== 'sell' || s.tick !== f.tick || s.good !== f.good || s.price !== f.price || s.qty !== f.qty || taken.has(i + ':' + s.id)) return false;
      taken.add(i + ':' + s.id);
      who = i === 0 ? 'own' : a.kind === 'corp' ? 'rivals' : a.kind;
      return true;
    }));
    soldBy[who] = (soldBy[who] ?? 0) + f.qty * f.price;
  }
  bought = buyer.nextFill;
}
/** Cash every minute, the minute in which money first came in for each kind of thing, and what it had at the moments a match can end. */
const cashes: number[] = [];
const first: Record<string, number> = {};
const cutoffs: Record<string, unknown> = {};
const before: Record<number, number> = {};
const KIND = (good: Good) => (['steel', 'wire', 'coolant', 'polymer', 'wafer'].includes(good) ? 'fab1' : good in RECIPES ? 'fab2' : 'ore');
function watch() {
  sellers();
  if (state.tick % 600 === 0) {
    const t = townNow();
    towns.push([t.people, t.homes + t.farms, t.strength, t.spare, t.spent, t.food, t.water, cr(fareAfter({ state, town: colony.town, station: colony.station }, 0))]);
  }
  if (state.tick % 600 === 0) cashes.push(cr(me.cash));
  if (state.tick % 10 === 0) {
    corp.tally!.sold.forEach((n, g) => n && (first[KIND(GOODS[g])] ??= +minute().toFixed(1)));
    // The first part of its own making that it was paid for, and not one that came with the ship.
    corp.tally!.made.forEach((n, g) => {
      if (!n || KIND(GOODS[g]) !== 'fab2') return;
      const old = (before[g] ??= corp.tally!.sold[g]);
      if (corp.tally!.sold[g] > old) first.part ??= +minute().toFixed(1);
    });
    if (colony.people.tallies[0].fares) first.fare ??= +minute().toFixed(1);
  }
  // Just before the end, because on the last tick the match is over. It only looks and changes nothing.
  if ([30, 40, 50].some((m) => state.tick === m * 600 - 2)) cutoffs[Math.round(minute())] = { ...readout(), town: townNow() };
}
/** Units of a good at the exchanges that are free to be sold this moment, and all others: aboard, in hands and machines, or under way. */
function readout() {
  const ready = GOODS.map((_, g) => HOMES.reduce((n, s) => n + me.stock[s][g], 0));
  const away = me.stock[colony.station];
  const under = GOODS.map(() => 0);
  for (const t of state.freight.trips) if (!t.landed) for (const l of t.loads) if (l.owner === 0) under[l.good] += l.n;
  const own = holdings(state, corp);
  const rest = own.map((n, g) => n - ready[g] - away[g] - under[g]);
  const sum = (list: readonly number[]) => {
    const all = list.map((n, g) => atBids(book(GOODS[g]).bids, n));
    return { units: list.reduce((a, b) => a + b, 0), cr: cr(all.reduce((a, b) => a + b.cash, 0)), unsold: all.reduce((a, b) => a + b.unsold, 0) };
  };
  const passengers = colony.people.list.filter((p) => p.owner === 0 && p.at.on === 'hull').length;
  return { settled: cr(me.cash), ready: sum(ready), paper: sum(own), aboard: sum(rest), freight: sum(under), passengers };
}
const short = (bag: readonly number[]) => bag.flatMap((n, g) => (n ? [n + ' ' + GOODS[g]] : [])).join(', ');
function until(so: () => boolean, seconds: number): boolean {
  const from = state.tick;
  while (!so()) {
    if (over() || state.tick - from > seconds * 10) return false;
    tick();
  }
  return true;
}
const wait = (seconds: number) => until(() => false, seconds);
const order = (command: Parameters<typeof perform>[2]) => {
  const answer = perform(state, 0, command);
  const why = answer.ok ? '' : command.type + ' ' + answer.code;
  if (why) {
    refused[why] = (refused[why] ?? 0) + 1;
    say('refused', why, JSON.stringify(answer).slice(0, 160));
  } else {
    asked.commands++;
    choices++;
  }
  return answer.ok;
};

// --- What it has ---

/** The one that flies. After it lost that one, it is the new one that everybody gets. */
const ship = () => {
  const mine = state.hulls.filter((h) => h.owner === 0).reverse();
  return mine.find(steerable) ?? mine[0];
};
const inRooms = (good: Good) => ship().parts.reduce((n, p) => n + (p.store ? stored(p, at(good)) : 0), 0);
const inHands = (good: Good) => corp.bots.reduce((n, b) => n + (b.good === at(good) ? b.n : 0), 0);
const slots = () => ship().parts.reduce((n, p) => n + (p.store?.length ?? 0), 0);
const slotsUsed = () => ship().parts.reduce((n, p) => n + (p.store?.filter(Boolean).length ?? 0), 0);
const lies = (good: Good, station: number) => freeGoods(state, 0, station, at(good));
const { stations } = state.world;
const HOMES = stations.map((_, i) => i).filter((i) => i !== colony.station);
const far = (station: number) => distance(ship().x, ship().y, stations[station].x, stations[station].y);
const nearest = () => HOMES.reduce((a, b) => (far(b) < far(a) ? b : a));
let base = nearest();

// --- At the exchange: what is on offer now, at its price, and nothing that would wait on the book for others to see ---

const book = (good: Good) => state.books[at(good)];
/** Units that can be had up to a price, or sold down to one, and the money for them. */
function reach(good: Good, side: 'buy' | 'sell', limit: number, most = Infinity) {
  let n = 0,
    cash = 0,
    last = 0;
  for (const o of side === 'buy' ? book(good).asks : book(good).bids) {
    if (o.owner === 0) continue;
    if (side === 'buy' ? o.limit! > limit : o.limit! < limit) break;
    const k = Math.min(most - n, o.qty - o.filled);
    if (k <= 0) break;
    n += k;
    cash += k * o.limit!;
    last = o.limit!;
  }
  return { n, cash, last };
}
/** Money that was spent on parts for rooms, and all the rest that was spent. */
const spent = { rooms: 0, work: 0 };
function trade(good: Good, side: 'buy' | 'sell', qty: number, limit: number, station = base, what: keyof typeof spent = 'work'): number {
  const { n } = reach(good, side, limit, qty);
  const most = side === 'buy' ? Math.min(n, freeSpace(state, 0), Math.floor(freeCash(me) / limit)) : Math.min(n, lies(good, station));
  if (most <= 0) return 0;
  // Its own offer would stop it.
  for (const o of [...ordersOf(state, 0)]) if (o.good === at(good)) cancelOrder(state, 0, o.id);
  const before = me.cash;
  const placed = placeOrder(state, 0, { kind: 'limit', side, good: at(good), station, qty: most, limit, stop: null, maxSpend: null });
  if (!placed.ok) return 0;
  if (placed.order.state === 'open') cancelOrder(state, 0, placed.order.id);
  asked.trades++;
  // A player asks once for what the script buys bit by bit.
  const kind = side + good;
  if (state.tick - (lately[kind] ?? -Infinity) > 150) choices++;
  lately[kind] = state.tick;
  if (side === 'buy') spent[what] += before - me.cash;
  return placed.order.filled;
}
/** Leaves an offer on the book, as cheap as the cheapest there but never below `least`. */
function offer(good: Good, least: number) {
  const g = at(good);
  for (const station of HOMES) {
    const old = [...ordersOf(state, 0)].find((o) => o.good === g && o.side === 'sell' && o.station === station);
    const n = lies(good, station) + (old ? old.qty - old.filled : 0) - (station === base ? (laidBy[good] ?? 0) : 0);
    const ask = book(good).asks.find((o) => o.owner !== 0)?.limit;
    const bid = book(good).bids[0]?.limit ?? 0;
    const price = Math.max(least, bid + 5, ask ? ask - 5 : Math.round(ref(good) * 1.1));
    if (old && Math.abs(old.limit! - price) < 5 && old.qty - old.filled === n) continue;
    if (old) cancelOrder(state, 0, old.id);
    if (n > 0) placeOrder(state, 0, { kind: 'limit', side: 'sell', good: g, station, qty: n, limit: price, stop: null, maxSpend: null });
  }
}
const canceled = (good: Good) => {
  for (const o of [...ordersOf(state, 0)]) if (o.good === at(good)) cancelOrder(state, 0, o.id);
};

// --- Bots ---

if (log === '2')
  each.push(() => {
    if (state.tick % 300) return;
    say('transfers', JSON.stringify(corp.transfers), 'parts', ship().parts.filter((p) => p.fab || p.store || p.input).map((p) => `${p.type}@${p.x},${p.y} e${p.energy}${p.on ? '' : ' off'} ${p.fab ? `${p.fab.good === null ? '-' : GOODS[p.fab.good]} left ${p.fab.left} in ${short(p.input!)} out ${short(p.output!)}` : (p.store ?? []).filter(Boolean).map((s) => s![1] + ' ' + GOODS[s![0]]).join(',')}`).join(' | '), 'bots', corp.bots.map((b) => b.job?.task ?? '-').join());
  });
const carrying = (way: 'in' | 'out') => corp.transfers.some((t) => (way === 'in' ? t.from === 'depot' : t.to === 'depot'));
/** Orders what bots carry between ship and exchange. Never two loads one way at the same time. */
function carry(way: 'in' | 'out', goods: Stock): boolean {
  const list = Object.fromEntries(Object.entries(goods).filter(([, n]) => n! >= 1).map(([g, n]) => [g, Math.floor(n!)])) as Stock;
  if (!units(list) || carrying(way)) return false;
  return order({ type: 'transfer', from: way === 'in' ? 'depot' : ship().id, to: way === 'in' ? ship().id : 'depot', goods: list });
}
/** Until all of it has been carried, or nothing moves any more. */
function carried(seconds = 240) {
  let seen = '',
    since = state.tick;
  until(() => {
    const now = corp.transfers.map((t) => t.id + ':' + t.moved).join();
    if (now !== seen) [seen, since] = [now, state.tick];
    return !corp.transfers.length || state.tick - since > 300;
  }, seconds);
  for (const t of [...corp.transfers]) order({ type: 'cancelTransfer', transfer: t.id });
}
/** Flies to a station and waits until it lies there. */
function visit(station: number, seconds = 900): boolean {
  if (near(station) && !ship().route.length && isStill(ship())) return true;
  if (!order({ type: 'visitDepot', ship: ship().id, station, queue: false })) return false;
  const id = ship().id;
  return until(() => ship()?.id !== id || (!ship().route.length && isStill(ship())), seconds) && near(station);
}
const near = (station: number) => far(station) < stations[station].radius + 60 * CELL;

// --- Rooms ---

/** The first ship without what digs, a corridor in its place, and the thruster that brakes at its end. */
const isFront = ({ type, x, y }: Placed) => type === 'drill' || type === 'beam' || (type === 'corridor' && x === 1 && y === -1);
function longer(rooms: readonly ModuleType[], keep: readonly (Placed & { id: number })[]): DesignPart[] | null {
  const rest = keep.filter((m) => !isFront(m) && !(m.type === 'thruster' && m.rot === 0) && !(m.y === 0 && m.x > 1 && m.type === 'corridor'));
  const brake = keep.find((m) => m.type === 'thruster' && m.rot === 0);
  const have = rest.filter((m) => m.x >= 1 && m.y !== 0);
  const taken = new Set(have.map((m) => m.id));
  const ends = { up: 1, down: 1 };
  const added: DesignPart[] = [];
  for (const type of [...have.sort((a, b) => a.x - b.x || a.y - b.y).map((m) => m.type), ...rooms]) {
    const { w, h } = MODULES[type];
    const old = have.find((m) => m.type === type && taken.has(m.id));
    if (old) {
      taken.delete(old.id);
      added.push({ type, x: old.x, y: old.y, rot: old.rot, id: old.id });
      const side = old.y < 0 ? 'up' : 'down';
      ends[side] = Math.max(ends[side], old.x + w);
      continue;
    }
    const side = ends.up <= ends.down ? 'up' : 'down';
    added.push({ type, x: ends[side], y: side === 'up' ? -h : 1, rot: 0, id: null });
    ends[side] += w;
  }
  const to = Math.max(ends.up, ends.down) - 1;
  const hall = Array.from({ length: Math.max(0, to - 1) }, (_, i): DesignPart => ({ type: 'corridor', x: i + 2, y: 0, rot: 0, id: keep.find((m) => m.type === 'corridor' && m.x === i + 2 && m.y === 0)?.id ?? null }));
  const design = [...rest.filter((m) => !have.includes(m)), ...added, ...hall, { type: 'thruster' as const, x: Math.max(1, to) + 1, y: 0, rot: 0 as const, id: brake?.id ?? null }];
  return check(design);
}
/** Behind, along the corridor that crosses the ship: four more rooms of two by two cells, and the drill stays. */
const BEHIND = [[-4, -4], [-7, -4], [-4, 3], [-7, 3]] as const;
function behind(rooms: readonly ModuleType[], keep: readonly (Placed & { id: number })[]): DesignPart[] | null {
  const design: DesignPart[] = keep.map(({ type, x, y, rot, id }) => ({ type, x, y, rot, id }));
  for (const type of rooms) {
    const spot = BEHIND.find(([x, y]) => !design.some((m) => m.x === x && m.y === y && m.type !== 'corridor'));
    if (!spot) return null;
    const [x, y] = spot;
    for (const cy of y < 0 ? [-3, -4] : [3, 4]) if (!design.some((m) => m.x === -5 && m.y === cy)) design.push({ type: 'corridor', x: -5, y: cy, rot: 0, id: null });
    design.push({ type, x, y, rot: 0, id: null });
  }
  return check(design);
}
function check(design: DesignPart[]): DesignPart[] | null {
  const { issues } = inspect(design, state.project);
  if (issues.length) say('not legal', JSON.stringify(issues.slice(0, 3)), JSON.stringify(design.filter((d) => d.id === null)));
  return issues.length ? null : design;
}
const layoutOf = () => ship().parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
const billOf = (design: readonly DesignPart[]) => {
  const bill: Stock = {};
  for (const { id, type } of design) if (id === null) for (const [good, n] of Object.entries(bomOf(type, state.project)) as [Good, number][]) bill[good] = (bill[good] ?? 0) + n;
  return bill;
};
/** What it still has to buy for that, and what it would cost now. Null when nobody sells enough of something. */
function costOf(bill: Stock): { lacks: Stock; cash: number } | null {
  const lacks: Stock = {};
  let cash = 0;
  for (const [good, n] of Object.entries(bill) as [Good, number][]) {
    const need = n - inRooms(good) - HOMES.reduce((sum, s) => sum + lies(good, s), 0);
    if (need <= 0) continue;
    const q = reach(good, 'buy', ref(good) * 3, need);
    if (q.n < need) return null;
    lacks[good] = need;
    cash += q.cash;
  }
  return { lacks, cash };
}
/** With `patient=1`: what it saves up for its Fab II. It neither sells it nor works with it. */
const patient = args.patient === '1';
const laidBy: Stock = {};
type Grow = (rooms: readonly ModuleType[], keep: readonly (Placed & { id: number })[]) => DesignPart[] | null;
/** Buys the parts, has them carried aboard and built. It has to lie at `base`. */
function build(rooms: readonly ModuleType[], grow: Grow, keep = 0): boolean {
  const design = grow(rooms, layoutOf());
  if (!design) return false;
  const bill = billOf(design);
  const cost = costOf(bill);
  if (!cost && patient && rooms.includes('fab2')) {
    // There is never enough steel on offer at once: it saves up what there is at a fair price, and lets nobody else have it.
    for (const [good, n] of Object.entries(bill) as [Good, number][]) {
      const need = n - inRooms(good) - (laidBy[good] ?? 0);
      const pay = Math.floor(ref(good) * 1.6);
      const can = Math.min(need, reach(good, 'buy', pay, Math.max(1, need)).n, Math.floor((freeCash(me) - keep) / pay));
      if (need > 0 && can > 0) laidBy[good] = (laidBy[good] ?? 0) + trade(good, 'buy', can, pay, base, 'rooms');
    }
    return false;
  }
  if (!cost || cost.cash > freeCash(me) - keep) return false;
  for (const [good, n] of Object.entries(cost.lacks) as [Good, number][]) {
    canceled(good);
    trade(good, 'buy', n, Math.min(ref(good) * 3, Math.floor(reach(good, 'buy', ref(good) * 3, n).last)), base, 'rooms');
  }
  until(() => !me.incoming, 120);
  for (const g of Object.keys(bill) as Good[]) canceled(g);
  for (const good of Object.keys(laidBy) as Good[]) delete laidBy[good];
  const goods = Object.fromEntries((Object.entries(bill) as [Good, number][]).map(([good, n]) => [good, Math.min(lies(good, base), n - inRooms(good))]).filter(([, n]) => (n as number) > 0)) as Stock;
  if (units(goods)) {
    until(() => !carrying('in'), 60);
    carry('in', goods);
    until(() => !carrying('in'), 180);
  }
  if (!order({ type: 'refit', ship: ship().id, modules: design })) return false;
  const done = until(() => !ship().ghosts.length && !ship().parts.some((p) => p.leaving || p.move), 240);
  say('built', rooms.join(), done ? '' : 'not all of it: ' + ship().ghosts.map((g) => g.type).join(), 'cash', cr(me.cash));
  return true;
}

// --- Selling ---

/** Sells what lies at the exchanges for at least a share of what it usually costs. */
const least = (good: Good, share: number) => Math.max(1, Math.round(ref(good) * (state.tick > LAST.all ? 0.01 : share)));
function sellAll(share: number, but: readonly Good[] = []) {
  for (const good of GOODS)
    if (!but.includes(good))
      for (const station of HOMES) {
        const n = lies(good, station);
        if (n > 0 && reach(good, 'sell', least(good, share), n).n) trade(good, 'sell', n, least(good, share), station);
      }
}

// --- The roles ---

/** Everything aboard goes to the exchange, but what it keeps for its next room. */
const unload = (keep: Stock = {}, some: readonly Good[] = GOODS) => {
  const goods: Stock = {};
  let room = freeSpace(state, 0);
  for (const good of some) {
    const n = Math.min(room, inRooms(good) - (keep[good] ?? 0));
    if (n > 0) goods[good] = n;
    room -= Math.max(0, n);
  }
  carry('out', goods);
};

/** Digs until its hold is nearly full, sells what it has, and so on. With `makes` its fabricators work on the way. */
function dig(makes: boolean) {
  const plan: ModuleType[][] = makes ? [['fab1'], ['smallStorage'], ['fab1'], ['smallStorage']] : [['smallStorage'], ['smallStorage'], ['smallStorage'], ['smallStorage']];
  const spoiled = new Set<number>();
  const worth = (good: Good) => Math.min(ref(good) * 1.3, book(good).bids[0]?.limit ?? ref(good) * 0.5);
  each.push(() => {
    if (state.tick % 50) return;
    sellAll(0.5);
    if (makes) recipes(RAWS_USED);
  });
  while (!over()) {
    // Whatever it decides, time goes on.
    wait(1);
    const view = viewFor(state, 0);
    // The rock that brings most for each minute: the way there, the digging, and the way to the exchange.
    const hull = ship();
    const room = slots() - slotsUsed();
    const list = Object.entries(view.rocks).flatMap(([key, rock]) => {
      if (rock.kind !== 'asteroid' || spoiled.has(Number(key))) return [];
      const { stock, ores } = rock;
      const n = stock ? units(stock) : 60;
      if (n < 8) return [];
      const each = stock ? (Object.entries(stock) as [Good, number][]).reduce((sum, [good, k]) => sum + k * worth(good), 0) / n : ores.reduce((sum, good) => sum + worth(good), 0) / Math.max(1, ores.length);
      const take = Math.min(n, room * 18);
      const home = Math.min(...HOMES.map((s) => distance(rock.x, rock.y, stations[s].x, stations[s].y)));
      const seconds = distance(hull.x, hull.y, rock.x, rock.y) / CELL / 14 + take * 0.9 + home / CELL / 14 + 40;
      // The middle of the belt is where the quasar shoots.
      if (Math.hypot(rock.x, rock.y) < 175 * CELL) return [];
      return [{ rock: Number(key), rate: (take * each) / seconds }];
    });
    const [best] = list.sort((a, b) => b.rate - a.rate);
    const late = state.tick > ends - 5 * 600;
    if (best && room > 2 && !late) {
      const before = units(Object.fromEntries(GOODS.map((g) => [g, inRooms(g)])));
      if (!order({ type: 'mine', ship: hull.id, rock: best.rock, queue: false })) spoiled.add(best.rock);
      const id = hull.id;
      until(() => ship()?.id !== id || !ship().route.length || slots() - slotsUsed() <= 1 || state.tick > ends - 5 * 600, 420);
      if (ship()?.id !== id) continue;
      wait(6);
      if (units(Object.fromEntries(GOODS.map((g) => [g, inRooms(g)]))) - before < 5) spoiled.add(best.rock);
      if (!ship().route.length && slots() - slotsUsed() > 3 && list.length > 1 && !late) continue;
      order({ type: 'stop', ship: id });
    }
    base = nearest();
    if (!visit(base)) {
      // Shot down: a new ship comes after a while, the same that everybody began with.
      wait(10);
      continue;
    }
    // Parts for its next room are kept, and it is built here.
    if (makes) until(() => !ship().parts.some((p) => p.fab?.left), 20);
    unload(makes ? {} : {});
    carried();
    sellAll(0.5);
    while (plan.length && !late && build(plan[0], behind, 60_00)) plan.shift();
    if (late) {
      until(() => state.tick > LAST.all, 300);
      unload();
      carried();
      until(over, 300);
    }
  }
}
const RAWS_USED: readonly FabGood[] = ['steel', 'wire', 'wafer', 'polymer', 'coolant'];

/** What a unit of something costs to get now, and what one more brings, with what is already made and not sold. */
const costs = (good: Good, n: number) => {
  const q = reach(good, 'buy', ref(good) * 3, n);
  return q.n < n ? null : q.cash;
};
const brings = (good: Good, n: number, before: number) => reach(good, 'sell', 1, before + n).cash - reach(good, 'sell', 1, before).cash;
/** Cents that a recipe earns in a second when it buys everything now and sells it now, for so many batches. */
function earns(good: FabGood, batches: number, waiting: number): number {
  const { inputs, output, seconds } = RECIPES[good];
  let cost = 0;
  for (const [g, k] of Object.entries(inputs) as [Good, number][]) {
    const c = costs(g, k * batches);
    if (c === null) return -Infinity;
    cost += c;
  }
  // Half of it goes to those who come and take its offer, for a little more than the makers pay.
  return (brings(good, output * batches, waiting) - cost) / (seconds * batches);
}
const all = (good: Good) => inRooms(good) + inHands(good) + ship().parts.reduce((n, p) => n + (p.fab ? (p.input?.[at(good)] ?? 0) + (p.output?.[at(good)] ?? 0) : 0), 0) + HOMES.reduce((n, s) => n + me.stock[s][at(good)], 0);
/** Sets each fabricator to what brings most out of what is aboard. */
function recipes(list: readonly FabGood[]) {
  const fabs = ship().parts.filter((p) => p.fab);
  const busy = new Set<FabGood>();
  for (const part of fabs) {
    const { fab } = part;
    const now = fab!.good === null ? null : (GOODS[fab!.good] as FabGood);
    if (fab!.left || fab!.until) {
      if (now) busy.add(now);
      continue;
    }
    const { tier } = MODULES[part.type].fab!;
    const score = (good: FabGood) => {
      const { inputs, output, seconds } = RECIPES[good];
      const parts = Object.entries(inputs) as [Good, number][];
      if (parts.some(([g, k]) => inRooms(g) + (part.input?.[at(g)] ?? 0) < k)) return -Infinity;
      return ((brings(good, output, all(good)) || ref(good) * 0.4 * output) - parts.reduce((sum, [g, k]) => sum + (brings(g, k, all(g)) || 0), 0)) / seconds;
    };
    const [best] = list.filter((good) => RECIPES[good].tier <= tier).map((good) => ({ good, s: score(good) })).sort((a, b) => b.s - a.s);
    if (best && best.s > 0) {
      if (best.good !== now) order({ type: 'setRecipe', ship: ship().id, module: part.id, good: best.good, limit: null });
      busy.add(best.good);
    }
  }
  return busy;
}
/** Money it keeps when it buys a Fab II. The parts role buys one as soon as it can, so that it is really one that makes parts. */
const EARLY = role === 'parts' ? 250_00 : 700_00;
/** Lies at an exchange, buys what its fabricators need and sells what they make. */
function make(list: readonly FabGood[], plan: ModuleType[][]) {
  visit(base);
  // What it does not need for its first rooms is money to begin with.
  while (plan.length && build(plan[0], longer, 150_00)) plan.shift();
  let next = 0;
  while (!over()) {
    tick();
    if (state.tick < next) continue;
    next = state.tick + 30;
    const buying = state.tick < LAST.buy;
    // Whole sets only, for the recipe that it is for: what is there already first, and then as many as pay and as it has money for.
    const free = GOODS.map((g) => all(g) + corpWay(g) - (laidBy[g] ?? 0));
    const wants: Stock = {};
    const taken = new Map<FabGood, number>();
    let purse = freeCash(me);
    for (const part of ship().parts) {
      if (!part.fab) continue;
      const { tier } = MODULES[part.type].fab!;
      const now = part.fab.good === null ? null : (GOODS[part.fab.good] as FabGood);
      const sets = (good: FabGood) => Math.min(...(Object.entries(RECIPES[good].inputs) as [Good, number][]).map(([g, k]) => Math.floor(free[at(g)] / k)));
      let good = now;
      const idle = !part.fab.left && !part.fab.until;
      if (idle && buying && (!now || sets(now) < 1)) {
        const [best] = list
          .filter((g) => RECIPES[g].tier <= tier)
          .map((g) => ({ g, s: sets(g) >= 2 ? Math.max(1, earns(g, 2, waiting(g) + (taken.get(g) ?? 0) * RECIPES[g].output)) : earns(g, 5, waiting(g) + (taken.get(g) ?? 0) * RECIPES[g].output) * (g === now ? 1.2 : 1) }))
          .sort((x, y) => y.s - x.s);
        good = best && best.s > 0.5 ? best.g : now;
        if (good && good !== now) order({ type: 'setRecipe', ship: ship().id, module: part.id, good, limit: null });
      }
      if (!good) continue;
      const { inputs, output, seconds } = RECIPES[good];
      const parts = Object.entries(inputs) as [Good, number][];
      const goal = Math.ceil(80 / seconds);
      let n = Math.min(goal, sets(good));
      const before = waiting(good) + (taken.get(good) ?? 0) * output;
      while (buying && n < goal) {
        // One more set, at the prices of now. It has to bring more than it costs.
        const lacks = parts.map(([g, k]): [Good, number] => [g, Math.max(0, k * (n + 1) - free[at(g)])]);
        const price = lacks.map(([g, k]) => costs(g, k));
        if (price.some((c) => c === null)) break;
        const cost = price.reduce<number>((sum, c) => sum + c!, 0);
        const whole = parts.reduce((sum, [g, k]) => sum + (costs(g, k) ?? Infinity), 0);
        if (cost > purse || brings(good, output, before + n * output) < whole * 1.02 || freeSpace(state, 0) < 20) break;
        let got = true;
        for (const [g, k] of lacks) {
          if (!k) continue;
          const paid = me.cash;
          const units = trade(g, 'buy', k, reach(g, 'buy', ref(g) * 3, k).last);
          free[at(g)] += units;
          purse -= paid - me.cash;
          if (units < k) got = false;
        }
        if (!got) break;
        n++;
      }
      taken.set(good, (taken.get(good) ?? 0) + n);
      for (const [g, k] of parts) {
        free[at(g)] -= k * n;
        wants[g] = (wants[g] ?? 0) + k * n;
      }
    }
    const load = Object.fromEntries((Object.keys(wants) as Good[]).map((g) => [g, Math.min(lies(g, base), Math.max(0, wants[g]! - inRooms(g) - inHands(g)))]).filter(([, n]) => (n as number) >= 1)) as Stock;
    carry('in', load);
    // Out goes what it makes, but for what its other machines need.
    const out: Stock = {};
    for (const good of GOODS) {
      const n = inRooms(good) - (wants[good] ?? 0);
      if (n >= 4 || (n > 0 && ref(good) > 2000)) out[good] = n;
    }
    if (freeSpace(state, 0) > 20) carry('out', out);
    for (const good of GOODS) {
      if (wants[good]) continue;
      const n = HOMES.reduce((sum, s) => sum + me.stock[s][at(good)], 0) - (laidBy[good] ?? 0);
      if (n <= 0) continue;
      // What it cost, and a little on top. When too much of it lies there, it goes for less.
      const made = (list as readonly Good[]).includes(good);
      const cost = made ? (Object.entries(RECIPES[good as FabGood].inputs) as [Good, number][]).reduce((sum, [g, k]) => sum + k * (book(g).asks[0]?.limit ?? ref(g)), 0) / RECIPES[good as FabGood].output : ref(good) * 0.5;
      const floor = state.tick > LAST.all ? 1 : Math.round(cost * (n > 60 ? 0.9 : 1.03));
      for (const s of HOMES) trade(good, 'sell', lies(good, s) - (s === base ? (laidBy[good] ?? 0) : 0), floor, s);
      if (state.tick <= LAST.all) offer(good, Math.round(Math.max(floor, cost * 1.06) / 5) * 5);
    }
    const [grow] = plan;
    // A dear machine is no use without the money to work with it.
    if (grow && buying && state.tick < ends - 12 * 600 && build(grow, longer, grow.includes('fab2') ? EARLY : 200_00)) plan.shift();
    if (state.tick > LAST.all) {
      for (const good of GOODS) canceled(good);
      if (!carrying('out')) unload();
      sellAll(0.01);
    }
  }
}
/** What it made and has not sold. */
const waiting = (good: Good) => all(good);
const corpWay = (good: Good) => state.freight.trips.filter((t) => !t.landed).reduce((n, t) => n + t.loads.reduce((k, l) => k + (l.owner === 0 && l.good === at(good) ? l.n : 0), 0), 0);

/** What fills so many slots with the best gain at the prices of both ends, right now. */
function cargo(free: number, purse: number) {
  const { bids } = quotesOf(state, colony);
  const want: { good: Good; n: number; limit: number }[] = [];
  const list = (Object.entries(bids) as [Good, [number, number][]][]).flatMap(([good, tiers]) => {
    // For each step of the colony's prices, what comes cheaper here.
    let n = 0,
      gain = 0,
      limit = 0;
    const asks = book(good).asks.filter((o) => o.owner !== 0).map((o) => [o.limit!, o.qty - o.filled] as [number, number]);
    for (const [price, qty] of tiers) {
      let left = qty;
      while (left > 0 && asks.length && asks[0][0] <= price * 0.88) {
        const k = Math.min(left, asks[0][1]);
        n += k;
        gain += k * (price - asks[0][0]);
        limit = asks[0][0];
        left -= k;
        asks[0][1] -= k;
        if (!asks[0][1]) asks.shift();
      }
      if (left) break;
    }
    return n ? [{ good, n, limit, gain, each: (gain / n) * stackSize(good) }] : [];
  });
  for (const c of list.sort((a, b) => b.each - a.each)) {
    const n = Math.min(c.n, free * stackSize(c.good), Math.floor(purse / c.limit));
    if (n < 1) continue;
    want.push({ good: c.good, n, limit: c.limit });
    free -= Math.ceil(n / stackSize(c.good));
    purse -= n * c.limit;
    if (free <= 0) break;
  }
  return { want, gain: list.reduce((sum, c) => sum + c.gain, 0) };
}
const trips: Record<string, unknown>[] = [];
/** Buys, flies, sells there, buys there, flies home and sells that. With `beds` it carries people as well. */
function haul(beds: number, plan: ModuleType[][], supplies: Stock) {
  visit(base);
  unload();
  carried();
  sellAll(0.5, ['steel', 'wire', 'polymer', 'wafer']);
  while (plan.length && !over()) {
    if (build(plan[0], longer)) plan.shift();
    else {
      // Not enough money for all of it: the rest of the first cargo goes, or it leaves with what it has.
      if (plan[0].every((t) => t === 'smallStorage' || t === 'largeStorage')) break;
      wait(15);
      sellAll(0.6, ['steel', 'wire', 'polymer', 'wafer']);
      if (minute() > 14) break;
    }
  }
  const tally = colony.people.tallies[0];
  const books = dealingsOf(state, colony, 0);
  while (!over()) {
    base = nearest();
    visit(base);
    unload(supplies);
    carried();
    sellAll(0.6);
    if (plan.length && build(plan[0], longer, 100_00)) plan.shift();
    const from = state.tick,
      cash = me.cash,
      old = { fares: tally.fares, earned: books.earned, paid: books.paid, delivered: tally.delivered, boarded: tally.boarded };
    // A trip has to be over before the match is.
    if (state.tick > ends - (lastTrip || 480) * 10 * 1.15) {
      sellAll(0.01);
      until(over, 900);
      break;
    }
    for (const [good, n] of Object.entries(supplies) as [Good, number][]) trade(good, 'buy', n - inRooms(good) - lies(good, base), ref(good) * 4);
    const used = Object.entries(supplies).reduce((n, [good, k]) => n + Math.ceil(k! / stackSize(good as Good)), 0);
    const free = slots() - used - 1;
    let { want, gain } = cargo(free, freeCash(me));
    if (!beds) {
      // Without a cargo that pays it waits for one. It looks once every ten seconds, as somebody would who has the screen open.
      until(() => {
        if (state.tick % 100) return false;
        ({ want, gain } = cargo(free, freeCash(me)));
        return gain > 60_00;
      }, 600);
      if (!want.length) continue;
    }
    for (const { good, n, limit } of want) trade(good, 'buy', n, limit);
    until(() => !me.incoming, 100);
    carry('in', Object.fromEntries([...want.map((w) => w.good), ...(Object.keys(supplies) as Good[])].map((good) => [good, lies(good, base)])) as Stock);
    carried();
    if (beds) {
      until(() => minute() >= 10 && ship().parts.every((p) => !BINS[p.type] || BINS[p.type]!.every((n, g) => !n || p.input![g] >= n * 0.6)), 600);
      until(() => colony.people.list.filter((p) => p.at.on === 'exchange' && p.at.station === base).length >= beds, 240);
      order({ type: 'board', ship: ship().id, count: beds });
      wait(5);
      until(() => !colony.people.list.some((p) => p.owner === 0 && p.errand?.do === 'board'), 150);
    }
    const left = state.tick;
    if (!visit(colony.station)) {
      say('did not get there');
      if (over()) break;
    }
    const there = state.tick - left;
    if (tally.boarded > tally.delivered + tally.dead) order({ type: 'disembark', ship: ship().id, people: null, least: null });
    for (const { good } of want) {
      const n = inRooms(good) - (supplies[good] ?? 0);
      if (n > 0) order({ type: 'deal', ship: ship().id, side: 'sell', good, qty: n, limit: Math.round(ref(good) * 0.8) });
    }
    until(() => tally.delivered + tally.dead >= tally.boarded, 180);
    carried();
    for (const good of ['lattice', 'cultures'] as const) {
      const ask = quotesOf(state, colony).asks[good]?.[0]?.[0],
        home = book(good).bids[0]?.limit ?? 0;
      if (ask && home > ask * 1.05) order({ type: 'deal', ship: ship().id, side: 'buy', good, qty: 24, limit: Math.floor(home * 0.95) });
    }
    if (corp.transfers.length) carried(90);
    base = nearest();
    visit(HOMES.reduce((a, b) => (far(b) < far(a) ? b : a)));
    unload(supplies);
    carried();
    sellAll(0.6);
    lastTrip = (state.tick - from) / 10;
    trips.push({ from: +(from / 600).toFixed(1), seconds: lastTrip, there: there / 10, cargo: want.map((w) => w.n + ' ' + w.good).join(', '), people: tally.delivered - old.delivered, fares: cr(tally.fares - old.fares), sold: cr(books.earned - old.earned), paid: cr(books.paid - old.paid), cash: cr(me.cash - cash) });
    say('trip', JSON.stringify(trips.at(-1)));
  }
}
let lastTrip = 0;

const BASIC: readonly FabGood[] = ['steel', 'wire', 'wafer', 'polymer', 'coolant'];
const PARTS: readonly FabGood[] = [...BASIC, 'control', 'truss', 'motor', 'exchanger', 'battery'];
/** Sells what it began with and does nothing more. Whatever the others earn beyond this, they earned by what they did. */
function sit() {
  visit(base);
  unload();
  carried();
  while (!over()) {
    sellAll(0.6);
    wait(20);
  }
}
/** Makes nothing. It buys every part it can get near the usual price and waits for somebody who pays more: what would be easy money. */
function flip() {
  visit(base);
  unload();
  carried();
  const list = PARTS.slice(BASIC.length);
  while (!over()) {
    tick();
    if (state.tick % 5) continue;
    const late = state.tick > LAST.all;
    if (!late) sellAll(0.6, list);
    for (const good of list) {
      for (const s of HOMES) trade(good, 'sell', lies(good, s), late ? 1 : Math.round(ref(good) * 1.25), s);
      if (state.tick < LAST.buy) trade(good, 'buy', Math.floor(freeCash(me) / (ref(good) * 1.1)), Math.round(ref(good) * 1.1));
    }
  }
}
const ROLES: Record<string, () => void> = {
  flipper: flip,
  sitter: sit,
  miner: () => dig(false),
  refiner: () => dig(true),
  smelter: () => make(BASIC, [['fab1', 'fab1'], ['fab1'], ['smallStorage', 'fab1'], ['fab1']]),
  works: () => make(PARTS, [['fab1', 'fab1'], ['fab2'], ['smallStorage'], ['fab2'], ['fab1']]),
  parts: () => make(PARTS, [['fab1', 'fab1'], ['fab2'], ['smallStorage']]),
  plain: () => make(BASIC, [['fab1', 'fab1']]),
  freighter: () => haul(0, [['smallStorage'], ['smallStorage'], ['largeStorage'], ['largeStorage']], {}),
  express: () => haul(4, [['cabin', 'oxygen', 'cabin', 'oxygen'], ['smallStorage']], { water: 10, food: 5 }),
};
const firstRooms = new Set(layoutOf().map((m) => m.id));
ROLES[role]();
until(over, 3600);

// --- What came of it ---

const held = holdings(state, corp);
const tally = corp.tally!;
const books = dealingsOf(state, colony, 0);
const people = colony.people.tallies[0];
const sumOf = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const byGood = (list: readonly number[]) => Object.fromEntries(list.flatMap((n, g) => (n ? [[GOODS[g], n]] : [])));
const rooms = layoutOf().filter((m) => !firstRooms.has(m.id));
const result = {
  role, seed: Number(seed), set, cap: Number(cap) || null,
  cash: cr(me.cash),
  gain: cr(me.cash - startCash),
  curve, cashes, first, cutoffs, towns, patient,
  orders: { ...asked, perMinute: +((asked.commands + asked.trades) / Number(minutes)).toFixed(1), choices, choicesPerMinute: +(choices / Number(minutes)).toFixed(1) },
  goods: cr(held.reduce((sum, n, g) => sum + (n ? reach(GOODS[g], 'sell', 1, n).cash : 0), 0)),
  rooms: cr(rooms.reduce((sum, { type }) => sum + (Object.entries(bomOf(type, state.project)) as [Good, number][]).reduce((n, [good, k]) => n + k * ref(good), 0), 0)),
  built: rooms.filter((m) => m.type !== 'corridor').map((m) => m.type).join(' '),
  paidForRooms: cr(spent.rooms),
  paidForWork: cr(spent.work),
  sold: cr(sumOf(tally.earned) - books.earned),
  soldThere: cr(books.earned),
  boughtThere: cr(books.paid),
  fares: cr(people.fares),
  people: `${people.delivered} of ${people.boarded}, ${people.dead} died`,
  unitsSold: byGood(tally.sold),
  earned: Object.fromEntries(Object.entries(byGood(tally.earned)).map(([g, n]) => [g, cr(n)])),
  unitsMade: byGood(tally.made),
  gathered: byGood(tally.gathered),
  trips,
  rivals: state.accounts.slice(1, 1 + Number(rivals)).map((a) => cr(a.cash)),
  upkeep: colony.town.upkeep && { used: colony.town.upkeep.used, missed: colony.town.upkeep.missed, spent: cr(colony.town.upkeep.spent) },
  /** Parts that each rival made, sold and bought, and what it was paid for them. More sold than made is trading. */
  rivalParts: state.corps.slice(1, 1 + Number(rivals)).map(({ tally: t }) => {
    const sumOfParts = (list: readonly number[]) => PARTS.slice(BASIC.length).reduce((n, good) => n + list[at(good)], 0);
    return { made: sumOfParts(t!.made), sold: sumOfParts(t!.sold), bought: sumOfParts(t!.bought), earned: cr(sumOfParts(t!.earned)) };
  }),
  settlers: colony.town.people,
  treasury: cr(state.accounts[colony.town.account].cash),
  outside: cr(state.accounts.find((a) => a.kind === 'institution')!.cash),
  makers: state.accounts.filter((a) => a.kind === 'maker').map((a) => cr(a.cash)),
  lostShips: corp.reliefs,
  /** What the cargo of the ships that came for lost ones brought, at the mean price it got for each good. That is no work of its own. */
  gifts: cr(corp.reliefs * (Object.entries(START_CARGO) as [Good, number][]).reduce((sum, [good, n]) => sum + (tally.sold[at(good)] ? (n * tally.earned[at(good)]) / tally.sold[at(good)] : 0), 0)),
  refused, faults,
  seconds: Math.round((Date.now() - began) / 1000),
};
console.log(JSON.stringify(result));
if (json) appendFileSync(json, JSON.stringify(result) + '\n');
