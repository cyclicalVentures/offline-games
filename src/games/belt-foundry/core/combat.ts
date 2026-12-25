import {
  CELL,
  TICK_RATE,
  TURN,
  distance,
  headingTo,
  turnBetween,
  wrapHeading,
  type Cell,
} from '../shared';
import { STEEL } from './bag';
import { firstOnLine, inViewOf, spares, type Contact } from './cover';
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
import type { Hull, Part, Rock, Shot, State } from './state';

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
  // The same goes for interceptors.
  for (const shot of state.shots) if (shot.result === 'flying') intercept(state, shot);
  for (const shot of state.shots) if (shot.result === 'flying') travel(state, shot);
  state.shots = state.shots.filter((s) => s.result === 'flying' || state.tick - s.lands < TRACE);
}

const inSight = (state: State, hull: Hull, target: number) =>
  state.corps[hull.owner].contacts.some((c) => c.hull === target && c.live);

/**
 * The module it was ordered to attack, or the nearest rival in range that its
 * stance lets it fire at. One behind cover only when there is nobody else.
 */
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
  const list: { rival: Hull; far: number }[] = [];
  for (const contact of state.corps[hull.owner].contacts) {
    if (!contact.live || (hull.stance === 'defend' && !grudges.has(contact.hull))) continue;
    const far = distance(hull.x, hull.y, contact.x, contact.y);
    if (far > range + planOf(hull).radius + contact.radius) continue;
    const rival = hullOf(state, contact.hull);
    if (rival?.parts.length && !atPeace(state, rival)) list.push({ rival, far });
  }
  if (!list.length) return null;
  list.sort((a, b) => a.far - b.far);
  const inTheOpen = ({ rival }: { rival: Hull }) =>
    planOf(hull).guns.some((gun) => {
      const line = lineTo(state, hull, gun, rival, null);
      return line && !line.cover;
    });
  const { rival } = (list.length > 1 && list.find(inTheOpen)) || list[0];
  return { hull: rival.id, part: null };
}

/** What a gun can aim at right now. */
interface Line {
  part: Part;
  from: Cell;
  /** Where the shot goes, and how many seconds it takes. */
  to: Cell;
  flight: number;
  /** What lies in between and makes the gunner hold fire: rock, or a ship that should not get hurt. */
  cover: Rock | Hull | null;
}
/**
 * The module a gun would fire at. An order names one, and nothing else will do.
 * Without one it takes the closest, or the closest without cover.
 */
function lineTo(state: State, hull: Hull, gun: Part, target: Hull, aim: number | null): Line | null {
  const weapon = defOf(gun).weapon!;
  const from = muzzle(hull, gun);
  const counts = inViewOf(state, hull.owner);
  const spared = spares(state, hull, target, aim !== null);
  const around = bodiesFor(state, hull.id);
  const line = (part: Part): Line | null => {
    const at = partCentre(target, part);
    const far = distance(from.x, from.y, at.x, at.y);
    if (far > weapon.range || !bears(hull, gun, from, at)) return null;
    // Projectiles aim at where the target will be if it keeps going the same way.
    const flight = weapon.speed ? far / weapon.speed : 0;
    const to = { x: Math.round(at.x + target.vx * flight), y: Math.round(at.y + target.vy * flight) };
    const first = firstOnLine(around, from, to, { counts });
    const cover = first?.rock ?? (first?.hull && spared(first.hull) ? first.hull : null);
    return { part, from, to, flight, cover };
  };
  if (aim !== null) {
    const part = partOf(target, aim);
    return part ? line(part) : null;
  }
  const near = nearest(target, from);
  const first = near && line(near);
  if (!first?.cover) return first;
  const far = (part: Part) => {
    const at = partCentre(target, part);
    return distance(from.x, from.y, at.x, at.y);
  };
  const rest = target.parts.map((part) => ({ part, far: far(part) })).sort((a, b) => a.far - b.far);
  for (const { part } of rest) {
    const other = line(part);
    if (other && !other.cover) return other;
  }
  return first;
}
/** Everything a shot from this ship can hit. It leaves over the ship's own deck. */
const bodiesFor = (state: State, shooter: number) => [...state.hulls.filter((h) => h.id !== shooter), ...state.rocks];
/** The rock or the ship that keeps a gun from firing at the ship's target, if there is one. */
export function covered(state: State, hull: Hull, gun: Part): Rock | Hull | null {
  const target = hull.target && hullOf(state, hull.target.hull);
  if (!target || !defOf(gun).weapon!.damage) return null;
  return lineTo(state, hull, gun, target, hull.target!.part)?.cover ?? null;
}

function fire(state: State, hull: Hull, gun: Part, target: Hull) {
  const weapon = defOf(gun).weapon!;
  if (gun.timer || !manned(state, gun) || gun.energy < weapon.energy) return;
  if (gun.input && gun.input[STEEL] < weapon.steel) return;
  const line = lineTo(state, hull, gun, target, hull.target!.part);
  // Nobody wastes a shot on a rock they can see, or fires into a friend.
  if (!line || line.cover) return;
  const { part, from, to, flight } = line;
  spend(state, hull, gun);
  state.shots.push({
    id: state.nextShot++,
    weapon: gun.type,
    owner: hull.owner,
    from: { hull: hull.id, part: gun.id, x: Math.round(from.x), y: Math.round(from.y) },
    target: { hull: target.id, part: part.id },
    x: to.x,
    y: to.y,
    fired: state.tick,
    lands: state.tick + Math.ceil(flight * TICK_RATE),
    damage: weapon.damage,
    result: 'flying',
  });
}
/** Whether a gun can turn far enough from where its front faces. */
export function bears(hull: Hull, gun: Part, from: Cell, at: Cell): boolean {
  const facing = wrapHeading(hull.heading + (gun.rot * TURN) / 4);
  return Math.abs(turnBetween(facing, headingTo(at.x - from.x, at.y - from.y))) <= defOf(gun).weapon!.arc;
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

/** Where a projectile is at a tick, on its way to where it was aimed. */
function placeAt(shot: Shot, tick: number): Cell {
  const share = Math.max(0, Math.min(1, (tick - shot.fired) / (shot.lands - shot.fired)));
  return {
    x: Math.round(shot.from.x + (shot.x - shot.from.x) * share),
    y: Math.round(shot.from.y + (shot.y - shot.from.y) * share),
  };
}
const isBeam = (shot: Shot) => shot.lands <= shot.fired;
/**
 * What stops a shot in this tick, if anything does. It is the first solid thing
 * on its way, whatever it was aimed at. A beam goes all the way at once, and a
 * projectile that arrives flies on a little.
 */
function contact(state: State, shot: Shot): Contact | null {
  const moving = !isBeam(shot);
  if (moving && shot.fired === state.tick) return null;
  const start = moving ? placeAt(shot, state.tick - 1) : shot.from;
  const end = shot.lands <= state.tick ? beyond(shot) : placeAt(shot, state.tick);
  return firstOnLine(bodiesFor(state, shot.from.hull), start, end, { moving });
}
/** How far a shot that hits nothing still goes. */
function beyond({ from, x, y }: Shot): Cell {
  const far = Math.max(1, distance(from.x, from.y, x, y));
  return { x: x + ((x - from.x) / far) * PAST, y: y + ((y - from.y) / far) * PAST };
}

/**
 * An interceptor spends one steel to stop a projectile on its way to a ship of
 * its company, or just before it hits one that got in between.
 */
function intercept(state: State, shot: Shot) {
  // Beams arrive at once, so there is nothing to stop.
  if (isBeam(shot)) return;
  const met = contact(state, shot);
  if (met?.rock) return;
  const at = met?.at ?? placeAt(shot, state.tick);
  const x = Math.round(at.x),
    y = Math.round(at.y);
  const owners = [hullOf(state, shot.target.hull)?.owner, met?.hull.owner];
  for (const hull of state.hulls) {
    if (hull.owner === shot.owner || !owners.includes(hull.owner)) continue;
    for (const part of planOf(hull).interceptors) {
      const { range, energy, steel } = defOf(part).weapon!;
      if (part.timer || !manned(state, part) || part.energy < energy || part.input![STEEL] < steel) continue;
      const from = partCentre(hull, part);
      if (distance(from.x, from.y, x, y) > range || firstOnLine(state.rocks, from, { x, y })) continue;
      spend(state, hull, part);
      Object.assign(shot, { x, y, lands: state.tick, result: 'intercepted' });
      blame(state, shot, met?.hull);
      state.shots.push({
        ...shot,
        id: state.nextShot++,
        weapon: part.type,
        owner: hull.owner,
        from: { hull: hull.id, part: part.id, x: Math.round(from.x), y: Math.round(from.y) },
        target: { hull: shot.from.hull, part: 0 },
        fired: state.tick,
        damage: 0,
        result: 'hit',
      });
      return;
    }
  }
}

/** Takes a shot on by one tick. Whatever it meets ends it, so it never hits twice. */
function travel(state: State, shot: Shot) {
  const met = contact(state, shot);
  if (!met) {
    if (shot.lands > state.tick) return;
    shot.result = 'missed';
    blame(state, shot);
    return;
  }
  const { at, hull } = met;
  Object.assign(shot, { x: Math.round(at.x), y: Math.round(at.y), lands: state.tick });
  if (!hull) {
    // Nothing happens to the rock.
    Object.assign(shot, { result: 'blocked', rock: met.rock.id });
    blame(state, shot);
    return;
  }
  const { part } = met;
  shot.struck = { hull: hull.id, part: part.id };
  blame(state, shot, hull);
  if (atPeace(state, hull)) {
    shot.result = 'blocked';
    return;
  }
  const left = absorb(state, hull, at, shot);
  shot.result = left ? 'hit' : 'shielded';
  if (!left) return;
  const far = Math.max(1, distance(shot.from.x, shot.from.y, at.x, at.y));
  const back = Math.min(far, FLOAT) / far;
  hurt(state, hull, part, left, {
    x: at.x + (shot.from.x - at.x) * back,
    y: at.y + (shot.from.y - at.y) * back,
  });
}
/** The ship it was meant for and the one it came down on both hold it against the shooter. */
function blame(state: State, shot: Shot, struck?: Hull) {
  for (const hull of new Set([hullOf(state, shot.target.hull), struck])) {
    if (!hull || hull.owner === shot.owner || atPeace(state, hull)) continue;
    hull.provoked = { hull: shot.from.hull, tick: state.tick };
    notify(state, hull.owner, { code: 'attacked', urgent: true, ship: hull.id, seat: shot.owner });
  }
}

/** Shields that cover the spot soak up what their stored energy allows. Returns the damage left. */
function absorb(state: State, hull: Hull, at: Cell, shot: Shot): number {
  let { damage } = shot;
  for (const part of planOf(hull).shields) {
    if (!damage || !manned(state, part)) continue;
    const { radius, energyPerDamage } = defOf(part).shield!;
    const centre = partCentre(hull, part);
    if (distance(centre.x, centre.y, at.x, at.y) > radius) continue;
    const n = Math.min(damage, Math.floor(part.energy / energyPerDamage));
    if (n) shot.shield ??= part.id;
    draw(state, hull, part, n * energyPerDamage);
    damage -= n;
  }
  return damage;
}
