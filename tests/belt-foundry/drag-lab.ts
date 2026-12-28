/**
 * Run once per checkout with node --import tsx tests/belt-foundry/drag-lab.ts.
 * Separate processes matter: travel and the AI cache results for one drag law.
 * Times are simulation seconds, distances and speeds are in cells and cells/s.
 */
import assert from 'node:assert/strict';
import { CELL, DRAG, SPIN_DRAG, STARTER, TICK_RATE, TURN, distance, flightTime, turnBetween, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { SHUTTLE } from '../../src/games/belt-foundry/shared/colony-practice';
import { runCrew } from '../../src/games/belt-foundry/core/crew';
import { handlingNow, runFlight } from '../../src/games/belt-foundry/core/flight';
import { defOf, loadOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { runIndustry } from '../../src/games/belt-foundry/core/industry';
import { assemble, newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { runPhysics, shapeOf } from '../../src/games/belt-foundry/core/physics';
import { newColonyMind } from '../../src/games/belt-foundry/core/rivals/colony/mind';
import { model, root, trip } from '../../src/games/belt-foundry/core/rivals/colony/plan';
import { read } from '../../src/games/belt-foundry/core/rivals/colony/read';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { countPosts } from '../../src/games/belt-foundry/core/staff';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { directTrip } from '../../src/games/belt-foundry/ui/expedition/offers';
import { displayTime } from '../../src/games/belt-foundry/ui/presentation';
import { middle } from './flight-lab';

type Ship = 'starter' | 'full' | 'shuttle';
type Supply = 'bots' | 'continuous' | 'restart' | 'patchy';
const speed = (h: Hull) => Math.hypot(h.vx, h.vy) / CELL;
const fresh = (mode: 'warp' | 'colony') => newMatch({ match: 'drag', mode, seed: 7, players: [{ name: 'P', human: true }] });
const template = JSON.stringify(fresh('colony'));

// Clear lanes outside the inner belt. No map resizing, no starting momentum.
function lane(ship: Ship) {
  const state = JSON.parse(template) as State;
  state.rocks = [];
  state.arrivals = [];
  for (const corp of state.corps) corp.finds = [];
  let hull = state.hulls[0];
  if (ship !== 'starter') {
    state.hulls = [];
    state.corps[0].bots = [];
    hull = ship === 'full' ? assemble(state, 0, 'Full', STARTER.modules, { iron: 320 }) : assemble(state, 0, SHUTTLE.name, SHUTTLE.modules);
  }
  assert.equal(loadOf(hull), { starter: 118, full: 320, shuttle: 0 }[ship]);
  Object.assign(hull, { x: 900 * CELL, y: 1200 * CELL, heading: 0 });
  return { state, hull };
}

// Same tick order as step, omitting unrelated systems only for the isolated lanes.
// Restart switches off reactors for 30 s via normal commands. The other two
// controls provide continuous energy or repeat flight-lab's low-energy stress.
function tick(state: State, hull: Hull, supply: Supply, period = 40, offset = 0) {
  if (supply === 'restart' && (state.tick === 0 || state.tick === 30 * TICK_RATE)) {
    for (const p of planOf(hull).reactors)
      assert(perform(state, 0, { type: 'setActive', ship: hull.id, module: p.id, on: state.tick > 0 }).ok);
  }
  state.tick++;
  if (supply === 'continuous') {
    for (const p of hull.parts) {
      const def = defOf(p);
      if (def.thrust || p.type === 'command') p.energy = def.energy!.store;
    }
  } else if (supply === 'patchy' && (state.tick + offset) % period === 0) {
    for (const p of planOf(hull).thrusters) p.energy = Math.min(p.energy, 6);
  }
  countPosts(state);
  runFlight(state);
  runPhysics(state);
  runIndustry(state);
  runCrew(state);
}

function estimates(state: State, hull: Hull, station?: number) {
  const view = viewFor(state, 0);
  const s = view.ships[hull.id] as OwnShipView;
  const target = s.route[0];
  const far = distance(s.x, s.y, target.x, target.y);
  const seconds = flightTime(s.handling, far)!;
  assert.equal(target.eta, Math.ceil(seconds / 5) * 5 * TICK_RATE);
  const destination = station === undefined ? { ...target, reach: 0 } : { ...view.map.stations[station], reach: 40 * CELL };
  // Warp's stationWorth uses the distance to a berth 40 cells from the centre.
  const warpAI = view.colony ? undefined : flightTime(s.handling, Math.max(0, distance(s.x, s.y, destination.x, destination.y) - destination.reach));
  const planner = view.colony && model(read(view, newColonyMind(), s, { stock: s.cargo.stock, keeps: {}, lacks: {} }, 2400));
  return {
    cells: far / CELL, seconds, ui: s.route.map(w => displayTime(w.eta)),
    ai: planner ? trip(planner, root(planner), destination) : warpAI,
    direct: station !== undefined ? directTrip(view, s, station).match(/≈ ([^<]+)/)?.[1] : undefined,
  };
}

type Route = 'tap' | 'pose' | 'corner' | 'station' | 'warp' | 'colony';
export function fly(ship: Ship, cells: number, supply: Supply = 'bots', route: Route = 'tap', { period = 40, offset = 0 } = {}) {
  const world = route === 'warp' || route === 'colony' ? fresh(route) : undefined;
  const { state, hull } = world ? { state: world, hull: world.hulls[0] } : lane(ship);
  const station = route === 'colony' ? 2 : route === 'warp' ? 0 : undefined;
  const wall = state.world.stations[0];
  if (route === 'station') Object.assign(hull, { x: wall.x - cells * CELL / 2, y: wall.y });
  const move = (x: number, y: number, heading: number | null, queue = false) =>
    perform(state, 0, { type: 'move', ship: hull.id, x: hull.x + x * CELL, y: hull.y + y * CELL, heading, queue });
  if (station !== undefined) assert(perform(state, 0, { type: 'visitDepot', ship: hull.id, station, queue: false }).ok);
  else if (route === 'corner') {
    assert(move(cells, 0, null).ok);
    assert(move(cells, 50, TURN / 4, true).ok);
  } else assert(move(cells, 0, route === 'pose' ? 0 : null).ok);
  const eta = estimates(state, hull, station);
  const end = hull.route.at(-1)!;
  const { thrusters } = planOf(hull);
  const advance = () => world ? step(world) : tick(state, hull, supply, period, offset);
  const off = () => {
    const goal = middle(hull, { ...end, heading: end.heading ?? hull.heading });
    const here = middle(hull);
    return distance(here.x, here.y, goal.x, goal.y) / CELL;
  };
  const turned = () => Math.abs(turnBetween(hull.heading, end.heading ?? hull.heading)) * 360 / TURN;
  let peak = 0, peakAt = 0, dry = 0, energy = 0, backtrack = 0, low = Infinity, clearance = Infinity;
  let swings = 0, high = 0, near = Infinity;
  let brake: number | undefined, reverse: number | undefined, flip: number | undefined, corner: number | undefined;
  const limit = 600 * TICK_RATE;
  while (hull.route.length && state.tick < limit && !state.result) {
    const before = off(), vx = hull.vx, vy = hull.vy, heading = hull.heading * 2 * Math.PI / TURN;
    const along = (vx * Math.cos(heading) + vy * Math.sin(heading)) / Math.max(1, Math.hypot(vx, vy));
    const legs = hull.route.length;
    advance();
    if (legs > hull.route.length && legs > 1) corner = state.tick / TICK_RATE;
    if (speed(hull) > peak) {
      peak = speed(hull);
      peakAt = off();
    }
    if (end.course?.braking) brake ??= before;
    if (thrusters.some(p => p.rot === 2 && !p.energy)) dry++;
    for (const p of thrusters) {
      energy += p.push * defOf(p).energy!.use / TICK_RATE;
      if (p.push < 0.05 || Math.hypot(vx, vy) < CELL) continue;
      if (p.rot === 0 && along > 0.7) reverse ??= before;
      if (p.rot === 2 && along < -0.7) flip ??= before;
    }
    if (route === 'station') clearance = Math.min(clearance, (distance(hull.x, hull.y, wall.x, wall.y) - wall.radius - shapeOf(hull).radius) / CELL);
    const d = off();
    low = Math.min(low, d);
    if (low < 9) backtrack = Math.max(backtrack, d - low);
    // One swing is a departure and return of over a third of a cell near the end.
    if (d < 9 || near < 9) {
      near = Math.min(near, d);
      if (d > near + 0.34) high = Math.max(high, d);
      if (d < high - 0.34) {
        swings++;
        near = d;
        high = 0;
      }
    }
  }
  const arrived = state.corps[0].notices.some(n => n.code === 'arrived');
  const at = { time: state.tick / TICK_RATE, arrived, blocked: state.corps[0].notices.some(n => n.code === 'blocked'), off: off(), turned: turned(), speed: speed(hull) };
  for (let i = 0; i < 10 * TICK_RATE; i++) advance();
  return { ship, route, supply, ...eta, ...at, peak, peakAt, brake, reverse, flip, corner,
    clearance: route === 'station' ? clearance : undefined, touched: hull.touched, dry: dry / TICK_RATE, energy, backtrack, swings,
    later: off(), laterSpeed: speed(hull), laterTurn: turned() };
}

function coast() {
  const { state, hull } = lane('starter');
  const initial = 25716;
  hull.vx = initial;
  hull.spin = TURN / 10;
  while (hull.vx > initial / 2) {
    state.tick++;
    runPhysics(state);
    if (state.tick === 1) assert.equal(hull.spin, TURN / 10 * (1 - 0.1 / 20));
  }
  const analytic = Math.log(1 + DRAG.still / (DRAG.still + DRAG.each * initial)) / DRAG.still;
  const measured = state.tick / TICK_RATE;
  assert(Math.abs(measured - analytic) < 0.11);
  return { analytic, measured };
}

// Command Stop at a known speed with a staffed helm and real bot supply.
function stop(ship: Ship, initial: number, supply: Supply) {
  const { state, hull } = lane(ship);
  for (let i = 0; i < 10 * TICK_RATE; i++) tick(state, hull, 'bots');
  const start = middle(hull), then = state.tick;
  hull.vx = initial * CELL;
  assert(perform(state, 0, { type: 'stop', ship: hull.id }).ok);
  let far = 0, rest: number | undefined;
  while ((hull.vx || hull.vy || hull.spin) && state.tick - then < 180 * TICK_RATE) {
    tick(state, hull, supply);
    far = Math.max(far, (middle(hull).x - start.x) / CELL);
    if (speed(hull) < 0.1) rest ??= (state.tick - then) / TICK_RATE;
  }
  return { ship, supply, initial, far, rest, still: speed(hull) === 0 && hull.spin === 0 };
}

if (process.argv[1]?.endsWith('drag-lab.ts') && process.argv.includes('--interruptions')) {
  for (const [period, offset] of [[40, 0], [40, 10], [40, 20], [40, 30], [30, 0], [50, 0]]) {
    for (const ship of ['starter', 'full'] as const) {
      for (const cells of [1000, 2000]) {
        const f = fly(ship, cells, 'patchy', 'tap', { period, offset });
        console.log(JSON.stringify({ period, offset, ...f }));
      }
    }
  }
} else if (process.argv[1]?.endsWith('drag-lab.ts')) {
  const ships: Ship[] = ['starter', 'full', 'shuttle'];
  assert.equal(SPIN_DRAG, 20);
  const handling = ships.map(ship => {
    const h = handlingNow(lane(ship).hull);
    const top = (Math.sqrt(DRAG.still ** 2 + 4 * DRAG.each * h.ahead) - DRAG.still) / (2 * DRAG.each);
    assert.equal(h.speed, Math.round(top));
    return { ship, mass: h.mass, ahead: h.ahead / CELL, astern: h.astern / CELL, turn: h.turn, top: top / CELL };
  });
  const flights = [];
  for (const ship of ships) {
    for (const cells of [5, 25, 100, 500, 1000, 2000, 5000]) flights.push(fly(ship, cells));
    for (const cells of [1000, 2000]) {
      flights.push(fly(ship, cells, 'continuous'), fly(ship, cells, 'restart'), fly(ship, cells, 'patchy'), fly(ship, cells, 'bots', 'pose'));
    }
    flights.push(fly(ship, 100, 'bots', 'corner'), fly(ship, 1000, 'bots', 'station'));
  }
  flights.push(fly('starter', 0, 'bots', 'warp'), fly('starter', 0, 'bots', 'colony'));
  const stops = ships.flatMap((ship, i) => [25.716, handling[i].top].flatMap(v => [stop(ship, v, 'bots'), stop(ship, v, 'patchy')]));
  console.log(JSON.stringify({ drag: DRAG, spin: SPIN_DRAG, halfLife: coast(), handling, flights, stops }, null, 2));
  for (const f of flights) {
    assert(f.arrived && !f.blocked, JSON.stringify(f));
    assert(f.off < 0.7 && f.turned < 2 && f.laterSpeed < 0.035 && f.later < 0.8 && f.laterTurn < 2, JSON.stringify(f));
    if (f.route === 'station') assert(f.clearance! > 0 && !f.touched);
    if (f.supply === 'bots' && (f.route === 'pose' || f.route === 'tap')) assert.equal(f.swings, 0);
  }
  assert(stops.every(s => s.still));
}
