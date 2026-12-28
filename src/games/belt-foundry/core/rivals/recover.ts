import { MODULES, addStock, bomOf, flightTime, type Good, type ModuleDef, type ModuleType, type RockView, type Stock } from '../../shared';
import { far, type Survey } from './survey';

/** Rooms without which no ship runs. */
const VITAL: [ModuleType, (d: ModuleDef, type: ModuleType) => unknown][] = [
  ['command', (_, type) => type === 'command'],
  ['reactor', (d) => d.reactor],
  ['quarters', (d) => d.bots],
];
/** Seconds that it flies for one, at most. */
const TRIP = 60;

/** Parts it must keep aboard until its bot reaches this wreck. */
export function claimCost(wreck: NonNullable<RockView['ship']>, project?: Parameters<typeof bomOf>[1]): Stock {
  const bill: Stock = {};
  for (const [type, is] of VITAL) if (!wreck.rooms.some((r) => is(MODULES[r.type], r.type))) addStock(bill, bomOf(type, project));
  for (const g of Object.keys(bill) as Good[]) bill[g] = Math.max(0, bill[g]! - (wreck.cargo[g] ?? 0));
  return bill;
}

/**
 * A wreck in sight that is worth taking over: an armed ship that can fly, as its second one, and near. It has to have
 * what the missing rooms take, aboard or in the wreck. The rest it learns like everybody else, when its bot gets there.
 */
export function recover({ view, mind, ship, guard, site }: Survey): number | null {
  if (guard || site || mind.war || !ship.crew.bots) return null;
  let best: number | null = null,
    least = TRIP;
  for (const [key, rock] of Object.entries(view.rocks)) {
    const { ship: wreck } = rock;
    if (!wreck || (mind.skip[Number(key)] ?? 0) > view.tick) continue;
    const has = (is: (d: ModuleDef, type: ModuleType) => unknown) => wreck.rooms.some((r) => is(MODULES[r.type], r.type));
    if (!has((d) => d.thrust) || !has((d) => d.weapon)) continue;
    const short = (Object.entries(claimCost(wreck, view.project)) as [Good, number][]).some(
      ([g, n]) => (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0) < n,
    );
    const trip = flightTime(ship.handling, far(ship, rock)) ?? Infinity;
    if (short || trip >= least) continue;
    least = trip;
    best = Number(key);
  }
  return best;
}
