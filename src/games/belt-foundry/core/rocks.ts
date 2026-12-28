import { CARRY, CELL, GOODS, TURN, cosine, distance, sine, toHull, toWorld, type Cell } from '../shared';
import { KINDS, bag, total, type Bag } from './bag';
import { rockShape } from './physics';
import { below, between, roll, type Streams } from './random';
import { crack, divide } from './relics';
import { PILES } from './rules';
import type { Body, Pile, Relic, Rock, State } from './state';

export const EMPTY = '.',
  STONE = '#';
const FIRST = 97;
export const letterOf = (good: number) => String.fromCharCode(FIRST + good);
/** The good in a cell, or -1 for bare rock and nothing. */
export const goodIn = (code: number) => (code >= FIRST ? code - FIRST : -1);
/** One number for a cell of a rock's own grid. */
export const rockCell = (x: number, y: number) => y * 64 + x;
export const unitsIn = (rock: Rock, cell: number) => rock.odd[cell] ?? CARRY;

/** Every unit of ore still in a rock. */
export function oreIn({ rows, odd }: Pick<Rock, 'rows' | 'odd'>, into: Bag = bag()): Bag {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const good = goodIn(row.charCodeAt(x));
      if (good >= 0) into[good] += odd[rockCell(x, y)] ?? CARRY;
    }
  });
  return into;
}
export const oresIn = (rock: Rock) => {
  const ore = oreIn(rock);
  return GOODS.flatMap((_, g) => (ore[g] ? [g] : []));
};

/** Cuts off empty rows and columns. Returns how far the corner moved. */
function trim(grid: string[][]): { rows: string[]; dx: number; dy: number } {
  const full = (row: string[]) => row.some((c) => c !== EMPTY);
  const top = grid.findIndex(full);
  let bottom = grid.length - 1;
  while (bottom > top && !full(grid[bottom])) bottom--;
  const kept = grid.slice(top, bottom + 1);
  const wide = Math.max(...kept.map((r) => r.length));
  let left = 0,
    right = wide - 1;
  const used = (x: number) => kept.some((r) => (r[x] ?? EMPTY) !== EMPTY);
  while (left < right && !used(left)) left++;
  while (right > left && !used(right)) right--;
  return {
    rows: kept.map((r) => Array.from({ length: right - left + 1 }, (_, i) => r[left + i] ?? EMPTY).join('')),
    dx: left,
    dy: top,
  };
}
/** The point a new rock is held by: the middle of its solid cells. It stays there when cells go. */
function middleOf(rows: readonly string[]): Cell {
  let n = 0,
    sx = 0,
    sy = 0;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++)
      if (row[x] !== EMPTY) {
        n++;
        sx += x + 0.5;
        sy += y + 0.5;
      }
  });
  return { x: Math.round((sx / n) * CELL), y: Math.round((sy / n) * CELL) };
}
const bare = (id: number, kind: Rock['kind'], x: number, y: number, rows: string[]): Rock => ({
  id,
  kind,
  x: Math.round(x),
  y: Math.round(y),
  heading: 0,
  vx: 0,
  vy: 0,
  spin: 0,
  moved: 0,
  pivot: middleOf(rows),
  rows,
  odd: {},
  revision: 1,
});

/**
 * An irregular rock with ore grown in veins, not sprinkled evenly. Bare rock `shell` cells thick lies
 * around all of it, on every side, so a rock with a shell is larger and not poorer.
 */
export function makeAsteroid(
  streams: Streams,
  stream: string,
  id: number,
  x: number,
  y: number,
  radius: number,
  share: number,
  ore: Partial<Record<string, number>>,
  shell = 0,
): Rock {
  const size = (Math.ceil(radius * 1.35) + shell) * 2 + 1;
  const mid = size / 2;
  // A few waves around the edge make every outline its own.
  const waves = [2, 3, 5].map((n) => {
    const high = between(streams, stream, 0.05, 0.16);
    const at = below(streams, stream, TURN);
    return { n, high, cos: cosine(at), sin: sine(at) };
  });
  const grid: string[][] = [];
  // Where ore may lie.
  const cells: Cell[] = [];
  const core = new Set<number>();
  for (let gy = 0; gy < size; gy++) {
    const row: string[] = [];
    for (let gx = 0; gx < size; gx++) {
      const dx = gx + 0.5 - mid,
        dy = gy + 0.5 - mid;
      const far = Math.sqrt(dx * dx + dy * dy);
      let edge = radius;
      if (far > 0.5) {
        // cos(n·angle) from the unit vector, by repeated turning, so no trigonometry is needed.
        const ux = dx / far,
          uy = dy / far;
        for (const { n, high, cos, sin } of waves) {
          let c = 1,
            s = 0;
          for (let i = 0; i < n; i++) {
            const next = c * ux - s * uy;
            s = s * ux + c * uy;
            c = next;
          }
          edge += radius * high * (c * cos + s * sin);
        }
      }
      const inside = far <= edge;
      row.push(inside ? STONE : EMPTY);
      if (inside) {
        cells.push({ x: gx, y: gy });
        core.add(rockCell(gx, gy));
      }
    }
    grid.push(row);
  }
  for (let dy = -shell; dy <= shell; dy++)
    for (let dx = -shell; dx <= shell; dx++) {
      if (dx * dx + dy * dy > (shell + 0.5) ** 2) continue;
      for (const { x, y } of cells) if (grid[y + dy]?.[x + dx] === EMPTY) grid[y + dy][x + dx] = STONE;
    }
  const kinds = Object.entries(ore) as [string, number][];
  const weight = kinds.reduce((sum, [, w]) => sum + w, 0);
  let left = Math.round(cells.length * share);
  for (const [good, w] of kinds) {
    let n = Math.max(1, Math.round((cells.length * share * w) / weight));
    n = Math.min(n, left);
    left -= n;
    const letter = letterOf(GOODS.indexOf(good as (typeof GOODS)[number]));
    while (n > 0) {
      const seed = cells[below(streams, stream, cells.length)];
      const vein = [seed];
      let grow = Math.min(n, 3 + below(streams, stream, 6));
      for (let i = 0; i < vein.length && grow > 0; i++) {
        const c = vein[i];
        if (grid[c.y]?.[c.x] === STONE) {
          grid[c.y][c.x] = letter;
          grow--;
          n--;
        }
        for (const [sx, sy] of [[1, 0], [0, 1], [-1, 0], [0, -1]])
          if (core.has(rockCell(c.x + sx, c.y + sy)) && grid[c.y + sy][c.x + sx] === STONE && roll(streams, stream) < 0.7 && vein.length < 40)
            vein.push({ x: c.x + sx, y: c.y + sy });
      }
    }
  }
  const rock = bare(id, 'asteroid', x, y, trim(grid).rows);
  rock.heading = below(streams, stream, TURN);
  return rock;
}

/** Scrap in the shape of the hull cells it used to be. Goods go into those cells, the rest is bare metal. */
export function makeWreck(
  id: number,
  cells: readonly { x: number; y: number; stock: Bag }[],
  pose: Body,
  pivot: Cell,
  ship?: Omit<Relic, 'dx' | 'dy'>,
): Rock {
  const left = Math.min(...cells.map((c) => c.x)),
    top = Math.min(...cells.map((c) => c.y));
  const wide = Math.max(...cells.map((c) => c.x)) - left + 1,
    high = Math.max(...cells.map((c) => c.y)) - top + 1;
  const grid = Array.from({ length: high }, () => Array<string>(wide).fill(EMPTY));
  const odd: Rock['odd'] = {};
  for (const { x, y, stock } of cells) {
    const good = stock.findIndex((n) => n > 0);
    grid[y - top][x - left] = good < 0 ? STONE : letterOf(good);
    if (good >= 0 && stock[good] !== CARRY) odd[rockCell(x - left, y - top)] = stock[good];
  }
  const rows = grid.map((r) => r.join(''));
  const middle = middleOf(rows);
  const at = toWorld(pose, pivot, { x: middle.x + left * CELL, y: middle.y + top * CELL });
  const rock = bare(id, 'wreck', at.x, at.y, rows);
  rock.odd = odd;
  rock.heading = pose.heading;
  rock.vx = pose.vx;
  rock.vy = pose.vy;
  rock.spin = pose.spin;
  rock.moved = pose.moved;
  if (ship) rock.ship = { ...ship, dx: left, dy: top };
  return rock;
}
/** Spreads materials over cells, one kind to a cell. What finds no cell comes back as `rest`. */
export function spread(cells: readonly Cell[], stock: Bag) {
  const loads: Bag[] = [];
  const kinds = stock.flatMap((n, g) => (n ? [g] : []));
  // Every kind gets a cell, then the largest shares are split while there are cells left.
  const parts = kinds.map((good) => ({ good, n: stock[good], cells: 1 }));
  for (let spare = cells.length - parts.length; spare > 0 && parts.length; spare--) {
    const most = parts.reduce((a, b) => (b.n / b.cells > a.n / a.cells ? b : a));
    if (most.n / most.cells <= CARRY) break;
    most.cells++;
  }
  for (const { good, n, cells: count } of parts)
    for (let i = 0; i < count; i++) {
      const load = bag();
      load[good] = Math.floor(n / count) + (i < n % count ? 1 : 0);
      loads.push(load);
    }
  const rest = bag();
  for (const load of loads.slice(cells.length)) load.forEach((n, g) => (rest[g] += n));
  return { cells: cells.map(({ x, y }, i) => ({ x, y, stock: loads[i] ?? bag() })), rest };
}

/** Leaves goods floating. Every pile is at most a few loads, so that several bots can share the work. */
export function spill(state: State, at: Cell, stock: Bag, drift: Cell = at, wide = 1.5 * CELL) {
  for (let good = 0; good < KINDS; good++) {
    let left = stock[good];
    while (left > 0) {
      const n = Math.min(left, left > CARRY * 8 ? CARRY * 4 : CARRY);
      left -= n;
      drop(state, good, n, at, {
        x: drift.x + between(state.streams, 'loose', -wide, wide),
        y: drift.y + between(state.streams, 'loose', -wide, wide),
      });
    }
  }
}
/** Leaves one load floating. `heap` puts it with others of its kind close by, which keeps the list short. */
export function drop(state: State, good: number, n: number, from: Cell, to: Cell, heap = false) {
  if (n <= 0) return;
  if (heap || state.piles.length >= PILES.crowded) {
    const near = state.piles.find((p) => p.good === good && distance(p.x, p.y, to.x, to.y) < PILES.near);
    if (near) {
      near.n += n;
      return;
    }
  }
  if (state.piles.length >= PILES.most) joinClosest(state);
  const far = distance(from.x, from.y, to.x, to.y);
  state.piles.push({
    id: state.nextPile++,
    good,
    n,
    x: Math.round(to.x),
    y: Math.round(to.y),
    from: { x: Math.round(from.x), y: Math.round(from.y) },
    start: state.tick,
    end: state.tick + Math.max(5, Math.min(30, Math.round((far / CELL) * 4))),
  });
}

/** Makes one pile out of the two of a kind that lie closest to each other. */
function joinClosest(state: State) {
  const { piles } = state;
  let least = Infinity,
    stays: Pile | null = null,
    goes: Pile | null = null;
  for (let i = 0; i < piles.length; i++)
    for (let j = i + 1; j < piles.length; j++) {
      if (piles[i].good !== piles[j].good) continue;
      const x = piles[i].x - piles[j].x,
        y = piles[i].y - piles[j].y;
      const far = x * x + y * y;
      if (far < least) {
        least = far;
        stays = piles[i];
        goes = piles[j];
      }
    }
  if (!stays || !goes) return;
  stays.n += goes.n;
  state.piles = piles.filter((p) => p !== goes);
}

/**
 * Takes one cell out of a rock. Ore floats free towards `pull`, and into heaps where `unwanted` says so. What no longer
 * hangs together becomes separate rocks, and crumbs of a few cells fall to dust.
 */
export function cut(
  state: State,
  rock: Rock,
  cell: number,
  pull: Cell,
  unwanted: (good: number) => boolean = () => false,
  mined?: (good: number, units: number) => void,
): { good: number; n: number } | null {
  const x = cell % 64,
    y = Math.floor(cell / 64);
  const good = goodIn(rock.rows[y].charCodeAt(x));
  const n = good >= 0 ? unitsIn(rock, cell) : 0;
  if (good >= 0) {
    loosen(state, rock, x, y, good, n, pull, unwanted(good));
    mined?.(good, n);
  }
  clear(rock, x, y);
  crack(state, rock, { x, y });
  breakApart(state, rock, pull, unwanted, mined);
  return good >= 0 ? { good, n } : null;
}
function clear(rock: Rock, x: number, y: number) {
  const row = rock.rows[y];
  // The rows are shared with views, so they are replaced and never edited.
  rock.rows = rock.rows.map((r, i) => (i === y ? row.slice(0, x) + EMPTY + row.slice(x + 1) : r));
  delete rock.odd[rockCell(x, y)];
  rock.revision++;
}
function loosen(state: State, rock: Rock, x: number, y: number, good: number, n: number, pull: Cell, heap: boolean) {
  const from = toWorld(rock, rock.pivot, { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL });
  const far = Math.max(1, distance(from.x, from.y, pull.x, pull.y));
  const go = Math.min(far * 0.6, between(state.streams, 'loose', 2.5, 5) * CELL);
  const side = between(state.streams, 'loose', -2, 2) * CELL;
  const ux = (pull.x - from.x) / far,
    uy = (pull.y - from.y) / far;
  drop(state, good, n, from, { x: from.x + ux * go - uy * side, y: from.y + uy * go + ux * side }, heap);
}

/** Fewer cells than this do not stay together. */
const CRUMBS = 5;
function breakApart(state: State, rock: Rock, pull: Cell, unwanted: (good: number) => boolean,
  mined?: (good: number, units: number) => void) {
  const { rows } = rock;
  const group = rows.map((row) => Array<number>(row.length).fill(-1));
  const groups: Cell[][] = [];
  for (let y = 0; y < rows.length; y++)
    for (let x = 0; x < rows[y].length; x++) {
      if (rows[y][x] === EMPTY || group[y][x] >= 0) continue;
      const cells = [{ x, y }];
      group[y][x] = groups.length;
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        for (const [sx, sy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
          const nx = c.x + sx,
            ny = c.y + sy;
          if (group[ny]?.[nx] !== -1 || rows[ny][nx] === EMPTY) continue;
          group[ny][nx] = groups.length;
          cells.push({ x: nx, y: ny });
        }
      }
      groups.push(cells);
    }
  if (groups.length === 1 && groups[0].length >= CRUMBS) return;
  groups.sort((a, b) => b.length - a.length);
  const crumble = (cells: Cell[]) => {
    for (const { x, y } of cells) {
      const good = goodIn(rock.rows[y].charCodeAt(x));
      if (good >= 0) {
        const n = unitsIn(rock, rockCell(x, y));
        loosen(state, rock, x, y, good, n, pull, unwanted(good));
        mined?.(good, n);
      }
    }
  };
  const relic = rock.ship;
  if (!groups.length || groups[0].length < CRUMBS) {
    for (const cells of groups) {
      crumble(cells);
      if (relic) divide(state, rock, relic, cells);
    }
    // The last airlock can crumble with the storage rooms. Their contents are loose now.
    if (relic) delete rock.ship;
    state.rocks = state.rocks.filter((r) => r !== rock);
    return;
  }
  // The largest piece keeps its number and its place.
  const [main, ...rest] = groups;
  const mass = rockShape(rock).mass;
  for (const cells of rest) {
    if (cells.length < CRUMBS) {
      crumble(cells);
      if (relic) divide(state, rock, relic, cells);
      continue;
    }
    const grid = rows.map((row) => Array<string>(row.length).fill(EMPTY));
    for (const { x, y } of cells) grid[y][x] = rows[y][x];
    const { rows: shape, dx, dy } = trim(grid);
    const middle = middleOf(shape);
    const at = toWorld(rock, rock.pivot, { x: middle.x + dx * CELL, y: middle.y + dy * CELL });
    const piece = bare(state.nextBody++, rock.kind, at.x, at.y, shape);
    if (rock.roams) piece.roams = true;
    piece.heading = rock.heading;
    // It drifts off a little, heavier ones less.
    const far = Math.max(1, distance(at.x, at.y, rock.x, rock.y));
    const push = Math.min(900, (900 * 40) / cells.length) * Math.min(1, mass / 400);
    piece.vx = rock.vx + ((at.x - rock.x) / far) * push;
    piece.vy = rock.vy + ((at.y - rock.y) / far) * push;
    piece.spin = rock.spin;
    piece.moved = state.tick;
    for (const { x, y } of cells) {
      const units = rock.odd[rockCell(x, y)];
      if (units !== undefined) piece.odd[rockCell(x - dx, y - dy)] = units;
    }
    if (relic) divide(state, rock, relic, cells, { rock: piece, dx, dy });
    state.rocks.push(piece);
  }
  const keep = new Set(main.map((c) => rockCell(c.x, c.y)));
  rock.rows = rows.map((row, y) =>
    [...row].map((c, x) => (keep.has(rockCell(x, y)) ? c : EMPTY)).join(''),
  );
  for (const key of Object.keys(rock.odd)) if (!keep.has(Number(key))) delete rock.odd[Number(key)];
  if (relic) divide(state, rock, relic, main, { rock, dx: 0, dy: 0 });
  rock.revision++;
}

/** The closest cell of a rock to a point that `allowed` lets through, ore counting as a little closer. */
export function nearestCell(
  rock: Rock,
  from: Cell,
  range: number,
  allowed: (dx: number, dy: number, far: number) => boolean,
): { cell: number; far: number } | null {
  const shape = rockShape(rock);
  const reach = distance(from.x, from.y, rock.x, rock.y) - shape.radius;
  if (reach > range) return null;
  const at = toHull(rock, rock.pivot, from);
  const cos = cosine(rock.heading),
    sin = sine(rock.heading);
  let best = -1,
    least = Infinity;
  for (const c of shape.rim) {
    const lx = c.x - at.x,
      ly = c.y - at.y;
    const far = Math.sqrt(lx * lx + ly * ly);
    if (far > range + CELL / 2) continue;
    const x = Math.floor(c.x / CELL),
      y = Math.floor(c.y / CELL);
    const ore = goodIn(rock.rows[y].charCodeAt(x)) >= 0;
    const score = ore ? far * 0.7 : far;
    if (score >= least) continue;
    if (!allowed(lx * cos - ly * sin, lx * sin + ly * cos, far)) continue;
    least = score;
    best = rockCell(x, y);
  }
  return best < 0 ? null : { cell: best, far: least };
}
export const rockOf = (state: State, id: number | null) =>
  id === null ? undefined : state.rocks.find((r) => r.id === id);
export const hasOre = (rock: Rock) => total(oreIn(rock)) > 0;
