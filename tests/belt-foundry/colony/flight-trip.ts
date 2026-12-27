/**
 * Run serially with node --import tsx tests/belt-foundry/colony/flight-trip.ts express (or liner).
 * The fixture supplies a legal, loaded hull at the exchange. No cash, passengers,
 * energy or provisions are added after that. For market purchases use economy-trip.ts cash=0.
 */
import assert from 'node:assert/strict';
import { CELL, MODULES, TICK_RATE, TURN, distance, inspect, turnBetween, type ModuleType, type Placed, type Stock } from '../../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { bag } from '../../../src/games/belt-foundry/core/bag';
import { peopleOn } from '../../../src/games/belt-foundry/core/colony/folk';
import { cargoOf, planOf } from '../../../src/games/belt-foundry/core/hull';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { REST } from '../../../src/games/belt-foundry/core/rules';
import { step } from '../../../src/games/belt-foundry/core/step';
import { colonyMatch } from './fixture';
import { shipAt } from './people-ships';

// The economy study's liner and the same Express parts, with one power
// core next to each engine so bots have shorter trips with the packets.
const put = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const hall = (from: number, to: number, y = 0) => Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));
/** Rooms side by side along the corridor, above it or below. */
const row = (types: readonly ModuleType[], below: boolean) => {
  let x = 0;
  return types.map((type) => {
    const { w, h } = MODULES[type];
    const at = put(type, x, below ? 1 : -h);
    x += w;
    return at;
  });
};
/** One corridor with rooms along it, engines behind, and an airlock and a small thruster to brake with in front. */
const ship = (up: readonly ModuleType[], down: readonly ModuleType[], engines: readonly Placed[]) => {
  const long = (types: readonly ModuleType[]) => types.reduce((n, t) => n + MODULES[t].w, 0);
  const to = Math.max(long(up), long(down));
  return [...hall(-1, to), ...[-3, -2, -1, 1, 2, 3].map((y) => put('corridor', -1, y)), put('airlock', to + 1, 0), put('corridor', to, 1), put('thruster', to + 1, 1), ...row(up, false), ...row(down, true), ...engines];
};
const times = (n: number, type: ModuleType) => Array.from({ length: n }, () => type);
const kind = process.argv[2] ?? 'express';
assert(kind === 'express' || kind === 'liner');
const fast = kind === 'express';
const count = fast ? 4 : 20;
const modules = fast
  ? ship(['bigReactor', 'quarters', 'cabin', 'oxygen', 'command'], ['bigReactor', 'quarters', 'cabin', 'oxygen', 'smallStorage'], [put('largeThruster', -5, -3, 2), put('largeThruster', -5, 1, 2)])
  : [
      ...ship(
        ['quarters', 'quarters', ...times(8, 'cabin'), 'largeStorage'],
        ['reactor', 'reactor', 'reactor', 'bigOxygen', 'bigOxygen', 'cafeteria', 'bathroom', 'bathroom', 'command', 'recHall'],
        [-3, -2, 2, 3].map((y) => put('thruster', -3, y, 2)),
      ),
      ...hall(0, 21, -3),
      ...row(['cabin', 'cabin', 'smallStorage', ...times(4, 'largeStorage')], false).map((room) => ({ ...room, y: room.y - 3 })),
    ];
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
  const elapsed = until(() => {
    const firing = thrusters.filter((p) => p.push);
    for (const p of firing) {
      assert(p.push > 0 && p.push <= 1 && !p.swing);
      assert(!firing.some((q) => Math.abs(q.rot - p.rot) === 2), 'opposed jets');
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
  console.log({ kind, destination, elapsed, off: off / CELL, degrees: angle * 360 / TURN, aboard: peopleOn(state, hull).length });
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
