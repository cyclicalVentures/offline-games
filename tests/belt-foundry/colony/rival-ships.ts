/**
 * node --import tsx tests/belt-foundry/colony/rival-ships.ts seed=1 minutes=30 seats=4 levels=standard brains=ahead set=... force=... json=file arm=name
 *
 * What ships the rivals of the game end with, what those ships really did, and what that brought. Nobody plays but those rivals.
 * For every company: its rooms at the end and when each kind came, how much of the time its drills, machines, reactors and bots were
 * at work, its cash, and the people it brought. `force=0:4:second_drill` makes the first rival decide on those rooms in minute 4,
 * and `force=0:4:find:bigDrill` on a Drill II wherever it finds a place for that. `brains=search,ahead` gives the first and third rival one way to
 * plan and the others another one, and `rests=0,2` lets them leave orders in the book. For every trip to the colony it writes down who and what was aboard, and for every company what it brought there,
 * and with whom it traded.
 */
import { appendFileSync } from 'node:fs';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import * as design from '../../../src/games/belt-foundry/core/rivals/colony/design';
import { newColonyMind, type ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import { COLONY_PRICES, GOOD_INFO, GOODS, MODULES, bomOf, pieces, type ModuleDef, type ModuleType, type RivalDifficulty } from '../../../src/games/belt-foundry/shared';
import { colonyMatch } from './fixture';
import { apply } from './reserve-knobs';

const { bundle, shipOf } = design;
/** Older copies have neither of these. */
const { placesOf } = design as Partial<typeof design>;
const packages = await import('../../../src/games/belt-foundry/core/rivals/colony/packages').catch(() => null);

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split(/=(.*)/s)));
const { seed = '1', minutes = '30', seats = '4', set = '', json = '', levels = 'standard', arm = '', force = '', brains = '', rests = '' } = args;
apply(set);
const list = levels.split(',') as RivalDifficulty[];
const n = Number(seats);
const state = colonyMatch({
  seed: Number(seed),
  minutes: Number(minutes) as 30,
  players: Array.from({ length: n }, (_, i) => ({ name: 'Company ' + (i + 1), human: false, difficulty: list[i % list.length] })),
});
if (brains) for (let i = 0; i < n; i++) state.corps[i].mind = newColonyMind(brains.split(',')[i % brains.split(',').length] as 'ahead', rests.split(',').includes(String(i)));
interface Voyage { at: number; people: number; fares: number; sold: number; earned: number; bought: number; paid: number }
const trips: Voyage[][] = Array.from({ length: n }, () => []);
const landings: ({ since: number; seen: Omit<Voyage, 'at'> } | null)[] = Array.from({ length: n }, () => null);
const jobs: Record<string, number>[] = Array.from({ length: n }, () => ({}));
const lastJob = Array.from({ length: n }, () => -1);
const sum = (bag: readonly number[]) => bag.reduce((a, b) => a + b, 0);
/** What a company has done at the colony so far. */
const dealt = (seat: number) => {
  const { sold, earned, bought, paid } = state.colony!.town.dealings[seat],
    tally = state.colony!.people.tallies[seat];
  return { people: tally.delivered, fares: tally.fares, sold: sum(sold), earned, bought: sum(bought), paid };
};
const orders = force.split(',').filter(Boolean).map((f: string) => {
  const [seat, minute, ...rest] = f.split(':');
  const names = rest.join(':');
  return { seat: Number(seat), tick: Number(minute) * 600, names: names.replaceAll('_', ' ').split('+') };
});
const KINDS: readonly ModuleType[] = ['drill', 'bigDrill', 'fab1', 'fab2', 'fab3', 'quarters', 'reactor', 'bigReactor', 'smallStorage', 'largeStorage', 'denseStorage', 'thruster', 'mediumThruster', 'cabin', 'oxygen', 'cannon', 'shield', 'cafeteria', 'bathroom'];
/** With whom each company traded, in units and cents, and what became of the orders that it left in the book. */
const deals = Array.from({ length: n }, () => ({}) as Record<string, [trades: number, units: number, cents: number]>);
const offers = Array.from({ length: n }, () => ({ placed: 0, units: 0, filled: 0, untouched: 0, cents: 0 }));
const seenFills = state.accounts.map(() => 0);
const stands = new Map<string, { owner: number; id: number }>();
function watch() {
  const fresh = state.accounts.flatMap((a, owner) => {
    const list = a.fills.filter((f) => f.id > seenFills[owner]).map((f) => ({ ...f, owner, kind: a.kind }));
    seenFills[owner] = a.nextFill - 1;
    return list;
  });
  for (const f of fresh) {
    if (f.owner >= n) continue;
    const other = fresh.find((o) => o.owner !== f.owner && o.side !== f.side && o.good === f.good && o.price === f.price && o.qty === f.qty);
    const key = f.side + ' ' + (!other ? 'other' : other.owner < n ? 'company' : other.kind);
    const sum = (deals[f.owner][key] ??= [0, 0, 0]);
    sum[0]++, (sum[1] += f.qty), (sum[2] += f.qty * f.price);
  }
  const now = new Set<string>();
  for (const book of state.books)
    for (const order of [...book.bids, ...book.asks]) {
      if (order.owner >= n) continue;
      const key = order.owner + ' ' + order.id;
      now.add(key);
      if (!stands.has(key)) stands.set(key, { owner: order.owner, id: order.id }), offers[order.owner].placed++, (offers[order.owner].units += order.qty);
    }
  for (const [key, { owner, id }] of stands) {
    if (now.has(key)) continue;
    const order = state.accounts[owner].closed.find((o) => o.id === id);
    if (!order?.filled) offers[owner].untouched++;
    else (offers[owner].filled += order.filled), (offers[owner].cents += order.cash);
    stands.delete(key);
  }
}
const books = Array.from({ length: n }, () => ({ most: {} as Record<string, number>, first: {} as Record<string, number>, looks: 0, dig: 0, drills: 0, make: 0, fabs: 0, busy: 0, bots: 0, low: 0, full: 0, sold: {} as Record<string, number>, spent: 0, last: 0, idle: 0, stops: { drill: {}, fab: {} } as Record<'drill' | 'fab', Record<string, number>> }));
const began = process.cpuUsage();
while (!state.result) {
  for (const o of orders) if (state.tick === o.tick) {
    const { colony } = state.corps[o.seat].mind as ColonyMind;
    const has = new Set(colony.chosen);
    // `find:bigDrill` stands for rooms that it finds places for by itself.
    for (const name of o.names) colony.chosen.push(...(name.startsWith('find:') ? packages!.find(shipOf(colony.chosen), name.slice(5).split('&') as ModuleType[], placesOf!(new Set(colony.chosen))) ?? [] : bundle([name], has)));
    colony.since = state.tick;
  }
  step(state);
  watch();
  if (state.tick % 10 === 0) for (let seat = 0; seat < n; seat++) {
    // Before their first look they have no mind.
    const job = (state.corps[seat].mind as ColonyMind | null)?.colony.job;
    if (job && job.since !== lastJob[seat]) (lastJob[seat] = job.since), (jobs[seat][job.act.do] = (jobs[seat][job.act.do] ?? 0) + 1);
    const on = landings[seat];
    if (on && (job?.act.do !== 'land' || state.result)) {
      const now = dealt(seat),
        d = Object.fromEntries(Object.entries(now).map(([k, v]) => [k, v - on.seen[k as keyof typeof now]])) as Omit<Voyage, 'at'>;
      if (d.people || d.sold || d.bought) trips[seat].push({ at: Math.round(on.since / 60) / 10, ...d, fares: Math.round(d.fares / 100), earned: Math.round(d.earned / 100), paid: Math.round(d.paid / 100) });
      landings[seat] = null;
    }
    if (job?.act.do === 'land' && !landings[seat]) landings[seat] = { since: state.tick, seen: dealt(seat) };
  }
  if (state.tick % 50) continue;
  for (let seat = 0; seat < n; seat++) {
    const view = viewFor(state, seat),
      book = books[seat];
    for (const [key, f] of Object.entries(view.me.fills)) {
      if (Number(key) <= book.last) continue;
      book.last = Number(key);
      if (f.side === 'sell') book.sold[f.good] = (book.sold[f.good] ?? 0) + (f.qty * f.price) / 100;
      else book.spent += (f.qty * f.price) / 100;
    }
    const ship = view.ships[(state.corps[seat].mind as ColonyMind).ship!];
    if (!ship?.own) continue;
    const rooms = Object.values(ship.modules);
    for (const kind of KINDS) {
      const k = rooms.filter((m) => m.type === kind).length;
      if (k > (book.most[kind] ?? 0)) (book.most[kind] = k), (book.first[kind + (k > 1 ? ' ' + k : '')] ??= Math.round(state.tick / 60) / 10);
    }
    book.looks++;
    const bots = Object.values(view.bots).filter((b) => b.home.ship === Number((state.corps[seat].mind as ColonyMind).ship));
    book.bots += bots.length;
    book.busy += bots.length - (ship.crew.resting ?? 0);
    const drills = rooms.filter((m) => m.drill !== undefined || (MODULES[m.type] as ModuleDef).drill),
      fabs = rooms.filter((m) => m.fab);
    book.drills += drills.length;
    book.dig += drills.filter((m) => m.status.state === 'running').length;
    book.fabs += fabs.length;
    book.make += fabs.filter((m) => m.status.state === 'running').length;
    if (rooms.some((m) => m.status.blockers.some((b) => b.code === 'noEnergy'))) book.low++;
    for (const [kind, all] of [['drill', drills], ['fab', fabs]] as const)
      for (const m of all) if (m.status.state !== 'running') {
        // Drills only have work at a rock.
        if (kind === 'drill' && ship.activity !== 'mining') continue;
        const why = m.status.blockers[0]?.code ?? m.status.state;
        book.stops[kind][why] = (book.stops[kind][why] ?? 0) + 1;
      }
    if (ship.cargo.slots - ship.cargo.used < 2) book.full++;
    if (ship.still && ship.near.station === null && ship.activity !== 'mining') book.idle++;
  }
}
const used = process.cpuUsage(began);
/** What the parts of a room usually cost, in credits. */
const priceOf = (type: ModuleType) => { const bom = bomOf(type, { bom: { warpCore: {}, manifold: {}, warpGnc: {} }, prices: COLONY_PRICES }); return GOODS.reduce((sum, g) => sum + ((bom[g] ?? 0) * GOOD_INFO[g].reference) / 100, 0); };
const share = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
const companies = books.map((book, seat) => {
  const view = viewFor(state, seat);
  const ship = view.ships[(state.corps[seat].mind as ColonyMind).ship!];
  const rooms = ship?.own ? Object.values(ship.modules) : [];
  const end = Object.fromEntries(KINDS.map((k) => [k, rooms.filter((m) => m.type === k).length]).filter(([, k]) => k));
  const tally = state.colony!.people.tallies[seat];
  const { sold: gave, earned, bought: took, paid } = state.colony!.town.dealings[seat];
  const goods = (bag: readonly number[]) => Object.fromEntries(bag.flatMap((k, i) => (k ? [[GOODS[i], k]] : [])));
  return {
    seat, cash: Math.round(state.accounts[seat].cash / 100), gain: Math.round(state.accounts[seat].cash / 100) - 600, end, most: book.most, first: book.first,
    rooms: rooms.length, price: Math.round(rooms.reduce((sum, m) => sum + priceOf(m.type), 0)), corridors: rooms.filter((m) => m.type === 'corridor').length, whole: pieces(rooms).length === 1,
    drilling: share(book.dig, book.drills), making: share(book.make, book.fabs), working: share(book.busy, book.bots), dark: share(book.low, book.looks), full: share(book.full, book.looks), stops: Object.fromEntries(Object.entries(book.stops).map(([k, why]) => [k, Object.fromEntries(Object.entries(why).map(([w, c]) => [w, share(c, k === 'fab' ? book.fabs : book.drills)]).filter(([, c]) => c))])),
    sold: Object.fromEntries(Object.entries(book.sold).map(([g, c]) => [g, Math.round(c)])), spent: Math.round(book.spent), brought: tally.delivered, dead: tally.dead, fares: Math.round(tally.fares / 100),
    chosen: (state.corps[seat].mind as ColonyMind).colony.chosen, brain: (state.corps[seat].mind as ColonyMind).colony.brain,
    rests: !!(state.corps[seat].mind as ColonyMind).colony.rests, deals: deals[seat], offers: offers[seat],
    trips: trips[seat], jobs: jobs[seat], supplied: goods(gave), earned: Math.round(earned / 100), fetched: goods(took), paid: Math.round(paid / 100),
    layout: rooms.filter((m) => m.type !== 'corridor').map((m) => `${m.type}${m.x},${m.y},${m.rot}`).sort().join(' '),
  };
});
const faults = [...problems(state), ...tallyProblems(state)];
const town = { people: state.colony!.town.people, strength: state.colony!.town.strength, treasury: Math.round(state.accounts[state.colony!.town.account].cash / 100) };
const row = { arm, brains, rests, town, seed: Number(seed), minutes: Number(minutes), levels, set, force, companies, faults, cpu: Math.round((used.user + used.system) / 1000), ticks: state.tick };
if (json) appendFileSync(json, JSON.stringify(row) + '\n');
else console.log(JSON.stringify(row, null, 1));
