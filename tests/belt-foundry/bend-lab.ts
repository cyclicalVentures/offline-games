/**
 * Run node --import tsx tests/belt-foundry/bend-lab.ts [route] [ship] [--trace].
 * Times and speeds are in game seconds and cells/s. The CPU sample covers the
 * isolated crew / flight / physics loop. The separate seven-rock run uses step.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CELL, TURN, TICK_RATE, distance, turnBetween } from '../../src/games/belt-foundry/shared';
import { SHUTTLE } from '../../src/games/belt-foundry/shared/colony-practice';
import { runCrew } from '../../src/games/belt-foundry/core/crew';
import { runFlight } from '../../src/games/belt-foundry/core/flight';
import { planOf } from '../../src/games/belt-foundry/core/hull';
import { runIndustry } from '../../src/games/belt-foundry/core/industry';
import { assemble, newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { rockShape, runPhysics } from '../../src/games/belt-foundry/core/physics';
import { FIRST_MAP } from '../../src/games/belt-foundry/core/rules';
import { countPosts } from '../../src/games/belt-foundry/core/staff';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { LOPSIDED, middle } from './flight-lab';

// Coordinates relative to launch, in cells. Every last heading is pinned east.
export const routes: Record<string, [number, number][]> = {
  right: [[100, 0], [100, -100]],
  shallow: [[100, 0], [200, -35]],
  reverse: [[100, 0], [0, 0]],
  zigzag: [[80, 0], [80, -75], [160, -75], [160, -150]],
  sweep: [[100, 0], [200, -35], [300, -110], [350, -210]],
  station: [[260, 0], [260, -120]],
  long: [[300, 0], [300, -300]],
  fast: [[1000, 0], [1000, -600]],
};
export const designs = ['starter', 'heavy', 'shuttle', 'patchy'] as const;
type Design = typeof designs[number];
const seed = JSON.stringify(newMatch({ seed: 7, match: 'bend', players: [{ name: 'P', human: true }] }));
const outer = JSON.stringify(newMatch({ seed: 7, match: 'bend', mode: 'colony', players: [{ name: 'P', human: true }] }));
const degrees = (n: number) => n * 360 / TURN;
const round = (n: number) => +n.toFixed(3);

export function bend(route: string, design: Design, { trace = false, reload = -1, queueAt = 0 } = {}) {
  let state = JSON.parse(route === 'fast' ? outer : seed) as State;
  state.rocks = [];
  state.arrivals = [];
  for (const corp of state.corps) corp.finds = [];
  let h = state.hulls[0];
  if (design === 'heavy' || design === 'shuttle') {
    state.corps[0].bots = [];
    state.hulls = [];
    h = design === 'heavy'
      ? assemble(state, 0, 'Heavy', LOPSIDED['warp core above, loaded'].modules, { iron: 100_000 })
      : assemble(state, 0, SHUTTLE.name, SHUTTLE.modules);
  }
  const wall = state.world.stations[0];
  Object.assign(h, route === 'station' ? { x: wall.x - 180 * CELL, y: wall.y } : { x: -150 * CELL, y: 450 * CELL }, { heading: 0 });
  if (route === 'fast') Object.assign(h, { x: 900 * CELL, y: 1200 * CELL });
  const goals = routes[route].map(([x, y]) => ({ x: h.x + x * CELL, y: h.y + y * CELL }));
  const end = { ...goals.at(-1)!, heading: 0 };
  const order = (i: number) => assert(perform(state, 0, {
    type: 'move', ship: h.id, ...goals[i], queue: i > 0, heading: i === goals.length - 1 ? end.heading : null,
  }).ok);
  const off = () => {
    const p = middle(h), goal = middle(h, end);
    return distance(p.x, p.y, goal.x, goal.y) / CELL;
  };
  const speed = () => Math.hypot(h.vx, h.vy) / CELL;
  let flightMs = 0;
  let waitingAt: number | undefined;
  const advance = () => {
    state.tick++;
    if (design === 'patchy' && state.tick % 40 === 0) {
      for (const p of planOf(h).thrusters) p.energy = Math.min(6, p.energy);
    }
    countPosts(state);
    const start = performance.now();
    runFlight(state);
    flightMs += performance.now() - start;
    runPhysics(state);
    runIndustry(state);
    runCrew(state);
  };
  let gap = Infinity, low = Infinity, wentBack = 0, swings = 0, high = 0, near = Infinity;
  const passes = [];
  const closest = goals.map(() => Infinity);
  let distanceFlown = 0, mostTurn = 0, peak = 0, reroutes = 0;
  const mins = goals.map(() => Infinity);
  order(0);
  while (state.tick < queueAt) advance();
  for (let i = 1; i < goals.length; i++) order(i);
  while (state.tick < 6000 && h.route.length) {
    if (h.route[0].course?.waiting !== undefined) waitingAt ??= state.tick;
    if (state.tick === reload) {
      state = JSON.parse(JSON.stringify(state)) as State;
      h = state.hulls[0];
    }
    const before = middle(h);
    const left = h.route.length;
    const bends = h.route[0].way?.length;
    advance();
    if (bends && h.route.length === left && (h.route[0].way?.length ?? 0) > bends) reroutes++;
    const now = middle(h);
    distanceFlown += distance(before.x, before.y, now.x, now.y) / CELL;
    const v = speed();
    peak = Math.max(peak, v);
    const heading = degrees(turnBetween(0, h.heading));
    if (left === goals.length) mostTurn = Math.max(mostTurn, Math.abs(heading));
    const current = goals.length - left;
    for (let i = Math.max(0, current - 1); i <= current; i++) {
      const d = distance(goals[i].x, goals[i].y, now.x, now.y) / CELL;
      closest[i] = Math.min(closest[i], d);
      if (d < 9) mins[i] = Math.min(mins[i], v);
    }
    if (h.route.length < left && left > 1) {
      passes.push({ t: state.tick / TICK_RATE, speed: round(v), vx: round(h.vx / CELL), vy: round(h.vy / CELL), heading: round(heading) });
    }
    if (route === 'station') gap = Math.min(gap, (distance(h.x, h.y, wall.x, wall.y) - planOf(h).radius - wall.radius) / CELL);
    if (left === 1) {
      const d = off();
      low = Math.min(low, d);
      if (low < 9) {
        wentBack = Math.max(wentBack, d - low);
        near = Math.min(near, d);
        if (d > near + 0.34) high = Math.max(high, d);
        if (d < high - 0.34) {
          swings++;
          high = 0;
          near = d;
        }
      }
    }
    if (trace && (state.tick % TICK_RATE === 0 || left !== h.route.length)) {
      const jets = planOf(h).thrusters;
      console.error([state.tick / TICK_RATE, h.route.length, (now.x - goals[0].x) / CELL, (now.y - goals[0].y) / CELL,
        h.vx / CELL, h.vy / CELL, heading, ...jets.map(p => p.push), h.route[0]?.course?.braking ? 1 : 0].map(round).join(' '));
    }
  }
  const arrival = { t: state.tick / TICK_RATE, off: round(off()), angle: round(Math.abs(degrees(turnBetween(0, h.heading)))), speed: round(speed()) };
  for (let i = 0; i < 10 * TICK_RATE; i++) advance();
  return {
    route, design, passes, mins: mins.slice(0, -1).map(round), closest: closest.slice(0, -1).map(round), mostTurn: round(mostTurn),
    ...arrival, later: round(off()), laterSpeed: round(speed()), arrived: state.corps[0].notices.some(n => n.code === 'arrived'),
    swings, wentBack: round(wentBack), gap: route === 'station' ? round(gap) : undefined, touched: h.touched, flown: round(distanceFlown),
    flightMs: round(flightMs), ticks: state.tick, peak: round(peak), reroutes, waitingAt,
  };
}

/** Same real seven-rock passage as flight.test. Report the closest bounding
 * circles separately from actual contacts between the irregular shapes. */
export function passage() {
  const { ship, rocks, goal } = JSON.parse(readFileSync(new URL('./cases/between-rocks.json', import.meta.url), 'utf8'));
  const state = newMatch({ seed: 3, match: 'scene', players: [{ name: 'P0', human: true }] }, FIRST_MAP);
  state.rocks = [];
  state.arrivals = [];
  for (const corp of state.corps) corp.finds = [];
  const h = assemble(state, 0, 'Extra', ship.modules);
  Object.assign(h, { x: ship.x, y: ship.y, heading: ship.heading, stance: 'hold' });
  for (const r of rocks) state.rocks.push({ ...r, id: state.nextBody++ });
  assert(perform(state, 0, { type: 'move', ship: h.id, ...goal, heading: null, queue: false }).ok);
  let gap = Infinity, growth = 0, least = Infinity, reroutes = 0;
  while (h.route.length && state.tick < 900) {
    const before = h.route[0].way?.length;
    step(state);
    let left = 0;
    let from = { x: h.x, y: h.y };
    const way = h.route[0]?.way ?? [];
    if (before && way.length > before) reroutes++;
    for (const point of way) {
      left += distance(from.x, from.y, point.x, point.y) / CELL;
      from = point;
    }
    if (left) {
      least = Math.min(least, left);
      growth = Math.max(growth, left - least);
    }
    for (const rock of state.rocks)
      gap = Math.min(gap, (distance(h.x, h.y, rock.x, rock.y) - planOf(h).radius - rockShape(rock).radius) / CELL);
  }
  return { t: state.tick / TICK_RATE, off: round(distance(h.x, h.y, goal.x, goal.y) / CELL), gap: round(gap), reroutes, growth: round(growth), touched: h.touched };
}

if (process.argv[1]?.endsWith('bend-lab.ts')) {
  const [route, ship] = process.argv.slice(2);
  const run = () => designs.filter(s => !ship || ship === s).flatMap(s =>
    Object.keys(routes).filter(r => !route || r === route).map(r => bend(r, s, { trace: process.argv.includes('--trace') })));
  const sample = () => {
    const start = process.cpuUsage();
    const results = run();
    return { cpu: process.cpuUsage(start), results };
  };
  if (!route) run();
  const samples = Array.from({ length: route ? 1 : 3 }, sample);
  const cost = ({ cpu }: ReturnType<typeof sample>) => cpu.user + cpu.system;
  samples.sort((a, b) => cost(a) - cost(b));
  console.log(JSON.stringify({ ...samples[Math.floor(samples.length / 2)], passage: route ? undefined : passage() }, null, 2));
}
