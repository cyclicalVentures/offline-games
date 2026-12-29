import { CELL, COLONY_RECIPES, EXPORTS as RATE, ticks } from '../../../shared';
import { indexOf } from '../../bag';
import { loadFreight } from '../../freight';
import { freeCash, freeGoods, freeSpace, placeOrder } from '../../market';
import type { Account, State } from '../../state';
import type { Plan, Town } from '../town-state';
import { add, stockOf, useAll, type Here } from './accounts';
import { kept, workers } from './growth';
import { EXPORTS, FARM, FOOD, HOME, LATTICE, MINUTE, NEEDS, PLAN, WATER, bill, usual, type Bill } from './numbers';
import { purse, trade } from './offers';

type Line = NonNullable<Town['electronics']>;
export const NIU = indexOf.niu;
const assemble = bill(COLONY_RECIPES.niu);
const latticeIndex = EXPORTS.findIndex((e) => e.good === LATTICE);
const crystal = EXPORTS[latticeIndex];
const inputs = [...assemble.filter(([g]) => g !== LATTICE), ...crystal.inputs];
const work = 10 * MINUTE / RATE.niu;
const cost = (bill: Bill, costs: Line['costs']) => bill.reduce((sum, [g, n]) => sum + n * costs[g], 0);

/** Before the opening audit. One finished processor and one complete kit per
 * two companies, limited to two of each. No electronics at the exchanges. */
export function openElectronics(state: State, account: Account): Line {
  const stock = account.stock.at(-1)!;
  const lots = Math.min(2, Math.ceil(state.world.zones.length / 2));
  stock[NIU] += lots;
  for (const [g, n] of assemble) stock[g] += n * lots;
  const carriers = state.accounts.flatMap(({ kind }, owner) => kind === 'maker' ? [{ owner, paid: 0 }] : []);
  const costs = Object.fromEntries([...inputs, [LATTICE], [NIU]].map(([g]) => [g, usual(g)]));
  costs[NIU] = cost(assemble, costs);
  return { job: null, costs, carriers: carriers.slice(-lots), sent: 0 };
}

/** No use of provisions or their reserve. Keep at least one greenhouse's
 * controls, and the materials committed to the current building plan. */
function spare({ town }: Here, g: number) {
  const need = (bill: Bill) => bill.find(([good]) => good === g)?.[1] ?? 0;
  return need(HOME) * (town.plan?.homes ?? 0) + need(FARM.bill) * Math.max(1, town.plan?.farms ?? 0);
}
function ready(here: Here) {
  const { town } = here;
  return town.plan && !town.plan.failed && workers(town) > 0 &&
    stockOf(here, WATER) >= kept(town, WATER) &&
    stockOf(here, FOOD) >= Math.ceil(PLAN.reserve * NEEDS.food * (town.people + town.plan.coming)) &&
    purse(here) >= usual(NIU);
}

/** One batch ahead at most. Use the existing, cash-limited Colony bids.
 * Only add missing depth and never bid against a better standing offer. */
export function planElectronics(here: Here, line: Line, plan: Plan, base: readonly number[]) {
  const at = stockOf(here, NIU);
  if (at) {
    const price = Math.ceil(line.costs[NIU] * 106 / 100);
    plan.offers.push({ good: NIU, side: 'sell', at, base: usual(NIU), tiers: [[price, at]] });
  }
  if (at || line.job || !ready(here)) return;
  const hasLattice = stockOf(here, LATTICE) > 0 || here.town.work[latticeIndex] !== null;
  const need = new Map<number, number>();
  for (const [g, n] of hasLattice ? assemble : inputs) {
    if (g !== LATTICE) need.set(g, (need.get(g) ?? 0) + n);
  }
  let budget = purse(here);
  for (const [g, n] of need) {
    const order = plan.offers.find((o) => o.good === g && o.side === 'buy');
    if (!order) continue;
    const missing = n + spare(here, g) - order.at;
    if (missing <= 0) continue;
    const price = Math.ceil(base[g] * 1.08);
    const offered = order.tiers.reduce((sum, [, qty]) => sum + qty, 0);
    const extra = Math.min(missing - offered, Math.floor(budget / price));
    if (extra > 0) {
      order.tiers.push([Math.min(price, order.tiers.at(-1)?.[0] ?? price), extra]);
      budget -= price * extra;
    }
  }
}

/** Existing export work has priority. With no spare worker this line waits,
 * retaining its staged inputs, also across a save and restore. */
export function runElectronics(here: Here, line: Line) {
  const { town, state } = here;
  if (!line.job && (state.tick % PLAN.every !== 0 || stockOf(here, NIU))) return;
  if (town.work.some((n) => n !== null) || !ready(here)) return;
  if (!line.job) {
    const good = stockOf(here, LATTICE) ? NIU : LATTICE;
    const parts = good === NIU ? assemble : crystal.inputs;
    if (parts.some(([g, n]) => stockOf(here, g) < n + spare(here, g)) || !useAll(here, parts)) return;
    line.job = { good, done: 0, cost: cost(parts, line.costs) };
  }
  const { good } = line.job;
  line.job.done += workers(town);
  if (line.job.done < (good === NIU ? work : crystal.work)) return;
  const i = good === NIU ? EXPORTS.length : latticeIndex;
  town.before[i] ??= 0;
  town.made[i] = (town.made[i] ?? 0) + 1;
  const old = stockOf(here, good);
  const paid = good === LATTICE ? Math.max(usual(LATTICE), line.job.cost) : line.job.cost;
  line.costs[good] = Math.round((line.costs[good] * old + paid) / (old + 1));
  add(here, good, 1);
  line.job = null;
}

/** Each participating maker risks its own cash for one unit. The carrier
 * reserves depot space and checks out the good once at the Colony. There
 * is no exchange ask until the ordinary freight service finishes landing. */
export function shipElectronics(state: State, here: Here, line: Line) {
  if (state.tick !== 1 && state.tick % ticks(1)) return;
  const { station } = here;
  for (const carrier of line.carriers) {
    const { owner, paid } = carrier;
    const buyer = state.accounts[owner];
    if (paid) {
      const to = buyer.stock.findIndex((s) => s[NIU] > 0);
      if (to >= 0) {
        if (freeGoods(state, owner, to, NIU) > 0) {
          const limit = Math.ceil(paid * 112 / 100);
          placeOrder(state, owner, { kind: 'limit', side: 'sell', good: NIU, station: to, qty: 1, limit, stop: null, maxSpend: null });
        }
        continue;
      }
      if (state.freight.trips.some((t) => !t.landed && t.loads.some((l) => l.owner === owner && l.good === NIU))) continue;
      carrier.paid = 0;
    }
    if ((state.tick !== 1 && state.tick % PLAN.every) || !stockOf(here, NIU) || freeSpace(state, owner) < 1) continue;
    const limit = Math.min(Math.floor(usual(NIU) * 1.2), Math.floor(buyer.cash / 6), freeCash(buyer));
    const { n, cash } = trade(here, { seat: owner, side: 'buy', good: NIU, n: 1, limit });
    if (!n) continue;
    if (buyer.deals) buyer.deals.bought[NIU] += n;
    buyer.incoming += n;
    carrier.paid = cash;
    const to = line.sent++ % station;
    const a = state.world.stations[station], b = state.world.stations[to];
    // A long-haul freighter travels nine cells per second after loading.
    const duration = ticks(Math.hypot(a.x - b.x, a.y - b.y) / (9 * CELL));
    loadFreight(state, owner, NIU, n, station, to, cash, duration);
  }
}
