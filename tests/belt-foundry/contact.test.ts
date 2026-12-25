import { describe, expect, it } from 'vitest';
import {
  CELL,
  STARTER,
  TURN,
  cosine,
  distance,
  headingTo,
  sine,
  ticks,
  wrapHeading,
  type Blueprint,
} from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { cargoOf, massOf, partOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { dockPose } from '../../src/games/belt-foundry/core/places';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { put, table, walk } from './table';

/** Beyond every protected zone. */
const SPACE = 220 * CELL;
/** A sound ship that weighs four times as much as a starter once its holds are full. */
const FREIGHTER: Blueprint = {
  name: 'Freighter',
  modules: [
    ...walk(0, 0, 11),
    put('heavyThruster', -2, -1, 2),
    put('cabin', 1, -1),
    put('smallQuarters', 3, -1),
    put('reactor', 5, -1),
    put('reactor', 7, -1),
    put('largeHold', 9, -2),
    put('largeHold', 0, 1),
    put('largeHold', 3, 1),
    put('airlock', 7, 1, 1),
    put('airlock', 12, 0),
  ],
};
/** Hardly heavier than a starter, with four times its thrust and brakes. */
const TUG: Blueprint = {
  name: 'Tug',
  modules: [
    ...STARTER.modules,
    put('thruster', 0, 3, 2),
    put('thruster', 0, -1, 2),
    put('thruster', 0, 5, 2),
  ],
};
type Table = ReturnType<typeof table>;
const at = ({ x, y }: { x: number; y: number }) => ({ x, y });
const far = (a: Hull, b: Hull) => distance(a.x, a.y, b.x, b.y) / CELL;
/** There, give or take a last nudge. */
const isAt = (hull: Hull, x: number, y: number) => distance(hull.x, hull.y, x, y) <= CELL / 4;

function freighter(t: Table, seat: number, x: number, y: number, full = true) {
  const hull = t.spawn(seat, FREIGHTER, x, y);
  if (full) t.give(seat, { iron: 240 }, hull);
  return hull;
}
const go = (t: Table, hull: Hull, x: number, y: number) =>
  t.order(hull.owner, {
    type: 'move',
    moves: [{ ship: hull.id % 1000, x, y, heading: null }],
    queue: false,
  });

/** Puts a rock beside a ship and sets it to work there. */
function mineAt(t: Table, hull: Hull) {
  const [rock] = t.state.deposits.filter((d) => d.kind === 'asteroid' && d.stock.some((n) => n > 25));
  Object.assign(rock, { x: hull.x + 20 * CELL, y: hull.y });
  t.run(3);
  const [id] = Object.entries(t.view(hull.owner).deposits).find(([, d]) => d.x === rock.x && d.y === rock.y)!;
  t.order(hull.owner, { type: 'mine', ship: hull.id % 1000, deposit: Number(id), queue: false });
  t.until(() => hull.mining !== null && !hull.vx && !hull.vy);
  return rock;
}

/** The deepest any two finished cells of two ships reach into each other, in cells. */
function deepest(a: Hull, b: Hull): number {
  const middles = (h: Hull) =>
    [...planOf(h).at]
      .filter(([, part]) => part.phase !== 'planned')
      .map(([cell]) => {
        const x = ((cell % 64) - 32 + 0.5) * CELL - h.pivot.x,
          y = (Math.floor(cell / 64) - 32 + 0.5) * CELL - h.pivot.y;
        const cos = cosine(h.heading),
          sin = sine(h.heading);
        return { x: h.x + x * cos - y * sin, y: h.y + x * sin + y * cos };
      });
  const others = middles(b);
  let least = Infinity;
  for (const p of middles(a)) for (const q of others) least = Math.min(least, distance(p.x, p.y, q.x, q.y));
  return Math.max(0, 1 - least / CELL);
}

describe('ships that touch', () => {
  it('let a heavy ship push a light one off its place, smoothly and without damage', () => {
    const t = table();
    const heavy = freighter(t, 0, -60 * CELL, SPACE),
      light = t.spawn(1, STARTER, 0, SPACE);
    expect(massOf(heavy)).toBeGreaterThan(massOf(light) * 3);
    t.run(3);
    go(t, heavy, 0, SPACE);
    let jump = 0,
      deep = 0,
      last = at(light);
    t.until(() => {
      jump = Math.max(jump, distance(last.x, last.y, light.x, light.y));
      last = at(light);
      deep = Math.max(deep, deepest(heavy, light));
      return !heavy.route.length;
    });
    expect(isAt(heavy, 0, SPACE)).toBe(true);
    expect(far(heavy, light)).toBeGreaterThan(8);
    // It is moved, never teleported, and the two never sink into each other.
    expect(jump).toBeLessThan(CELL);
    expect(deep).toBeLessThan(0.7);
    expect(light.parts.every((p) => p.hp > 0 && p.phase === 'built')).toBe(true);
    t.until(() => !light.vx && !light.vy);
    const rest = at(light);
    t.run(100);
    expect(at(light)).toEqual(rest);
    expect(deepest(heavy, light)).toBeLessThan(0.3);
  });

  it('hardly let a light ship move a heavy one, and tell it when it cannot get through', () => {
    const t = table();
    const heavy = freighter(t, 0, 0, SPACE),
      light = t.spawn(1, STARTER, -60 * CELL, SPACE);
    t.run(3);
    go(t, light, 0, SPACE);
    const time = t.until(() => !light.route.length);
    expect(time).toBeLessThan(ticks(40));
    expect(distance(heavy.x, heavy.y, 0, SPACE)).toBeLessThan(3 * CELL);
    expect(far(heavy, light)).toBeGreaterThan(6);
    const heard = Object.values(t.view(1).feed).map((n) => n.code);
    expect(heard).toContain('blocked');
    expect(heard).not.toContain('arrived');
  });

  it('share the push evenly when they weigh the same, and keep their joint momentum', () => {
    const t = table();
    // Nobody steers, so nothing but the contact changes their speed.
    const [a, b] = [-6, 6].map((x) => t.spawn(0, STARTER, x * CELL, SPACE));
    for (const hull of [a, b])
      for (const part of hull.parts) {
        t.state.ledger.energyLost += part.energy;
        part.energy = 0;
      }
    a.vx = 6 * CELL;
    a.vy = CELL;
    const before = { x: a.vx + b.vx, y: a.vy + b.vy };
    let after = before,
      hit = false;
    for (let i = 0; i < 60 && !hit; i++) {
      const total = { x: a.vx + b.vx, y: a.vy + b.vy };
      t.run(1);
      hit = b.vx !== 0;
      if (hit) after = { x: a.vx + b.vx, y: a.vy + b.vy };
      // Between ticks each loses three hundredths of its speed by itself.
      if (hit) {
        expect(after.x / total.x).toBeCloseTo(0.97, 2);
        expect(Math.abs(a.vx - b.vx)).toBeLessThan(0.35 * CELL);
      }
    }
    expect(hit).toBe(true);
    const start = { a: at(a), b: at(b) };
    t.run(100);
    const moved = [distance(a.x, a.y, start.a.x, start.a.y), distance(b.x, b.y, start.b.x, start.b.y)];
    expect(moved[1] / moved[0]).toBeGreaterThan(0.75);
    expect(moved[1] / moved[0]).toBeLessThan(1.35);
  });

  it.each(['at rest', 'at work beside a rock'])('let weight decide, not engines, when one is %s', (kind) => {
    /** How far a freighter gets a ship to move in eight seconds of pushing. */
    const off = (blueprint: Blueprint) => {
      const t = table();
      const light = t.spawn(1, blueprint, 0, SPACE);
      if (kind !== 'at rest') mineAt(t, light);
      const place = at(light);
      const heavy = freighter(t, 0, place.x, place.y - 30 * CELL);
      t.run(3);
      go(t, heavy, place.x, place.y);
      t.until(() => light.touched !== null);
      t.run(ticks(8));
      return distance(light.x, light.y, place.x, place.y) / CELL;
    };
    const plain = off(STARTER);
    expect(plain).toBeGreaterThan(5);
    expect(off(TUG)).toBeGreaterThan(plain * 0.7);
  });

  it('do not feel each other a cell apart, or when only their plans overlap', () => {
    const t = table();
    const mine = t.spawn(0, STARTER, 0, SPACE),
      other = t.spawn(1, STARTER, 0, SPACE + 9 * CELL);
    // The bow of a big ship is only planned, and a small one lies right there.
    const plan = t.spawn(1, FREIGHTER, 40 * CELL, SPACE),
      near = t.spawn(0, STARTER, 47 * CELL, SPACE);
    expect(deepest(plan, near)).toBeGreaterThan(0.3);
    for (const part of plan.parts.filter((p) => p.x > 5)) {
      t.state.ledger.start.forEach((n, g) => (t.state.ledger.start[g] = n - part.made[g]));
      t.state.ledger.energyLost += part.energy;
      Object.assign(part, { phase: 'planned', hp: 0, energy: 0, made: part.made.map(() => 0), hold: null });
    }
    plan.revision++;
    expect(deepest(plan, near)).toBe(0);
    expect(planOf(plan).rim.length).toBeGreaterThan(planOf(near).rim.length);
    const places = [mine, other, near, plan].map(at);
    t.run(50);
    expect([mine, other, near, plan].map(at)).toEqual(places);
  });

  it('come apart from any overlap, even when one sits exactly on the other', () => {
    const t = table();
    const a = t.spawn(0, STARTER, 0, SPACE),
      b = t.spawn(1, STARTER, 0, SPACE);
    t.run(1);
    expect(far(a, b)).toBeLessThanOrEqual(1);
    t.until(() => deepest(a, b) < 0.3, 200);
    const rest = [at(a), at(b)];
    t.run(100);
    expect(distance(rest[0].x, rest[0].y, a.x, a.y)).toBeLessThan(2 * CELL);
  });
});

describe('ships under way', () => {
  it('fly around others that are in their way, their own or a rival’s', () => {
    for (const seat of [0, 1]) {
      const t = table();
      const flyer = t.spawn(0, STARTER, -60 * CELL, SPACE),
        parked = freighter(t, seat, 0, SPACE);
      t.run(3);
      go(t, flyer, 60 * CELL, SPACE);
      let near = Infinity,
        most = 0;
      const time = t.until(() => {
        near = Math.min(near, far(flyer, parked));
        most = Math.max(most, flyer.x / CELL);
        return !flyer.route.length;
      });
      // It comes out of the curve in time to stop.
      expect(most).toBeLessThan(66);
      expect(at(flyer)).toEqual({ x: 60 * CELL, y: SPACE });
      expect(at(parked)).toEqual({ x: 0, y: SPACE });
      expect(near).toBeGreaterThan(8);
      expect(time).toBeLessThan(ticks(30));
    }
  });

  it('slip past each other when they meet head on', () => {
    const t = table();
    const a = t.spawn(0, STARTER, -50 * CELL, SPACE),
      b = t.spawn(1, STARTER, 50 * CELL, SPACE, TURN / 2);
    t.run(3);
    go(t, a, 50 * CELL, SPACE);
    go(t, b, -50 * CELL, SPACE);
    t.until(() => !a.route.length && !b.route.length, ticks(40));
    expect(at(a)).toEqual({ x: 50 * CELL, y: SPACE });
    expect(at(b)).toEqual({ x: -50 * CELL, y: SPACE });
  });

  it.each(['never seen', 'seen before'])('never swerve for a rival out of sight, %s', (kind) => {
    const path = (hidden: boolean) => {
      const t = table();
      const flyer = t.spawn(0, STARTER, -100 * CELL, SPACE);
      if (hidden) {
        freighter(t, 1, 0, SPACE);
        if (kind === 'seen before') Object.assign(flyer, { x: -30 * CELL });
      }
      t.run(3);
      Object.assign(flyer, { x: -100 * CELL });
      t.run(3);
      expect(t.state.corps[0].contacts.map((c) => c.live)).toEqual(
        hidden && kind === 'seen before' ? [false] : [],
      );
      go(t, flyer, 100 * CELL, SPACE);
      const steps: { x: number; y: number }[] = [];
      while (!t.state.corps[0].contacts.some((c) => c.live) && flyer.x < -10 * CELL) {
        steps.push(at(flyer));
        t.run(1);
      }
      return steps;
    };
    const seen = path(true);
    expect(seen.length).toBeGreaterThan(40);
    expect(path(false).slice(0, seen.length)).toEqual(seen);
  });

  it('push a miner off its rock, which comes back once the way is free', () => {
    const t = table();
    const miner = t.spawn(1, STARTER, -20 * CELL, SPACE);
    const rock = mineAt(t, miner);
    const place = at(miner);
    const heavy = freighter(t, 0, miner.x, miner.y - 60 * CELL);
    t.run(3);
    go(t, heavy, miner.x, miner.y);
    t.until(() => distance(miner.x, miner.y, place.x, place.y) > 6 * CELL);
    go(t, heavy, miner.x, miner.y - 80 * CELL);
    t.until(() => distance(miner.x, miner.y, rock.x, rock.y) < 14 * CELL && !miner.vx && !miner.vy);
    const left = () => rock.stock.reduce((a, b) => a + b, 0);
    const before = left();
    t.run(ticks(30));
    expect(left()).toBeLessThan(before);
  });
});

describe('protected ships', () => {
  const zoneOf = (t: Table, seat: number) => t.view(0).map.zones[seat];

  it('cannot be pushed or blocked by another company at home or at the depot', () => {
    for (const place of ['home', 'depot'] as const) {
      const t = table();
      const { x, y } = place === 'home' ? zoneOf(t, 1) : { x: 0, y: -26 * CELL };
      const start = t.hull(1);
      Object.assign(start, { x, y });
      const from = { x: x + 45 * CELL * Math.sign(x || 1), y };
      const heavy = freighter(t, 0, place === 'home' ? from.x : -44 * CELL, y);
      t.run(3);
      go(t, heavy, x, y);
      const lone = table();
      const free = freighter(lone, 0, heavy.x, heavy.y);
      lone.run(0);
      go(lone, free, x, y);
      t.until(() => !heavy.route.length, ticks(40));
      expect(at(heavy)).toEqual({ x, y });
      expect(at(start)).toEqual({ x, y });
    }
  });

  it('cannot be pushed out of the zone from outside, and push nobody out there themselves', () => {
    const t = table();
    const zone = zoneOf(t, 1);
    const out = headingTo(zone.x, zone.y);
    const spot = (cells: number) => ({
      x: Math.round(zone.x + cosine(out) * cells * CELL),
      y: Math.round(zone.y + sine(out) * cells * CELL),
    });
    const inside = t.hull(1);
    Object.assign(inside, spot(47));
    const { x, y } = spot(50);
    const heavy = freighter(t, 0, x, y);
    const places = [at(inside), at(heavy)];
    t.run(60);
    expect([at(inside), at(heavy)]).toEqual(places);
    // The same two a little farther out do push.
    Object.assign(inside, spot(49));
    t.run(10);
    expect(at(inside)).not.toEqual(spot(49));
  });

  it('cannot be pushed while their company has a truce', () => {
    const t = table();
    const a = freighter(t, 0, 0, SPACE),
      b = t.spawn(1, STARTER, 3 * CELL, SPACE);
    t.state.corps[1].truce = t.state.tick + 100;
    const places = [at(a), at(b)];
    t.run(60);
    expect([at(a), at(b)]).toEqual(places);
  });

  it('still make way for their own fleet', () => {
    const t = table();
    const { x, y } = zoneOf(t, 0);
    const heavy = freighter(t, 0, x - 30 * CELL, y),
      light = t.hull(0);
    Object.assign(light, { x, y });
    go(t, heavy, x, y);
    t.until(() => !heavy.route.length);
    expect(isAt(heavy, x, y)).toBe(true);
    expect(far(heavy, light)).toBeGreaterThan(8);
  });
});

describe('docked and unfinished ships', () => {
  /** Two starters of seat 1 joined at their airlocks, far out. */
  function pair() {
    const t = table();
    const a = t.spawn(1, STARTER, 0, SPACE),
      b = t.spawn(1, STARTER, 30 * CELL, SPACE);
    t.run(3);
    t.order(1, { type: 'dock', ship: 3, target: 2, queue: false });
    t.until(() => t.state.links.length === 1);
    return { ...t, a, b };
  }
  const joined = (t: Table) => {
    const [{ a, b }] = t.state.links;
    const [one, two] = [a, b].map((end) => t.state.hulls.find((h) => h.id === end.hull)!);
    const pose = dockPose(two, partOf(two, b.part)!, one, partOf(one, a.part)!);
    return pose.x === one.x && pose.y === one.y && pose.heading === one.heading;
  };

  it('stay joined to the last unit while they are pushed, and are harder to move than one', () => {
    const pushed = (docked: boolean) => {
      const t = pair();
      const before = { a: at(t.a), b: at(t.b) };
      if (!docked) {
        t.state.links = [];
        t.state.topology++;
        Object.assign(t.b, { x: 100 * CELL });
      }
      const heavy = freighter(t, 0, t.a.x, t.a.y - 40 * CELL);
      t.run(3);
      go(t, heavy, before.a.x, before.a.y);
      let speed = 0;
      t.run(ticks(16), () => {
        speed = Math.max(speed, t.a.vy / CELL);
        if (docked) expect([joined(t), t.a.vx - t.b.vx, t.a.vy - t.b.vy]).toEqual([true, 0, 0]);
      });
      return { speed, far: distance(t.a.x, t.a.y, before.a.x, before.a.y) / CELL };
    };
    const one = pushed(false),
      two = pushed(true);
    expect(two.far).toBeGreaterThan(3);
    expect(two.far).toBeLessThan(one.far);
    // It gives way like any other ship, and does not have to be moved cell by cell.
    expect(two.speed).toBeGreaterThan(1);
    expect(two.speed).toBeLessThan(one.speed);
  });

  it('go on building while they are pushed, and lose nothing', () => {
    const t = table();
    const parent = t.spawn(1, STARTER, 0, SPACE);
    t.give(1, { steel: 30, polymer: 5, control: 8, motor: 7, wire: 3 }, parent);
    const lock = parent.parts.find((p) => p.type === 'airlock')!;
    const connect = STARTER.modules.findIndex((m) => m.type === 'airlock' && m.rot === (lock.rot + 2) % 4);
    t.order(1, { type: 'buildShip', parent: 2, airlock: lock.id, blueprint: STARTER, connect });
    const site = t.hull(1, 3);
    const heavy = freighter(t, 0, -60 * CELL, SPACE);
    t.until(() => site.parts.some((p) => p.phase === 'built'));
    const before = at(parent);
    go(t, heavy, 0, SPACE);
    const built = () => site.parts.filter((p) => p.phase === 'built').length;
    const early = built();
    // `run` checks every unit and every link along the way.
    t.run(ticks(40), () => expect(joined(t)).toBe(true));
    expect(distance(before.x, before.y, parent.x, parent.y)).toBeGreaterThan(3 * CELL);
    expect(built()).toBeGreaterThan(early);
  });

  it('dock from any side, around the ship they are going to and never through it', () => {
    const t = table();
    // Its only airlock is at the bottom.
    const modules = STARTER.modules.filter((m) => m.type !== 'airlock' || m.rot === 1);
    const target = t.spawn(0, { name: 'Pier', modules }, 0, SPACE),
      guest = freighter(t, 0, -40 * CELL, SPACE - 20 * CELL);
    const place = at(target);
    for (const [x, y] of [
      [-40, -20],
      [40, 20],
      [0, 40],
      [0, -40],
    ]) {
      Object.assign(guest, { x: x * CELL, y: SPACE + y * CELL, heading: wrapHeading(x * 300) });
      t.order(0, { type: 'dock', ship: 3, target: 2, queue: false });
      t.until(() => {
        expect(deepest(guest, target)).toBeLessThan(0.3);
        return t.state.links.length === 1;
      }, ticks(60));
      expect(at(target)).toEqual(place);
      expect(joined(t)).toBe(true);
      // On to the far side of its partner, without shoving that aside while it turns.
      go(t, guest, -x * CELL, SPACE - y * CELL);
      t.until(() => !t.state.links.length && !guest.route.length);
      expect(at(target)).toEqual(place);
      expect(isAt(guest, -x * CELL, SPACE - y * CELL)).toBe(true);
    }
  });

  it('dock past an arm of the other ship that is in the way, without shoving it around', () => {
    const t = table();
    // A long arm beside the lower airlock.
    const arm = Array.from({ length: 13 }, (_, i) => put('armor', 9, i));
    const target = t.spawn(
      0,
      { name: 'Angle', modules: [...STARTER.modules, put('armor', 8, 0), ...arm] },
      0,
      SPACE,
    );
    const guest = t.spawn(0, STARTER, 40 * CELL, SPACE + 12 * CELL);
    const upper = guest.parts.find((p) => p.type === 'airlock' && p.rot === 3)!,
      lower = target.parts.find((p) => p.type === 'airlock' && p.rot === 1)!;
    const place = at(target);
    t.order(0, { type: 'dock', ship: 3, target: 2, queue: false });
    guest.route[0].airlocks = [upper.id, lower.id];
    t.until(() => t.state.links.length === 1, ticks(60));
    expect(at(target)).toEqual(place);
  });
});

describe('robots and cargo', () => {
  it('come home or find another way when their ship is pushed away from the depot', () => {
    const t = table();
    const home = t.hull(0);
    Object.assign(home, { x: 0, y: -24 * CELL, heading: 0 });
    t.give(0, { iron: 40 });
    const before = cargoOf(home).reduce((a, b) => a + b, 0);
    t.order(0, { type: 'transfer', ship: 1, with: 'depot', load: { iron: 20 }, unload: {} });
    t.until(() => t.crew(0).filter((w) => w.out).length > 1);
    // Its own freighter comes in and wants the same place.
    const heavy = freighter(t, 0, 0, -60 * CELL);
    go(t, heavy, 0, -23 * CELL);
    t.until(() => distance(home.x, home.y, 0, -24 * CELL) > 5 * CELL);
    t.until(() => !heavy.route.length && !home.vx && !home.vy);
    t.until(() => t.crew(0).every((w) => !w.job && !w.n && !w.out));
    const { stock } = t.state.accounts[0];
    const iron = stock[0] + cargoOf(home)[0] + cargoOf(heavy)[0];
    expect(iron).toBe(40 + 240);
    expect(cargoOf(home).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(before);
    expect(t.crew(0).filter((w) => w.home === home.id)).toHaveLength(4);
  });
});

describe('a match with pushing', () => {
  it('goes on the same way from a save made in the middle of a push', () => {
    const scene = () => {
      const t = table();
      const heavy = freighter(t, 0, -40 * CELL, SPACE);
      t.spawn(1, STARTER, 0, SPACE);
      t.run(3);
      go(t, heavy, 0, SPACE);
      return t;
    };
    const run = (state: State, n: number) => {
      for (let i = 0; i < n; i++) step(state);
      return state;
    };
    const one = scene();
    one.until(() => !!one.hull(0, 2).route[0]?.held);
    const saved = JSON.stringify(one.state);
    const later = hashOf(run(one.state, 300));
    expect(hashOf(run(JSON.parse(saved) as State, 300))).toBe(later);
    // And the same orders from the start lead to the same place.
    const two = scene();
    while (two.state.tick < one.state.tick) step(two.state);
    expect(hashOf(two.state)).toBe(later);
  });

  it('gives a new order a fresh start after a ship was held up', () => {
    const t = table();
    freighter(t, 0, 0, SPACE);
    const light = t.spawn(1, STARTER, -30 * CELL, SPACE);
    t.run(3);
    go(t, light, 0, SPACE);
    t.until(() => t.state.tick - (light.route[0]?.held?.since ?? t.state.tick) > 60);
    expect(
      perform(t.state, 1, {
        type: 'move',
        moves: [{ ship: 2, x: -60 * CELL, y: SPACE, heading: null }],
        queue: false,
      }).ok,
    ).toBe(true);
    t.until(() => !light.route.length);
    expect(at(light)).toEqual({ x: -60 * CELL, y: SPACE });
  });
});
