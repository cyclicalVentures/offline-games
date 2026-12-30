import { isProtected, type RejectCode } from '../shared';
import { complete } from './adrift';
import { takenApart } from './changeover';
import { reroute } from './crew';
import { bringBack } from './depot-crew';
import { remove } from './damage';
import { releaseSale } from './delivery';
import { record } from './events';
import { hullsOf, partCentre, planOf, sound } from './hull';
import { adrift, halt, worldOf } from './moves';
import { cancelProduction } from './production';
import { stopTransfer } from './purchases';
import { cancelRefit, isStill, takeApart } from './refit';
import { spill } from './rocks';
import { inFight } from './staff';
import type { Bot, Hull, Spot, State } from './state';
import { countIn } from './tally';

/** Deliberate dismantling, separate from a lost hull and from blueprint edits.
 * Check the live occupants and commitments before releasing anything. */
export function scrapShip(state: State, hull: Hull): RejectCode | null {
  const { id, owner } = hull;
  const fleet = hullsOf(state, owner);
  const corp = state.corps[owner];
  if (!hull.parts.length) return 'nothingToDo';
  if (!fleet.some(h => h !== hull && !h.foundation && complete(h) &&
      planOf(h).thrusters.some(p => sound(p) && !p.leaving) && corp.bots.some(b => b.home === h.id)))
    return 'scrapLast';
  if (inFight(state, hull) || (!isProtected(state.world, hull) && state.hulls.some(h => h.target?.hull === id)))
    return 'scrapFight';
  if (!isStill(hull)) return 'moving';
  if (state.colony?.people.list.some(p => (p.at.on === 'hull' && p.at.hull === id) ||
      (p.at.on !== 'wreck' && p.berth?.hull === id))) return 'scrapPeople';
  // An operator must choose what to do with a route on another ship.
  if (fleet.some(h => h !== hull && h.automation?.jobs.some(({ plan }) =>
    (plan.kind !== 'industry' && plan.to && 'ship' in plan.to && plan.to.ship === id) ||
    (plan.kind === 'freight' && 'ship' in plan.from && plan.from.ship === id)))) return 'scrapRoute';

  for (const t of corp.transfers) {
    if (t.from !== id && t.to !== id) continue;
    releaseSale(state, corp, t);
    stopTransfer(state, corp, t);
  }
  for (const p of corp.purchases ?? []) if (p.ship === id) {
    p.ship = null;
    if (p.open || p.delivered < p.paid) p.lost = true;
  }
  cancelProduction(state, hull);
  cancelRefit(state, hull);

  // A visiting crew keeps its load. Save its real position before the
  // floor goes away, then find another store with the old hull absent.
  const here = (s?: Spot | null) => s && 'hull' in s && s.hull === id;
  const visitors: Bot[] = [];
  for (const b of corp.bots) {
    if (b.home === id) continue;
    if (here(b.act?.at)) delete b.act;
    if (b.at.on === 'hull' && b.at.hull === id) adrift(state, b, worldOf(state, b));
    if (!here(b.job?.from) && !here(b.job?.to)) continue;
    // Cancelling an order releases uncollected stock only. Depot workers
    // keep flying with their loads, even if the ship disappears mid-trip.
    // An unload still goes to the depot. A pickup must return its labels.
    if (b.depot !== undefined && b.n && b.job) {
      if ('station' in b.job.to) b.job.from = null;
      else bringBack(b, b.job);
      continue;
    }
    halt(state, b);
    b.job = null;
    visitors.push(b);
  }
  // Use the refit accounting, including partially paid rooms, work in a
  // machine, bot loads and remaining charge. No credit or new wreck copy.
  for (const part of hull.parts) {
    record(state, 'removed', hull, part);
    takenApart(state, corp, part);
    part.made.forEach((n, g) => countIn(corp, 'returned', g, n));
    spill(state, partCentre(hull, part), takeApart(state, hull, part));
  }
  remove(state, hull);
  if (state.colony) delete state.colony.people.quarrels[id];
  for (const b of visitors) {
    const due = b.due;
    reroute(state, corp, b);
    b.due = due;
  }
  return null;
}
