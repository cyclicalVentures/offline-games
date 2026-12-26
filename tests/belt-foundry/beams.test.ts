import { describe, expect, it } from 'vitest';
import { CELL, MODULES, TICK_RATE, TURN, type Command, type Placed } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { planOf } from '../../src/games/belt-foundry/core/hull';
import type { Hull, Part, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, at, UNARMED } from './scene';

const PLAIN = UNARMED.modules.filter((m) => m.type !== 'drill');
const armed = (...guns: Placed[]) => [...PLAIN, at('corridor', 2, 0), at('corridor', 2, -1), ...guns];
type Beam = 'beam' | 'heavyBeam';

/** A ship with one beam in front of a wall that takes a lot of damage. Nobody moves. */
function lab(gun: Beam) {
  const scene = new Scene({ players: 2 });
  const { state } = scene;
  for (const hull of state.hulls) hull.stance = 'hold';
  const place = (seat: number, modules: Placed[], x: number, heading: number) => {
    const hull = scene.ship(modules, { seat });
    Object.assign(hull, { x: x * CELL, y: 330 * CELL, heading, stance: 'hold' });
    for (const t of hull.parts.filter((p) => p.type === 'thruster')) t.on = false;
    return hull;
  };
  const a = place(0, armed(at(gun, 3, 0)), 0, 0);
  const b = place(1, [...PLAIN, at('corridor', 2, 0), at('heavyCannon', 3, 0)], 34, TURN / 2);
  scene.run(80);
  const beam = scene.part(a, gun);
  const wall = scene.part(b, 'heavyCannon');
  const fill = (part: Part, energy = MODULES[part.type].energy!.store) => {
    state.ledger.energyMade += energy - part.energy;
    part.energy = energy;
  };
  const attack: Command = { type: 'attack', ship: a.id, target: b.id, module: wall.id };
  /** The beam as it shines in this very tick. */
  const lit = () => state.shots.find((s) => s.weapon === gun && s.lands === state.tick);
  /** Runs until it shines, with plenty of energy and a whole wall. */
  const start = () => {
    scene.ok(attack);
    fill(beam);
    scene.until(lit, 300);
    fill(beam);
    wall.hp = MODULES[wall.type].integrity;
  };
  return { scene, state, a, b, beam, wall, fill, lit, start };
}

describe('beams', () => {
  it.each(['beam', 'heavyBeam'] as const)('%s does its damage a little in every tick, and exactly as much as it says', (gun) => {
    const { scene, state, beam, wall, fill, lit, start } = lab(gun);
    start();
    const { damage, energy, reload } = MODULES[gun].weapon!;
    const all = reload * TICK_RATE;
    const { id, fired } = lit()!;
    const hits: number[] = [],
      sips: number[] = [];
    const first = beam.timer;
    for (let i = 0; i < all; i++) {
      const { hp } = wall,
        before = beam.energy;
      step(state);
      hits.push(hp - wall.hp);
      sips.push(before - beam.energy);
      // One ray for as long as it lasts, not a new one each tick.
      expect(lit()).toMatchObject({ id, fired, result: 'hit', damage: hits[i] });
      expect(state.shots.length).toBe(1);
    }
    expect(beam.timer).toBe(first);
    const sum = (list: number[]) => list.reduce((n, x) => n + x, 0);
    expect(sum(hits)).toBe(damage);
    expect(sum(sips.map((n) => (n < 0 ? 0 : n)))).toBeGreaterThanOrEqual(energy - 5);
    // Even, to the unit: no tick without damage and no burst.
    expect(Math.max(...hits) - Math.min(...hits)).toBeLessThanOrEqual(1);
    expect(Math.min(...hits)).toBeGreaterThan(0);
    fill(beam);
    scene.check();
  });

  it('takes its energy evenly too', () => {
    for (const gun of ['beam', 'heavyBeam'] as const) {
      const { state, beam, wall, start, fill } = lab(gun);
      start();
      const { energy, reload } = MODULES[gun].weapon!;
      let used = 0;
      for (let i = 0; i < reload * TICK_RATE * 4; i++) {
        // Full before every tick, so no bot brings anything and all that is missing is what it took.
        fill(beam);
        // The same for what it hits: four shots of the heavy one would be too much for it.
        wall.hp = MODULES[wall.type].integrity;
        step(state);
        used += MODULES[gun].energy!.store - beam.energy;
      }
      expect(used, gun).toBe(energy * 4);
    }
  });

  it('stops in the same tick in which anything it needs is gone, and goes on where it was', () => {
    const { scene, state, a, b, beam, wall, fill, lit, start } = lab('beam');
    start();
    const dark = (why: string) => {
      const { hp } = wall;
      const { energy, timer } = beam;
      step(state);
      expect(lit(), why).toBeUndefined();
      expect(wall.hp, why).toBe(hp);
      expect(beam.timer, why).toBe(timer);
      return energy;
    };
    const bright = (why: string) => {
      fill(beam);
      const { hp } = wall;
      step(state);
      expect(lit(), why).toMatchObject({ result: 'hit' });
      expect(wall.hp, why).toBeLessThan(hp);
    };
    bright('at first');
    // Not enough for one more tick.
    fill(beam, 1);
    dark('energy');
    bright('energy again');
    const { x: post } = a;
    a.x -= 30 * CELL;
    dark('out of range');
    a.x = post;
    bright('in range again');
    a.heading = TURN / 4 + 2000;
    dark('turned away');
    a.heading = 0;
    bright('turned back');
    b.y += 90 * CELL;
    dark('target gone');
    b.y -= 90 * CELL;
    scene.until(() => (fill(beam), lit()), 60);
    const { route } = a;
    a.route = [];
    a.target = null;
    dark('order called off');
    a.route = route;
    scene.until(() => (fill(beam), lit()), 20);
    beam.on = false;
    dark('switched off');
  });

  it('goes on the same from a save in the middle of the ray', () => {
    const run = (every: number) => {
      const { state: first, start } = lab('heavyBeam');
      start();
      let state: State = first,
        hits = 0;
      for (let i = 1; i <= 150; i++) {
        step(state);
        hits += state.shots.filter((s) => s.lands === state.tick && s.result === 'hit').length;
        if (every && i % every === 0) state = JSON.parse(JSON.stringify(state)) as State;
      }
      return { hash: hashOf(state), hits };
    };
    const straight = run(0);
    expect(run(1)).toEqual(straight);
    expect(run(7)).toEqual(straight);
    expect(straight.hits).toBeGreaterThan(60);
  });

  it('is one lasting ray for both players, and the one that is hit does not learn more', () => {
    const { scene, state, b, wall, lit, start } = lab('beam');
    start();
    const { id, fired } = lit()!;
    scene.run(12);
    for (const seat of [0, 1]) {
      const seen = scene.view(seat).shots;
      expect(Object.keys(seen)).toEqual([String(id)]);
      expect(seen[id]).toMatchObject({ weapon: 'beam', fired, lands: state.tick, result: 'hit', ship: b.id, module: wall.id });
      expect(seen[id]).not.toHaveProperty('damage');
    }
  });

  it('cannot be stopped by an interceptor, and needs no steel', () => {
    const { state, beam, start } = lab('beam');
    start();
    expect(beam.input).toBeFalsy();
    expect(planOf(state.hulls.find((h) => h.parts.includes(beam)) as Hull).guns).toContain(beam);
  });
});
