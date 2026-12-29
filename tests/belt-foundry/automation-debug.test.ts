import { expect, it } from 'vitest';
import { validEvent } from '../../src/games/belt-foundry/debug/format';

const row = (n: number) => Array<number>(n).fill(0);

it('allows original and NIU inventory widths in Debug while rejecting extra data', () => {
  for (const width of [24, 25, 26]) {
    const stock = row(width);
    for (const payload of [
      ['site', row(11), ['a'], stock, []],
      ['part', 'automationCore', row(9), stock, stock, stock, []],
      ['output', 0, stock, stock],
      ['transfer', row(10), stock],
    ]) expect(validEvent([1, 2, ...payload])).toBe(width <= 25);
  }
  expect(validEvent([1, 2, 'part', 'unknown', row(9), row(25), [], [], []])).toBe(false);
});

it('allows only the exact automation job commands, NIU good and refusal code', () => {
  const plan = { kind: 'industry', good: 'niu', target: 'make', qty: 1 };
  const order = (c: object) => validEvent([1, 2, 'order', 0, 1, 1, c, 'ok', []]);
  expect(order({ type: 'automate', ship: 1, plan })).toBe(true);
  expect(order({ type: 'automationJob', ship: 1, job: 1, action: 'pause' })).toBe(true);
  expect(validEvent([1, 2, 'refusal', 0, 'automationFull'])).toBe(true);
  expect(order({ type: 'automate', ship: 1, plan: { ...plan, extra: 1 } })).toBe(false);
  expect(order({ type: 'automate', ship: 1, plan: { ...plan, good: 'unknown' } })).toBe(false);
});
