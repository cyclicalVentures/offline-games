import { CARRY, CELL, TICK_RATE, distance, isProject, tieredFabs, toWorld } from '../shared';
import { BATCHES, bag, batchTicks, cycleTicks, pour, total, type Bag } from './bag';
import { looseWreck, replaying59 } from './salvage';
import { firstOnLine } from './cover';
import { drillOrder } from './drill-attack';
import { orePath, replaying62 } from './ore-path';
import { building } from './build-jobs';
import { cargoOf, defOf, hullOf, muzzle, planOf, sip, working } from './hull';
import { notify } from './notices';
import { rockShape } from './physics';
import { cut, goodIn, nearestCell, rockCell, rockOf } from './rocks';
import { BATCHES_KEPT, DRILL_ARC, LINGER, PILES_KEPT } from './rules';
import { crewOf, manned, operating, staffed } from './staff';
import type { Fab, Hull, Part, Rock, State } from './state';
import { accepts } from './store';
import { countIn } from './tally';
import { recordGoods, recordPower } from './throughput';

export function runIndustry(state: State) {
  for (const hull of state.hulls) {
    const plan = planOf(hull);
    for (const part of plan.reactors) {
      const { output, store } = defOf(part).reactor!;
      if (!manned(state, part)) continue;
      const n = Math.min(output / TICK_RATE, store - part.energy);
      part.energy += n;
      state.ledger.energyMade += n;
      recordPower(state, hull, 'made', n);
    }
    // What runs all the time as long as someone is there.
    for (const part of plan.powered) {
      const { energy, sight, gyro } = defOf(part);
      if ((sight || gyro || isProject(part.type) || (part.type === 'automationCore' && !part.leaving)) &&
        operating(state, part)) sip(state, hull, part, energy!.use);
    }
    for (const part of plan.fabs) runFab(state, hull, part);
    // Ordinary drills cut nearby rocks even with an empty route. Stop
    // cutting while a full miner waits, without changing the user's switch.
    // A job for the nearest deposits rests them until its crew is back with the
    // last of its ore. Otherwise there would always be another load to fetch.
    const waiting = !hull.route.length && hull.automation?.jobs.some(j => !j.paused && (j.movement?.waitingPickup ||
      (j.active && j.plan.kind === 'mine' && j.plan.region === null)));
    // One tool cannot mine and cut a ship in the same tick.
    const attacking = drillOrder(state, hull);
    for (const part of plan.drills) {
      if (waiting || attacking) part.dig = null;
      else runDrill(state, hull, part);
    }
    hull.used[Math.floor((state.tick + 1) / 10) % 10] =
      (state.tick + 1) % 10 ? hull.used[Math.floor((state.tick + 1) / 10) % 10] : 0;
  }
}

/** Units of a good that count towards a fabricator's limit: on the ship, in bots' hands and in every running batch. */
export function haveOf(state: State, hull: Hull, good: number): number {
  let n = cargoOf(hull)[good];
  for (const { output, fab } of planOf(hull).fabs) {
    n += output![good];
    if (fab!.left && fab!.good === good) n += fab!.yields ?? BATCHES[good]!.output;
  }
  for (const bot of crewOf(state, hull)) {
    const { job } = bot;
    if (bot.good !== good || !bot.n || !job) continue;
    // On its way out of the ship, or into a machine, it is spent already.
    if (job.task === 'store' || job.task === 'collect' || job.task === 'sort') n += bot.n;
  }
  return n;
}
export const underLimit = (state: State, hull: Hull, part: Part) => {
  const { good, limit } = part.fab!;
  return good !== null && (limit === null || haveOf(state, hull, good) < limit);
};
export const hasInputs = (part: Part) => {
  const batch = BATCHES[part.fab!.good ?? -1];
  return !!batch && batch.inputs.every((n, g) => part.input![g] >= n);
};
export const hasSpace = (part: Part) => {
  const good = part.fab!.good;
  return good !== null && total(part.output!) + BATCHES[good]!.output <= BATCHES_KEPT * BATCHES[good]!.output;
};

export const canStartBatch = (state: State, hull: Hull, part: Part) =>
  hasInputs(part) && hasSpace(part) && underLimit(state, hull, part);

function runFab(state: State, hull: Hull, part: Part) {
  const fab = part.fab!;
  if (!(state.tick % 100)) {
    fab.recent.push(0);
    fab.recent.shift();
  }
  if (fab.until) {
    if (state.tick < fab.until) return;
    delete fab.until;
  }
  if (!working(part) || fab.queue?.paused || fab.work?.paused) return;
  const batch = BATCHES[fab.good ?? -1];
  if (!batch) return;
  if (!fab.left) {
    // Keep idle polling staggered. An operating room with more inputs can start the very next tick.
    if ((state.tick + part.id) % 3 && (!tieredFabs() || !operating(state, part))) return;
    if (!canStartBatch(state, hull, part)) return;
    // Worth having operators for, even before they are there.
    part.busy = state.tick + LINGER;
    if (!operating(state, part)) return;
    fab.left = cycleTicks(batchTicks(batch, defOf(part).fab!.tier), fab.half);
    batch.inputs.forEach((n, g) => (part.input![g] -= n));
  }
  if (!operating(state, part)) return;
  part.busy = state.tick + LINGER;
  sip(state, hull, part, defOf(part).energy!.use);
  if (--fab.left) return;
  // Polymer on III takes 17.5 ticks. A completed pair takes exactly 35, even across a save.
  if (fab.half) delete fab.half;
  else if (!Number.isInteger(batchTicks(batch, defOf(part).fab!.tier))) fab.half = true;
  const made = fab.yields ?? batch.output;
  if (fab.work?.ship === hull.id) {
    const order = hull.production?.orders.find(o => o.id === fab.work!.order);
    if (order?.good === batch.good) order.made += made;
  }
  if (fab.queue && !fab.queue.waiting) fab.queue.made++;
  const job = building(part) && hullOf(state, fab.work!.ship)?.construction;
  if (job) job.made++;
  part.output![batch.good] += made;
  fab.recent[fab.recent.length - 1] += made;
  // A cancelled batch returns its inputs. Record both sides only at completion.
  const inputs = insideBatch(fab);
  pour(state.ledger.consumed, inputs);
  inputs.forEach((n, g) => n && recordGoods(state, hull, 'used', g, n, part.id));
  recordGoods(state, hull, 'made', batch.good, made, part.id);
  delete fab.inside;
  delete fab.yields;
  state.ledger.produced[batch.good] += made;
  countIn(state.corps[hull.owner], 'made', batch.good, made);
}
/** What went into the running batch. */
const insideBatch = ({ good, inside }: Fab) => inside ?? BATCHES[good!]!.inputs;
/** Stops a running batch and puts its ingredients back in the bin. */
export function cancelBatch(part: Part) {
  const fab = part.fab;
  if (!fab?.left) return;
  pour(part.input!, insideBatch(fab));
  fab.left = 0;
  delete fab.inside;
  delete fab.yields;
}
/** Everything loose inside a part, a running batch included. */
export function insideOf(part: Part, into: Bag = bag()): Bag {
  if (part.store) for (const stack of part.store) if (stack) into[stack[0]] += stack[1];
  if (part.input) pour(into, part.input);
  if (part.output) pour(into, part.output);
  if (part.fab?.left) pour(into, insideBatch(part.fab));
  return into;
}

const takes = (hull: Hull, good: number) => planOf(hull).stores.some((part) => accepts(part, good));
/**
 * Loads that float close to a hull and that its storage rooms would take, and the
 * first good among them. What every room turns away does not count: no bot will ever
 * fetch it, so waiting for that would be for good.
 */
export function backlog(state: State, hull: Hull): { loads: number; good: number } {
  const reach = planOf(hull).radius + 24 * CELL;
  let loads = 0,
    good = -1;
  for (const pile of state.piles) {
    if (distance(pile.x, pile.y, hull.x, hull.y) >= reach || !takes(hull, pile.good)) continue;
    loads += Math.ceil(pile.n / CARRY);
    if (good < 0) good = pile.good;
  }
  return { loads, good };
}
/** True when the drill could reach something, whether or not it works right now. */
export function runDrill(state: State, hull: Hull, part: Part) {
  const def = defOf(part);
  const { range, rock: slow, ore: slower } = def.drill!;
  const crew = def.posts!.length;
  if (!working(part)) {
    part.dig = null;
    return;
  }
  const from = muzzle(hull, part);
  let rock = part.dig && rockOf(state, part.dig.rock);
  if (part.dig && !(rock && mayCut(hull, rock) && stillThere(part, from))) {
    // Work already done on a cell counts if the ship only drifted a little.
    part.dig = null;
    rock = undefined;
  }
  // An explicit order supersedes incidental cutting as soon as the
  // requested face is in the drill arc. Keep work on intervening cells.
  const order = hull.route[0];
  if (!replaying59() && part.dig && order?.kind === 'mine' && part.dig.rock !== order.target &&
      (state.tick + part.id) % 4 === 0) {
    const next = findCell(state, hull, part);
    if (next?.rock === order.target) {
      part.dig = next;
      rock = rockOf(state, next.rock);
    }
  }
  if (!part.dig) {
    if ((state.tick + part.id) % 4) return;
    part.dig = findCell(state, hull, part);
    if (!part.dig) return;
    rock = rockOf(state, part.dig.rock);
  }
  part.busy = state.tick + LINGER;
  if (!operating(state, part) || !rock) return;
  if ((state.tick + part.id) % 10 === 0 && backlog(state, hull).loads >= PILES_KEPT) {
    part.timer = 10;
  }
  if (part.timer) {
    part.timer--;
    return;
  }
  // Every bot at its posts does its share of the work, and that takes its share of the energy.
  const hands = staffed(state, part);
  sip(state, hull, part, (def.energy!.use * hands) / crew);
  const { cell } = part.dig;
  const good = goodIn(rock.rows[Math.floor(cell / 64)].charCodeAt(cell % 64));
  part.dig.done += hands;
  const over = part.dig.done - (good >= 0 ? slower : slow) * crew;
  if (over < 0) return;
  part.dig = null;
  // Include ore released when a small fragment crumbles. Salvage is separate.
  cut(state, rock, cell, from, (g) => !takes(hull, g),
    rock.ship ? undefined : (g, n) => recordGoods(state, hull, 'mined', g, n));
  part.dig = findCell(state, hull, part);
  if (part.dig) part.dig.done = over;
  if (!part.dig)
    notify(state, hull.owner, { code: 'rockEmpty', urgent: false, ship: hull.id, module: part.id }, 600);

  function stillThere(part: Part, from: { x: number; y: number }) {
    const { rock: id, cell } = part.dig!;
    const target = rockOf(state, id)!;
    const x = cell % 64,
      y = Math.floor(cell / 64);
    const letter = target.rows[y]?.[x];
    if (letter === undefined || letter === '.') return false;
    // A moving wreck can enter the path during a long cut. Check again
    // before the final stroke, without re-ranking a partly worked face.
    const finishing = !replaying62() && !replaying59() &&
      part.dig!.done >= ((goodIn(letter.charCodeAt(0)) >= 0 ? slower : slow) - 1) * crew;
    if (!finishing && (state.tick + part.id) % 5) return true;
    const at = toWorld(target, target.pivot, { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL });
    if (distance(from.x, from.y, at.x, at.y) > range + 2 * CELL) return false;
    if (!finishing) return true;
    const first = firstOnLine(state.rocks, from, at);
    return !first || first.rock === target;
  }
}
function findCell(state: State, hull: Hull, part: Part): Part['dig'] {
  const { range } = defOf(part).drill!;
  const from = muzzle(hull, part);
  const faces = drillArc(hull, part, from);
  let best: { rock: Rock; cell: number } | null = null,
    least = Infinity;
  const near: Rock[] = [];
  const order = hull.route[0];
  const target = !replaying59() && order?.kind === 'mine' ? order.target : null;
  let priority = -1;
  for (const rock of state.rocks) {
    const reach = range + rockShape(rock).radius + CELL;
    if (Math.abs(rock.x - from.x) > reach || Math.abs(rock.y - from.y) > reach) continue;
    if (replaying59() && !mayCut(hull, rock)) continue;
    near.push(rock);
  }
  if (!replaying62() && !replaying59())
    return orePath(state, hull, near, from, defOf(part).drill!, target, mayCut, faces);

  // Earlier journals choose a nearby exposed face, even with ore in reach.
  for (const rock of near) {
    if (!mayCut(hull, rock)) continue;
    const found = nearestCell(
      rock,
      from,
      range,
      (dx, dy, far) => far < 1.2 * CELL || faces(dx, dy, far),
    );
    if (!found) continue;
    // Give a direct order first choice. With no order, take exposed
    // salvage first. Keep the normal distance score within each group.
    const bare = rock.rows[Math.floor(found.cell / 64)][found.cell % 64] === '#';
    const rank = rock.id === target ? 2 : !replaying59() && !bare && rock.kind === 'wreck' && target === null ? 1 : 0;
    if (rank > priority || (rank === priority && found.far < least)) {
      priority = rank;
      least = found.far;
      best = { rock, cell: found.cell };
    }
  }
  if (!best) return null;
  // It cuts what it meets first on the way there, so it never gets at anything behind something else.
  const { rock, cell } = best as { rock: Rock; cell: number };
  const at = toWorld(rock, rock.pivot, { x: ((cell % 64) + 0.5) * CELL, y: (Math.floor(cell / 64) + 0.5) * CELL });
  const first = firstOnLine(near, from, at);
  // Protected wrecks are still solid. Never reach through one.
  if (first?.rock && !mayCut(hull, first.rock)) return null;
  return first?.rock ? { rock: first.rock.id, cell: rockCell(first.x, first.y), done: 0 } : { rock: rock.id, cell, done: 0 };
}
/** Drills cut whatever is near, except for a wreck that somebody can take over: that only when they were sent to it. */
function mayCut({ route: [now] }: Hull, rock: Rock) {
  if (now?.kind === 'mine' && now.target === rock.id) return true;
  if (replaying59() || rock.kind !== 'wreck') return !rock.ship;
  return looseWreck(rock);
}
// Both tasks use the same forward cone. Only mining also picks cells touching the bit.
export function drillArc(hull: Hull, part: Part, from: { x: number; y: number }) {
  const { x: bx, y: by } = toWorld(hull, hull.pivot, behind(part));
  const fx = (from.x - bx) / CELL,
    fy = (from.y - by) / CELL;
  return (dx: number, dy: number, far: number) => (dx * fx + dy * fy) / far >= DRILL_ARC;
}
/** One cell back from the middle of a part's front edge, in hull points. */
function behind(part: Part) {
  const { w, h } = defOf(part);
  const flip = part.rot % 2;
  const cx = part.x + (flip ? h : w) / 2,
    cy = part.y + (flip ? w : h) / 2;
  const step = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ][part.rot];
  return { x: (cx + step[0] * (w / 2 - 1)) * CELL, y: (cy + step[1] * (w / 2 - 1)) * CELL };
}
/** Drills with a rock in front of them. */
export const digging = (hull: Hull) => planOf(hull).drills.some((d) => d.dig);
