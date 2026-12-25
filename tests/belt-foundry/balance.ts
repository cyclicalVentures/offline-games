/**
 * Plays many matches between rivals and sums them up.
 *
 *   npx tsx tests/belt-foundry/balance.ts --seeds 1-32 --seats 5 --minutes 75
 *
 * `--rotate` gives every seat every style in turn. `--jobs` sets how many matches
 * run at once and `--json file` keeps every report.
 */
import { writeFileSync } from 'node:fs';
import { STYLE_NAMES } from '../../src/games/belt-foundry/core/bots/styles';
import type { Skill } from '../../src/games/belt-foundry/shared';
import { clock, type MatchReport } from './matches';
import { playAll } from './pool';

const option = (name: string, fallback: string) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? fallback : process.argv[i + 1];
};
const seeds = option('seeds', '1-8')
  .split(',')
  .flatMap((range) => {
    const [from, to = from] = range.split('-').map(Number);
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });
const seats = Number(option('seats', '1'));
const minutes = Number(option('minutes', '60'));
const skill = option('skill', 'normal') as Skill;
const rotate = process.argv.includes('--rotate');

function line(r: MatchReport): string {
  const best = r.corps.map((c) => c.project.map((t) => (t === null ? '.' : 'X')).join('')).join(' ');
  const end = r.winners.length
    ? `won by ${r.winners.map((w) => w + 1).join(' and ')} at ${clock(r.tick)}`
    : `open at ${clock(r.tick)}`;
  const still = r.stalls.map(
    (s) =>
      `\n    ${s.kind} stall, rival ${s.seat + 1}, ${clock(s.from)} for ${clock(s.to - s.from)}: ${s.what}`,
  );
  const wrong = r.audit.map((p) => '\n    AUDIT ' + p);
  return `seed ${String(r.seed).padStart(3)}: ${end.padEnd(22)} ${best}  ${r.trades} units traded, ${r.mean.toFixed(2)} ms a tick${still.join('')}${wrong.join('')}`;
}

const started = performance.now();
const reports = await playAll(
  { seeds, seats, skill, minutes, rotate, jobs: Number(option('jobs', '4')) },
  (r) => console.log(line(r)),
);
const file = option('json', '');
if (file) writeFileSync(file, JSON.stringify(reports));

const times = reports.map((r) => (r.winners.length ? r.tick : Infinity)).sort((a, b) => a - b);
const at = (share: number) => times[Math.min(times.length - 1, Math.floor(times.length * share))];
const show = (t: number) => (t === Infinity ? 'open' : clock(t));
const share = (limit: number) =>
  Math.round((100 * times.filter((t) => t <= limit * 600).length) / times.length) + '%';
const count = (kind: string) =>
  reports.reduce((sum, r) => sum + r.stalls.filter((s) => s.kind === kind).length, 0);
const wins = Array.from({ length: seats }, (_, i) => reports.filter((r) => r.winners.includes(i)).length);
/** Where the true share lies nineteen times out of twenty, after `won` of `played`. */
function likely(won: number, played: number): string {
  const z = 1.96,
    p = won / played,
    room = 1 + (z * z) / played;
  const middle = (p + (z * z) / (2 * played)) / room;
  const off = (z / room) * Math.sqrt((p * (1 - p)) / played + (z * z) / (4 * played * played));
  return `${Math.round(100 * (middle - off))} to ${Math.round(100 * (middle + off))}%`;
}
const styles = STYLE_NAMES.map((style) => {
  const played = reports.flatMap((r) =>
    r.corps.flatMap((c, i) => (c.style === style ? [{ c, won: r.winners.includes(i) }] : [])),
  );
  if (!played.length) return '';
  const won = played.filter((m) => m.won).length;
  const mean = (read: (m: (typeof played)[number]) => number) =>
    played.reduce((sum, m) => sum + read(m), 0) / played.length;
  const done = mean((m) => m.c.project.filter((t) => t !== null).length).toFixed(1);
  const trade = `${mean((m) => m.c.bought).toFixed(0)} bought, ${mean((m) => m.c.sold).toFixed(0)} sold`;
  return `  ${style.padEnd(11)} won ${String(won).padStart(2)} of ${played.length} (${likely(won, played.length)}), ${done} of 3 project modules, ${trade}`;
}).filter(Boolean);
console.log(`
${reports.length} matches, ${seats} rivals, ${skill}, ${((performance.now() - started) / 1000).toFixed(0)} s
finish: quarter ${show(at(0.25))}, half ${show(at(0.5))}, three quarters ${show(at(0.75))}; done by 45 min ${share(45)}, by 60 min ${share(60)}
wins by seat: ${wins.join(' ')}
wins by style:
${styles.join('\n')}
stalls: ${count('simulation')} simulation, ${count('policy')} policy; audit problems: ${reports.reduce((n, r) => n + r.audit.length, 0)}
work: ${(reports.reduce((n, r) => n + r.mean, 0) / reports.length).toFixed(2)} ms a tick, worst single tick ${Math.max(...reports.map((r) => r.worst)).toFixed(0)} ms`);
