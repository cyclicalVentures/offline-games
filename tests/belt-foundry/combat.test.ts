import { describe, expect, it } from 'vitest';
import { CELL, TURN, inspect, type Command, type Placed } from '../../src/games/belt-foundry/shared';
import { inventory } from '../../src/games/belt-foundry/core/audit';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre, sound } from '../../src/games/belt-foundry/core/hull';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { Scene, at, g, UNARMED } from './scene';

const front = UNARMED.modules.filter((m) => m.type !== 'drill');
const armed = (...guns: Placed[]) => [...front, at('corridor', 2, 0), at('corridor', 2, -1), ...guns];

/** Two ships nose to nose in open space, `far` cells apart. */
function duel(mine: Placed[], theirs: Placed[] = UNARMED.modules, far = 26) {
  const scene = new Scene({ players: 2 });
  const { state } = scene;
  // The first ships stay out of it.
  scene.hull(0).stance = scene.hull(1).stance = 'hold';
  const place = (seat: number, modules: Placed[], x: number, heading: number) => {
    const hull = scene.ship(modules, { seat, cargo: { steel: 40 } });
    Object.assign(hull, { x: x * CELL, y: 300 * CELL, heading });
    return hull;
  };
  const a = place(0, mine, 0, 0);
  const b = place(1, theirs, far, TURN / 2);
  a.stance = b.stance = 'hold';
  scene.run(80);
  return { scene, state, a, b };
}
const attack = (a: Hull, b: Hull, type: string): Command => ({
  type: 'attack',
  ship: a.id,
  target: b.id,
  module: b.parts.find((p) => p.type === type)!.id,
});

describe('fighting', () => {
  it('costs a cannon one steel and energy per shot, both brought by bots', () => {
    const { scene, state, a, b } = duel(armed(at('cannon', 3, 0)));
    const cannon = scene.part(a, 'cannon');
    const steel = () => scene.stock(a, 'steel') + cannon.input![g('steel')];
    const had = steel();
    scene.ok(attack(a, b, 'plating'));
    const target = scene.part(b, 'plating');
    scene.until(() => state.ledger.fired[g('steel')] >= 3, 600);
    expect(scene.module(a, cannon).staff!.have).toBe(1);
    const carried = state.corps[0].bots.reduce((n, x) => n + (x.good === g('steel') ? x.n : 0), 0);
    expect(steel() + carried).toBe(had - state.ledger.fired[g('steel')]);
    // The order ends with the module, and the guns go quiet. One light cannon and a crew that repairs are about even, so it gets
    // help until a shell strikes that very module. Which one it strikes changes with the least movement.
    scene.until(() => {
      if (b.parts.includes(target) && target.hp > 10) hurt(state, b, target, target.hp - 10, partCentre(b, target));
      return !b.parts.includes(target);
    }, 600);
    scene.until(() => !a.route.length, 50);
    const { fired } = structuredClone(state.ledger);
    scene.run(100);
    expect(state.ledger.fired).toEqual(fired);
  });

  it('works for beams on energy alone, and they hit at once', () => {
    const { scene, state, a, b } = duel(armed(at('beam', 3, 0)));
    const { energyUsed } = state.ledger;
    scene.ok(attack(a, b, 'plating'));
    scene.until(() => state.shots.some((s) => s.weapon === 'beam' && s.result === 'hit'), 400);
    expect(state.ledger.fired[g('steel')]).toBe(0);
    expect(state.ledger.energyUsed).toBeGreaterThan(energyUsed + 25);
  });

  it('disables an exposed light cannon with two direct hits before it breaks', () => {
    const { scene, state, a, b } = duel(armed(at('cannon', 3, 0)), armed(at('cannon', 3, 0)));
    const gun = scene.part(b, 'cannon');
    scene.ok(attack(a, b, 'cannon'));
    scene.until(() => gun.hp < 112, 300);
    expect(gun.hp).toBe(72);
    expect(sound(gun)).toBe(true);
    scene.until(() => !sound(gun), 40);
    expect(gun.hp).toBe(32);
    expect(state.ledger.fired[g('steel')]).toBe(2);
    expect(b.parts).toContain(gun);
  });

  it('answers whoever fires first while it defends, and never while it holds', () => {
    // Leave the muzzle clear to the side. Bow plating keeps the gun
    // operational through the two volleys it must hold its fire for.
    const defender = armed(at('cannon', 3, -1, 1), at('plating', 4, -1), at('plating', 4, 0));
    expect(inspect(defender).issues).toEqual([]);
    const { scene, state, a, b } = duel(armed(at('cannon', 3, 0)), defender);
    const fromB = () => state.shots.some((s) => s.owner === 1 && s.weapon === 'cannon');
    b.stance = 'hold';
    a.stance = 'attack';
    scene.until(() => state.shots.some((s) => s.owner === 0), 300);
    for (let i = 0; i < 40; i++) {
      scene.run(1);
      expect(fromB()).toBe(false);
    }
    expect(b.parts.some((p) => p.type === 'plating' && p.hp < 200)).toBe(true);
    expect(sound(scene.part(b, 'cannon'))).toBe(true);
    b.stance = 'defend';
    scene.until(fromB, 400);
  });

  it('stops at protected zones and the depot', () => {
    const { scene, state, a, b } = duel(armed(at('beam', 3, 0)));
    b.x = 95 * CELL;
    b.y = 0;
    a.x = 65 * CELL;
    a.y = 0;
    scene.run(10);
    expect(scene.do(attack(a, b, 'plating'))).toMatchObject({ ok: false, code: 'protected' });
    a.stance = 'attack';
    scene.run(200);
    expect(state.shots).toEqual([]);
  });

  it('is stopped by shields for as long as they have energy, and by interceptors for steel', () => {
    const shielded = armed(at('shield', 3, 0), at('interceptor', 3, -1));
    const beam = duel(armed(at('beam', 3, 0)), shielded);
    beam.scene.ok(attack(beam.a, beam.b, 'command'));
    beam.b.provoked = { hull: beam.a.id, tick: beam.state.tick };
    beam.scene.until(() => beam.state.shots.some((s) => s.result === 'shielded'), 400);

    const gun = duel(armed(at('cannon', 3, 0)), shielded);
    gun.scene.ok(attack(gun.a, gun.b, 'command'));
    gun.b.provoked = { hull: gun.a.id, tick: gun.state.tick };
    gun.scene.until(() => gun.state.shots.some((s) => s.result === 'intercepted'), 900);
  });

  it('ends for everyone while a company has no working command module', () => {
    const { scene, state, a, b } = duel(armed(at('beam', 3, 0)));
    for (const hull of state.hulls.filter((h) => h.owner === 1)) {
      const command = scene.part(hull, 'command');
      hurt(state, hull, command, command.hp - 10, partCentre(hull, command));
    }
    scene.run(3);
    expect(scene.do(attack(a, b, 'plating'))).toMatchObject({ ok: false, code: 'truce' });
  });
});

describe('losing parts', () => {
  it('turns a piece without a command module into a wreck with everything still in it', () => {
    const { scene, state, b } = duel(armed(at('beam', 3, 0)));
    const before = inventory(state);
    const cut = b.parts.filter((p) => p.type === 'corridor' && p.x === 1);
    const drill = scene.part(b, 'drill');
    // Everything that holds the drill.
    for (const part of [...cut, scene.part(b, 'plating'), ...b.parts.filter((p) => p.type === 'thruster' && p.x === 1)]) hurt(state, b, part, 999, { x: b.x, y: b.y + 20 * CELL });
    scene.check();
    expect(b.parts.includes(drill)).toBe(false);
    expect(inventory(state)).toEqual(before);
    scene.run(50);
  });

  it('keeps bots alive as long as their quarters stand', () => {
    const { scene, state, b } = duel(armed(at('beam', 3, 0)));
    const crew = () => state.corps[1].bots.filter((x) => x.home === b.id).length;
    for (const type of ['smallStorage', 'reactor', 'airlock'] as const) {
      hurt(state, b, scene.part(b, type), 999, partCentre(b, b.parts[0]));
      scene.run(20);
      expect(crew()).toBe(10);
    }
    hurt(state, b, scene.part(b, 'quarters'), 999, partCentre(b, b.parts[0]));
    expect(crew()).toBe(0);
    scene.run(100);
  });
});
