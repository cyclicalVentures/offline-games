import {
  GOODS,
  bomOf,
  centreOf,
  distance,
  inspect,
  isProject,
  toWorld,
  type Command,
  type ModuleDef,
  type ModuleType,
} from '../../shared';
import { bag, indexOf, pour, total, type Bag } from '../bag';
import { fit } from './fit';
import { hold, waits, type Mind } from './mind';
import { placeOf, type Fitted, type Survey } from './survey';

/** Without one of each a ship gets nowhere. Next to it the smallest module that would do. */
const VITAL: readonly { is: (def: ModuleDef) => boolean; type: ModuleType }[] = [
  { is: (def) => def.group === 'core' && !!def.sight, type: 'cabin' },
  { is: (def) => !!def.reactor, type: 'reactor' },
  { is: (def) => !!def.thrust, type: 'smallThruster' },
];
/** Ticks its crew and its factories get to solve it by themselves, and between two orders. */
const PATIENCE = 150;
/** Most units an arm may have to dig before it gets to what is missing. */
const DIG = 20;
/** Free room it wants in its holds, and the most it throws out at once. */
const ROOM = 6;

const works = ({ module }: Fitted) => module.built && module.status !== 'broken';

/**
 * Gets a ship going again that lost its only command module, reactor or
 * thruster. The crew puts that back by itself once the parts are aboard, so it
 * finds them: where an arm already reaches, or in modules it can do without.
 * Null when nothing of the kind is missing. Otherwise also says what the crew
 * still needs for it, so that nothing else uses that up.
 */
export function revive(s: Survey, mind: Mind): { commands: Command[]; missing: Bag } | null {
  const kind = VITAL.find(({ is }) => !s.parts.some((p) => is(p.def) && works(p)));
  if (!kind) {
    delete mind.wait.vital;
    return null;
  }
  const plain = (): Command[] => {
    const modules = fit(s.ship, kind.type, s.view.project);
    return modules ? [{ type: 'build', ship: s.id, modules }] : [];
  };
  // Robots also bring what an arm has just dug up, and what one of them has in its hands. What
  // they have been promised from a hold is most likely for this.
  const ready = bag(s.ship.cargo.stock);
  for (const { module, def } of s.parts) if (module.output && !def.hold) pour(ready, bag(module.output));
  for (const { carrying } of Object.values(s.ship.workers))
    if (carrying && 'good' in carrying) ready[indexOf[carrying.good]] += carrying.n;
  // The one that takes the least to finish or to mend.
  const [lost] = s.parts
    .filter(({ module, def }) => kind.is(def) && module.status !== 'removing')
    .map(({ id, module }) => {
      const missing = bag(module.site?.missing);
      return { id, module, missing, lacks: missing.map((n, g) => Math.max(0, n - ready[g])) };
    })
    .sort((a, b) => total(a.lacks) - total(b.lacks));
  if (!(lost as unknown)) return { commands: plain(), missing: bag(bomOf(kind.type, s.view.project)) };
  const { missing, lacks } = lost;
  const commands: Command[] = [];
  const answer = { commands, missing };
  if (!('vital' in mind.wait)) hold(mind, 'vital', s.tick + PATIENCE);
  if (!total(lacks) || waits(mind, 'vital', s.tick)) return answer;
  if (s.parts.some(({ module }) => module.status === 'removing')) return answer;
  hold(mind, 'vital', s.tick + PATIENCE);

  if (s.space < ROOM) {
    // Everything it throws out floats beside the ship, where it can pick it up again later.
    const spare = s.loose.map((n, g) => (missing[g] ? 0 : n));
    const g = spare.indexOf(Math.max(...spare));
    if (spare[g])
      commands.push({ type: 'jettison', ship: s.id, stock: { [GOODS[g]]: Math.min(spare[g], ROOM) } });
  }
  const find = inReach(s, lacks);
  if (find !== null) {
    if (s.ship.mining !== find) commands.push({ type: 'mine', ship: s.id, deposit: find, queue: false });
    return answer;
  }
  // Taking things apart is no use when none of them has one of the parts.
  if (lacks.some((n, g) => n && !expendable(s, bag({ [GOODS[g]]: n })))) {
    // Something simpler may do instead. What is there already helps with that.
    const give = lost.module.built ? 'remove' : 'cancelBuild';
    if (lost.module.type !== kind.type)
      commands.push({ type: give, ship: s.id, modules: [lost.id] }, ...plain());
    return answer;
  }
  const spare = expendable(s, lacks);
  if (spare) commands.push({ type: 'remove', ship: s.id, modules: [spare.id] });
  return answer;
}

/** A wreck or loose cargo in sight with something that is missing, close enough for an arm that stays where it is. */
function inReach(s: Survey, lacks: Bag): number | null {
  const arms = s.parts
    .filter((p) => p.def.mining && works(p))
    .map(({ module, def }) => ({
      ...toWorld(s.ship, s.ship.pivot, centreOf(module)),
      range: def.mining!.range,
    }));
  for (const [id, deposit] of Object.entries(s.view.deposits)) {
    // What it only remembers may be gone.
    if (!deposit.live) continue;
    const { x, y } = placeOf(deposit, s.tick);
    if (!arms.some((arm) => distance(arm.x, arm.y, x, y) - deposit.radius <= arm.range)) continue;
    const stock = bag(deposit.stock);
    // An arm takes what there is most of first.
    const before = (g: number) => stock.reduce((sum, n) => sum + Math.max(0, n - stock[g]), 0);
    if (lacks.some((n, g) => n && stock[g] && before(g) <= DIG)) return Number(id);
  }
  return null;
}

/** The module it misses least among those with something it needs now. All of its parts come back. */
export function expendable(s: Survey, lacks: Bag): Fitted | null {
  const others = (p: Fitted) => s.parts.filter((q) => q !== p && q.module.type === p.module.type && works(q));
  const rank = (p: Fitted): number => {
    const { def, module } = p;
    if (def.group === 'structure') return def.walk ? Infinity : 0;
    if (def.robots) return Infinity;
    if (VITAL.some(({ is }) => is(def))) return others(p).length ? 5 : Infinity;
    // What a hold carries has to fit into the others.
    if (def.hold) return s.space >= def.hold ? 3 : Infinity;
    if (def.group === 'combat') return 1;
    if (def.assist || def.capacitor || def.group === 'sensors') return 2;
    if (isProject(module.type)) return 6;
    return others(p).length ? 3 : 4;
  };
  const options = s.parts.flatMap((p) => {
    if (!p.module.built || rank(p) === Infinity) return [];
    const parts = bag(bomOf(p.module.type, s.view.project));
    const helps = lacks.reduce((sum, n, g) => sum + Math.min(n, parts[g]), 0);
    return helps ? [{ p, rank: rank(p), helps, size: total(parts) }] : [];
  });
  options.sort((a, b) => a.rank - b.rank || b.helps - a.helps || a.size - b.size || a.p.id - b.p.id);
  const whole = (p: Fitted) => {
    const rest = s.parts.filter((q) => q !== p).map((q) => q.module);
    return !inspect(rest, s.view.project).issues.some((i) => i.code === 'detached');
  };
  return options.find(({ p }) => whole(p))?.p ?? null;
}
