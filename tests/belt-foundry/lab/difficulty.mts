/**
 * Serial, native matches. Each level starts at each home once, with the same
 * seed and the same economic and combat rules. Money is in cents.
 *   node --import tsx tests/belt-foundry/lab/difficulty.mts --mode colony --seed 3
 *   node --import tsx tests/belt-foundry/lab/difficulty.mts --mode warp --seed 10062
 * Use --rotations 0 for the first game alone. Neither clocks nor probes issue orders.
 */
import assert from 'node:assert/strict';
import { DIFFICULTIES, isGameMode, type GameMode } from '../../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { dealingsOf } from '../../../src/games/belt-foundry/core/colony/town';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import { decisionDue, PACE } from '../../../src/games/belt-foundry/core/rivals/purse';
import type { Mind } from '../../../src/games/belt-foundry/core/rivals';
import { progress } from '../../../src/games/belt-foundry/core/rivals/war';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import { option, range } from './pool';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
function timing(xs: number[]) {
  xs.sort((a, b) => a - b);
  const at = (p: number) => Number(xs[Math.ceil(xs.length * p) - 1]?.toFixed(3));
  return { n: xs.length, p50: at(0.5), p95: at(0.95), p99: at(0.99) };
}

function play(mode: GameMode, seed: number, rotation: number) {
  const players = DIFFICULTIES.map((_, i) => ({
    name: 'Rival ' + i, human: false, difficulty: DIFFICULTIES[(i + rotation) % DIFFICULTIES.length],
  }));
  const state = newMatch({ match: 'levels', seed, mode, minutes: 40, players });
  const money = () => sum(state.accounts.map((a) => a.cash));
  const initial = money();
  const steps: number[] = [];
  const capacity = PACE.room * PACE.each;
  const samples = players.map((_, i) => ({ start: state.accounts[i].cash, have: capacity, tick: 0, orders: 0, cpu: [] as number[], elapsed: [] as number[] }));
  const audit = () => {
    assert.deepEqual(problems(state), []);
    assert.deepEqual(tallyProblems(state), []);
    assert.equal(money(), initial + state.ledger.cashIn - state.ledger.cashOut);
    if (state.colony) assert.equal(money(), initial);
    assert(state.accounts.every((a) => a.cash >= 0 && a.stock.every((here) => here.every((n) => n >= 0))));
  };
  // A scheduled tick includes the entire host step, not just the AI. The two seats never coincide.
  while (!state.result && state.tick < 75 * 600) {
    const i = players.findIndex(({ difficulty }, seat) => decisionDue(state.tick + 1, seat, state.colony ? 'standard' : difficulty));
    const cpu = i >= 0 && process.threadCpuUsage?.();
    const before = performance.now();
    step(state);
    const elapsed = performance.now() - before;
    steps.push(elapsed);
    if (i >= 0) {
      const sample = samples[i];
      sample.elapsed.push(elapsed);
      if (cpu) {
        const { user, system } = process.threadCpuUsage(cpu);
        sample.cpu.push((user + system) / 1000);
      }
      const purse = (state.corps[i].mind as Mind | null)?.purse;
      if (purse?.tick === state.tick) {
        const spent = Math.min(capacity, sample.have + state.tick - sample.tick) - purse.have;
        assert(purse.have >= 0 && spent >= 0 && spent % PACE.each === 0);
        sample.orders += spent / PACE.each;
        sample.tick = state.tick;
        sample.have = purse.have;
        assert(sample.orders <= PACE.room + Math.floor(state.tick / PACE.each));
      }
    }
    if (state.tick % 600 === 0) audit();
    if (state.tick % 6000 === 0) console.error(mode, rotation, state.tick / 600, state.accounts.slice(0, 3).map((a) => a.cash));
  }
  audit();
  if (state.colony) assert.equal(state.result?.reason, 'cash');
  const view = viewFor(state, 0);
  const seats = samples.map(({ start, orders, cpu, elapsed }, i) => {
    const t = state.corps[i].tally!;
    const cash = state.accounts[i].cash;
    const people = state.colony?.people.tallies[i];
    const rooms = state.hulls.filter((h) => h.owner === i).reduce((n, h) => n + h.parts.length, 0);
    const { earned, paid } = state.colony ? dealingsOf(state, state.colony, i) : { earned: 0, paid: 0 };
    if (state.colony) assert.equal(cash, start + sum(t.earned) - sum(t.paid) + people!.fares);
    return {
      level: players[i].difficulty, seat: i, cash, rooms, mined: sum(t.gathered), made: sum(t.made),
      resaleMargin: sum(t.proceeds) - sum(t.basis), otherSpend: sum(t.paid) - sum(t.basis),
      exchangeSales: sum(t.earned) - earned, exchangeBuys: sum(t.paid) - paid, earned, paid, people,
      project: Number(progress(view.corps[i]).toFixed(3)), dealt: t.dealt, taken: t.taken, destroyed: t.destroyed,
      orders, apm: Number((orders * 600 / state.tick).toFixed(2)), hostTurnMs: timing(elapsed), hostTurnCpuMs: timing(cpu),
    };
  });
  console.log(JSON.stringify({ mode, seed, rotation, ticks: state.tick, result: state.result, initial, final: money(), seats, stepMs: timing(steps) }));
}

const mode = option('mode', 'colony');
assert(isGameMode(mode));
for (const rotation of range(option('rotations', '0-1'))) play(mode, Number(option('seed', mode === 'colony' ? '3' : '10062')), rotation);
