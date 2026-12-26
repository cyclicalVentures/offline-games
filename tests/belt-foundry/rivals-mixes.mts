/**
 * What to put on a ship: everybody against everybody, for the same money or for the same space. Changes nothing in the game.
 *
 *   npx tsx tests/belt-foundry/rivals-mixes.mts --groups money1400,money2700,space --seeds 1-6 [--ways best|today]
 *
 * All ships of a group have the same hull, bots, reactors and stock. Both sides are led the same way.
 */
import { fileURLToPath } from 'node:url';
import { better, today } from './lab/captains';
import { duel, type DuelReport } from './lab/duel';
import { named, outfit, worth, type Mix } from './lab/mixes';
import { interval, option, range, runAll, table, work } from './lab/pool';
import { def } from './lab/ships';

const GROUPS: Record<string, Mix[]> = {
  money1400: [
    { cannon: 4 },
    { cannon: 3, wedge: 15 },
    { cannon: 3, shield: 1, wedge: 9 },
    { cannon: 3, interceptor: 1, wedge: 8 },
    { cannon: 2, heavyShield: 1, wedge: 8 },
    { heavyCannon: 1, shield: 1, interceptor: 1 },
    { heavyCannon: 1, shield: 1, wedge: 10 },
    { beam: 4, wedge: 7 },
    { beam: 3, shield: 2, wedge: 4 },
    { heavyBeam: 1, heavyShield: 1, wedge: 5 },
    { heavyBeam: 1, shield: 1, interceptor: 1, wedge: 10 },
  ],
  money2700: [
    { cannon: 8 },
    { cannon: 6, heavyShield: 1, wedge: 7 },
    { heavyCannon: 2, heavyShield: 1, wedge: 9 },
    { heavyCannon: 2, shield: 1, interceptor: 1, wedge: 15 },
    { heavyBeam: 2, heavyShield: 1, interceptor: 2, wedge: 10 },
    { heavyBeam: 3, wedge: 21 },
    { cannon: 4, heavyBeam: 1, heavyShield: 1, wedge: 5 },
    { beam: 6, heavyShield: 1, wedge: 13 },
  ],
  // Four rows of guns, the same shield and as much armour as hangs in front of them, whatever it costs.
  space: [
    { cannon: 4, heavyShield: 1, wedge: 13 },
    { heavyCannon: 2, heavyShield: 1, wedge: 13 },
    { beam: 4, heavyShield: 1, wedge: 13 },
    { heavyBeam: 2, heavyShield: 1, wedge: 13 },
    { cannon: 2, heavyCannon: 1, heavyShield: 1, wedge: 13 },
    { cannon: 2, heavyBeam: 1, heavyShield: 1, wedge: 13 },
  ],
};
interface Job {
  group: string;
  a: number;
  b: number;
  seed: number;
  swap: boolean;
  ways: 'today' | 'best';
}
const lead = { today, best: better({ ready: true, aim: 'soonest', off: 'forecast' }) };
if (process.argv[2] === 'work')
  await work<Job, DuelReport>(({ group, a, b, ways, ...rest }) => duel({ ...rest, a: { modules: outfit('big', GROUPS[group][a])!, captain: lead[ways] }, b: { modules: outfit('big', GROUPS[group][b])!, captain: lead[ways] } }));
else {
  const groups = option('groups', Object.keys(GROUPS).join()).split(',');
  const seeds = range(option('seeds', '1-6'));
  const ways = option('ways', 'best') as Job['ways'];
  for (const g of groups) GROUPS[g].forEach((m) => outfit('big', m) ?? console.log('Does not fit:', named(m)));
  const jobs = groups.flatMap((group) => GROUPS[group].flatMap((_, a) => GROUPS[group].flatMap((__, b) => (b > a ? seeds.flatMap((seed) => [false, true].map((swap): Job => ({ group, a, b, seed, swap, ways }))) : []))));
  if (process.argv.includes('--count')) console.log(jobs.length, 'duels');
  else {
    const answers = await runAll<Job, DuelReport>(fileURLToPath(import.meta.url), jobs, option('out', '/tmp/lab/rivals/mixes.jsonl'), { at: Number(option('jobs', '2')) });
    const percent = (x: number) => Math.round(100 * x) + '%';
    for (const group of groups) {
      const mixes = GROUPS[group];
      const share = (i: number, j: number) => jobs.filter((x) => x.group === group && ((x.a === i && x.b === j) || (x.a === j && x.b === i))).map((x) => ({ seed: x.seed, r: answers.get(JSON.stringify(x))!, first: x.a === i })).map(({ seed, r, first }) => ({ seed, points: r.winner === 'none' ? 0.5 : (r.winner === 'a') === first ? 1 : 0, lost: r.sides[first ? 0 : 1].value, theirs: r.sides[first ? 1 : 0].value, none: r.winner === 'none' }));
      const rows = mixes.map((mix, i) => {
        const all = mixes.flatMap((_, j) => (i === j ? [] : share(i, j)));
        const { mean, low, high } = interval(seeds.map((s) => all.filter((x) => x.seed === s).map((x) => x.points)));
        const avg = (read: (x: (typeof all)[0]) => number) => all.reduce((n, x) => n + read(x), 0) / all.length;
        const posts = Object.entries(mix).reduce((n, [t, k]) => n + (def(t as keyof Mix).posts?.length ?? 0) * k!, 0);
        return { mean, cells: [String.fromCharCode(65 + i), named(mix), Math.round(worth(mix)), posts, `${percent(mean)} (${percent(low)} to ${percent(high)})`, `${avg((x) => x.lost).toFixed(0)} : ${avg((x) => x.theirs).toFixed(0)}`, percent(avg((x) => (x.none ? 1 : 0))), ...mixes.map((_, j) => (i === j ? '–' : percent(share(i, j).reduce((n, x) => n + x.points, 0) / share(i, j).length)))] };
      });
      console.log(`\n**${group}**, ${jobs.filter((j) => j.group === group).length} duels, led by ${ways}`);
      table(['', 'Mix', 'Value', 'Operators', 'Won of all (95%)', 'Value lost, own : theirs', 'Nobody', ...mixes.map((_, i) => 'vs ' + String.fromCharCode(65 + i))], rows.sort((x, y) => y.mean - x.mean).map((r) => r.cells));
    }
  }
}
