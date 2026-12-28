import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CELL, TURN, distance, turnBetween, type Command } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { pour } from '../../src/games/belt-foundry/core/bag';
import { cleanOf, handlingNow } from '../../src/games/belt-foundry/core/flight';
import { planOf } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { oreIn } from '../../src/games/belt-foundry/core/rocks';
import { FIRST_MAP, PASS, REST } from '../../src/games/belt-foundry/core/rules';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { wheelRefit, LOPSIDED, SHIPS, WAYS, middle, settle, still, type Leg } from './flight-lab';
import { Scene } from './scene';

/** Short hops, slides, a turn on the spot, half turns and long flights. */
const ORDERS: Leg[] = [
  { x: 1, y: 0, deg: 180 },
  { x: -2.5, y: 0, deg: 0 },
  { x: 5, y: -3, deg: 270 },
  { x: 8, y: 0, deg: 180 },
  { x: -8, y: 9, deg: 45 },
  { x: 0, y: 17, deg: 0 },
  { x: -25, y: 0, deg: 0 },
  { x: 30, y: 26, deg: 270 },
  { x: -90, y: 0, deg: 90 },
];
const speed = (hull: Hull) => distance(0, 0, hull.vx, hull.vy) / CELL;
const order = (state: State, command: Omit<Extract<Command, { type: 'move' }>, 'type'>) =>
  expect(perform(state, 0, { type: 'move', ...command })).toMatchObject({ ok: true });
const run = (state: State, ticks: number) => {
  for (let i = 0; i < ticks; i++) step(state);
};
const told = (state: State, code: string) => state.corps[0].notices.filter((n) => n.code === code).length;

describe('a ship sent to a place', () => {
  it.each(Object.keys(SHIPS))('comes to rest there and stays, without swinging or fussing: %s', (kind) => {
    const miss = /large|two|grown/.test(kind) ? 0.72 : 0.36;
    for (const leg of ORDERS) {
      // One with a big thruster at the back and one command module needs 40 seconds only to turn right round, and does it twice.
      const f = settle(kind, [leg], { most: 240 });
      const what = `${kind} ${leg.x},${leg.y},${leg.deg}`;
      expect(f.time, what).not.toBeNull();
      // Within a third of a cell and 2 degrees when it says that it is there. Nobody goes round again for less than a cell when that
      // takes minutes, so a big one may miss by twice as much.
      expect(f.off, what).toBeLessThanOrEqual(miss);
      expect(f.turned, what).toBeLessThanOrEqual(2);
      expect(f.speed, what).toBeLessThanOrEqual(0.15);
      // Ten seconds later it lies still in the same place.
      expect(f.later, what).toBeLessThanOrEqual(miss + 0.09);
      expect(f.laterTurned, what).toBeLessThanOrEqual(2);
      expect(f.laterSpeed, what).toBeLessThan(0.035);
      // Once it is near it never goes away again by more than half a cell. One that loses its energy in the middle of braking glides
      // on, and has to come back.
      expect(f.farthest, what).toBeLessThan(SHIPS[kind].poor ? 6 : 0.5);
      expect(f.swings, what).toBeLessThanOrEqual(SHIPS[kind].poor ? 2 : 0);
      // Without a thruster that brakes it has to turn away from how it should lie, and back again. That is once for its brake, and
      // once more when it was so near that it first had to turn towards its goal.
      expect(f.sways, what).toBeLessThanOrEqual(kind === 'starter' || kind === 'loaded' ? 1 : 2);
      expect(f.flips, what).toBeLessThan(3);
    }
  });
  it('gets a ship going that is so weak that it hardly moves in one tick', () => {
    const { state, hull } = still('grown weak');
    expect(cleanOf(hull, handlingNow(hull)).push[2]).toBeLessThan(250);
    order(state, { ship: hull.id, x: -5 * CELL, y: 300 * CELL, heading: 0, queue: false });
    run(state, 400);
    expect(distance(hull.x, hull.y, -5 * CELL, 300 * CELL)).toBeLessThan(CELL);
  });
});

describe('a ship that hardly flies straight or hardly turns', () => {
  /** Single places and whole routes, near and far. All of them had a ship that never got there. */
  const routes: Record<string, Leg[]> = {
    ahead: [{ x: 90, y: -30, deg: null }],
    behind: [{ x: -40, y: 10, deg: 180 }],
    beside: [{ x: 0, y: 60, deg: 90 }],
    'close beside': [{ x: 22, y: 36, deg: null }],
    ...WAYS,
  };
  it.each(Object.keys(LOPSIDED))('gets everywhere and does not fly round a point: %s', (kind) => {
    for (const [name, legs] of Object.entries(routes)) {
      // With one command module and all of its push at the back, half a turn alone takes the slowest of them a minute.
      const flight = settle(kind, legs, { most: 200 });
      expect(flight.time, `${kind}, ${name}`).not.toBeNull();
      expect(flight.off, `${kind}, ${name}`).toBeLessThanOrEqual(0.36);
      expect(flight.passed, `${kind}, ${name}`).toHaveLength(legs.length);
    }
  });
});

describe('a ship between rocks', () => {
  const start = () => {
    const { ship, goal, rocks } = JSON.parse(readFileSync(new URL('./cases/between-rocks.json', import.meta.url), 'utf8'));
    // The match it is from had the larger belt.
    const scene = new Scene({ plan: FIRST_MAP });
    const { state } = scene;
    const hull = scene.ship(wheelRefit(ship.modules));
    Object.assign(hull, { x: ship.x, y: ship.y, heading: ship.heading, stance: 'hold' });
    for (const rock of rocks) {
      state.rocks.push({ ...rock, id: state.nextBody++ });
      pour(state.ledger.start, oreIn(rock));
    }
    scene.ok({ type: 'move', ship: hull.id, ...goal, heading: null, queue: false });
    return { state, hull, goal };
  };
  it('takes one way out and keeps to it, although the one with more room comes and goes', () => {
    const { state, hull, goal } = start();
    let least = Infinity,
      longer = 0;
    for (let tick = 0; tick < 900 && hull.route.length; tick++) {
      step(state);
      let left = 0,
        from = { x: hull.x, y: hull.y };
      for (const bend of hull.route[0]?.way ?? []) {
        left += distance(from.x, from.y, bend.x, bend.y) / CELL;
        from = bend;
      }
      if (!left) continue;
      least = Math.min(least, left);
      longer = Math.max(longer, left - least);
    }
    expect(hull.route).toEqual([]);
    expect(distance(hull.x, hull.y, goal.x, goal.y)).toBeLessThan(CELL);
    // What is left to fly never grows again by more than it swings out in a bend.
    expect(longer).toBeLessThan(10);
    expect(told(state, 'arrived')).toBe(1);
  });
  it('goes on the same when it is saved on the way with little room', () => {
    const { state, hull } = start();
    while (!hull.route[0].tight) step(state);
    const saved: State = JSON.parse(JSON.stringify(state));
    for (let tick = 0; tick < 900; tick++) {
      step(state);
      step(saved);
      if (tick % 100 === 0) expect(hashOf(saved)).toBe(hashOf(state));
    }
    expect(hull.route).toEqual([]);
    expect(hashOf(saved)).toBe(hashOf(state));
  });
});

describe('points on the way', () => {
  it.each(['starter', 'left', 'loaded', 'poor', 'grown', 'medium', 'two medium', 'large', 'large loaded', 'large and small', 'large sideways'])('are passed in order without stopping or circling: %s', (kind) => {
    for (const [name, legs] of Object.entries(WAYS)) {
      const { state, hull } = still(kind);
      legs.forEach((l, i) =>
        order(state, {
          ship: hull.id,
          x: Math.round(l.x * CELL),
          y: Math.round((300 + l.y) * CELL),
          heading: l.deg === null ? null : Math.round((l.deg * TURN) / 360),
          queue: i > 0,
        }),
      );
      const near = legs.map(() => Infinity);
      const line = [{ x: 0, y: 0 }, ...legs];
      const long = legs.reduce((sum, l, i) => sum + distance(l.x, l.y, line[i].x, line[i].y) * CELL, 0);
      let left = legs.length,
        before = { x: 0, y: 300 * CELL },
        flown = 0;
      for (let tick = 0; tick < 1200 && hull.route.length; tick++) {
        step(state);
        flown += distance(before.x, before.y, hull.x, hull.y);
        before = { x: hull.x, y: hull.y };
        const now = middle(hull);
        legs.forEach((l, i) => (near[i] = Math.min(near[i], distance(now.x, now.y, l.x * CELL, (300 + l.y) * CELL))));
        if (hull.route.length < left) {
          // One after the other, and on the move.
          expect(hull.route.length, name).toBe(left - 1);
          if (left > 1 && name === 'straight') expect(speed(hull)).toBeGreaterThan(3);
          left--;
        }
      }
      expect(hull.route.length, `${kind} ${name}`).toBe(0);
      // Big thrusters push little to the side, so such a ship takes corners wider and passes points from further off.
      const wide = /medium|large/.test(kind);
      for (const n of near.slice(0, -1)) expect(n, `${kind} ${name}`).toBeLessThan(PASS.near * (wide ? 2 : 1.5));
      // It may swing wide where the route turns back, but it does not go round again.
      // A loaded one with nothing but one big thruster at the back glides on while it turns.
      expect(flown, `${kind} ${name}`).toBeLessThan((long * 1.35 + 30 * CELL) * (kind === 'large loaded' ? 1.6 : wide ? 1.25 : 1));
      expect(told(state, 'arrived')).toBe(1);
    }
  });
  it('becomes the end when the last one is taken back, and the ship rests there', () => {
    const { state, hull } = still('starter');
    order(state, { ship: hull.id, x: 40 * CELL, y: 300 * CELL, heading: TURN / 4, queue: false });
    order(state, { ship: hull.id, x: 80 * CELL, y: 300 * CELL, heading: null, queue: true });
    run(state, 40);
    expect(perform(state, 0, { type: 'undoWaypoint', ship: hull.id }).ok).toBe(true);
    run(state, 400);
    expect(hull.route).toEqual([]);
    expect(distance(hull.x, hull.y, 40 * CELL, 300 * CELL)).toBeLessThan(CELL / 2);
    expect(Math.abs(turnBetween(hull.heading, TURN / 4))).toBeLessThan(REST.turned);
  });
});

describe('orders that change', () => {
  it.each(['starter', 'left', 'grown weak', 'medium', 'large loaded'])('Stop brings it to rest wherever it is: %s', (kind) => {
    for (const after of [60, 110, 160]) {
      const { state, hull } = still(kind);
      order(state, { ship: hull.id, x: 90 * CELL, y: 300 * CELL, heading: TURN / 2, queue: false });
      run(state, after);
      expect(perform(state, 0, { type: 'stop', ship: hull.id }).ok).toBe(true);
      expect(hull.route).toEqual([]);
      let ticks = 0;
      while ((hull.vx || hull.vy || hull.spin) && ticks < 900) {
        step(state);
        ticks++;
      }
      expect(ticks, `${kind} ${after}`).toBeLessThan(900);
      const at = { x: hull.x, y: hull.y, heading: hull.heading };
      run(state, 50);
      expect({ x: hull.x, y: hull.y, heading: hull.heading }).toEqual(at);
      expect(planOf(hull).thrusters.every((t) => !t.push && !t.swing)).toBe(true);
    }
  });
  it.each(['starter', 'left', 'loaded', 'two medium', 'large and small'])('a new order takes the place of the old one at once: %s', (kind) => {
    for (const after of [30, 70, 110]) {
      const { state, hull } = still(kind);
      order(state, { ship: hull.id, x: 60 * CELL, y: 300 * CELL, heading: 0, queue: false });
      run(state, after);
      order(state, { ship: hull.id, x: -10 * CELL, y: 320 * CELL, heading: TURN / 4, queue: false });
      expect(hull.route).toHaveLength(1);
      run(state, /two|large/.test(kind) ? 1800 : 600);
      expect(hull.route, `${kind} ${after}`).toEqual([]);
      expect(distance(hull.x, hull.y, -10 * CELL, 320 * CELL)).toBeLessThan(CELL / 2);
      expect(speed(hull)).toBe(0);
      expect(told(state, 'arrived')).toBe(1);
    }
  });
});

describe('a ship that cannot get there', () => {
  it.each([
    ['held fast', (hull: Hull, at: Hull) => Object.assign(hull, { x: at.x, y: at.y, heading: at.heading, vx: 0, vy: 0, spin: 0 })],
    ['unable to turn', (hull: Hull, at: Hull) => Object.assign(hull, { heading: at.heading, spin: 0 })],
  ] as const)('gives up and says so, but never says that it arrived: %s', (_, pin) => {
    const { state, hull } = still('starter');
    const at = { ...hull };
    order(state, { ship: hull.id, x: 1 * CELL, y: 300 * CELL, heading: TURN / 4, queue: false });
    for (let i = 0; i < 600; i++) {
      step(state);
      pin(hull, at);
    }
    expect(hull.route).toEqual([]);
    expect(told(state, 'arrived')).toBe(0);
    expect(told(state, 'blocked')).toBe(1);
  });
  it('keeps its order while it has no energy, however long that takes', () => {
    const { state, hull } = still('starter');
    order(state, { ship: hull.id, x: 6 * CELL, y: 300 * CELL, heading: 0, queue: false });
    const { thrusters } = planOf(hull);
    for (const t of thrusters) t.on = false;
    run(state, 900);
    expect(hull.route).toHaveLength(1);
    for (const t of thrusters) t.on = true;
    run(state, 200);
    expect(hull.route).toEqual([]);
    expect(told(state, 'blocked')).toBe(0);
    expect(told(state, 'arrived')).toBe(1);
  });
});

describe('a saved flight', () => {
  it.each(['starter', 'left loaded', 'poor'])('goes on exactly as it would have: %s', (kind) => {
    const { state, hull } = still(kind);
    order(state, { ship: hull.id, x: 40 * CELL, y: 310 * CELL, heading: null, queue: false });
    order(state, { ship: hull.id, x: 40 * CELL, y: 350 * CELL, heading: TURN / 2, queue: true });
    for (let at = 25; at < 500; at += 25) {
      run(state, 25);
      const copy = JSON.parse(JSON.stringify(state)) as State;
      const same = JSON.parse(JSON.stringify(state)) as State;
      // One goes on, the other is stored and opened again on the way.
      run(copy, 12);
      const again = JSON.parse(JSON.stringify(copy)) as State;
      run(copy, 12);
      run(again, 12);
      run(same, 24);
      expect(JSON.stringify(again)).toBe(JSON.stringify(same));
      expect(JSON.stringify(copy)).toBe(JSON.stringify(same));
    }
  });
});
