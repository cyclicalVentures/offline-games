import { expect, it } from 'vitest';
import { GOODS, inspect, type DesignPart } from '../../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { takeFrom } from '../../../src/games/belt-foundry/core/crew';
import { asPlaced } from '../../../src/games/belt-foundry/core/hull';
import { placeOrder } from '../../../src/games/belt-foundry/core/market';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { step } from '../../../src/games/belt-foundry/core/step';
import { colonyMatch } from './fixture';
import { g } from './economy-hands';

it('counts what comes back when a planned room is given up that bots had already brought something to', () => {
  const state = colonyMatch({ seats: 1 });
  for (let i = 0; i < 200; i++) step(state);
  const ship = state.hulls.find((h) => h.owner === 0)!;
  const { tally } = state.corps[0];
  const now: DesignPart[] = ship.parts.map((p) => ({ ...asPlaced(p), id: p.id }));
  const spots = Array.from({ length: 24 * 24 }, (_, i): DesignPart[] => [...now, { type: 'fab2', x: (i % 24) - 12, y: Math.floor(i / 24) - 12, rot: 0, id: null }]);
  const design = spots.find((d) => !inspect(d).issues.some((issue) => issue.fatal))!;
  expect(perform(state, 0, { type: 'refit', ship: ship.id, modules: design }).ok).toBe(true);
  expect(ship.ghosts).toHaveLength(1);
  const [plan] = ship.ghosts;
  const store = ship.parts.find((p) => p.store?.some((stack) => stack?.[0] === g.polymer))!;
  plan.made[g.polymer] += takeFrom(store, g.polymer, 4);
  const there = plan.made[g.polymer];
  expect(there).toBeGreaterThan(0);
  // Whatever is bought in between, the books are brought up to date with it.
  const ask = state.books[g.steel].asks[0].limit!;
  expect(placeOrder(state, 0, { kind: 'limit', side: 'buy', good: g.steel, station: 0, qty: 1, limit: ask, stop: null, maxSpend: null }).ok).toBe(true);
  expect(tally!.bought[g.steel]).toBe(1);
  expect(perform(state, 0, { type: 'refit', ship: ship.id, modules: now }).ok).toBe(true);
  expect(tally!.returned[g.polymer]).toBe(there);
  expect([...problems(state), ...tallyProblems(state)], GOODS[g.polymer]).toEqual([]);
});
