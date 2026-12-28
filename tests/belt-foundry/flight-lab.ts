/**
 * Flies ships to poses and through waypoints and writes down how they get there.
 *   npx tsx tests/belt-foundry/flight-lab.ts [--ship name] [--trace name:order]
 */
import { FIRST_SHIP, FIRST_UNARMED } from './unarmed';
import { CELL, MODULES, STARTER, TURN, distance, toWorld, turnBetween, type Placed, type Pose } from '../../src/games/belt-foundry/shared';
import { newMatch, assemble } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { step } from '../../src/games/belt-foundry/core/step';
import { handlingNow } from '../../src/games/belt-foundry/core/flight';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/first/growth';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';

// Historical one-way test hulls have no braking pair. Refit their bow
// physically for the current pilot, retaining the real airlock. The old
// save fixtures are loaded separately, without these additions.
export const wheelRefit = (modules: readonly Placed[]): Placed[] => [
  ...modules.filter(m => m.type !== 'airlock' && !(m.x === 2 && m.y === 1 && m.type === 'wedge')),
  { type: 'corridor', x: 1, y: 1, rot: 0 },
  { type: 'airlock', x: 1, y: 2, rot: 1 },
  { type: 'reactionWheel', x: 2, y: 1, rot: 0 },
];
export const earlier = wheelRefit(FIRST_UNARMED.modules);
const without = (x: number, y: number) => earlier.filter((m) => !(m.x === x && m.y === y));

/** Ships that fly differently: as built, lopsided, weak, loaded, and with a thruster that runs dry. Only the ones built on the starter of today have a thruster that brakes. */
const grown = [...earlier, ...GROWTH.filter((s) => !/^(warp|manifold)/.test(s.name)).flatMap((s) => s.modules)];
const bare = (modules: readonly Placed[]) => modules.filter((m) => m.type !== 'thruster' && (m.type !== 'wedge' || m.x !== -6));
const medium: Placed[] = [...bare(earlier), { type: 'mediumThruster', x: -8, y: -1, rot: 2 }];
/** Its shield stands where the big one goes. */
const open = grown.filter((m) => m.type !== 'shield' && (m.type !== 'wedge' || m.x !== -6));
const large: Placed[] = [...bare(open), { type: 'largeThruster', x: -9, y: -1, rot: 2 }];
export const SHIPS: Record<string, { modules: readonly Placed[]; load?: number; poor?: boolean }> = {
  starter: { modules: STARTER.modules },
  loaded: { modules: STARTER.modules, load: 1 },
  'starter without its brake': { modules: [...STARTER.modules.filter((m) => m.type !== 'thruster' || m.rot === 2), { type: 'reactionWheel', x: -5, y: -4, rot: 0 }] },
  first: { modules: wheelRefit(FIRST_SHIP.modules) },
  'first loaded': { modules: earlier, load: 1 },
  left: { modules: without(-7, 2) },
  right: { modules: without(-7, -2) },
  'left loaded': { modules: without(-7, 2), load: 1 },
  poor: { modules: earlier, poor: true },
  grown: { modules: grown },
  'grown weak': { modules: grown.filter((m) => m.type !== 'thruster' || m.y === 3), load: 1 },
  'poor left': { modules: without(-7, 2), poor: true },
  // Bigger thrusters, on their own and beside small ones.
  medium: { modules: medium },
  'medium loaded': { modules: medium, load: 1 },
  'medium poor': { modules: medium, poor: true },
  'medium off center': { modules: [...bare(earlier), { type: 'mediumThruster', x: -8, y: -3, rot: 2 }] },
  'two medium': { modules: [...bare(grown), { type: 'mediumThruster', x: -8, y: -3, rot: 2 }, { type: 'mediumThruster', x: -8, y: 2, rot: 2 }] },
  large: { modules: large },
  'large loaded': { modules: large, load: 1 },
  'large and small': { modules: [...open, { type: 'largeThruster', x: -9, y: -1, rot: 2 }] },
  'large sideways': { modules: [...grown, { type: 'largeThruster', x: 4, y: 2, rot: 1 }] },
};
/**
 * Ships that flew round a point for ever up to 0.15.2. Most have a heavy room far to one side of a big thruster:
 * pushed straight ahead they turn, and what holds against that pushes them aside.
 */
export const LOPSIDED: Record<string, { modules: readonly Placed[]; load?: number }> = {
  'warp core below': { modules: [...large, { type: 'warpCore', x: -7, y: 6, rot: 0 }] },
  'warp core below, loaded': { modules: [...large, { type: 'warpCore', x: -7, y: 6, rot: 0 }], load: 1 },
  'warp core above': { modules: [...large, { type: 'warpCore', x: -7, y: -8, rot: 0 }] },
  'warp core above, loaded': { modules: [...large, { type: 'warpCore', x: -7, y: -8, rot: 0 }], load: 1 },
  'manifold below, loaded': { modules: [...large, { type: 'manifold', x: -8, y: 6, rot: 0 }], load: 1 },
  // This one is in balance, but it turns so slowly that a point beside it stayed beside it.
  'slow to turn, loaded': {
    modules: [...large, { type: 'storage', x: 2, y: 5, rot: 0 }, { type: 'fab3', x: -8, y: 5, rot: 0 }, { type: 'fab3', x: -7, y: -8, rot: 0 }],
    load: 1,
  },
  'both, with small thrusters': {
    modules: [...open, { type: 'largeThruster', x: -9, y: -1, rot: 2 }, { type: 'warpCore', x: -7, y: 6, rot: 0 }, { type: 'manifold', x: 2, y: 4, rot: 0 }],
  },
};

export interface Leg {
  /** Cells from where it starts, and the heading asked for, in degrees. */
  x: number;
  y: number;
  deg: number | null;
}
const ready = new Map<string, string>();
export function still(kind: string): { state: State; hull: Hull } {
  let saved = ready.get(kind);
  if (!saved) {
    const { modules, load } = SHIPS[kind] ?? LOPSIDED[kind];
    const state = newMatch({ match: 'flight', seed: 3, practice: false, players: [{ name: 'P', human: true }] });
    Object.assign(state, { rocks: [], arrivals: [], hulls: [] });
    for (const corp of state.corps) corp.finds = [];
    const hull = assemble(state, 0, 'Lab', modules, load ? { iron: 100_000 } : {});
    Object.assign(hull, { x: 0, y: 300 * CELL, heading: 0, vx: 0, vy: 0, spin: 0 });
    ready.set(kind, (saved = JSON.stringify(state)));
  }
  const state = JSON.parse(saved) as State;
  return { state, hull: state.hulls[0] };
}
/** World place of the centre of mass, which stays where it is while a ship turns. */
export function middle(hull: Hull, pose: Pose = hull): { x: number; y: number } {
  const { centre } = handlingNow(hull);
  return toWorld(pose, hull.pivot, { x: centre.x * CELL, y: centre.y * CELL });
}

export interface Flight {
  /** Seconds until the order was done, or null when it never was. */
  time: number | null;
  /** Cells and degrees off when the order ended, and 10 seconds later. */
  off: number;
  turned: number;
  speed: number;
  spin: number;
  later: number;
  laterTurned: number;
  laterSpeed: number;
  /** Seconds after which it stayed within 0.7 cells and 5 degrees, also after the order was done. */
  calm: number;
  /** Seconds spent within 9 cells of the end before the order was done. */
  near: number;
  /** How often it came closer again after it had been moving away, by more than a third of a cell, or turned back by over 3 degrees. */
  swings: number;
  sways: number;
  /** Cells it went away again at most, once it had been nearer. */
  farthest: number;
  /** Times a thruster changed from pushing to pulling or back within the last 9 cells, a second. */
  flips: number;
}
const degrees = (n: number) => (n * 360) / TURN;
const inTurn = (deg: number) => Math.round((((deg % 360) + 360) % 360) * (TURN / 360));

export function settle(kind: string, legs: readonly Leg[], { most = 120, trace = false } = {}): Flight & { passed: number[] } {
  const { state, hull } = still(kind);
  const poor = SHIPS[kind]?.poor;
  const goals = legs.map((l) => ({ x: Math.round(l.x * CELL), y: 300 * CELL + Math.round(l.y * CELL), heading: l.deg === null ? null : inTurn(l.deg) }));
  goals.forEach((g, i) => {
    const answer = perform(state, 0, { type: 'move', ship: hull.id, ...g, queue: i > 0 });
    if (!answer.ok) throw Error(JSON.stringify(answer));
  });
  const end = hull.route.at(-1)!;
  let heading = end.heading ?? hull.heading;
  const off = () => {
    const now = middle(hull),
      goal = middle(hull, { x: end.x, y: end.y, heading });
    return distance(now.x, now.y, goal.x, goal.y) / CELL;
  };
  const turned = () => Math.abs(degrees(turnBetween(hull.heading, heading)));
  let time: number | null = null,
    calm = 0,
    near = 0,
    swings = 0,
    sways = 0,
    farthest = 0,
    least = Infinity,
    flips = 0,
    low = Infinity,
    high = 0,
    lowTurn = Infinity,
    highTurn = 0,
    away = false,
    awayTurn = false;
  const signs = new Map<number, number>();
  const passed: number[] = [];
  let left = hull.route.length;
  let at = { off: 0, turned: 0, speed: 0, spin: 0 };
  const speed = () => distance(0, 0, hull.vx, hull.vy) / CELL;
  for (let tick = 1; tick <= most * 10; tick++) {
    if (poor && tick % 40 === 0) for (const p of hull.parts) if (MODULES[p.type].thrust) p.energy = Math.min(p.energy, 6);
    step(state);
    heading = hull.route.at(-1)?.heading ?? heading;
    const d = off(),
      t = turned();
    if (d > 0.7 || t > 5) calm = tick / 10;
    if (hull.route.length < left) {
      left = hull.route.length;
      passed.push(tick / 10);
    }
    if (left === 1 && d < 9) {
      near += 0.1;
      least = Math.min(least, d);
      farthest = Math.max(farthest, d - least);
      if (d < low) low = d;
      if (d > low + 0.34 && !away) {
        away = true;
        high = d;
      }
      if (away) {
        high = Math.max(high, d);
        if (d < high - 0.34) {
          swings++;
          away = false;
          low = d;
        }
      }
      if (t < lowTurn) lowTurn = t;
      if (t > lowTurn + 3 && !awayTurn) {
        awayTurn = true;
        highTurn = t;
      }
      if (awayTurn) {
        highTurn = Math.max(highTurn, t);
        if (t < highTurn - 3) {
          sways++;
          awayTurn = false;
          lowTurn = t;
        }
      }
      for (const p of hull.parts)
        if (MODULES[p.type].thrust)
          for (const [n, u] of [p.push, p.swing].entries()) {
            const key = p.id * 2 + n;
            if (Math.abs(u) < 0.05) continue;
            if ((signs.get(key) ?? Math.sign(u)) !== Math.sign(u)) flips++;
            signs.set(key, Math.sign(u));
          }
    }
    if (trace)
      console.log(
        [tick / 10, left, d.toFixed(2), turned().toFixed(1), speed().toFixed(2), degrees(hull.spin).toFixed(1), ...hull.parts.filter((p) => MODULES[p.type].thrust).flatMap((p) => [p.push.toFixed(2), p.swing.toFixed(2)])].join('\t'),
      );
    if (!hull.route.length) {
      time = tick / 10;
      at = { off: d, turned: t, speed: speed(), spin: Math.abs(degrees(hull.spin)) };
      break;
    }
  }
  if (time === null) at = { off: off(), turned: turned(), speed: speed(), spin: Math.abs(degrees(hull.spin)) };
  if (time !== null)
    for (let i = 1; i <= 100; i++) {
      step(state);
      if (off() > 0.7 || turned() > 5) calm = time + i / 10;
    }
  return { ...at, time, calm, near, swings, sways, farthest, flips: near ? flips / near : 0, later: off(), laterTurned: turned(), laterSpeed: speed(), passed };
}

/** One order each: short hops, slides, half turns and long flights. */
export const POSES: Leg[] = [1, 2.5, 5, 8, 12, 17, 25, 40, 90].flatMap((far) =>
  [0, 70, 180, 250].flatMap((way) =>
    [0, 45, 90, 180, 270].map((deg) => ({ x: far * Math.cos((way * Math.PI) / 180), y: far * Math.sin((way * Math.PI) / 180), deg })),
  ),
);
/** Lines, corners and doubling back, with the points near and far from each other. */
export const WAYS: Record<string, Leg[]> = {
  straight: [30, 60, 90].map((x) => ({ x, y: 0, deg: null })),
  corner: [{ x: 40, y: 0, deg: null }, { x: 40, y: 40, deg: null }, { x: 80, y: 40, deg: null }],
  back: [{ x: 50, y: 0, deg: null }, { x: 0, y: 4, deg: null }],
  close: [6, 12, 18, 24].map((x, i) => ({ x, y: i % 2 ? 5 : 0, deg: null })),
  faced: [{ x: 40, y: 0, deg: 90 }, { x: 80, y: 20, deg: 180 }],
  far: [{ x: 120, y: 30, deg: null }, { x: 200, y: -40, deg: null }],
};
const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? NaN;
const worst = (list: number[]) => Math.max(...list);

if (process.argv[1]?.endsWith('flight-lab.ts')) {
  const arg = (name: string) => {
    const i = process.argv.indexOf('--' + name);
    return i < 0 ? null : process.argv[i + 1];
  };
  const trace = arg('trace');
  if (trace) {
    const [kind, order] = trace.split(':');
    const legs = WAYS[order] ?? [((n) => ({ x: n[0], y: n[1], deg: n[2] ?? null }))(order.split(',').map(Number))];
    console.log(JSON.stringify({ ...settle(kind, legs, { most: Number(arg('most') ?? 60), trace: true }) }));
  } else {
    for (const kind of Object.keys(SHIPS)) {
      if (arg('ship') && arg('ship') !== kind) continue;
      const { hull } = still(kind);
      const h = handlingNow(hull);
      const all = POSES.map((leg) => ({ leg, f: settle(kind, [leg]) }));
      const done = all.filter(({ f }) => f.time !== null).map(({ f }) => f);
      const every = all.map(({ f }) => f);
      console.log(
        `${kind.padEnd(12)} ahead ${h.ahead} astern ${h.astern} | done ${done.length}/${all.length}` +
          ` | whole s median ${median(done.map((f) => f.time!)).toFixed(1)} | in place for good s median ${median(every.map((f) => f.calm)).toFixed(1)} worst ${worst(every.map((f) => f.calm)).toFixed(1)} | near s median ${median(every.map((f) => f.near)).toFixed(1)} worst ${worst(every.map((f) => f.near)).toFixed(1)}` +
          ` | went away again at most ${worst(every.map((f) => f.farthest)).toFixed(2)} cells, came back ${every.filter((f) => f.swings).length} orders, most ${worst(every.map((f) => f.swings))}` +
          ` | turned back ${every.filter((f) => f.sways).length}, most ${worst(every.map((f) => f.sways))}` +
          ` | flips/s ${median(every.map((f) => f.flips)).toFixed(1)} worst ${worst(every.map((f) => f.flips)).toFixed(1)}` +
          ` | end off ${median(done.map((f) => f.off)).toFixed(2)}/${worst(done.map((f) => f.off)).toFixed(2)} cells ${worst(done.map((f) => f.turned)).toFixed(1)}° ${worst(done.map((f) => f.speed)).toFixed(2)} c/s` +
          ` | 10 s later ${worst(done.map((f) => f.later)).toFixed(2)} cells ${worst(done.map((f) => f.laterTurned)).toFixed(1)}° ${worst(done.map((f) => f.laterSpeed)).toFixed(2)} c/s`,
      );
      for (const { leg, f } of [...all].sort((a, b) => b.f.near - a.f.near).slice(0, 3))
        console.log(`   slowest: ${leg.x.toFixed(1)},${leg.y.toFixed(1)},${leg.deg}  near ${f.near.toFixed(1)} s, calm ${f.calm}, came back ${f.swings}, turned back ${f.sways}, done ${f.time}`);
      for (const [name, legs] of Object.entries(WAYS)) {
        const f = settle(kind, legs);
        console.log(`   way ${name.padEnd(9)} points passed at ${f.passed.join(', ') || 'never'}`);
      }
    }
  }
}
