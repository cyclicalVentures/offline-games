/**
 * How rivals fight: the same parts arranged in two ways, times two ways to lead the fight. Changes nothing in the game.
 *
 *   npx tsx tests/belt-foundry/rivals-duels.mts --sets light,heavy,second --seeds 1-24
 *   npx tsx tests/belt-foundry/rivals-duels.mts --sets light --pairs 'new+list:now+today' --seeds 1-8
 *
 *   npx tsx tests/belt-foundry/rivals-duels.mts --sets any --pairs 'light/now+firm:heavy/new+firm'
 *
 * A pair is `layout+way:layout+way`, and a ship of another set has its name in front. One process unless `--jobs` says otherwise, each duel is kept in the file `--out`,
 * and a second run goes on where the first one stopped.
 */
import { fileURLToPath } from 'node:url';
import type { Placed } from '../../src/games/belt-foundry/shared';
import { TUNING } from '../../src/games/belt-foundry/core/rivals/foresee';
import { better, limited, present, today, type Ways } from './lab/captains';
import { dice, duel, type Captain, type DuelReport } from './lab/duel';
import { interval, option, range, runAll, table, work } from './lab/pool';
import { MAIN, MAIN_BOW, MAIN_HEAVY, MAIN_HEAVY_BOW, MAIN_HEAVY_NEW, MAIN_NEW, WARDEN, WARDEN_BOW, WARDEN_NEW } from './lab/ships';
import { onPaper, shuffle } from './lab/shuffle';

const SETS: Record<string, Record<string, Placed[]>> = {
  // `bow` was the first try at a new arrangement.
  light: { now: MAIN, new: MAIN_NEW, bow: MAIN_BOW },
  heavy: { now: MAIN_HEAVY, new: MAIN_HEAVY_NEW, bow: MAIN_HEAVY_BOW },
  second: { now: WARDEN, new: WARDEN_NEW, bow: WARDEN_BOW },
};
const way = (w: Partial<Ways>): (() => Captain) => better({ ready: false, aim: 'list', off: 'today', ...w });
/**
 * `today` is the rival of 0.13.0 and `present` the one in the game now, both the game's own code. The others change one thing at a time. `best` was the first guess at all of them together,
 * and breaks off when the forecast is bad. `firm` came after that one failed: it stays until 40% of the ship is gone.
 * `hopeless` stays too, unless the forecast says that it would do next to nothing before it falls silent.
 * `sooner` goes for the cabin as soon as the forecast finds that quicker, and the others only when it is much quicker.
 * `once` asks the forecast that only when the fight begins, and is `firm` after that.
 * `built` and `named` are `firm` with 15 orders a minute: rooms get theirs as they were built, or shields and guns first.
 */
const WAYS: Record<string, () => Captain> = {
  today,
  present,
  list: way({}),
  ready: way({ ready: true }),
  cabin: way({ aim: 'cabin' }),
  soonest: way({ aim: 'soonest' }),
  forecast: way({ off: 'forecast' }),
  never: way({ off: 'never' }),
  best: way({ ready: true, aim: 'soonest', off: 'forecast' }),
  firm: way({ ready: true, aim: 'soonest' }),
  sooner: way({ ready: true, aim: 'soonest', tuning: { ...TUNING, cabin: 1 } }),
  hopeless: way({ ready: true, aim: 'soonest', off: 'forecast', limit: -0.8 }),
  once: way({ ready: true, aim: 'soonest', off: 'once', limit: -0.8 }),
  built: limited({ ready: true, aim: 'soonest', off: 'today' }, 'as built'),
  named: limited({ ready: true, aim: 'soonest', off: 'today' }, 'as named'),
};
interface Job {
  set: string;
  a: string;
  b: string;
  seed: number;
  swap: boolean;
  seats?: boolean;
}
/** `any1`, `any2` and so on are arrangements by chance. `made` was picked by the forecast out of 20000 tries, `made2` with other dice. */
function arranged(set: string, layout: string): Placed[] {
  const { now } = SETS[set];
  const n = Number(layout.replace(/\D/g, '') || 1);
  return (SETS[set][layout] ??= layout.startsWith('any') ? shuffle(now, dice(900 + n), 6000, null, { w: 14, h: 14 }) : shuffle(now, dice(n + 1), 20000, onPaper([MAIN, MAIN_HEAVY]), { w: 15, h: 15 }));
}
const side = (set: string, text: string) => {
  const [ship, lead] = text.split('+');
  const [layout, other = set] = ship.split('/').reverse();
  return { modules: arranged(other, layout), captain: WAYS[lead] };
};
if (process.argv[2] === 'work') await work<Job, DuelReport>(({ set, a, b, ...rest }) => duel({ ...rest, a: side(set, a), b: side(set, b) }));
else {
  const sets = option('sets', 'light,heavy,second').split(',');
  const seeds = range(option('seeds', '1-24'));
  const pairs = option('pairs', 'new+today:now+today,now+best:now+today,new+best:now+today,new+best:new+today,new+best:now+best,new+today:now+best').split(',').map((p) => p.split(':'));
  const seats = process.argv.includes('--seats');
  const jobs: Job[] = seeds.flatMap((seed) => sets.flatMap((set) => pairs.flatMap(([a, b]) => (seats ? [false, true] : [undefined]).flatMap((s) => [false, true].map((swap): Job => ({ set, a, b, seed, swap, ...(s ? { seats: true } : {}) }))))));
  const answers = await runAll<Job, DuelReport>(fileURLToPath(import.meta.url), jobs, option('out', '/tmp/rivals-next/duels.jsonl'), { at: Number(option('jobs', '1')) });
  const rows: (string | number)[][] = [];
  for (const set of sets)
    for (const [a, b] of pairs) {
      const mine = jobs.filter((j) => j.set === set && j.a === a && j.b === b);
      const all = mine.map((j) => answers.get(JSON.stringify(j))!);
      const groups = seeds.map((seed) => mine.filter((j) => j.seed === seed).map((j) => answers.get(JSON.stringify(j))!));
      const { mean, low, high } = interval(groups.map((g) => g.map((r) => (r.winner === 'a' ? 1 : r.winner === 'b' ? 0 : 0.5))));
      const n = (test: (r: DuelReport) => boolean) => all.filter(test).length;
      const avg = (i: 0 | 1, read: (s: DuelReport['sides'][0]) => number) => all.reduce((x, r) => x + read(r.sides[i]), 0) / all.length;
      const both = (read: (s: DuelReport['sides'][0]) => number, digits = 0) => `${avg(0, read).toFixed(digits)} : ${avg(1, read).toFixed(digits)}`;
      const percent = (x: number) => Math.round(100 * x) + '%';
      // Does not depend on who breaks off when: which ship lost less, with less than 25 credits apart as a draw.
      const less = interval(groups.map((g) => g.map((r) => (Math.abs(r.sides[0].value - r.sides[1].value) < 25 ? 0.5 : r.sides[0].value < r.sides[1].value ? 1 : 0))));
      const first = (i: 0 | 1) => {
        const list = all.map((r) => (r.sides[i].firstLost < 0 ? Infinity : r.sides[i].firstLost)).sort((x, y) => x - y);
        const t = list[Math.floor(list.length / 2)];
        return Number.isFinite(t) ? t.toFixed(0) : 'none';
      };
      const times = all.map((r) => r.seconds).sort((x, y) => x - y);
      rows.push([
        set,
        `${a} : ${b}`,
        `${n((r) => r.winner === 'a')} : ${n((r) => r.winner === 'b')}, ${n((r) => r.winner === 'none')}`,
        `${percent(mean)} (${percent(low)} to ${percent(high)})`,
        `${percent(less.mean)} (${percent(less.low)} to ${percent(less.high)})`,
        `${n((r) => r.how === 'guns')}, ${n((r) => r.how === 'cabin')}, ${n((r) => r.how === 'away')}, ${n((r) => r.how === 'time')}`,
        times[Math.floor(times.length / 2)].toFixed(0),
        both((s) => s.value),
        both((s) => s.lost, 1),
        `${first(0)} : ${first(1)}`,
        both((s) => s.botsLost, 1),
        `${percent(avg(0, (s) => s.shots) / Math.max(1, avg(0, (s) => s.possible)))} : ${percent(avg(1, (s) => s.shots) / Math.max(1, avg(1, (s) => s.possible)))}`,
        `${percent(avg(0, (s) => s.hits) / Math.max(1, avg(0, (s) => s.shots)))} : ${percent(avg(1, (s) => s.hits) / Math.max(1, avg(1, (s) => s.shots)))}`,
        both((s) => s.dealt),
        both((s) => s.soaked),
        `${percent(avg(0, (s) => s.posts))} : ${percent(avg(1, (s) => s.posts))}`,
        `${percent(avg(0, (s) => s.dry))} : ${percent(avg(1, (s) => s.dry))}`,
        `${n((r) => !r.sides[0].shots && !r.sides[1].shots)}, ${n((r) => r.audit > 0)}`,
      ]);
    }
  table(['Ship', 'First : second', 'Won, nobody', 'Share for the first (95%)', 'Lost less value (95%)', 'Ended by guns, cabin, got away, time', 'Half over by, s', 'Value lost', 'Modules lost', 'First module lost, half by, s', 'Bots killed', 'Shots of possible', 'Hits of shots', 'Damage done', 'Taken by own shields', 'Posts manned', 'Gun or shield dry', 'No shot, audit'], rows);
}
