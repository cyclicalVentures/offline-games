import { describe, expect, it } from 'vitest';
import { DEFAULT_LIMIT, PRACTICE_STARTER, STARTER, materialsFor, bomOf } from '../../src/games/belt-foundry/shared';
import { Scene, at } from './scene';

describe('practice', () => {
  it('can be played from the unbuilt drill to the first steel', () => {
    const scene = new Scene({ practice: true, empty: false });
    const hull = scene.hull();
    expect(scene.view().practice).toBe(true);
    expect(hull.parts.some((p) => p.type === 'drill')).toBe(false);
    expect(PRACTICE_STARTER.modules.length).toBeLessThan(STARTER.modules.length);
    // The drill goes where the starter has it. Everything it needs is on board.
    const drill = STARTER.modules.find((m) => m.type === 'drill')!;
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
    const row = Array.from({ length: 6 }, (_, i) => at('corridor', -5 + i, 3));
    expect(scene.add(hull, ...row, at('fab1', -5, 4))).toMatchObject({ ok: true, made: { ghosts: [] } });
    const fab = scene.part(hull, 'fab1');
    scene.ok({ type: 'setRecipe', ship: hull.id, module: fab.id, good: 'steel', limit: DEFAULT_LIMIT });
    const before = scene.stock(hull, 'steel');
    scene.until(() => scene.stock(hull, 'steel') > before, 1800);
  });
  it('has no rivals', () => {
    const scene = new Scene({ practice: true, empty: false });
    expect(scene.state.corps).toHaveLength(1);
  });
});
