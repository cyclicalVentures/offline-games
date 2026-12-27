import { expect, it } from 'vitest';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { viewFor } from '../src/games/belt-foundry/core/seat';
import { step } from '../src/games/belt-foundry/core/step';
import { GOODS } from '../src/games/belt-foundry/shared';
import { finalLayout } from '../src/games/belt-foundry/ui/final-ship';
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
  expect(finalLayout(view, 1, 0)).toBeUndefined();
});
it('resolves only recorded layouts while the result is final, even if a report is retained across extension', () => {
  const state = newMatch({ match: 'final', seed: 7, players: ['A', 'B'].map(name => ({ name, human: true })) });
  state.result = { tick: state.tick, winners: [0], reason: 'project' };
  const view = viewFor(state, 0);
  expect(finalLayout(view, 1, 0)?.parts).toEqual(view.report!.companies[1].fleet[0].parts);
  expect(finalLayout(view, 1, 0)?.subtitle).toContain('B · ');
  expect(finalLayout(view, 1, -1)).toBeUndefined();
  expect(finalLayout({ ...view, result: null }, 1, 0)).toBeUndefined();
  view.report!.companies[1].fleet[0].parts.length = 0;
  expect(finalLayout(view, 1, 0)).toBeUndefined();
  expect(outcome(view, 'ships')).toContain('Layout unavailable');
});
it('half a credit less is rounded like half a credit more', () => {
  const state = over();
  const [tally] = state.corps.map((c) => c.tally!);
  Object.assign(tally.bought, { 0: 7 });
  Object.assign(tally.paid, { 0: 59650 });
  expect(words(outcome(viewFor(state, 0), 'trade'))).toMatch(/597 cr spent.*Earned minus spent 0 cr -597 cr/);
});
it('tells what factories and traders earned, best first, and nothing of the kind for a match without that count', () => {
  const state = newMatch({ match: 'end', seed: 3, players: ['A', 'B'].map((name) => ({ name, human: true })) });
  for (let i = 0; i < 20; i++) step(state);
  state.result = { tick: state.tick, winners: [0], reason: 'project' };
  const [first, second] = state.accounts.filter((a) => a.kind === 'firm');
  // It sold 30 steel for 400 credits more than it paid for what went into them, and holds as much as before.
  first.cash += 40_000;
  first.deals!.sold[GOODS.indexOf('steel')] = 30;
  second.cash -= 10_000;
  const view = viewFor(state, 0);
  const page = words(outcome(view, 'trade'));
  expect(page).toMatch(/Factories and traders .*Harrow Smelters Factory .*30 most of it Steel \+400 cr \+400 cr in cash, 0 cr in goods/);
  expect(page).toMatch(/Lowell Components Factory .*-100 cr/);
  expect(page.indexOf('Harrow')).toBeLessThan(page.indexOf('Lowell'));
  for (const name of ['Orrin Ore & Supply', 'Halden Futures']) expect(outcome(view, 'trade')).toContain(name.replace('&', '&amp;'));
  delete view.report!.neutral;
  expect(words(outcome(view, 'trade'))).not.toContain('Factories and traders');
});
