/**
 * What the front of a rival's main ship should be made of: ships of the new arrangement that differ only there, against the
 * ships that others fly. Changes nothing in the game.
 *
 *   npx tsx tests/belt-foundry/rivals-bows.mts --bows now,wedges,plates --foes light,raider --seeds 11301-11306
 *
 * Its own side is led by the rival in the game, everybody else by a captain that stays and aims well.
 */
import { fileURLToPath } from 'node:url';
import { STARTER, expand, bomOf, units, addStock, type ModuleType, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { FRONTS, shipWith } from '../../src/games/belt-foundry/core/rivals/design';
import { better, present } from './lab/captains';
import { duel, type DuelReport } from './lab/duel';
import { PLANS } from './lab/players';
import { interval, option, range, runAll, table, work } from './lab/pool';
import { MAIN, MAIN_HEAVY_NEW, MAIN_NEW, WARDEN_NEW, costOf, wrong } from './lab/ships';

const at = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const wall = (type: 'wedge' | 'plating', x: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at(type, x, from + i));
const without = (modules: readonly Placed[], ...places: [number, number][]) => modules.filter((m) => !places.some(([x, y]) => m.x === x && m.y === y));
/** Puts things in, over whatever armour is there already. */
const plus = (modules: readonly Placed[], ...more: Placed[]) => [...without(modules, ...more.map((m): [number, number] => [m.x, m.y])), ...more];
const FRONT = [...wall('plating', 6, -2, 0), ...wall('plating', 6, 1, 1), ...wall('plating', 6, 2, 4)];
export const BOWS: Record<string, Placed[]> = {
  now: MAIN_NEW,
  /** One gun only, as before the second one is there. */
  onegun: without(MAIN_NEW, [3, 4], [2, 4]),
  onegunplates: plus(without(MAIN_NEW, [3, 4], [2, 4]), ...wall('plating', 6, -2, 1)),
  wedges: plus(MAIN_NEW, ...wall('wedge', 6, -2, 4)),
  plates: plus(MAIN_NEW, ...FRONT),
  thick: plus(MAIN_NEW, ...FRONT, ...wall('plating', 7, -2, 4)),
  hunter: plus(without(MAIN_NEW, [3, -4]), ...FRONT, at('cannon', 3, -3)),
  catcher: plus(without(MAIN_NEW, [3, -4]), ...FRONT, at('interceptor', 3, -3)),
  heavy: MAIN_HEAVY_NEW,
  heavyplates: plus(MAIN_HEAVY_NEW, ...wall('plating', 7, -3, 3), at('plating', 6, 1)),
  /** The ones rivals choose between, by their number. */
  ...Object.fromEntries(FRONTS.map((_, i) => ['front' + i, shipWith(i)])),
  heavythick: plus(MAIN_HEAVY_NEW, ...wall('plating', 7, -3, 3), ...wall('plating', 8, -3, 3), at('plating', 6, 1)),
};
const until = (p: (typeof PLANS)[keyof typeof PLANS]) => [...STARTER.modules, ...p.steps.slice(0, p.steps.findIndex((s) => s.name === p.armed) + 1).flatMap((s) => s.modules)];
const once = (modules: Placed[]) => modules.filter((m, i) => modules.findIndex((o) => o.type === m.type && o.x === m.x && o.y === m.y) === i);
export const FOES: Record<string, Placed[]> = {
  old: MAIN,
  light: MAIN_NEW,
  heavy: MAIN_HEAVY_NEW,
  second: WARDEN_NEW,
  raider: once(until(PLANS.raider)),
  beams: once(until(PLANS.beams)),
  rush: once(until(PLANS.rush)),
};
for (const [name, ship] of [...Object.entries(BOWS), ...Object.entries(FOES)]) if (wrong(ship).length) throw Error(`${name}: ${wrong(ship).join(', ')}`);
const firm = better({ ready: true, aim: 'soonest', off: 'today' });
interface Job {
  bow: string;
  foe: string;
  seed: number;
  swap: boolean;
}
if (process.argv[2] === 'none') {
  // Only the ships were asked for.
} else if (process.argv[2] === 'work')
  await work<Job, DuelReport>(({ bow, foe, ...rest }) => duel({ ...rest, a: { modules: BOWS[bow], captain: present }, b: { modules: FOES[foe] ?? BOWS[foe], captain: firm } }));
else {
  const seeds = range(option('seeds', '11301-11306'));
  const bows = option('bows', Object.keys(BOWS).join()).split(',');
  const foes = option('foes', Object.keys(FOES).join()).split(',');
  const jobs = seeds.flatMap((seed) => bows.flatMap((bow) => foes.flatMap((foe) => [false, true].map((swap): Job => ({ bow, foe, seed, swap })))));
  const answers = await runAll<Job, DuelReport>(fileURLToPath(import.meta.url), jobs, option('out', '/tmp/rivals-next/bows.jsonl'), { at: Number(option('jobs', '1')) });
  const ore = (modules: readonly Placed[]) => units(expand(modules.reduce((n, m) => addStock(n, bomOf(m.type, { bom: {} as never })), {} as Stock), {}).raw);
  table(
    ['Bow', 'Value', 'Ore', 'Won of all (95%)', 'Worst', ...foes, 'Value lost, own : theirs'],
    bows.map((bow) => {
      const of = (foe: string, seed?: number) => jobs.filter((j) => j.bow === bow && j.foe === foe && (seed === undefined || j.seed === seed)).map((j) => answers.get(JSON.stringify(j))!);
      const won = (r: DuelReport) => (r.winner === 'a' ? 1 : r.winner === 'b' ? 0 : 0.5);
      const share = foes.map((foe) => of(foe).reduce((n, r) => n + won(r), 0) / of(foe).length);
      const { mean, low, high } = interval(seeds.map((seed) => foes.flatMap((foe) => of(foe, seed).map(won))));
      const all = foes.flatMap((foe) => of(foe));
      const lost = (i: 0 | 1) => (all.reduce((n, r) => n + r.sides[i].value, 0) / all.length).toFixed(0);
      const percent = (x: number) => Math.round(100 * x) + '%';
      return [bow, costOf(BOWS[bow]).toFixed(0), ore(BOWS[bow]), `${percent(mean)} (${percent(low)} to ${percent(high)})`, percent(Math.min(...share)), ...share.map(percent), `${lost(0)} : ${lost(1)}`];
    }),
  );
}
