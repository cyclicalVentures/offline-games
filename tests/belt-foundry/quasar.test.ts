import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CELL, MODULES, STARTER, TICK_RATE, TURN, boltAt, distance, type Placed } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { pour } from '../../src/games/belt-foundry/core/bag';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { makeAsteroid, oreIn } from '../../src/games/belt-foundry/core/rocks';
import { BOLT, FIRST_MAP } from '../../src/games/belt-foundry/core/rules';
import { manned } from '../../src/games/belt-foundry/core/staff';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { ONE_STATION, Scene, UNARMED, at } from './scene';

/** Out in the open, away from the station and the starts. */
const Y = 330 * CELL;
const REACH = 100 * CELL;
const PLAIN = UNARMED.modules.filter((m) => m.type !== 'drill');
const SHIELDED: Placed[] = [...PLAIN, at('corridor', 2, 0), at('corridor', 2, -1), at('shield', 3, 0)];

/** One ship to the right of a quasar, so many cells from its middle, with its bow turned to it or away from it. */
function near(modules: readonly Placed[], far: number, { bow = true } = {}) {
  const scene = new Scene();
  const { state } = scene;
  state.world.quasar = { x: 0, y: Y, radius: 12 * CELL, reach: REACH };
  state.streams.quasar = 7;
  scene.hull().stance = 'hold';
  const ship = scene.ship(modules, { cargo: { steel: 20 } });
  Object.assign(ship, { x: far * CELL, y: Y, heading: bow ? TURN / 2 : 0, stance: 'hold' });
  return { scene, state, ship };
}
/** A bolt that goes straight to the right. */
function shoot(state: State, heading = 0) {
  const bolt = { id: state.nextShot++, heading, fired: state.tick, damage: BOLT.damage };
  (state.bolts ??= []).push(bolt);
  return bolt as NonNullable<State['bolts']>[number];
}
const strength = (ship: { parts: { hp: number }[] }) => ship.parts.reduce((n, p) => n + p.hp, 0);

describe('one bolt', () => {
  const { rate } = BOLT;
  beforeEach(() => void (BOLT.rate = 0));
  afterEach(() => void (BOLT.rate = rate));

  it('strikes one room of a ship without a shield, and destroys none that a company starts with', () => {
    expect(BOLT.damage).toBeLessThan(Math.min(...STARTER.modules.map((m) => MODULES[m.type].integrity)));
    const { scene, state, ship } = near(PLAIN, 60);
    const before = ship.parts.map((p) => p.hp);
    const bolt = shoot(state);
    scene.until(() => bolt.end, 60);
    expect(bolt.end).toMatchObject({ hull: ship.id });
    expect(ship.parts.filter((p, i) => p.hp < before[i])).toHaveLength(1);
    expect(state.corps[0].notices.some((n) => n.code === 'quasarHit')).toBe(true);
  });

  it('ends at a rock in front of the ship', () => {
    const { scene, state, ship } = near(PLAIN, 80);
    const rock = makeAsteroid(state.streams, 'map', state.nextBody++, 45 * CELL, Y, 8, 0.5, { iron: 1 });
    state.rocks.push(rock);
    pour(state.ledger.start, oreIn(rock));
    const before = strength(ship);
    const bolt = shoot(state);
    scene.until(() => bolt.end, 60);
    expect(bolt.end).toMatchObject({ rock: rock.id });
    expect(strength(ship)).toBe(before);
  });

  it('ends at a shield that faces the quasar, not at one that faces away', () => {
    for (const bow of [true, false]) {
      const { scene, state, ship } = near(SHIELDED, 60, { bow });
      const shield = scene.part(ship, 'shield');
      scene.until(() => manned(state, shield) && shield.energy >= MODULES.shield.energy!.store * 0.9, 1500);
      const before = strength(ship),
        bolt = shoot(state);
      scene.until(() => bolt.end, 60);
      expect(bolt.end!.shield).toBe(bow ? shield.id : undefined);
      expect(strength(ship) < before).toBe(!bow);
    }
  });

  it('goes as far as the danger radius and no farther', () => {
    const { scene, state, ship } = near(PLAIN, 112);
    const before = strength(ship);
    shoot(state);
    scene.run(Math.ceil(((REACH - 12 * CELL) / (30 * CELL)) * TICK_RATE) + 5);
    expect(state.bolts).toEqual([]);
    expect(strength(ship)).toBe(before);
    const { quasar } = state.world;
    const end = boltAt(quasar!, { heading: 0, fired: 0 }, 9999);
    expect(distance(0, Y, end.x, end.y)).toBeCloseTo(REACH);
  });

  it('is seen by the company whose ship is there, and only by that one', () => {
    const scene = new Scene({ players: 2 });
    const { state } = scene;
    state.world.quasar = { x: 0, y: Y, radius: 12 * CELL, reach: REACH };
    state.streams.quasar = 7;
    for (const hull of state.hulls) hull.stance = 'hold';
    Object.assign(scene.hull(0), { x: 60 * CELL, y: Y });
    Object.assign(scene.hull(1), { x: 0, y: Y - 400 * CELL });
    const bolt = shoot(state);
    scene.run(3);
    expect(scene.view(0).bolts).toHaveProperty(String(bolt.id));
    expect(scene.view(1).bolts).toEqual({});
    // Where the danger ends is no secret.
    expect(scene.view(1).map.quasar).toEqual(state.world.quasar);
  });
});

describe('the quasar', () => {
  const record = (state: State, ticks: number) => {
    const seen = new Map<number, number[]>();
    for (let i = 0; i < ticks; i++) {
      step(state);
      for (const b of state.bolts ?? []) seen.set(b.fired * 10_000 + b.heading / TURN, [b.fired, b.heading]);
    }
    return [...seen.values()].map(String).sort();
  };

  it('fires often and all around, and the same bolts whoever is there', () => {
    const a = record(near(PLAIN, 60).state, 600),
      b = record(near(SHIELDED, 30, { bow: false }).state, 600);
    expect(a).toEqual(b);
    expect(a.length / 60).toBeGreaterThan(BOLT.rate * 0.8);
    expect(a.length / 60).toBeLessThan(BOLT.rate * 1.2);
    const quarter = [0, 0, 0, 0];
    for (const x of a) quarter[Math.floor((+x.split(',')[1] / TURN) * 4)]++;
    for (const n of quarter) expect(n / a.length).toBeCloseTo(0.25, 1);
  });

  it('goes on in the same way after a save in the middle of it', () => {
    const { state } = near(SHIELDED, 40);
    for (let i = 0; i < 200; i++) step(state);
    expect(state.bolts!.length).toBeGreaterThan(5);
    const twin: State = JSON.parse(JSON.stringify(state));
    for (let i = 0; i < 300; i++) {
      step(state);
      step(twin);
    }
    expect(hashOf(twin)).toBe(hashOf(state));
  });

  it('has shields manned and filled before a bolt can come', () => {
    const { scene, state, ship } = near(SHIELDED, 100 + 40);
    const shield = scene.part(ship, 'shield');
    scene.until(() => manned(state, shield) && shield.energy > 0, 600);
    expect(ship.provoked).toBeFalsy();
  });

  it('is flown around by a ship that wants to get to the other side, and entered by one that wants to go in', () => {
    const { scene, state, ship } = near(PLAIN, 150);
    scene.ok({ type: 'move', ship: ship.id, x: -150 * CELL, y: Y, heading: null, queue: false });
    let least = Infinity;
    scene.until(() => {
      least = Math.min(least, distance(ship.x, ship.y, 0, Y));
      return !ship.route.length;
    }, 3000);
    expect(least).toBeGreaterThan(REACH);
    scene.ok({ type: 'move', ship: ship.id, x: -60 * CELL, y: Y, heading: null, queue: false });
    scene.until(() => distance(ship.x, ship.y, 0, Y) < 75 * CELL, 2000);
    expect(state.corps[0].notices.some((n) => n.code === 'blocked')).toBe(false);
  });

  it('reaches no start and no station, at any table', () => {
    for (let seats = 1; seats <= 8; seats++) {
      const { world } = newMatch({ match: 'm', seed: 20001, players: Array.from({ length: seats }, (_, i) => ({ name: 'P' + i, human: true })) });
      const { x, y, reach } = world.quasar!;
      // With room for a large ship between the two.
      for (const s of world.stations) expect(distance(x, y, s.x, s.y) - s.safe - reach).toBeGreaterThan(60 * CELL);
      for (const z of world.zones) expect(distance(x, y, z.x, z.y) - z.radius - reach).toBeGreaterThan(60 * CELL);
    }
  });

  it('is not in a match on a map without one, nor in the practice game', () => {
    const player = [{ name: 'A', human: true }];
    for (const state of [
      newMatch({ match: 'm', seed: 20001, players: player }, FIRST_MAP),
      newMatch({ match: 'm', seed: 20001, players: player }, ONE_STATION),
      newMatch({ match: 'm', seed: 20001, players: player, practice: true }),
    ]) {
      for (let i = 0; i < 20; i++) step(state);
      expect(state.world).not.toHaveProperty('quasar');
      expect(state).not.toHaveProperty('bolts');
      expect(state.streams).not.toHaveProperty('quasar');
    }
  });
});
