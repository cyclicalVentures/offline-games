import { describe, expect, it } from 'vitest';
import { PRACTICE_STARTER, PRACTICE_TARGET, bomOf, inspect, isProtected, materialsFor } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { defOf } from '../../src/games/belt-foundry/core/hull';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { firingSpot, Lesson } from '../../src/games/belt-foundry/ui/lesson';
import { Scene, at, UNARMED } from './scene';

describe('practice', () => {
  it('can be played from the unbuilt drill to the first steel', () => {
    const scene = new Scene({ practice: true, empty: false });
    const hull = scene.hull();
    expect(scene.view().practice).toBe(true);
    expect(hull.parts.some((p) => p.type === 'drill')).toBe(false);
    expect(PRACTICE_STARTER.modules.length).toBeLessThan(UNARMED.modules.length);
    // The drill goes where the starter has it. Everything it needs is on board.
    const drill = UNARMED.modules.find((m) => m.type === 'drill')!;
    expect(materialsFor(scene.view(), hull.id, bomOf('drill', scene.state.project)).every((m) => !m.missing)).toBe(true);
    expect(scene.add(hull, drill)).toMatchObject({ ok: true, made: { ghosts: [] } });

    const [rock] = Object.entries(scene.view().rocks).sort(
      ([, a], [, b]) => Math.hypot(a.x - hull.x, a.y - hull.y) - Math.hypot(b.x - hull.x, b.y - hull.y),
    )[0];
    scene.ok({ type: 'mine', ship: hull.id, rock: Number(rock), queue: false });
    const there = scene.until(() => scene.part(hull, 'drill').dig, 900);
    const first = scene.until(() => scene.stock(hull, 'iron') >= 6, 900);
    expect(there + first, 'ticks until six iron are aboard').toBeLessThan(900);

    // A Fabricator I below the storage room, and iron and carbon turn into steel.
    const row = Array.from({ length: 5 }, (_, i) => at('corridor', -5 + i, 3));
    expect(scene.add(hull, ...row, at('fab1', -5, 4))).toMatchObject({ ok: true, made: { ghosts: [] } });
    const fab = scene.part(hull, 'fab1');
    scene.ok({ type: 'setRecipe', ship: hull.id, module: fab.id, good: 'steel', limit: null });
    const before = scene.stock(hull, 'steel');
    scene.until(() => scene.stock(hull, 'steel') > before, 1800);
  });
  it('reaches the drill in three taps and distinguishes mining and unrelated stops from the beam course', () => {
    const scene = new Scene({ practice: true, empty: false, seed: 1 });
    const ship = scene.hull(), s = scene.own(ship), v = scene.view();
    const lesson = new Lesson(v, s);
    const coach = () => lesson.html(v, s, false);
    lesson.next();
    lesson.next();
    expect(coach()).toContain('Ship tour');
    lesson.next();
    expect(lesson.phase).toBe('drill');
    lesson.phase = 'target';
    const route = { x: s.x, y: s.y, heading: 0, target: null, eta: 30 };
    s.route = [{ ...route, kind: 'mine' }];
    expect(coach()).toContain('Stop mining &amp; fly');
    expect(coach()).not.toContain('Course set');
    s.route = [{ ...route, kind: 'move' }];
    expect(coach()).toContain('Replace route &amp; fly');
    s.route = [{ ...route, kind: 'move', ...firingSpot(v, s)! }];
    expect(coach()).toContain('Course set');
    expect(coach()).not.toContain('lessonFly');
  });
  it('has no rivals, only a target that never does anything', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const scene = new Scene({ practice: true, empty: false, seed });
      const { state } = scene;
      const ship = scene.hull();
      const target = state.hulls.find((h) => h.owner === 1)!;
      expect(state.corps.map((c) => [c.human, c.conceded, c.mind])).toEqual([[true, false, null], [false, true, null]]);
      expect(problems(state)).toEqual([]);
      const { map, contacts, ships } = scene.view();
      // Outside the only safe zone, not in sight yet, but the player knows where it is.
      expect(Object.keys(map.zones)).toEqual(['0']);
      expect([isProtected(map, ship), isProtected(map, target)]).toEqual([true, false]);
      expect(Object.keys(ships)).toEqual([String(ship.id)]);
      expect(contacts[target.id]).toMatchObject({ name: PRACTICE_TARGET.name, x: target.x, y: target.y });
      const { x, y, heading } = target;
      const parts = JSON.stringify(target.parts);
      if (seed <= 3) {
        scene.run(1200);
        expect(state.hulls.find((h) => h.owner === 1)).toMatchObject({ x, y, heading });
        expect(JSON.stringify(target.parts)).toBe(parts);
        expect(state.corps[1].notices).toEqual([]);
      }
    }
  });
  it('shows how the first beam is used, and is saved in the middle of that', () => {
    // Nobody lives on it, and nothing else is wrong with it.
    expect(inspect(PRACTICE_TARGET.modules).issues.map((i) => i.code)).toEqual(['noQuarters', 'noAirlock']);
    for (const seed of [1, 4, 9]) {
      const scene = new Scene({ practice: true, empty: false, seed });
      const ship = scene.hull();
      const target = scene.state.hulls.find((h) => h.owner === 1)!;
      const room = scene.part(target, 'reactor');
      const attack = { type: 'attack', ship: ship.id, target: target.id, module: room.id } as const;
      expect(scene.do(attack)).toMatchObject({ ok: false, code: 'noTarget' });
      const spot = firingSpot(scene.view(), scene.own(ship))!;
      scene.ok({ type: 'move', ship: ship.id, ...spot, heading: null, queue: false });
      scene.until(() => !ship.route.length && firingSpot(scene.view(), scene.own(ship)) === undefined, 600);
      scene.ok(attack);
      scene.until(() => target.parts.some((p) => p.hp < defOf(p).integrity * 0.9), 400);
      // A phone that puts the game away in the middle goes on in the same way.
      const twin = JSON.parse(JSON.stringify(scene.state)) as State;
      const both = () => [scene.state, twin].forEach(step);
      for (let i = 0; i < 100; i++) both();
      expect(hashOf(twin)).toBe(hashOf(scene.state));
      scene.until(() => !target.parts.some((p) => p.id === room.id && p.hp >= defOf(p).integrity * 0.3), 900);
      expect(problems(scene.state)).toEqual([]);
      expect(scene.state.result).toBeNull();
    }
  });
});
