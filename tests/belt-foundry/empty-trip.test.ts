import { expect, it } from 'vitest';
import { CELL, COLONY_STARTER, STARTER, TICK_RATE, distance, inspect, turnBetween, type Placed } from '../../src/games/belt-foundry/shared';
import { SHUTTLE } from '../../src/games/belt-foundry/shared/colony-practice';
import { TRIP_CELLS, TRIP_LIMIT } from '../../src/games/belt-foundry/shared/empty-trip';
import { emptyTrip, tripLane } from '../../src/games/belt-foundry/core/empty-trip';
import { loadOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { REST } from '../../src/games/belt-foundry/core/rules';
import { step } from '../../src/games/belt-foundry/core/step';
import { tripText } from '../../src/games/belt-foundry/ui/trip-meter';
import { tripShip } from './colony/trip-ships';

const starter = STARTER.modules;
const noBrake: Placed[] = [...starter.filter(p => !(p.type === 'thruster' && p.rot === 0)), { type: 'reactionWheel', x: -5, y: -4, rot: 0 }];

it.each([
  ['starter', starter], ['no brake', noBrake], ['shuttle', SHUTTLE.modules],
  ['Express', tripShip('express')], ['liner', tripShip('liner')],
] as const)('times the whole empty %s flight exactly like the regular match step', (_, modules) => {
  const before = JSON.stringify(modules);
  const { state, ship, order } = tripLane(modules);
  expect(order.ok).toBe(true);
  expect(state.hulls).toHaveLength(1);
  expect(state.corps[0].bots.length).toEqual(inspect(modules).bots);
  expect(ship.parts).toHaveLength(modules.length);
  expect(loadOf(ship)).toBe(0);
  expect([ship.vx, ship.vy, ship.spin, ship.heading]).toEqual([0, 0, 0, 0]);
  const goal = ship.route[0];
  expect(goal.heading).toBe(0);
  expect(goal.x - ship.x).toBe(1000 * CELL);
  expect(goal.y).toBe(ship.y);
  // No traders, rivals or replacement ships in the clear lane.
  state.practice = true;
  let pushed = false, braked = false, turned = false;
  let closest = Infinity;
  while (state.tick < TRIP_LIMIT && (ship.route.length || ship.vx || ship.vy || ship.spin)) {
    const last = ship.vx;
    step(state);
    if (modules === starter) {
      // Keep the last turn from driving back out of the landing area.
      const gap = distance(ship.x, ship.y, goal.x, goal.y);
      closest = Math.min(closest, gap);
      expect(gap - closest).toBeLessThan(CELL);
    }
    const powered = planOf(ship).thrusters.some(p => p.push);
    pushed ||= powered && ship.vx > last;
    braked ||= powered && ship.vx < last;
    turned ||= Math.abs(turnBetween(ship.heading, 0)) > 16000;
  }
  expect(state.tick).toBeLessThan(TRIP_LIMIT);
  expect(state.corps[0].notices.some(n => n.code === 'arrived')).toBe(true);
  expect([pushed, braked, ship.touched]).toEqual([true, true, null]);
  if (modules === noBrake) expect(turned).toBe(true);
  expect(state.ledger.energyUsed).toBeGreaterThan(0);
  expect(distance(ship.x, ship.y, goal.x, goal.y)).toBeLessThan(2 * REST.near);
  expect(Math.abs(turnBetween(ship.heading, 0))).toBeLessThan(REST.turned);
  expect(emptyTrip(modules)).toEqual({ ticks: state.tick });
  expect(JSON.stringify(modules)).toBe(before);
}, 30_000);

it('keeps the benchmark in hull cells and simulation ticks in either mode', () => {
  expect([TRIP_CELLS, CELL, TICK_RATE]).toEqual([1000, 1000, 10]);
  expect(tripText({ ticks: 603 })).toBe('1:00.3');
  expect(emptyTrip(COLONY_STARTER.modules)).toEqual(emptyTrip(starter));
});

it.each([
  ['command', 'command'], ['thruster', 'propulsion'], ['reactor', 'power'], ['quarters', 'bots'], ['airlock', 'layout'],
] as const)('names the missing %s instead of timing an invalid ship', (type, issue) => {
  const modules = starter.filter(p => p.type !== type);
  expect(emptyTrip(modules)).toEqual({ issue });
});

it('rejects obstructed layouts and distinguishes a compute timeout from a failed order', () => {
  const overlap: Placed[] = [...starter, starter[0]];
  expect(emptyTrip(overlap)).toEqual({ issue: 'layout' });
  expect(emptyTrip(starter, 0)).toEqual({ issue: 'timeout' });
  expect(tripText({ issue: 'timeout' })).toBe('Timed out');
});
