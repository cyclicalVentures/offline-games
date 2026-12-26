/**
 * What a rival's thinking costs, today and with the parts proposed for later. Times are from this computer.
 *
 *   npx tsx tests/belt-foundry/rivals-bench.mts [--minutes 25] [--seats 4]
 */
import { inspect, type Placed, type RivalShipView } from '../../src/games/belt-foundry/shared';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { decide, type Mind } from '../../src/games/belt-foundry/core/rivals';
import { survey } from '../../src/games/belt-foundry/core/rivals/survey';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { dice } from './lab/duel';
import { foresee } from '../../src/games/belt-foundry/core/rivals/foresee';
import { option, table } from './lab/pool';
import { MAIN, MAIN_HEAVY, MAIN_NEW } from './lab/ships';
import { onPaper, seen, shuffle, ways } from './lab/shuffle';

const seats = Number(option('seats', '4'));
const state = newMatch({ match: 'bench', seed: 5, players: Array.from({ length: seats }, (_, i) => ({ name: 'R' + i, human: false })) });
const minutes = Number(option('minutes', '25'));
while (state.tick < minutes * 600 && !state.result) step(state);
const rows: (string | number)[][] = [];
function time(name: string, times: number, work: (i: number) => unknown) {
  for (let i = 0; i < Math.min(times, 20); i++) work(i);
  const list: number[] = [];
  for (let i = 0; i < times; i++) {
    const t = performance.now();
    work(i);
    list.push(performance.now() - t);
  }
  list.sort((a, b) => a - b);
  rows.push([name, times, list[Math.floor(times / 2)].toFixed(3), list[Math.floor(times * 0.95)].toFixed(3)]);
}
const mind = (i: number) => structuredClone(state.corps[i % seats].mind) as Mind;
time('A whole tick', 400, () => step(state));
time('The view of one seat', 200, (i) => viewFor(state, i % seats));
const views = state.corps.map((_, i) => viewFor(state, i));
const minds = Array.from({ length: 220 }, (_, i) => mind(i));
time('Taking stock (survey)', 200, (i) => survey(views[i % seats], minds[i]));
const more = Array.from({ length: 220 }, (_, i) => mind(i));
time('Everything a rival decides at one look', 200, (i) => decide(views[i % seats], more[i]));
const a = seen(MAIN) as RivalShipView,
  b = seen(MAIN_HEAVY, 40_000) as RivalShipView;
time('One forecast of a fight, 240 half seconds at most', 500, () => foresee([a], [b]));
time('Checking one design (inspect)', 500, () => inspect(MAIN_NEW, state.project));
time('Ways of the bots in one design', 500, () => ways(MAIN_NEW));
const judge = onPaper([MAIN]);
time('One candidate: check, ways and one forecast', 300, () => inspect(MAIN_NEW as Placed[], state.project).operational && judge(MAIN_NEW));
time('100 rounds of rearranging, as offline', 30, (i) => shuffle(MAIN, dice(i), 100, judge));
table(['What', 'Times', 'Half take less, ms', '95% take less, ms'], rows);
