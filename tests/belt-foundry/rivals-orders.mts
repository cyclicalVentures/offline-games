/**
 * The same matches between present rivals that can give 10, 15, 20, 30 or any number of orders a minute. Changes nothing in the game.
 *
 *   npx tsx tests/belt-foundry/rivals-orders.mts --lineups nn,nnnn --seeds 10051-10056 --paces 0,30,20,15,10 --out ~/orders.jsonl
 */
import { fileURLToPath } from 'node:url';
import { race, type RaceJob, type RaceReport } from './lab/race';
import { option, range, runAll, table, work } from './lab/pool';
import { summary } from './lab/exposure';
import { clock } from './matches';

if (process.argv[2] === 'work') await work(race);
else {
  const seeds = range(option('seeds', '10051-10056'));
  const lineups = option('lineups', 'nn').split(',');
  const paces = option('paces', '0,30,20,15,10').split(',').map(Number);
  /** With `--spare 1` nobody aims at the seats with a `P`. */
  const spare = option('spare', '') ? { spare: true } : {};
  const job = (seed: number, lineup: string) => (pace: number): RaceJob => ({ seed, lineup, pace, ...spare });
  const jobs = seeds.flatMap((seed) => lineups.flatMap((lineup) => paces.map(job(seed, lineup))));
  const answers = await runAll<RaceJob, RaceReport>(fileURLToPath(import.meta.url), jobs, option('out', '/tmp/orders.jsonl'), { at: Number(option('jobs', '1')) });
  const middle = (list: number[], share = 0.5) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))] ?? 0;
  const percent = (x: number) => Math.round(100 * x) + '%';
  const given: (string | number)[][] = [],
    waits: (string | number)[][] = [],
    course: (string | number)[][] = [];
  for (const lineup of lineups)
    for (const pace of paces) {
      const all = seeds.map((seed) => answers.get(JSON.stringify(job(seed, lineup)(pace)))!);
      const seats = all.flatMap((r) => r.orders!.flatMap((o) => (o ? [{ o, minutes: r.tick / 600 }] : [])));
      const time = seats.reduce((n, s) => n + s.minutes, 0);
      const rate = (read: (o: (typeof seats)[0]['o']) => number) => (seats.reduce((n, s) => n + read(s.o), 0) / time).toFixed(2);
      const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
      const flat = seats.flatMap((s) => s.o.minutes);
      const kinds = ['setRecipe', 'setStorage'];
      const name = pace || 'any number';
      given.push([lineup, name, all.length, rate((o) => sum(o.by)), middle(flat), middle(flat, 0.9), Math.max(...flat), Math.max(...seats.map((s) => s.o.most)), ...kinds.map((k) => rate((o) => o.by[k] ?? 0)), rate((o) => sum(o.by) - kinds.reduce((n, k) => n + (o.by[k] ?? 0), 0)), rate((o) => o.vain.recipe), rate((o) => o.vain.filter), rate((o) => o.vain.way), rate((o) => sum(o.refused)), (seats.reduce((n, s) => n + s.o.ms, 0) / seats.reduce((n, s) => n + s.o.looks, 0)).toFixed(1)]);
      const add = (which: 'waited' | 'fight') => {
        const list = seats.map((s) => s.o[which]);
        const n = list.reduce((a, w) => a + w.given + w.dropped, 0);
        return [(n / time).toFixed(2), n ? percent(list.reduce((a, w) => a + w.dropped, 0) / n) : '–', n ? (list.reduce((a, w) => a + w.ticks, 0) / n / 10).toFixed(1) : '–', (Math.max(...list.map((w) => w.longest)) / 10).toFixed(0)];
      };
      waits.push([lineup, name, ...add('waited'), ...add('fight')]);
      const times = all.map((r) => (r.winners.length ? r.tick : Infinity));
      const show = (t: number) => (Number.isFinite(t) ? clock(t) : 'open');
      const open = summary(all.map((r) => r.exposure));
      const per = (read: (r: RaceReport) => number) => (all.reduce((n, r) => n + read(r), 0) / all.length).toFixed(1);
      course.push([lineup, name, `${show(middle(times, 0))}, ${show(middle(times))}, ${show(middle(times, 1))}`, times.filter((t) => t < 18000).length, times.filter((t) => t > 27000).length, all.reduce((n, r) => n + r.stalls.length, 0), per((r) => r.contacts.fights.length), per((r) => r.shots), per((r) => r.contacts.rooms.reduce((a, b) => a + b, 0)), `${open.neverOpen} of ${open.won}`, percent(open.lastOpen), all.reduce((n, r) => n + r.audit.length, 0)]);
    }
  table(['Seats', 'Orders a minute allowed', 'Matches', 'Given, a company and minute', 'Middle minute', 'Nine of ten below', 'Most in a minute', 'Most in one look', 'Recipes', 'Filters', 'All others', 'For nothing: recipe', 'filter', 'way', 'Turned down', 'ms a look'], given);
  console.log('');
  table(['Seats', 'Allowed', 'Orders that waited, a company and minute', 'not wanted any more', 'seconds on average', 'longest', 'In a fight or on the run, a company and minute', 'not wanted any more', 'seconds', 'longest'], waits);
  console.log('');
  table(['Seats', 'Allowed', 'Shortest, half, longest', 'Under 30', 'Over 45', 'Standstills', 'Fights a match', 'Shots', 'Rooms lost', 'Winner never open after its second part', 'Open for that share of the last part', 'Audit'], course);
}
