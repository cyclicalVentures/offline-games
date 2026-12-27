import { RECIPES, type Good } from '../../../src/games/belt-foundry/shared';
import { problems } from '../../../src/games/belt-foundry/core/audit';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { asBefore, at, buyUp, cash, exchanges, fake, run, sellOut } from './economy-exchanges';
import { reopened } from './fixture';

/**
 * What two companies earn with fake trades and nothing else, in credits. Takes some seconds:
 *   npx tsx tests/belt-foundry/colony/economy-fakes.ts [before] [credits of each]
 * With `before`, traders believe every trade as they did until 0.22.2.
 */
const [mode, money = '2000'] = process.argv.slice(2);
const PARTS = ['control', 'truss', 'motor', 'exchanger', 'battery', 'radar', 'powerAssembly'] as const;
const inputsOf = (part: string) => Object.keys((RECIPES as Partial<Record<string, { inputs: object }>>)[part]?.inputs ?? {}) as Good[];
const start = exchanges(2, Number(money) * 100);
if (mode === 'before') asBefore(start);
run(start, 200);

const all: number[] = [];
console.log(['', 'straight back', 'own price', 'bought parts', 'price of parts', 'all below', 'slowly', 'one by one', 'only waiting'].map((s) => s.padEnd(15)).join(''));
for (const part of PARTS) {
  const own = at(part);
  const inputs = inputsOf(part).map(at);
  const below = [...new Set([part, ...inputsOf(part)].flatMap(inputsOf))].map(at);
  const driven = (goods: readonly number[]) => (state: State) => {
    for (const good of goods) {
      buyUp(state, good, 8);
      fake(state, good);
    }
  };
  const ways: ((state: State) => unknown)[] = [
    () => {},
    (state) => fake(state, own),
    (state) => {
      for (const good of inputs) buyUp(state, good);
      run(state, 200);
    },
    driven(inputs),
    driven(below),
    (state) => fake(state, own, { rounds: 40, wait: 150 }),
    (state) => fake(state, own, { rounds: 60, qty: 1, wait: 5 }),
    (state) => run(state, 6000),
  ];
  const bought = reopened(start);
  buyUp(bought, own);
  const earned = ways.map((way) => {
    const state = reopened(bought);
    way(state);
    for (const good of new Set([own, ...inputs, ...below])) for (const seat of [0, 1]) sellOut(state, seat, good);
    const wrong = problems(state);
    if (wrong.length) throw Error(wrong[0]);
    return Math.round((cash(state) - cash(start)) / 100);
  });
  all.push(...earned.slice(0, 5));
  console.log([part, ...earned].map((s) => String(s).padEnd(15)).join(''));
}
console.log(`The first five ways: ${all.filter((n) => n > 0).length} of ${all.length} pay, the best one ${Math.max(...all)}`);
