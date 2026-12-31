import { CELL, cross, distance, toHull, toWorld, type Cell, type ModuleDef } from '../shared';
import { indexOf } from './bag';
import { firstOnLine } from './cover';
import { rockShape } from './physics';
import { goodIn, rockCell, STONE } from './rocks';
import { sightOf } from './sight';
import type { Hull, Part, Rock, State } from './state';

// Journals through 31.62 used the nearest exposed face, with a distance bias for ore.
let nearest = false;
export const replaying62 = () => nearest;
export function withNearest62<T>(play: () => T): T {
  const before = nearest;
  nearest = true;
  try { return play(); } finally { nearest = before; }
}

type Drill = NonNullable<ModuleDef['drill']>;
type Ray = { id: number; cell: number; at: Cell; priority: number; far: number; minimum: number };

/** The ore that a job for the nearest deposit is after right now, or -1. The
 * pilot stops at that ore and the drills cut it first. Others would fill the hold. */
export function wantedOre(hull: Hull) {
  const job = hull.automation?.jobs.find(j => j.active && j.movement?.leg === 'mine')?.plan;
  return job?.kind === 'mine' && job.region === null ? indexOf[job.ore] : -1;
}

/**
 * Aim at cell centres. The cost of a ray is the work to remove every solid
 * cell along it, including its destination. Crew scales all times equally.
 * Only the first contact becomes a job. A new hole can change the next ray.
 */
export function orePath(
  state: State, hull: Hull, near: Rock[], from: Cell, drill: Drill, target: number | null,
  mayCut: (hull: Hull, rock: Rock) => boolean, faces: (dx: number, dy: number, far: number) => boolean,
): Part['dig'] {
  if (!near.length) return null;
  const sight = sightOf(state, hull);
  const reach = drill.range + CELL / 2;
  const rays: Ray[] = [];
  const wanted = wantedOre(hull);
  // Keep hidden and protected bodies as cover. Order simultaneous contacts by ID.
  const bodies = near.sort((a, b) => a.id - b.id).map(rock => {
    const { x, y, heading, pivot } = rock;
    const { radius, solid, rim } = rockShape(rock);
    const visible = distance(x, y, hull.x, hull.y) <= sight + radius ||
      state.corps[hull.owner].finds.some(f => f.live && f.rock === rock.id);
    const allowed = visible && mayCut(hull, rock);
    if (allowed) {
      const ordered = rock.id === target;
      const rich = ordered ? 4 : target === null && rock.kind === 'wreck' ? 2 : 1;
      const add = (cx: number, cy: number, good: number) => {
        const ore = good >= 0;
        const at = toWorld(rock, pivot, { x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL });
        const dx = at.x - from.x, dy = at.y - from.y;
        const far = Math.sqrt(dx * dx + dy * dy);
        if (far > reach || (far >= 1.2 * CELL && !faces(dx, dy, far))) return;
        rays.push({ id: rock.id, cell: rockCell(cx, cy), at, far,
          priority: ore ? ordered && good === wanted ? 5 : rich : ordered ? 3 : 0, minimum: ore ? drill.ore : drill.rock });
      };
      // Search only the square around the bit, even on a very large rock.
      const local = toHull(rock, pivot, from);
      const left = Math.max(0, Math.floor((local.x - reach) / CELL));
      const right = Math.floor((local.x + reach) / CELL);
      const bottom = Math.min(rock.rows.length - 1, Math.floor((local.y + reach) / CELL));
      for (let cy = Math.max(0, Math.floor((local.y - reach) / CELL)); cy <= bottom; cy++) {
        const row = rock.rows[cy];
        for (let cx = left; cx <= right && cx < row.length; cx++)
          if (goodIn(row.charCodeAt(cx)) >= 0) add(cx, cy, goodIn(row.charCodeAt(cx)));
      }
      // Only a bare face can be a cleanup target. Interior rock is charged on the way to ore.
      for (const c of rim) {
        const cx = Math.floor(c.x / CELL), cy = Math.floor(c.y / CELL);
        if (rock.rows[cy][cx] === STONE) add(cx, cy, -1);
      }
    }
    return { box: { x, y, heading, pivot, radius }, solid, allowed, rock };
  });

  // Most exposed veins need one trace. Once a ray ties a previous cost it
  // cannot win the distance, rock ID and cell tie-breaks below.
  rays.sort((a, b) => b.priority - a.priority || a.far - b.far || a.id - b.id || a.cell - b.cell);
  let winner: Ray | undefined, least = Infinity;
  search: for (const ray of rays) {
    if (winner && (ray.priority < winner.priority || least === ray.minimum)) break;
    let ticks = 0;
    for (const { box, solid, allowed, rock } of bodies) {
      const blocked = cross(box, (x, y) => {
        if (!solid(x, y)) return false;
        if (!allowed) return true;
        ticks += goodIn(rock.rows[y].charCodeAt(x)) >= 0 ? drill.ore : drill.rock;
        return ticks >= least;
      }, from, ray.at);
      if (blocked) continue search;
    }
    winner = ray;
    least = ticks || ray.minimum; // An overlapping bit can be at the centre itself.
  }
  if (!winner) return null;
  const hit = firstOnLine(near, from, winner.at);
  const own = winner.priority === 5 && { wanted: true as const };
  return hit?.rock ? { rock: hit.rock.id, cell: rockCell(hit.x, hit.y), done: 0, ...own }
    : { rock: winner.id, cell: winner.cell, done: 0, ...own };
}
