import {
  CELL,
  GRID_MAX,
  GRID_MIN,
  MODULES,
  PROJECT,
  cellsOf,
  frontOf,
  inspect,
  isProject,
  type Cell,
  type ModuleType,
  type OwnShipView,
  type Placed,
  type ProjectSpec,
  type Rot,
} from '../../shared';
import { mineFrom } from '../places';

const SIZE = GRID_MAX - GRID_MIN + 1;
const at = (x: number, y: number) => (y - GRID_MIN) * SIZE + x - GRID_MIN;
const inside = (x: number, y: number) => x >= GRID_MIN && y >= GRID_MIN && x <= GRID_MAX && y <= GRID_MAX;
/** Longest walkway to add for one module. */
const REACH = 5;
const FAR = 99;
/** How many of the best places get the full check, and how many may fail it for lack of room for the project. */
const CHECKED = 30,
  CRAMPED = 6;
/** Rocks measure two to four cells from the middle to the edge, large wrecks up to seven. */
const ROCKS = [2, 3, 4.2, 7].map((n) => n * CELL);
const reachable = (parts: readonly Placed[], pivot: Cell) => {
  const arms = parts.filter((p) => MODULES[p.type].mining);
  // With a cell left over it works for the sizes in between as well.
  return Math.min(...ROCKS.map((radius) => mineFrom({ parts, pivot }, arms, radius, CELL).reached));
};

/** What robots will carry to and from a module, so it can sit close to that. */
const PULLS: Partial<Record<ModuleType, { energy: number; goods: number }>> = {
  miner: { energy: 1, goods: 1 },
  smallThruster: { energy: 0.8, goods: 0 },
  thruster: { energy: 0.8, goods: 0 },
  heavyThruster: { energy: 0.8, goods: 0 },
  manipulator: { energy: 0.3, goods: 2 },
  smallRadar: { energy: 0.3, goods: 0 },
  lightCannon: { energy: 0.3, goods: 0.6 },
  heavyCannon: { energy: 0.3, goods: 0.6 },
  interceptor: { energy: 0.3, goods: 0.6 },
  lightBeam: { energy: 1, goods: 0 },
  lightShield: { energy: 1, goods: 0 },
};

/** Calls back with each neighbour on the grid. */
function around(cell: number, visit: (next: number) => void) {
  const x = cell % SIZE;
  if (x < SIZE - 1) visit(cell + 1);
  if (cell + SIZE < SIZE * SIZE) visit(cell + SIZE);
  if (x > 0) visit(cell - 1);
  if (cell >= SIZE) visit(cell - SIZE);
}

/** A hull drawn on its grid. */
interface Deck {
  /** 0 free, 1 taken, 2 must stay empty for a nozzle, an arm or an airlock. */
  use: Uint8Array;
  walk: number[];
  /** Steps along walkways to the nearest reactor, hold and factory. */
  energy: Uint8Array;
  goods: Uint8Array;
  works: Uint8Array;
}
function deckOf(parts: readonly Placed[]): Deck {
  const use = new Uint8Array(SIZE * SIZE);
  const walk: number[] = [];
  const floor = new Uint8Array(SIZE * SIZE);
  for (const part of parts) {
    const def = MODULES[part.type];
    for (const c of cellsOf(part)) {
      const cell = at(c.x, c.y);
      use[cell] = 1;
      if (def.walk) {
        walk.push(cell);
        floor[cell] = 1;
      }
    }
  }
  for (const part of parts)
    if (MODULES[part.type].open)
      for (const c of frontOf(part)) if (inside(c.x, c.y) && !use[at(c.x, c.y)]) use[at(c.x, c.y)] = 2;
  const spread = (matches: (type: ModuleType) => boolean) => {
    const steps = new Uint8Array(SIZE * SIZE).fill(FAR);
    const queue: number[] = [];
    const reach = (cell: number, n: number) => {
      if (!floor[cell] || steps[cell] <= n) return;
      steps[cell] = n;
      queue.push(cell);
    };
    for (const part of parts)
      if (matches(part.type)) for (const c of cellsOf(part)) around(at(c.x, c.y), (next) => reach(next, 0));
    for (const cell of queue) around(cell, (next) => reach(next, steps[cell] + 1));
    return steps;
  };
  walk.sort((a, b) => a - b);
  return {
    use,
    walk,
    energy: spread((t) => !!MODULES[t].reactor),
    goods: spread((t) => !!MODULES[t].hold),
    works: spread((t) => !!MODULES[t].factory),
  };
}

interface Spot {
  score: number;
  cell: number;
  x: number;
  y: number;
  rot: Rot;
}

/**
 * Finds a place for a module on a hull, with any walkway it needs. Prefers a
 * short walk to energy and cargo, little extra corridor and a compact ship,
 * and always leaves room for the rest of the project. Null when nothing fits.
 */
export function fit(
  ship: Pick<OwnShipView, 'modules' | 'pivot'>,
  type: ModuleType,
  project: ProjectSpec,
  /** The most corridors it may add. */
  walk = REACH,
): Placed[] | null {
  const parts = Object.values(ship.modules).map(({ type, x, y, rot }): Placed => ({ type, x, y, rot }));
  /** Project modules that still need a place after this one. */
  const later = PROJECT.filter((t) => t !== type && !parts.some((p) => p.type === t));
  let cramped = 0;
  const search = (arms: boolean) =>
    find(
      parts,
      ship.pivot,
      type,
      project,
      { grow: !isProject(type) || later.length > 0, arms, walk },
      (grown) => {
        let hull = grown;
        for (const [i, next] of later.entries()) {
          const rules = { grow: i < later.length - 1, arms: false, walk: REACH };
          const modules = find(hull, ship.pivot, next, project, rules, () => true);
          if (!modules) return ++cramped >= CRAMPED ? null : false;
          hull = [...hull, ...modules];
        }
        return true;
      },
    );
  // The project comes before everything else, so at the end it may cost an arm.
  return search(true) ?? (isProject(type) ? search(false) : null);
}

/** Whether a way to keep growing has to stay open, and every arm has to go on reaching its rock. */
interface Rules {
  grow: boolean;
  arms: boolean;
  /** Corridors it may add at most. */
  walk: number;
}
/** The best place for one module. `accept` has the last word, and ends the search with null. */
function find(
  parts: readonly Placed[],
  pivot: Cell,
  type: ModuleType,
  project: ProjectSpec,
  rules: Rules,
  accept: (grown: Placed[]) => boolean | null,
): Placed[] | null {
  const deck = deckOf(parts);
  const { use } = deck;
  // Free cells a new corridor could reach, with the way back to the walkway.
  const steps = new Uint8Array(SIZE * SIZE).fill(FAR);
  const back = new Int32Array(SIZE * SIZE).fill(-1);
  const root = new Int32Array(SIZE * SIZE).fill(-1);
  const queue = [...deck.walk];
  const pull = PULLS[type] ?? { energy: 1, goods: 1.5 };
  const from = (cell: number) =>
    Math.min(24, deck.energy[cell]) * pull.energy + Math.min(24, deck.goods[cell]) * pull.goods;
  for (const cell of queue) {
    steps[cell] = 0;
    root[cell] = cell;
  }
  for (const cell of queue) {
    if (steps[cell] >= rules.walk) continue;
    around(cell, (next) => {
      const near = steps[cell] + 1;
      if (use[next] || steps[next] < near) return;
      if (steps[next] === near && from(root[next]) <= from(root[cell])) return;
      if (steps[next] === FAR) queue.push(next);
      steps[next] = near;
      back[next] = cell;
      root[next] = root[cell];
    });
  }

  const def = MODULES[type];
  const px = pivot.x / CELL,
    py = pivot.y / CELL;
  const rots: Rot[] = def.thrust ? [2] : def.mining || def.weapon || def.w === def.h ? [0] : [0, 1];
  const spots: Spot[] = [];
  for (const cell of queue) {
    const cx = (cell % SIZE) + GRID_MIN,
      cy = Math.floor(cell / SIZE) + GRID_MIN;
    const path = steps[cell];
    const base = path * 1.2 + from(root[cell]) + path * (pull.energy + pull.goods);
    const works = Math.min(24, deck.works[root[cell]] + path);
    for (const rot of rots) {
      const w = rot % 2 ? def.h : def.w,
        h = rot % 2 ? def.w : def.h;
      for (let side = 0; side < 4; side++)
        for (let slide = side % 2 ? w - 1 : h - 1; slide >= 0; slide--) {
          const x = side === 0 ? cx + 1 : side === 2 ? cx - w : cx - slide;
          const y = side === 1 ? cy + 1 : side === 3 ? cy - h : cy - slide;
          if (x < GRID_MIN || y < GRID_MIN || x + w - 1 > GRID_MAX || y + h - 1 > GRID_MAX) continue;
          let clear = true;
          for (let i = 0; i < w && clear; i++)
            for (let j = 0; j < h && clear; j++) clear = !use[at(x + i, y + j)];
          if (!clear) continue;
          const mx = x + w / 2 - px,
            my = y + h / 2 - py;
          let score = base + Math.sqrt(mx * mx + my * my) * 0.8;
          if (def.reactor || def.hold) score += works * 1.2;
          // Arms and engines belong on the outside, facing the way the ship flies.
          if (def.mining) score -= mx * 0.8;
          if (def.thrust) score += mx * 0.5;
          spots.push({ score, cell, x, y, rot });
        }
    }
  }
  spots.sort((a, b) => a.score - b.score || a.cell - b.cell || a.x - b.x || a.y - b.y || a.rot - b.rot);
  const before = inspect(parts, project).issues.length;
  const arms = rules.arms ? reachable(parts, pivot) + (def.mining ? 1 : 0) : 0;
  let tried = 0;
  for (const spot of spots) {
    if (tried++ >= CHECKED) break;
    const module: Placed = { type, x: spot.x, y: spot.y, rot: spot.rot };
    const body = new Set(cellsOf(module).map((c) => at(c.x, c.y)));
    const front = def.open ? frontOf(module) : [];
    if (front.some((c) => !inside(c.x, c.y) || use[at(c.x, c.y)] === 1)) continue;
    const ahead = new Set(front.map((c) => at(c.x, c.y)));
    // Lay the corridor back to the ship, unless the module would sit on it.
    const path: number[] = [];
    for (let step = spot.cell; steps[step] > 0; step = back[step]) path.unshift(step);
    if (path.some((c) => body.has(c) || ahead.has(c))) continue;
    if (rules.grow && !canGrow(deck, body, ahead, path)) continue;
    const modules = [
      ...path.map((c): Placed => ({
        type: 'corridor',
        x: (c % SIZE) + GRID_MIN,
        y: Math.floor(c / SIZE) + GRID_MIN,
        rot: 0,
      })),
      module,
    ];
    const grown = [...parts, ...modules];
    const layout = inspect(grown, project);
    if (!layout.buildable || layout.issues.length > before) continue;
    // Never build so far out that a mining arm can no longer reach its rock.
    if (arms && reachable(grown, pivot) < arms) continue;
    const verdict = accept(grown);
    if (verdict === null) return null;
    if (verdict) return modules;
  }
  return null;
}

/** True while some walkway can still be led out into open space. */
function canGrow(deck: Deck, body: ReadonlySet<number>, front: ReadonlySet<number>, path: readonly number[]) {
  const way = new Set(path);
  const free = (cell: number) => !deck.use[cell] && !body.has(cell) && !front.has(cell) && !way.has(cell);
  const seen = new Set<number>();
  const queue: number[] = [];
  const visit = (next: number) => {
    if (seen.has(next) || !free(next)) return;
    seen.add(next);
    queue.push(next);
  };
  for (const cell of deck.walk) around(cell, visit);
  for (const cell of path) around(cell, visit);
  // More free cells than any gap inside a hull has means it leads outside.
  for (let i = 0; i < queue.length && queue.length < 90; i++) around(queue[i], visit);
  return queue.length >= 90;
}
