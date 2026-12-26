import { describe, expect, it } from 'vitest';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { total } from '../../src/games/belt-foundry/core/bag';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { step } from '../../src/games/belt-foundry/core/step';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import type { MadeGood } from '../../src/games/belt-foundry/shared';
import { Scene, at, g } from './scene';

/** The starter with one small fabricator, and nothing in storage. */
function factory() {
  const scene = new Scene();
  const hull = scene.hull();
  scene.give(hull, { steel: 60, wire: 20, polymer: 20, wafer: 20 });
  const row = Array.from({ length: 9 }, (_, i) => at('corridor', -5 + i, 3));
  expect(scene.add(hull, ...row, at('fab1', -5, 4))).toMatchObject({ ok: true });
  scene.strip(hull);
  const fab = scene.part(hull, 'fab1');
  const recipe = (good: MadeGood | null, limit: number | null) => scene.ok({ type: 'setRecipe', ship: hull.id, module: fab.id, good, limit });
  return { scene, hull, fab, recipe };
}
/** Ten pieces along the corridor, forty steel. */
const PLATING = Array.from({ length: 10 }, (_, i) => at('plating', -1 + (i % 5), 4 + Math.floor(i / 5)));
const aboard = (hull: Hull) => total(cargoOf(hull));
const blockers = (scene: Scene, hull: Hull, id: number) => scene.own(hull).modules[id].status.blockers;

describe('a fabricator without a limit', () => {
  it('goes on past twenty for as long as there is ore', () => {
    const { scene, hull, recipe } = factory();
    recipe('steel', null);
    scene.give(hull, { iron: 60, carbon: 20 });
    scene.until(() => scene.stock(hull, 'steel') === 60, 3000);
  });

  it('stops when storage is full, says so, loses nothing, and goes on when there is room', () => {
    const { scene, hull, fab, recipe } = factory();
    const { size, stacks } = scene.module(hull, scene.part(hull, 'storage')).storage!;
    const all = size * stacks.length;
    // Full of steel but for one stack, which holds the ore for the next batches.
    scene.give(hull, { steel: all - 3 * size, iron: 2 * size, carbon: size });
    recipe('steel', null);
    scene.run(3000);
    // Ore gives way to steel. In the end the machine is full too and waits, with everything accounted for.
    const calm = aboard(hull);
    const made = scene.stock(hull, 'steel');
    expect(made).toBeGreaterThan(all - 3 * size);
    // Once there is no ore left it waits for that. Bring more than fits and it is the room that is missing.
    for (let i = 0; i < 40 && !blockers(scene, hull, fab.id).some((b) => b.code === 'outputFull'); i++) {
      const free = all - aboard(hull);
      if (free >= 8) scene.give(hull, { iron: 6, carbon: 2 });
      scene.run(200);
    }
    expect(blockers(scene, hull, fab.id)).toContainEqual({ code: 'outputFull', good: 'steel', room: false });
    const full = scene.stock(hull, 'steel');
    expect(full).toBeGreaterThanOrEqual(made);
    expect(aboard(hull)).toBeGreaterThanOrEqual(calm);
    scene.run(1500);
    expect(scene.stock(hull, 'steel')).toBe(full);
    // Steel is used up. Bots empty the machine, and it works again.
    const waiting = fab.output![g('steel')];
    expect(waiting).toBeGreaterThan(0);
    expect(scene.add(hull, ...PLATING)).toMatchObject({ ok: true });
    scene.until(() => fab.output![g('steel')] < waiting, 600);
    scene.until(() => !blockers(scene, hull, fab.id).some((b) => b.code === 'outputFull'), 600);
  });

  it('leaves the way open for another recipe when storage is full of one good', () => {
    const { scene, hull, fab, recipe } = factory();
    const { size, stacks } = scene.module(hull, scene.part(hull, 'storage')).storage!;
    scene.give(hull, { steel: size * stacks.length });
    recipe('steel', null);
    scene.run(300);
    // The player wants wire now. Ten pieces of plating make room for copper.
    recipe('wire', null);
    expect(scene.add(hull, ...PLATING)).toMatchObject({ ok: true });
    scene.until(() => size * stacks.length - aboard(hull) >= 20, 1500);
    scene.give(hull, { copper: 12 });
    scene.until(() => scene.stock(hull, 'wire') > 0, 1500);
    expect(fab.fab!.limit).toBeNull();
  });

  it('is the same after saving in the middle, and an old limit stays what it was', () => {
    const { scene, hull, recipe } = factory();
    // As an older version left it: twenty, whether chosen or not.
    recipe('steel', 20);
    scene.give(hull, { iron: 90, carbon: 30 });
    let twin = JSON.parse(JSON.stringify(scene.state)) as State;
    const fabOf = (state: State) => state.hulls.find((h) => h.id === hull.id)!.parts.find((p) => p.type === 'fab1')!;
    for (let i = 0; i < 2400; i++) {
      step(scene.state);
      step(twin);
      if (i % 311 === 0) twin = JSON.parse(JSON.stringify(twin));
    }
    expect(hashOf(twin)).toBe(hashOf(scene.state));
    expect(fabOf(twin).fab!.limit).toBe(20);
    const kept = scene.stock(hull, 'steel');
    expect(kept).toBeGreaterThanOrEqual(20);
    expect(kept).toBeLessThan(26);
    // Only the player takes it away.
    recipe('steel', null);
    scene.until(() => scene.stock(hull, 'steel') === 90, 3000);
  });
});
