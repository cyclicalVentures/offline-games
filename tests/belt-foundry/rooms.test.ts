import { describe, expect, it } from 'vitest';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { inspect, type Blocker } from '../../src/games/belt-foundry/shared';
import { Scene, at, g } from './scene';

/** The starter with a cannon in front instead of its beam, and a corridor to it. */
function armed(scene: Scene) {
  const hull = scene.hull();
  scene.give(hull, { motor: 4 });
  // A corridor takes the place of the beam, and the cannon stands on top of that.
  const answer = scene.refit(hull, (d) => [
    ...d.filter((m) => m.type !== 'beam' && m.type !== 'plating'),
    { id: null, ...at('corridor', 1, -2) },
    { id: null, ...at('cannon', 1, -3) },
  ]);
  expect(answer).toMatchObject({ ok: true });
  const cannon = scene.part(hull, 'cannon');
  expect(cannon).toBeTruthy();
  return { hull, cannon };
}
const blockers = (scene: Scene, hull: Hull, id: number) => scene.own(hull).modules[id].status.blockers;
const find = <C extends Blocker['code']>(list: Blocker[], code: C) =>
  list.find((b): b is Extract<Blocker, { code: C }> => b.code === code);

describe('why a module stands still', () => {
  it('tells a cannon without steel apart from one without energy, and shows where the steel is', () => {
    const scene = new Scene();
    const { hull, cannon } = armed(scene);
    scene.strip(hull);
    hull.provoked = { hull: -1, tick: 1_000_000 };
    // Staffed and powered, but no steel anywhere on the ship.
    scene.until(() => cannon.energy > 0 && scene.module(hull, cannon).staff?.have === 1);
    let list = blockers(scene, hull, cannon.id);
    expect(list[0]).toEqual({ code: 'noMaterial', good: 'steel', have: 0, need: 1, supply: 'none' });
    expect(scene.module(hull, cannon).status.state).toBe('blocked');

    // Steel lies in the storage room. Somebody picks it up, and the reason says so.
    scene.give(hull, { steel: 10 });
    expect(find(blockers(scene, hull, cannon.id), 'noMaterial')?.supply).toBe('waiting');
    scene.until(() => find(blockers(scene, hull, cannon.id), 'noMaterial')?.supply === 'coming', 60);
    scene.until(() => scene.state.corps[0].bots.some((b) => b.good === g('steel') && !(b.job && 'station' in b.job.to)), 100);
    scene.until(() => cannon.input![g('steel')] > 0, 200);
    list = blockers(scene, hull, cannon.id);
    expect(find(list, 'noMaterial')).toBeUndefined();

    // Now it has steel but no energy, and says that instead.
    scene.drain(cannon);
    list = blockers(scene, hull, cannon.id);
    expect(list[0]).toMatchObject({ code: 'noEnergy', stored: 0 });
    expect(find(list, 'noMaterial')).toBeUndefined();
    scene.until(() => !find(blockers(scene, hull, cannon.id), 'noEnergy'), 200);
  });

  it('says so when there is steel but no way to walk to the cannon', () => {
    const scene = new Scene();
    const { hull, cannon } = armed(scene);
    scene.strip(hull);
    scene.give(hull, { steel: 5 });
    // Take away the floor in front of it, and leave it hanging on by a piece of armor.
    const answer = scene.refit(hull, (d) =>
      d.map((m) => (m.type === 'corridor' && m.x === 1 && m.y === -2 ? { id: null, ...at('plating', 1, -2) } : m)),
    );
    expect(answer).toMatchObject({ ok: true });
    expect(hull.ghosts).toEqual([]);
    expect(cannon.input![g('steel')]).toBe(0);
    const list = blockers(scene, hull, cannon.id);
    expect(list[0]).toEqual({ code: 'unreachable' });
    expect(find(list, 'noMaterial')?.supply).toBe('noRoute');
  });
});

describe('the starting ship', () => {
  it('works from the first second with ten bots and nothing wrong', () => {
    const scene = new Scene();
    const hull = scene.hull();
    const { crew, modules } = scene.own(hull);
    expect(crew.bots).toBe(10);
    expect(inspect(hull.parts).issues).toEqual([]);
    scene.run(100);
    const wrong = Object.values(scene.own(hull).modules).filter((m) => m.status.state === 'blocked');
    expect(wrong).toEqual([]);
    // Two push it ahead and one brakes.
    expect(Object.values(modules).filter((m) => m.type === 'thruster').map((m) => m.rot).sort()).toEqual([0, 2, 2]);
  });
  it('sends bots home to their bunks when there is nothing to do', () => {
    const scene = new Scene();
    scene.run(600);
    const { bots } = scene.view();
    const steps = Object.values(bots).map((b) => b.step);
    expect(steps.filter((s) => s === 'resting').length).toBeGreaterThanOrEqual(7);
    expect(steps).not.toContain('home');
  });
});
