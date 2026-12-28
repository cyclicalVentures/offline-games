import { MODULES, STEPS, boxOf, cellNumber, cellsOf, frontOf, inspect, isHall, onGrid, type Cell, type ModuleDef, type ModuleType, type Placed, type Rot } from '../../../shared';
import { put } from '../growth';

/**
 * Finds places for rooms that no plan has a place for, on any ship. A room has to touch a corridor that leads to the others, and
 * nothing may stand in front of a drill, a gun, a nozzle or an airlock, of the new rooms or of the old ones. It takes the place that
 * keeps the ship short and round, for the farther out something is, the longer the ship takes to turn.
 */

/** Pieces of corridor that it adds for one room at most. */
const WAY = 4;
/** What a piece of corridor counts for, next to the weight that is farther out because of it. */
const PIECE = 40;
/** What it counts for a drill to be a cell further up or down than the first, or a cell further back. All of them have to reach the rock, and on the side of the airlock they are in the way of the bots that bring the ore. */
const ASIDE = 150;
const BELOW = 3;
const BEHIND = 90;
/** Cells that a drill may stand up or down from the first one, and back from it. Any further out, it turns the ship more than it digs. */
const FAR = 9;
/** Cells beside its corridors that a ship which goes on growing keeps free, how far it goes for that, and what it counts for one less. A room at the end of the only corridor shuts out all that come after it. */
const DOORS = 3;
const FARTHER = 7;
const SHUT = 6000;
/** Cells ahead of a drill, and behind a nozzle, in which nothing of the ship stands. */
const OPEN = 8;

const defOf = (type: ModuleType) => MODULES[type] as ModuleDef;
/** Nozzles point back. Everything else stands as it is, or turned if it is longer than wide and has no front. */
const turnsOf = (type: ModuleType): readonly Rot[] => {
  const { thrust, drill, weapon, w, h } = defOf(type);
  return thrust ? [2] : drill || weapon || w === h ? [0] : [0, 1];
};

interface Ground {
  taken: Set<number>;
  /** Cells on which something else is to stand one day, and cells that somebody needs empty. */
  kept: Set<number>;
  open: Set<number>;
  cx: number;
  cy: number;
  /** Where the front of the first drill is. */
  bow: { x: number; y: number } | null;
}
const numbers = (cells: readonly Cell[]) => cells.map((c) => cellNumber(c.x, c.y));
function groundOf(ship: readonly Placed[], later: readonly Placed[]): Ground {
  const taken = new Set<number>(),
    kept = new Set(later.flatMap((m) => numbers(cellsOf(m)))),
    open = new Set(later.flatMap((m) => numbers(frontOf(m))));
  let mass = 0,
    cx = 0,
    cy = 0,
    bow: Ground['bow'] = null;
  for (const m of ship) {
    for (const c of numbers(cellsOf(m))) taken.add(c);
    for (const c of numbers(ahead(m))) open.add(c);
    const { x, y, w, h } = boxOf(m);
    const weight = defOf(m.type).mass;
    mass += weight;
    cx += (x + w / 2) * weight;
    cy += (y + h / 2) * weight;
    if (defOf(m.type).drill && !bow) bow = { x: x + w, y: y + h / 2 };
  }
  return { taken, kept, open, cx: cx / mass, cy: cy / mass, bow };
}
/** Everything that has to stay empty before a room: what the rules ask for, and some more for drills and nozzles. */
function ahead(m: Placed) {
  const { drill, thrust } = defOf(m.type);
  const cells = frontOf(m);
  if (!drill && !thrust) return cells;
  const { x, y, w, h } = boxOf(m);
  const step = STEPS[m.rot];
  if (step.x) for (let i = 0; i < OPEN; i++) for (let k = 0; k < h; k++) cells.push({ x: step.x > 0 ? x + w + i : x - 1 - i, y: y + k });
  return cells;
}

/** The best place for one more room, with the pieces of corridor that it takes, or null when there is none nearby. It stays away from the places of rooms that may come `later`. */
export function placeFor(ship: readonly Placed[], type: ModuleType, later: readonly Placed[] = [], grows = false): Placed[] | null {
  const { taken, kept, open, cx, cy, bow } = groundOf(ship, later);
  const def = defOf(type);
  const free = (x: number, y: number) => {
    const c = cellNumber(x, y);
    return onGrid(x, y) && !taken.has(c) && !kept.has(c) && !open.has(c);
  };
  const out = (x: number, y: number) => (x - cx) ** 2 + (y - cy) ** 2;
  let best: { room: Placed; way: Cell[] } | null = null,
    least = Infinity;
  /** Free cells beside a list of corridors. */
  const beside = (halls: readonly Cell[]) => halls.flatMap((h) => STEPS.flatMap(({ x, y }) => (free(h.x + x, h.y + y) ? [cellNumber(h.x + x, h.y + y)] : [])));
  const doors = grows ? beside(ship.filter(isHall)) : [];
  const tried = new Map<number, number>();
  const look = (end: Cell, way: Cell[]) => {
    const mine = new Set(way.map((c) => cellNumber(c.x, c.y)));
    const base = way.length * PIECE + way.reduce((sum, c) => sum + out(c.x + 0.5, c.y + 0.5), 0);
    if (base >= least) return;
    for (const rot of turnsOf(type)) {
      const { w, h } = boxOf(put(type, 0, 0, rot));
      for (const step of STEPS) {
        const nx = end.x + step.x,
          ny = end.y + step.y;
        if (!free(nx, ny) || mine.has(cellNumber(nx, ny))) continue;
        for (let k = 0; k < (step.x ? h : w); k++) {
          const x = step.x > 0 ? nx : step.x < 0 ? nx - w + 1 : nx - k,
            y = step.y > 0 ? ny : step.y < 0 ? ny - h + 1 : ny - k;
          const key = cellNumber(x + 8, y + 8) * 4 + rot;
          let cost = base + def.mass * out(x + w / 2, y + h / 2);
          if (def.drill && bow) {
            const down = y + h / 2 - bow.y,
              back = bow.x - x - w;
            if (Math.abs(down) > FAR || back > FAR) continue;
            cost += Math.max(-down, down * BELOW) * ASIDE + Math.max(0, back) * BEHIND;
          }
          if (cost >= least || (tried.get(key) ?? Infinity) <= way.length) continue;
          tried.set(key, way.length);
          const room = put(type, x, y, rot);
          if (!cellsOf(room).every((c) => free(c.x, c.y) && !mine.has(cellNumber(c.x, c.y)))) continue;
          if (numbers(ahead(room)).some((c) => taken.has(c) || kept.has(c) || mine.has(c))) continue;
          if (grows) {
            const gone = new Set([...numbers(cellsOf(room)), ...numbers(ahead(room)), ...mine]);
            const left = new Set([...doors, ...beside(way)].filter((c) => !gone.has(c))).size;
            cost += Math.max(0, DOORS - left) * SHUT;
            if (cost >= least) continue;
          }
          least = cost;
          best = { room, way };
        }
      }
    }
  };
  for (const m of ship) {
    if (!isHall(m)) continue;
    look(m, []);
    for (const step of STEPS) {
      const way: Cell[] = [];
      for (let i = 1; i <= (grows ? FARTHER : WAY); i++) {
        const c = { x: m.x + step.x * i, y: m.y + step.y * i };
        if (!free(c.x, c.y)) break;
        way.push(c);
        look(c, [...way]);
      }
    }
  }
  if (!best) return null;
  const { room, way } = best as { room: Placed; way: Cell[] };
  return [...way.map((c) => put('corridor', c.x, c.y)), room];
}
/** Places for several rooms, one after the other, or null when one of them has none. All of it together is a ship that can be built. */
export function placesFor(ship: readonly Placed[], rooms: readonly ModuleType[], later?: readonly Placed[]): Placed[][] | null {
  const all = [...ship],
    found: Placed[][] = [];
  for (const type of rooms) {
    const more = placeFor(all, type, later);
    if (!more) return null;
    all.push(...more);
    found.push(more);
  }
  return inspect(all).buildable ? found : null;
}
