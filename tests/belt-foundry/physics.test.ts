import { describe, expect, it, vi } from 'vitest';
import { CELL, TURN, distance, dragAt, glide, toHull, toWorld } from '../../src/games/belt-foundry/shared';
import { below, streamSeed } from '../../src/games/belt-foundry/core/random';
import { isRock, shapeOf } from '../../src/games/belt-foundry/core/physics';
import { makeAsteroid } from '../../src/games/belt-foundry/core/rocks';
import type { Body, Hull, Rock, State } from '../../src/games/belt-foundry/core/state';
import { oreIn } from '../../src/games/belt-foundry/core/rocks';
import { pour } from '../../src/games/belt-foundry/core/bag';
import { Scene } from './scene';

// These take 3 to 7 seconds on a busy computer.
vi.setConfig({ testTimeout: 60_000 });

const bodies = (state: State): Body[] => [...state.hulls.filter((h) => h.parts.length), ...state.rocks];
/** How deep the middle of any edge cell of one body lies inside another, in cells. */
function deepest(state: State): number {
  let worst = 0;
  const all = bodies(state).map((body) => ({ body, shape: shapeOf(body) }));
  for (const a of all)
    for (const b of all) {
      if (a === b || distance(a.body.x, a.body.y, b.body.x, b.body.y) > a.shape.radius + b.shape.radius) continue;
      for (const c of a.shape.rim) {
        const p = toHull(b.body, b.shape.pivot, toWorld(a.body, a.shape.pivot, c));
        const x = Math.floor(p.x / CELL),
          y = Math.floor(p.y / CELL);
        if (!b.shape.solid(x, y)) continue;
        // Distance to the nearest free side of that cell.
        const free = [
          [!b.shape.solid(x - 1, y), p.x / CELL - x],
          [!b.shape.solid(x + 1, y), x + 1 - p.x / CELL],
          [!b.shape.solid(x, y - 1), p.y / CELL - y],
          [!b.shape.solid(x, y + 1), y + 1 - p.y / CELL],
        ] as const;
        worst = Math.max(worst, Math.min(...free.map(([open, d]) => (open ? d : 1))));
      }
    }
  return worst;
}
function rockAt(scene: Scene, x: number, y: number, radius: number): Rock {
  const { state } = scene;
  const streams = { rock: streamSeed(5, 'rock') };
  const rock = makeAsteroid(streams, 'rock', state.nextBody++, x, y, radius, 0.4, { iron: 1 });
  state.rocks.push(rock);
  pour(state.ledger.start, oreIn(rock));
  return rock;
}
const health = (state: State) => state.hulls.flatMap((h) => h.parts.map((p) => p.hp));

describe('solid bodies', () => {
  it('push each other, never overlap and never get damaged', () => {
    const scene = new Scene({ players: 2 });
    const ram = scene.hull(0),
      victim = scene.hull(1);
    Object.assign(ram, { x: 0, y: 300 * CELL, heading: 0 });
    Object.assign(victim, { x: 40 * CELL, y: 302 * CELL, heading: 20_000 });
    const rock = rockAt(scene, 70 * CELL, 300 * CELL, 5);
    const before = health(scene.state);
    let worst = 0;
    for (let i = 0; i < 400; i++) {
      if (i < 120) ram.vx = 14 * CELL;
      scene.run(1);
      worst = Math.max(worst, deepest(scene.state));
    }
    expect(worst).toBeLessThan(0.5);
    expect(victim.x).toBeGreaterThan(60 * CELL);
    expect(rock.x).toBeGreaterThan(75 * CELL);
    expect(health(scene.state)).toEqual(before);
    // Off centre, so it also turned.
    expect(victim.heading).not.toBe(20_000);
  });

  it('share a push by weight and lose nothing of it', () => {
    const scene = new Scene({ players: 2 });
    const [a, b] = [scene.hull(0), scene.hull(1)];
    for (const hull of [a, b]) for (const p of hull.parts) if (p.type === 'thruster') p.on = false;
    Object.assign(a, { x: 0, y: 300 * CELL, heading: 0, vx: 10 * CELL });
    Object.assign(b, { x: 24 * CELL, y: 300 * CELL, heading: TURN / 2 });
    const momentum = () => a.vx * shapeOf(a).mass + b.vx * shapeOf(b).mass;
    let should = momentum();
    for (let i = 0; i < 40; i++) {
      // Drag takes its share of each of them, and nothing else may be lost.
      for (const hull of [a, b]) should -= hull.vx * shapeOf(hull).mass * 0.1 * dragAt(Math.hypot(hull.vx, hull.vy));
      scene.run(1);
    }
    expect(b.vx).toBeGreaterThan(CELL);
    expect(Math.abs(momentum() / should - 1)).toBeLessThan(0.02);
  });

  it('stay apart in a crowd that is pulled together', () => {
    const scene = new Scene({ players: 4 });
    const streams = { d: streamSeed(9, 'd') };
    const { state } = scene;
    state.hulls.forEach((h, i) => Object.assign(h, { x: (i - 2) * 24 * CELL, y: 300 * CELL, heading: below(streams, 'd', TURN) }));
    for (let i = 0; i < 8; i++) rockAt(scene, (i - 4) * 22 * CELL, 340 * CELL, 4 + (i % 4));
    const before = health(state);
    let worst = 0,
      sum = 0;
    for (let i = 0; i < 300; i++) {
      for (const body of bodies(state)) {
        // As hard as the thrusters of a light ship push.
        const far = Math.max(CELL, distance(body.x, body.y, 0, 320 * CELL));
        body.vx -= (body.x / far) * 230;
        body.vy -= ((body.y - 320 * CELL) / far) * 230;
      }
      scene.run(1);
      const deep = deepest(state);
      worst = Math.max(worst, deep);
      sum += deep;
    }
    // Pressed hard from all sides cells may give a little, but nothing passes through.
    expect(worst).toBeLessThan(1);
    expect(sum / 300).toBeLessThan(0.4);
    expect(health(state)).toEqual(before);
  });

  it('cannot enter the depot or leave the belt', () => {
    const scene = new Scene();
    const hull = scene.hull();
    Object.assign(hull, { x: 60 * CELL, y: 0, heading: TURN / 2 });
    for (let i = 0; i < 100; i++) {
      hull.vx = -20 * CELL;
      scene.run(1);
      expect(distance(hull.x, hull.y, 0, 0)).toBeGreaterThan(22 * CELL);
    }
    Object.assign(hull, { x: 980 * CELL, y: 0 });
    for (let i = 0; i < 60; i++) {
      hull.vx = 20 * CELL;
      scene.run(1);
    }
    expect(distance(hull.x, hull.y, 0, 0)).toBeLessThan(1002 * CELL);
  });
  it('knows rocks from ships', () => {
    const scene = new Scene();
    expect(isRock(scene.hull() as Hull)).toBe(false);
    expect(isRock(rockAt(scene, 0, 300 * CELL, 4))).toBe(true);
  });
});

describe('a ship as fast as its engines make it', () => {
  /** Two ships, or a ship and a rock, and how often in a tick the fast one was deeper in the other than a cell. */
  const crash = (speed: number, into: 'rock' | 'ship' | 'station') => {
    const scene = new Scene({ players: 2 });
    const { state } = scene;
    const [a, b] = [scene.hull(0), scene.hull(1)];
    for (const hull of [a, b]) for (const p of hull.parts) if (p.type === 'thruster') p.on = false;
    const [at] = state.world.stations;
    const x = into === 'station' ? at.x : 0,
      y = into === 'station' ? at.y : 300 * CELL;
    Object.assign(b, into === 'ship' ? { x, y, heading: TURN / 4 } : { x: -300 * CELL, y: -300 * CELL });
    if (into === 'rock') rockAt(scene, x, y, 6);
    Object.assign(a, { x: x - 60 * CELL, y, heading: 0, vx: speed * CELL });
    let past = -Infinity;
    for (let i = 0; i < 60; i++) {
      scene.run(1);
      const other = into === 'ship' ? b : into === 'rock' ? state.rocks.at(-1)! : { x, y };
      // A glancing impact can deflect the hull at high speed. It can pass in
      // x once it is several ship lengths away in y. A crossing before the
      // first impact, or while their bounding circles can meet, is a failure.
      const separate = into === 'ship' && a.touched !== null && b.touched !== null &&
        Math.abs(a.y - b.y) > shapeOf(a).radius + shapeOf(b).radius;
      if (!separate) past = Math.max(past, a.x - other.x);
    }
    if (into === 'ship') {
      expect(a.touched).not.toBeNull();
      expect(b.touched).not.toBeNull();
    }
    return { past, a, b };
  };
  it.each(['rock', 'ship', 'station'] as const)('never jumps through a %s, at speeds that no ship reaches', (into) => {
    for (const speed of [20, 60, 120, 300, 700]) expect(crash(speed, into).past, `${into} at ${speed}`).toBeLessThan(0);
  });
  it('pushes away what it hits, and both go on without gaining anything', () => {
    const { a, b } = crash(120, 'ship');
    expect(b.vx).toBeGreaterThan(CELL);
    expect(a.vx * shapeOf(a).mass + b.vx * shapeOf(b).mass).toBeLessThan(120 * CELL * shapeOf(a).mass);
  });
  it('glides on for a long way without power, and loses the more speed the faster it is', () => {
    const scene = new Scene({ players: 1 });
    const hull = scene.hull(0);
    for (const p of hull.parts) if (p.type === 'thruster') p.on = false;
    scene.state.rocks = [];
    const retained = (speed: number) => {
      Object.assign(hull, { x: -600 * CELL, y: 300 * CELL, heading: 0, vx: speed * CELL, vy: 0 });
      scene.run(100);
      return hull.vx / (speed * CELL);
    };
    // The planner integrates continuous drag. Ten seconds of discrete ticks
    // should retain the same fraction to within a tenth of a percentage point.
    for (const speed of [5, 26, 80]) {
      const kept = retained(speed);
      expect(Math.abs(kept - glide(speed * CELL, 10).kept / (speed * CELL))).toBeLessThan(0.001);
      const decay = Math.exp(-10 / 80);
      const expected = decay / (1 + (80 * speed / 2200) * (1 - decay));
      expect(Math.abs(kept - expected)).toBeLessThan(0.001);
    }
  });
});
