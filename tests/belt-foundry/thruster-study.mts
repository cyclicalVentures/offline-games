/**
 * Small, medium and large thrusters next to each other: the same money, the same cells, the same energy
 * and the same stretch of the hull's edge, first from the catalogue and then flown on one and the same ship.
 *   npx tsx tests/belt-foundry/thruster-study.mts [light|heavy]
 */
import { CELL, GOOD_INFO, MODULES, TICK_RATE, inspect, units, type Good, type ModuleDef, type ModuleType, type Placed } from '../../src/games/belt-foundry/shared';
import { handlingNow, running } from '../../src/games/belt-foundry/core/flight';
import { planOf } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { step } from '../../src/games/belt-foundry/core/step';
import { SHIPS, settle, still } from './flight-lab';

const SIZES = ['thruster', 'mediumThruster', 'largeThruster'] as const;
type Size = (typeof SIZES)[number];
const def = (t: ModuleType) => MODULES[t] as ModuleDef;
const worth = (t: ModuleType) =>
  Object.entries(def(t).bom).reduce((sum, [good, n]) => sum + GOOD_INFO[good as Good].reference * n!, 0) / 100;
const table = (head: string[], rows: (string | number)[][]) => {
  console.log(`\n| ${head.join(' | ')} |\n|${head.map(() => ' --- |').join('')}`);
  for (const r of rows) console.log(`| ${r.join(' | ')} |`);
};
const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

console.log('## Each one');
table(
  ['', 'Push', 'To the side', 'Cells', 'Free cells behind', 'Mass', 'Value', 'Goods', 'Energy/s', 'Packets/s', 'Strength'],
  SIZES.map((t) => {
    const { thrust, w, h, clear, mass, bom, energy, integrity } = def(t);
    return [MODULES[t].name, thrust!.main, `${thrust!.side} (${Math.round((100 * thrust!.side) / thrust!.main)}%)`, `${w * h} (${w}×${h})`, clear! * h, mass, worth(t), units(bom), energy!.use, one(energy!.use / 100), integrity];
  }),
);
console.log('\n## Push for the same of everything');
table(
  ['', 'For each cell', 'With the free cells', 'For each cell of edge', 'For 100 of value', 'For 100 energy/s', 'For each mass', 'To the side for each cell'],
  SIZES.map((t) => {
    const { thrust, w, h, clear, mass, energy } = def(t);
    const { main, side } = thrust!;
    return [MODULES[t].name, one(main / (w * h)), one(main / (w * h + clear! * h)), one(main / h), one((main * 100) / worth(t)), one((main * 100) / energy!.use), one(main / mass), one(side / (w * h))];
  }),
);

/** One hull with room for every set along its back. Reactors and bunks are the same for all of a table. */
const put = (type: ModuleType, x: number, y: number, rot: 0 | 1 | 2 | 3 = 0): Placed => ({ type, x, y, rot });
const LONG = 11;
interface Hull {
  /** Two layers of armor along both long sides, and its storage rooms full. */
  heavy?: boolean;
  /** Two reactors instead of four. */
  weak?: boolean;
}
function carrier(back: Placed[], { heavy, weak }: Hull = {}): Placed[] {
  const line = Array.from({ length: LONG * 2 + 1 }, (_, i) => put('corridor', 0, i - LONG));
  const hall = Array.from({ length: 17 }, (_, i) => put('corridor', 1 + i, 0));
  const rooms = [
    put('command', 1, -2),
    ...[3, 5, 7, 9].map((x) => put(!weak || x < 7 ? 'reactor' : 'batteryRoom', x, -2)),
    ...[11, 14].map((x) => put('quarters', x, -2)),
    ...[1, 4].map((x) => put('quarters', x, 1)),
    ...[7, 10, 13].map((x) => put('storage', x, 1)),
    put('airlock', 18, 0),
  ];
  const armor = heavy ? [-3, -4, -5, 3, 4, 5].flatMap((y) => Array.from({ length: 15 }, (_, i) => put('plating', 1 + i, y))) : [];
  return [...line, ...hall, ...rooms, ...armor, ...back];
}
type Mix = Partial<Record<Size, number>>;
/** The small ones at both ends of the back, where they turn the ship best, and the biggest in the middle. */
function set(mix: Mix): Placed[] {
  const list: Placed[] = [];
  let ends = 0;
  for (const t of SIZES) {
    const { w, h } = def(t);
    const n = mix[t] ?? 0;
    for (let i = 0; i < Math.floor(n / 2); i++, ends += h) list.push(put(t, -w, -LONG + ends, 2), put(t, -w, LONG + 1 - ends - h, 2));
    if (n % 2) list.push(put(t, -w, -Math.floor(h / 2), 2));
  }
  return list;
}
/** To a place and back again, and to rest at both, for ten minutes. Everything runs on what bots bring. */
function rounds(kind: string, cells: number) {
  const { state, hull } = still(kind);
  const { thrusters } = planOf(hull);
  let trips = 0,
    dry = 0,
    ticks = 0;
  for (; ticks < 600 * TICK_RATE; ticks++) {
    if (!hull.route.length) perform(state, 0, { type: 'move', ship: hull.id, x: (trips++ % 2 ? 0 : cells) * CELL, y: 300 * CELL, heading: null, queue: false });
    step(state);
    for (const t of thrusters) if (!running(t)) dry += 1 / thrusters.length;
  }
  const left = Math.abs((trips % 2 ? cells : 0) * CELL - hull.x) / CELL;
  return { each: (ticks / TICK_RATE) / Math.max(0.01, trips - Math.min(1, left / cells)), dry: (100 * dry) / ticks };
}
const text = (mix: Mix) => SIZES.flatMap((t) => (mix[t] ? [`${mix[t]} ${def(t).size!.toLowerCase()}`] : [])).join(' + ');
function compare(title: string, heavy: boolean, sets: Mix[]) {
  console.log(`\n## ${title}`);
  table(
    ['Same ship with', 'Push', 'Cells', 'Value', 'Energy/s', 'Mass', 'Ahead', 'Sideways', '6 cells sideways', 'Half a turn', '100 cells', '400 cells', '800 cells', 'Trips of 600 cells', 'dry', 'with 2 reactors', 'dry'],
    sets.map((mix) => {
      const back = set(mix);
      const kind = text(mix) + (heavy ? ' heavy' : '');
      const sum = (of: (d: ModuleDef, t: Size) => number) => SIZES.reduce((n, t) => n + (mix[t] ?? 0) * of(def(t), t), 0);
      const { buildable, operational, issues } = inspect(carrier(back, { heavy }));
      if (!buildable || !operational) throw Error(kind + ' ' + JSON.stringify(issues));
      SHIPS[kind] = { modules: carrier(back, { heavy }), load: heavy ? 1 : 0 };
      SHIPS[kind + ' weak'] = { modules: carrier(back, { heavy, weak: true }), load: heavy ? 1 : 0 };
      const now = handlingNow(still(kind).hull);
      const time = (x: number, y: number, deg: number | null) => Math.round(settle(kind, [{ x, y, deg }], { most: 400 }).time ?? NaN) + ' s';
      const [a, b] = [rounds(kind, 600), rounds(kind + ' weak', 600)];
      return [
        text(mix),
        sum((d) => d.thrust!.main),
        sum((d) => d.w * d.h),
        sum((_, t) => worth(t)),
        sum((d) => d.energy!.use),
        Math.round(now.mass),
        one(now.ahead / CELL),
        one(now.left / CELL),
        time(0, 6, 0),
        time(0, 0, 180),
        time(100, 0, 0),
        time(400, 0, 0),
        time(800, 0, 0),
        Math.round(a.each) + ' s',
        Math.round(a.dry) + '%',
        Math.round(b.each) + ' s',
        Math.round(b.dry) + '%',
      ];
    }),
  );
}
const S = 'thruster',
  M = 'mediumThruster',
  L = 'largeThruster';
const only = process.argv[2];
for (const heavy of [false, true]) {
  if (only && (only === 'heavy') !== heavy) continue;
  const ship = heavy ? ', a heavy ship with full stores' : ', a light ship';
  compare('The same cells: 12' + ship, heavy, [{ [S]: 6 }, { [M]: 2 }, { [L]: 1 }]);
  compare('The same cells: 20' + ship, heavy, [{ [S]: 10 }, { [S]: 4, [M]: 2 }, { [S]: 4, [L]: 1 }]);
  compare('The same money: about 2,300' + ship, heavy, [{ [S]: 19 }, { [S]: 4, [M]: 3 }, { [S]: 4, [L]: 1 }]);
  compare('The same energy: about 360 a second' + ship, heavy, [{ [S]: 18 }, { [S]: 4, [M]: 3 }, { [S]: 4, [L]: 1 }]);
  compare('All of the back in use: 23 cells of edge' + ship, heavy, [{ [S]: 23 }, { [S]: 3, [M]: 10 }, { [S]: 2, [L]: 7 }]);
}
