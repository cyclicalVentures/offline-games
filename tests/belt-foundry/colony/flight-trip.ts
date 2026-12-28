/**
 * Run serially with node --import tsx tests/belt-foundry/colony/flight-trip.ts express (or liner).
 * The fixture supplies a legal, loaded hull at the exchange. No cash, passengers,
 * energy or provisions are added after that. For market purchases use economy-trip.ts cash=0.
 */
import assert from 'node:assert/strict';
import { CELL, MODULES, nozzleLimit, TICK_RATE, TURN, boxOf, cosine, sine, distance, inspect, turnBetween, type Stock } from '../../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { bag } from '../../../src/games/belt-foundry/core/bag';
import { peopleOn } from '../../../src/games/belt-foundry/core/colony/folk';
import { cargoOf, planOf } from '../../../src/games/belt-foundry/core/hull';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { REST } from '../../../src/games/belt-foundry/core/rules';
import { step } from '../../../src/games/belt-foundry/core/step';
import { colonyMatch } from './fixture';
import { shipAt } from './people-ships';
import { tripShip } from './trip-ships';

const kind = process.argv[2] ?? 'express';
assert(kind === 'express' || kind === 'liner');
const fast = kind === 'express';
const count = fast ? 4 : 20;
const modules = tripShip(kind);
assert.deepEqual(inspect(modules).issues, []);
const state = colonyMatch({ seed: 11, seats: 1, minutes: 50 });
const { people, station } = state.colony!;
const tally = people.tallies[0];
const home = 0;
const until = (ready: () => boolean, seconds: number) => {
  const start = state.tick;
  while (!ready()) {
    assert(!state.result && state.tick - start < seconds * TICK_RATE, `timed out at tick ${state.tick}`);
    step(state);
  }
  return (state.tick - start) / TICK_RATE;
};
until(() => state.tick >= 12 * 60 * TICK_RATE && people.list.filter((p) => p.at.on === 'exchange' && p.at.station === home).length >= count, 1500);
const cargo: Stock = fast ? { food: 10, water: 20, wafer: 40 } : { food: 230, water: 210 };
const hull = shipAt(state, home, modules, cargo);
assert.deepEqual(cargoOf(hull), bag(cargo));
const { thrusters } = planOf(hull);
const order = (command: Parameters<typeof perform>[2]) => assert(perform(state, 0, command).ok, command.type);
const wait = (seconds: number) => {
  for (let i = 0; i < seconds * TICK_RATE; i++) step(state);
};
wait(90); // Give the bots time to staff the ship and fill the rooms.
order({ type: 'board', ship: hull.id, count });
until(() => peopleOn(state, hull).length === count && !people.list.some((p) => p.owner === 0 && p.errand?.do === 'board'), 180);
assert.equal(tally.boarded, count);

function leg(destination: number) {
  const start = state.tick;
  order({ type: 'visitDepot', ship: hull.id, station: destination, queue: false });
  const [goal] = hull.route;
  assert(goal && goal.heading !== null);
  let pairs = 0;
  const elapsed = until(() => {
    const firing = thrusters.filter((p) => p.push);
    for (const p of firing) {
      assert(p.push > 0 && p.push <= 1 && Math.abs(p.swing) <= 1);
    }
    // Opposite jets are legal only as a balanced, torque-producing pair.
    // Never allow a third jet, unequal forces, or a cancelled burn.
    if (firing.some(p => firing.some(q => Math.abs(q.rot - p.rot) === 2))) {
      assert.equal(firing.length, 2);
      const [a, b] = firing;
      assert(Math.abs(a.swing * nozzleLimit(a.type) - b.swing * nozzleLimit(b.type)) < 1e-8);
      const force = a.push * MODULES[a.type].thrust!.main;
      assert(Math.abs(force - b.push * MODULES[b.type].thrust!.main) < 1e-7);
      const A = boxOf(a), B = boxOf(b);
      const angle = (a.rot + 2) * TURN / 4 + a.swing * nozzleLimit(a.type);
      const arm = (A.x + A.w / 2 - B.x - B.w / 2) * sine(angle) - (A.y + A.h / 2 - B.y - B.h / 2) * cosine(angle);
      assert(Math.abs(arm * force) > 1e-7, 'opposed jets with no useful torque');
      pairs++;
    }
    assert.equal(tally.dead, 0);
    return !hull.route.length;
  }, fast ? 120 : 660);
  assert(state.corps[0].notices.some((n) => n.ship === hull.id && n.code === 'arrived' && n.tick > start));
  assert(!hull.touched || hull.touched < start, `collision at tick ${hull.touched}`);
  assert(distance(0, 0, hull.vx, hull.vy) < REST.slow && Math.abs(hull.spin) < REST.spin);
  until(() => !hull.vx && !hull.vy && !hull.spin, 15);
  const off = distance(goal.x, goal.y, hull.x, hull.y);
  const angle = Math.abs(turnBetween(goal.heading, hull.heading));
  console.log({ kind, destination, elapsed, pairs, off: off / CELL, degrees: angle * 360 / TURN, aboard: peopleOn(state, hull).length });
  assert(off < REST.near * 2 && angle < REST.turned);
  const pose = [hull.x, hull.y, hull.heading];
  const debt = thrusters.map((p) => p.drain);
  for (let i = 0; i < 10 * TICK_RATE; i++) {
    step(state);
    assert(thrusters.every((p) => !p.push && !p.swing));
    assert.deepEqual([hull.x, hull.y, hull.heading], pose);
  }
  assert.deepEqual(thrusters.map((p) => p.drain), debt);
  assert.deepEqual([...problems(state), ...tallyProblems(state)], []);
}

leg(station);
assert.equal(peopleOn(state, hull).length, count);
order({ type: 'disembark', ship: hull.id, people: null, least: null });
until(() => tally.delivered === count, 180);
assert(tally.fares > 0);
leg(home);
assert.deepEqual([tally.delivered, tally.dead, peopleOn(state, hull).length], [count, 0, 0]);
