import { BUNK_SPOTS, SLOT_SPOTS, cellNumber, cellOf, spotIn, type Cell } from '../shared';
import { SIZE, beside, cellNumbers, defOf, planOf, type Plan } from './hull';
import type { Hull, Part } from './state';

/** No way to walk. */
export const FAR = 9999;

/**
 * Steps from every cell of a hull to a part. Bots walk through rooms and stop
 * in machines, because nothing leads out of those on the other side. A solid
 * part is served from the floor in front of its hatch.
 */
export function walkTo(hull: Hull, part: Part): Int16Array {
  const plan = planOf(hull);
  const known = plan.walks.get(part.id);
  if (known) return known;
  const steps = new Int16Array(SIZE * SIZE).fill(FAR);
  const queue: number[] = [];
  const reach = (cell: number, n: number) => {
    if (steps[cell] <= n) return;
    steps[cell] = n;
    queue.push(cell);
  };
  if (defOf(part).floor) for (const cell of cellNumbers(part)) reach(cell, 0);
  else for (const door of plan.doors) if (door.b === part) reach(door.from, 0);
  const { links } = floorOf(plan);
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    const here = plan.at.get(cell)!;
    // The way leads into a machine but not on from there.
    if (here !== part && defOf(here).floor === 'machine') {
      for (let d = 0; d < 4; d++) {
        const to = beside(cell, d);
        if (plan.at.get(to) === here) reach(to, steps[cell] + 1);
      }
      continue;
    }
    for (const to of links.get(cell) ?? []) reach(to, steps[cell] + 1);
  }
  plan.walks.set(part.id, steps);
  return steps;
}

interface Floor {
  /** Cells next to each other that a bot can step between. */
  links: Map<number, number[]>;
}
const floors = new WeakMap<Plan, Floor>();
function floorOf(plan: Plan): Floor {
  const known = floors.get(plan);
  if (known) return known;
  const links = new Map<number, number[]>();
  const join = (a: number, b: number) => {
    const list = links.get(a);
    if (list) list.push(b);
    else links.set(a, [b]);
  };
  for (const [cell, part] of plan.at) {
    if (!defOf(part).floor) continue;
    for (let d = 0; d < 4; d++) {
      const to = beside(cell, d);
      if (plan.at.get(to) === part) join(cell, to);
    }
  }
  for (const { from, to, kind } of plan.doors)
    if (kind !== 'hatch') {
      join(from, to);
      join(to, from);
    }
  const floor = { links };
  floors.set(plan, floor);
  return floor;
}

export const cellAt = ({ x, y }: Cell) => cellNumber(Math.floor(x), Math.floor(y));

/** Cells from one to a part, first and last included. Null when there is no way. */
export function wayTo(hull: Hull, from: number, part: Part): number[] | null {
  const steps = walkTo(hull, part);
  if (steps[from] >= FAR) return null;
  const { links } = floorOf(planOf(hull));
  const way = [from];
  for (let cell = from; steps[cell] > 0;) {
    const next = (links.get(cell) ?? []).find((to) => steps[to] === steps[cell] - 1);
    if (next === undefined) return null;
    way.push(next);
    cell = next;
  }
  return way;
}
/** Steps between two parts of one hull. */
export function stepsBetween(hull: Hull, from: Part, to: Part): number {
  const steps = walkTo(hull, to);
  let best = FAR;
  if (defOf(from).floor) {
    for (const cell of cellNumbers(from)) best = Math.min(best, steps[cell]);
    return best;
  }
  for (const door of planOf(hull).doors) if (door.b === from) best = Math.min(best, steps[door.from]);
  return best;
}
/** A floor cell of the part, or in front of a solid one. */
export function footOf(hull: Hull, part: Part): number | null {
  if (defOf(part).floor) return cellNumbers(part)[0];
  return planOf(hull).doors.find((d) => d.b === part)?.from ?? null;
}
/** True where a bot can stand. */
export const isFloor = (hull: Hull, cell: number) => {
  const part = planOf(hull).at.get(cell);
  return !!part && !!defOf(part).floor;
};

const round = (n: number) => Math.round(n * 100) / 100;
/** The points a bot follows along a way, ending on an exact spot when there is one. */
export function trail(way: readonly number[], end: Cell | null): [number, number][] {
  const points = way.map((cell): [number, number] => {
    const { x, y } = cellOf(cell);
    return [x + 0.5, y + 0.5];
  });
  if (end) {
    const [x, y] = points[points.length - 1];
    // The last step goes straight to the spot, unless that is in another cell of the same room.
    if (points.length > 1 && Math.abs(x - end.x) <= 0.5 && Math.abs(y - end.y) <= 0.5) points.pop();
    // Across a large room it takes a step for about every cell.
    const hops = Math.ceil(Math.sqrt((end.x - x) ** 2 + (end.y - y) ** 2) / 1.3);
    for (let i = 1; i < hops; i++)
      points.push([x + ((end.x - x) * i) / hops, y + ((end.y - y) * i) / hops].map(round) as [number, number]);
    points.push([round(end.x), round(end.y)]);
  }
  return points;
}
export const postSpot = (part: Part, post: number) => spotIn(part, defOf(part).posts![post]);
export const slotSpot = (part: Part, slot: number) => spotIn(part, SLOT_SPOTS[slot % SLOT_SPOTS.length]);
export const bunkSpot = (part: Part, bunk: number) => spotIn(part, BUNK_SPOTS[bunk % BUNK_SPOTS.length]);

/** The floor cell closest to a cell, for parts no door leads to, such as armor plating. */
export function floorNear(hull: Hull, cells: readonly number[]): Part | null {
  const plan = planOf(hull);
  let best: Part | null = null,
    near = Infinity;
  const spots = cells.map(cellOf);
  for (const [cell, part] of plan.at) {
    if (defOf(part).floor !== 'room') continue;
    const { x, y } = cellOf(cell);
    for (const s of spots) {
      const far = Math.abs(s.x - x) + Math.abs(s.y - y);
      if (far < near || (far === near && best && part.id < best.id)) {
        near = far;
        best = part;
      }
    }
  }
  return best;
}
