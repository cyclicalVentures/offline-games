/**
 * Play serially on the normal host tick. Only the optional host extension sends a command.
 * A seat marked a uses the standard planner, s uses the short-sighted comparison policy.
 * Money is in cents, the cash curve in credits every five minutes. First arrivals are ticks.
 * Timings are elapsed milliseconds and, where available, thread CPU milliseconds on this machine.
 * Neither measurement decides how much work to do.
 *   node --import tsx tests/belt-foundry/colony/rivals-lab/whole.mts --minutes 40 --seeds 3 --lineups aaaa,ssss
 *   node --import tsx tests/belt-foundry/colony/rivals-lab/whole.mts --minutes 30 --seeds 31 --lineups assa,saas --extend
 */
import assert from 'node:assert/strict';
import { problems, tallyProblems } from '../../../../src/games/belt-foundry/core/audit';
import { dealingsOf } from '../../../../src/games/belt-foundry/core/colony/town';
import { newMatch } from '../../../../src/games/belt-foundry/core/match';
import { perform } from '../../../../src/games/belt-foundry/core/orders';
import { newColonyMind, type ColonyMind } from '../../../../src/games/belt-foundry/core/rivals/colony';
import { model, plan } from '../../../../src/games/belt-foundry/core/rivals/colony/plan';
import { read } from '../../../../src/games/belt-foundry/core/rivals/colony/read';
import { colonySurvey } from '../../../../src/games/belt-foundry/core/rivals/colony/survey';
import { viewFor } from '../../../../src/games/belt-foundry/core/seat';
import { step } from '../../../../src/games/belt-foundry/core/step';
import { option, range } from '../../lab/pool';
import type { Job } from './play';

function times(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (p: number) => Number(sorted[Math.ceil(p * sorted.length) - 1]?.toFixed(3));
  return sorted.length ? { n: sorted.length, p50: at(0.5), p95: at(0.95), p99: at(0.99) } : null;
}

function play({ seed, lineup, minutes }: Job) {
  assert([30, 40, 50].includes(minutes) && /^[as]{2,4}$/.test(lineup));
  const players = [...lineup].map((_, i) => ({ name: 'Rival ' + (i + 1), human: false }));
  const state = newMatch({ match: 'study', mode: 'colony', seed, minutes, players });
  const colony = state.colony!;
  const seats = players.map((_, i) => {
    if (lineup[i] === 's') state.corps[i].mind = newColonyMind('simple');
    return { firstBoard: 0, firstDelivery: 0, cash: [] as number[], start: state.accounts[i].cash, sales: 0, purchases: 0 };
  });
  const money = () => state.accounts.reduce((sum, a) => sum + a.cash, 0);
  const initial = money();
  const steps: number[] = [],
    plans: number[] = [],
    cpu: number[] = [];
  let audits = 0;
  for (;;) {
    while (!state.result && state.tick < colony.clock.ends) {
      const start = performance.now();
      step(state);
      steps.push(performance.now() - start);
      for (const [i, seat] of seats.entries()) {
        const tally = colony.people.tallies[i];
        if (tally.boarded) seat.firstBoard ||= state.tick;
        if (tally.delivered) seat.firstDelivery ||= state.tick;
      }
      if (state.tick % 600) continue;
      assert.deepEqual(problems(state), [], 'ledger or simulation error at tick ' + state.tick);
      assert.deepEqual(tallyProblems(state), [], 'goods accounting at tick ' + state.tick);
      assert.equal(money(), initial);
      assert(state.accounts.every((a) => a.cash >= 0 && a.stock.every((s) => s.every((n) => n >= 0))));
      // A single trade can cross more orders than fit in the recent-fill history.
      for (const [i, seat] of seats.entries()) {
        const tally = state.corps[i].tally!;
        // The company tally includes settlement trades. Report those separately from the exchange.
        const { earned, paid } = dealingsOf(state, colony, i);
        seat.sales = tally.earned.reduce((a, b) => a + b, 0) - earned;
        seat.purchases = tally.paid.reduce((a, b) => a + b, 0) - paid;
        assert(seat.sales >= 0 && seat.purchases >= 0);
        const balance = seat.start + seat.sales - seat.purchases + colony.people.tallies[i].fares + earned - paid;
        assert.equal(state.accounts[i].cash, balance, 'company ' + i + ' cash at tick ' + state.tick);
      }
      audits++;
      if (process.argv.includes('--progress') && state.tick % 3000 === 0) {
        const summary = seats.map(({ sales, purchases }, i) => {
          const { boarded, delivered, dead } = colony.people.tallies[i];
          const { job } = (state.corps[i].mind as ColonyMind).colony;
          return { credits: Math.round(state.accounts[i].cash / 100), sales, purchases, boarded, delivered, dead, job: job?.act.do };
        });
        console.error(JSON.stringify({ seed, lineup, minute: state.tick / 600, summary }));
      }
      for (const [i, seat] of seats.entries()) {
        if (state.tick % 3000 === 0) seat.cash.push(Math.round(state.accounts[i].cash / 100));
        // Time the full beam separately on sampled real positions. Its answer never reaches the match.
        if (state.result || lineup[i] !== 'a') continue;
        const mind = structuredClone(state.corps[i].mind) as ColonyMind;
        const view = viewFor(state, i);
        const s = colonySurvey(view, mind);
        if (!s) continue;
        const facts = read(view, mind, s.ship, s, (colony.clock.ends - state.tick) / 10);
        const thread = process.threadCpuUsage?.();
        const before = performance.now();
        plan(model(facts), mind.colony.pace);
        plans.push(performance.now() - before);
        if (thread) {
          const { user, system } = process.threadCpuUsage(thread);
          cpu.push((user + system) / 1000);
        }
      }
    }
    assert.equal(state.tick, colony.clock.ends);
    assert.equal(state.result?.reason, 'cash');
    const most = Math.max(...seats.map((_, i) => state.accounts[i].cash));
    assert.deepEqual(state.result.winners, seats.flatMap((_, i) => state.accounts[i].cash === most ? [i] : []));
    const companies = seats.map((seat, i) => {
      const { boarded, delivered, dead, fares, health, happiness } = colony.people.tallies[i];
      const { earned, paid } = dealingsOf(state, colony, i);
      return { ...seat, boarded, delivered, dead, fares, health, happiness, earned, paid, final: state.accounts[i].cash };
    });
    const report = { seed, lineup, minutes: state.tick / 600, winners: state.result.winners, companies,
      initial, final: money(), audits, stepMs: times(steps), planMs: times(plans), planCpuMs: times(cpu) };
    console.log(JSON.stringify(report));
    if (!process.argv.includes('--extend') || colony.clock.extended.length) break;
    assert(perform(state, 0, { type: 'extend' }).ok);
    assert.equal(colony.clock.ends, state.tick + 20 * 600);
    assert.equal(money(), initial);
  }
}

for (const minutes of range(option('minutes', '40')))
  for (const seed of range(option('seeds', '3')))
    for (const lineup of option('lineups', 'aaaa').split(',')) play({ minutes: minutes as Job['minutes'], seed, lineup });
