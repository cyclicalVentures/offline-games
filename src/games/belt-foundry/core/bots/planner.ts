import { MODULES, type ModuleType, type Sector } from '../../shared';
import { BATCHES, KINDS, pour } from '../bag';
import { BASIC, SECTORS, forecast, partsFor, type Outlook } from './forecast';
import { waits, type Mind } from './mind';
import { workBack } from './needs';
import type { Style } from './styles';
import { trace } from './trace';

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
  // The first factory of a kind is always a basic one. A large one can follow.
  for (const type of plan) {
    const sector = MODULES[type].factory?.sector;
    if (sector && BASIC[sector] === type) covered.add(sector);
  }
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
export function variation(plan: readonly ModuleType[], n: number, menu = MENU): ModuleType[] | null {
  const edits = plan.length * 3;
  const all = menu.length * 3 + edits;
  let i = n % all;
  if (i < menu.length * 3) {
    if (plan.length >= LONGEST) return null;
    const type = menu[i % menu.length];
    const at = [0, Math.ceil(plan.length / 2), plan.length][Math.floor(i / menu.length)];
    return [...plan.slice(0, at), type, ...plan.slice(at)];
  }
  i -= menu.length * 3;
  const at = Math.floor(i / 3);
  if (i % 3 === 0) return [...plan.slice(0, at), ...plan.slice(at + 1)];
  if (i % 3 === 1) {
    if (at + 1 >= plan.length) return null;
    return [...plan.slice(0, at), plan[at + 1], plan[at], ...plan.slice(at + 2)];
  }
  const large = LARGE[plan[at]];
  return large ? [...plan.slice(0, at), large, ...plan.slice(at + 1)] : null;
}

/** True when something in the plan found no place on the ship lately. */
const homeless = (mind: Mind, plan: readonly ModuleType[], tick: number) =>
  plan.some((type) => waits(mind, 'room' + type, tick));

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

/** Seconds of delay a plan is worth for the modules in it that the company likes. */
function pleasure(plan: readonly ModuleType[], likes: Style['likes']): number {
  let sum = 0;
  for (const [type, [count, seconds]] of Object.entries(likes))
    sum += Math.min(count, plan.filter((t) => t === type).length) * seconds;
  return sum;
}

/**
 * Improves the plan a little on every look. It keeps the best plan so far and
 * replaces it only for a clear gain, so intentions stay steady but never fixed.
 */
export function think(
  outlook: Outlook,
  mind: Mind,
  tick: number,
  tries: number,
  /** How far it misjudges a plan. One is right. */
  guess: (plan: readonly ModuleType[]) => number,
  likes: Style['likes'] = {},
) {
  const before = mind.plan.join();
  mind.plan = mind.plan.filter((type) => !homeless(mind, [type], tick));
  const menu = [...MENU, ...(Object.keys(likes) as ModuleType[]).filter((t) => !MENU.includes(t))];
  mind.plan = complete(outlook, mind.plan);
  let best = forecast(outlook, mind.plan),
    joy = pleasure(mind.plan, likes),
    cost = best.finish * guess(mind.plan) - joy;
  const options: { name: string; score: number }[] = [];
  for (let i = 0; i < tries; i++) {
    const other = variation(mind.plan, mind.looks * tries + i, menu);
    if (!other) continue;
    const plan = complete(outlook, other);
    if (excessive(outlook, plan) || homeless(mind, plan, tick)) continue;
    const more = pleasure(plan, likes) - joy;
    const next = forecast(outlook, plan, best.late ? undefined : best.finish + 20 + Math.max(0, more));
    // A shorter plan is worth having even when it only ties.
    const gain = plan.length < mind.plan.length ? 0 : Math.max(5, best.finish * 0.005);
    if (trace.listen) options.push({ name: plan.join(' ') || 'nothing more', score: more - next.finish });
    const price = next.finish * guess(plan) - more - joy;
    if (price < cost - gain) {
      mind.plan = plan;
      best = next;
      joy += more;
      cost = price;
    }
  }
  mind.finish = Math.round(best.finish);
  return { options, choice: mind.plan.join() === before ? null : mind.plan.join(' ') };
}
