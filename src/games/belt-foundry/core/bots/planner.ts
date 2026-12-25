import { MODULES, type ModuleType, type Sector } from '../../shared';
import { BATCHES, KINDS, pour } from '../bag';
import { BASIC, SECTORS, forecast, partsFor, type Outlook } from './forecast';
import type { Mind } from './mind';
import { workBack } from './needs';

/** Everything a growing works might add. The search tries each one at several points of the plan. */
const MENU: readonly ModuleType[] = [
  'smallHold',
  'miner',
  'reactor',
  'quarters',
  'thruster',
  'smallRadar',
  'smallQuarters',
  'manipulator',
  'electronics',
  'metalworks',
  'chemical',
  'largeHold',
  'mechanical',
  'advancedElectronics',
  'systems',
  'largeMetalworks',
  'largeElectronics',
  'largeChemical',
  'largeQuarters',
  'heavyThruster',
  'advancedReactor',
];
const LARGE: Partial<Record<ModuleType, ModuleType>> = {
  metalworks: 'largeMetalworks',
  chemical: 'largeChemical',
  electronics: 'largeElectronics',
  mechanical: 'largeMechanical',
  advancedElectronics: 'largeAdvancedElectronics',
  systems: 'largeSystems',
};
const LONGEST = 9;

/** Adds the first factory of every sector the project still needs and nothing covers. */
export function complete(outlook: Outlook, plan: readonly ModuleType[]): ModuleType[] {
  const bill = [...outlook.project];
  for (const site of outlook.sites) pour(bill, site.missing);
  for (const type of plan) pour(bill, partsFor(type));
  const { batches } = workBack(bill, outlook.stock);
  const covered = new Set<Sector>();
  outlook.means.lines.forEach((n, i) => n && covered.add(SECTORS[i]));
  for (const { type } of outlook.sites) if (MODULES[type].factory) covered.add(MODULES[type].factory!.sector);
  /** Sectors that already have a factory, finished or under way. */
  const works = new Set(covered);
  for (const type of plan) if (MODULES[type].factory) covered.add(MODULES[type].factory!.sector);
  const missing = SECTORS.filter((s) => {
    if (covered.has(s)) return false;
    for (let g = 0; g < KINDS; g++) if (batches[g] && BATCHES[g]!.sector === s) return true;
    return false;
  });
  // The start cargo holds the parts for these, and spending them elsewhere could leave it stuck.
  const first = FIRST.filter((s) => missing.includes(s) || plan.some((t) => t === BASIC[s] && !works.has(s)));
  const rest = plan.filter((type, i) => !first.some((s) => BASIC[s] === type && plan.indexOf(type) === i));
  const later = missing
    .filter((s) => !FIRST.includes(s))
    .sort((a, b) => SECTORS.indexOf(a) - SECTORS.indexOf(b));
  return [...first.map((s) => BASIC[s]), ...rest, ...later.map((s) => BASIC[s])];
}
/** Electronics feed nearly everything, so they come before chemistry. */
const FIRST: readonly Sector[] = ['metalworks', 'electronics', 'chemical', 'mechanical'];

/** One changed copy of the plan. `n` runs through every idea in turn. */
export function variation(plan: readonly ModuleType[], n: number): ModuleType[] | null {
  const edits = plan.length * 3;
  const all = MENU.length * 3 + edits;
  let i = n % all;
  if (i < MENU.length * 3) {
    if (plan.length >= LONGEST) return null;
    const type = MENU[i % MENU.length];
    const at = [0, Math.ceil(plan.length / 2), plan.length][Math.floor(i / MENU.length)];
    return [...plan.slice(0, at), type, ...plan.slice(at)];
  }
  i -= MENU.length * 3;
  const at = Math.floor(i / 3);
  if (i % 3 === 0) return [...plan.slice(0, at), ...plan.slice(at + 1)];
  if (i % 3 === 1) {
    if (at + 1 >= plan.length) return null;
    return [...plan.slice(0, at), plan[at + 1], plan[at], ...plan.slice(at + 2)];
  }
  const large = LARGE[plan[at]];
  return large ? [...plan.slice(0, at), large, ...plan.slice(at + 1)] : null;
}

/** Nobody needs this much of anything, however good a guess makes it look. */
function excessive({ means, sites }: Outlook, plan: readonly ModuleType[]): boolean {
  let { hold, robots, arms, output } = means;
  const lines = [...means.lines];
  for (const type of [...sites.map((s) => s.type), ...plan]) {
    const def = MODULES[type];
    hold += def.hold ?? 0;
    robots += def.robots ?? 0;
    output += def.reactor?.output ?? 0;
    if (def.mining) arms++;
    if (def.factory) lines[SECTORS.indexOf(def.factory.sector)]++;
  }
  if (lines.some((n) => n > 2)) return true;
  return hold > 420 || robots > 28 || arms > 5 || output > 700;
}

/**
 * Improves the plan a little on every look. It keeps the best plan so far and
 * replaces it only for a clear gain, so intentions stay steady but never fixed.
 */
export function think(outlook: Outlook, mind: Mind, tries: number, noise: () => number) {
  mind.plan = complete(outlook, mind.plan);
  let best = forecast(outlook, mind.plan);
  for (let i = 0; i < tries; i++) {
    const other = variation(mind.plan, mind.looks * tries + i);
    if (!other) continue;
    const plan = complete(outlook, other);
    if (excessive(outlook, plan)) continue;
    const next = forecast(outlook, plan, best.late ? undefined : best.finish + 20);
    // A shorter plan is worth having even when it only ties.
    const gain = plan.length < mind.plan.length ? 0 : Math.max(5, best.finish * 0.005);
    if (next.finish * noise() < best.finish - gain) {
      mind.plan = plan;
      best = next;
    }
  }
  mind.finish = Math.round(best.finish);
}
