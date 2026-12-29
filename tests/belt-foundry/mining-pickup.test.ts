import { expect, it } from 'vitest';
import { parseCommand, payloadHash } from '../../src/games/belt-foundry/shared';

it('preserves omitted, null and explicit mining destinations through the command parser', () => {
  const mine = { kind: 'mine', ore: 'iron', region: 0 } as const;
  const request = { type: 'automate', ship: 12 } as const;
  for (const plan of [mine, { ...mine, to: null }, { ...mine, to: { station: 0 } }, { ...mine, to: { ship: 3 } }]) {
    const command = { ...request, plan };
    const parsed = parseCommand(command);
    expect(parsed).toStrictEqual(command);
    expect(payloadHash(parsed!)).toBe(payloadHash(command));
  }
  for (const to of [undefined, false, {}, 'hold', { ship: -1 }, { station: 0, ship: 3 }, { station: 1, extra: 2 }])
    expect(parseCommand({ ...request, plan: { ...mine, to } })).toBeNull();
  expect(parseCommand({ ...request, plan: { ...mine, extra: null } })).toBeNull();
  const freight = { kind: 'freight', good: 'iron', from: { station: 0 }, minStock: 0, minCargo: 1 };
  for (const plan of [freight, { ...freight, to: null }, { ...freight, from: null, to: { station: 1 } }])
    expect(parseCommand({ ...request, plan })).toBeNull();
});
