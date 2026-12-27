import { describe, expect, it } from 'vitest';
import { haveOf } from '../../src/games/belt-foundry/core/industry';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { MODULES, type MadeGood, type ModuleType } from '../../src/games/belt-foundry/shared';
import { Scene, at, g } from './scene';

/** The starter with fabricators above the bridge and a corridor along them. */
function factory(types: ModuleType[]) {
  const scene = new Scene();
  const hull = scene.hull();
  scene.strip(hull);
  scene.give(hull, { steel: 60 });
  expect(scene.add(hull, ...Array.from({ length: 9 }, (_, i) => at('corridor', -5 + i, -3)))).toMatchObject({ ok: true });
  // One after the other, because the storage room could not hold what two of the bigger ones cost.
  types.forEach((type, i) => {
    scene.give(hull, MODULES[type].bom);
    expect(scene.add(hull, at(type, -5 + i * 3, -3 - MODULES[type].h))).toMatchObject({ ok: true });
  });
  expect(hull.ghosts).toEqual([]);
  scene.strip(hull);
  return { scene, hull, fabs: hull.parts.filter((p) => p.fab) };
}
const recipe = (scene: Scene, hull: Hull, module: number, good: MadeGood | null, limit: number | null) =>
  scene.ok({ type: 'setRecipe', ship: hull.id, module, good, limit });
const reasons = (scene: Scene, hull: Hull, id: number) =>
  scene.own(hull).modules[id].status.blockers.map((b) => b.code);

describe('fabricators', () => {
  it('turn ore that bots bring into goods that bots take away', () => {
    const { scene, hull, fabs } = factory(['fab1']);
    expect(reasons(scene, hull, fabs[0].id)).toContain('noRecipe');
    recipe(scene, hull, fabs[0].id, 'steel', null);
    scene.until(() => reasons(scene, hull, fabs[0].id)[0] === 'noMaterial', 300);
    expect(scene.module(hull, fabs[0]).status.blockers).toEqual([
      { code: 'noMaterial', good: 'iron', have: 0, need: 6, supply: 'none' },
      { code: 'noMaterial', good: 'carbon', have: 0, need: 2, supply: 'none' },
    ]);
    scene.give(hull, { iron: 60, carbon: 20 });
    const ticks = scene.until(() => scene.stock(hull, 'steel') === 60, 3000);
    // Ten batches of six seconds each, plus the time to carry things.
    expect(ticks).toBeGreaterThan(600);
    expect(ticks).toBeLessThan(1500);
    expect(scene.stock(hull, 'iron')).toBe(0);
  });

  it('do not wait for each other when each holds half of what a batch takes', () => {
    const { scene, hull, fabs } = factory(['fab2', 'fab2']);
    for (const fab of fabs) recipe(scene, hull, fab.id, 'exchanger', null);
    const load = (fab: number, stock: Partial<Record<'steel' | 'coolant' | 'motor', number>>) =>
      Object.entries(stock).forEach(([good, n]) => {
        fabs[fab].input![g(good as 'steel')] += n;
        scene.state.ledger.start[g(good as 'steel')] += n;
      });
    // One has every bit of steel, the other everything else, and nothing is left in storage.
    load(0, { steel: 6 });
    load(1, { coolant: 4, motor: 2 });
    scene.until(() => scene.stock(hull, 'exchanger') === 4, 1500);
    scene.check();
    expect(fabs.some((f) => f.fab!.gives)).toBe(false);
  });

  it('give each other one batch first before anybody gets a second one', () => {
    const { scene, hull, fabs } = factory(['fab1', 'fab1']);
    for (const fab of fabs) recipe(scene, hull, fab.id, 'steel', null);
    // Enough for exactly two batches: both machines should run at the same time.
    scene.give(hull, { iron: 12, carbon: 4 });
    scene.until(() => fabs.every((f) => f.fab!.left > 0), 400);
    scene.until(() => scene.stock(hull, 'steel') === 12, 600);
  });

  it('stop at the limit, start again below it, and two of them do not overshoot', () => {
    const { scene, hull, fabs } = factory(['fab1', 'fab1']);
    for (const fab of fabs) recipe(scene, hull, fab.id, 'steel', 20);
    scene.give(hull, { iron: 120, carbon: 40 });
    let most = 0;
    for (let i = 0; i < 1500; i++) {
      scene.run(1);
      most = Math.max(most, haveOf(scene.state, hull, g('steel')));
    }
    // The last batch may cross the line, a second one may not.
    expect(most).toBeGreaterThanOrEqual(20);
    expect(most).toBeLessThan(20 + 6);
    expect(scene.own(hull).modules[fabs[0].id].status).toMatchObject({
      state: 'ready',
      blockers: [{ code: 'stockTarget', good: 'steel', limit: 20 }],
    });
    // Using some up starts them again.
    scene.ok({ type: 'jettison', ship: hull.id, goods: { steel: 15 } });
    scene.until(() => fabs.some((f) => f.fab!.left > 0), 200);
  });

  it('give back the ingredients of a running batch when the recipe changes', () => {
    const { scene, hull, fabs } = factory(['fab1']);
    const [fab] = fabs;
    recipe(scene, hull, fab.id, 'steel', null);
    scene.give(hull, { iron: 6, carbon: 6, copper: 4 });
    scene.until(() => fab.fab!.left > 0 && fab.fab!.left < 40);
    const { produced } = scene.state.ledger;
    recipe(scene, hull, fab.id, 'wire', null);
    expect(fab.fab!.left).toBe(0);
    expect(fab.input![g('iron')]).toBe(6);
    // Bots carry them back into storage, and the new recipe runs.
    scene.until(() => scene.stock(hull, 'wire') === 8);
    expect(scene.stock(hull, 'iron')).toBe(6);
    expect(scene.stock(hull, 'carbon')).toBe(6);
    expect(produced[g('steel')]).toBe(0);
  });

  it('keep the same batch when only the limit changes', () => {
    const { scene, hull, fabs } = factory(['fab1']);
    recipe(scene, hull, fabs[0].id, 'steel', null);
    scene.give(hull, { iron: 6, carbon: 2 });
    scene.until(() => fabs[0].fab!.left > 0);
    recipe(scene, hull, fabs[0].id, 'steel', 5);
    expect(fabs[0].fab!.left).toBeGreaterThan(0);
  });

  it('say that the output is full when nothing takes it', () => {
    const { scene, hull, fabs } = factory(['fab1']);
    recipe(scene, hull, fabs[0].id, 'wire', null);
    scene.give(hull, { copper: 40 });
    const stores = hull.parts.filter((p) => p.store);
    for (const store of stores) scene.ok({ type: 'setStorage', ship: hull.id, module: store.id, allow: ['copper'] });
    scene.until(() => reasons(scene, hull, fabs[0].id)[0] === 'outputFull', 1500);
    expect(scene.module(hull, fabs[0]).status.blockers[0]).toEqual({
      code: 'outputFull',
      good: 'wire',
      room: false,
    });
    scene.ok({ type: 'setStorage', ship: hull.id, module: stores[0].id, allow: null });
    scene.until(() => scene.stock(hull, 'wire') >= 16, 400);
  });

  it('refuse a recipe above their tier and take every one below it', () => {
    const { scene, hull, fabs } = factory(['fab1']);
    const ask = (good: MadeGood) =>
      scene.do({ type: 'setRecipe', ship: hull.id, module: fabs[0].id, good, limit: null });
    expect(ask('motor')).toMatchObject({ ok: false, code: 'wrongFab' });
    expect(ask('radar')).toMatchObject({ ok: false, code: 'wrongFab' });
    expect(ask('wafer')).toMatchObject({ ok: true });
  });

  it('stop without energy and go on where they were when a bot brings some', () => {
    const { scene, hull, fabs } = factory(['fab1']);
    const [fab] = fabs;
    recipe(scene, hull, fab.id, 'steel', null);
    scene.give(hull, { iron: 6, carbon: 2 });
    scene.until(() => fab.fab!.left > 0 && fab.fab!.left < 50);
    const reactor = scene.part(hull, 'reactor');
    reactor.on = false;
    scene.drain(reactor);
    scene.drain(fab);
    for (const bot of scene.state.corps[0].bots) {
      scene.state.ledger.energyLost += bot.packet;
      bot.packet = 0;
      if (bot.job?.task === 'energy') bot.job = null;
    }
    const { left } = fab.fab!;
    scene.run(100);
    expect(fab.fab!.left).toBe(left);
    expect(scene.module(hull, fab).status.blockers[0]).toMatchObject({ code: 'noEnergy', supply: 'none' });
    reactor.on = true;
    scene.until(() => scene.stock(hull, 'steel') === 6, 800);
  });
});
