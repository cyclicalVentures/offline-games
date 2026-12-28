import { expect, it } from 'vitest';
import {
  CELL, MODULES, STARTER, PACKET, TICK_RATE, TURN, turnBetween, inspect, isBuildableIn, withSteering43, turnTime,
  type OwnShipView, type Placed,
} from '../../src/games/belt-foundry/shared';
import { SHUTTLE } from '../../src/games/belt-foundry/shared/colony-practice';
import { emptyTrip, tripLane } from '../../src/games/belt-foundry/core/empty-trip';
import { handlingNow, runFlight } from '../../src/games/belt-foundry/core/flight';
import { defOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { countPosts, piloted } from '../../src/games/belt-foundry/core/staff';
import { tripShip } from './colony/trip-ships';
import { REST } from '../../src/games/belt-foundry/core/rules';
import { step } from '../../src/games/belt-foundry/core/step';
import { GROWTH, shipAfter } from '../../src/games/belt-foundry/core/rivals/growth';
import { GUARD } from '../../src/games/belt-foundry/core/rivals/guard';
import { GUARD as OLD_GUARD } from '../../src/games/belt-foundry/core/rivals/first/guard';
import { OPTIONS, shipOf } from '../../src/games/belt-foundry/core/rivals/colony/design';
import { PIRATES } from '../../src/games/belt-foundry/core/rivals/colony/pirates';
import { turnAdvice } from '../../src/games/belt-foundry/ui/capacity';
import { tripText } from '../../src/games/belt-foundry/ui/trip-meter';

const jets = STARTER.modules.filter(m => m.type !== 'reactionWheel');
const oneWay = jets.filter(m => m.type !== 'thruster' || m.rot === 2);
const rotor = MODULES.reactionWheel;

it('requires actual steering and warns without preventing a legal build', () => {
  expect(MODULES.command.gyro).toBeUndefined();
  expect(rotor).toMatchObject({ w: 2, h: 2, mass: 10, gyro: 1200, energy: { store: 225, use: 8 } });
  expect(rotor.bom).toEqual({ steel: 10, motor: 1 });
  expect(jets).toEqual(STARTER.modules);
  expect(inspect(oneWay)).toMatchObject({ buildable: true, handling: { turn: 0 } });
  expect(turnAdvice(inspect(oneWay))).toMatch(/both ways/);
  expect(tripText(emptyTrip(oneWay))).toBe('Needs steering');
  expect(turnAdvice(inspect(STARTER.modules))).toBe('');
  // This same legal ship now turns in just under the 30 s warning threshold.
  const grown = shipOf(OPTIONS.map(o => o.name));
  const previous = withSteering43(() => inspect(grown));
  expect(turnTime(TURN / 2, previous.handling.turn)).toBeGreaterThan(30);
  expect(turnAdvice(previous)).toMatch(/Slow turns/);
  const current = inspect(grown);
  expect(turnTime(TURN / 2, current.handling.turn)).toBeLessThan(30);
  expect(turnAdvice(current)).toBe('');
  expect(emptyTrip(jets)).toHaveProperty('ticks');
});

it('moving the same flywheel changes the inertia without changing its torque', () => {
  const fit = (x: number, y: number) => {
    const modules: Placed[] = [...oneWay, { type: 'reactionWheel', x, y, rot: 0 }];
    const report = inspect(modules);
    expect(report.issues).toEqual([]);
    const { inertia, turn } = report.handling;
    expect(turn).toBe(Math.round(rotor.gyro! * TURN / (2 * Math.PI * inertia)));
    return report.handling;
  };
  const middle = fit(1, 1), end = fit(-6, 3);
  expect(middle.mass).toBe(end.mass);
  expect(middle.inertia).toBeLessThan(end.inertia);
  expect(middle.turn).toBeGreaterThan(end.turn);
});

it('pays both jets for a pure turn with no wheel, no translation and no guess at a free gyro', () => {
  const { state, ship } = tripLane(jets);
  expect(perform(state, 0, { type: 'stop', ship: ship.id }).ok).toBe(true);
  for (let n = 0; n < 150; n++) step(state);
  countPosts(state);
  expect(piloted(state, ship)).toBe(true);
  const { thrusters, wheels } = planOf(ship);
  expect(wheels.length).toBe(0);
  const fuel = () => thrusters.map(p => p.energy - p.drain);
  const before = fuel();
  ship.spin = TURN / 10;
  const wanted = handlingNow(ship).turn / TICK_RATE;
  runFlight(state);
  const firing = thrusters.filter(t => t.push > 0);
  expect(firing).toHaveLength(2);
  const [a, b] = firing;
  expect(Math.abs(a.rot - b.rot)).toBe(2);
  expect(a.swing).toBe(b.swing);
  expect(a.push * defOf(a).thrust!.main).toBeCloseTo(b.push * defOf(b).thrust!.main, 9);
  expect([ship.vx, ship.vy]).toEqual([0, 0]);
  expect(TURN / 10 - ship.spin).toBeCloseTo(wanted / 2, 0);
  const after = fuel();
  thrusters.forEach((p, i) => expect(before[i] - after[i]).toBeCloseTo(p.push * defOf(p).energy!.use / TICK_RATE, 8));
});

it('uses real packets at idle, stops drawing when off and resumes after a bot refills the wheel', () => {
  const { state, ship } = tripLane(SHUTTLE.modules);
  const [wheel] = planOf(ship).wheels;
  const active = (on: boolean) => expect(perform(state, 0, { type: 'setActive', ship: ship.id, module: wheel.id, on }).ok).toBe(true);
  const view = () => viewFor(state, 0).ships[ship.id] as OwnShipView;
  const fuel = () => wheel.energy - wheel.drain;
  expect(perform(state, 0, { type: 'stop', ship: ship.id }).ok).toBe(true);
  const before = fuel();
  for (let i = 0; i < 10 * TICK_RATE; i++) step(state);
  expect(before - fuel()).toBeCloseTo(10 * rotor.energy!.use, 8);
  active(false);
  expect(handlingNow(ship).turn).toBe(0);
  const off = fuel();
  expect(perform(state, 0, { type: 'move', ship: ship.id, x: ship.x + 50 * CELL, y: ship.y, heading: 0, queue: false }).ok).toBe(true);
  for (let i = 0; i < 25; i++) step(state);
  // A packet that was already on the way can still arrive after switch-off.
  // Any draw would leave a fractional packet missing.
  expect((fuel() - off) % PACKET).toBe(0);
  expect(fuel()).toBeGreaterThanOrEqual(off);
  expect(view().activity).toBe('noSteering');
  expect([ship.spin, ship.vx, ship.vy]).toEqual([0, 0, 0]);
  active(true);
  const hp = wheel.hp;
  wheel.hp = 1;
  expect(handlingNow(ship).turn).toBe(0);
  wheel.hp = hp;
  state.ledger.energyLost += wheel.energy;
  wheel.energy = wheel.drain = 0;
  expect(view().activity).toBe('noEnergy');
  for (let i = 0; i < 300 && !wheel.energy; i++) step(state);
  expect(fuel()).toBeGreaterThan(0);
  expect(handlingNow(ship).turn).toBeGreaterThan(0);
  for (let i = 0; i < 1000 && ship.route.length; i++) step(state);
  expect(ship.route).toEqual([]);
  expect(state.corps[0].notices.some(n => n.code === 'arrived')).toBe(true);
});

it('keeps the starter, shuttle, rival growth and patrol designs legal with powered steering', () => {
  const warp = [GUARD.modules, OLD_GUARD.modules, ...GROWTH.map((_, i) => shipAfter(GROWTH.slice(0, i + 1)))];
  const colony = [STARTER.modules, SHUTTLE.modules, ...PIRATES.map(p => p.modules), shipOf(OPTIONS.map(o => o.name))];
  for (const [mode, list] of [['warp', warp], ['colony', colony]] as const)
    for (const design of list) {
      const { issues, handling } = inspect(design);
      expect(issues).toEqual([]);
      expect(design.every(m => isBuildableIn(mode, m.type))).toBe(true);
      expect(handling.turn).toBeGreaterThan(0);
      expect(handling.ahead).toBeGreaterThan(0);
    }
});

it('keeps a heavy ship on its final heading while the wheels brake its last bit of spin', () => {
  const liner: Placed[] = [...tripShip('liner'), { type: 'reactionWheel', x: 0, y: 3, rot: 0 }];
  const { state, ship } = tripLane(liner);
  ship.route.length = 0;
  for (let n = 0; n < 150; n++) step(state);
  const { x, y } = ship;
  // Just inside both individual thresholds, moving back out of the heading
  // window. Releasing the pilot here used to report success too early.
  ship.heading = TURN - 360;
  ship.spin = -267;
  expect(perform(state, 0, { type: 'move', ship: ship.id, x: Math.round(x), y: Math.round(y), heading: 0, queue: false }).ok).toBe(true);
  step(state);
  expect(ship.route).toHaveLength(1);
  for (let n = 0; n < 500 && (ship.route.length || ship.spin); n++) step(state);
  expect(ship.route).toEqual([]);
  expect(ship.spin).toBe(0);
  expect(Math.abs(turnBetween(ship.heading, 0))).toBeLessThan(REST.turned);
  expect(state.corps[0].notices.some(n => n.code === 'arrived')).toBe(true);
});
