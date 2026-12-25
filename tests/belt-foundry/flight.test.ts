import { describe, expect, it, vi } from 'vitest';
import {
  CELL,
  STARTER,
  TURN,
  centreOf,
  cosine,
  distance,
  headingTo,
  sine,
  ticks,
  toWorld,
  turnBetween,
  wrapHeading,
  type Blueprint,
  type Placed,
} from '../../src/games/belt-foundry/shared';
import { total } from '../../src/games/belt-foundry/core/bag';
import { planOf } from '../../src/games/belt-foundry/core/hull';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { put, table, walk } from './table';

// These scenes play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

const at = (hull: { x: number; y: number }) => ({ x: hull.x, y: hull.y });

describe('flight orders', () => {
  it('stop exactly on the chosen spot and heading, then hold there', () => {
    const t = table();
    const hull = t.hull(0);
    Object.assign(hull, { x: 0, y: -60_000, heading: 0 });
    t.order(0, { type: 'move', moves: [{ ship: 1, x: 40_000, y: -90_000, heading: 12_345 }], queue: false });
    const time = t.until(() => !hull.route.length);
    expect(at(hull)).toEqual({ x: 40_000, y: -90_000 });
    expect(hull.heading).toBe(12_345);
    expect(time).toBeLessThan(ticks(20));
    t.run(100);
    expect(at(hull)).toEqual({ x: 40_000, y: -90_000 });
  });

  it('follow finite waypoints in order, never start over, and give way to a new order', () => {
    const t = table();
    const hull = t.hull(0);
    Object.assign(hull, { x: 0, y: -60_000 });
    const go = (x: number, y: number, queue: boolean) =>
      t.order(0, { type: 'move', moves: [{ ship: 1, x: x * CELL, y: y * CELL, heading: null }], queue });
    go(20, -60, false);
    go(20, -80, true);
    go(0, -80, true);
    expect(t.ship(0).route.map((w) => [w.x / CELL, w.y / CELL])).toEqual([
      [20, -60],
      [20, -80],
      [0, -80],
    ]);
    const passed: number[] = [];
    t.until(() => {
      passed.push(hull.route.length);
      return !hull.route.length;
    });
    expect([...new Set(passed)]).toEqual([3, 2, 1, 0]);
    expect(at(hull)).toEqual({ x: 0, y: -80_000 });
    go(100, 0, false);
    go(0, 0, true);
    t.run(20);
    go(0, -90, false);
    expect(t.ship(0).route).toHaveLength(1);
    t.order(0, { type: 'undoWaypoint', ship: 1 });
    expect(t.ship(0).route).toHaveLength(0);
    expect(t.refuse(0, { type: 'undoWaypoint', ship: 1 })).toBe('emptyRoute');
    t.run(ticks(20));
    expect(t.ship(0).activity).toBe('holding');
  });

  it('refuse a formation as a whole when one ship cannot take part', () => {
    const t = table();
    const move = (x: number, ship: number) => ({ ship, x, y: 0, heading: null });
    expect(t.refuse(0, { type: 'move', moves: [move(50_000, 1), move(50_000, 2)], queue: false })).toBe(
      'noShip',
    );
    expect(t.refuse(0, { type: 'move', moves: [move(500_000, 1)], queue: false })).toBe('offMap');
    // Another corporation's ship has no number a player could use.
    expect(t.refuse(0, { type: 'move', moves: [move(0, 1001)], queue: false })).toBe('noShip');
    expect(t.hull(0).route).toEqual([]);
  });

  it('take longer with a full hold and cost energy', () => {
    const trip = (iron: number) => {
      const t = table();
      const hull = t.hull(0);
      Object.assign(hull, { x: -100_000, y: 200_000 });
      t.give(0, { iron }, hull);
      const before = t.state.ledger.energyUsed;
      t.order(0, { type: 'move', moves: [{ ship: 1, x: 100_000, y: 200_000, heading: null }], queue: false });
      const time = t.until(() => !hull.route.length);
      return { time, energy: t.state.ledger.energyUsed - before };
    };
    const [light, heavy] = [trip(0), trip(27)];
    expect(heavy.time).toBeGreaterThan(light.time * 1.1);
    expect(light.energy).toBeGreaterThan(200);
  });

  it('leave a ship drifting to a stop without energy, and move again once robots bring some', () => {
    const t = table();
    const hull = t.hull(0);
    const reactor = hull.parts.find((p) => p.type === 'reactor')!,
      thruster = hull.parts.find((p) => p.type === 'thruster')!;
    t.order(0, { type: 'setActive', ship: 1, module: reactor.id, on: false });
    t.state.ledger.energyUsed += reactor.energy + thruster.energy;
    reactor.energy = thruster.energy = 0;
    t.order(0, { type: 'move', moves: [{ ship: 1, x: 0, y: -60_000, heading: null }], queue: false });
    const from = at(hull);
    t.run(50);
    expect(at(hull)).toEqual(from);
    expect(t.ship(0).activity).toBe('noEnergy');
    t.order(0, { type: 'setActive', ship: 1, module: reactor.id, on: true });
    t.until(() => !hull.route.length);
    expect(at(hull)).toEqual({ x: 0, y: -60_000 });
  });

  it('keep station beside a drifting rock until it is empty or the hold is full', () => {
    const t = table();
    const hull = t.hull(0);
    t.until(() => t.state.deposits.some((d) => d.vx || d.vy));
    const rock = t.state.deposits.find((d) => d.vx || d.vy)!;
    const id = Number(Object.entries(t.view(0).deposits).find(([, d]) => d.leaves !== null)![0]);
    Object.assign(hull, { x: rock.x + rock.vx * 20, y: rock.y + rock.vy * 20 });
    t.order(0, { type: 'mine', ship: 1, deposit: id, queue: false });
    t.until(() => hull.mining === rock.id);
    const had = total(rock.stock);
    const start = at(rock);
    t.run(ticks(40));
    expect(distance(start.x, start.y, rock.x, rock.y)).toBeGreaterThan(30 * CELL);
    expect(total(rock.stock)).toBeLessThan(had - 8);
    expect(t.ship(0).activity).toBe('mining');
  });

  it('say how long a flight takes, near or far, loaded or not, whichever way the ship points', () => {
    for (const load of [0, 20])
      for (const far of [15, 120])
        for (const heading of [0, TURN / 4, TURN / 2]) {
          const t = table({ seats: 1 });
          const hull = t.hull(0);
          if (load) t.give(0, { iron: load }, hull);
          Object.assign(hull, { x: 0, y: -100_000, heading });
          const x = far * CELL;
          t.order(0, { type: 'move', moves: [{ ship: 1, x, y: -100_000, heading: null }], queue: false });
          const [{ eta }] = t.ship(0).route;
          const time = t.until(() => !hull.route.length);
          expect(time / eta).toBeGreaterThan(0.85);
          expect(time / eta).toBeLessThan(1.1);
        }
  });

  it('go on to the depot by themselves only when the player queued it', () => {
    const t = table();
    const hull = t.hull(0);
    t.give(0, { copper: 20 }, hull);
    const iron = Number(Object.entries(t.view(0).deposits).find(([, d]) => d.stock.iron)![0]);
    t.order(0, { type: 'mine', ship: 1, deposit: iron, queue: false });
    t.until(() => t.ship(0).cargo.stock.iron === 7);
    t.run(ticks(60));
    expect(t.ship(0).activity).toBe('mining');
    const spot = at(hull);
    t.run(ticks(20));
    expect(at(hull)).toEqual(spot);
    t.order(0, { type: 'visitDepot', ship: 1, queue: true });
    t.until(() => !hull.route.length);
    expect(t.ship(0).depotInReach).toBe(true);
    t.run(ticks(20));
    expect(t.view(0).me.depot.stock).toEqual({});
  });
});

describe('a flight to a drifting rock', () => {
  const HEAVY = {
    name: 'Heavy',
    modules: [
      ...STARTER.modules,
      ...walk(2, -8, -3),
      put('largeHold', -8, 3),
      put('largeHold', -8, -2),
      put('largeHold', -4, 3),
    ],
  };
  /** A ship so many cells from a drifting rock, on the side the rock drifts to, or turned away from that. */
  const scene = (blueprint: Blueprint, far: number, side: number) => {
    const t = table({ seats: 1 });
    t.until(() => t.state.deposits.some((d) => d.vx || d.vy));
    const rock = t.state.deposits.find((d) => d.vx || d.vy)!;
    const hull = t.spawn(0, blueprint, rock.x + 15 * CELL, rock.y);
    t.run(2);
    const id = Number(Object.entries(t.view(0).deposits).find(([, d]) => d.leaves !== null)![0]);
    const away = wrapHeading(headingTo(rock.vx, rock.vy) + side);
    const x = Math.round(rock.x + cosine(away) * far * CELL),
      y = Math.round(rock.y + sine(away) * far * CELL);
    Object.assign(hull, { x, y, vx: 0, vy: 0 });
    const mine = (queue: boolean) => t.order(0, { type: 'mine', ship: 2, deposit: id, queue });
    return { t, rock, hull, mine, stops: () => t.ship(0, 2).route };
  };
  const drift = (rock: { vx: number; vy: number }) => distance(0, 0, rock.vx, rock.vy);

  it('goes to where the two will meet, at no more than its own top speed, as shown from the start', () => {
    for (const blueprint of [STARTER, HEAVY])
      for (const side of [0, TURN / 4, TURN / 2]) {
        const { t, rock, hull, mine, stops } = scene(blueprint, 70, side);
        mine(false);
        const [{ x, y, eta }] = stops();
        const { speed } = t.ship(0, 2).motion;
        expect(speed).toBeGreaterThan(drift(rock));
        const time = t.until(() => {
          if (hull.mining === null)
            expect(distance(0, 0, hull.vx, hull.vy)).toBeLessThanOrEqual(t.ship(0, 2).motion.speed + 2);
          return hull.mining !== null;
        });
        expect(time / eta).toBeGreaterThan(0.85);
        expect(time / eta).toBeLessThan(1.15);
        expect(distance(x, y, hull.x, hull.y)).toBeLessThan(5 * CELL);
      }
  });

  it('shows the meeting place for a stop later in the route as well', () => {
    const { t, rock, hull, mine, stops } = scene(STARTER, 40, TURN / 4);
    // A little towards the middle, so the stop is on the map wherever the rock came in.
    const [x, y] = [hull.x, hull.y].map((n) => Math.round(n * 0.85));
    t.order(0, { type: 'move', moves: [{ ship: 2, x, y, heading: null }], queue: false });
    mine(true);
    const [first, second] = stops();
    t.run(50);
    // Nothing changed its mind on the way, so the place still holds.
    expect(distance(stops()[1].x, stops()[1].y, second.x, second.y)).toBeLessThan(5 * CELL);
    const time = 50 + t.until(() => hull.mining !== null);
    expect(time / (first.eta + second.eta)).toBeGreaterThan(0.8);
    expect(time / (first.eta + second.eta)).toBeLessThan(1.2);
    expect(distance(second.x, second.y, hull.x, hull.y)).toBeLessThan(6 * CELL);
    expect(rock.vx || rock.vy).toBeTruthy();
  });

  it('takes until the rock leaves when that is too fast to catch', () => {
    const { t, rock, hull, mine, stops } = scene(HEAVY, 70, TURN / 2);
    t.give(0, { iron: 100 }, hull);
    Object.assign(rock, { vx: rock.vx * 3, vy: rock.vy * 3 });
    t.state.corps[0].finds.forEach((f) => {
      if (f.deposit === rock.id) Object.assign(f, { vx: rock.vx, vy: rock.vy });
    });
    mine(false);
    expect(t.ship(0, 2).motion.speed).toBeLessThan(drift(rock));
    expect(stops()[0].eta).toBe(rock.leaves! - t.state.tick);
    t.run(ticks(20));
    expect(distance(0, 0, hull.vx, hull.vy)).toBeLessThanOrEqual(t.ship(0, 2).motion.speed + 2);
  });
});

describe('stopping beside something', () => {
  it('lets a long ship trade, however far its nose is from its airlock', () => {
    const t = table();
    const hull = t.spawn(0, { name: 'Hauler', modules: hauler }, -150_000, 40_000);
    expect(planOf(hull).radius).toBeGreaterThan(18 * CELL);
    t.give(0, { copper: 6 }, hull);
    t.order(0, { type: 'visitDepot', ship: 2, queue: false });
    t.until(() => !hull.route.length);
    expect(t.ship(0, 2).depotInReach).toBe(true);
    t.order(0, { type: 'transfer', ship: 2, with: 'depot', load: {}, unload: { copper: 6 } });
    t.until(() => t.stock(0, 'copper') === 6);
    // Asked again, it stays where it is.
    const spot = at(hull);
    t.order(0, { type: 'visitDepot', ship: 2, queue: false });
    t.run(20);
    expect(distance(spot.x, spot.y, hull.x, hull.y)).toBeLessThan(CELL / 2);
  });

  it('turns the side towards a rock that lets the mining arm reach it', () => {
    const t = table();
    const hull = t.spawn(0, { name: 'Hauler', modules: hauler }, -60_000, -160_000);
    const [id, rock] = Object.entries(t.view(0).deposits).find(([, d]) => d.stock.iron)!;
    // The arm points along 32 cells of its own hull, twice as far as it reaches.
    t.order(0, { type: 'mine', ship: 2, deposit: Number(id), queue: false });
    t.until(() => t.ship(0, 2).activity === 'mining');
    t.until(() => t.ship(0, 2).cargo.stock.iron);
    // And the hull keeps clear of the rock.
    const near = hull.parts.map((p) => {
      const c = toWorld(hull, hull.pivot, centreOf(p));
      return distance(c.x, c.y, rock.x, rock.y);
    });
    expect(Math.min(...near)).toBeGreaterThan(rock.radius);
  });

  it('gives every ship at a crowded depot a berth in reach, and looks again when one is taken', () => {
    const t = table({ seats: 5 });
    const fleet = [0, 1, 2, 3, 4].flatMap((seat) =>
      [0, 1].map((i) => {
        const turn = (seat * 2 + i) * 6000;
        const far = 120_000 + i * 20_000;
        return {
          seat,
          hull: t.spawn(seat, { name: 'Hauler', modules: hauler }, cosine(turn) * far, sine(turn) * far),
        };
      }),
    );
    for (const { seat, hull } of fleet)
      t.order(seat, { type: 'visitDepot', ship: hull.id % 1000, queue: false });
    // Two haulers from different corporations started out for one berth.
    fleet[2].hull.route[0] = { ...fleet[0].hull.route[0] };
    t.until(() => fleet.every(({ hull }) => !hull.route.length));
    for (const { seat, hull } of fleet) expect(t.ship(seat, hull.id % 1000).depotInReach).toBe(true);
    expect(at(fleet[2].hull)).not.toEqual(at(fleet[0].hull));
  });
});
/** A 39-cell corridor with everything that matters at the back. */
const hauler: Placed[] = [
  ...walk(3, -27, 11),
  put('thruster', -28, 3, 2),
  put('cabin', -27, 2),
  put('airlock', -24, 2, 3),
  put('reactor', -27, 4),
  put('quarters', -25, 4),
  put('miner', -22, 4),
  put('smallHold', -21, 2),
];

describe('docking', () => {
  it('puts two airlocks face to face without overlapping, then parts cleanly', () => {
    const t = table();
    const target = t.hull(0);
    Object.assign(target, { x: 90_000, y: -90_000, heading: 5000 });
    const other = t.spawn(0, { name: 'Tug', modules: tug }, 60_000, -90_000, 30_000);
    t.order(0, { type: 'dock', ship: 2, target: 1, queue: false });
    t.until(() => t.state.links.length === 1);
    const quarter = Math.abs(turnBetween(target.heading, other.heading)) / (TURN / 4);
    expect(quarter).toBe(Math.round(quarter));
    expect(t.ship(0, 1).docked).toEqual([2]);
    expect(t.ship(0, 2).activity).toBe('docked');
    t.give(0, { copper: 10 }, target);
    t.order(0, { type: 'transfer', ship: 2, with: 1, load: { copper: 10 }, unload: {} });
    t.until(() => t.ship(0, 2).cargo.stock.copper === 10);
    t.order(0, { type: 'transfer', ship: 2, with: 1, load: {}, unload: { copper: 4 } });
    t.until(() => t.ship(0, 1).cargo.stock.copper === 4);
    t.order(0, { type: 'undock', ship: 2 });
    t.until(() => !t.state.links.length && !other.route.length);
    expect(
      t
        .crew(0)
        .filter((w) => w.home === target.id)
        .every((w) => w.hull === target.id),
    ).toBe(true);
    expect(t.refuse(0, { type: 'undock', ship: 2 })).toBe('notDocked');
    expect(t.refuse(0, { type: 'transfer', ship: 2, with: 1, load: { copper: 1 }, unload: {} })).toBe(
      'notDocked',
    );
  });
});
const tug = [
  { type: 'corridor' as const, x: 1, y: 1, rot: 0 as const },
  { type: 'corridor' as const, x: 2, y: 1, rot: 0 as const },
  { type: 'corridor' as const, x: 3, y: 1, rot: 0 as const },
  { type: 'thruster' as const, x: 0, y: 1, rot: 2 as const },
  { type: 'cabin' as const, x: 1, y: 0, rot: 0 as const },
  { type: 'airlock' as const, x: 4, y: 1, rot: 0 as const },
  { type: 'reactor' as const, x: 1, y: 2, rot: 0 as const },
  { type: 'quarters' as const, x: 3, y: 2, rot: 0 as const },
  { type: 'smallHold' as const, x: 3, y: 0, rot: 0 as const },
];

describe('ships that share a place', () => {
  const SPACE = 220 * CELL;
  const apart = (a: Hull, b: Hull) => distance(a.x, a.y, b.x, b.y) - planOf(a).radius - planOf(b).radius;
  /** A rock far from every start, and where ships coming from one side would all stop. */
  const rockIn = (t: ReturnType<typeof table>) => {
    const rock = t.state.deposits.find(
      (d) => distance(d.x, d.y, 0, 0) > 200 * CELL && d.kind === 'asteroid',
    )!;
    const find = (seat: number) => t.state.corps[seat].finds.find((f) => f.deposit === rock.id)!.id;
    return { rock, find };
  };

  it('take different sides of a rock and all get to mine it', () => {
    const t = table();
    const { rock, find } = rockIn(t);
    const ships = [0, 1, 2].map((i) => t.spawn(0, STARTER, rock.x - 24 * CELL, rock.y + i * 200));
    t.run(2);
    for (const n of [2, 3, 4]) t.order(0, { type: 'mine', ship: n, deposit: find(0), queue: false });
    t.until(() => ships.every((h) => h.parts.some((p) => p.output?.some((n) => n > 0))), 600);
    for (const [a, b] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ])
      expect(apart(ships[a], ships[b])).toBeGreaterThanOrEqual(0);
  });

  it('do not end up on top of each other behind a leader or around a target', () => {
    const t = table();
    const gunner = {
      name: 'Gunner',
      modules: [...STARTER.modules.filter((m) => m.type !== 'miner'), put('lightCannon', 7, 1)],
    };
    const [lead, a, b] = [0, 1, 2].map((i) => t.spawn(0, gunner, i * 100, SPACE + i * 20 * CELL));
    const target = t.spawn(1, STARTER, 40 * CELL, SPACE + 20 * CELL);
    for (const ship of [3, 4]) t.order(0, { type: 'follow', ship, target: 2 });
    t.run(ticks(20));
    for (const [x, y] of [
      [lead, a],
      [lead, b],
      [a, b],
    ])
      expect(apart(x, y)).toBeGreaterThanOrEqual(0);

    Object.assign(b, { x: a.x, y: a.y });
    const { id: module } = target.parts.find((p) => p.type === 'quarters')!;
    t.order(0, { type: 'attack', ships: [3, 4], target: 1001, module });
    t.run(ticks(10));
    expect(t.state.hulls).toContain(target);
    expect([a.route[0].kind, b.route[0].kind]).toEqual(['attack', 'attack']);
    expect(apart(a, b)).toBeGreaterThanOrEqual(0);
  });

  it('never park differently because of a rival they cannot see', () => {
    const spot = (rival: boolean) => {
      const t = table();
      const { rock, find } = rockIn(t);
      const ship = t.hull(0);
      Object.assign(ship, { x: rock.x - 20 * CELL, y: rock.y });
      t.run(2);
      const id = find(0);
      Object.assign(ship, { x: 0, y: -SPACE });
      t.run(2);
      t.order(0, { type: 'mine', ship: 1, deposit: id, queue: false });
      const [{ x, y }] = t.ship(0).route;
      if (!rival) return { x, y };
      Object.assign(t.hull(1), { x, y });
      t.run(2);
      t.order(0, { type: 'mine', ship: 1, deposit: id, queue: false });
      const [again] = t.ship(0).route;
      return { x: again.x, y: again.y };
    };
    expect(spot(true)).toEqual(spot(false));
  });
});
