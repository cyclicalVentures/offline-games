/**
 * The same matches with one company that stays at home (A), one that stays at home and trades at the depot (B), and one
 * that does as it likes (C). The others play as always. Changes nothing in the game.
 *
 *   npx tsx tests/belt-foundry/rivals-supplies.mts --lineups rr,rrrr --seeds 12001-12008 --arms A,B,C --out /tmp/rivals-next/arms.jsonl
 *
 * Which seat is held to the arm goes round with the seed. Every match is kept in the file `--out`.
 */
import { fileURLToPath } from 'node:url';
import { RAW } from '../../src/games/belt-foundry/shared';
import { race, type RaceJob, type RaceReport } from './lab/race';
import { option, range, runAll, table, work } from './lab/pool';
import { SOURCES, type Arm, type Source } from './lab/supplies';
import { clock } from './matches';

if (process.argv[2] === 'work') await work(race);
else {
  const seeds = range(option('seeds', '12001-12008'));
  const lineups = option('lineups', 'rr').split(',');
  const arms = option('arms', 'A,B,C').split(',') as Arm[];
  const jobs = lineups.flatMap((lineup) => seeds.flatMap((seed) => arms.map((arm): RaceJob => ({ seed, lineup, arm }))));
  const answers = await runAll<RaceJob, RaceReport>(fileURLToPath(import.meta.url), jobs, option('out', '/tmp/rivals-next/arms.jsonl'), { at: 1 });
  const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const show = (t: number | undefined) => (t === undefined || !Number.isFinite(t) ? 'never' : clock(t));
  const percent = (n: number, of: number) => (of ? Math.round((100 * n) / of) + '%' : '–');
  const results: (string | number)[][] = [],
    ores: (string | number)[][] = [],
    first: (string | number)[][] = [];
  for (const lineup of lineups)
    for (const arm of arms) {
      const all = seeds.map((seed) => answers.get(JSON.stringify({ seed, lineup, arm }))!);
      const own = all.map((r) => ({ r, seat: r.tested!, s: r.supply!.seats[r.tested!], e: r.each[r.tested!] }));
      const at = (name: string) => show(middle(own.map(({ e }) => e.stages[name] ?? Infinity)));
      results.push([lineup, arm, all.length, own.filter(({ r, seat }) => r.winners.includes(seat)).length, show(middle(all.map((r) => (r.winners.length ? r.tick : Infinity)))), at('project 1'), at('project 2'), at('project 3'), `${middle(own.map(({ s }) => s.stellium))}`, own.filter(({ r }) => r.supply!.rare.some((x) => x.place === 'home')).length, all.reduce((n, r) => n + r.audit.length, 0)]);
      const sums = Object.fromEntries(SOURCES.map((k) => [k, own.reduce((n, { s }) => n + RAW.reduce((a, g) => a + s.project[g][k], 0), 0)])) as Record<Source, number>;
      const whole = Object.values(sums).reduce((a, b) => a + b, 0);
      ores.push([lineup, arm, Math.round(whole / own.length), ...SOURCES.map((k) => percent(sums[k], whole))]);
      for (const { r, seat, s } of own) {
        const [l] = s.lacks;
        const st = s.lacks.find((x) => x.good === 'stellium');
        const say = (x: typeof l | undefined) => (x ? `${x.good} ${x.n} at ${clock(x.from)} for ${x.step}, ${x.to === null ? 'never came' : `${clock(x.to - x.from)} later: ${Object.entries(x.by).map(([k, n]) => `${k} ${n}`).join(', ') || 'plan changed'}`}` : 'nothing');
        first.push([lineup, arm, r.seed, r.winners.includes(seat) ? 'won' : 'lost', show(r.tick), say(l), l === st ? 'the same' : say(st)]);
      }
    }
  table(['Seats', 'Arm', 'Matches', 'Won', 'Match over, half by', 'First module, half by', 'Second', 'Third', 'Most stellium it had, middle', 'Stellium drifted into a start', 'Audit'], results);
  console.log('');
  table(['Seats', 'Arm', 'Ore in its project', ...SOURCES], ores);
  console.log('');
  table(['Seats', 'Arm', 'Seed', 'Result', 'Over', 'First thing it lacked', 'Stellium'], first);
}
