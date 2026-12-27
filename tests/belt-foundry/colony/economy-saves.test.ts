import { expect, it, vi } from 'vitest';
import { hashOf } from '../../../src/games/belt-foundry/core/audit';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { busy, match } from './economy-hands';

vi.setConfig({ testTimeout: 120_000 });

it('goes on exactly the same after it was saved and loaded at any moment', () => {
  const plain = match(3);
  let saved = match(3);
  for (const at of [1, 299, 300, 301, 5999, 6000, 7777, 9001, 14_400, 14_400 + 37]) {
    busy(plain, at);
    busy(saved, at);
    saved = JSON.parse(JSON.stringify(saved)) as State;
    expect(hashOf(saved)).toBe(hashOf(plain));
  }
});
