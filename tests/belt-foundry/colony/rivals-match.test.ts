import { expect, it, vi } from 'vitest';
import { problems } from '../../../src/games/belt-foundry/core/audit';
import { decideColony, newColonyMind, type ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import { parseCommand } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, pass, reopened } from './fixture';
import { play } from './rivals-lab/play';

vi.setConfig({ testTimeout: 60_000 });

it('plays the same match again, and goes on after a save as if nothing had happened', () => {
  const a = pass(colonyMatch({ humans: 0 }), 1500);
  const b = reopened(a);
  expect((a.corps[0].mind as ColonyMind).colony.job).not.toBeNull();
  pass(a, 900);
  pass(b, 900);
  expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  expect(problems(a)).toEqual([]);
});
it('gives legal orders, no more of them than a person could, and earns something', () => {
  let most = 0;
  const times: number[] = [];
  const { seats, audit } = play({ seed: 3, lineup: 'as', minutes: 40, until: 6 }, undefined, (tick, seat, command) => {
    expect(parseCommand(JSON.parse(JSON.stringify(command)))).toEqual(command);
    if (seat) return;
    times.push(tick);
    most = Math.max(most, times.filter((t) => tick - t < 600).length);
  });
  expect(audit).toEqual([]);
  expect(most).toBeLessThanOrEqual(19);
  for (const seat of seats) {
    expect(seat.refused).toEqual({});
    expect(seat.parts).toBeGreaterThan(30);
    expect(seat.cash).toBeGreaterThan(600);
  }
});
it('decides by what its own seat can see and by nothing else, and changes none of that', () => {
  const state = pass(colonyMatch({ humans: 0 }), 600);
  const mind = structuredClone(state.corps[0].mind) as ColonyMind;
  const again = structuredClone(mind);
  const view = viewFor(state, 0);
  const before = JSON.stringify(view);
  const orders = decideColony(view, mind, view.colony!.clock.ends);
  expect(JSON.stringify(view)).toBe(before);
  // Somebody else is suddenly rich, and there is ore where nobody has looked.
  state.accounts[1].cash += 1_000_000;
  const seen = new Set(Object.keys(view.rocks).map(Number));
  for (const rock of state.rocks) if (!seen.has(rock.id)) rock.x += 5000;
  expect(decideColony(viewFor(state, 0), again, view.colony!.clock.ends)).toEqual(orders);
  expect(again).toEqual(mind);
});
it('leaves people alone, and stops with the match', () => {
  const state = pass(colonyMatch({ humans: 1 }), 100);
  expect(state.corps[0].mind).toBeNull();
  expect(state.corps[1].mind).toMatchObject({ colony: newColonyMind().colony.job === null ? { brain: 'ahead' } : {} });
  state.result = { tick: state.tick, winners: [0], reason: 'cash' };
  const before = JSON.stringify(state);
  step(state);
  expect(JSON.stringify(state)).toBe(before);
});
