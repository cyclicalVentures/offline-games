import { replaying49 } from './transfer-history';
import { bayPath, canMove, changingBays, replaying58 } from './bay-refit';
import { buildAllocations } from './build-order';
import {
  BOT_RANGE,
  CELL,
  GRID_MIN,
  MAX_NAME,
  SALVAGE_PRICES,
  replayingEngines40,
  bomOf,
  coreBill,
  coreOf,
  distance,
  inspect,
  inTheWay,
  occupancy,
  objection,
  pieces,
  pivotOf,
  toWorld,
  type Blueprint,
  type Cell,
  type DesignPart,
  type LayoutCode,
  type Placed,
  type RejectCode,
} from '../shared';
import { KINDS, bag, pour, total, type Bag } from './bag';
import { chain, coreLeft, inReach, queueOf, reservedFor } from './building';
import { begin, takenApart } from './changeover';
import { bestStore, claimsFor, freeAboard, freeIn, lacks, sources, wanting } from './claims';
import { letGo, takeFrom } from './crew';
import { record } from './events';
import { bunkSpot } from './floor';
import {
  asPlaced,
  cellNumbers,
  changed,
  defOf,
  hullsOf,
  isCommand,
  newFab,
  partCentre,
  partOf,
  planOf,
  sound,
} from './hull';
import { insideOf } from './industry';
import { Materials } from './materials';
import { newMeter } from './throughput';
import { groundOf, lockGap, regroup } from './moves';
import { notify } from './notices';
import { blockedAt, blockedCell, blockedRoom, shapeOf } from './physics';
import { atSite, launchSlow, replaying46, replaying47, together } from './worksite';
import { spill } from './rocks';
import { MAX_SHIPS, REBUILT, STILL } from './rules';
import { emptyStacks, put, roomFor } from './store';
import { countIn } from './tally';
import { replaying34 } from './state';
import type { Bot, Corp, Ghost, Hull, Part, State } from './state';

export const newPart = (id: number, { type, x, y, rot }: Placed): Part => {
  const def = defOf({ type });
  const part: Part = {
    id,
    type,
    x,
    y,
    rot,
    hp: def.integrity,
    made: bag(),
    on: true,
    priority: 'medium',
    energy: 0,
    drain: 0,
    input: def.fab || def.weapon?.bin || def.bins ? bag() : null,
    output: def.fab || def.shelf ? bag() : null,
    store: null,
    allow: null,
    fab: def.fab ? newFab() : null,
    timer: 0,
    dig: null,
    push: 0,
    swing: 0,
    busy: 0,
    move: null,
    leaving: false,
  };
  if (def.storage) part.store = emptyStacks(part);
  if (def.service || def.air || def.farm) part.room = { opened: 0, users: def.service?.places.map(() => null) ?? [], queue: [], grown: 0 };
  return part;
};
export const newGhost = (id: number, { type, x, y, rot }: Placed, lost = false): Ghost => ({
  id,
  type,
  x,
  y,
  rot,
  made: bag(),
  lost,
  priority: 'medium',
  fab: null,
  allow: null,
});
export function newHull(state: State, owner: number, name: string, pivot: Cell): Hull {
  return {
    id: state.nextBody++,
    owner,
    name,
    x: 0,
    y: 0,
    heading: 0,
    vx: 0,
    vy: 0,
    spin: 0,
    moved: state.tick,
    pivot,
    parts: [],
    ghosts: [],
    revision: 1,
    route: [],
    stance: 'defend',
    target: null,
    provoked: null,
    collect: true,
    touched: null,
    foundation: false,
    used: Array(10).fill(0),
    meter: newMeter(state.tick),
  };
}
/** New quarters come with their bots. */
export function moveIn(state: State, hull: Hull, part: Part) {
  const { bots } = defOf(part);
  for (let bunk = 0; bunk < (bots ?? 0); bunk++) {
    const { x, y } = part.type === 'smallBotBay' ? bunkSpot(part, bunk) : { x: part.x + 0.5, y: part.y + 0.5 };
    const bot: Bot = {
      id: state.nextBot++,
      home: hull.id,
      bed: part.id,
      bunk,
      at: { on: 'hull', hull: hull.id, path: [[x, y]], start: state.tick },
      due: state.tick,
      good: null,
      n: 0,
      packet: 0,
      job: null,
    };
    state.corps[hull.owner].bots.push(bot);
  }
}
/** Quarters are gone, and their bots with them, wherever they are. What they held stays behind. */
export function moveOut(state: State, hull: Hull, part: Part): number {
  const corp = state.corps[hull.owner];
  const gone = corp.bots.filter((b) => b.bed === part.id);
  for (const bot of gone) letGo(state, bot);
  corp.bots = corp.bots.filter((b) => b.bed !== part.id);
  return gone.length;
}

/** The helm's rest indicator and the refit threshold for old journals. */
export const isStill = (hull: Hull) =>
  hull.vx * hull.vx + hull.vy * hull.vy <= STILL.speed ** 2 && Math.abs(hull.spin) <= STILL.spin;

export type RefitAnswer =
  | { ok: true; built: number[]; ghosts: number[] }
  | { ok: false; code: RejectCode; at?: number; layout?: LayoutCode; module?: number };

type Where = Pick<Placed, 'x' | 'y' | 'rot'>;
const samePlace = (a: Where, b: Where) => a.x === b.x && a.y === b.y && a.rot === b.rot;

/** Takes a whole new design for a hull, or says what is wrong with it. */
export function refit(state: State, hull: Hull, design: readonly DesignPart[]): RefitAnswer {
  if (replaying46() && !isStill(hull)) return { ok: false, code: 'moving' };
  const listed = new Map<number, number>();
  for (let i = 0; i < design.length; i++) {
    const { id, type } = design[i];
    if (id === null) continue;
    const old = partOf(hull, id) ?? hull.ghosts.find((g) => g.id === id);
    if (!old || old.type !== type) return { ok: false, code: 'noModule', at: i, module: id };
    listed.set(id, i);
  }
  const layout = inspect(design, state.project);
  const before = [...hull.parts, ...hull.parts.flatMap((p) => (p.move ? [{ ...asPlaced(p), id: p.id, ...p.move }] : [])), ...hull.ghosts];
  const issue = design.length ? objection(layout, design, before) : layout.issues.find((i) => i.fatal);
  if (issue)
    return { ok: false, code: 'badLayout', layout: issue.code, ...(issue.at === undefined ? {} : { at: issue.at }) };
  for (const part of hull.parts) {
    const i = listed.get(part.id);
    if (i !== undefined && part.hp < defOf(part).integrity && !samePlace(part, design[i]))
      return { ok: false, code: 'damagedMove', at: i, module: part.id };
  }
  const known = new Set(planOf(hull).at.keys());
  const wall = design.findIndex((d) => cellNumbers(d).some((c) => !known.has(c)) && walled(state, hull, d));
  if (wall >= 0) return { ok: false, code: 'obstructed', at: wall };

  // Erasing and placing the same bay is also a move. Keep its paid
  // structure, occupants, tasks and cargo, just like an editor drag.
  const reused = new Set<number>();
  if (!replaying58()) design.forEach((d, i) => {
    if (d.id !== null || !defOf(d).bots) return;
    const old = hull.parts.find(p => p.type === d.type && !listed.has(p.id) && p.hp >= defOf(p).integrity);
    if (!old) return;
    listed.set(old.id, i);
    reused.add(i);
  });
  let change = false;
  for (const part of hull.parts) {
    const i = listed.get(part.id);
    const leaving = i === undefined;
    const place = i === undefined || samePlace(part, design[i]) ? null : design[i];
    if (leaving !== part.leaving || !!place !== !!part.move) change = true;
    if (place && part.move && !samePlace(place, part.move)) change = true;
    part.leaving = leaving;
    part.move = place && { x: place.x, y: place.y, rot: place.rot };
  }
  const old = new Map(hull.ghosts.map((g) => [g.id, g]));
  for (const ghost of hull.ghosts)
    if (!listed.has(ghost.id)) {
      change = true;
      const corp = state.corps[hull.owner];
      takenApart(state, corp, ghost);
      // Deliveries count as built into the plan. Only goods stowed aboard
      // rejoin loose stock here. A bot may collect the overflow later.
      const spilled = giveBack(state, hull, ghost.made, partCentre(hull, ghost));
      ghost.made.forEach((n, g) => {
        if (n > spilled[g]) countIn(corp, 'returned', g, n - spilled[g]);
      });
    }
  const added: number[] = [];
  hull.ghosts = design.flatMap((d, i) => {
    if (reused.has(i)) return [];
    if (d.id !== null && !old.has(d.id)) return [];
    const ghost = d.id === null ? null : old.get(d.id)!;
    if (ghost) {
      if (!samePlace(ghost, d)) change = true;
      return [Object.assign(ghost, { x: d.x, y: d.y, rot: d.rot })];
    }
    change = true;
    const fresh = newGhost(state.nextModule++, d);
    added.push(fresh.id);
    return [fresh];
  });
  if (!change) return { ok: false, code: 'nothingToDo' };
  delete hull.launching;
  const built = settle(state, hull);
  return { ok: true, built, ghosts: hull.ghosts.filter((g) => added.includes(g.id)).map((g) => g.id) };
}
/** Something solid is where a new module would go. */
function walled(state: State, hull: Hull, placed: Placed): boolean {
  if (!replaying46()) return blockedRoom(state, hull, placed);
  for (const cell of cellNumbers(placed)) {
    const at = toWorld(hull, hull.pivot, {
      x: ((cell % 64) + GRID_MIN + 0.5) * CELL,
      y: (Math.floor(cell / 64) + GRID_MIN + 0.5) * CELL,
    });
    if (blockedCell(state, hull, at)) return true;
  }
  return false;
}

/** Forgets everything that is still planned. What was brought already floats free. */
export function cancelRefit(state: State, hull: Hull): boolean {
  let any = hull.ghosts.length > 0;
  for (const ghost of hull.ghosts) {
    takenApart(state, state.corps[hull.owner], ghost);
    spill(state, partCentre(hull, ghost), ghost.made);
  }
  hull.ghosts = [];
  delete hull.launching;
  for (const part of hull.parts) {
    if (part.move || part.leaving) any = true;
    part.move = null;
    part.leaving = false;
  }
  return any;
}

/**
 * Does everything that is possible of what is planned: takes modules apart,
 * moves them, and puts in new ones whose materials are here. The hull never
 * falls apart on the way and always keeps a command module. Returns what was built.
 */
export function settle(state: State, hull: Hull): number[] {
  const built: number[] = [];
  const steady = !replaying46() || isStill(hull);
  for (let i = 0; i < 80; i++) {
    const moved = steady && rearrange(state, hull);
    const ghost = install(state, hull, steady);
    if (ghost !== null) built.push(ghost);
    if (!moved && ghost === null) break;
  }
  return built;
}
export const unsettled = (hull: Hull) =>
  hull.ghosts.length > 0 || hull.parts.some((p) => p.move !== null || p.leaving);

/** The grid stays in its world pose. Keep the velocity and destinations,
 * but recompute handling, braking and the way around obstacles for this shape. */
function refresh(hull: Hull) {
  changed(hull);
  if (replaying46()) return;
  for (const point of hull.route) {
    delete point.course;
    delete point.way;
    delete point.tight;
    delete point.slide;
    delete point.held;
  }
}

/** The final design was checked at Apply. Also check each intermediate
 * arrangement at the time it would actually become solid. */
export function fitsNow(state: State, hull: Hull, kept: readonly Placed[], added: readonly Placed[]) {
  if (replaying46() || !added.length) return true;
  if (added.some((m) => blockedRoom(state, hull, m))) return false;
  const fresh = occupancy(added);
  if (kept.some((m) => defOf(m).clear && inTheWay(m, fresh).length)) return false;
  const all = occupancy([...kept, ...added]);
  return !added.some((m) => defOf(m).clear && inTheWay(m, all).length);
}

/** A move can leave a gap that must be filled in the same operation. The
 * old room stays solid until then, but bots can stage the new parts beside
 * it. Only allow this exception for a complete, collision-free new layout. */
export function movingConnectors(state: State, hull: Hull): Set<Ghost> | undefined {
  if (replaying49() || hull.foundation || !hull.ghosts.length ||
      !hull.parts.some(p => p.move) || hull.parts.some(p => p.leaving)) return;
  const moving = hull.parts.filter(p => p.move && p.hp >= defOf(p).integrity);
  if (!moving.length) return;
  const kept = hull.parts.filter(p => !moving.includes(p));
  const moved = moving.map(p => ({ type: p.type, ...p.move! }));
  const after = [...kept, ...moved];
  if (pieces(after).length <= 1) return;
  const occupied = new Set<number>();
  for (const part of after) for (const cell of cellNumbers(part)) {
    if (occupied.has(cell)) return;
    occupied.add(cell);
  }
  const old = new Set(moving.flatMap(cellNumbers));
  const gaps = hull.ghosts.filter(g => {
    const cells = cellNumbers(g);
    return !g.lost && cells.some(c => old.has(c)) && !cells.some(c => occupied.has(c));
  });
  if (!gaps.length || pieces([...after, ...gaps]).length !== 1 ||
      !fitsNow(state, hull, kept, [...moved, ...gaps])) return;
  return new Set(gaps);
}

/** Applies moves and removals, all at once if possible and otherwise one by one. */
function rearrange(state: State, hull: Hull): boolean {
  const going = hull.parts.filter((p) => p.leaving);
  // A module that took damage since stays where it is until it is whole again.
  const moving = hull.parts.filter(canMove);
  if (!going.length && !moving.length) return false;
  if (apply(state, hull, new Set(going), new Set(moving), true)) return true;
  if (going.length + moving.length === 1) return false;
  // When all beds are being replaced, keep the entire crew and its
  // reserved building materials until the replacement can go in.
  const hold = changingBays(hull) && !hull.parts.some(p => !p.leaving && defOf(p).bots);
  for (const part of [...moving, ...going]) {
    if (hold && part.leaving && defOf(part).bots) continue;
    if (apply(state, hull, new Set(part.leaving ? [part] : []), new Set(part.leaving ? [] : [part]))) return true;
  }
  return false;
}
function apply(state: State, hull: Hull, going: Set<Part>, moving: Set<Part>, whole = false): boolean {
  const rest = hull.parts.filter((p) => !going.has(p));
  const after: Placed[] = rest.map((p) => (moving.has(p) ? { type: p.type, ...p.move! } : asPlaced(p)));
  const seen = new Set<number>();
  for (const placed of after)
    for (const cell of cellNumbers(placed)) {
      if (seen.has(cell)) return false;
      seen.add(cell);
    }
  // If the hull would come apart, whatever is planned for the gaps has to go in at the same moment.
  const spendable = new Map<Part, Bag>();
  const protectedCrew = changingBays(hull);
  const movedBays = protectedCrew ? after.filter((_, i) => moving.has(rest[i]) && defOf(rest[i]).bots) : [];
  let fill: Ghost[];
  if (protectedCrew && !bayPath(after, movedBays)) {
    // The whole edit and its allocated sites form one transaction. An
    // individual removal must never borrow a whole edit's salvage.
    if (!whole || !hull.ghosts.length) return false;
    const corp = state.corps[hull.owner];
    const order = buildAllocations(new Materials(state, corp, claimsFor(state, corp)));
    const swap = order?.swaps.get(hull);
    if (!order || !swap) return false;
    fill = [...swap];
    for (const part of sources(hull)) spendable.set(part, bag());
    for (const ghost of fill) {
      const stage = order.stages.get(ghost.id);
      if (stage?.status !== 'ready') return false;
      for (const { lot, good, n } of stage.loads) spendable.get(lot.part!)![good] += n;
      for (const cell of cellNumbers(ghost)) {
        if (seen.has(cell)) return false;
        seen.add(cell);
      }
    }
  } else {
    fill = pieces(after).length === 1 ? [] : fillers(state, hull, going, moving, seen, spendable);
  }
  if (pieces([...after, ...fill]).length !== 1) return false;
  if ((moving.size || fill.length) && !fitsNow(state, hull,
    after.filter((_, i) => !moving.has(rest[i])), [...after.filter((_, i) => moving.has(rest[i])), ...fill])) return false;
  if (!rest.some(isCommand) && !fill.some(isCommand)) return false;
  // The last working one stays until another works.
  if (hull.parts.some((p) => isCommand(p) && sound(p)) && !rest.some((p) => isCommand(p) && sound(p)))
    if (!fill.some(isCommand)) return false;

  const ground = groundOf(hull);
  const loose: { stock: Bag; at: Cell }[] = [];
  const corp = state.corps[hull.owner];
  for (const part of going) {
    record(state, 'removed', hull, part);
    takenApart(state, corp, part);
    part.made.forEach((n, g) => countIn(corp, 'returned', g, n));
  }
  for (const part of going) loose.push({ stock: takeApart(state, hull, part), at: partCentre(hull, part) });
  // What was just taken apart pays first, then the storage rooms.
  for (const ghost of fill) {
    const need = wanting(state, ghost);
    for (const { stock } of loose)
      for (let g = 0; g < KINDS; g++) {
        const n = Math.min(need[g], stock[g]);
        stock[g] -= n;
        need[g] -= n;
        ghost.made[g] += n;
      }
    pay(state, hull, ghost, need, going, spendable);
  }
  hull.parts = rest;
  for (const part of moving) {
    const { x, y, rot } = part;
    Object.assign(part, part.move);
    if (!replayingEngines40()) part.push = part.swing = 0;
    record(state, 'moved', hull, part, { was: { x, y, rot } });
    part.move = null;
    part.dig = null;
  }
  const done = fill.map((ghost) => become(state, hull, ghost));
  refresh(hull);
  regroup(state, hull, ground);
  for (const { part, over } of done) greet(state, hull, part, over);
  if (loose.length) keepAirlockParts(state, hull, loose);
  for (const { stock, at } of loose) giveBack(state, hull, stock, at);
  return true;
}
/** Planned modules for the cells that become free, as far as there are materials for them. */
function fillers(state: State, hull: Hull, going: Set<Part>, moving: Set<Part>, taken: Set<number>, spendable: Map<Part, Bag>): Ghost[] {
  const empty = new Set([...going, ...moving].flatMap(cellNumbers).filter((c) => !taken.has(c)));
  const claims = claimsFor(state, state.corps[hull.owner]);
  const have = bag();
  // Replacing a connecting room is atomic. The old parts pay first,
  // then only the surplus in the individual stores that survive the edit.
  const plan = !replaying47() && buildAllocations(new Materials(state, state.corps[hull.owner], claims));
  if (plan && plan.swaps.has(hull)) return [];
  const group = plan && plan.connectors.get(hull);
  for (const part of sources(hull)) {
    if (going.has(part)) continue;
    const free = group ? bag() : bag().map((_, g) => plan ? plan.remaining(part, g) : freeIn(claims, part, g));
    if (plan) spendable.set(part, free);
    pour(have, free);
  }
  // Moving early can sever a carrier's route to the other connector.
  // Keep the old structure and its bot paths until the whole group is on
  // site. Only spend local stacks explicitly reserved for the move.
  if (plan && group) for (const ghost of group) {
    const cells = cellNumbers(ghost);
    if (!cells.some(c => empty.has(c)) || cells.some(c => taken.has(c))) continue;
    const row = plan.stages.get(ghost.id);
    if (row?.status !== 'ready') return [];
    for (const { lot, n, good, home } of row.loads) {
      if (home || !lot.part) continue;
      const left = spendable.get(lot.part);
      if (left) {
        left[good] += n;
        have[good] += n;
      }
    }
  }
  for (const part of going) {
    pour(have, part.made);
    pour(have, insideOf(part));
  }
  return hull.ghosts.filter((ghost) => {
    const cells = cellNumbers(ghost);
    if (!cells.some((c) => empty.has(c)) || cells.some((c) => taken.has(c))) return false;
    const need = wanting(state, ghost);
    if (need.some((n, g) => n > (ghost.lost ? 0 : have[g]))) return false;
    for (let g = 0; g < KINDS; g++) have[g] -= need[g];
    return true;
  });
}
/** Takes what a planned module still needs out of the storage rooms. */
function pay(state: State, hull: Hull, ghost: Ghost, need: Bag, except?: Set<Part>, spendable?: Map<Part, Bag>) {
  for (let g = 0; g < KINDS; g++)
    for (const part of sources(hull)) {
      if (!need[g]) break;
      if (except?.has(part)) continue;
      const left = spendable?.get(part);
      const free = left ? left[g] : freeIn(claimsFor(state, state.corps[hull.owner]), part, g);
      const got = takeFrom(part, g, Math.min(need[g], free));
      if (left) left[g] -= got;
      need[g] -= got;
      ghost.made[g] += got;
    }
}
/** Everything physically left in a part, and nothing more. The part itself is not removed here. */
export function takeApart(state: State, hull: Hull, part: Part): Bag {
  const stock = insideOf(part);
  pour(stock, part.made);
  state.ledger.energyLost += part.energy;
  if (defOf(part).bots) moveOut(state, hull, part);
  return stock;
}
/** A stranded ship cannot retrieve overflow. Store the missing parts of its exit
 * before surplus steel or unrelated goods take the last slots. Bots still have to
 * deliver them. The old catalog keeps its original order for saved matches. */
function keepAirlockParts(state: State, hull: Hull, loose: { stock: Bag }[]) {
  if (hull.foundation || (state.project.prices ?? 0) < SALVAGE_PRICES) return;
  const locks = planOf(hull).airlocks.filter((p) => !p.leaving);
  if (locks.some(sound)) return;
  const broken = locks.sort((a, b) => b.hp - a.hp)[0];
  const site = hull.ghosts.find((g) => g.type === 'airlock');
  if (!broken && !site) return;
  const claims = claimsFor(state, state.corps[hull.owner]);
  const free = freeAboard(hull, claims);
  const need = broken ? lacks(state, broken) : wanting(state, site!);
  const incoming = broken ? claims.repairs.get(broken.id) : claims.into.get(site!.id);
  for (let g = 0; g < KINDS; g++) {
    let missing = need[g] - free[g] - (incoming?.[g] ?? 0);
    if (missing <= 0) continue;
    for (const { stock } of loose) {
      while (missing > 0 && stock[g]) {
        const store = bestStore(hull, claims, g, (p) => !p.leaving);
        if (!store) break;
        const n = put(store.part, g, Math.min(stock[g], missing, store.room));
        if (!n) break;
        stock[g] -= n;
        missing -= n;
      }
    }
  }
}

/** Stows what fits. Returns the quantities left floating beside the ship. */
export function giveBack(state: State, hull: Hull, stock: Bag, at: Cell) {
  const left = [...stock];
  const claims = claimsFor(state, state.corps[hull.owner]);
  for (const part of planOf(hull).stores) {
    if (!sound(part) || part.leaving) continue;
    for (let g = 0; g < KINDS; g++) {
      if (!left[g] || (part.allow && !part.allow.includes(g))) continue;
      // Space that a bot on its way counts on stays free.
      const room = roomFor(part, g, claims.into.get(part.id));
      if (room > 0) left[g] -= put(part, g, Math.min(left[g], room));
    }
  }
  if (total(left)) spill(state, at, left, beside(hull, at));
  return left;
}
/** A spot just outside a hull, on the same side as `at`. */
export function beside(hull: Hull, at: Cell): Cell {
  const far = distance(at.x, at.y, hull.x, hull.y);
  const out = planOf(hull).radius + 3 * CELL;
  if (far < 1) return { x: hull.x + out, y: hull.y };
  return { x: hull.x + ((at.x - hull.x) / far) * out, y: hull.y + ((at.y - hull.y) / far) * out };
}

/** Puts in the first planned module that has everything it needs. Returns its number. */
function install(state: State, hull: Hull, steady: boolean): number | null {
  if (!hull.ghosts.length) return null;
  const { at } = planOf(hull);
  let free: Bag | null = null;
  let allocation: ReturnType<typeof buildAllocations>;
  let materials: Materials | undefined;
  const protect = changingBays(hull);
  if (protect) {
    const corp = state.corps[hull.owner];
    materials = new Materials(state, corp, claimsFor(state, corp));
    allocation = buildAllocations(materials);
  }
  const staged = allocation?.swaps.get(hull);
  for (const ghost of queueOf(hull)) {
    if ((!ghost.lost && !steady) || staged?.has(ghost)) continue;
    if (!replaying58() && !hull.foundation && !ghost.lost && defOf(ghost).bots &&
        (protect || !planOf(hull).quarters.length) && !bayPath([...hull.parts, ghost], [ghost])) continue;
    const cells = cellNumbers(ghost);
    if (cells.some((c) => at.has(c))) continue;
    if (hull.parts.length ? !touches(hull, cells) : !isCommand(ghost) && hull.ghosts.some(isCommand)) continue;
    const need = wanting(state, ghost);
    if (total(need)) {
      // Goods aboard count at once, except for a module that was shot away.
      if (ghost.lost) continue;
      if (!replaying47()) {
        const corp = state.corps[hull.owner];
        materials ??= new Materials(state, corp, claimsFor(state, corp));
        free ??= freeAboard(hull, materials.claims);
        if (need.some((n, g) => n > free![g])) continue;
        allocation ??= buildAllocations(materials);
        const room = allocation?.stages.get(ghost.id);
        // An incoming load is not a local unit. Install only when every
        // outstanding unit is physically aboard and assigned to this room.
        if (!room || room.status !== 'ready' || !fitsNow(state, hull, hull.parts, [ghost])) continue;
        for (const { lot, good, n } of room.loads) ghost.made[good] += takeFrom(lot.part!, good, n);
        if (total(wanting(state, ghost))) return null;
        finish(state, hull, ghost);
        return ghost.id;
      }
      free ??= unheld(state, hull);
      if (need.some((n, g) => n > free![g])) continue;
    }
    if (!fitsNow(state, hull, hull.parts, [ghost])) continue;
    if (total(need)) pay(state, hull, ghost, need);
    finish(state, hull, ghost);
    return ghost.id;
  }
  return null;
}
/** Free goods aboard for the plans of this hull, without what is held for the core of a new ship beside it. */
function unheld(state: State, hull: Hull): Bag {
  const corp = state.corps[hull.owner];
  const claims = claimsFor(state, corp);
  const free = freeAboard(hull, claims);
  const held = hull.foundation ? undefined : reservedFor(state, corp, claims).get(hull.id);
  return held ? free.map((n, g) => Math.max(0, n - held[g])) : free;
}
const touches = (hull: Hull, cells: readonly number[]) => {
  const { solid } = planOf(hull);
  return cells.some((c) => {
    const x = c % 64,
      y = Math.floor(c / 64);
    return (
      (x > 0 && solid[c - 1]) || (x < 63 && solid[c + 1]) || (y > 0 && solid[c - 64]) || (y < 63 && solid[c + 64])
    );
  });
};
function finish(state: State, hull: Hull, ghost: Ghost) {
  const ground = groundOf(hull);
  const { part, over } = become(state, hull, ghost);
  refresh(hull);
  regroup(state, hull, ground);
  greet(state, hull, part, over);
}
/** Makes a planned module real. Whatever was brought beyond its bill is returned as `over`. */
function become(state: State, hull: Hull, ghost: Ghost): { part: Part; over: Bag } {
  hull.ghosts = hull.ghosts.filter((g) => g !== ghost);
  const part = newPart(ghost.id, ghost);
  if (part.fab) part.fab.installed = state.tick;
  part.made = bag(bomOf(ghost.type, state.project));
  if (ghost.lost) part.hp = Math.ceil(part.hp * REBUILT);
  part.priority = ghost.priority;
  begin(state, state.corps[hull.owner], part, ghost.fab);
  if (part.store && ghost.allow) part.allow = [...ghost.allow];
  if (part.store && ghost.first) part.first = true;
  hull.parts.push(part);
  record(state, 'built', hull, part);
  return { part, over: ghost.made.map((n, g) => n - part.made[g]) };
}
/** Bots move in, and everybody concerned hears of it. */
function greet(state: State, hull: Hull, part: Part, over: Bag) {
  if (total(over)) giveBack(state, hull, over, partCentre(hull, part));
  if (defOf(part).bots) moveIn(state, hull, part);
  if (defOf(part).group !== 'structure')
    notify(state, hull.owner, { code: 'moduleBuilt', urgent: false, ship: hull.id, module: part.id, type: part.type });
  if (defOf(part).group === 'project') {
    for (const corp of state.corps)
      notify(state, corp.seat, {
        code: corp.seat === hull.owner ? 'projectPart' : 'rivalProjectPart',
        urgent: corp.seat !== hull.owner,
        seat: hull.owner,
        type: part.type,
      });
  }
}

/** Looks at every hull with something planned, a few times a second. */
export function runRefits(state: State) {
  for (const hull of [...state.hulls]) {
    if ((state.tick + hull.id) % 5) continue;
    if (!unsettled(hull)) {
      // A wreck that was taken over may only have needed a repair.
      if (hull.claimed !== undefined) launch(state, hull);
      continue;
    }
    settle(state, hull);
    if (hull.foundation) launch(state, hull);
    if (!hull.ghosts.length) delete hull.launching;
  }
}
/** Tells the owner when a new hull first works on its own. */
function launch(state: State, hull: Hull) {
  const works = (test: (p: Part) => unknown) => hull.parts.some((p) => test(p) && sound(p));
  const ready = works(isCommand) && works((p) => defOf(p).reactor) && works((p) => defOf(p).bots);
  const thrusters = hull.ghosts.some((g) => defOf(g).thrust) && !works((p) => defOf(p).thrust);
  if ((!ready || thrusters || coreLeft(hull)?.length) && (hull.ghosts.length || hull.claimed !== undefined)) return;
  if (!replaying34(state) && hull.foundation && hull.ghosts.length) hull.launching = true;
  hull.foundation = false;
  delete hull.claimed;
  notify(state, hull.owner, { code: 'shipReady', urgent: false, ship: hull.id });
}

/** Lays out a new hull beside one that has bots. It exists at once, but only as a plan. */
export function buildShip(
  state: State,
  corp: Corp,
  near: Hull,
  { x, y, heading }: { x: number; y: number; heading: number },
  { name, modules }: Blueprint,
): { ok: true; hull: Hull } | { ok: false; code: RejectCode; at?: number; layout?: LayoutCode } {
  if (hullsOf(state, corp.seat).length >= MAX_SHIPS) return { ok: false, code: 'tooManyShips' };
  const layout = inspect(modules, state.project);
  if (!layout.buildable) {
    const issue = layout.issues.find((i) => i.fatal)!;
    return { ok: false, code: 'badLayout', layout: issue.code, ...(issue.at === undefined ? {} : { at: issue.at }) };
  }
  const core = coreOf(modules);
  if (!core) return { ok: false, code: 'coreApart' };
  if (distance(0, 0, x, y) > state.world.radius) return { ok: false, code: 'offMap' };
  if (!replaying46() && !launchSlow(near)) return { ok: false, code: 'launchSpeed' };
  const speed = replaying46() ? { vx: 0, vy: 0 } : atSite(near, { x, y });
  const pivot = pivotOf(modules);
  const probe = { ...newHullAt(near, name, pivot), x, y, heading, ...speed, spin: 0 };
  probe.parts = modules.map((m, i) => newPart(-1 - i, m));
  if (lockGap(near, { x, y }, state) > BOT_RANGE) return { ok: false, code: 'outOfRange' };
  if (!replaying46()) {
    if (!together(near, probe)) return { ok: false, code: 'siteSpeed' };
    // Keep a cell between the swept outlines when turning or coasting.
    if ((near.vx || near.vy || near.spin) && distance(near.x, near.y, x, y) < planOf(near).radius + planOf(probe).radius + CELL)
      return { ok: false, code: 'obstructed' };
    if (modules.some((m) => blockedRoom(state, probe, m))) return { ok: false, code: 'obstructed' };
  }
  if (blockedAt(state, probe, shapeOf(probe))) return { ok: false, code: 'obstructed' };
  // Room for the other plans of this company as well.
  for (const other of state.hulls)
    if (!other.parts.length && distance(other.x, other.y, x, y) < planOf(probe).radius + 6 * CELL)
      return { ok: false, code: 'obstructed' };
  // The core has to be paid for by what bots can take right now. Nothing is bought for it. The rest may come later.
  const free = inReach(state, corp, near, claimsFor(state, corp), probe);
  if (bag(coreBill(modules, state.project, core)).some((n, g) => n > free[g])) return { ok: false, code: 'coreShort' };
  const hull = newHull(state, corp.seat, name.slice(0, MAX_NAME), pivot);
  Object.assign(hull, { x, y, heading, ...speed, foundation: true });
  hull.ghosts = buildOrder(modules, core).map((m) => newGhost(state.nextModule++, m));
  state.hulls.push(hull);
  return { ok: true, hull };
}
const newHullAt = (near: Hull, name: string, pivot: Cell): Hull => ({ ...structuredClone(near), id: -1, name, pivot, revision: 1 });

/** The core comes first, and then everything else in a sequence that always holds together. */
function buildOrder(modules: readonly Placed[], core: readonly number[]): Placed[] {
  const order = core.map((i) => modules[i]);
  const left = modules.filter((_, i) => !core.includes(i));
  const reached = new Set(order.flatMap(cellNumbers));
  while (left.length) {
    const next = chain(left, reached, left[0]) ?? left[0];
    left.splice(left.indexOf(next), 1);
    order.push(next);
    for (const c of cellNumbers(next)) reached.add(c);
  }
  return order;
}
