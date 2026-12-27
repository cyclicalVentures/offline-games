import {
  CELL,
  MODULES,
  RAW,
  distance,
  expand,
  flightTime,
  headingTo,
  isProtected,
  units,
  type Command,
  type Good,
  type ModuleDef,
  type RawGood,
  type RivalShipView,
  type RockView,
  type Stock,
  type View,
} from '../../shared';
import { helm, type Branches } from './helm';
import { frontOf } from './goals';
import { recover } from './recover';
import { far, homeward, isSafe, station, type Mind, type Survey } from './survey';
import { bestStation, trade } from './trade';
import { ahead, dangers, healthOf, ready } from './war';

/** Units a drill cuts a second out of ordinary rock, for guessing how long a stop takes. */
const CUTS = 1.6;
/** Units its bots fetch from outside in a second, and how far off that still works well. */
const FETCH = 2.5;
const NEAR = 30 * CELL;
/**
 * Ore that only later steps need counts as much as ore for the present ones, next to four times that for the very next.
 * That way it stays where there is plenty. This many places in the storage rooms stay free of it.
 */
const KEEPS = 6;
/** Goods that lie for this long are nobody's. What a drill just knocked off is fetched before that. */
const LIES = 60;
/** This far it stays away from stronger ships that shoot. */
const WIDE = 110 * CELL;

/** Nobody flies closer to a station than this to look around. */
const BERTH = 40 * CELL;
/** A rock is worth this share of itself while somebody stronger was seen there within this time. */
const RISKY = 0.5;
const LATELY = 1200;
/**
 * And a rock within reach of the quasar only this much: repairs and lost cargo eat up the rest. Bolts fly off in all
 * directions, so from half way in, `CLOSE` of its reach, it is worth less the closer it is.
 */
const BOLTS = 0.25;
const CLOSE = 0.5;
/** Whoever fired at it within this time did the damage. The news of one gunman comes every 20 s. */
const JUST = 300;

/**
 * One bolt is no reason to leave, many are. First values, not tried against others: it leaves when all its rooms together
 * have less than `leave` of the strength its ship once had, or one that it cannot fly without less than `weak` percent.
 * It is done at `back`, or after `most` ticks if it cannot mend them. Then it works on, but not where the bolts come.
 */
const MEND = { leave: 0.8, weak: 40, back: 0.95, most: 1200 };
const VITAL = new Set<string>(['command', 'quarters', 'reactor', 'bigReactor']);

/** Whoever runs from somebody goes on for this long after it last saw anybody with guns. */
const FOLLOWS = 150;

/** It waits this far outside of somebody's start, this long, and then thinks of something else for a while. */
const OUTSIDE = 30 * CELL;
const WAITS = 1200;
const BORED = 3000;

/** What the main ship notices before it goes anywhere. */
interface Trip extends Survey {
  safe: boolean;
  /** Somebody shot at it since the last look. */
  hit: boolean;
  danger: RivalShipView[];
}
function setOff(s: Survey): Trip {
  const { mind, ship, view } = s;
  const strength = healthOf(ship);
  // A bolt from the quasar strikes anywhere at random. That is no reason to run away from good ore.
  const hit = strength < mind.strength - 30 && Object.values(mind.feuds).some((t) => view.tick - t < JUST);
  mind.strength = strength;
  const safe = isSafe(s, ship);
  const danger = safe ? [] : dangers(s);
  if (danger.length)
    for (const [rock, r] of Object.entries(view.rocks))
      if (danger.some((d) => far(d, r) < WIDE)) mind.skip[Number(rock)] = Math.max(mind.skip[Number(rock)] ?? 0, view.tick + 1800);
  return { ...s, safe, hit, danger };
}
/** Begins something new. */
function go({ mind, view: { tick } }: Survey, kind: Mind['errand']['kind'], target: number, command: Command): Command[] {
  mind.errand = { kind, target, since: tick };
  mind.gain = { ore: 0, tick };
  return [command];
}
const scout = (s: Survey, to: { x: number; y: number }) =>
  go(s, 'scout', 0, { type: 'move', ship: s.id, ...to, heading: headingTo(to.x - s.ship.x, to.y - s.ship.y), queue: false });
const underWay = (s: Survey) => s.ship.route.length > 0;

/** Whether bolts of the quasar come as far as this. */
const inReach = ({ map: { quasar } }: View, at: { x: number; y: number }, more = 0) =>
  !!quasar && distance(at.x, at.y, quasar.x, quasar.y) < quasar.reach + more;
/** What a place is worth next to one where no bolts come. */
const calm = (view: View, at: { x: number; y: number }, radius: number) => {
  const { quasar } = view.map;
  return quasar && inReach(view, at, radius) ? BOLTS * Math.min(1, far(quasar, at) / (CLOSE * quasar.reach)) : 1;
};
/** One of the rooms that it cannot fly without is nearly gone. */
const crippled = (ship: Survey['ship']) => Object.values(ship.modules).some((m) => VITAL.has(m.type) && m.health < MEND.weak);
/** The strength of its rooms as a share of the most its ship ever had. A room that is gone counts like one that is broken. */
function soundness({ mind, ship }: Survey): number {
  const whole = Object.values(ship.modules).map((m, i) => [i, { ...m, health: 100 }]);
  mind.full = Math.max(mind.full ?? 0, healthOf({ modules: Object.fromEntries(whole) }));
  return healthOf(ship) / Math.max(1, mind.full);
}
/** Whether it keeps out of the reach of the quasar for now, until its rooms are whole again. */
function mending(s: Survey): boolean {
  const { mind, view, ship } = s;
  const share = soundness(s);
  const weak = crippled(ship);
  if (view.tick - (mind.mends ?? -1e9) < MEND.most && (weak || share < MEND.back)) return true;
  if (!inReach(view, ship, ship.radius) || !(weak || share < MEND.leave)) return false;
  mind.mends = view.tick;
  return true;
}

/** Where the main ship goes: to ore it needs, to places nobody has seen, or home when somebody shoots. */
const WORK: Branches<Trip> = {
  /** It stays while its ships give better than they get. */
  flee: (s) => {
    const { mind, view } = s;
    if (!s.hit || s.safe || view.tick - mind.fled <= 600 || (mind.war && !s.danger.length)) return null;
    mind.fled = view.tick;
    return go(s, 'home', 0, homeward(s, s.id));
  },
  /** The way home can take four minutes. As soon as nobody follows it has better things to do, unless it is badly hurt. */
  'go home': (s) => {
    const { mind, view, ship } = s;
    if (mind.errand.kind !== 'home' || !underWay(s)) return null;
    const followed = view.tick - Math.max(mind.errand.since, mind.met) <= FOLLOWS;
    return followed || crippled(ship) || !(units(s.wants) || s.scarce.length) ? [] : null;
  },
  /** Too many bolts: it goes just outside of where they come, not home, and its bots mend it there. */
  'leave the bolts': (s) => {
    const { view, ship, id, mind } = s;
    if (!mending(s)) return null;
    if (mind.errand.kind === 'aside' && underWay(s)) return [];
    const { quasar } = view.map;
    if (quasar && inReach(view, ship, ship.radius)) {
      const way = Math.max(1, far(ship, quasar));
      const out = quasar.reach + ship.radius + NEAR;
      const spot = { x: Math.round(quasar.x + ((ship.x - quasar.x) * out) / way), y: Math.round(quasar.y + ((ship.y - quasar.y) * out) / way) };
      return go(s, 'aside', 0, { type: 'move', ship: id, ...spot, heading: null, queue: false });
    }
    // Meanwhile it digs only where no bolt comes.
    if (underWay(s) && mind.errand.kind === 'mine' && !inReach(view, view.rocks[mind.errand.target] ?? ship, ship.radius)) return null;
    const { rock } = bestRock(s, (at) => !inReach(view, at, ship.radius));
    return rock === null ? [] : go(s, 'mine', rock, { type: 'mine', ship: id, rock, queue: false });
  },
  /** Its bots carry everything over to the second ship first. */
  'build the second ship': (s) => (s.site && (s.mind.errand.kind === 'claim' || s.ship.route.every((w) => w.kind === 'mine')) ? [] : null),
  'step aside': (s) => (s.mind.errand.kind === 'aside' && underWay(s) ? [] : null),
  /** Something is in the way of the next step. */
  'make room': (s) => {
    const { mind, view, ship, id } = s;
    if (mind.blocked < 2) return null;
    mind.blocked = 0;
    const [near] = Object.values(view.rocks).sort((a, b) => far(ship, a) - far(ship, b));
    const away = near ? Math.max(1, far(ship, near)) : 1;
    const back = 30 * CELL;
    const x = ship.x + ((ship.x - (near?.x ?? 0)) / away) * back,
      y = ship.y + ((ship.y - (near?.y ?? 0)) / away) * back;
    return go(s, 'aside', 0, { type: 'move', ship: id, x: Math.round(x), y: Math.round(y), heading: ship.heading, queue: false });
  },
  /** An abandoned ship nearby that is worth having. */
  'take over a wreck': (s) => {
    const { mind, view, ship, id, danger } = s;
    const { errand } = mind;
    if (errand.kind === 'claim') {
      if (ship.claim !== undefined && view.tick - errand.since < 1500) return [];
      // Got it, or somebody else did. It does not try for the same one all the time.
      mind.skip[errand.target] = view.tick + 6000;
    }
    const wreck = danger.length ? null : recover(s);
    if (wreck === null) return null;
    mind.laid = view.tick;
    return go(s, 'claim', wreck, { type: 'claim', ship: id, rock: wreck });
  },
  trade: (s) => {
    const { errand } = s.mind;
    if (errand.kind !== 'depot') return null;
    if (underWay(s)) return [];
    if (s.ship.near.station === null) return null;
    const list = trade(s, s.ship.near.station);
    return list.length || errand === s.mind.errand ? list : null;
  },
  'drop ore': (s) => {
    const list = s.slots <= 1 && units(s.ship.cargo.stock) ? dump(s) : [];
    return list.length ? list : null;
  },
  mine: ({ mind, view, ship, slots, wants, danger }) => {
    const { errand } = mind;
    const { tick } = view;
    if (errand.kind !== 'mine') return null;
    const rock = view.rocks[errand.target] as RockView | undefined;
    const holds = (g: Good) => mind.left[errand.target]?.[g] ?? (rock!.ores.includes(g) ? 1 : 0);
    // A stronger ship that shoots is a reason to leave before the ore is gone.
    const useful = !!rock && !danger.some((d) => far(d, rock) < WIDE) && RAW.some((g) => wants[g] && !mind.refuse.includes(g) && holds(g));
    // The rock has to get smaller while it is there. If not, something is wrong with it. What is aboard says nothing
    // about that, for the machines use it up meanwhile.
    const left = rock?.stock ? units(rock.stock) : 0;
    if (ship.activity !== 'mining' || !mind.gain.ore || left < mind.gain.ore) mind.gain = { ore: left, tick };
    const idle = tick - mind.gain.tick > 450;
    if (useful && slots > 1 && ship.route.length && !idle) return [];
    if (rock && (!ship.route.length || idle)) mind.skip[errand.target] = tick + 3000;
    return null;
  },
  /** Whoever has to be stopped cannot be shot at in their start, but has to come out for ore and trade. */
  'lie in wait': (s) => {
    const { mind, view } = s;
    const { errand } = mind;
    if (errand.kind !== 'watch') return null;
    if (!ahead(view, errand.target) || !ready(s, s.ship)) return null;
    if (underWay(s)) return [];
    if (!mind.gain.ore) mind.gain = { ore: 1, tick: view.tick };
    if (view.tick - mind.gain.tick < WAITS) return [];
    mind.peace = view.tick + BORED;
    return null;
  },
  'look around': (s) => (s.mind.errand.kind === 'scout' && underWay(s) && s.view.tick - s.mind.errand.since < 1800 ? [] : null),
  'pick up goods': (s) => {
    const { mind, view, ship } = s;
    const { tick } = view;
    if (mind.errand.kind !== 'gather') return null;
    if (underWay(s) && tick - mind.errand.since < 900) return [];
    // As long as there is less of it every few seconds the bots are at it.
    const { left } = looseBy(s, ship);
    if (left && (!mind.gain.ore || left < mind.gain.ore)) mind.gain = { ore: left, tick };
    if (left && s.slots > 1 && tick - mind.gain.tick < 250) return [];
    mind.picked = tick + 900;
    return null;
  },
  /** All that is left is work in the factories. With enemies about, home is the place for that. */
  wait: (s) => {
    if (units(s.wants) || s.scarce.length) return null;
    const hunted = Object.values(s.mind.feuds).some((t) => s.view.tick - t < 6000);
    return hunted && !s.safe && !underWay(s) ? go(s, 'home', 0, homeward(s, s.id)) : [];
  },
  /** Nothing is under way. It takes whatever pays best. */
  choose: (s) => {
    const { mind, view, ship, id } = s;
    const post = lookout(s);
    if (post) return go(s, 'watch', mind.goal.prey!, { type: 'move', ship: id, ...post, heading: null, queue: false });
    // Something it needs is in no rock it knows of. Between two rocks it has a look at places it has not seen.
    const { kind } = mind.errand;
    const spot = mind.goal.kind !== 'ore' || kind === 'scout' ? null : unseen(view, ship);
    if (spot) return scout(s, spot);
    const { rock, worth } = bestRock(s);
    const loose = litter(s);
    const market = bestStation(s);
    if (loose && loose.worth > Math.max(worth, market.worth))
      return go(s, 'gather', 0, { type: 'move', ship: id, x: loose.x, y: loose.y, heading: null, queue: false });
    if (market.worth > worth) {
      mind.offered = false;
      return go(s, 'depot', market.station, { type: 'visitDepot', ship: id, station: market.station, queue: false });
    }
    if (rock !== null) {
      if (mind.errand.kind === 'mine' && mind.errand.target === rock && underWay(s)) return [];
      return go(s, 'mine', rock, { type: 'mine', ship: id, rock, queue: false });
    }
    const place = unseen(view, ship);
    return place ? scout(s, place) : [];
  },
};
export const travel = (s: Survey): Command[] => helm(setOff(s), 'main', WORK);

/** Where to wait for whoever has to be stopped: right outside of their start, on their way to trade. */
function lookout(s: Survey): { x: number; y: number } | null {
  const { prey, kind } = s.mind.goal;
  if (kind !== 'raid' || prey === null || !ready(s, s.ship)) return null;
  const { x, y, radius } = s.view.map.zones[prey];
  const depot = station(s.view, { x, y });
  const way = Math.max(1, distance(x, y, depot.x, depot.y));
  const out = radius + OUTSIDE;
  return { x: Math.round(x + ((depot.x - x) * out) / way), y: Math.round(y + ((depot.y - y) * out) / way) };
}

/** Loose goods it has a use for around a place, in units, and what they are worth in ore. */
function looseBy({ view, use, soon, mind }: Survey, at: { x: number; y: number }): { left: number; worth: number } {
  let left = 0,
    worth = 0;
  const open: Stock = { ...use };
  for (const p of Object.values(view.piles)) {
    if (!open[p.good] || mind.refuse.includes(p.good) || view.tick - p.end < LIES || far(p, at) > NEAR) continue;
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
  const hurt = soundness(s) < MEND.leave;
  let best: { x: number; y: number; worth: number } | null = null;
  const tried: { x: number; y: number }[] = [];
  for (const p of Object.values(view.piles)) {
    if (!s.use[p.good] || (hurt && inReach(view, p, ship.radius)) || view.tick - p.end < LIES || tried.some((t) => far(t, p) < NEAR / 2)) continue;
    tried.push(p);
    const { left, worth } = looseBy(s, p);
    if (left < 10) continue;
    // Beside it, on the side it comes from.
    const way = Math.max(1, far(ship, p));
    const off = Math.min(way, ship.radius + 6 * CELL);
    const spot = { x: Math.round(p.x + ((ship.x - p.x) / way) * off), y: Math.round(p.y + ((ship.y - p.y) / way) * off) };
    const trip = flightTime(ship.handling, way - off) ?? 1e4;
    const score = (calm(view, spot, ship.radius) * worth) / (trip + 10 + left / FETCH);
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

/** Armed ships that beat its own, as far as it knows, where it saw them last. Whoever stays near one of them may lose rooms and cargo. */
function stronger({ view, mind, ship }: Survey): { x: number; y: number }[] {
  const front = frontOf(ship);
  return Object.entries(mind.sights).flatMap(([key, { need, tick, owner }]) => {
    const at = view.ships[Number(key)] ?? view.contacts[Number(key)];
    return at && need !== null && need > front && view.tick - tick < LATELY && view.corps[owner].truce === null && !isProtected(view.map, at) ? [at] : [];
  });
}

interface Stop {
  id: number;
  rock: RockView;
  score: number;
  /** Ingredients for the next two steps that this stop would cover. */
  near: Stock;
}

/** Compare pairs among the six strongest stops. A short second hop for a missing
 * ingredient can finish a batch sooner than another load of the same ore. */
function pairStops(s: Survey, stops: Stop[]) {
  const speed = Math.max(CELL, s.ship.handling.speed);
  let best = stops[0], high = 0;
  for (const first of stops) {
    let extra = 0;
    for (const next of stops) {
      if (next === first) continue;
      let fills = 0, wanted = 0;
      for (const g of RAW) {
        const lacks = Math.max(0, (s.soon[g] ?? 0) - (first.near[g] ?? 0));
        fills += Math.min(lacks, next.near[g] ?? 0);
        wanted += lacks;
      }
      if (!fills) continue;
      const seconds = far(first.rock, next.rock) / speed + fills / CUTS + 10;
      extra = Math.max(extra, Math.min(next.score, (4 * fills) / seconds) * (fills / wanted));
    }
    const score = first.score + extra * 0.35;
    if (score > high) [best, high] = [first, score];
  }
  return best;
}

export function bestRock(s: Survey, fits: (rock: RockView) => boolean = () => true): { rock: number | null; worth: number } {
  const { view, mind, ship, wants, soon, whole, slots } = s;
  /** Units of ore for later that there is room for. */
  const room = Math.max(0, slots - KEEPS) * (MODULES.storage as ModuleDef).storage!.size;
  const threats = stronger(s);
  const hurt = soundness(s) < MEND.leave;
  const stops: Stop[] | null = s.difficulty === 'expert' && slots > KEEPS ? [] : null;
  let best: number | null = null,
    most = 0;
  for (const [key, rock] of Object.entries(view.rocks)) {
    const id = Number(key);
    if ((mind.skip[id] ?? 0) > view.tick || rock.kind !== 'asteroid' || !fits(rock)) continue;
    if (hurt && inReach(view, rock, ship.radius)) continue;
    // Out of sight it only knows what it saw last, and else guesses by size.
    const solid = rock.cells.reduce((sum, row) => sum + row.replace(/\./g, '').length, 0);
    const inside = rock.stock ?? mind.left[id];
    const near: Stock | null = stops ? {} : null;
    let value = 0,
      amount = 0,
      later = 0;
    for (const g of rock.ores) {
      const there = inside ? (inside[g] ?? 0) : (solid * 1.8) / rock.ores.length;
      // Its storage rooms would not take it in.
      if (mind.refuse.includes(g)) continue;
      const take = Math.min(there, wants[g] ?? 0);
      if (near) near[g] = Math.min(there, soon[g] ?? 0);
      amount += take;
      value += take + 3 * Math.min(there, soon[g] ?? 0);
      later += Math.max(0, Math.min(there, whole[g] ?? 0) - take);
    }
    later = Math.min(later, room);
    amount += later;
    value += later;
    if (!value) continue;
    const trip = flightTime(ship.handling, far(ship, rock)) ?? 1e4;
    const risk = !isProtected(view.map, rock) && threats.some((t) => far(t, rock) < WIDE) ? RISKY : 1;
    const score = (calm(view, rock, ship.radius) * risk * value) / (trip + 10 + amount / CUTS);
    if (stops && near && (stops.length < 6 || score > stops[5].score)) {
      stops.push({ id, rock, score, near });
      stops.sort((a, b) => b.score - a.score || a.id - b.id);
      if (stops.length > 6) stops.pop();
    }
    if (score > most) {
      most = score;
      best = id;
    }
  }
  if (stops && stops.length > 1) best = pairStops(s, stops).id;
  return { rock: best, worth: most };
}

/** The nearest place it has not seen yet, not too close to the edge and not where a station is. Where bolts come it looks last. */
export function unseen(view: View, ship: { x: number; y: number }): { x: number; y: number } | null {
  const { fog, radius } = view.map;
  let best: { x: number; y: number } | null = null,
    least = Infinity;
  fog.seen.forEach((line, row) => {
    for (let column = 0; column < line.length; column++) {
      if (line[column] === '1') continue;
      const x = -radius + (column + 0.5) * fog.tile,
        y = -radius + (row + 0.5) * fog.tile;
      if (distance(0, 0, x, y) > 0.88 * radius) continue;
      const depot = station(view, { x, y });
      if (far(depot, { x, y }) < depot.radius + BERTH) continue;
      const cost = distance(ship.x, ship.y, x, y) + (inReach(view, { x, y }) ? 2 * radius : 0);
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
