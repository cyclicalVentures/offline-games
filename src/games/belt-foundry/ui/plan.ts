import {
  addStock,
  bomOf,
  boxOf,
  boundsOf,
  cellsOf,
  BOT_RANGE,
  CELL,
  frontOf,
  toRadians,
  toWorld,
  type Pose,
  GRID_MIN,
  GRID_MAX,
  inspect,
  inTheWay,
  occupancy,
  pieces as hulls,
  type Layout,
  isModuleType,
  isOld,
  nowadays,
  MAX_BLUEPRINT,
  LAYOUT_WORDS,
  cellNumber,
  type Cell,
  ghostBill,
  objection,
  MODULES,
  type LayoutCode,
  type LayoutIssue,
  type ModuleDef,
  type ModuleType,
  type OwnShipView,
  type Placed,
  type Rot,
  type Stock,
  type View,
} from '../shared';

/** A `design` belongs to no match. It may become a ship or a station. */
export type Kind = 'ship' | 'station' | 'refit' | 'design';
/** The id names a module in the starting projection, even after a swap. */
export type Piece = Placed & { id?: number };
export function placed({ x, y, rot, type }: Placed): Placed {
  return { x, y, rot, type };
}
export function rotated<T extends Placed>(m: T): T {
  return { ...m, rot: ((m.rot + 1) % 4) as Rot };
}
export function contains(m: Placed, p: Cell) {
  const b = boxOf(m);
  return p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
}
export function intersects(m: Placed, n: Placed) {
  const a = boxOf(m),
    b = boxOf(n);
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
const moved = (a: Placed, b: Placed) => a.x !== b.x || a.y !== b.y || a.rot !== b.rot;
/** The same kind of room, also if one of them still has its old size. The one that stands keeps it. */
const alike = (a: Placed, b: Placed) => nowadays(a.type) === nowadays(b.type);
const covers = (a: Placed, b: Placed) => {
  const p = boxOf(a),
    q = boxOf(b);
  return p.x <= q.x && p.y <= q.y && p.x + p.w >= q.x + q.w && p.y + p.h >= q.y + q.h;
};
/** The same room in the same place. An old size lies inside the new one, or the other way round. */
const stands = (a: Placed, b: Placed) => (a.type === b.type ? !moved(a, b) : alike(a, b) && a.rot === b.rot && (covers(a, b) || covers(b, a)));
/**
 * A design as it is built today: rooms with an old size get the present one. They stay where they are and grow or shrink
 * to the side that leaves the fewest faults. What is in the way then is marked, as anywhere else, and nothing is left out.
 */
export function renew(design: readonly Placed[]): Placed[] {
  let next = design.map(placed);
  design.forEach((_, i) => {
    const m = next[i];
    const now = { ...m, type: nowadays(m.type) };
    if (now.type === m.type) return;
    const a = boxOf(m),
      b = boxOf(now),
      [x, y] = [m.x + a.w - b.w, m.y + a.h - b.h];
    const ways = [now, { ...now, x }, { ...now, y }, { ...now, x, y }];
    const with_ = (way: Placed) => next.map((other, k) => (k === i ? way : other));
    const faults = ways.map((way) => inspect(with_(way)).issues.length);
    const least = Math.min(...faults);
    next[i] = ways[faults.indexOf(least)];
    // A smaller room leaves a gap. Corridor in it holds together what would fall apart.
    if (!least) return;
    const filled = ways.map((way) => [...with_(way), ...cellsOf(m).filter((c) => !contains(way, c)).map((c): Placed => ({ type: 'corridor', x: c.x, y: c.y, rot: 0 }))]);
    const left = filled.map((all) => inspect(all).issues.length);
    if (Math.min(...left) < least) next = filled[left.indexOf(Math.min(...left))];
  });
  return next;
}
export const installed = (s: OwnShipView) =>
  Object.entries(s.modules).map(([id, m]): Piece => ({ ...placed(m), id: +id }));
/** A refit replaces the entire design. Preserve previous delivery sites and
 * moves, even while a bot is in flight or a supporting room is unfinished. */
export function intended(s: OwnShipView): Piece[] {
  return [
    ...Object.entries(s.modules)
      .filter(([, m]) => !m.leaving)
      .map(([id, m]) => ({ ...placed(m), ...m.moveTo, id: +id })),
    ...Object.entries(s.ghosts).map(([id, m]) => ({ ...placed(m), id: +id })),
  ];
}

/** A damaged room has already shed part of its original bill. Goods inside
 * are handled separately. A canceled site only gives back delivered goods. */
export function recoverable(s: OwnShipView, project: View['project'], remove: number[]) {
  const result: Stock = {};
  for (const id of remove) {
    const m = s.modules[id];
    if (m) {
      addStock(result, bomOf(m.type, project));
      if (m.lacks) addStock(result, m.lacks, -1);
    } else if (s.ghosts[id]) addStock(result, s.ghosts[id].delivered);
  }
  return result;
}
/**
 * Lays a saved design over a ship that already stands. What fits stays where it is, the same
 * kinds of rooms move, and only the rest is new or goes. The design may sit elsewhere on the grid.
 */
export function layOver(base: Piece[], design: Placed[]): Piece[] {
  const votes = new Map<string, { x: number; y: number; n: number }>();
  for (const a of base)
    for (const b of design) {
      if (!alike(a, b) || a.rot !== b.rot) continue;
      const x = a.x - b.x,
        y = a.y - b.y,
        key = x + ',' + y;
      const vote = votes.get(key) ?? { x, y, n: 0 };
      vote.n++;
      votes.set(key, vote);
    }
  const b = boundsOf(design);
  const far = (v: Cell) => Math.abs(v.x) + Math.abs(v.y);
  const by = [...votes.values()]
    .sort((p, q) => q.n - p.n || far(p) - far(q))
    .find(
      ({ x, y }) =>
        b.x + x >= GRID_MIN && b.y + y >= GRID_MIN && b.x + b.w + x - 1 <= GRID_MAX && b.y + b.h + y - 1 <= GRID_MAX,
    ) ?? { x: 0, y: 0 };
  const next = design.map((m): Piece => ({ ...placed(m), x: m.x + by.x, y: m.y + by.y }));
  const left = new Set(base.filter((m) => m.id !== undefined));
  const take = (piece: Piece, from: Piece | undefined) => {
    if (!from) return;
    if (stands(from, piece)) Object.assign(piece, placed(from));
    piece.id = from.id;
    piece.type = from.type;
    left.delete(from);
  };
  for (const piece of next) take(piece, [...left].find((m) => stands(m, piece)));
  const gap = (m: Piece, p: Piece) => Math.hypot(m.x - p.x, m.y - p.y) + (m.rot === p.rot ? 0 : 0.5);
  const nearest = (piece: Piece) => {
    if (piece.id === undefined)
      take(piece, [...left].filter((m) => alike(m, piece)).sort((m, n) => gap(m, piece) - gap(n, piece))[0]);
  };
  const isHall = (m: Piece) => m.type === 'corridor';
  for (const piece of next) if (!isHall(piece)) nearest(piece);
  // A room that keeps its old size also keeps the cells beside today's smaller one, where the design may have corridor.
  const old = next.filter((m) => m.id !== undefined && isOld(m.type));
  const rest = next.filter((m) => m.id !== undefined || !isHall(m) || !old.some((o) => intersects(o, m)));
  for (const piece of rest) nearest(piece);
  return rest;
}
export function changes(base: Piece[], plan: Piece[]) {
  const remaining = new Map(plan.map((m) => [m.id, m]));
  const move: Piece[] = [],
    remove: number[] = [];
  for (const m of base) {
    if (m.id === undefined) continue;
    const next = remaining.get(m.id);
    if (!next) remove.push(m.id);
    else if (moved(m, next)) move.push(next);
  }
  return { remove, move, add: plan.filter((m) => m.id === undefined).map(placed) };
}

/**
 * The ship went on while somebody drew. Takes what they changed on `base`, which is rooms added, moved and taken away, and
 * does the same to `live`, the ship as it is now. Everything goes by the numbers of the rooms. What nobody touched is as it
 * is on the ship, and a room that is gone from it does not come back. `kept` makes every room the same piece in all lists.
 */
export function rebase(base: readonly Piece[], mine: readonly Piece[], live: readonly Piece[], kept = new Map<Piece, Piece>()): Piece[] {
  const from = new Map(base.map((p) => [p.id, p]));
  const now = new Map(live.map((p) => [p.id, p]));
  const here = new Set(mine.map((p) => p.id));
  const fresh = live.filter((p) => !from.has(p.id) && !here.has(p.id));
  const next = mine.flatMap((p) => {
    // An order that went through without an answer. The room has its number now.
    if (p.id === undefined) return fresh.some((l) => alike(l, p) && !moved(l, p)) ? [] : [p];
    const l = now.get(p.id);
    if (!l || !alike(l, p)) return [];
    const was = from.get(p.id);
    const stays = !moved(p, l) || (was && moved(was, p));
    if (stays && l.type === p.type) return [p];
    // A draft from before a room got another size calls it by its present name. The ship knows better.
    if (!kept.has(p)) kept.set(p, stays && moved(p, l) ? { ...p, type: l.type } : l);
    return [kept.get(p)!];
  });
  return [...next, ...fresh];
}

/**
 * Prefer an empty area off either flank. Use only the player's current sightings
 * and leave exact shape checks to the host, including for manual placements.
 */
export function nearbySite(v: View, ship: OwnShipView, pieces: Placed[]): Pose {
  const { w, h } = boundsOf(pieces);
  const radius = Math.ceil((Math.hypot(w, h) / 2) * CELL);
  const obstacles = [...v.map.stations, ...Object.values(v.ships), ...Object.values(v.rocks).filter((r) => r.live)];
  const locks = Object.values(ship.modules)
    .filter((m) => m.type === 'airlock' && m.health >= 30)
    .map((m) => {
      const [c] = frontOf(m);
      return toWorld(ship, ship.pivot, { x: (c.x + 0.5) * CELL, y: (c.y + 0.5) * CELL });
    });
  const place = (gap: number, offset: number) => {
    const angle = toRadians(ship.heading) + (offset * Math.PI) / 8;
    return {
      x: Math.round(ship.x + gap * Math.cos(angle)),
      y: Math.round(ship.y + gap * Math.sin(angle)),
      heading: ship.heading,
    };
  };
  const gap = ship.radius + Math.max(9 * CELL, radius + 3 * CELL);
  for (const far of [gap, gap + 8 * CELL, gap + 16 * CELL]) {
    for (const i of [4, -4, 0, 8, 2, -2, 6, -6, 1, -1, 3, -3, 5, -5, 7, -7]) {
      const p = place(far, i);
      if (Math.hypot(p.x, p.y) + radius > v.map.radius) continue;
      const distance = (q: Cell) => Math.hypot(q.x - p.x, q.y - p.y);
      if (locks.length && !locks.some((q) => distance(q) + radius <= BOT_RANGE)) continue;
      if (obstacles.every((q) => distance(q) > q.radius + radius + CELL)) return p;
    }
  }
  return place(gap, 4);
}

export const issues: Record<LayoutCode, string> = {
  overlap: 'Rooms overlap. Drag one clear.',
  outside: 'Move inside the grid.',
  detached: 'Join the hull along an edge.',
  oldRoom: 'This room is no longer built in this size. Take it off and put in the one from the list.',
  blockedFront: 'Clear the striped cells or rotate the room.',
  noAccess: 'Put a corridor beside every room. Rooms have no doors to each other.',
  cutOff: 'Join this corridor to the rest of the ship.',
  byAirlock: 'No corridor joins this part. Bots fly from airlock to airlock, and only while the ship is slow.',
  noCommand: 'Add a command room.',
  noQuarters: LAYOUT_WORDS.noQuarters,
  noReactor: 'Add a reactor.',
  noAirlock: 'Fit an airlock on the hull edge.',
};

/** What is wrong, for the kind of room it is wrong with. */
function words({ code, at }: LayoutIssue, pieces: readonly Piece[]) {
  const def = at === undefined ? undefined : (MODULES[pieces[at].type] as ModuleDef);
  return code === 'blockedFront' && def?.thrust ? `Keep ${def.clear} cells behind the thruster free, or turn it.` : issues[code];
}
/** `before` is the ship that is changed. What was in the way of an open side there already may stay. */
export function validate(pieces: Piece[], kind: Kind, before: readonly Piece[] = []) {
  const report = inspect(pieces);
  const marked = new Set(report.issues.flatMap((i) => (i.at === undefined ? [] : [mark(pieces[i.at])])));
  const issue = objection(report, pieces, before);
  const problem =
    pieces.length > MAX_BLUEPRINT
      ? 'Too many modules.'
      : !pieces.length
        ? 'Add a command room.'
        : issue
          ? words(issue, pieces)
          : kind === 'ship' && !report.mobile
            ? 'Ships need a thruster.'
            : kind === 'station' && report.mobile
              ? 'Remove thrusters to build a station.'
              : '';
  return { report, marked, problem, warning: report.issues.length ? words(report.issues[0], pieces) : '' };
}

export function hitLine(a: Cell, b: Cell) {
  // Manhattan supercover. A quick diagonal swipe still leaves a connected corridor.
  let x = Math.floor(a.x),
    y = Math.floor(a.y);
  const dx = Math.floor(b.x) - x,
    dy = Math.floor(b.y) - y;
  const path = [{ x, y }];
  for (let i = 0, j = 0; i < Math.abs(dx) || j < Math.abs(dy); ) {
    if ((i + 0.5) * Math.abs(dy) < (j + 0.5) * Math.abs(dx)) {
      i++;
      x += Math.sign(dx);
    } else {
      j++;
      y += Math.sign(dy);
    }
    path.push({ x, y });
  }
  return path;
}

/** What one stroke of the finger does to a design. */
export interface Stroke {
  next: Piece[];
  added: Piece[];
  /** Places on the way where one does not fit. */
  skipped: Piece[];
  /** The design has as many rooms as it can have. */
  full: boolean;
}
/**
 * Lays whole rooms along the way of the finger, edge to edge from the first one on, the way they are
 * turned. A place is left out where something else stands, outside of the grid, and where the room or
 * its neighbour would have something in front of its nozzle, muzzle or door. Painting over the same
 * kind of room is no mistake: the finger may start on the corridor that goes on.
 */
export function stamp(pieces: readonly Piece[], path: readonly Cell[], type: ModuleType, rot: Rot = 0): Stroke {
  const next = pieces.slice(),
    added: Piece[] = [],
    skipped: Piece[] = [];
  const { w, h } = boxOf({ type, x: 0, y: 0, rot });
  const taken = new Map<number, ModuleType>();
  const open = new Set<number>();
  const put = (m: Placed) => {
    for (const c of cellsOf(m)) taken.set(cellNumber(c.x, c.y), m.type);
    for (const c of frontOf(m)) open.add(cellNumber(c.x, c.y));
  };
  pieces.forEach(put);
  const seen = new Set<string>();
  let full = false;
  for (const { x, y } of path) {
    const first = { x: path[0].x - Math.floor(w / 2), y: path[0].y - Math.floor(h / 2) };
    const [i, j] = [Math.floor((x - first.x) / w), Math.floor((y - first.y) / h)];
    if (seen.has(i + ',' + j)) continue;
    seen.add(i + ',' + j);
    const tile: Piece = { type, x: first.x + i * w, y: first.y + j * h, rot };
    const cells = cellsOf(tile).map((c) => cellNumber(c.x, c.y));
    const under = cells.map((c) => taken.get(c)).filter((t) => t !== undefined);
    if (under.length && under.every((t) => t === type)) continue;
    if (
      under.length ||
      !withinGrid(tile) ||
      cells.some((c) => open.has(c)) ||
      frontOf(tile).some((c) => taken.has(cellNumber(c.x, c.y)))
    )
      skipped.push(tile);
    else if (next.length >= MAX_BLUEPRINT) full = true;
    else {
      next.push(tile);
      added.push(tile);
      put(tile);
    }
  }
  return { next, added, skipped, full };
}
/** Rooms that need the place of another one free in front of their nozzle, muzzle or door. */
export const guarding = (pieces: readonly Piece[], tile: Placed) => {
  const cells = new Set(cellsOf(tile).map((c) => cellNumber(c.x, c.y)));
  return pieces.filter((p) => frontOf(p).some((c) => cells.has(cellNumber(c.x, c.y))));
};
/** Why a room was left out of a stroke, in words. */
export function refusal(pieces: readonly Piece[], tile: Piece) {
  if (!withinGrid(tile)) return issues.outside;
  if (pieces.some((p) => intersects(p, tile))) return 'It does not fit there. Something is in the way.';
  return words({ code: 'blockedFront', at: 0, fatal: true }, [guarding(pieces, tile)[0] ?? tile]);
}
export function withinGrid(p: Placed) {
  const { x, y, w, h } = boxOf(p);
  return x >= GRID_MIN && y >= GRID_MIN && x + w - 1 <= GRID_MAX && y + h - 1 <= GRID_MAX;
}

/** Rooms that a box drawn over the grid touches. */
export function touched(pieces: readonly Piece[], a: Cell, b: Cell) {
  const [left, right, top, bottom] = [Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.y, b.y), Math.max(a.y, b.y)];
  return pieces.filter((p) => {
    const { x, y, w, h } = boxOf(p);
    return x < right && x + w > left && y < bottom && y + h > top;
  });
}
/** All chosen rooms moved by the same whole cells, or the reason why none of them moves. */
export interface Shift {
  /** The same rooms in the same order. The ones that did not move are the same objects. */
  next: Piece[];
  moved: Set<Piece>;
  problem: string;
  /** Rooms that are in the way or cannot move. */
  blockers: Piece[];
}
export function shift(
  pieces: readonly Piece[],
  group: ReadonlySet<Piece>,
  by: Cell,
  locked: (p: Piece) => boolean = () => false,
): Shift {
  const stuck = pieces.filter((p) => group.has(p) && locked(p));
  const moved = new Set<Piece>();
  const next = pieces.map((p) => {
    if (!group.has(p)) return p;
    const to = { ...p, x: p.x + by.x, y: p.y + by.y };
    moved.add(to);
    return to;
  });
  const none = (problem: string, blockers: Piece[]): Shift => ({ next, moved, problem, blockers });
  const names = (list: Piece[]) => {
    const all = [...new Set(list.map((p) => MODULES[p.type].name))];
    return all.length > 2 ? all.slice(0, 2).join(', ') + ' and others' : all.join(' and ');
  };
  if (stuck.length)
    return none(`Damaged: ${names(stuck)}. Repair to 100% first, or tap it to leave it out.`, stuck);
  if ([...moved].some((p) => !withinGrid(p))) return none('Part of it would be outside the grid.', []);
  const under = new Set([...moved].flatMap((p) => cellsOf(p).map((c) => cellNumber(c.x, c.y))));
  const hit = pieces.filter((p) => !group.has(p) && cellsOf(p).some((c) => under.has(cellNumber(c.x, c.y))));
  return none(hit.length ? `In the way: ${names(hit)}.` : '', hit);
}

/**
 * Whether a room at a place would surely make a design worse. It rules out most places without judging the whole
 * design again, and never one that `inspect` would let through.
 */
function spoiler(pieces: readonly Piece[], { issues }: Layout) {
  const group = new Map<number, number>();
  hulls(pieces).forEach((list, n) => list.forEach((i) => group.set(i, n)));
  const at = new Map<number, number>();
  const open = new Set<number>();
  const taken = occupancy(pieces);
  pieces.forEach((p, i) => {
    for (const c of cellsOf(p)) at.set(cellNumber(c.x, c.y), i);
    // What is blocked already is counted already.
    if (!inTheWay(p, taken).length) for (const c of frontOf(p)) open.add(cellNumber(c.x, c.y));
  });
  const has = (code: LayoutCode) => issues.some((i) => i.code === code);
  const halls = pieces.some((p) => p.type === 'corridor');
  return {
    free: (m: Placed) => !cellsOf(m).some((c) => at.has(cellNumber(c.x, c.y))),
    worse(m: Placed) {
      const def = MODULES[m.type] as ModuleDef;
      const { type } = m;
      if ((type === 'command' && has('noCommand')) || (def.bots && has('noQuarters')) || (def.reactor && has('noReactor')) || (type === 'airlock' && has('noAirlock')))
        return false;
      const cells = cellsOf(m).map((c) => cellNumber(c.x, c.y));
      const next = new Set(cells.flatMap((c) => [c - 1, c + 1, c - 64, c + 64].flatMap((n) => at.get(n) ?? [])));
      const groups = new Set([...next].map((i) => group.get(i)));
      if (!groups.size) return pieces.length > 0;
      if (groups.size > 1) return false;
      const beside = [...next].map((i) => pieces[i].type);
      const plain = beside.every((t) => !(MODULES[t] as ModuleDef).floor && !(MODULES[t] as ModuleDef).energy);
      if (type === 'corridor') return halls && plain;
      if (beside.includes('corridor')) {
        if (def.bots) return false;
      } else if (def.floor || def.energy) return true;
      return cells.some((c) => open.has(c)) || inTheWay(m, taken).length > 0;
    },
  };
}
export function suggested(type: ModuleType, pieces: Piece[], preferred?: Placed): Piece {
  if (preferred && !pieces.some((p) => intersects(preferred, p))) return placed(preferred);
  const layout = inspect(pieces);
  const { bounds: b } = layout;
  const base = layout.issues.length;
  const { free, worse } = spoiler(pieces, layout);
  const cx = b.x + b.w / 2,
    cy = b.y + b.h / 2;
  // Prefer a clear forward edge and a short walk. Only test nearby vacant cells.
  const options: { m: Piece; score: number }[] = [];
  for (const rot of [0, 1, 3, 2] as const) {
    const { w, h } = boxOf({ type, x: 0, y: 0, rot });
    for (let x = b.x - w; x <= b.x + b.w; x++)
      for (let y = b.y - h; y <= b.y + b.h; y++) {
        const m = { type, x, y, rot };
        if (!withinGrid(m) || !free(m)) continue;
        const score = Math.hypot(x + w / 2 - cx, y + h / 2 - cy) + rot * 0.05;
        options.push({ m, score });
      }
  }
  options.sort((a, b) => a.score - b.score);
  return (
    options.slice(0, 160).find((o) => !worse(o.m) && inspect([...pieces, o.m]).issues.length <= base)?.m ??
    options[0]?.m ?? { x: 0, y: 0, type, rot: 0 }
  );
}

export function decode(list: unknown): Piece[] {
  if (!Array.isArray(list) || list.length > MAX_BLUEPRINT) throw Error();
  return list.map(({ type, x, y, rot, id }) => {
    if (
      !isModuleType(type) ||
      ![x, y].every((n) => Number.isInteger(n) && Math.abs(n) <= 256) ||
      ![0, 1, 2, 3].includes(rot) ||
      (id !== undefined && !Number.isSafeInteger(id))
    )
      throw Error();
    return { ...placed({ type, x, y, rot }), id };
  });
}

interface BlueprintSource {
  name: string;
  design?: string;
}
// Only switching blueprints changes which saved design Replace will update.
interface EditStep {
  pieces: Piece[];
  source?: BlueprintSource;
}

export class Plan {
  pieces: Piece[];
  readonly undo: EditStep[] = [];
  readonly redo: EditStep[] = [];
  original: Piece[];
  saved = '';
  name = '';
  /** The saved design that this work came from or went to. */
  design?: string;
  readonly key: string;
  constructor(
    /** The match, or the whole name of the draft for work outside of one. */
    view: Pick<View, 'match' | 'seat'> | string,
    private ship: number,
    readonly kind: Kind,
    seed: Piece[],
  ) {
    this.key =
      typeof view === 'string'
        ? view
        : 'belt-foundry.plan.2.' + JSON.stringify([view.match, view.seat, ship, kind]);
    this.pieces = seed;
    this.original = kind === 'refit' ? seed : [];
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return;
      const data = JSON.parse(raw);
      const pieces = decode(data.pieces),
        original = decode(data.original);
      this.pieces = pieces;
      this.original = original;
      this.name = typeof data.name === 'string' ? data.name.slice(0, 24) : '';
      if (typeof data.design === 'string') this.design = data.design;
      this.saved = 'Draft restored';
    } catch {
      this.saved = 'Cannot read draft';
    }
  }
  /** Is there anything on the grid that the ship does not have? */
  get touched() {
    const { move, add, remove } = this.change;
    return !!(move.length || add.length || remove.length);
  }
  save() {
    // A look at the ship is no draft. Kept, it would only grow old.
    if (this.kind === 'refit' && !this.touched && !this.design) {
      this.saved = '';
      return this.discard();
    }
    try {
      const { name, pieces, original, design } = this;
      localStorage.setItem(this.key, JSON.stringify({ name, pieces, original, design }));
      this.saved = 'Draft saved';
    } catch {
      this.saved = 'Draft only in memory';
    }
  }
  discard() {
    try {
      localStorage.removeItem(this.key);
    } catch {
      this.saved = 'Cannot clear draft';
    }
  }
  private swap(next: EditStep): EditStep {
    const previous: EditStep = { pieces: this.pieces };
    if (next.source) {
      previous.source = { name: this.name, design: this.design };
      this.name = next.source.name;
      this.design = next.source.design;
    }
    this.pieces = next.pieces;
    this.save();
    return previous;
  }
  edit(next: Piece[], source?: BlueprintSource) {
    if (!source && next.length === this.pieces.length && next.every((p, i) => p === this.pieces[i])) return;
    this.undo.push(this.swap({ pieces: next, source }));
    if (this.undo.length > 80) this.undo.shift();
    this.redo.length = 0;
  }
  history(back: boolean) {
    const from = back ? this.undo : this.redo,
      to = back ? this.redo : this.undo;
    const next = from.pop();
    if (!next) return;
    to.push(this.swap(next));
  }
  /**
   * Goes on from the ship as it is now. What was changed here stays, also in Undo and Redo. Returns the pieces that
   * others took the place of, or nothing if the ship is still the same.
   */
  follow(s: OwnShipView): Map<Piece, Piece> | undefined {
    if (!this.stale(s)) return;
    const live = intended(s),
      kept = new Map<Piece, Piece>();
    const onto = (list: readonly Piece[]) => rebase(this.original, list, live, kept);
    const same = (a: readonly Piece[], b: readonly Piece[] | undefined) => !!b && a.length === b.length && a.every((p, i) => p === b[i]);
    const pieces = onto(this.pieces);
    for (const past of [this.undo, this.redo]) {
      const steps = past.map(step => ({ ...step, pieces: onto(step.pieces) }));
      // A step that only brought back what is gone now does nothing any more.
      past.splice(0, Infinity, ...steps.filter((step, i) => step.source || !same(step.pieces, steps[i + 1]?.pieces ?? pieces)));
    }
    this.pieces = pieces;
    this.original = live;
    this.save();
    if (this.touched) this.saved = 'Ship changed · your draft is kept';
    return kept;
  }
  stale(s: OwnShipView) {
    if (this.kind !== 'refit') return false;
    const target = new Map(intended(s).map((p) => [p.id, p]));
    return (
      this.original.length !== target.size ||
      this.original.some((p) => {
        const live = target.get(p.id);
        return !live || live.type !== p.type || moved(p, live);
      })
    );
  }
  cost(v: Pick<View, 'project'> & Partial<Pick<View, 'ships'>>) {
    const bill = addStock({}, inspect(this.change.add, v.project).bom);
    const s = v.ships?.[this.ship];
    if (this.kind === 'refit' && s?.own) {
      for (const { id } of this.pieces) {
        const g = id === undefined ? undefined : s.ghosts[id];
        if (!g) continue;
        addStock(bill, ghostBill(g));
      }
    }
    return bill;
  }
  get change() {
    return changes(this.original, this.pieces);
  }
}
export const mark = (p: Placed) => cellNumber(p.x, p.y);
