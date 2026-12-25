/** Sample whole rivals-only games without changing their state or decisions.
 * Example: tsx scripts/belt-foundry-watch.ts 1 7 61 81 [--no-trade] */
import assert from 'node:assert/strict';
import { clock, playMatch } from '../tests/belt-foundry/matches';
const noTrade = process.argv.includes('--no-trade');
const seeds = process.argv
  .slice(2)
  .filter((s) => !s.startsWith('--'))
  .map(Number);
assert(seeds.length && seeds.every(Number.isSafeInteger), 'Specify one or more integer seeds');
const duty = { post: 0, walkingToPost: 0, carrying: 0, otherWork: 0, idle: 0 };
let total = 0;
for (const seed of seeds) {
  const shots = new Map<number, string>(),
    shooters = new Set<number>(),
    ordered = new Set<number>();
  let first: number | null = null,
    peak = 0,
    reliefs = 0;
  const match = playMatch({
    seed,
    noTrade,
    seats: 3,
    minutes: 75,
    meddle(state) {
      for (const shot of state.shots) {
        first ??= shot.fired;
        shooters.add(shot.owner);
        shots.set(shot.id, shot.result);
      }
      if (state.tick % 10) return;
      for (const h of state.hulls) if (h.route[0]?.kind === 'attack') ordered.add(h.owner);
      reliefs = state.corps.reduce((n, c) => n + c.reliefs, 0);
      for (const c of state.corps) {
        peak = Math.max(
          peak,
          state.hulls.filter((h) => h.owner === c.seat && h.parts.some((p) => p.type === 'command')).length,
        );
        for (const b of c.bots) {
          total++;
          if (b.job?.task === 'operate') duty[b.job.step === 'working' ? 'post' : 'walkingToPost']++;
          else if (b.packet || (b.good !== null && b.n > 0)) duty.carrying++;
          else if (b.job) duty.otherWork++;
          else duty.idle++;
        }
      }
    },
  });
  const sum = (field: 'bought' | 'sold' | 'lost') => match.corps.reduce((n, c) => n + c[field], 0);
  const results: Record<string, number> = {};
  for (const s of shots.values()) results[s] = (results[s] || 0) + 1;
  console.log(
    JSON.stringify({
      seed,
      noTrade,
      time: clock(match.tick),
      tick: match.tick,
      winners: match.winners,
      ordersBy: [...ordered],
      shooters: [...shooters],
      first: first === null ? null : clock(first),
      shots: shots.size,
      results,
      peak,
      reliefs,
      bought: sum('bought'),
      sold: sum('sold'),
      lost: sum('lost'),
      stalls: match.stalls,
      audit: match.audit,
    }),
  );
  assert.deepEqual(match.audit, []);
  assert(match.winners.length, 'Open match');
  if (noTrade) assert.equal(sum('bought') + sum('sold'), 0);
}
console.log(
  'Bot observations sampled each second',
  total,
  Object.fromEntries(Object.entries(duty).map(([k, n]) => [k, ((100 * n) / total).toFixed(1) + '%'])),
);
