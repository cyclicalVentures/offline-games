import { expect, it } from 'vitest';
import { CELL, COURIER, PROSPECTOR } from '../../src/games/belt-foundry/shared';
import { ghostInfo } from '../../src/games/belt-foundry/ui/inspection';
import { Scene, at } from './scene';

function starters(mode: 'warp' | 'colony') {
  const scene = new Scene({ mode });
  scene.strip(scene.hull());
  const donor = scene.ship(PROSPECTOR.modules, { dy: 65, cargo: { steel: 4 } });
  const ship = scene.ship(COURIER.modules, { dy: 85, cargo: { copper: 320 } });
  scene.ok({ type: 'setCollect', ship: ship.id, on: false });
  scene.ok({ type: 'setCollect', ship: donor.id, on: false });
  expect(scene.add(ship, at('corridor', -2, -3), at('corridor', -2, -4))).toMatchObject({ ok: true });
  return { scene, donor, ship };
}

for (const mode of ['warp', 'colony'] as const) {
  it(mode + ' builds from adjacent Prospector into two Courier sites with a full hold and collection off', () => {
    const { scene, donor, ship } = starters(mode);
    const before = ship.parts.length;
    expect(scene.own(ship).crew.bots).toBeGreaterThan(0);
    expect(ship.collect || donor.collect).toBe(false);
    expect(ship.ghosts.length).toBe(2);
    scene.until(() => scene.state.corps[0].bots.some(b => b.job?.task === 'build' && b.n > 0 && b.at.on === 'space'), 250);
    expect(Object.values(scene.own(ship).ghosts).some(g => g.incoming.steel)).toBe(true);
    scene.until(() => !ship.ghosts.length, 300);
    expect(ship.parts.length).toBe(before + 2);
    expect(scene.stock(ship, 'copper')).toBe(320);
    expect(scene.stock(donor, 'steel')).toBe(0);
  });
}

it('shows the actual sharing, motion and range gates and rechecks on return', () => {
  const { scene, ship, donor } = starters('colony');
  const first = () => scene.own(ship).ghosts[ship.ghosts[0].id];
  donor.name = '<Prospector>';
  scene.ok({ type: 'setSharing', ship: donor.id, on: false });
  scene.run(30);
  expect(first().blocker).toEqual({ ship: donor.id, good: 'steel', reason: 'sharing' });
  expect(ghostInfo(first(), 'colony', scene.view())).toContain('&lt;Prospector&gt;');
  scene.ok({ type: 'setSharing', ship: donor.id, on: true });
  donor.vx = 3 * CELL;
  expect(first().blocker?.reason).toBe('motion');
  donor.vx = 0;
  donor.x += 100 * CELL;
  scene.run(15);
  expect(first().blocker?.reason).toBe('range');
  expect(scene.stock(donor, 'steel')).toBe(4);
  donor.x -= 100 * CELL;
  scene.until(() => !ship.ghosts.length, 300);
});

it('reports checked cargo locked by a real transfer and never uses it twice', () => {
  const { scene, ship, donor } = starters('warp');
  const target = scene.ship(COURIER.modules, { dx: 20, dy: 65 });
  scene.ok({ type: 'transfer', from: donor.id, to: target.id, goods: { steel: 4 } });
  expect(scene.own(ship).ghosts[ship.ghosts[0].id].blocker?.reason).toBe('reserved');
  scene.ok({ type: 'setSharing', ship: target.id, on: false });
  scene.until(() => scene.stock(target, 'steel') === 4);
  expect(ship.ghosts.length).toBe(2);
  expect(scene.stock(donor, 'steel')).toBe(0);
  scene.check();
});

it('delivers mixed ingredients directly to two connected real rooms with no empty stacks', () => {
  const scene = new Scene({ mode: 'colony' });
  scene.strip(scene.hull());
  const donor = scene.ship(PROSPECTOR.modules, { dy: 65, cargo: { steel: 32, wire: 8 } });
  const ship = scene.ship(COURIER.modules, { dy: 85, cargo: { copper: 320 } });
  expect(scene.add(ship, at('fab1', -2, -4), at('largeStorage', -2, 3))).toMatchObject({ ok: true });
  scene.until(() => !ship.ghosts.length, 950);
  expect(scene.stock(ship, 'copper')).toBe(320);
  expect(scene.stock(donor, 'steel') + scene.stock(donor, 'wire')).toBe(0);
});

it('recognizes a donor with neither an airlock nor a usable emergency hatch', () => {
  const { scene, ship, donor } = starters('warp');
  scene.part(donor, 'airlock').hp = 0;
  scene.part(donor, 'command').hp = 0;
  expect(scene.own(ship).ghosts[ship.ghosts[0].id].blocker?.reason).toBe('port');
});
