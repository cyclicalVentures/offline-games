import {
  ARC,
  CELL,
  GRID_MAX,
  GRID_MIN,
  TICK_RATE,
  TURN,
  cellNumber,
  distance,
  headingTo,
  toHull,
  toWorld,
  turnBetween,
  wrapHeading,
  type Cell,
} from '../shared';
import { STEEL } from './bag';
import { hurt } from './damage';
import {
  atPeace,
  defOf,
  draw,
  hullOf,
  muzzle,
  partCentre,
  partOf,
  planOf,
  steerable,
} from './hull';
import { notify } from './notices';
import { GRUDGE, TRUCE } from './rules';
import { manned, piloted } from './staff';
import type { Hull, Part, Shot, State } from './state';

/** Ticks between two looks for a target. */
const LOOK = 5;
/** A landed shot stays this long, so that everyone gets to see it. */
const TRACE = 10;
/** How far past its aim a shot still flies. */
const PAST = 6 * CELL;
/** What breaks off floats this far from the hull, back where the shot came from. */
const FLOAT = 3 * CELL;

/** Every gun fires before any shot lands, so nobody gains from coming first. */
export function runCombat(state: State) {
  for (const corp of state.corps) {
    // Switching a cabin off or taking it apart does not count, or it would be a way to hide.
    if (state.hulls.some((h) => h.owner === corp.seat && steerable(h))) corp.exposed = false;
    // A crippled company gets the time to repair a ship and bring it home.
    else if (!corp.exposed) corp.truce = state.tick + TRUCE;
  }
  for (const hull of state.hulls) {
    const { guns, interceptors } = planOf(hull);
    for (const list of [guns, interceptors]) for (const part of list) if (part.timer) part.timer--;
    if (!guns.length) {
      hull.target = null;
      continue;
    }
    if (hull.target && !inSight(state, hull, hull.target.hull)) hull.target = null;
    if (!(state.tick % LOOK)) hull.target = pickTarget(state, hull);
    const target = hull.target && hullOf(state, hull.target.hull);
    if (target && piloted(state, hull) && !atPeace(state, hull) && !atPeace(state, target))
      for (const gun of guns) fire(state, hull, gun, target);
  }
  for (const shot of state.shots) if (shot.result === 'flying') intercept(state, shot);
  for (const shot of state.shots) if (shot.result === 'flying' && shot.lands <= state.tick) land(state, shot);
  state.shots = state.shots.filter((s) => s.result === 'flying' || state.tick - s.lands < TRACE);
}

const inSight = (state: State, hull: Hull, target: number) =>
  state.corps[hull.owner].contacts.some((c) => c.hull === target && c.live);

/** The module it was ordered to attack, or the nearest rival in range that its stance lets it fire at. */
function pickTarget(state: State, hull: Hull): Hull['target'] {
  const [order] = hull.route;
  if (order?.kind === 'attack' && inSight(state, hull, order.target!))
    return { hull: order.target!, part: order.aim! };
  if (hull.stance === 'hold' || atPeace(state, hull)) return null;
  const range = Math.max(...planOf(hull).guns.map((gun) => defOf(gun).weapon!.range));
  const grudges = new Set(
    state.hulls.flatMap(({ owner, provoked }) =>
      owner === hull.owner && provoked && state.tick - provoked.tick < GRUDGE ? [provoked.hull] : [],
    ),
  );
  let best: Hull | null = null,
    near = Infinity;
  for (const contact of state.corps[hull.owner].contacts) {
    if (!contact.live || (hull.stance === 'defend' && !grudges.has(contact.hull))) continue;
    const far = distance(hull.x, hull.y, contact.x, contact.y);
    if (far >= near || far > range + planOf(hull).radius + contact.radius) continue;
    const rival = hullOf(state, contact.hull);
    if (!rival?.parts.length || atPeace(state, rival)) continue;
    near = far;
    best = rival;
  }
  return best && { hull: best.id, part: null };
}

function fire(state: State, hull: Hull, gun: Part, target: Hull) {
  const weapon = defOf(gun).weapon!;
  if (gun.timer || !manned(state, gun) || gun.energy < weapon.energy) return;
  if (gun.input && gun.input[STEEL] < weapon.steel) return;
  const from = muzzle(hull, gun);
  // An order names one module, and nothing else will do. Without one it takes whatever is closest.
  const { part: aim } = hull.target!;
  const part = aim === null ? (nearest(target, from) ?? undefined) : partOf(target, aim);
  if (!part) return;
  const at = partCentre(target, part);
  const far = distance(from.x, from.y, at.x, at.y);
  if (far > weapon.range || !bears(hull, gun, from, at)) return;
  spend(state, hull, gun);
  // Projectiles aim at where the target will be if it keeps going the same way.
  const flight = weapon.speed ? far / weapon.speed : 0;
  state.shots.push({
    id: state.nextShot++,
    weapon: gun.type,
    owner: hull.owner,
    from: { hull: hull.id, x: Math.round(from.x), y: Math.round(from.y) },
    target: { hull: target.id, part: part.id },
    x: Math.round(at.x + target.vx * flight),
    y: Math.round(at.y + target.vy * flight),
    fired: state.tick,
    lands: state.tick + Math.ceil(flight * TICK_RATE),
    damage: weapon.damage,
    result: 'flying',
  });
}
/** Guns turn up to `ARC` to either side of where their front faces. */
export function bears(hull: Hull, gun: Part, from: Cell, at: Cell): boolean {
  const facing = wrapHeading(hull.heading + (gun.rot * TURN) / 4);
  return Math.abs(turnBetween(facing, headingTo(at.x - from.x, at.y - from.y))) <= ARC;
}
/** One shot's energy and steel, and the wait for the next one. */
function spend(state: State, hull: Hull, gun: Part) {
  const { energy, steel, reload } = defOf(gun).weapon!;
  draw(state, hull, gun, energy);
  if (steel) {
    gun.input![STEEL] -= steel;
    state.ledger.fired[STEEL] += steel;
  }
  gun.timer = reload * TICK_RATE;
}
function nearest(hull: Hull, from: Cell): Part | null {
  let best: Part | null = null,
    near = Infinity;
  for (const part of hull.parts) {
    const at = partCentre(hull, part);
    const far = distance(from.x, from.y, at.x, at.y);
    if (far < near) {
      near = far;
      best = part;
    }
  }
  return best;
}

/** An interceptor on the target's side spends one steel to stop a projectile on its way. */
function intercept(state: State, shot: Shot) {
  const target = hullOf(state, shot.target.hull);
  // Beams arrive at once, so there is nothing to stop.
  if (!target || shot.lands <= shot.fired) return;
  const share = Math.min(1, (state.tick - shot.fired) / (shot.lands - shot.fired));
  const x = Math.round(shot.from.x + (shot.x - shot.from.x) * share),
    y = Math.round(shot.from.y + (shot.y - shot.from.y) * share);
  for (const hull of state.hulls) {
    if (hull.owner !== target.owner) continue;
    for (const part of planOf(hull).interceptors) {
      const { range, energy, steel } = defOf(part).weapon!;
      if (part.timer || !manned(state, part) || part.energy < energy || part.input![STEEL] < steel) continue;
      const from = partCentre(hull, part);
      if (distance(from.x, from.y, x, y) > range) continue;
      spend(state, hull, part);
      Object.assign(shot, { x, y, lands: state.tick, result: 'intercepted' });
      provoke(state, target, shot);
      state.shots.push({
        ...shot,
        id: state.nextShot++,
        weapon: part.type,
        owner: hull.owner,
        from: { hull: hull.id, x: Math.round(from.x), y: Math.round(from.y) },
        target: { hull: shot.from.hull, part: 0 },
        fired: state.tick,
        damage: 0,
        result: 'hit',
      });
      return;
    }
  }
}

function land(state: State, shot: Shot) {
  shot.result = 'missed';
  const target = hullOf(state, shot.target.hull);
  // It got away into a protected zone, or somebody else was faster.
  if (!target || atPeace(state, target)) return;
  provoke(state, target, shot);
  const hit = firstHit(target, shot.from, shot);
  if (!hit) return;
  const { at, part } = hit;
  const left = absorb(state, target, at, shot.damage);
  shot.result = left ? 'hit' : 'shielded';
  shot.x = Math.round(at.x);
  shot.y = Math.round(at.y);
  shot.struck = { hull: target.id, part: part.id };
  if (!left) return;
  const far = Math.max(1, distance(shot.from.x, shot.from.y, at.x, at.y));
  const back = Math.min(far, FLOAT) / far;
  hurt(state, target, part, left, {
    x: at.x + (shot.from.x - at.x) * back,
    y: at.y + (shot.from.y - at.y) * back,
  });
}
function provoke(state: State, hull: Hull, shot: Shot) {
  hull.provoked = { hull: shot.from.hull, tick: state.tick };
  notify(state, hull.owner, { code: 'attacked', urgent: true, ship: hull.id, seat: shot.owner });
}

/** The first solid part on a straight line, so plating protects whatever is behind it. */
function firstHit(hull: Hull, from: Cell, to: Cell): { part: Part; at: Cell } | null {
  const plan = planOf(hull);
  const a = toHull(hull, hull.pivot, from),
    b = toHull(hull, hull.pivot, to);
  const far = Math.max(1, distance(a.x, a.y, b.x, b.y));
  const dx = (b.x - a.x) / far,
    dy = (b.y - a.y) / far;
  const start = Math.max(0, distance(a.x, a.y, hull.pivot.x, hull.pivot.y) - plan.radius - CELL);
  for (let d = start; d <= far + PAST; d += CELL / 4) {
    const point = { x: a.x + dx * d, y: a.y + dy * d };
    const x = Math.floor(point.x / CELL),
      y = Math.floor(point.y / CELL);
    if (x < GRID_MIN || y < GRID_MIN || x > GRID_MAX || y > GRID_MAX) continue;
    const part = plan.at.get(cellNumber(x, y));
    if (part) return { part, at: toWorld(hull, hull.pivot, point) };
  }
  return null;
}

/** Shields that cover the spot soak up what their stored energy allows. Returns the damage left. */
function absorb(state: State, hull: Hull, at: Cell, damage: number): number {
  for (const part of planOf(hull).shields) {
    if (!damage || !manned(state, part)) continue;
    const { radius, energyPerDamage } = defOf(part).shield!;
    const centre = partCentre(hull, part);
    if (distance(centre.x, centre.y, at.x, at.y) > radius) continue;
    const n = Math.min(damage, Math.floor(part.energy / energyPerDamage));
    draw(state, hull, part, n * energyPerDamage);
    damage -= n;
  }
  return damage;
}
