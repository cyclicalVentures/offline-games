import { expect, it, vi } from 'vitest';
import { inspect, type Placed } from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { newMind } from '../../src/games/belt-foundry/core/rivals/first';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { Scene, at } from './scene';
import { FIRST_UNARMED } from './unarmed';

vi.setConfig({ testTimeout: 30_000 });

const row = (y: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at('corridor', from + i, y));
const column = (x: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at('corridor', x, from + i));
/** A ship as rivals built it until 0.11.0, when bots could walk from room to room. */
const OLD: Placed[] = [
  ...FIRST_UNARMED.modules,
  ...column(-5, -3, -3), ...column(-5, 3, 6), ...row(-5, -4, 1), ...row(5, -4, 1),
  at('fab1', -4, 3), at('fab1', -2, 3), at('fab2', -4, 6), at('oldFab3', -1, 6),
  at('storage', -4, -4), at('storage', -1, -7), at('quarters', -4, -7), at('reactor', -1, -4),
  at('thruster', -7, -3, 2), at('thruster', -7, 3, 2), at('drill', 1, -4),
  at('radar', 2, -7), at('cannon', 2, -5), at('shield', 2, -6),
];
const shut = (hull: Hull) =>
  inspect(hull.parts).issues.filter((i) => i.code === 'noAccess' || i.code === 'cutOff').map((i) => hull.parts[i.at!]?.type);

function old(human: boolean) {
  const scene = new Scene({ players: 2 });
  const { state } = scene;
  const ship = scene.ship(OLD, { cargo: { steel: 60, wire: 10 } });
  for (const hull of state.hulls.filter((h) => h.owner === 0 && h !== ship)) {
    scene.strip(hull);
    for (const part of hull.parts) {
      part.made.forEach((n, good) => (state.ledger.start[good] -= n));
      scene.drain(part);
    }
    state.hulls = state.hulls.filter((h) => h !== hull);
    state.corps[0].bots = state.corps[0].bots.filter((b) => b.home !== hull.id);
  }
  state.corps[0].human = human;
  if (!human) state.corps[0].mind = { ...newMind(), shut: 1e9 };
  return { scene, state, ship };
}

it('keeps every room of an old ship where a player put it, and says which ones have no door', () => {
  const { scene, state, ship } = old(true);
  const places = () => ship.parts.map((p) => [p.id, p.type, p.x, p.y, p.rot, p.hp].join());
  const before = places();
  expect(inspect(ship.parts).buildable).toBe(true);
  expect(shut(ship)).toEqual(expect.arrayContaining(['radar', 'shield']));
  scene.run(1200);
  expect(places()).toEqual(before);
  expect(problems(state)).toEqual([]);
  // An ordinary change is still possible: the shield gets a place beside a corridor.
  const { id } = ship.parts.find((p) => p.type === 'shield')!;
  const modules = ship.parts.map(({ id: own, type, x, y, rot }) => (own === id ? { id: own, type, x: -6, y: 0, rot } : { id: own, type, x, y, rot }));
  scene.ok({ type: 'refit', ship: ship.id, modules });
  scene.until(() => !shut(ship).includes('shield'), 1200);
  expect(shut(ship)).toContain('radar');
});

it('lets a rival move the rooms of its old ship that lost their door', () => {
  const { scene, state, ship } = old(false);
  const kinds = () => ship.parts.map((p) => p.type).filter((t) => t !== 'corridor').sort();
  const before = kinds();
  expect(shut(ship).length).toBeGreaterThan(0);
  scene.until(() => !shut(ship).length, 3000);
  expect(kinds()).toEqual(before);
  expect(problems(state)).toEqual([]);
});
