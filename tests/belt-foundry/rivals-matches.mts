/**
 * Whole matches with today's rivals and with scripted players that plan for combat. Changes nothing in the game.
 *
 *   npx tsx tests/belt-foundry/rivals-matches.mts --lineups rr --seeds 801-816
 *   npx tsx tests/belt-foundry/rivals-matches.mts --lineups Hrrr,Brrr,Errr --seeds 701-708
 *
 * One letter for each seat: r today's rival, H raider with heavy cannons, B heavy beams and shields, E early rush with
 * light cannons, P a rival without guns that never fights, N today's rival with its ship
 * arranged anew, G the same with heavy cannons, O the same test rival
 * without arranging anything as a control. Who has
 * which seat goes round with the seed. Every match is kept in the file `--out`.
 */
import { fileURLToPath } from 'node:url';
import { race, type RaceJob, type RaceReport } from './lab/race';
import { interval, option, range, runAll, table, work } from './lab/pool';
import { clock } from './matches';

if (process.argv[2] === 'work') await work(race);
else {
  const seeds = range(option('seeds', '801-816'));
  const lineups = option('lineups', 'rr').split(',');
  const jobs = seeds.flatMap((seed) => lineups.map((lineup): RaceJob => ({ seed, lineup })));
  const answers = await runAll<RaceJob, RaceReport>(fileURLToPath(import.meta.url), jobs, option('out', '/tmp/lab/rivals/matches.jsonl'), { at: Number(option('jobs', '2')) });
  const middle = (list: number[], share = 0.5) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))];
  const percent = (x: number) => Math.round(100 * x) + '%';
  const length: (string | number)[][] = [],
    seats: (string | number)[][] = [],
    fights: (string | number)[][] = [];
  const NAMES: Record<string, string> = { r: 'rival', H: 'raider', B: 'beams', E: 'rush', P: 'never fights', N: 'new arrangement', G: 'new, heavy guns', O: 'control' };
  for (const lineup of lineups) {
    const all = seeds.map((seed) => answers.get(JSON.stringify({ seed, lineup }))!);
    const times = all.map((r) => (r.winners.length ? r.tick : Infinity));
    const show = (t: number) => (Number.isFinite(t) ? clock(t) : 'open');
    length.push([lineup, all.length, `${show(middle(times, 0))}, ${show(middle(times))}, ${show(middle(times, 1))}`, percent(times.filter((t) => t >= 18000 && t <= 27000).length / all.length), [...lineup].map((_, i) => all.filter((r) => r.winners.includes(i)).length).join(', '), percent(all.filter((r) => r.shots).length / all.length), Math.round(all.reduce((n, r) => n + r.shots, 0) / all.length), all.reduce((n, r) => n + r.stalls.length, 0), `${(all.reduce((n, r) => n + r.mean, 0) / all.length).toFixed(2)}, ${middle(all.map((r) => r.p95)).toFixed(1)}, ${middle(all.map((r) => r.p99)).toFixed(1)}, ${Math.max(...all.map((r) => r.worst)).toFixed(0)}`, all.reduce((n, r) => n + r.audit.length, 0)]);
    for (const kind of new Set(lineup)) {
      const list = all.flatMap((r) => r.each.flatMap((e, i) => (r.lineup[i] === kind ? [{ ...e, won: r.winners.includes(i) ? 1 : 0, corp: r.corps[i] }] : [])));
      const groups = all.map((r) => r.each.flatMap((_, i) => (r.lineup[i] === kind ? [r.winners.includes(i) ? 1 : 0] : [])));
      const avg = (read: (e: (typeof list)[0]) => number, digits = 1) => (list.reduce((n, e) => n + read(e), 0) / list.length).toFixed(digits);
      const { mean, low, high } = interval(groups);
      const first = list.map((e) => e.firstGun ?? Infinity);
      const back = list.flatMap((e) => e.back);
      const came = back.filter((t) => t >= 0);
      seats.push([lineup, NAMES[kind], `${percent(mean)} (${percent(low)} to ${percent(high)})`, avg((e) => e.destroyed), avg((e) => e.value, 0), avg((e) => e.silenced), back.length ? `${came.length} of ${back.length}, ${came.length ? clock(middle(came)) : '–'}` : '–', percent(Number(avg((e) => e.open, 4))), avg((e) => e.steel, 0), avg((e) => e.reliefs, 2), percent(Number(avg((e) => e.crippled, 4))), percent(Number(avg((e) => e.second, 4))), percent(list.filter((e) => e.corp.guards).length / list.length), show(middle(first)), avg((e) => e.guns, 0), avg((e) => e.project), avg((e) => e.raids)]);
    }
    const picked = all.flatMap((r) => r.fights);
    for (const why of ['ore', 'lead', 'answer']) {
      const list = picked.filter((f) => f.why === why);
      if (!list.length) continue;
      const sum = (read: (f: (typeof list)[0]) => number) => list.reduce((n, f) => n + read(f), 0);
      const real = list.filter((f) => f.armed);
      fights.push([lineup, why, list.length, (list.length / all.length).toFixed(1), percent(sum((f) => (f.second ? 1 : 0)) / list.length), percent(sum((f) => (f.shots ? 1 : 0)) / list.length), (sum((f) => f.seconds) / list.length).toFixed(0), `${(sum((f) => f.lost) / list.length).toFixed(0)} : ${(sum((f) => f.theirs) / list.length).toFixed(0)}`, `${real.filter((f) => f.silenced).length} of ${real.length}`]);
    }
  }
  // What holds the next step back, over all of today's rivals, in the order they build.
  const waits: (string | number)[][] = [];
  const own = lineups.flatMap((lineup) => jobs.filter((j) => j.lineup === lineup).flatMap((j) => { const r = answers.get(JSON.stringify(j))!; return r.each.filter((_, i) => r.lineup[i] === 'r'); }));
  const names = [...new Set(own.flatMap((e) => Object.keys(e.waits)))];
  const totals = names.map((name) => {
    const sum = { ore: 0, machines: 0, room: 0, motion: 0, place: 0 };
    for (const e of own) for (const k of Object.keys(sum) as (keyof typeof sum)[]) sum[k] += e.waits[name]?.[k] ?? 0;
    return { name, sum, all: Object.values(sum).reduce((a, b) => a + b, 0) };
  });
  for (const { name, sum, all } of [...totals, { name: 'all together', sum: totals.reduce((a, t) => ({ ore: a.ore + t.sum.ore, machines: a.machines + t.sum.machines, room: a.room + t.sum.room, motion: a.motion + t.sum.motion, place: a.place + t.sum.place }), { ore: 0, machines: 0, room: 0, motion: 0, place: 0 }), all: totals.reduce((n, t) => n + t.all, 0) }])
    if (all) waits.push([name, clock((all * 200) / own.length), ...[sum.ore, sum.machines, sum.room, sum.motion, sum.place].map((n) => percent(n / all))]);
  table(['Seats', 'Matches', 'Shortest, half, longest', '30 to 45 min', 'Wins by seat', 'With shots', 'Shots a match', 'Standstills', 'ms a tick: mean, 95%, 99%, worst', 'Audit'], length);
  console.log('');
  table(['Seats', 'Who', 'Won a match (95%)', 'Modules shot away', 'Their value', 'Times silenced', 'Could shoot again, half within', 'In the open', 'Steel aboard', 'New ships sent', 'Time without a ship that flies', 'Time with a second ship', 'Built one', 'First gun, half by', 'Most gun value', 'Project modules at the end', 'Raids'], seats);
  console.log('');
  table(['Seats', 'Why a rival attacked', 'Fights', 'A match', 'With second ship', 'With a shot', 'Seconds', 'Value lost, own : theirs', 'Silenced somebody armed'], fights);
  console.log('');
  table(['Next step', 'Waited for, on average a match', 'Ore', 'Machines', 'Room aboard', 'Ship under way', 'Bots building or place taken'], waits);
}
