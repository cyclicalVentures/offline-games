/**
 * tsx tests/belt-foundry/colony/economy-trip.ts ship=express|liner seed=11 begin=14
 *
 * One real trip there and back: people come aboard, a real ship flies them to the colony, they get off and are paid for, bots
 * sell what is in the hold and buy what the colony has, and the ship flies home and sells that. Bins of rooms for people are
 * filled by hand, out of goods that are counted as spent, because bots do not fill them yet.
 */
import { CELL, GOODS, GOOD_INFO, MODULES, POINT, bomOf, handlingOf, inspect, type Good, type ModuleDef, type ModuleType, type Placed, type Stock } from '../../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { quotesOf } from '../../../src/games/belt-foundry/core/colony/town';
import { peopleOn } from '../../../src/games/belt-foundry/core/colony/people';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { step } from '../../../src/games/belt-foundry/core/step';
import { stored } from '../../../src/games/belt-foundry/core/store';
import { colonyMatch } from './fixture';
import { serve, shipAt, waiting } from './people-ships';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const { ship: which = 'express', seed = '11', begin = '14' } = args;

const put = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const hall = (from: number, to: number, y = 0) => Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));
const spine = (to: number) => [...hall(-1, to), ...[-3, -2, -1, 1, 2, 3].map((y) => put('corridor', -1, y)), put('airlock', to + 1, 0)];
/** Rooms side by side along the corridor, `up` above it and `down` below. */
const row = (types: readonly ModuleType[], below: boolean) => {
  let x = 0;
  return types.map((type) => {
    const { w, h } = MODULES[type];
    const at = put(type, x, below ? 1 : -h);
    x += w;
    return at;
  });
};
const ship = (up: readonly ModuleType[], down: readonly ModuleType[], engines: readonly Placed[]) => {
  const long = (types: readonly ModuleType[]) => types.reduce((n, t) => n + MODULES[t].w, 0);
  return [...spine(Math.max(long(up), long(down)) - 1), ...row(up, false), ...row(down, true), ...engines];
};
const cabins = (n: number) => Array.from({ length: n }, () => 'cabin' as const);
const SHIPS: Record<string, { modules: Placed[]; people: number; cargo: Stock; fetch: number }> = {
  express: {
    modules: ship(['quarters', 'quarters', ...cabins(2), 'command'], ['bigReactor', 'bigReactor', 'oxygen', 'oxygen', 'smallStorage'], [put('largeThruster', -5, -3, 2), put('largeThruster', -5, 1, 2)]),
    people: 4,
    cargo: { water: 10, wafer: 40, stellium: 20 },
    fetch: 20,
  },
  liner: {
    // The third row hangs on a corridor of its own above the first one.
    modules: [
      ...ship(
        ['quarters', 'quarters', ...cabins(8), 'largeStorage'],
        ['reactor', 'reactor', 'reactor', 'bigOxygen', 'bigOxygen', 'cafeteria', 'bathroom', 'bathroom', 'command', 'recHall'],
        [-3, -2, 2, 3].map((y) => put('thruster', -3, y, 2)),
      ),
      ...hall(0, 19, -3),
      ...row([...cabins(2), 'smallStorage', 'largeStorage', 'largeStorage', 'largeStorage'], false).map((room) => ({ ...room, y: room.y - 3 })),
    ],
    people: 20,
    cargo: { water: 40, stellium: 80, wafer: 120, steel: 80, carbon: 60 },
    fetch: 40,
  },
};
const { modules, people, cargo, fetch } = SHIPS[which];
const issues = inspect(modules).issues;
if (issues.length) throw Error('This ship is not legal: ' + JSON.stringify(issues.slice(0, 6)));

const cr = (cents: number) => Math.round(cents / 100);
const usual = (stock: Stock) => Object.entries(stock).reduce((sum, [good, n]) => sum + n! * GOOD_INFO[good as Good].reference, 0);
const state = colonyMatch({ seats: 1, seed: Number(seed), minutes: 50 });
const colony = state.colony!;
const minute = () => state.tick / 600;
for (let i = 0; i < Number(begin) * 600; i++) step(state);
const hull = shipAt(state, 0, modules, cargo);
const me = state.accounts[0];
const parts = modules.reduce((sum, { type }) => sum + usual(bomOf(type, state.project)), 0);
const { mass } = handlingOf(modules, 0);

/** What went into the bins, which is what the people used. */
const served: Record<string, number> = {};
const bins = () => {
  for (const part of hull.parts) {
    const want = (MODULES[part.type] as ModuleDef).bins;
    if (want && part.input) for (const [good, most] of Object.entries(want)) served[good] = (served[good] ?? 0) + Math.max(0, most! - part.input[GOODS.indexOf(good as Good)]);
  }
  serve(state, hull);
};
let wrong = 0;
function pass(until: () => boolean, most: number) {
  const from = state.tick;
  while (state.tick - from < most && !until()) {
    step(state);
    if (state.tick % 20 === 0) bins();
    if (state.tick % 600 === 0) wrong += problems(state).length + tallyProblems(state).length;
  }
  return (state.tick - from) / 600;
}
const must = (answer: { ok: boolean }, what: string) => answer.ok || console.log('refused:', what, JSON.stringify(answer));
const near = (station: number) => () => {
  const at = state.world.stations[station];
  return Math.hypot(hull.x - at.x, hull.y - at.y) < at.radius + 60 * CELL && !hull.route.length && Math.hypot(hull.vx, hull.vy) < CELL / 5;
};
const well = () => {
  const list = peopleOn(state, hull);
  const mean = (f: (p: (typeof list)[number]) => number) => Math.round(list.reduce((n, p) => n + f(p), 0) / Math.max(1, list.length) / POINT);
  return `${list.length} aboard, health ${mean((p) => p.health)}, mood ${mean((p) => p.happiness)}, needs ${(['hunger', 'thirst', 'hygiene', 'recreation'] as const).map((k) => `${k} ${mean((p) => p.needs[k])}`).join(' ')}`;
};

bins();
// The first filling stays aboard. Only what is used up afterwards is spent.
for (const k in served) served[k] = 0;
waiting(state, people);
const begun = state.tick;
must(perform(state, 0, { type: 'board', ship: hull.id, count: people }), 'board');
const tally = colony.people.tallies[0];
const boarding = pass(() => tally.boarded >= people && peopleOn(state, hull).every((p) => !p.errand), 1200);
console.log(`${which}: weight ${Math.round(mass)}, parts ${cr(parts)} cr, ${people} beds, bots ${state.corps[0].bots.filter((b) => b.home === hull.id).length}`);
console.log(`minute ${minute().toFixed(1)}: ${tally.boarded} came aboard in ${boarding.toFixed(1)} min. ${well()}`);
must(perform(state, 0, { type: 'visitDepot', ship: hull.id, station: colony.station, queue: false }), 'fly there');
const there = pass(near(colony.station), 12_000);
const before = well();
const quotes = quotesOf(state, colony);
console.log(`minute ${minute().toFixed(1)}: flown ${there.toFixed(1)} min. ${before}`);
console.log(`fares offered ${quotes.fares.slice(0, 6).map(([p, n]) => `${cr(p)}x${n}`).join(' ')}`);
const cash = me.cash;
must(perform(state, 0, { type: 'disembark', ship: hull.id, people: null, least: null }), 'disembark');
for (const [good, qty] of Object.entries(cargo) as [Good, number][]) if (good !== 'water') must(perform(state, 0, { type: 'deal', ship: hull.id, side: 'sell', good, qty: Math.min(qty, hull.parts.reduce((n, p) => n + (p.store ? stored(p, GOODS.indexOf(good)) : 0), 0)), limit: null }), 'sell ' + good);
const off = pass(() => tally.delivered + tally.dead >= tally.boarded, 1800);
const trade = pass(() => !state.corps[0].transfers.length, 1800);
const { sold, earned } = colony.town.dealings[0];
console.log(`minute ${minute().toFixed(1)}: ${tally.delivered} got off in ${off.toFixed(1)} min, ${tally.dead} died, fares ${cr(tally.fares)} cr, ${cr(tally.fares / Math.max(1, tally.delivered))} each, health ${Math.round(tally.health / Math.max(1, tally.delivered))}, mood ${Math.round(tally.happiness / Math.max(1, tally.delivered))}`);
const soldUsual = sold.reduce((sum, n, g) => sum + n * GOOD_INFO[GOODS[g]].reference, 0);
console.log(`sold ${GOODS.flatMap((good, g) => (sold[g] ? [`${sold[g]} ${good}`] : [])).join(', ') || 'nothing'} for ${cr(earned)} cr, usually worth ${cr(soldUsual)}; bots took ${trade.toFixed(1)} min longer; paid in all ${cr(me.cash - cash)}`);
for (const good of ['lattice', 'cultures'] as const) if (quotesOf(state, colony).asks[good]) perform(state, 0, { type: 'deal', ship: hull.id, side: 'buy', good, qty: fetch, limit: GOOD_INFO[good].reference });
pass(() => !state.corps[0].transfers.length, 300);
const { bought, paid } = colony.town.dealings[0];
must(perform(state, 0, { type: 'visitDepot', ship: hull.id, station: 0, queue: false }), 'fly home');
const back = pass(near(0), 12_000);
const long = (state.tick - begun) / 600;
const food = usual(served);
console.log(`minute ${minute().toFixed(1)}: home again, flown ${back.toFixed(1)} min, with ${bought.reduce((a, b) => a + b, 0)} goods from the colony for ${cr(paid)} cr`);
const profit = tally.fares + earned - soldUsual - food;
console.log(`round trip ${long.toFixed(1)} min. People used ${JSON.stringify(served)}, usually ${cr(food)} cr. Fares and sales less that and the goods: ${cr(profit)} cr, ${cr(profit / long)} a minute, parts earned back in ${Math.round(parts / Math.max(1, profit / long))} min. Faults in the books: ${wrong}`);
