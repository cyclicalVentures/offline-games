/**
 * node --import tsx tests/belt-foundry/colony/reserve-rivals.ts seed=1 minutes=50 seats=4 set=... longer=1 json=file why=1
 *
 * Only the game's own rivals, and what becomes of food and water. `longer` is how often the host makes the match longer. With `why=1` it asks every rival once a minute what it thinks of
 * carrying water: it works on a copy of the rival's memory, so the match goes on as if nobody had asked.
 */
import { appendFileSync } from 'node:fs';
import { GOODS, type Good } from '../../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { extend } from '../../../src/games/belt-foundry/core/colony/clock';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import type { ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { why } from './reserve-why';
import { colonyMatch } from './fixture';
import { apply } from './reserve-knobs';
import { watchSupply } from './reserve-probe';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split(/=(.*)/s)));
const { seed = '1', minutes = '50', seats = '4', set = '', json = '', longer = '0' } = args;
apply(set);
const state = colonyMatch({ seats: Number(seats), humans: 0, seed: Number(seed), minutes: Number(minutes) as 50 });
const supply = watchSupply(state);
const total = () => state.accounts.reduce((sum, a) => sum + a.cash, 0);
const money = total();
const began = Date.now();
let faults = 0;
const jobs: Record<string, number> = {};
const reasons: Record<string, number> = {};
const samples: unknown[] = [];
const over = () => !!state.result;
while (!over()) once();
// The host makes it longer, as the button for that does. The clock says by how much.
for (let i = 0; i < Number(longer); i++) {
  extend(state, state.colony!);
  while (!over()) once();
}
function once() {
  step(state);
  supply.look();
  if (state.tick % 600) return;
  faults += problems(state).length + tallyProblems(state).length + (total() === money ? 0 : 1);
  for (const { seat, mind } of state.corps) {
    const { colony } = (mind ?? {}) as ColonyMind;
    if (!colony) continue;
    const act = colony.job?.act.do ?? 'none';
    jobs[act] = (jobs[act] ?? 0) + 1;
    if (args.why && state.tick >= 12_000) {
      const w = why(viewFor(state, seat), structuredClone(mind) as ColonyMind, state.colony!.clock.ends);
      if (w) {
        reasons[w.reason] = (reasons[w.reason] ?? 0) + 1;
        samples.push({ minute: state.tick / 600, seat, ...w });
      }
    }
  }
}
const result = { role: 'rivals', seed: Number(seed), set, longer: Number(longer), cash: state.accounts.slice(0, Number(seats)).map((a) => Math.round(a.cash / 100)), jobs, reasons, samples, supply: supply.result(), sold: state.corps.map((c) => Object.fromEntries(c.tally!.sold.flatMap((n, g) => (n && ['water', 'food', 'ice'].includes(GOODS[g]) ? [[GOODS[g] as Good, n]] : [])))), faults, seconds: Math.round((Date.now() - began) / 1000) };
if (json) appendFileSync(json, JSON.stringify(result) + '\n');
else console.log(JSON.stringify(result));
