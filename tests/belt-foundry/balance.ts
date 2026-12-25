/**
 * Plays many matches between rivals and sums them up.
 *
 *   npx tsx tests/belt-foundry/balance.ts --seeds 1-24 --seats 2 --minutes 75
 *
 * `--jobs` sets how many matches run at once, `--brief` leaves out the line for
 * each match and `--json file` keeps every report.
 */
import { writeFileSync } from 'node:fs';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/growth';
import { clock, projectDone, type CorpReport, type MatchReport } from './matches';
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
const seats = Number(option('seats', '2'));
const minutes = Number(option('minutes', '75'));
const scale = Number(option('scale', '1'));
const noTrade = process.argv.includes('--no-trade');
const brief = process.argv.includes('--brief');
const percent = (n: number) => Math.round(100 * n) + '%';

function line(r: MatchReport): string {
  const end = r.winners.length ? `won by ${r.winners.map((w) => w + 1).join(' and ')} at ${clock(r.tick)}` : `open at ${clock(r.tick)}`;
  const steps = r.corps.map((c) => `${c.steps.filter((t) => t !== null).length}/${GROWTH.length}`).join(' ');
  const wars = r.corps.map((c) => c.wars.ore + c.wars.lead + c.wars.answer);
  return [
    `seed ${String(r.seed).padStart(3)}: ${end.padEnd(20)} steps ${steps}, fights ${wars.join(' ')}, ${r.shots} shots, modules lost ${r.corps.map((c) => c.lost).join(' ')}, second ships ${r.corps.map((c) => c.guards).join(' ')}, ${r.mean.toFixed(2)} ms a tick`,
    ...r.stalls.map((s) => `    rival ${s.seat + 1} stood still at ${clock(s.from)} for ${clock(s.to - s.from)}: ${s.what}`),
    ...r.audit.map((p) => '    AUDIT ' + p),
  ].join('\n');
}

const started = performance.now();
const reports = await playAll({ seeds, seats, minutes, scale, noTrade, jobs: Number(option('jobs', '4')) }, (r) => brief || console.log(line(r)));
const file = option('json', '');
if (file) writeFileSync(file, JSON.stringify(reports));

const corps = reports.flatMap((r) => r.corps);
const middle = (list: number[], share = 0.5) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
};
const show = (t: number) => (Number.isFinite(t) ? clock(t) : 'open');
const mean = (read: (c: CorpReport) => number) => corps.reduce((sum, c) => sum + read(c), 0) / corps.length;
const times = reports.map((r) => (r.winners.length ? r.tick : Infinity));
const within = (from: number, to: number) => percent(times.filter((t) => t >= from * 600 && t <= to * 600).length / times.length);
/** How far the last one was behind when somebody won, in steps of the plan. */
const behind = reports.filter((r) => r.winners.length).map((r) => GROWTH.length - Math.min(...r.corps.map((c) => c.steps.filter((t) => t !== null).length)));
console.log(`
${reports.length} matches, ${seats} rivals each${scale === 1 ? '' : ', project times ' + scale}${noTrade ? ', nobody trades' : ''}, ${((performance.now() - started) / 1000).toFixed(0)} s
length: shortest ${show(middle(times, 0))}, quarter ${show(middle(times, 0.25))}, half ${show(middle(times))}, three quarters ${show(middle(times, 0.75))}, longest ${show(middle(times, 1))}
from 30 to 45 minutes: ${within(30, 45)}, open: ${percent(times.filter((t) => t === Infinity).length / times.length)}
wins by seat: ${Array.from({ length: seats }, (_, i) => reports.filter((r) => r.winners.includes(i)).length).join(' ')}
steps the last one still had to do: ${behind.length ? middle(behind) : '-'} (half), project modules built by the losers: ${(reports.flatMap((r) => r.corps.filter((_, i) => !r.winners.includes(i))).reduce((n, c) => n + projectDone(c), 0) / Math.max(1, corps.length - reports.length)).toFixed(1)}
bots: ${percent(mean((c) => c.bots.posts))} at posts, ${percent(mean((c) => c.bots.carrying))} carrying, ${percent(mean((c) => c.bots.resting))} resting; fabricators busy ${percent(mean((c) => c.fabs))}
ship: ${percent(mean((c) => c.cutting))} cutting, ${percent(mean((c) => c.flying))} flying; modules without energy ${percent(mean((c) => c.empty))}
trade: ${mean((c) => c.bought).toFixed(0)} bought, ${mean((c) => c.sold).toFixed(0)} sold a company; ${mean((c) => c.lost).toFixed(1)} modules lost
steps: ${GROWTH.map(({ name }, i) => `${name} ${show(middle(corps.map((c) => c.steps[i] ?? Infinity)))}`).join(', ')}
fights picked: ${corps.reduce((n, c) => n + c.wars.ore, 0)} over ore, ${corps.reduce((n, c) => n + c.wars.lead, 0)} to stop a leader, ${corps.reduce((n, c) => n + c.wars.answer, 0)} in answer; matches with shots: ${percent(reports.filter((r) => r.shots).length / reports.length)}
second ships: ${percent(corps.filter((c) => c.guards).length / corps.length)} of companies; most loose piles ${Math.max(...reports.map((r) => r.piles))}
stood still: ${reports.reduce((n, r) => n + r.stalls.length, 0)} times; audit problems: ${reports.reduce((n, r) => n + r.audit.length, 0)}
work: ${(reports.reduce((n, r) => n + r.mean, 0) / reports.length).toFixed(2)} ms a tick, slowest tick ${Math.max(...reports.map((r) => r.worst)).toFixed(0)} ms`);
