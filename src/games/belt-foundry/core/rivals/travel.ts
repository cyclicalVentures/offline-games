import {
  CELL,
  RAW,
  distance,
  expand,
  flightTime,
  headingTo,
  units,
  type Command,
  type Good,
  type RawGood,
  type RockView,
  type Stock,
  type View,
} from '../../shared';
import { recover } from './recover';
import { far, homeward, isSafe, type Mind, type Survey } from './survey';
import { depotWorth, trade } from './trade';
import { dangers, healthOf } from './war';

/** Units a drill cuts a second out of ordinary rock, for guessing how long a stop takes. */
const CUTS = 1.6;
/** Units its bots fetch from outside in a second, and how far off that still works well. */
const FETCH = 2.5;
const NEAR = 30 * CELL;
/** This far it stays away from stronger ships that shoot. */
const WIDE = 110 * CELL;

/** Where the ship goes: to ore it needs, to places nobody has seen, or home when somebody shoots. */
export function travel(s: Survey): Command[] {
  const { view, mind, ship, id } = s;
  const { tick } = view;
  const go = (kind: Mind['errand']['kind'], target: number, command: Command | null): Command[] => {
    mind.errand = { kind, target, since: tick };
    mind.gain = { ore: 0, tick };
    return command ? [command] : [];
  };
  const strength = healthOf(ship);
  const hit = strength < mind.strength - 30;
  mind.strength = strength;
  const safe = isSafe(s, ship);
  const danger = safe ? [] : dangers(s);
  if (danger.length)
    for (const [rock, r] of Object.entries(view.rocks))
      if (danger.some((d) => far(d, r) < WIDE)) mind.skip[Number(rock)] = Math.max(mind.skip[Number(rock)] ?? 0, tick + 1800);
  // It stays while its ships give better than they get.
  if (hit && !safe && tick - mind.fled > 600 && (!mind.war || danger.length)) {
    mind.fled = tick;
    return go('home', 0, homeward(s, id));
  }
  const { errand } = mind;
  if (errand.kind === 'home' && ship.route.length) return [];
  // Its bots carry everything over to the second ship first.
  if (s.site && (errand.kind === 'claim' || ship.route.every((w) => w.kind === 'mine'))) return [];
  if (errand.kind === 'aside' && ship.route.length) return [];

  // Something is in the way of the next step.
  if (mind.blocked >= 2) {
    mind.blocked = 0;
    const [near] = Object.values(view.rocks).sort((a, b) => far(ship, a) - far(ship, b));
    const away = near ? Math.max(1, far(ship, near)) : 1;
    const back = 30 * CELL;
    const x = ship.x + ((ship.x - (near?.x ?? 0)) / away) * back,
      y = ship.y + ((ship.y - (near?.y ?? 0)) / away) * back;
    return go('aside', 0, { type: 'move', ship: id, x: Math.round(x), y: Math.round(y), heading: ship.heading, queue: false });
  }

  if (errand.kind === 'claim') {
    if (ship.claim !== undefined && tick - errand.since < 1500) return [];
    // Got it, or somebody else did. It does not try for the same one all the time.
    mind.skip[errand.target] = tick + 6000;
  }
  const wreck = danger.length ? null : recover(s);
  if (wreck !== null) {
    mind.laid = tick;
    return go('claim', wreck, { type: 'claim', ship: id, rock: wreck });
  }

  if (errand.kind === 'depot') {
    if (ship.route.length) return [];
    if (ship.near.depot) {
      const list = trade(s);
      if (list.length || errand === mind.errand) return list;
    }
  }

  const { wants } = s;
  if (s.slots <= 1 && units(ship.cargo.stock)) {
    const list = dump(s);
    if (list.length) return list;
  }
  if (errand.kind === 'mine') {
    const rock = view.rocks[errand.target] as RockView | undefined;
    const holds = (g: Good) => mind.left[errand.target]?.[g] ?? (rock!.ores.includes(g) ? 1 : 0);
    // A stronger ship that shoots is a reason to leave before the ore is gone.
    const useful = !!rock && !danger.some((d) => far(d, rock) < WIDE) && RAW.some((g) => wants[g] && holds(g));
    // Ore it wants has to come in while it is there. If not, something is wrong with this rock.
    const ore = RAW.reduce((n, g) => n + (wants[g] || s.stock[g] > mind.gain.ore ? s.stock[g] : 0), 0);
    if (ship.activity !== 'mining' || ore > mind.gain.ore) mind.gain = { ore, tick };
    const idle = tick - mind.gain.tick > 450;
    if (useful && s.slots > 1 && ship.route.length && !idle) return [];
    if (rock && (!ship.route.length || idle)) mind.skip[errand.target] = tick + 3000;
  }
  if (errand.kind === 'scout' && ship.route.length && tick - errand.since < 1800) return [];
  if (errand.kind === 'gather') {
    if (ship.route.length && tick - errand.since < 900) return [];
    // As long as there is less of it every few seconds the bots are at it.
    const { left } = looseBy(s, ship);
    if (left && (!mind.gain.ore || left < mind.gain.ore)) mind.gain = { ore: left, tick };
    if (left && s.slots > 1 && tick - mind.gain.tick < 250) return [];
    mind.picked = tick + 900;
  }
  if (!units(wants) && !s.scarce.length) {
    // All that is left is work in the factories. With enemies about, home is the place for that.
    const hunted = Object.values(mind.feuds).some((t) => tick - t < 6000);
    return hunted && !safe && !ship.route.length ? go('home', 0, homeward(s, id)) : [];
  }
  const { rock, worth } = bestRock(s);
  const loose = litter(s);
  if (loose && loose.worth > Math.max(worth, depotWorth(s)))
    return go('gather', 0, { type: 'move', ship: id, x: loose.x, y: loose.y, heading: null, queue: false });
  if (depotWorth(s) > worth) {
    mind.offered = false;
    return go('depot', 0, { type: 'visitDepot', ship: id, queue: false });
  }
  if (rock !== null) {
    if (errand.kind === 'mine' && errand.target === rock && ship.route.length) return [];
    return go('mine', rock, { type: 'mine', ship: id, rock, queue: false });
  }
  const spot = unseen(view, ship);
  if (!spot) return [];
  return go('scout', 0, { type: 'move', ship: id, ...spot, heading: headingTo(spot.x - ship.x, spot.y - ship.y), queue: false });
}

/** Loose goods it has a use for around a place, in units, and what they are worth in ore. */
function looseBy({ view, use, soon, mind }: Survey, at: { x: number; y: number }): { left: number; worth: number } {
  let left = 0,
    worth = 0;
  const open: Stock = { ...use };
  for (const p of Object.values(view.piles)) {
    if (!open[p.good] || mind.refuse.includes(p.good) || far(p, at) > NEAR) continue;
    const n = Math.min(p.n, open[p.good]!);
    open[p.good]! -= n;
    left += n;
    worth += n * oreIn(p.good) * (soon[p.good] ? 4 : 1);
  }
  return { left, worth };
}
/** The best place to pick up what floats about: spoils of a fight, or what somebody left behind. */
function litter(s: Survey): { x: number; y: number; worth: number } | null {
  const { view, mind, ship } = s;
  if (mind.picked > view.tick || s.slots <= 1) return null;
  let best: { x: number; y: number; worth: number } | null = null;
  const tried: { x: number; y: number }[] = [];
  for (const p of Object.values(view.piles)) {
    if (!s.use[p.good] || tried.some((t) => far(t, p) < NEAR / 2)) continue;
    tried.push(p);
    const { left, worth } = looseBy(s, p);
    if (left < 10) continue;
    // Beside it, on the side it comes from.
    const way = Math.max(1, far(ship, p));
    const off = Math.min(way, ship.radius + 6 * CELL);
    const spot = { x: Math.round(p.x + ((ship.x - p.x) / way) * off), y: Math.round(p.y + ((ship.y - p.y) / way) * off) };
    const trip = flightTime(ship.handling, way - off) ?? 1e4;
    const score = worth / (trip + 10 + left / FETCH);
    if (!best || score > best.worth) best = { ...spot, worth: score };
  }
  return best;
}
const ORE = new Map<Good, number>();
/** Ore it takes to make one. */
function oreIn(good: Good): number {
  if (!ORE.has(good)) ORE.set(good, units(expand({ [good]: 12 }).raw) / 12);
  return ORE.get(good)!;
}

function bestRock({ view, mind, ship, wants, soon }: Survey): { rock: number | null; worth: number } {
  let best: number | null = null,
    most = 0;
  for (const [key, rock] of Object.entries(view.rocks)) {
    const id = Number(key);
    if ((mind.skip[id] ?? 0) > view.tick || rock.kind !== 'asteroid') continue;
    // Out of sight it only knows what it saw last, and else guesses by size.
    const solid = rock.cells.reduce((sum, row) => sum + row.replace(/\./g, '').length, 0);
    const inside = rock.stock ?? mind.left[id];
    let value = 0,
      amount = 0;
    for (const g of rock.ores) {
      const there = inside ? (inside[g] ?? 0) : (solid * 1.8) / rock.ores.length;
      const take = Math.min(there, wants[g] ?? 0);
      amount += take;
      value += take + 3 * Math.min(there, soon[g] ?? 0);
    }
    if (!value) continue;
    const trip = flightTime(ship.handling, far(ship, rock)) ?? 1e4;
    const score = value / (trip + 10 + amount / CUTS);
    if (score > most) {
      most = score;
      best = id;
    }
  }
  return { rock: best, worth: most };
}

/** The nearest place it has not seen yet, not too close to the edge. */
export function unseen({ map }: View, ship: { x: number; y: number }): { x: number; y: number } | null {
  const { fog, radius } = map;
  let best: { x: number; y: number } | null = null,
    least = Infinity;
  fog.seen.forEach((line, row) => {
    for (let column = 0; column < line.length; column++) {
      if (line[column] === '1') continue;
      const x = -radius + (column + 0.5) * fog.tile,
        y = -radius + (row + 0.5) * fog.tile;
      const out = distance(0, 0, x, y) / radius;
      if (out > 0.88 || out < 0.2) continue;
      const cost = distance(ship.x, ship.y, x, y);
      if (cost < least) {
        least = cost;
        best = { x: Math.round(x), y: Math.round(y) };
      }
    }
  });
  return best;
}

/** Everything is full: lets go of the ore it can miss most easily, and does not take it back in. */
function dump({ ship, id, mind, soon, whole, spare }: Survey): Command[] {
  let worst: RawGood | null = null,
    most = 0;
  for (const g of RAW) {
    if (soon[g]) continue;
    const extra = (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0);
    const score = extra + (whole[g] ? 0 : 200) + (spare[g] ?? 0);
    if (extra >= 5 && score > most) {
      most = score;
      worst = g;
    }
  }
  if (!worst) return [];
  if (!mind.refuse.includes(worst)) mind.refuse.push(worst);
  const n = Math.min(20, (ship.cargo.stock[worst] ?? 0) - (ship.cargo.held[worst] ?? 0));
  return [{ type: 'jettison', ship: id, goods: { [worst]: n } }];
}
