import { expect, it } from 'vitest';
import { viewFor } from '../src/games/belt-foundry/core/seat';
import { outcome } from '../src/games/belt-foundry/ui/outcome';
import { Scene } from './belt-foundry/scene';

const over = () => {
  const { state } = new Scene({ players: 2 });
  state.result = { tick: state.tick, winners: [1], reason: 'project' };
  return state;
};
const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

it('a host of 0.16.0 sends no numbers, and then nothing is said about ships or money', () => {
  const { report, ...view } = viewFor(over(), 0);
  expect(report).toBeDefined();
  const page = words(outcome(view, 'overall'));
  expect(page).toMatch(/P1 won.*Warp energy core.*does not send more than this/);
  expect(page).not.toMatch(/No ship left|0 cr|Trade/);
});
it('half a credit less is rounded like half a credit more', () => {
  const state = over();
  const [tally] = state.corps.map((c) => c.tally!);
  Object.assign(tally.bought, { 0: 7 });
  Object.assign(tally.paid, { 0: 59650 });
  expect(words(outcome(viewFor(state, 0), 'trade'))).toMatch(/597 cr spent.*Earned minus spent 0 cr -597 cr/);
});
