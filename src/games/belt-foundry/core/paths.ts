import { distance, type Cell } from '../shared';
import { accessOf, beside, defOf, doorstep, partOf, planOf, sound } from './hull';
import { OUTSIDE, WALK } from './rules';
import type { Hull, Part, State } from './state';

/** Every walkway cell robots can reach on hulls held together by their airlocks. */
export interface Walkways {
  signature: string;
  hulls: Hull[];
  owner: number;
  cells: { hull: Hull; cell: number }[];
  /** Position in `cells` by `nodeKey`. */
  index: Map<number, number>;
  /** Five neighbours for each cell: right, below, left, above, through the airlock. -1 for none. */
  next: Int32Array;
  /** Steps to the nearest cell that touches a part, by `nodeKey` of the part. */
  tables: Map<number, Int32Array>;
  /** The same for the depot, which moves whenever the hulls do. */
  depot: { pose: string; steps: Int32Array; exits: Exit[] } | null;
}
export interface Exit {
  node: number;
  hull: Hull;
  part: Part;
  /** Flight time to the depot, counted in walking steps. */
  steps: number;
}
export const FAR = 1 << 28;
export const nodeKey = (hull: number, cell: number) => hull * 4096 + cell;

const caches = new WeakMap<State, { topology: number; groups: Walkways[] }>();

/** Groups of linked hulls. Any change to a hull or a link moves `state.topology`. */
export function walkwaysOf(state: State): Walkways[] {
  const known = caches.get(state);
  if (known?.topology === state.topology) return known.groups;
  const old = new Map(known?.groups.map((g) => [g.signature, g]));
  const group = new Map<number, Hull[]>(state.hulls.map((h) => [h.id, [h]]));
  for (const { a, b } of state.links) {
    const left = group.get(a.hull)!,
      right = group.get(b.hull)!;
    if (left === right) continue;
    left.push(...right);
    for (const hull of right) group.set(hull.id, left);
  }
  const groups: Walkways[] = [];
  for (const hulls of new Set(group.values())) {
    hulls.sort((a, b) => a.id - b.id);
    const links = state.links.filter((l) => hulls.some((h) => h.id === l.a.hull));
    const signature =
      hulls.map((h) => h.id + '.' + h.revision).join() +
      '|' +
      links.map((l) => [l.a.hull, l.a.part, l.b.hull, l.b.part].join('.')).join();
    const same = old.get(signature);
    groups.push(same?.hulls.every((h, i) => h === hulls[i]) ? same : build(state, hulls, signature));
  }
  groups.sort((a, b) => a.hulls[0].id - b.hulls[0].id);
  caches.set(state, { topology: state.topology, groups });
  return groups;
}
export const walkwaysAt = (state: State, hull: number) =>
  walkwaysOf(state).find((w) => w.hulls.some((h) => h.id === hull));

function build(state: State, hulls: Hull[], signature: string): Walkways {
  const cells = hulls.flatMap((hull) => planOf(hull).walk.map((cell) => ({ hull, cell })));
  const index = new Map(cells.map(({ hull, cell }, i) => [nodeKey(hull.id, cell), i]));
  const next = new Int32Array(cells.length * 5).fill(-1);
  cells.forEach(({ hull, cell }, i) => {
    for (let d = 0; d < 4; d++) {
      const to = beside(cell, d);
      if (to >= 0) next[i * 5 + d] = index.get(nodeKey(hull.id, to)) ?? -1;
    }
  });
  for (const { a, b } of state.links) {
    const from = index.get(nodeKey(a.hull, a.part)),
      to = index.get(nodeKey(b.hull, b.part));
    if (from === undefined || to === undefined) continue;
    next[from * 5 + 4] = to;
    next[to * 5 + 4] = from;
  }
  return { signature, hulls, owner: hulls[0].owner, cells, index, next, tables: new Map(), depot: null };
}

/** Cells a robot can serve a part from. A new hull's first airlock is reached from the airlock it faces. */
export function accessNodes(state: State, ways: Walkways, hull: Hull, part: Part): number[] {
  const nodes = accessOf(hull, part).map((cell) => ways.index.get(nodeKey(hull.id, cell))!);
  if (part.type === 'airlock')
    for (const { a, b } of state.links)
      for (const [here, there] of [
        [a, b],
        [b, a],
      ])
        if (here.hull === hull.id && here.part === part.id) {
          const node = ways.index.get(nodeKey(there.hull, there.part));
          if (node !== undefined) nodes.push(node);
        }
  return nodes;
}

function spread(ways: Walkways, starts: readonly (readonly [node: number, steps: number])[]): Int32Array {
  const steps = new Int32Array(ways.cells.length).fill(FAR);
  // Starts may begin at different distances, so handle them in rings.
  const rings: number[][] = [];
  const reach = (node: number, n: number) => {
    if (steps[node] <= n) return;
    steps[node] = n;
    (rings[n] ??= []).push(node);
  };
  for (const [node, n] of starts) reach(node, n);
  for (let n = 0; n < rings.length; n++)
    for (const node of rings[n] ?? []) {
      if (steps[node] !== n) continue;
      for (let d = 0; d < 5; d++) {
        const to = ways.next[node * 5 + d];
        if (to >= 0) reach(to, n + 1);
      }
    }
  return steps;
}

/** Walking steps from every cell to a part. Shared by everyone heading there. */
export function stepsTo(state: State, ways: Walkways, hull: Hull, part: Part): Int32Array {
  const key = nodeKey(hull.id, part.id);
  let table = ways.tables.get(key);
  if (!table) {
    table = spread(
      ways,
      accessNodes(state, ways, hull, part).map((node) => [node, 0]),
    );
    ways.tables.set(key, table);
  }
  return table;
}

/** Working airlocks close enough to the depot for robots to cross, nearest first. */
export function depotWays(state: State, ways: Walkways): { steps: Int32Array; exits: Exit[] } {
  const pose = ways.hulls.map((h) => h.x + ',' + h.y + ',' + h.heading).join();
  if (ways.depot?.pose === pose) return ways.depot;
  const { depot } = state.world;
  const linked = new Set(
    state.links.flatMap(({ a, b }) => [nodeKey(a.hull, a.part), nodeKey(b.hull, b.part)]),
  );
  const exits: Exit[] = [];
  for (const hull of ways.hulls) {
    const far = distance(hull.x, hull.y, depot.x, depot.y) - planOf(hull).radius;
    if (far > depot.radius + depot.reach) continue;
    for (const part of hull.parts) {
      if (part.type !== 'airlock' || !sound(part) || linked.has(nodeKey(hull.id, part.id))) continue;
      const at = doorstep(hull, part);
      const gap = Math.max(0, distance(at.x, at.y, depot.x, depot.y) - depot.radius);
      if (gap > depot.reach) continue;
      const node = ways.index.get(nodeKey(hull.id, part.id))!;
      exits.push({ node, hull, part, steps: Math.max(1, Math.ceil(gap / OUTSIDE / WALK)) });
    }
  }
  exits.sort((a, b) => a.steps - b.steps || a.node - b.node);
  ways.depot = {
    pose,
    exits,
    steps: spread(
      ways,
      exits.map((e) => [e.node, e.steps]),
    ),
  };
  return ways.depot;
}
/** Working airlocks a robot floating in space can fly to by itself. */
export function doorsNear(state: State, ways: Walkways, { x, y }: Cell): Exit[] {
  const { reach } = state.world.depot;
  const doors: Exit[] = [];
  for (const hull of ways.hulls) {
    if (distance(hull.x, hull.y, x, y) - planOf(hull).radius > reach) continue;
    for (const part of hull.parts) {
      if (part.type !== 'airlock' || !sound(part)) continue;
      const linked = ({ a, b }: State['links'][number]) =>
        [a, b].some((end) => end.hull === hull.id && end.part === part.id);
      const at = doorstep(hull, part);
      const gap = distance(at.x, at.y, x, y);
      if (gap > reach || state.links.some(linked)) continue;
      const node = ways.index.get(nodeKey(hull.id, part.id))!;
      doors.push({ node, hull, part, steps: Math.max(1, Math.ceil(gap / OUTSIDE / WALK)) });
    }
  }
  return doors;
}
export const inReach = (state: State, hull: Hull) => {
  const ways = walkwaysAt(state, hull.id);
  return !!ways && depotWays(state, ways).exits.length > 0;
};

export const nodeOf = (ways: Walkways, hull: number, cell: number) => ways.index.get(nodeKey(hull, cell));

/** Shortest walk between two parts, or `FAR`. */
export function stepsBetween(
  state: State,
  ways: Walkways,
  from: { hull: Hull; part: Part },
  steps: Int32Array,
) {
  let best = FAR;
  for (const node of accessNodes(state, ways, from.hull, from.part)) best = Math.min(best, steps[node]);
  return best;
}
export const spotPart = (state: State, spot: { hull: number; part: number }) => {
  const hull = state.hulls.find((h) => h.id === spot.hull);
  const part = hull && partOf(hull, spot.part);
  return hull && part ? { hull, part } : null;
};
export const touchesAssist = (hull: Hull, part: Part) => {
  const plan = planOf(hull);
  for (const cell of plan.at.keys()) {
    if (plan.at.get(cell) !== part) continue;
    for (let d = 0; d < 4; d++) {
      const other = plan.at.get(beside(cell, d));
      if (other && other !== part && defOf(other).assist && sound(other) && other.on && other.energy > 0)
        return other;
    }
  }
  return null;
};
