import {
  CELL,
  MAX_NAME,
  bomOf,
  cosine,
  headingTo,
  pieces,
  pivotOf,
  sine,
  toWorld,
  type Cell,
} from '../shared';
import { BATCHES, bag, pour, total } from './bag';
import { newFactory, settle } from './crew';
import { remove, spill } from './debris';
import {
  asPlaced,
  cellNumbers,
  changed,
  defOf,
  hullsOf,
  isCommand,
  numberOf,
  partCentre,
  sound,
  working,
} from './hull';
import { newHull, newPart } from './match';
import { notify } from './notices';
import { MAX_SHIPS } from './rules';
import type { Hull, Part, Spot, State } from './state';

/** Units a part has shed at its present strength. Half of them are gone just before it breaks. */
function shed(all: number, part: Part): number {
  const { integrity } = defOf(part);
  return Math.floor((all * (integrity - part.hp)) / (2 * integrity));
}

/**
 * Takes strength from a part. The materials it sheds float away at `at` in
 * whole units, however many blows it takes. Without strength it breaks.
 */
export function hurt(state: State, hull: Hull, part: Part, damage: number, at: Cell) {
  const worked = sound(part);
  part.hp = Math.max(0, part.hp - damage);
  if (!part.hp) {
    shatter(state, hull, part, at);
    return;
  }
  const all = total(bag(bomOf(part.type, state.project)));
  const loose = bag();
  for (let n = total(part.made) - all + shed(all, part); n > 0; n--) {
    // Whatever it has most of goes first.
    const good = part.made.indexOf(Math.max(...part.made));
    part.made[good]--;
    loose[good]++;
  }
  spill(state, 'debris', at, loose);
  if (worked && !sound(part)) changed(state, hull);
}

/** Everything in a part comes loose. What it was made of is a wreck to mine, what it held floats free. */
function release(state: State, hull: Hull, part: Part, at: Cell) {
  spill(state, 'wreck', at, part.made);
  const loose = bag();
  for (const bin of [part.hold, part.input, part.output]) if (bin) pour(loose, bin);
  if (part.factory?.left) pour(loose, BATCHES[part.factory.good!]!.inputs, part.factory.runs);
  spill(state, 'debris', at, loose);
  state.ledger.energyLost += part.energy;
  for (const worker of state.corps[hull.owner].workers)
    if (worker.home === hull.id && worker.bed === part.id) worker.home = worker.bed = 0;
}

function shatter(state: State, hull: Hull, part: Part, at: Cell) {
  release(state, hull, part, at);
  const place = hull.parts.indexOf(part);
  if (part.phase === 'built') {
    // Its plan stays, so the crew puts it back as soon as the parts are aboard.
    const plan = newPart(asPlaced(part));
    plan.priority = part.priority;
    if (part.factory) plan.factory = { ...newFactory(), good: part.factory.good, limit: part.factory.limit };
    hull.parts[place] = plan;
  } else hull.parts.splice(place, 1);
  const here = (end: { hull: number; part: number }) => end.hull === hull.id && end.part === part.id;
  state.links = state.links.filter((l) => !here(l.a) && !here(l.b));
  changed(state, hull);
  if (defOf(part).group !== 'structure')
    notify(state, hull.owner, { code: 'moduleLost', urgent: true, ship: numberOf(hull), module: part.id });
  breakUp(state, hull);
}

/** Parts that lost touch with the rest go their own way. */
function breakUp(state: State, hull: Hull) {
  const solid = hull.parts.filter((p) => p.phase !== 'planned');
  if (!solid.length) {
    lose(state, hull);
    return;
  }
  const groups = pieces(solid).map((group) => group.map((i) => solid[i]));
  // The piece that can still fly keeps the name, the orders and the plans.
  const rank = (parts: Part[]) =>
    parts.length + (parts.some((p) => isCommand(p) && working(p)) ? hull.parts.length : 0);
  groups.sort((a, b) => rank(b) - rank(a));
  for (const parts of groups.slice(1)) partWith(state, hull, parts);
  const plans = hull.parts.filter((p) => p.phase === 'planned');
  if (!plans.length) return;
  const [rest] = pieces(hull.parts)
    .map((group) => group.map((i) => hull.parts[i]))
    .filter((group) => group.includes(groups[0][0]));
  const loose = plans.filter((p) => !rest.includes(p));
  if (!loose.length) return;
  for (const part of loose) release(state, hull, part, partCentre(hull, part));
  hull.parts = hull.parts.filter((p) => !loose.includes(p));
  changed(state, hull);
}

/** A piece with anything working in it is a hull of its own. Bare structure is only a wreck. */
function partWith(state: State, hull: Hull, parts: Part[]) {
  const corp = state.corps[hull.owner];
  const cells = new Set(parts.flatMap(cellNumbers));
  hull.parts = hull.parts.filter((p) => !parts.includes(p));
  if (parts.every((p) => defOf(p).group === 'structure') || hullsOf(state, hull.owner).length >= MAX_SHIPS) {
    for (const part of parts) release(state, hull, part, partCentre(hull, part));
    changed(state, hull);
    return;
  }
  const piece = newHull(corp, hull.name.slice(0, MAX_NAME - 6) + ' piece', []);
  piece.parts = parts;
  piece.pivot = pivotOf(parts);
  const at = toWorld(hull, hull.pivot, piece.pivot);
  const away = headingTo(at.x - hull.x, at.y - hull.y);
  Object.assign(piece, {
    x: Math.round(at.x),
    y: Math.round(at.y),
    heading: hull.heading,
    vx: Math.round(hull.vx + cosine(away) * CELL),
    vy: Math.round(hull.vy + sine(away) * CELL),
    building: false,
    preset: hull.preset,
    priorities: { ...hull.priorities },
    stance: hull.stance,
  });
  state.hulls.push(piece);
  const moved = (of: number, cell: number) => of === hull.id && cells.has(cell);
  for (const { a, b } of state.links)
    for (const end of [a, b]) if (moved(end.hull, end.part)) end.hull = piece.id;
  for (const worker of corp.workers) {
    const here = moved(worker.hull, worker.cell),
      there = moved(worker.toHull, worker.toCell);
    if (here) worker.hull = piece.id;
    if (there) worker.toHull = piece.id;
    if (here !== there) stay(worker);
    if (moved(worker.home, worker.bed)) worker.home = piece.id;
    for (const spot of [worker.door, worker.job?.from, worker.job?.to] as (Spot | null | undefined)[])
      if (spot && spot !== 'depot' && moved(spot.hull, spot.part)) spot.hull = piece.id;
  }
  changed(state, hull);
  changed(state, piece);
}
/** The way ahead is gone, so a robot stays on the cell it was leaving. */
function stay(worker: State['corps'][number]['workers'][number]) {
  worker.step = 0;
  worker.toHull = worker.hull;
  worker.toCell = worker.cell;
}

/** Nothing solid is left. The robots float free and look for another way in. */
function lose(state: State, hull: Hull) {
  const corp = state.corps[hull.owner];
  for (const part of hull.parts) release(state, hull, part, partCentre(hull, part));
  for (const worker of corp.workers) {
    if (worker.toHull === hull.id) stay(worker);
    if (worker.hull === hull.id) settle(state, worker);
  }
  for (const key of Object.keys(corp.waits))
    if (key.slice(0, key.search(/[a-z]/)) === String(hull.id)) delete corp.waits[key];
  remove(state, hull);
  notify(state, hull.owner, { code: 'shipLost', urgent: true, ship: numberOf(hull) });
}
