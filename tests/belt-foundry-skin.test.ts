import { expect, it } from 'vitest';
import type { Placed } from '../src/games/belt-foundry/shared';
import { contours, type Point } from '../src/games/belt-foundry/ui/hull-skin';

const deck = (x: number, y: number): Placed => ({ type: 'corridor', x, y, rot: 0 });
function area(loop: Point[]) {
  return loop.reduce((sum, [x, y], i) => {
    const next = loop[(i + 1) % loop.length];
    return sum + (x * next[1] - y * next[0]) / 2;
  }, 0);
}

it('wraps neighboring rooms and a rotated engine in one beveled rim without interior seams', () => {
  const [outer, ...extra] = contours([deck(-1, -1), deck(-1, 0), { type: 'thruster', rot: 1, x: 0, y: -1 }]);
  expect(extra).toHaveLength(0);
  expect(outer).toHaveLength(8);
  expect(area(outer)).toBeCloseTo(4 - 2 * 0.165 ** 2);
  expect(contours([])).toEqual([]);
});

it('cuts a well out of the hull, opens it at a breach, then separates the detached pieces', () => {
  const ring = Array.from({ length: 9 }, (_, i) => deck((i % 3) - 1, Math.floor(i / 3) - 1)).filter(
    ({ x, y }) => x || y,
  );
  const loops = contours(ring)
    .map(area)
    .sort((a, b) => b - a);
  expect(loops).toHaveLength(2);
  expect(loops[0]).toBeGreaterThan(8);
  expect(loops[1]).toBeCloseTo(-1 + 2 * 0.11 ** 2);
  const breach = ring.filter(({ x, y }) => x || y !== -1);
  expect(contours(breach)).toHaveLength(1);
  expect(contours(breach.filter(({ x }) => x !== 0))).toHaveLength(2);
  expect(contours([deck(-1, 0), deck(0, 1)])).toHaveLength(2);
});

it('chamfers the exposed corner of each fitted wedge without changing the layout', () => {
  const deckPlan = [deck(1, 1), deck(0, 1), deck(1, 0), { ...deck(0, 0), type: 'wedge' }] satisfies Placed[];
  const before = structuredClone(deckPlan);
  const [loop] = contours(deckPlan);
  expect(loop).toContainEqual([0, 0.74]);
  expect(loop).toContainEqual([0.74, 0]);
  expect(deckPlan).toEqual(before);
});
