import { describe, expect, it } from 'vitest';
import {
  ALL_ROUND,
  CELL,
  MODULES,
  STARTER,
  TURN,
  reachOf,
  toRadians,
  type Command,
  type ModuleType,
  type Placed,
} from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { bears } from '../../src/games/belt-foundry/core/combat';
import { muzzle, partCentre } from '../../src/games/belt-foundry/core/hull';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, at } from './scene';

const PLAIN = STARTER.modules.filter((m) => m.type !== 'drill');
const armed = (...guns: Placed[]) => [...PLAIN, at('corridor', 2, 0), at('corridor', 2, -1), ...guns];
const Y = 330;
/** Total degrees and cells. Kenneth chose the ranges: shells fly a little farther than beams reach. */
const GUNS = {
  cannon: [360, 55],
  heavyCannon: [225, 55],
  beam: [160, 50],
  heavyBeam: [160, 50],
} as const;
type Gun = keyof typeof GUNS;

/** A ship with one gun, and one that never turns up on its own at an angle from the gun, in degrees. */
function scene(gun: Gun, angle: number, far: number) {
  const scene = new Scene({ players: 2 });
  const { state } = scene;
  for (const hull of state.hulls) hull.stance = 'hold';
  const a = scene.ship(armed(at(gun, 3, 0)), { cargo: { steel: 40 } });
  Object.assign(a, { x: 0, y: Y * CELL, heading: 0, stance: 'hold' });
  const b = scene.ship([at('command', 0, 0), at('quarters', 0, 2)], { seat: 1 });
  const place = (hull: Hull) => {
    const from = muzzle(a, scene.part(a, gun));
    const target = scene.part(hull, 'command');
    const turn = toRadians((angle * TURN) / 360);
    const now = partCentre(hull, target);
    hull.x += Math.round(from.x + Math.cos(turn) * far * CELL - now.x);
    hull.y += Math.round(from.y + Math.sin(turn) * far * CELL - now.y);
  };
  Object.assign(b, { x: 0, y: 0, heading: 0, stance: 'hold' });
  place(b);
  for (const t of [...a.parts, ...b.parts].filter((p) => p.type === 'thruster')) t.on = false;
  scene.run(60);
  return { scene, state, a, b };
}
const attack = (a: Hull, b: Hull): Command => ({
  type: 'attack',
  ship: a.id,
  target: b.id,
  module: b.parts.find((p) => p.type === 'command')!.id,
});
function fires(gun: Gun, angle: number, far: number) {
  const s = scene(gun, angle, far);
  s.scene.ok(attack(s.a, s.b));
  const { x, y, heading } = s.a;
  for (let i = 0; i < 160; i++) {
    step(s.state);
    // The angle is what is tried here, so the ship does not get to turn.
    Object.assign(s.a, { x, y, heading, vx: 0, vy: 0, spin: 0 });
    if (s.state.shots.some((shot) => shot.weapon === gun)) return true;
  }
  s.scene.check();
  return false;
}

describe('arcs and ranges', () => {
  it.each(Object.entries(GUNS))('are as decided for the %s', (gun, [degrees, cells]) => {
    const { weapon, posts, w, h } = MODULES[gun as Gun];
    expect((weapon!.arc * 720) / TURN).toBeCloseTo(degrees, 1);
    expect(weapon!.range).toBe(cells * CELL);
    expect(posts!.length).toBe(gun.startsWith('heavy') ? 2 : 1);
    expect(w * h).toBe(gun.startsWith('heavy') ? 6 : 2);
  });

  it('let a light cannon fire in every direction, and a heavy one everywhere but behind it', () => {
    for (const angle of [0, 90, 180, 270]) expect(fires('cannon', angle, 25), angle + ' light').toBe(true);
    for (const angle of [0, 108, -108]) expect(fires('heavyCannon', angle, 25), angle + ' heavy').toBe(true);
    for (const angle of [118, 180, -118]) expect(fires('heavyCannon', angle, 25), angle + ' heavy').toBe(false);
  }, 20000);

  it('let cannons reach a little farther than beams, light and heavy alike', () => {
    for (const gun of ['cannon', 'heavyCannon'] as const) {
      expect(fires(gun, 0, 54), gun).toBe(true);
      expect(fires(gun, 0, 57), gun).toBe(false);
    }
    for (const gun of ['beam', 'heavyBeam'] as const) {
      expect(fires(gun, 0, 49), gun).toBe(true);
      expect(fires(gun, 0, 52), gun).toBe(false);
    }
  }, 20000);

  it('are what the picture shows, for every way a gun can point', () => {
    for (const gun of Object.keys(GUNS) as Gun[])
      for (const rot of [0, 1, 2, 3] as const) {
        const { state } = new Scene();
        const [hull] = state.hulls;
        hull.heading = 12345;
        const part = { ...hull.parts[0], ...at(gun, 4, -3, rot) };
        const { heading, arc, radius } = reachOf(part)!;
        expect(radius * CELL).toBe(MODULES[gun].weapon!.range);
        for (let i = 0; i < 64; i++) {
          const angle = toRadians(hull.heading + heading + (i * TURN) / 64);
          const target = { x: Math.round(Math.cos(angle) * 30 * CELL), y: Math.round(Math.sin(angle) * 30 * CELL) };
          const off = Math.min(i, 64 - i) * (TURN / 64);
          expect(bears(hull, part, { x: 0, y: 0 }, target), `${gun} ${rot} ${i}`).toBe(off <= arc);
        }
      }
    // To either side of the front: half a circle for the light one, a third for the heavy one.
    expect(reachOf(at('shield', 0, 0))).toMatchObject({ radius: 6, arc: TURN / 4 });
    expect(reachOf(at('heavyShield', 0, 0))).toMatchObject({ radius: 12, arc: Math.round(TURN / 6) });
    expect(reachOf(at('interceptor', 0, 0))).toMatchObject({ radius: 47, arc: ALL_ROUND });
    expect(reachOf(at('storage', 0, 0))).toBeNull();
    // Thousands of small checks: more than the usual five seconds on a busy computer.
  }, 30000);
});

describe('heavy modules', () => {
  it('hit harder, use steel and energy from the bots, and need two operators', () => {
    const { scene: s, state, a, b } = scene('heavyCannon', 0, 50);
    const gun = s.part(a, 'heavyCannon');
    s.ok(attack(a, b));
    s.until(() => state.shots.some((x) => x.result === 'hit'), 900);
    const shot = state.shots.find((x) => x.weapon === 'heavyCannon')!;
    expect(shot).toMatchObject({ damage: 180 });
    expect(s.module(a, gun).staff).toMatchObject({ have: 2, need: 2 });
    const { steel, energy } = MODULES.heavyCannon.weapon!;
    expect(steel).toBe(3);
    expect(gun.energy).toBeLessThanOrEqual(MODULES.heavyCannon.energy!.store - energy + 100);
    s.run(200);
  });

  it('turn the ship only for the guns that need it', () => {
    // A light cannon at the back does not care. The heavy one is what has to face the target.
    const s = new Scene({ players: 2 });
    for (const hull of s.state.hulls) hull.stance = 'hold';
    const a = s.ship(armed(at('heavyCannon', 3, 0), at('cannon', -5, 3, 1)), { cargo: { steel: 40 } });
    Object.assign(a, { x: 0, y: Y * CELL, heading: TURN / 2, stance: 'hold' });
    const b = s.ship(PLAIN, { seat: 1 });
    Object.assign(b, { x: 40 * CELL, y: Y * CELL, heading: 0, stance: 'hold' });
    s.run(60);
    s.ok({ type: 'attack', ship: a.id, target: b.id, module: s.part(b, 'plating').id });
    const seen = new Set<ModuleType>();
    s.until(() => {
      for (const shot of s.state.shots) if (shot.owner === 0) seen.add(shot.weapon as ModuleType);
      return seen.size === 2;
    }, 1500);
    const target = partCentre(b, s.part(b, 'plating'));
    const gun = s.part(a, 'heavyCannon');
    expect(bears(a, gun, muzzle(a, gun), target)).toBe(true);
  });

  it('cover twice as far with a heavy shield, from its own middle', () => {
    const shielded = (type: 'shield' | 'heavyShield') => {
      const s = new Scene({ players: 2 });
      for (const hull of s.state.hulls) hull.stance = 'hold';
      const a = s.ship(armed(at('beam', 3, 0)));
      Object.assign(a, { x: 0, y: Y * CELL, heading: 0, stance: 'hold' });
      // The shield is at the back of a long ship, about nine cells from its nose.
      const b = s.ship([...PLAIN, ...Array.from({ length: 5 }, (_, i) => at('corridor', 2 + i, 0)), at('plating', 7, 0), at('corridor', -5, 3), at(type, -4, 3)], { seat: 1 });
      Object.assign(b, { x: 28 * CELL, y: Y * CELL, heading: TURN / 2, stance: 'hold' });
      const shield = s.part(b, type);
      // Shields are only manned in a fight.
      s.until(() => {
        b.provoked = { hull: a.id, tick: s.state.tick };
        return shield.energy >= 500 && s.module(b, shield).staff!.have === 1;
      }, 900);
      const nose = b.parts.find((p) => p.type === 'plating' && p.x === 7)!;
      s.ok({ type: 'attack', ship: a.id, target: b.id, module: nose.id });
      s.until(() => s.state.shots.some((x) => x.weapon === 'beam'), 600);
      return s.state.shots.find((x) => x.weapon === 'beam')!.result;
    };
    expect(shielded('shield')).toBe('hit');
    expect(shielded('heavyShield')).toBe('shielded');
  });

  it('go on the same from a save in the middle of a fight', () => {
    const run = (every: number) => {
      const { scene: s, state: first, a, b } = scene('heavyBeam', 20, 40);
      s.ok(attack(a, b));
      let state: State = first;
      for (let i = 1; i <= 300; i++) {
        step(state);
        if (every && i % every === 0) state = JSON.parse(JSON.stringify(state));
      }
      return hashOf(state);
    };
    expect(run(7)).toBe(run(0));
  });
});

describe('saves from before', () => {
  it('keep their cannons, beams and shields, which are the light ones now', () => {
    for (const type of ['cannon', 'beam', 'shield'] as const)
      expect(MODULES[type]).toMatchObject({ size: 'Light', name: 'Light ' + type });
  });
});
