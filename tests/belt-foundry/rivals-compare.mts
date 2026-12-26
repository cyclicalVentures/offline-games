/**
 * Compares two files of results pair by pair: the same seeds, seats and ships before and after a change.
 *
 *   npx tsx tests/belt-foundry/rivals-compare.mts tests/belt-foundry/lab/baseline/duels.jsonl.gz /tmp/after/duels.jsonl
 *   npx tsx tests/belt-foundry/rivals-compare.mts before/matches.jsonl.gz after/matches.jsonl
 *   npx tsx tests/belt-foundry/rivals-compare.mts matches.jsonl.gz matches.jsonl.gz --as Hrrr=HNNN,rr=Nr
 *
 * `--as` compares other seats on the same maps, for trying a new rival against today's. Play the second file with
 * `--out` into a new, empty file: what is in a file is never played again, whatever has changed in the game since.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { DuelReport } from './lab/duel';
import { interval, option, table } from './lab/pool';
import type { RaceReport } from './lab/race';

interface Line<J, A> {
  job: J;
  answer: A;
}
type Duel = Line<{ set: string; group?: string; a: string; b: string; seed: number; swap: boolean; seats?: boolean }, DuelReport>;
type Match = Line<{ seed: number; lineup: string }, RaceReport>;
const read = (file: string) => {
  const bytes = readFileSync(file);
  const text = (file.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString();
  return text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Duel | Match);
};
const [before, after] = process.argv.slice(2, 4).map(read);
const as = new Map(option('as', '').split(',').filter(Boolean).map((p) => p.split('=') as [string, string]));
const isMatch = (l: Duel | Match): l is Match => 'lineup' in l.job;
const show = (groups: number[][], scale = 1, digits = 0) => {
  const { mean, low, high } = interval(groups);
  const f = (x: number) => (x > 0 ? '+' : '') + (x * scale).toFixed(digits);
  return `${f(mean)} (${f(low)} to ${f(high)})`;
};
const bySeed = <T,>(list: readonly T[], seed: (x: T) => number, read: (x: T) => number) => {
  const groups = new Map<number, number[]>();
  for (const x of list) groups.set(seed(x), [...(groups.get(seed(x)) ?? []), read(x)]);
  return [...groups.values()];
};

if (isMatch(before[0])) {
  const next = new Map((after as Match[]).map((l) => [l.job.lineup + ' ' + l.job.seed, l.answer]));
  const rows: (string | number)[][] = [];
  for (const old of new Set((before as Match[]).map((l) => l.job.lineup))) {
    const other = as.get(old) ?? (as.size ? null : old);
    if (!other) continue;
    const pairs = (before as Match[]).flatMap((l) => {
      const b = next.get(other + ' ' + l.job.seed);
      return l.job.lineup === old && b ? [{ seed: l.job.seed, a: l.answer, b }] : [];
    });
    if (!pairs.length) continue;
    // Rivals only, whichever kind. Scripted players are the same on both sides.
    const rival = (r: RaceReport, f: (e: RaceReport['each'][0], won: boolean) => number) => {
      const list = r.each.flatMap((e, i) => (/[rNGO]/.test(r.lineup[i]) ? [f(e, r.winners.includes(i))] : []));
      return list.reduce((x, y) => x + y, 0) / list.length;
    };
    const diff = (f: (r: RaceReport) => number) => bySeed(pairs, (p) => p.seed, (p) => f(p.b) - f(p.a));
    rows.push([
      old === other ? old : `${old} to ${other}`,
      pairs.length,
      pairs.filter((p) => p.a.tick === p.b.tick && String(p.a.winners) === String(p.b.winners)).length,
      show(diff((r) => r.tick / 600), 1, 1),
      show(diff((r) => rival(r, (e) => e.value))),
      show(diff((r) => rival(r, (e) => e.silenced)), 1, 2),
      show(diff((r) => r.stalls.length), 1, 2),
      show(diff((r) => r.shots)),
      pairs.reduce((n, p) => n + p.b.audit.length, 0),
    ]);
  }
  table(['Seats', 'Pairs', 'Played exactly the same', 'Length, minutes', 'Value a rival lost', 'Times a rival was silenced', 'Standstills', 'Shots', 'Audit after'], rows);
} else {
  const key = ({ job }: Duel) => JSON.stringify([job.group ?? job.set, job.a, job.b, job.seed, job.swap, !!job.seats]);
  const next = new Map((after as Duel[]).map((l) => [key(l), l.answer]));
  const points = (r: DuelReport) => (r.winner === 'a' ? 1 : r.winner === 'b' ? 0 : 0.5);
  const less = (r: DuelReport) => (Math.abs(r.sides[0].value - r.sides[1].value) < 25 ? 0.5 : r.sides[0].value < r.sides[1].value ? 1 : 0);
  const rows: (string | number)[][] = [];
  const lines = new Map<string, { seed: number; a: DuelReport; b: DuelReport }[]>();
  for (const l of before as Duel[]) {
    const b = next.get(key(l));
    const name = `${l.job.group ?? l.job.set} | ${l.job.a} : ${l.job.b}`;
    if (b) lines.set(name, [...(lines.get(name) ?? []), { seed: l.job.seed, a: l.answer, b }]);
  }
  for (const [name, pairs] of lines) {
    const share = (f: (r: DuelReport) => number, side: 'a' | 'b') => Math.round((100 * pairs.reduce((n, p) => n + f(p[side]), 0)) / pairs.length) + '%';
    rows.push([name, pairs.length, pairs.filter((p) => JSON.stringify(p.a) === JSON.stringify(p.b)).length, share(points, 'a'), share(points, 'b'), show(bySeed(pairs, (p) => p.seed, (p) => points(p.b) - points(p.a)), 100), show(bySeed(pairs, (p) => p.seed, (p) => less(p.b) - less(p.a)), 100)]);
  }
  table(['Ship', 'First : second', 'Duels', 'Exactly the same', 'Share for the first before', 'After', 'Difference, points', 'Difference in who lost less, points'], rows);
}
