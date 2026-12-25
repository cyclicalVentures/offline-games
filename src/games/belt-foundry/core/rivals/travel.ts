import {
  CELL,
  MODULES,
  RAW,
  distance,
  flightTime,
  headingTo,
  units,
  type Command,
  type Good,
  type RawGood,
  type RockView,
} from '../../shared';
import { far, type Mind, type Survey } from './survey';
import { depotWorth, trade } from './trade';

/** Units a drill cuts a second out of ordinary rock, for guessing how long a stop takes. */
const CUTS = 1.6;

/** Where the ship goes: to ore it needs, to places nobody has seen, or home when somebody shoots. */
export function travel(s: Survey): Command[] {
  const { view, mind, ship, id } = s;
  const { tick } = view;
  const go = (kind: Mind['errand']['kind'], target: number, command: Command | null): Command[] => {
    mind.errand = { kind, target, since: tick };
    mind.gain = { ore: 0, tick };
    return command ? [command] : [];
  };
  const home = view.map.zones[view.seat];
  const strength = Object.values(ship.modules).reduce((n, m) => n + (m.health * MODULES[m.type].integrity) / 100, 0);
  const hit = strength < mind.strength - 30;
  mind.strength = strength;
  const safe = distance(ship.x, ship.y, home.x, home.y) < home.radius * 0.8;
  if (hit && !safe && tick - mind.fled > 600) {
    mind.fled = tick;
    return go('home', 0, { type: 'move', ship: id, x: Math.round(home.x), y: Math.round(home.y), heading: null, queue: false });
  }
  const { errand } = mind;
  if (errand.kind === 'home' && ship.route.length) return [];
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
    const useful = !!rock && RAW.some((g) => wants[g] && holds(g));
    // Ore it wants has to come in while it is there. If not, something is wrong with this rock.
    const ore = RAW.reduce((n, g) => n + (wants[g] || s.stock[g] > mind.gain.ore ? s.stock[g] : 0), 0);
    if (ship.activity !== 'mining' || ore > mind.gain.ore) mind.gain = { ore, tick };
    const idle = tick - mind.gain.tick > 450;
    if (useful && s.slots > 1 && ship.route.length && !idle) return [];
    if (rock && (!ship.route.length || idle)) mind.skip[errand.target] = tick + 3000;
  }
  if (errand.kind === 'scout' && ship.route.length && tick - errand.since < 1800) return [];
  if (!units(wants) && !s.scarce.length) return [];
  const { rock, worth } = bestRock(s);
  if (depotWorth(s) > worth) {
    mind.offered = false;
    return go('depot', 0, { type: 'visitDepot', ship: id, queue: false });
  }
  if (rock !== null) {
    if (errand.kind === 'mine' && errand.target === rock && ship.route.length) return [];
    return go('mine', rock, { type: 'mine', ship: id, rock, queue: false });
  }
  const spot = unseen(s);
  if (!spot) return [];
  return go('scout', 0, { type: 'move', ship: id, ...spot, heading: headingTo(spot.x - ship.x, spot.y - ship.y), queue: false });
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
function unseen({ view, ship }: Survey): { x: number; y: number } | null {
  const { fog, radius } = view.map;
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
