import {
  GRID_MAX, GRID_MIN, MAX_BLUEPRINT, STEPS, cellNumber, cellOf, cellsOf, frontOf,
  inspect, isHall, objection, occupancy, onGrid, type Layout, type LayoutIssue,
} from '../shared';
import { areasOf } from './partitions';
import { issues, type Piece } from './plan';

export interface Connection {
  status: 'preview' | 'connected' | 'blocked';
  added: Piece[];
  /** No additions when any required connection is impossible. Indices refer to the input. */
  blocked: number[];
  message: string;
}

const size = GRID_MAX - GRID_MIN + 1;
const count = size * size;
const wall = -1;
const byCell = (a: number, b: number) => a - b;
const cell = ({ x, y }: { x: number; y: number }) => cellNumber(x, y);

// An edge of the 64 × 64 board is a wall. In particular n+1 may be on the next row.
function neighbours(vertical: boolean) {
  const steps = vertical ? [1, 3, 0, 2] : [0, 2, 1, 3];
  return Array.from({ length: count }, (_, n) => {
    const { x, y } = cellOf(n);
    const near: number[] = [];
    for (const i of steps) {
      const a = x + STEPS[i].x, b = y + STEPS[i].y;
      if (onGrid(a, b)) near.push(cellNumber(a, b));
    }
    return near;
  });
}
let horizontal: number[][] | undefined;
let vertical: number[][] | undefined;

interface Section {
  members: number[];
  /** Existing hallway, or legal cells that could serve a room or attach a solid island. */
  ports: number[];
  hall: boolean;
}

function sections(layout: readonly Piece[], report: Layout, cost: Int8Array, near: number[][]) {
  const doors = report.doors.filter(d => onGrid(d.x + STEPS[d.side].x, d.y + STEPS[d.side].y));
  // Use exactly the same hallway, hatch and door semantics as Bot paths. Only
  // corridors can be extended. A room shared by two halls never joins them.
  const areas = areasOf(layout, doors);
  const served = new Set(areas.flatMap(a => a.modules));
  const result: Section[] = [];
  const attach = (members: number[]) => {
    const around = new Set<number>();
    for (const i of members) for (const c of cellsOf(layout[i]))
      for (const n of near[cell(c)]) if (cost[n] !== wall) around.add(n);
    result.push({ members, ports: [...around].sort(byCell), hall: false });
  };
  for (const { modules } of areas) {
    const ports = modules.filter(i => isHall(layout[i])).map(i => cell(layout[i])).sort(byCell);
    if (ports.length) result.push({ members: modules, ports, hall: true });
    else attach(modules);
  }
  // Reaching a room also attaches its hull. Armor-only islands need one
  // physical contact anywhere on the island and never a door of their own.
  const taken = occupancy(layout);
  const seen = new Set<number>();
  for (let i = 0; i < layout.length; i++) {
    if (served.has(i) || seen.has(i)) continue;
    const island = [i];
    seen.add(i);
    let attached = false;
    for (const part of island) for (const c of cellsOf(layout[part])) for (const n of near[cell(c)]) {
      const j = taken.get(n);
      if (j === undefined) continue;
      if (served.has(j)) attached = true;
      else if (!seen.has(j)) {
        island.push(j);
        seen.add(j);
      }
    }
    if (!attached && island.length < layout.length) attach(island);
  }
  return result;
}

/** Multi-source 0/1 shortest paths. Every incoming edge to a tile has the same
 * cost, so its first discovery is optimal. One queue entry per cell suffices. */
function search(cost: Int8Array, near: number[][]) {
  const dist = new Int16Array(count), prev = new Int16Array(count);
  const queue = new Int16Array(count * 2);
  function from(starts: readonly number[], targets?: Uint16Array) {
    let first = count, last = count;
    let best = -1;
    dist.fill(-1);
    for (const n of starts) {
      dist[n] = cost[n];
      prev[n] = -1;
      queue[last++] = n;
    }
    while (first < last) {
      const n = queue[first++];
      if (best >= 0 && dist[n] > dist[best]) break;
      // Complete the first reachable distance layer. Prefer a portal that
      // serves more sections, then the topmost, leftmost one.
      if (targets?.[n] && (best < 0 || targets[n] > targets[best] ||
        (targets[n] === targets[best] && n < best))) best = n;
      for (const to of near[n]) {
        if (cost[to] === wall || dist[to] >= 0) continue;
        prev[to] = n;
        dist[to] = dist[n] + cost[to];
        if (cost[to]) queue[last++] = to;
        else queue[--first] = to;
      }
    }
    return best;
  }
  return { from, dist, prev };
}

/** Prim's algorithm on the feasible section pairs. Recompute the cheapest
 * crossing from the whole connected tree after every path. Reused branches
 * cost zero. A door is an endpoint, never a shortcut to a room's other side. */
function span(goals: Section[], starts: number[], board: Int8Array, near: number[][], limit: number) {
  const cost = board.slice();
  const { from, dist, prev } = search(cost, near);
  const added: number[] = [];
  // With no existing hallway, the first path starts on one of the root
  // room's free sides. A lone room just needs one tile at its door.
  const pending = new Set(goals.length === 1 ? goals : goals.slice(1));
  const hits = new Uint16Array(count);
  for (const g of pending) for (const n of g.ports) hits[n]++;
  let sources = starts;
  while (pending.size) {
    const best = from(sources, hits);
    if (best < 0 || added.length + dist[best] > limit) return;
    for (const g of pending) if (g.ports.some(n => n === best || dist[n] === 0)) {
      pending.delete(g);
      for (const n of g.ports) hits[n]--;
    }
    const branch = [];
    for (let n = best; n !== -1; n = prev[n]) if (cost[n]) {
      cost[n] = 0;
      branch.push(n);
    }
    added.push(...branch.reverse());
    sources = [best];
  }
  return added;
}

const failure = (message: string, blocked: number[] = []): Connection => ({ status: 'blocked', added: [], blocked, message });
function unreachable(goals: Section[]) {
  const amount = goals.length === 1 ? '1 section' : goals.length + ' sections';
  return failure(`${amount} boxed in. Move a room to open a path.`, goals.flatMap(g => g.members));
}

// An unfinished blueprint can still lack its reactor or command room.
// Preserve the validator's exception for pre-existing refit obstructions.
function invalid(report: Layout, layout: readonly Piece[], original: readonly Piece[]) {
  const geometry = ({ code }: LayoutIssue) =>
    code === 'overlap' || code === 'outside' || code === 'blockedFront' || code === 'oldRoom';
  return objection({ issues: report.issues.filter(geometry) }, layout, original);
}

/** The draft and the proposed corridor network use the same access rules. */
export const disconnected = ({ code }: LayoutIssue) =>
  code === 'detached' || code === 'cutOff' || code === 'noAccess' || code === 'byAirlock';

export function connectCorridors(layout: readonly Piece[], original: readonly Piece[] = []): Connection {
  if (!layout.length) return failure('Place a room first.');
  const full = `Too many tiles for the ${MAX_BLUEPRINT}-module limit. Move sections closer.`;
  if (layout.length > MAX_BLUEPRINT) return failure(full);
  const report = inspect(layout);
  const issue = invalid(report, layout, original);
  if (issue) return failure(issues[issue.code], issue.at === undefined ? [] : [issue.at]);

  const cost = new Int8Array(count).fill(1);
  for (const p of layout) for (const c of cellsOf(p)) cost[cell(c)] = isHall(p) ? 0 : wall;
  for (const p of layout) for (const c of frontOf(p)) {
    const n = cell(c);
    if (cost[n] === 1) cost[n] = wall;
  }
  const near = horizontal ??= neighbours(false);
  const goals = sections(layout, report, cost, near);
  if (!goals.length || (goals.length === 1 && goals[0].hall))
    return { status: 'connected', added: [], blocked: [], message: 'Already connected.' };
  const boxed = goals.filter(g => !g.ports.length);
  if (boxed.length) return unreachable(boxed);

  // Disjoint free regions can touch opposite walls of a room. Compare the
  // feasible ones, e.g. a shared one-tile courtyard versus an outside loop.
  if (!goals[0].hall) goals.sort((a, b) => a.ports.length - b.ports.length || a.ports[0] - b.ports[0]);
  const root = goals[0];
  const { from, dist } = search(cost, near);
  const seen = new Set<number>();
  let missing = goals;
  let path: number[] | undefined;
  for (const start of root.ports) {
    if (seen.has(start)) continue;
    from([start]);
    const starts = root.ports.filter(n => dist[n] >= 0);
    for (const n of starts) seen.add(n);
    const cut = goals.filter(g => !g.ports.some(n => dist[n] >= 0));
    if (cut.length < missing.length) missing = cut;
    if (cut.length) continue;
    const consider = (steps: number[][]) => {
      const route = span(goals, starts, cost, steps, MAX_BLUEPRINT - layout.length);
      if (route && (!path || route.length < path.length)) path = route;
    };
    consider(near);
    // On small layouts resolve equal-length bends both ways to find
    // branches that can share a junction at lower cost.
    if (goals.length > 2 && goals.length <= 16) consider(vertical ??= neighbours(true));
  }
  if (missing.length) return unreachable(missing);
  if (!path) return failure(full);
  const added: Piece[] = path.map(n => ({ type: 'corridor', ...cellOf(n), rot: 0 }));
  const next = [...layout, ...added];
  const check = inspect(next);
  const conflict = invalid(check, next, original) ??
    check.issues.find(disconnected);
  if (conflict) return failure(issues[conflict.code]);
  return { status: 'preview', added, blocked: [], message: '' };
}
