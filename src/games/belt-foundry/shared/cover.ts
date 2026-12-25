import { toHull, type Cell, type Pose } from './layout';
import { distance } from './math';
import { CELL } from './units';

/** Anything made of solid cells that can lie between two ships. A `RockView` is one, with its pose of the moment. */
export interface Cover extends Pose {
  cells: readonly string[];
  pivot: Cell;
  radius: number;
}
/** Where a line meets something solid: how far along, the point, and the cell of that rock. */
export interface Met {
  far: number;
  at: Cell;
  x: number;
  y: number;
}

/**
 * The first solid cell of a rock on a straight line, or null when the line is
 * clear. Exact to the cell, so a shot goes through a hole that was drilled.
 * The host uses this for every shot. Use it to draw what is behind cover.
 */
export function meets(rock: Cover, from: Cell, to: Cell): Met | null {
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const long = Math.sqrt(dx * dx + dy * dy);
  if (!long) return null;
  const share = Math.max(0, Math.min(1, ((rock.x - from.x) * dx + (rock.y - from.y) * dy) / (long * long)));
  if (distance(from.x + dx * share, from.y + dy * share, rock.x, rock.y) > rock.radius) return null;

  // From here on in cells of the rock's own grid, from one edge of a cell to the next.
  const a = toHull(rock, rock.pivot, from),
    b = toHull(rock, rock.pivot, to);
  const ax = a.x / CELL,
    ay = a.y / CELL;
  const wide = b.x / CELL - ax,
    high = b.y / CELL - ay;
  let x = Math.floor(ax),
    y = Math.floor(ay),
    t = 0;
  let nextX = wide ? ((wide > 0 ? x + 1 : x) - ax) / wide : Infinity,
    nextY = high ? ((high > 0 ? y + 1 : y) - ay) / high : Infinity;
  while (t <= 1) {
    const cell = rock.cells[y]?.[x];
    if (cell !== undefined && cell !== '.')
      return { far: long * t, at: { x: from.x + dx * t, y: from.y + dy * t }, x, y };
    if (nextX < nextY) {
      t = nextX;
      x += wide > 0 ? 1 : -1;
      nextX += 1 / Math.abs(wide);
    } else {
      t = nextY;
      y += high > 0 ? 1 : -1;
      nextY += 1 / Math.abs(high);
    }
  }
  return null;
}
