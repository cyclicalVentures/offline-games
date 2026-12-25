import { describe, expect, it } from 'vitest';
import { CELL, TURN, distance, ticks, turnBetween } from '../../src/games/belt-foundry/shared';
import { total } from '../../src/games/belt-foundry/core/bag';
import { table } from './table';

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
