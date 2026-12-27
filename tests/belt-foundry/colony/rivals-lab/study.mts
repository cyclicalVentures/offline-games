/**
 * Plays timed matches side by side in a few processes and prints what each kind of rival ended with.
 *
 *   npx tsx tests/belt-foundry/colony/rivals-lab/study.mts --lineups as,sa --seeds 1-4 --minutes 30 --out /tmp/a.jsonl
 */
import { fileURLToPath } from 'node:url';
import { interval, option, range, runAll, table, work } from '../../lab/pool';
import { play, type Job, type Report } from './play';

if (process.argv[2] === 'work') await work<Job, Report>((job) => play(job));
else {
  const until = Number(option('until', '0'));
  const jobs: Job[] = option('minutes', '40').split(',').flatMap((m) => range(option('seeds', '1-3')).flatMap((seed) => option('lineups', 'as,sa').split(',').map((lineup) => ({ seed, lineup, minutes: Number(m) as Job['minutes'], ...(until && { until }) }))));
  const out = option('out', '/tmp/colony-ai-lab/run-' + process.pid + '.jsonl');
  const answers = await runAll<Job, Report>(fileURLToPath(import.meta.url), jobs, out, { at: Number(option('jobs', '3')) });
  const rows: (string | number)[][] = [];
  const all = new Map<string, number[][]>();
  for (const job of jobs) {
    const r = answers.get(JSON.stringify(job))!;
    r.seats.forEach((s, i) => {
      const key = `${job.minutes} min ${job.lineup} ${s.kind}`;
      const groups = all.get(key) ?? all.set(key, []).get(key)!;
      groups.push([s.cash]);
      rows.push([job.minutes, job.seed, job.lineup, i + s.kind, s.cash, s.curve.join(' '), s.parts, s.orders, Object.entries(s.refused).map(([k, n]) => k + ':' + n).join(' '), Object.entries(s.jobs).map(([k, n]) => k + ':' + n).join(' '), s.chosen.join('+'), `${s.people.delivered}/${s.people.boarded} (${s.people.dead} dead) ${s.people.fares}`, `${s.trade.earned}-${s.trade.paid}`, s.think.join('/')]);
    });
    if (r.audit.length) console.log('AUDIT', JSON.stringify(job), r.audit);
  }
  if (!process.argv.includes('--brief')) table(['min', 'seed', 'lineup', 'seat', 'cash', 'every 5 min', 'parts', 'orders', 'refused', 'looks by job', 'steps', 'people', 'trade', 'ms avg/p95/p99/max'], rows);
  table(['who', 'n', 'mean cash', '95%'], [...all].map(([k, g]) => { const { mean, low, high } = interval(g); return [k, g.length, Math.round(mean), `${Math.round(low)} to ${Math.round(high)}`]; }));
}
