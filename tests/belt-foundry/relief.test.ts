import { expect, it } from 'vitest';
import { distance } from '../../src/games/belt-foundry/shared';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { Scene, UNARMED } from './scene';

/** Shoots a ship to pieces. */
function wreck(scene: Scene, hull: Hull) {
  for (let i = 0; i < 40 && scene.state.hulls.includes(hull) && hull.parts.length; i++)
    for (const part of [...hull.parts]) if (hull.parts.includes(part)) hurt(scene.state, hull, part, 999, partCentre(hull, part));
  scene.run(12);
}
const ships = (scene: Scene, seat = 0) => scene.state.hulls.filter((h) => h.owner === seat && h.parts.length);

it('sends a new ship to a company that has lost its last one, later each time', () => {
  const scene = new Scene({ players: 2, empty: false });
  const { state } = scene;
  wreck(scene, scene.hull());
  expect(ships(scene)).toEqual([]);
  const promised = scene.view(0).me.relief!;
  expect(promised - state.tick).toBeGreaterThan(700);
  expect(promised - state.tick).toBeLessThanOrEqual(750);
  scene.run(promised - state.tick + 10);
  scene.check();
  const [ship] = ships(scene);
  const home = state.world.zones[0];
  expect(distance(ship.x, ship.y, home.x, home.y)).toBeLessThan(home.radius);
  expect(ship.parts).toHaveLength(UNARMED.modules.length);
  expect(state.corps[0].bots).toHaveLength(10);
  expect(scene.view(0).me.relief).toBeNull();
  expect(Object.values(scene.view(0).feed).map((n) => n.code)).toContain('relief');
  // It flies and works like the first one.
  scene.ok({ type: 'move', ship: ship.id, x: ship.x + 20_000, y: ship.y, heading: null, queue: false });
  scene.until(() => !ship.route.length, 600);

  wreck(scene, ship);
  expect(scene.view(0).me.relief! - state.tick).toBeGreaterThan(1400);
  scene.check();
});

it('sends none while another ship still flies, nor to somebody who gave up', () => {
  const scene = new Scene({ players: 2 });
  const extra = scene.ship(undefined, { dy: 40 });
  wreck(scene, scene.hull());
  expect(ships(scene)).toEqual([extra]);
  expect(scene.view(0).me.relief).toBeNull();
  scene.ok({ type: 'concede' }, 1);
  wreck(scene, scene.hull(1));
  expect(scene.view(1).me.relief).toBeNull();
});
