/**
 * node --import tsx tests/belt-foundry/maneuver-lab.ts [--held-out] [--long]
 * Run the same fixtures with each pilot. No input from a benchmark feeds back into the game.
 * One length is the longer side of the fitted footprint. Positions and velocities
 * use lengths and lengths/s. Angles and angular velocities use degrees and deg/s.
 */
import assert from 'node:assert/strict';
import { CELL, TURN, SPIN_DRAG, TOP_SPIN, PROSPECTOR, COURIER, boxOf, inspect,
  cosine, sine, nozzleLimit, spotIn, turnBetween, type GameMode, type Placed } from '../../src/games/belt-foundry/shared';
import { newMatch, assemble } from '../../src/games/belt-foundry/core/match';
import { handlingNow } from '../../src/games/belt-foundry/core/flight';
import { planOf, defOf } from '../../src/games/belt-foundry/core/hull';
import { step } from '../../src/games/belt-foundry/core/step';
import { REST } from '../../src/games/belt-foundry/core/rules';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { countPosts, operating, piloted } from '../../src/games/belt-foundry/core/staff';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';

type Point = [number, number, number | null];
interface Maneuver {
  id: string;
  goals: Point[];
  velocity?: [number, number];
  heading?: number;
  spin?: number;
  station?: boolean;
}
export const maneuvers: Maneuver[] = [
  { id: 'straight', goals: [[3, 0, 0]] },
  { id: 'turn', goals: [[0, 0, 90]] },
  { id: 'lateral', goals: [[0, .42, 0]] },
  { id: 'diagonal', goals: [[1.2, .85, 90]] },
  { id: 'opposite', goals: [[7, .4, 180]] },
  { id: 'redirect', velocity: [.31, .08], heading: 12, goals: [[2, -.65, 0]] },
  { id: 'slalom', goals: [[1, .48, null], [2, -.48, null], [3, .48, null], [4, 0, 0]] },
  { id: 'depot', heading: 36, station: true, goals: [[3, -.7, 270]] },
  { id: 'fast', velocity: [.265, -.015], spin: 5, goals: [[.66, .06, 12]] },
  { id: 'short', goals: [[.21, .012, 0]] },
];

// Longer single-leg transfers. New paths were kept separate until after
// freezing the optimizer. The fixture reflects y, heading and spin on Courier.
const transfers: Maneuver[] = [
  { id: 'run', goals: [[12, 0, 0]] },
  { id: 'cross', goals: [[6, 5, 90]] },
  { id: 'across', goals: [[0, 8, 0]] },
  { id: 'brake', goals: [[11, 1, 180]], velocity: [.75, -.06], spin: 3 },
  { id: 'rear', goals: [[-9, -2, 35]] },
  { id: 'redirectFar', goals: [[14, -5, 95]], velocity: [.46, .42], heading: 28 },
  { id: 'haul', goals: [[31, 2, 160]] },
  { id: 'fastFar', goals: [[6, .13, 0]], velocity: [.92, .05], spin: 5 },
];
const heldTransfers: Maneuver[] = [
  { id: 'b0', goals: [[10, 0, 0]] },
  { id: 'b1', goals: [[7.9, -3.6, 245]], spin: -4 },
  { id: 'b2', goals: [[-.35, 9.8, 12]] },
  { id: 'b3', goals: [[14, -2, 190]], velocity: [.64, .04], spin: 6 },
  { id: 'b4', goals: [[-8.3, 3.7, 345]] },
  { id: 'b5', goals: [[9.5, 5.5, 275]], velocity: [.36, -.37], heading: -21 },
  { id: 'b6', goals: [[28.3, 5.7, 193]] },
  { id: 'b7', goals: [[7.5, -.18, 5]], velocity: [.81, -.15], spin: 1 },
];

type Rig = 'wheel' | 'loaded' | 'offset' | 'low' | 'side' | 'without' | 'oneWay';
const rigs: Rig[] = ['wheel', 'loaded', 'offset', 'low', 'side', 'without', 'oneWay'];
const angle = (degrees: number) => Math.round(((degrees + 360) % 360) * TURN / 360) % TURN;
const degrees = (units: number) => units * 360 / TURN;
const rounded = (x: number) => +x.toFixed(4);

export function fixture(test: Maneuver, rig: Rig, mode: GameMode, held = false) {
  // Hold out a different footprint, mass distribution, brake mount, seed
  // and reflected routes. The offset rig is missing the lower aft jet.
  const courier = held;
  const x = courier ? -3 : -5;
  const modules: Placed[] = (courier ? COURIER : PROSPECTOR).modules.filter(p =>
    !(rig === 'offset' && p.type === 'thruster' && p.y === 3) &&
    !(rig === 'oneWay' && (p.type === 'thruster' && p.rot === 0 || p.type === 'wedge' && p.x === 0)));
  if (rig !== 'without') modules.push({ type: 'reactionWheel', x: x - 1, y: -5, rot: 0 });
  if (rig === 'side') modules.push({ type: 'thruster', x, y: 4, rot: 1 });
  assert.deepEqual(inspect(modules).issues, []);
  const boxes = modules.map(boxOf);
  const length = Math.max(Math.max(...boxes.map(p => p.x + p.w)) - Math.min(...boxes.map(p => p.x)),
    Math.max(...boxes.map(p => p.y + p.h)) - Math.min(...boxes.map(p => p.y)));
  const scale = length * CELL, seed = held ? 137 : 7;
  const s = newMatch({ match: 'maneuvers', seed, mode, players: [{ name: 'Pilot', human: true }] });
  s.rocks = []; s.arrivals = []; s.hulls = [];
  for (const c of s.corps) { c.bots = []; c.finds = []; }
  const cargo = rig === 'loaded' ? { copper: 45, silica: 100 } : {};
  const h = assemble(s, 0, 'Test', modules, cargo);
  const origin = { x: 0, y: 300 * CELL };
  Object.assign(h, origin, { heading: 0, spin: 0, vx: 0, vy: 0 });
  // Start the clock with a staffed command room. Power deliveries continue normally.
  for (let i = 0; i < 60; i++) step(s);
  countPosts(s);
  assert(piloted(s, h));
  const side = held ? -1 : 1;
  const [vx, vy] = test.velocity ?? [0, 0];
  Object.assign(h, origin, { heading: angle(side * (test.heading ?? 0)), spin: side * (test.spin ?? 0) * TURN / 360,
    vx: scale * vx, vy: side * scale * vy });
  const { thrusters, wheels } = planOf(h);
  if (rig === 'low') for (const jet of thrusters) jet.energy = jet.rot === 0 ? 12 : 33;
  const goals = test.goals.map(([a,b,deg]) => ({
    x: Math.round(origin.x + scale * a), y: Math.round(origin.y + scale * b * side),
    heading: deg === null ? null : angle(deg * side),
  }));
  const end = goals.at(-1)!;
  if (test.station) {
    const wall = s.world.stations[0];
    wall.x = end.x + wall.radius + Math.round(.77 * scale);
    wall.y = end.y + Math.round(.22 * scale * side);
  }
  const { mass, inertia } = handlingNow(h);
  const setup = { seed, mode, rig, length, mass, inertia, cargo, origin,
    actuators: [...thrusters, ...wheels].map(({ type, x, y, rot }) => ({ type, x, y, rot })), vx: h.vx, vy: h.vy,
    spin: h.spin, heading: h.heading, power: [...thrusters,...wheels].map(p => p.energy - p.drain), goals };
  for (const [i, g] of goals.entries())
    assert(perform(s, 0, { type: 'move', ship: h.id, ...g, queue: !!i }).ok);
  return { s, h, setup };
}

// Derive the wheel's contribution independently from observed spin and each
// measured jet burn. Omit clipped, sleeping or contact ticks from the count.
export function measure(s: State, h: Hull, goal: { x: number; y: number; heading: number | null },
    maxTicks: number, advance: () => void = () => step(s)) {
  let length = 0, rotation = 0, away = 0, least = Infinity, changes = 0, direction = 0, touches = 0;
  let joint = 0, vector = 0, mixed = 0, jets = 0, wheel = 0, all = 0;
  let finished = 0, settled = 0, stable = 0, rest = 0, peak = 0, sincePeak = 0, ticks = 0;
  let error = Infinity, off = Infinity, speed = 0, spin = 0, pass = h.route.length;
  const through: number[] = [];
  const initial = s.tick;
  const target = h.route.at(-1)!;
  const firstNotice = s.corps[h.owner].nextNotice;
  let elapsed = 0;
  const samples: number[] = [];
  while (ticks < maxTicks && !s.result) {
    const { x, y, heading, spin: prior } = h;
    const { inertia, centre } = handlingNow(h);
    const { thrusters, wheels } = planOf(h);
    const wheelCost = wheels.reduce((n, p) => n + (operating(s,p) ? defOf(p).energy!.use / 10 : 0), 0);
    const t = performance.now();
    advance();
    const ms = performance.now() - t;
    elapsed += ms;
    samples.push(ms);
    ticks = s.tick - initial;
    speed = Math.hypot(h.vx, h.vy) / CELL;
    spin = Math.abs(degrees(h.spin));
    error = Math.hypot(h.x - goal.x, h.y - goal.y) / CELL;
    off = Math.abs(degrees(turnBetween(h.heading, goal.heading ?? target.heading ?? h.heading)));
    if (h.route.length < pass) {
      pass = h.route.length;
      if (pass) through.push(rounded(speed));
      else finished = ticks;
    }
    if (!finished || ticks <= finished) {
      if (h.touched === s.tick) touches++;
      length += Math.hypot(h.x - x, h.y - y) / CELL;
      rotation += Math.abs(degrees(turnBetween(heading, h.heading)));
      if (speed > peak) { peak = speed; sincePeak = length; }
      if (pass <= 1) { least = Math.min(least, error); away = Math.max(away, error - least); }
      wheel += wheelCost;
      let torque = 0, fx = 0, fy = 0, burning = 0, tilted = 0;
      for (const jet of thrusters) {
        const d = defOf(jet);
        const p = spotIn(jet, { x: d.w / 2, y: d.h / 2 });
        const a = (jet.rot + 2) * TURN / 4 + jet.swing * nozzleLimit(jet.type);
        const f = d.thrust!.main * jet.push, dx = cosine(a) * f, dy = sine(a) * f;
        torque += (p.x - centre.x) * dy - (p.y - centre.y) * dx;
        fx += dx; fy += dy;
        jets += d.energy!.use * jet.push / 10;
        if (jet.push > .01) { burning++; if (Math.abs(jet.swing) >= 1 / 32) tilted++; }
      }
      if (Math.abs(fx) > 2) {
        if (direction && direction !== Math.sign(fx)) changes++;
        direction = Math.sign(fx);
      }
      if (h.touched !== s.tick && Math.abs(h.spin) < TOP_SPIN && h.spin) {
        const angular = (h.spin / (1 - .1 / SPIN_DRAG) - prior) * 10;
        const residual = angular * 2 * Math.PI / TURN * inertia - torque;
        if (Math.hypot(fx,fy) > 2 && Math.abs(degrees(angular)) > .25) {
          mixed++;
          if (burning >= 2 && tilted) {
            vector++;
            if (wheelCost && Math.abs(residual) > 1) {
              joint++;
              if (burning === thrusters.length) all++;
            }
          }
        }
      }
    }
    if (pass <= 1 && error < REST.near / CELL && off < degrees(REST.turned) && speed < REST.slow / CELL && Math.abs(h.spin) < REST.spin)
      stable++;
    else stable = 0;
    if (finished && !speed && !spin && !rest) rest = ticks;
    if (finished && stable >= 10 && rest) { settled = ticks - stable + 1; break; }
    if (finished && ticks - finished >= 50) break;
  }
  samples.sort((a, b) => a - b);
  const blocked = s.corps[h.owner].notices.some(n => n.id >= firstNotice && n.ship === h.id && n.code === 'blocked');
  const result = blocked ? 'blocked' : !finished ? 'timeout' : !settled ? 'miss' : 'ok';
  return { result, seconds: settled ? settled / 10 : null, clear: finished ? finished / 10 : null,
    rest: rest ? rest / 10 : null, cells: rounded(length), afterPeak: rounded(length - sincePeak), peak: rounded(peak),
    degrees: rounded(rotation), overshoot: rounded(away), switches: changes, touches, through,
    error: rounded(error), angleError: rounded(off), speed: rounded(speed), spin: rounded(spin),
    jetEnergy: rounded(jets), wheelEnergy: rounded(wheel), mixed, vector, joint, all, ticks,
    msPerTick: rounded(elapsed / ticks), p95: rounded(samples[Math.floor(samples.length * 0.95)] ?? 0),
    maxMs: rounded(samples.at(-1) ?? 0) };
}

if (process.argv[1]?.endsWith('maneuver-lab.ts') || process.argv[1]?.endsWith('bench.mjs')) {
  const held = process.argv.includes('--held-out');
  const long = process.argv.includes('--long');
  const trials = long ? (held ? heldTransfers : transfers) : maneuvers;
  const hulls: Rig[] = long ? ['wheel', 'loaded', 'offset', 'without'] : rigs;
  for (const rig of hulls) for (const test of trials) {
    const mode = (hulls.indexOf(rig) + trials.indexOf(test)) % 2 ? 'warp' : 'colony';
    const {s,h,setup} = fixture(test, rig, mode, held);
    const stats = measure(s,h,setup.goals.at(-1)!,1800);
    console.log(JSON.stringify({ id: test.id, setup, ...stats }));
  }
}
