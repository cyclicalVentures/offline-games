import { describe, expect, it } from 'vitest';
import { PRICES, CELL, TURN, addStock, bomOf, inspect, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { hullsOf } from '../../src/games/belt-foundry/core/hull';
import { lockGap } from '../../src/games/belt-foundry/core/moves';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/first/growth';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { renew } from '../../src/games/belt-foundry/ui/plan';
import { Scene, UNARMED, at } from './scene';

const halls = (cells: [number, number][]) => cells.map(([x, y]) => at('corridor', x, y));
/** Its airlock is at the bow, and the way there from the quarters leads round the command module or the reactor. */
const BOW: Placed[] = [
  ...halls([0, 1, 2, 3, 4, 5, 6].map((y) => [2, y])),
  ...halls([3, 4, 5, 6, 7, 8].map((x) => [x, 3])),
  ...halls([1, 2, 4, 5].map((y) => [8, y])),
  at('thruster', 0, 0, 2),
  at('thruster', 0, 6, 2),
  at('quarters', 3, 1),
  at('command', 6, 1),
  at('smallStorage', 3, 4),
  ...halls([[5, 4], [5, 5]]),
  at('reactor', 6, 4),
  at('airlock', 9, 4),
  at('cannon', 9, 1),
  at('beam', 9, 2),
  at('shield', 9, 3),
  at('drill', 9, 5),
];
const BLUEPRINTS = { bow: BOW, 'first ship': renew(UNARMED.modules) } as const;
/** The first ship with one more storage room. Its ten bots bring the parts one after the other, so gaps stay open for long. */
const yardOf = [...UNARMED.modules, ...GROWTH.find((s) => s.name === 'more storage')!.modules];
function yard(cargo: Stock) {
  const scene = new Scene();
  const near = scene.ship(yardOf);
  Object.assign(near, { x: 0, y: 330 * CELL, heading: 0, collect: false });
  scene.give(near, addStock({ steel: 60, wire: 20 }, cargo));
  return { scene, state: scene.state, near };
}
const billOf = (modules: readonly Placed[]) => modules.reduce((sum, m) => addStock(sum, bomOf(m.type, { bom: {} as never, prices: PRICES })), {} as Stock);
function lay(modules: readonly Placed[], far: number, heading = 0) {
  expect(inspect(modules).operational).toBe(true);
  const { state, near } = yard(billOf(modules));
  expect(perform(state, 0, { type: 'buildShip', near: near.id, x: far * CELL, y: 330 * CELL, heading, blueprint: { name: 'New', modules: [...modules] } })).toMatchObject({ ok: true });
  return { state, near, fresh: hullsOf(state, 0).at(-1)! };
}
function build(state: State, done: () => boolean, most = 4000) {
  for (let i = 0; i < most && !done(); i++) step(state);
  expect(problems(state)).toEqual([]);
  return done();
}

describe('a new ship beside one that has everything for it', () => {
  // The way of the bots decides what stands first, so a few distances give a few sequences.
  it.each(Object.entries(BLUEPRINTS).flatMap(([name, modules]) => [30, 36, 40, 42].map((far) => ({ name, far, modules }))))(
    'gets finished: $name, $far cells away',
    ({ far, modules }) => {
      const { state, fresh } = lay(modules, far);
      expect(build(state, () => !fresh.ghosts.length)).toBe(true);
      expect(fresh.foundation).toBe(false);
      expect(fresh.parts).toHaveLength(modules.length);
    },
  );
  it.each([0, TURN / 4, TURN / 2])('gets finished when its airlock ends up out of reach, heading %i', (heading) => {
    const { state, near, fresh } = lay(BOW, 44, heading);
    const middle = { x: fresh.x, y: fresh.y };
    expect(lockGap(near, middle)).toBeLessThanOrEqual(45 * CELL);
    expect(build(state, () => !fresh.ghosts.length)).toBe(true);
  });
  it('goes on when its bots are shut in, as in matches saved before', () => {
    // What stood when bots of its own moved in: no way from the quarters to the airlock.
    const { state, fresh } = lay(BOW, 36);
    const early = ['command', 'quarters', 'reactor', 'smallStorage', 'airlock'];
    expect(build(state, () => fresh.parts.some((p) => p.type === 'quarters'))).toBe(true);
    expect(fresh.parts.every((p) => early.includes(p.type) || p.type === 'corridor')).toBe(true);
    const saved = JSON.parse(JSON.stringify(state)) as State;
    const again = saved.hulls.find((h) => h.id === fresh.id)!;
    expect(saved.corps[0].bots.some((b) => b.home === again.id)).toBe(true);
    expect(build(saved, () => !again.ghosts.length)).toBe(true);
  });
});
