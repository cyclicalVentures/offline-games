import { describe, expect, it } from 'vitest';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { hurt } from '../../../src/games/belt-foundry/core/damage';
import { hullsOf } from '../../../src/games/belt-foundry/core/hull';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { newColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import type { OwnShipView } from '../../../src/games/belt-foundry/shared';
import { colonyMatch } from './fixture';

/** Without its only airlock a ship cannot dock, and what a new one is made of only comes aboard through an airlock. */

const shipOf = (state: State, seat = 0) => Object.values(viewFor(state, seat).ships).find((s): s is OwnShipView => s.own)!;
const hasLock = (state: State) => Object.values(shipOf(state).modules).some((m) => m.type === 'airlock');
function played(until: (state: State) => boolean, most = 6000): State {
  const state = colonyMatch({ seed: 1, minutes: 30, seats: 2, humans: 0 });
  for (const corp of state.corps.slice(0, 2)) corp.mind = newColonyMind('search');
  while (state.tick < most && (state.tick % 10 || !until(state))) step(state);
  return state;
}
/** Shoots the airlock away, and throws out what a new one is made of. */
function shutIn(state: State) {
  const [hull] = hullsOf(state, 0);
  const lock = hull.parts.find((p) => p.type === 'airlock')!;
  hurt(state, hull, lock, 1e6, { x: hull.x, y: hull.y });
  const { cargo } = shipOf(state);
  if (cargo.stock.polymer) expect(perform(state, 0, { type: 'jettison', ship: hull.id, goods: { polymer: cargo.stock.polymer } })).toMatchObject({ ok: true });
}
const calm = (state: State) => {
  const [{ vx, vy, parts }] = hullsOf(state, 0);
  return state.tick > 1500 && !vx && !vy && parts.filter((p) => p.type === 'quarters').length > 1;
};

describe('the only airlock of a rival', () => {
  it('has parts for another one aboard soon after the first stop at a station', () => {
    const state = played((s) => (shipOf(s).cargo.stock.polymer ?? 0) >= 2);
    expect(state.tick).toBeLessThan(3000);
  });
  it('is built again from a room that it can do without, and the ship goes on', () => {
    const state = played(calm, 12_000);
    expect(calm(state)).toBe(true);
    shutIn(state);
    expect(hasLock(state)).toBe(false);
    for (let i = 0; i < 600 && !hasLock(state); i++) step(state);
    expect(hasLock(state)).toBe(true);
    expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  }, 60_000);
});
