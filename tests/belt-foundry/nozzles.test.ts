import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import {
  PRICES,
  CELL,
  COLONY_STARTER,
  MODULES,
  SPIN_DRAG,
  STARTER,
  STEPS,
  TICK_RATE,
  TURN,
  bomOf,
  cosine,
  distance,
  dragAt,
  handlingOf,
  inspect,
  sine,
  spotIn,
  turnTime,
  type ModuleDef,
  type ModuleType,
  type Placed,
  type Rot,
} from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { cleanOf, handlingNow, runFlight } from '../../src/games/belt-foundry/core/flight';
import { planOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch, upgrade } from '../../src/games/belt-foundry/core/match';
import { openOlder } from '../../src/games/belt-foundry/core/older';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { countPosts } from '../../src/games/belt-foundry/core/staff';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { LOPSIDED, SHIPS, still } from './flight-lab';
import { FIRST_SHIP } from './unarmed';
import { at } from './scene';

vi.setConfig({ testTimeout: 60_000 });

const SIZES = ['thruster', 'mediumThruster', 'largeThruster'] as const;
const WAYS = ['ahead', 'right', 'astern', 'left'] as const;
const def = (t: ModuleType) => MODULES[t] as ModuleDef;
const go = (state: State, hull: Hull, x: number, y: number, heading: number | null = null) =>
  expect(perform(state, 0, { type: 'move', ship: hull.id, x: Math.round(x), y: Math.round(y), heading, queue: false })).toMatchObject({ ok: true });

describe('a thruster', () => {
  it.each(SIZES.flatMap((type) => ([0, 1, 2, 3] as Rot[]).map((rot) => ({ type, rot }))))('pushes away from its nozzle and no other way: $type turned $rot', ({ type, rot }) => {
    const h = handlingOf([at('command', 0, 10), at(type, 0, 0, rot)], 0);
    const pushed = WAYS.filter((way) => h[way] > 0);
    expect(pushed).toEqual([WAYS[(rot + 2) % 4]]);
    expect(h[pushed[0]]).toBeCloseTo((def(type).thrust!.main / h.mass) * CELL, -1);
  });
  /** Everything that moves a ship in a tick has to come from its thrusters, each of them straight away from its nozzle. */
  it.each(['starter', 'first', 'left', 'grown', 'medium', 'large and small', 'large sideways', 'warp core below'])('is all that moves a ship in flight, apart from drag: %s', (kind) => {
    const { state, hull } = still(kind);
    expect(SHIPS[kind] ?? LOPSIDED[kind]).toBeDefined();
    let most = 0;
    for (const [x, y, heading] of [[30, 20, TURN / 2], [-15, 0, 0], [4, 9, TURN / 4]] as const) {
      go(state, hull, hull.x + x * CELL, hull.y + y * CELL, heading);
      for (let i = 0; i < 150; i++) {
        const { vx, vy, heading: nose } = hull;
        const { mass } = handlingNow(hull);
        step(state);
        let ax = 0,
          ay = 0;
        for (const p of planOf(hull).thrusters) {
          expect(p.push).toBeGreaterThanOrEqual(0);
          expect(p.push).toBeLessThanOrEqual(1);
          expect(p.swing).toBe(0);
          const { x: sx, y: sy } = STEPS[(p.rot + 2) % 4];
          const push = (def(p.type).thrust!.main * p.push * CELL) / mass;
          ax += (sx * cosine(nose) - sy * sine(nose)) * push;
          ay += (sx * sine(nose) + sy * cosine(nose)) * push;
        }
        const kept = 1 - dragAt(distance(0, 0, vx, vy)) / 10;
        // Whole numbers for places and a heading that changes within the tick leave a little.
        most = Math.max(most, distance(hull.vx, hull.vy, vx * kept + ax / 10, vy * kept + ay / 10));
      }
    }
    expect(most).toBeLessThan(CELL * 0.05);
  });
  /**
   * A ship is turned by two things: the flywheels of its command modules, and thrusters that do not push through its middle. The
   * second is there whenever they push, wanted or not. Whatever they do not account for has to come from the flywheels, and no
   * command module gives more than its own.
   */
  it.each(['starter', 'loaded', 'left', 'medium off center', 'grown', 'large sideways', 'warp core below'])('turns a ship as far as it lies beside the middle, and flywheels give no more than they have: %s', (kind) => {
    const { state, hull } = still(kind);
    let beside = 0,
      most = 0;
    for (const [x, y, heading] of [[30, 20, TURN / 2], [-15, 0, 0]] as const) {
      go(state, hull, hull.x + x * CELL, hull.y + y * CELL, heading);
      for (let i = 0; i < 300; i++) {
        const { spin } = hull;
        const { inertia, centre } = handlingNow(hull);
        const wheels = planOf(hull).commands.reduce((n, c) => n + def(c.type).gyro!, 0);
        step(state);
        // Next to nothing counts as nothing.
        if (!hull.spin) continue;
        const turned = ((hull.spin / (1 - 0.1 / SPIN_DRAG) - spin) / 0.1 / TURN) * 2 * Math.PI * inertia;
        let torque = 0;
        for (const p of planOf(hull).thrusters) {
          const { w, h, thrust } = def(p.type);
          const at = spotIn(p, { x: w / 2, y: h / 2 }),
            way = STEPS[(p.rot + 2) % 4];
          torque += ((at.x - centre.x) * way.y - (at.y - centre.y) * way.x) * thrust!.main * p.push;
        }
        beside = Math.max(beside, Math.abs(torque));
        most = Math.max(most, Math.abs(turned - torque) / wheels);
      }
    }
    expect(beside).toBeGreaterThan(1);
    expect(most).toBeLessThan(1.01);
    // With its flywheels at work already it could not push as hard as this without turning.
    if (kind === 'medium off center') expect(cleanOf(hull, handlingNow(hull)).push[0]).toBeLessThan(handlingNow(hull).ahead * 0.8);
  });
  it('weighs more on the flywheels the heavier and longer a ship is, and none turn it without a command module', () => {
    const row = (n: number): Placed[] => [at('command', 0, 0), ...Array.from({ length: n }, (_, i) => at('corridor', 2 + i, 0))];
    expect(handlingOf(row(4), 0).turn).toBeGreaterThan(handlingOf(row(20), 0).turn * 5);
    expect(handlingOf(row(4), 200).turn).toBeLessThan(handlingOf(row(4), 0).turn);
    // Compare the same mass distribution with one wheel switched off.
    const two = [...row(4), at('command', 6, 0)];
    expect(handlingOf(two, 0).turn).toBeCloseTo(2 * handlingOf(two, 0, (i) => i !== two.length - 1).turn, -1);
    expect(handlingOf(row(4).slice(1), 0).turn).toBe(0);
  });
  it('that points back never brakes a ship: it only slows down once it has turned round', () => {
    const { state, hull } = still('first');
    expect(handlingNow(hull)).toMatchObject({ astern: 0, left: 0, right: 0 });
    const clean = cleanOf(hull, handlingNow(hull));
    expect(clean.ways).toHaveLength(1);
    expect(clean.push.slice(1)).toEqual([0, 0, 0]);
    go(state, hull, hull.x + 90 * CELL, hull.y);
    let turned = false;
    for (let i = 0; i < 600 && hull.route.length; i++) {
      const before = distance(0, 0, hull.vx, hull.vy);
      step(state);
      const lost = before - distance(0, 0, hull.vx, hull.vy);
      const nose = cosine(hull.heading) * hull.vx + sine(hull.heading) * hull.vy;
      if (before > CELL && lost > before * dragAt(before) * 0.1 + 0.05 * CELL) {
        expect(nose).toBeLessThan(0);
        turned = true;
      }
    }
    expect(turned).toBe(true);
    expect(hull.route).toEqual([]);
  });
  it('spends only the energy left in a nearly empty engine, including its fractional debt', () => {
    const { state, hull } = still('large');
    const [engine] = planOf(hull).thrusters;
    go(state, hull, hull.x + 500 * CELL, hull.y, 0);
    for (let i = 0; i < 100 && !engine.push; i++) step(state);
    expect(engine.push).toBeGreaterThan(0);
    engine.energy = 1;
    engine.drain = 0.25;
    const before = state.ledger.energyUsed;
    runFlight(state);
    expect(engine.push * def(engine.type).energy!.use / TICK_RATE).toBeCloseTo(0.75, 10);
    expect(engine.energy).toBe(0);
    expect(engine.drain).toBeCloseTo(0);
    expect(state.ledger.energyUsed - before).toBe(1);
    const { vx, vy, spin } = hull;
    for (const command of planOf(hull).commands) command.energy = 0;
    runFlight(state);
    expect([engine.push, engine.swing]).toEqual([0, 0]);
    expect([hull.vx, hull.vy, hull.spin]).toEqual([vx, vy, spin]);
  });
  it('uses only the paid fraction of a staffed wheel, with no jets for a turn on the spot', () => {
    const { state, hull } = still('starter');
    for (let i = 0; i < 100; i++) step(state);
    const { commands: [command], thrusters } = planOf(hull);
    const { inertia } = handlingNow(hull);
    const wheel = def(command.type);
    command.energy = 1;
    command.drain = 1 - wheel.energy!.use / (2 * TICK_RATE);
    hull.spin = TURN / 12;
    const before = hull.spin;
    runFlight(state);
    const possible = (wheel.gyro! * TURN) / (2 * Math.PI * inertia * TICK_RATE);
    expect(before - hull.spin).toBeCloseTo(possible / 2, 8);
    expect(thrusters.every((p) => !p.push && !p.swing)).toBe(true);
    for (const bot of state.corps[0].bots) bot.job = null;
    countPosts(state);
    const after = hull.spin;
    runFlight(state);
    expect(hull.spin).toBe(after);
  });
});

describe('the ship that everybody starts with', () => {
  const count = (list: readonly Placed[], type: ModuleType) => list.filter((m) => m.type === type).length;
  const bill = (list: readonly Placed[]) => {
    const sum: Record<string, number> = {};
    for (const m of list) for (const [good, n] of Object.entries(bomOf(m.type, { bom: {} as never, prices: PRICES }))) sum[good] = (sum[good] ?? 0) + n!;
    return sum;
  };
  it('is the same in both games, and nothing is wrong with it', () => {
    expect(COLONY_STARTER).toBe(STARTER);
    const warp = newMatch({ match: 'warp', seed: 5, practice: false, players: [{ name: 'A', human: true }] });
    expect(inspect(STARTER.modules, warp.project)).toMatchObject({ issues: [], operational: true });
    expect(planOf(warp.hulls.find((h) => h.owner === 0)!).choked).toEqual([]);
  });
  it('stays a plain ship: small rooms, small thrusters, and hardly more in it than before', () => {
    expect(STARTER.modules).toHaveLength(25);
    expect(FIRST_SHIP.modules).toHaveLength(24);
    expect(count(STARTER.modules, 'thruster')).toBe(3);
    expect(count(STARTER.modules, 'smallStorage')).toBe(2);
    const plain: ModuleType[] = ['corridor', 'thruster', 'quarters', 'command', 'reactor', 'smallStorage', 'airlock', 'drill', 'beam', 'wedge'];
    expect(STARTER.modules.filter((m) => !plain.includes(m.type))).toEqual([]);
    const [now, before] = [bill(STARTER.modules), bill(FIRST_SHIP.modules)];
    expect(now).toEqual({ ...before, steel: before.steel + 10, wire: before.wire + 6 });
  });
  it('brakes with a real thruster in front, and has none for the side', () => {
    const h = handlingOf(STARTER.modules, 0);
    expect(h.astern).toBeCloseTo(h.ahead / 2, -1);
    expect([h.left, h.right]).toEqual([0, 0]);
    // The one in front lies near the middle, so that most of its push is left without turning the ship.
    const { hull } = still('starter');
    const { push } = cleanOf(hull, handlingNow(hull));
    expect(push[2]).toBeGreaterThan(h.astern * 0.95);
    // A turn on the spot uses only the powered command module, without opposing jets.
    expect(h.turn).toBe(Math.round((def('command').gyro! * TURN) / (2 * Math.PI * h.inertia)));
    expect(turnTime(TURN / 2, h.turn)).toBeLessThan(6);
  });
});

describe('a ship from an old match', () => {
  const load = (version: string) => {
    const old = JSON.parse(JSON.parse(gunzipSync(readFileSync(new URL(`saves/${version}.json.gz`, import.meta.url))).toString()).checkpoint.state);
    openOlder(old, 21);
    const state = JSON.parse(JSON.stringify(old)) as State;
    upgrade(state);
    return { old, state };
  };
  it.each(['0.15.1', '0.15.3', '0.15.5'])('keeps what it has, gets nothing for free, and flies by turning: %s', (version) => {
    const { old, state } = load(version);
    const placed = (h: Hull) => h.parts.map(({ id, type, x, y, rot }) => [id, type, x, y, rot]);
    expect(state.hulls.map(placed)).toEqual(old.hulls.map(placed));
    expect(problems(state)).toEqual([]);
    const hull = state.hulls.find((h) => h.owner === 0 && planOf(h).thrusters.length)!;
    const h = handlingNow(hull);
    const before = placed(hull);
    const back = planOf(hull).thrusters.some((t) => t.rot === 0);
    if (!back) expect(h.astern).toBe(0);
    // It gets to a place beside it and lies there as it was told to.
    Object.assign(hull, { x: 0, y: 330 * CELL, vx: 0, vy: 0, spin: 0, collect: false });
    state.rocks = [];
    go(state, hull, 40 * CELL, 350 * CELL, TURN / 4);
    for (let i = 0; i < 1500 && hull.route.length; i++) {
      for (const p of hull.parts) if (def(p.type).thrust || p.type === 'command') p.energy = def(p.type).energy!.store;
      step(state);
    }
    expect(hull.route).toEqual([]);
    expect(distance(hull.x, hull.y, 40 * CELL, 350 * CELL)).toBeLessThan(CELL);
    expect(placed(hull)).toEqual(before);
  });
});
