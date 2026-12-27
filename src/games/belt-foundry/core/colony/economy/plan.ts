import type { PriceTier } from '../../../shared';
import { priceStep } from '../../traders';
import type { Offer, Plan } from '../town-state';
import { modelOf, type Outlook } from './model';
import { EXPORTS, FARM, FOOD, IMPORTS, NEEDS, PLAN, WATER } from './numbers';
import { bestPrice } from './response';
import { Tableau } from './simplex';

/**
 * What somebody is offered at least to bring food and water, as a part of what it costs: the more, the sooner it runs out. A ship is on
 * its way for a few minutes, so whoever waits for the last barrel to be empty calls too late.
 */
const SURE: readonly (readonly [minutes: number, part: number])[] = [[2, 4.5], [4, 3], [6, 2], [PLAN.reserve, 1.3]];
/**
 * Food and water for the next minutes come before everything else, also when the plan would rather put its last money into
 * something that brings more, or counts on others to bring it at the usual price.
 */
function atLeast({ stock, base, people, coming, farms }: Outlook, good: number, tiers: PriceTier[]): PriceTier[] {
  if (good !== FOOD && good !== WATER) return tiers;
  const all = people + coming;
  const thirst = all * NEEDS.water + farms * FARM.water;
  // Farms without water grow nothing.
  const watered = Math.min(1, stock[WATER] / Math.max(1, PLAN.reserve * thirst));
  const each = good === FOOD ? all * NEEDS.food - farms * FARM.food * watered : thirst;
  const step = priceStep(good);
  const floor: PriceTier[] = [];
  let from = stock[good];
  for (const [minutes, part] of SURE) {
    const to = Math.ceil(minutes * each);
    if (to <= from) continue;
    floor.push([Math.ceil((base[good] * part) / step) * step, to - from]);
    from = to;
  }
  return best(tiers, floor);
}
/** The better of two offers for each unit. Both begin with their best price. */
function best(a: readonly PriceTier[], b: readonly PriceTier[]): PriceTier[] {
  const out: PriceTier[] = [];
  const lists = [a, b].map((tiers) => tiers.map(([p, n]): PriceTier => [p, n]));
  while (lists.some((l) => l.length)) {
    const price = Math.max(...lists.map((l) => l[0]?.[0] ?? 0));
    const n = Math.min(...lists.flatMap((l) => (l.length ? [l[0][1]] : [])));
    const last = out.at(-1);
    if (last?.[0] === price) last[1] += n;
    else out.push([price, n]);
    for (const l of lists) if (l.length && !(l[0][1] -= n)) l.shift();
  }
  return out;
}

/**
 * Looks 15 minutes ahead and works out what the colony should do with what it has: what to eat, build, make, buy and sell,
 * and how many people to take. Only the next steps are carried out, and half a minute later it does all of it again from
 * what is really there then.
 *
 * Its prices come from the same plan. What it pays for one more unit is what the plan would gain by having it now, and
 * what it asks for one is what the plan would lose, both counted in money at the worth that money has to it at that moment.
 * So a good whose other half is on its way is worth something, and one that lies there in heaps is not.
 *
 * Null when it could not be worked out within its limit of steps.
 */
export function planFrom(outlook: Outlook, tick: number): Plan | null {
  const model = modelOf(outlook);
  const table = Tableau.of(model);
  if (!table.solve(PLAN.pivots)) return null;
  const worth = table.worth();
  const x = table.values();
  const by = (way: readonly [row: number, change: number][]) => way.reduce((sum, [row, change]) => sum + worth[row] * change, 0);
  const cash = 1 + by(model.money);

  const offers: Offer[] = [];
  const step = (good: number) => priceStep(good);
  /** Whole units at whole prices, and never a better price after a worse one. */
  const tiersOf = (good: number, side: Offer['side'], parts: readonly [units: number, worth: number][]) => {
    const tiers: PriceTier[] = [];
    const base = outlook.base[good];
    let sum = 0,
      given = 0;
    for (const [units, value] of parts) {
      sum += units;
      const fair = bestPrice(outlook.learned, good, (value / cash) * 100, base);
      if (fair === null) break;
      const n = Math.floor(sum + 1e-6) - given;
      if (n <= 0) continue;
      let price = side === 'buy' ? Math.floor(fair / step(good)) * step(good) : Math.ceil(fair / step(good)) * step(good);
      const last = tiers.at(-1);
      if (last) price = side === 'buy' ? Math.min(price, last[0]) : Math.max(price, last[0]);
      if (price <= 0) break;
      given += n;
      if (last && (last[0] === price || tiers.length === PLAN.tiers)) last[1] += n;
      else tiers.push([price, n]);
    }
    return tiers;
  };
  for (const good of IMPORTS) {
    const parts = table.copy().along(model.good.get(good)!, PLAN.far, 12);
    const tiers = tiersOf(good, 'buy', parts);
    offers.push({ good, side: 'buy', at: outlook.stock[good], base: outlook.base[good], tiers: atLeast(outlook, good, tiers) });
  }
  for (const { good } of EXPORTS) {
    const less = model.good.get(good)!.map(([row, change]): [number, number] => [row, -change]);
    const parts = table.copy().along(less, outlook.stock[good], 12).map(([units, value]): [number, number] => [units, -value]);
    offers.push({ good, side: 'sell', at: outlook.stock[good], base: outlook.base[good], tiers: tiersOf(good, 'sell', parts) });
  }

  const soon = (list: readonly number[]) => x[list[0]] + x[list[1]];
  return {
    tick,
    offers,
    homes: Math.ceil(soon(model.at.homes) - 1e-3),
    farms: Math.floor(soon(model.at.farms) + 0.5),
    makes: model.at.runs.map((r) => soon(r) > 1e-3),
    person: Math.max(0, Math.round(((model.extra + by(model.person)) / cash) * 100)),
    coming: outlook.coming,
    cash: Math.round(cash * 1000),
    failed: 0,
  };
}
