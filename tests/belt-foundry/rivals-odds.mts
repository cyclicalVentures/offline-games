/**
 * How often a rival's guess at who wins a fight is right, on ships it never saw. Changes nothing in the game.
 *
 *   npx tsx tests/belt-foundry/rivals-odds.mts --seeds 101-340 [--ways stay|today|best] [--fit]
 *
 * Each seed makes two random ships and one duel. The guesses are made from the view of one seat, at the start and
 * after 20 seconds. `--fit` tries other values for the forecast on these seeds. Never use it on seeds kept back.
 */
import { fileURLToPath } from 'node:url';
import { STARTER, type Placed, type ShipView, type View } from '../../src/games/belt-foundry/shared';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/first/growth';
import { force } from '../../src/games/belt-foundry/core/rivals/first/war';
import { better, today } from './lab/captains';
import { dice, duel, type Captain, type DuelReport, type Side } from './lab/duel';
import { TUNING, foresee, type Tuning } from '../../src/games/belt-foundry/core/rivals/foresee';
import { named, outfit, type Mix } from './lab/mixes';
import { PLANS } from './lab/players';
import { interval, option, range, runAll, table, work } from './lab/pool';
import { MAIN, MAIN_HEAVY, MAIN_HEAVY_NEW, MAIN_NEW, WARDEN, WARDEN_NEW, cost, wrong } from './lab/ships';

interface Job {
  seed: number;
  /**
   * `stay`: both shoot until one is silent, so no guess has a hand in the result. With `today` and `best`
   * a ship breaks off when its own guess is bad, and that makes the guess right.
   */
  ways: 'stay' | 'today' | 'best';
}
type Look = Pick<ShipView, 'x' | 'y' | 'pivot' | 'heading' | 'modules'>;
interface Answer extends DuelReport {
  names: [string, string];
  looks: { we: Look; they: Look; odds: number }[];
}
/** Two steps may both name a piece of corridor. It is there once. */
const once = (modules: Placed[]) => modules.filter((m, i) => modules.findIndex((o) => o.type === m.type && o.x === m.x && o.y === m.y) === i);
const grown = (until: string) => once([...STARTER.modules, ...GROWTH.slice(0, GROWTH.findIndex((s) => s.name === until) + 1).flatMap((s) => s.modules)]);
const armedPlan = (p: (typeof PLANS)[keyof typeof PLANS]) => once([...STARTER.modules, ...p.steps.slice(0, p.steps.findIndex((s) => s.name === p.armed) + 1).flatMap((s) => s.modules)]);
const READY: Record<string, Placed[]> = {
  'rival with one gun': grown('a gun'),
  'rival with a gun and a shield': grown('a shield'),
  'rival with two guns': MAIN,
  'rival with heavy guns': MAIN_HEAVY,
  'second ship': WARDEN,
  'new arrangement, light': MAIN_NEW,
  'new arrangement, heavy': MAIN_HEAVY_NEW,
  'new arrangement, second ship': WARDEN_NEW,
  raider: armedPlan(PLANS.raider),
  beams: armedPlan(PLANS.beams),
  rush: armedPlan(PLANS.rush),
};
const arms = (modules: readonly Placed[]) => modules.reduce((n, m) => n + (/annon|eam|hield|interceptor/.test(m.type) ? cost(m.type) : 0), 0);
/** A ship at random: one that rivals or the scripts fly, or a hull with a random mix on it. */
function someShip(roll: () => number): { name: string; modules: Placed[] } {
  const pick = <T,>(list: readonly T[]) => list[Math.floor(roll() * list.length)];
  if (roll() < 0.4) {
    const name = pick(Object.keys(READY));
    return { name, modules: READY[name] };
  }
  for (;;) {
    const hull = roll() < 0.6 ? 'big' : 'small';
    const n = (most: number, chance: number) => (roll() < chance ? 1 + Math.floor(roll() * most) : 0);
    const light = roll() < 0.5;
    const mix: Mix = {
      cannon: n(light ? 5 : 2, light ? 0.8 : 0.2),
      heavyCannon: n(2, light ? 0.1 : 0.5),
      beam: n(4, light ? 0.3 : 0.1),
      heavyBeam: n(2, light ? 0.05 : 0.4),
      shield: n(3, 0.5),
      heavyShield: n(1, 0.25),
      interceptor: n(2, 0.3),
      wedge: roll() < 0.4 ? 5 + Math.floor(roll() * 12) : 0,
    };
    if (!mix.cannon && !mix.heavyCannon && !mix.beam && !mix.heavyBeam) continue;
    const modules = outfit(hull, mix);
    if (modules) return { name: `${hull}: ${named(mix)}`, modules };
  }
}
const through = (hits: number, shields: number) => (hits * hits) / Math.max(1, hits + 20 * shields);
/** From war.ts, for two ships alone. */
function oddsNow(a: ShipView, b: ShipView) {
  const [x, y] = [force([a]), force([b])];
  return (through(x.hits, y.shields) * x.takes) / Math.max(1, through(y.hits, x.shields) * y.takes);
}
for (const [name, modules] of Object.entries(READY)) if (wrong(modules).length) throw Error(`${name}: ${wrong(modules).join(', ')}`);
function play({ seed, ways }: Job): Answer {
  const roll = dice(seed * 31 + 7);
  let a = someShip(roll),
    b = someShip(roll);
  for (let i = 0; i < 50 && (arms(a.modules) / arms(b.modules) > 2.5 || arms(a.modules) / arms(b.modules) < 0.4); i++) (a = someShip(roll)), (b = someShip(roll));
  const looks: Answer['looks'] = [];
  const lead = ways === 'today' ? today : ways === 'stay' ? better({ ready: false, aim: 'list', off: 'never' }) : better({ ready: true, aim: 'soonest', off: 'forecast' });
  const trim = ({ x, y, pivot, heading, modules }: ShipView): Look => ({ x, y, pivot, heading, modules: Object.fromEntries(Object.entries(modules).map(([id, m]) => [id, { type: m.type, x: m.x, y: m.y, rot: m.rot, health: m.health }])) as Look['modules'] });
  const watched = (): Captain => {
    const captain = lead();
    let n = 0;
    return (view: View, me, them) => {
      const [we, they] = [view.ships[me], view.ships[them]];
      if (we && they && (n === 0 || n === 10)) looks.push({ we: trim(we), they: trim(they), odds: oddsNow(we, they) });
      n++;
      return captain(view, me, them);
    };
  };
  const side = (modules: Placed[], captain: () => Captain): Side => ({ modules, captain, worn: roll() < 0.3 ? 0.5 : 0 });
  const swap = seed % 2 === 1;
  return { ...duel({ seed, swap, a: side(a.modules, watched), b: side(b.modules, lead) }), names: [a.name, b.name], looks };
}

if (process.argv[2] === 'work') await work(play);
else {
  const seeds = range(option('seeds', '101-340'));
  const ways = option('ways', 'stay') as Job['ways'];
  const jobs = seeds.map((seed): Job => ({ seed, ways }));
  const answers = await runAll<Job, Answer>(fileURLToPath(import.meta.url), jobs, option('out', '/tmp/rivals-next/odds.jsonl'), { at: Number(option('jobs', '1')) });
  const all = jobs.map((j) => answers.get(JSON.stringify(j))!);
  const decided = all.filter((r) => r.winner !== 'none');
  const percent = (x: number) => Math.round(100 * x) + '%';
  const show = (right: boolean[]) => {
    const { mean, low, high } = interval(right.map((r) => [r ? 1 : 0]));
    return `${percent(mean)} (${percent(low)} to ${percent(high)}) of ${right.length}`;
  };
  const guess = (t: Tuning) => (l: Answer['looks'][0]) => foresee([l.we], [l.they], t).score;
  const rows: string[][] = [];
  const value = (l: Answer['looks'][0]) => Math.log((arms(Object.values(l.we.modules)) + 1) / (arms(Object.values(l.they.modules)) + 1));
  /** Right with the first guess and with the second, on the same fights: the difference and its interval. */
  const against = (look: 0 | 1, one: (l: Answer['looks'][0]) => number, two: (l: Answer['looks'][0]) => number) => {
    const list = decided.filter((r) => r.looks[look]).map((r) => [Number(one(r.looks[look]) > 0 === (r.winner === 'a')) - Number(two(r.looks[look]) > 0 === (r.winner === 'a'))]);
    const { mean, low, high } = interval(list);
    return `${percent(mean)} (${percent(low)} to ${percent(high)})`;
  };
  const judge = (name: string, look: 0 | 1, read: (l: Answer['looks'][0]) => number) => {
    const list = decided.filter((r) => r.looks[look]).map((r) => ({ score: read(r.looks[look]), won: r.winner === 'a', close: Math.abs(value(r.looks[look])) < Math.log(4 / 3) }));
    const close = list.filter((l) => l.close);
    const sure = [...list].sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, Math.floor(list.length / 2));
    // Of the fights it would take, how many does it win? And how many good ones does it let go?
    const takes = list.filter((l) => l.score > 0);
    rows.push([name, look ? 'after 20 s' : 'at the start', show(list.map((l) => l.score > 0 === l.won)), show(sure.map((l) => l.score > 0 === l.won)), show(close.map((l) => l.score > 0 === l.won)), `${takes.filter((l) => l.won).length} of ${takes.length}`, `${list.filter((l) => l.won && l.score <= 0).length} of ${list.filter((l) => l.won).length}`]);
  };
  console.log(`${all.length} duels, ${decided.length} decided: ${decided.filter((r) => r.winner === 'a').length} by the first ship. Nobody won in ${all.length - decided.length}, no shot in ${all.filter((r) => !r.sides[0].shots && !r.sides[1].shots).length}, audit ${all.filter((r) => r.audit).length}.\n`);
  for (const look of [0, 1] as const) {
    judge("today's odds", look, (l) => Math.log(l.odds + 1e-9));
    judge('value of guns and shields only', look, value);
    judge('forecast', look, guess(TUNING));
  }
  table(['Guess', 'When', 'Right', 'Right in the half it is surest about', 'Right when guns and shields cost about the same', 'Wins of the fights it would take', 'Wins it lets go'], rows);
  const odds = (l: Answer['looks'][0]) => Math.log(l.odds + 1e-9);
  for (const look of [0, 1] as const) console.log(`Forecast more often right than today's odds ${look ? 'after 20 s' : 'at the start'}: ${against(look, guess(TUNING), odds)}`);
  if (process.argv.includes('--fit')) {
    const results: { t: Tuning; right: number }[] = [];
    const tries: Tuning[] = [];
    for (const haul of [40, 70, 100, 150, 250]) for (const stored of [0.5, 0.8, 1]) for (const carry of [0, 2, 4, 6]) tries.push({ ...TUNING, haul, stored, carry });
    for (const t of tries) {
      const read = guess(t);
      let right = 0,
        n = 0;
      for (const r of decided) for (const l of r.looks) (n++, (right += read(l) > 0 === (r.winner === 'a') ? 1 : 0));
      results.push({ t, right: right / n });
    }
    results.sort((x, y) => y.right - x.right);
    for (const r of [...results.slice(0, 8), ...results.slice(-3)]) console.log(percent(r.right), JSON.stringify(r.t));
  }
}
