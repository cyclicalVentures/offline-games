/**
 * tsx tests/belt-foundry/colony/economy-match.ts companies=4 minutes=50 seed=1 settlers=70 from=25 market=240 json=file
 *
 * A whole match between the game's own rivals, seen from the colony: who comes, what it pays, what it runs out of. The rivals, their
 * ships, bots, passengers, purchases and pirates are the real ones of the game. With `settlers` so many people more live in the
 * colony from minute `from` on. Those are made up: nobody brought them and nobody was paid for them. It shows how the colony and the rivals take a
 * crowd that has to eat. `market` tries another amount of food and of water at the exchanges.
 */
import { appendFileSync } from 'node:fs';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { stationBy } from '../../../src/games/belt-foundry/core/claims';
import { moveIn } from '../../../src/games/belt-foundry/core/colony/economy/growth';
import { WHOLE } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { MARKET } from '../../../src/games/belt-foundry/core/colony/market';
import { quotesOf } from '../../../src/games/belt-foundry/core/colony/town';
import { GOODS, GOOD_INFO, wantedBy, type Good } from '../../../src/games/belt-foundry/shared';
import { play } from './rivals-lab/play';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const { companies = '4', seed = '1', settlers = '0', from = '25', json = '', every = '5', market = '' } = args;
const minutes = Number(args.minutes ?? 50) as 30 | 40 | 50;
const n = Number(companies);
const at = (good: Good) => GOODS.indexOf(good);
const cr = (cents: number) => Math.round(cents / 100);

if (market) Object.assign(MARKET.stock, { food: Number(market), water: Number(market) });
const rows: Record<string, unknown>[] = [];
const visits = Array.from({ length: n }, () => 0),
  there = new Set<number>(),
  faults: string[] = [];
/** Units that companies sold to the colony in each stretch, and the bid at its end, for food and water. */
let before: number[][] = Array.from({ length: n }, () => []);
let last: (() => Record<string, unknown>) | undefined;
let cash0 = 0,
  hungry = 0,
  worst = WHOLE;
const report = play({ seed: Number(seed), lineup: 'a'.repeat(n), minutes }, (state) => {
  const colony = state.colony!;
  const { town, station } = colony;
  if (!cash0) cash0 = state.accounts.reduce((sum, a) => sum + a.cash, 0);
  if (Number(settlers) && state.tick === Number(from) * 600) for (let i = 0; i < Number(settlers); i++) moveIn(town, WHOLE);
  const stock = state.accounts[town.account].stock[station];
  if (town.people) worst = Math.min(worst, town.strength);
  if (town.people && (!stock[at('food')] || !stock[at('water')])) hungry++;
  if (state.tick % 20 === 0)
    for (const hull of state.hulls) {
      if (hull.owner >= n) continue;
      const here = stationBy(state, hull) === station;
      if (here && !there.has(hull.id)) visits[hull.owner]++;
      if (here) there.add(hull.id);
      else there.delete(hull.id);
    }
  if (state.tick % 300 === 0 && faults.length < 5) faults.push(...problems(state), ...tallyProblems(state));
  if (state.tick % (Number(every) * 600)) return;
  const { bids, asks, fares } = quotesOf(state, colony);
  const sold = town.dealings.slice(0, n).map((d) => [...d.sold]);
  const brought = (good: Good) => sold.reduce((sum, d, i) => sum + d[at(good)] - (before[i][at(good)] ?? 0), 0);
  const row = {
    minute: state.tick / 600,
    treasury: cr(state.accounts[town.account].cash),
    settlers: town.people,
    wanted: Math.floor(wantedBy(state.tick)),
    homes: town.homes,
    farms: town.farms,
    fare: cr(fares[0]?.[0] ?? 0),
    food: stock[at('food')],
    water: stock[at('water')],
    'food bid': (bids.food?.[0]?.[0] ?? 0) / 100,
    'water bid': (bids.water?.[0]?.[0] ?? 0) / 100,
    'food brought': brought('food'),
    'water brought': brought('water'),
    strength: Math.round(town.strength / 100),
    made: town.made.join('+'),
    asks: Object.entries(asks).map(([good, tiers]) => `${good} ${cr(tiers![0][0])}`).join(' '),
    visits: visits.join(' '),
    cash: state.accounts.slice(0, n).map((a) => cr(a.cash)).join(' '),
    'at the exchanges': (['food', 'water', 'ice', 'cultures', 'lattice'] as const).map((good) => `${state.books[at(good)].asks.reduce((sum, o) => sum + o.qty - o.filled, 0)} ${good}`).join(' '),
    beds: Array.from({ length: n }, (_, seat) => state.hulls.reduce((sum, h) => sum + (h.owner === seat ? h.parts.filter((p) => p.type === 'cabin').length * 2 : 0), 0)).join(' '),
    delivered: colony.people.tallies.slice(0, n).map((t) => t.delivered).join(' '),
    waiting: colony.people.list.filter((p) => p.at.on === 'exchange').length,
  };
  before = sold;
  rows.push(row);
  console.log(JSON.stringify(row));
  last = () => ({
    moved: state.accounts.reduce((sum, a) => sum + a.cash, 0) - cash0 - state.ledger.cashIn + state.ledger.cashOut,
    sold: town.dealings.slice(0, n).map((d) => GOODS.flatMap((good, g) => (d.sold[g] ? [`${d.sold[g]} ${good}`] : [])).join(' ')),
    bought: town.dealings.slice(0, n).map((d) => GOODS.flatMap((good, g) => (d.bought[g] ? [`${d.bought[g]} ${good}`] : [])).join(' ')),
    treasury: cr(state.accounts[town.account].cash),
    paid: cr(town.dealings.reduce((sum, d) => sum + d.earned - d.paid, 0) + town.fares.reduce((a, b) => a + b, 0)),
  });
});
const end = last?.();
report.seats.forEach((s, i) =>
  console.log(`company ${i + 1}: ${s.cash} cr, ${visits[i]} visits to the colony, people ${s.people.delivered} of ${s.people.boarded} (${s.people.dead} died), fares ${s.people.fares}, health ${s.people.health}, mood ${s.people.happiness}, sold there for ${s.trade.earned}, bought there for ${s.trade.paid}, chose ${s.chosen.join(' + ')}, looks by job ${JSON.stringify(s.jobs)}`),
);
console.log(JSON.stringify(end));
console.log(`food or water at nothing for ${(hungry / 600).toFixed(1)} min, weakest ${Math.round(worst / 100)}%, faults in the books ${faults.length} ${faults.slice(0, 3).join('; ')}, ${Math.round(report.ms / 1000)} s. Usual prices: food ${GOOD_INFO.food.reference / 100}, water ${GOOD_INFO.water.reference / 100}`);
if (json) appendFileSync(json, JSON.stringify({ companies: n, minutes, seed, settlers, from, market, rows, seats: report.seats, visits, end, hungry: hungry / 600, worst, faults }) + '\n');
