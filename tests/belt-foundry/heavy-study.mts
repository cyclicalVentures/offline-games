/**
 * Light against heavy, with the game's own catalogue and simulation. It changes nothing in the game.
 *
 *   npx tsx tests/belt-foundry/heavy-study.mts            everything, about 3 minutes on 4 cores
 *   npx tsx tests/belt-foundry/heavy-study.mts duels      only one part: numbers, duels, shields, supply, turning, or check for whether all ships can be built
 *
 * `--jobs 1` uses one process for the duels. `--setups pattern` takes only the duels whose group or name fits it. `--json file` keeps every duel. `--change '{"heavyCannon":{"weapon":{"damage":120}}}'` tries other values
 * in this process only, to see what a change would do. `--tough` tries a rule the game does not have:
 * intercepting a heavy shell takes half its damage, and only a second time stops it.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  CELL,
  GOODS,
  GOOD_INFO,
  MODULES,
  TURN,
  type Good,
  type ModuleDef,
  type ModuleType,
  type Placed,
} from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { defOf, planOf, steerable, working } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { force } from '../../src/games/belt-foundry/core/rivals/first/war';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { put, stored } from '../../src/games/belt-foundry/core/store';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, at } from './scene';

const args = process.argv.slice(2);
const option = (name: string) => (args.includes('--' + name) ? args[args.indexOf('--' + name) + 1] : '');
const change = option('change');
/** Other values for this process only. */
function apply(patch: Record<string, Record<string, unknown>>) {
  for (const [type, values] of Object.entries(patch))
    for (const [key, value] of Object.entries(values)) {
      const def = MODULES[type as ModuleType] as unknown as Record<string, unknown>;
      def[key] = typeof value === 'object' && !Array.isArray(value) ? { ...(def[key] as object), ...value } : value;
    }
}
if (change) apply(JSON.parse(change));

const tough = args.includes('--tough');
/** One step of the game. With `--tough`, a heavy shell flies on with half its damage after it was intercepted the first time. */
const cracked = new WeakSet<object>();
function advance(state: State) {
  if (!tough) return step(state);
  const flying = state.shots.filter((s) => s.weapon === 'heavyCannon' && s.result === 'flying' && !cracked.has(s)).map((s) => ({ s, x: s.x, y: s.y, lands: s.lands }));
  step(state);
  for (const { s, ...was } of flying)
    if (s.result === 'intercepted') {
      cracked.add(s);
      Object.assign(s, was, { result: 'flying', damage: s.damage / 2 });
    }
}

const def = (t: ModuleType) => MODULES[t] as ModuleDef;
const cost = (t: ModuleType) =>
  Math.round(Object.entries(def(t).bom).reduce((sum, [g, n]) => sum + GOOD_INFO[g as Good].reference * n!, 0) / 100);
const GUNS = ['cannon', 'heavyCannon', 'beam', 'heavyBeam'] as const;
type Gun = (typeof GUNS)[number];

// --- Ships ---

export interface Fit {
  guns: Partial<Record<Gun, number>>;
  shield?: number;
  heavyShield?: number;
  interceptor?: number;
}
const row = (x: number, y: number, n: number, dx: number, dy: number) =>
  Array.from({ length: n }, (_, i) => at('corridor', x + i * dx, y + i * dy));
/** The same hull for everybody: 20 bots, 2 reactors, 5 thrusters, 8 rows for guns along the front. */
function warship({ guns, shield = 0, heavyShield = 0, interceptor = 0 }: Fit, reactors = 2): Placed[] {
  const list: Placed[] = [
    ...row(2, -4, 10, 0, 1),
    ...row(-5, 0, 7, 1, 0),
    ...row(-5, -4, 4, 0, 1),
    at('quarters', -4, -2),
    at('quarters', -4, -4),
    ...[at('reactor', 0, 1), at('reactor', -2, 1)].slice(0, reactors),
    at('storage', -5, 1),
    at('command', 0, 3),
    at('airlock', 2, 6, 1),
    ...[-2, -1, 0, 1, 2].map((y) => at('thruster', -7, y, 2)),
  ];
  const sizes = GUNS.flatMap((t) => Array.from({ length: guns[t] ?? 0 }, () => t));
  const rows = sizes.reduce((n, t) => n + def(t).h, 0);
  let y = Math.max(-3, 1 - Math.ceil(rows / 2));
  for (const t of sizes) {
    list.push(at(t, 3, y));
    y += def(t).h;
  }
  if (heavyShield) list.push(at('heavyShield', 0, -2));
  // Right behind the guns: a light shield reaches only 6 cells, and all of them have to cover every gun.
  for (const y of [-1, -2, -3, -4].slice(0, shield)) list.push(at('shield', 1, y));
  for (const [x, y] of [[3, -4], [3, 5]].slice(0, interceptor)) list.push(at('interceptor', x, y));
  return list;
}
function arena() {
  const scene = new Scene({ players: 2 });
  for (const hull of scene.state.hulls) hull.stance = 'hold';
  return scene;
}
const Y = 330;
const STEEL = GOODS.indexOf('steel');
function place(scene: Scene, seat: number, modules: Placed[], x: number, heading: number, steel = 160): Hull {
  const hull = scene.ship(modules, { seat, cargo: { steel } });
  Object.assign(hull, { x: Math.round(x * CELL), y: Y * CELL, heading: ((heading % TURN) + TURN) % TURN, stance: 'attack', collect: false });
  return hull;
}
const armedNow = (hull: Hull) => hull.parts.length > 0 && steerable(hull) && planOf(hull).guns.some(working);
/** Guns first, then the cabin, like the rivals do. Both sides get exactly the same orders. */
function command(state: State, hull: Hull, target: Hull) {
  const [order] = hull.route;
  const aim = order?.kind === 'attack' ? target.parts.find((p) => p.id === order.aim) : undefined;
  if (aim && (working(aim) || !planOf(target).guns.some(working))) return;
  const next = planOf(target).guns.find(working) ?? planOf(target).commands[0];
  if (next) perform(state, hull.owner, { type: 'attack', ship: hull.id, target: target.id, module: next.id });
}

// --- Duels ---

interface Setup {
  name: string;
  group: string;
  a: Fit;
  b: Fit;
  /** This side stays where it is and gets no orders. It fires back once somebody has shot at it, the way every new ship is set. */
  holds?: 'a' | 'b';
}
interface Duel {
  name: string;
  far: number;
  turned: number[];
  winner: 'a' | 'b' | 'none';
  seconds: number;
  /** Odds a rival would give side a before the fight. */
  odds: number;
  shots: [number, number];
  hits: [number, number];
  /** Seconds until the first hit on the other hull, or -1. */
  first: [number, number];
  left: [number, number];
  audit: number;
}
/** From war.ts, which keeps it to itself. */
const through = (hits: number, shields: number) => (hits * hits) / Math.max(1, hits + 20 * shields);
const DISTANCES = [30, 45, 60, 80];
/** How far each ship starts turned away, in degrees. */
const TURNS = [
  [0, 0],
  [90, -90],
  [180, 180],
];
function duel({ name, a, b, holds }: Setup, far: number, turned: number[], swap: boolean): Duel {
  const scene = arena();
  const { state } = scene;
  const side = (fit: Fit, seat: number) => {
    const left = seat === 0;
    return place(scene, seat, warship(fit), left ? 0 : far, (left ? 0 : TURN / 2) + Math.round((turned[seat] * TURN) / 360));
  };
  const first = side(swap ? b : a, 0),
    second = side(swap ? a : b, 1);
  const [one, two] = swap ? [second, first] : [first, second];
  const still = holds === 'a' ? one : holds === 'b' ? two : null;
  if (still) still.stance = 'defend';
  const whole = [one, two].map((h) => h.parts.reduce((n, p) => n + p.hp, 0));
  step(state);
  const [we, they] = [one, two].map((h, i) => force([viewFor(state, h.owner).ships[[one, two][i].id]]));
  const odds = (through(we.hits, they.shields) * we.takes) / Math.max(1, through(they.hits, we.shields) * they.takes);
  const shots: [number, number] = [0, 0],
    hits: [number, number] = [0, 0],
    opened: [number, number] = [-1, -1];
  const fired = new Set<number>(),
    landed = new Set<number>();
  const begin = state.tick;
  let up = [true, true];
  while (up[0] && up[1] && state.tick - begin < 3000) {
    if (state.tick % 5 === 0) {
      if (first !== still) command(state, first, second);
      if (second !== still) command(state, second, first);
    }
    advance(state);
    for (const s of state.shots) {
      if (s.weapon === 'interceptor') continue;
      const i = s.owner === one.owner ? 0 : 1;
      if (!fired.has(s.id)) (fired.add(s.id), shots[i]++);
      if (s.result !== 'hit' || landed.has(s.id)) continue;
      landed.add(s.id);
      if (!hits[i]++) opened[i] = (state.tick - begin) / 10;
    }
    up = [armedNow(one), armedNow(two)];
  }
  const left = [one, two].map((h, i) => h.parts.reduce((n, p) => n + p.hp, 0) / whole[i]) as [number, number];
  return {
    name,
    far,
    turned,
    winner: up[0] === up[1] ? 'none' : up[0] ? 'a' : 'b',
    seconds: (state.tick - begin) / 10,
    odds,
    shots,
    hits,
    first: opened,
    left,
    audit: problems(state).length,
  };
}
const setups: Setup[] = [];
const guns = (t: Gun, n: number): Fit => ({ guns: { [t]: n } });
for (const [light, heavy, word] of [
  ['cannon', 'heavyCannon', 'cannon'],
  ['beam', 'heavyBeam', 'beam'],
] as const) {
  for (const [n, m] of [[1, 1], [2, 1], [3, 1], [4, 2], [6, 2], [8, 4]])
    setups.push({ group: 'Light against heavy, nothing else', name: `${n} light ${word}${n > 1 ? 's' : ''} : ${m} heavy`, a: guns(light, n), b: guns(heavy, m) });
  for (const [what, extra] of [
    ['a light shield each', { shield: 1 }],
    ['a heavy shield each', { heavyShield: 1 }],
    ['an interceptor each', { interceptor: 1 }],
    ['a light shield and an interceptor each', { shield: 1, interceptor: 1 }],
    ['two interceptors each', { interceptor: 2 }],
  ] as const)
    if (word === 'cannon' || !('interceptor' in extra))
      setups.push({ group: 'Same width of guns, same protection', name: `4 light ${word}s : 2 heavy, ${what}`, a: { ...guns(light, 4), ...extra }, b: { ...guns(heavy, 2), ...extra } });
}
/** Light guns for the money of two heavy ones, as prices are now. There is room for eight. */
const worth = (light: Gun, heavy: Gun) => Math.min(8, Math.round((2 * cost(heavy)) / cost(light)));
for (const [light, heavy, word] of [
  ['cannon', 'heavyCannon', 'cannon'],
  ['beam', 'heavyBeam', 'beam'],
] as const)
  for (const [what, extra] of [
    ['nothing else', {}],
    ['a light shield each', { shield: 1 }],
    ['a heavy shield each', { heavyShield: 1 }],
    ['a light shield and an interceptor each', { shield: 1, interceptor: 1 }],
  ] as const)
    setups.push({ group: 'Same money in guns, same protection', name: `${worth(light, heavy)} light ${word}s : 2 heavy, ${what}`, a: { ...guns(light, worth(light, heavy)), ...extra }, b: { ...guns(heavy, 2), ...extra } });
// What a rival builds: one or two light cannons and a light shield.
for (const [n, m] of [[1, 1], [2, 1], [2, 2]])
  setups.push({ group: 'A rival’s main ship against heavy cannons', name: `${n} light cannon${n > 1 ? 's' : ''} : ${m} heavy, a light shield each`, a: { ...guns('cannon', n), shield: 1 }, b: { ...guns('heavyCannon', m), shield: 1 } });
const PARKED: Setup[] = ([
  ['cannon', 4, 'heavyCannon', 'cannon'],
  ['cannon', 6, 'heavyCannon', 'cannon'],
  ['beam', 4, 'heavyBeam', 'beam'],
  ['beam', 6, 'heavyBeam', 'beam'],
] as const).flatMap(([light, n, heavy, word]) =>
  (['a', 'b'] as const).map((holds) => ({ group: 'One side stays put', name: `${n} light ${word}s${holds === 'a' ? ' (parked)' : ''} : 2 heavy${holds === 'b' ? ' (parked)' : ''}`, a: guns(light, n), b: guns(heavy, 2), holds })),
);
setups.push(...PARKED);
const FULL: Record<Gun, number> = { cannon: 4, heavyCannon: 2, beam: 4, heavyBeam: 2 };
for (const [i, s] of GUNS.entries())
  for (const t of GUNS.slice(i + 1)) {
    if (def(s).family === def(t).family) continue;
    for (const [what, extra] of [['', {}], [', a light shield each', { shield: 1 }], [', light shield and interceptor each', { shield: 1, interceptor: 1 }]] as const)
      setups.push({ group: 'Cannons against beams, same width', name: `${FULL[s]} ${def(s).name.toLowerCase()}s : ${FULL[t]} ${def(t).name.toLowerCase()}s${what}`, a: { ...guns(s, FULL[s]), ...extra }, b: { ...guns(t, FULL[t]), ...extra } });
  }
// About the same money in shields and then half as much again, on ships with the same guns.
for (const n of [3, 4])
  for (const t of ['cannon', 'heavyCannon', 'heavyBeam'] as const)
    setups.push({ group: 'Shields, with the same guns', name: `${n} light shields : 1 heavy, ${FULL[t]} ${def(t).name.toLowerCase()}s each`, a: { ...guns(t, FULL[t]), shield: n }, b: { ...guns(t, FULL[t]), heavyShield: 1 } });

// --- One gun crew against a target that never breaks ---

/** Runs one side against a dummy that is whole again after every tick, and tells what got through. */
function range(gun: Fit, target: Fit, { reactors = 2, long = 0, crews = 2, seconds = 120, turned = 0, far = 30, targetReactors = 1 } = {}) {
  const scene = arena();
  const { state } = scene;
  let modules = warship(gun, reactors);
  if (long) {
    // The guns go to the end of a long corridor.
    modules = modules.map((m) => (m.x >= 3 ? { ...m, x: m.x + long } : m));
    modules.push(...row(3, 0, long, 1, 0), ...row(2 + long, -4, 10, 0, 1).filter((c) => c.y !== 0));
  }
  if (crews === 1) modules = modules.filter((m) => m.type !== 'quarters' || m.y !== -4);
  // It waits far away until the target is ready, or it would open fire by itself.
  const a = place(scene, 0, modules, 0, 0);
  a.y -= 240 * CELL;
  const b = place(scene, 1, warship({ ...target, guns: {} }, targetReactors), far + long, TURN / 2);
  b.stance = 'hold';
  const shields = planOf(b).shields;
  const ready = () => shields.every((s) => scene.module(b, s).staff!.have === 1 && s.energy === defOf(s).energy!.store);
  // Shields are manned and full before the first shot, and everything else as well.
  for (let i = 0; i < 1200 && !(ready() && planOf(b).reactors.every((r) => r.energy >= 1500) && i > 200); i++) {
    b.provoked = { hull: a.id, tick: state.tick };
    step(state);
  }
  if (!ready()) throw new Error('The target never got ready');
  Object.assign(a, { x: 0, y: b.y, heading: Math.round((turned * TURN) / 360), spin: 0 });
  step(state);
  const aim = b.parts.find((p) => p.type === 'corridor' && p.x === 2 && p.y === 0)!;
  perform(state, 0, { type: 'attack', ship: a.id, target: b.id, module: aim.id });
  const start = state.tick;
  // Far more strength than real, so that nothing of a big hit is lost.
  const full = b.parts.map((part) => ({ part, hp: 5000, made: [...part.made] }));
  for (const f of full) f.part.hp = f.hp;
  const seen = new Set<number>(),
    over = new Set<number>();
  let shots = 0,
    leaked = 0,
    first = -1,
    opened = -1,
    before = 0;
  while (state.tick - start < seconds * 10) {
    // The store never runs dry, so only carrying can hold the guns up.
    for (const p of a.parts) if (p.store) put(p, STEEL, Math.max(0, 100 - stored(p, STEEL)));
    const was = full.reduce((n, f) => n + f.part.hp, 0);
    advance(state);
    for (const s of state.shots) {
      if (s.owner !== 0) continue;
      if (!seen.has(s.id)) {
        seen.add(s.id);
        shots++;
        if (first < 0) first = (state.tick - start) / 10;
      }
      if (s.result !== 'flying' && !over.has(s.id)) {
        over.add(s.id);
        if (s.result === 'hit' && opened < 0) (opened = (state.tick - start) / 10 - first), (before = over.size - 1);
      }
    }
    leaked += was - full.reduce((n, f) => n + f.part.hp, 0);
    for (const f of full) Object.assign(f.part, { hp: f.hp, made: [...f.made] });
  }
  return { shots, leaked, first, opened, before };
}

// --- Output ---

const table = (head: string[], rows: (string | number)[][]) =>
  console.log(['', head, head.map(() => '---'), ...rows].map((r) => (Array.isArray(r) ? '| ' + r.join(' | ') + ' |' : r)).join('\n'));
const title = (text: string) => console.log('\n### ' + text);
const each = (t: Gun, n: number) => `${n} ${def(t).name.toLowerCase()}${n > 1 ? 's' : ''}`;

function numbers() {
  title('What is in the catalogue');
  table(
    ['Gun', 'Damage', 'Seconds', 'Damage/s', 'Steel, energy a shot', 'Damage per steel', 'Damage per energy', 'Range', 'Arc', 'Strength', 'Cells', 'Posts', 'Value', 'Damage/s per 100 value', 'per cell', 'per operator'],
    GUNS.map((t) => {
      const { weapon: w, integrity, posts, w: x, h } = def(t);
      const dps = w!.damage / w!.reload;
      return [def(t).name, w!.damage, w!.reload, dps.toFixed(1), `${w!.steel}, ${w!.energy}`, w!.steel ? (w!.damage / w!.steel).toFixed(0) : '–', (w!.damage / w!.energy).toFixed(2), w!.range / CELL, Math.round((w!.arc * 720) / TURN) + '°', integrity, x * h, posts!.length, cost(t), ((dps * 100) / cost(t)).toFixed(1), (dps / (x * h)).toFixed(1), (dps / posts!.length).toFixed(1)];
    }),
  );
  table(
    ['Shield', 'Stores', 'Energy per damage', 'Takes when full', 'Radius', 'Strength', 'Cells', 'Posts', 'Value', 'Takes per 100 value', 'per cell'],
    (['shield', 'heavyShield'] as const).map((t) => {
      const { shield: s, energy, integrity, posts, w, h } = def(t);
      const takes = energy!.store / s!.energyPerDamage;
      return [def(t).name, energy!.store, s!.energyPerDamage, takes.toFixed(0), s!.radius / CELL, integrity, w * h, posts!.length, cost(t), ((takes * 100) / cost(t)).toFixed(0), (takes / (w * h)).toFixed(0)];
    }),
  );
  console.log(`\nThe hull all ships in the duels share is worth ${warship({ guns: {} }).reduce((n, m) => n + cost(m.type), 0)} without guns, shields and interceptors. An interceptor is worth ${cost('interceptor')}.`);
  title('Hits to stop a module, and to destroy it');
  console.log('A module stops working below 30% strength. What a hit has left over is lost. Beams burn without gaps, so for them it is seconds.');
  const targets: ModuleType[] = ['corridor', 'plating', 'cannon', 'heavyCannon', 'beam', 'heavyBeam', 'shield', 'heavyShield', 'command', 'reactor', 'quarters', 'storage', 'thruster', 'warpCore'];
  table(
    ['Module', 'Strength', ...GUNS.map((t) => def(t).name)],
    targets.map((t) => {
      const hp = def(t).integrity;
      return [def(t).name, hp, ...GUNS.map((g) => { const w = def(g).weapon!; const d = w.damage; if (def(g).family === 'Beams') return `${((hp * 0.7 * w.reload) / d).toFixed(0)} s / ${((hp * w.reload) / d).toFixed(0)} s`; let n = 0; while ((hp - n * d) * 10 >= hp * 3) n++; return `${n} / ${Math.ceil(hp / d)}`; })];
    }),
  );
}
function duels(results: Duel[]) {
  title('Duels');
  console.log(`Same hull, crew, reactors and orders on both sides. Each line is ${DISTANCES.length * TURNS.length * 2} duels: ${DISTANCES.join(', ')} cells apart, facing each other, sideways and turned away, and both sides swapped. It ends when one has no working gun or cabin, or after 5 minutes.`);
  const all = setups.filter((s) => results.some((r) => r.name === s.name));
  for (const group of new Set(all.map((s) => s.group))) {
    console.log('\n**' + group + '**');
    table(
      ['First : second', 'Won', 'Nobody', 'Half ended by', 'Hits of shots', 'Left of the winner', 'Gun and shield value', 'A rival’s odds', 'Rival right'],
      all.filter((s) => s.group === group).map((s) => {
        const list = results.filter((r) => r.name === s.name);
        const won = (w: string) => list.filter((r) => r.winner === w).length;
        const sum = (read: (r: Duel) => number) => list.reduce((n, r) => n + read(r), 0);
        const times = list.map((r) => r.seconds).sort((x, y) => x - y);
        const value = (f: Fit) => GUNS.reduce((n, t) => n + (f.guns[t] ?? 0) * cost(t), 0) + (f.shield ?? 0) * cost('shield') + (f.heavyShield ?? 0) * cost('heavyShield') + (f.interceptor ?? 0) * cost('interceptor');
        const winners = list.filter((r) => r.winner !== 'none');
        const left = winners.reduce((n, r) => n + r.left[r.winner === 'a' ? 0 : 1], 0) / Math.max(1, winners.length);
        const right = winners.filter((r) => r.odds > 1 === (r.winner === 'a')).length;
        const share = (i: 0 | 1) => Math.round((100 * sum((r) => r.hits[i])) / Math.max(1, sum((r) => r.shots[i]))) + '%';
        return [s.name, `${won('a')} : ${won('b')}`, won('none'), times[Math.floor(times.length / 2)].toFixed(0) + ' s', `${share(0)} : ${share(1)}`, winners.length ? Math.round(left * 100) + '%' : '–', `${value(s.a)} : ${value(s.b)}`, (sum((r) => r.odds) / list.length).toFixed(2), winners.length ? `${right} of ${winners.length}` : '–'];
      }),
    );
  }
  console.log('\n**Where the fight starts** (wins of the light side out of 2 per field, then the seconds until the first hit by light and by heavy)');
  table(
    ['First : second', ...DISTANCES.map((far) => `${far} cells apart, facing`), 'Sideways, all distances', 'Turned away, all distances'],
    ['4 light cannons : 2 heavy', '6 light cannons : 2 heavy', '4 light beams : 2 heavy', '6 light beams : 2 heavy', ...PARKED.map((p) => p.name)].flatMap((name) => {
      const list = results.filter((r) => r.name === name);
      if (!list.length) return [];
      const tell = (some: Duel[]) => {
        const mean = (i: 0 | 1) => {
          const all = some.map((r) => r.first[i]).filter((n) => n >= 0);
          return all.length ? (all.reduce((x, y) => x + y, 0) / all.length).toFixed(0) + ' s' : 'never';
        };
        return `${some.filter((r) => r.winner === 'a').length} of ${some.length}; ${mean(0)}, ${mean(1)}`;
      };
      return [[name, ...DISTANCES.map((far) => tell(list.filter((r) => r.far === far && !r.turned[0]))), ...[90, 180].map((t) => tell(list.filter((r) => r.turned[0] === t)))]];
    }),
  );
  const bad = results.filter((r) => r.audit).length;
  console.log(`\n${results.length} duels, audit problems in ${bad}.`);
}
function shields() {
  title('Shields under fire');
  console.log('The ship behind the shield has one reactor and 20 bots, everything full, and does not shoot. 60 seconds from the first shot.');
  table(
    ['Guns', 'Damage/s', ...['1 light shield', '3 light shields', '1 heavy shield', '1 interceptor', '2 interceptors'].map((s) => s + ': first hit through, damage let through')],
    ([['cannon', 2], ['heavyCannon', 1], ['cannon', 4], ['heavyCannon', 2], ['beam', 2], ['heavyBeam', 1], ['beam', 4], ['heavyBeam', 2]] as const).map(([t, n]) => {
      const w = def(t).weapon!;
      const all = (n * w.damage * 60) / w.reload;
      return [each(t, n), ((n * w.damage) / w.reload).toFixed(0), ...([{ shield: 1 }, { shield: 3 }, { heavyShield: 1 }, { interceptor: 1 }, { interceptor: 2 }] as const).map((p) => {
        const r = range(guns(t, n), { guns: {}, ...p }, { seconds: 62 });
        return `${r.opened < 0 ? 'never' : r.opened.toFixed(0) + ' s, after ' + r.before}, ${Math.round((100 * r.leaked) / all)}%`;
      })];
    }),
  );
}
function supply() {
  title('How much of its fire a ship can keep up');
  console.log('Damage in 3 minutes to a target that never breaks, from the first shot on, next to what the catalogue promises. The storage room never runs out of steel.');
  table(
    ['Guns', 'Damage/s on paper', 'Energy/s, steel/min wanted', '2 reactors, 20 bots, short way', '1 reactor, 10 bots, short way', '1 reactor, 10 bots, 12 cells farther'],
    ([['cannon', 2], ['heavyCannon', 1], ['cannon', 4], ['heavyCannon', 2], ['cannon', 8], ['heavyCannon', 4], ['beam', 2], ['heavyBeam', 1], ['beam', 4], ['heavyBeam', 2], ['beam', 8], ['heavyBeam', 4]] as const).map(([t, n]) => {
      const w = def(t).weapon!;
      return [each(t, n), ((n * w.damage) / w.reload).toFixed(0), `${((n * w.energy) / w.reload).toFixed(0)}, ${((n * w.steel * 60) / w.reload).toFixed(0)}`, ...[{}, { reactors: 1, crews: 1 }, { reactors: 1, crews: 1, long: 12 }].map((o) => {
        const seconds = 180;
        const r = range(guns(t, n), { guns: {} }, { seconds, ...o });
        // A beam burns without gaps. A cannon has done its damage with every shot, and the last one may still be on its way.
        const most = def(t).family === 'Beams' ? (n * w.damage * (seconds - r.first)) / w.reload : n * w.damage * Math.floor((seconds - r.first) / w.reload + 1);
        return `${Math.round((100 * r.leaked) / most)}%`;
      })];
    }),
  );
}
function turning() {
  title('A target beside or behind');
  console.log('Seconds from the order to the first shot, target 30 cells away and standing still. The guns have two reactors and full stores.');
  table(
    ['Guns', 'In front', '60° off', '100° off', 'Behind'],
    ([['cannon', 4], ['heavyCannon', 2], ['beam', 4], ['heavyBeam', 2]] as const).map(([t, n]) => [
      each(t, n),
      ...[0, 60, 100, 180].map((turned) => range(guns(t, n), { guns: {} }, { turned, seconds: 30 }).first.toFixed(1)),
    ]),
  );
}

/** Every ship in the study can really be built, and everything on it can be reached and gets its bots. */
async function check() {
  const { validate } = await import('../../src/games/belt-foundry/ui/plan');
  for (const { name, a, b } of setups)
    for (const fit of [a, b]) {
      const modules = warship(fit);
      const { problem } = validate(modules, 'ship');
      const scene = arena();
      const hull = place(scene, 0, modules, 0, 0);
      hull.provoked = { hull: 1, tick: scene.state.tick };
      scene.run(150);
      const bad = Object.values(scene.own(hull).modules).filter((m) => m.status.blockers.some((x) => x.code !== 'noTarget'));
      if (problem || bad.length) console.log(name, problem, bad.map((m) => m.type + ' ' + m.x + ' ' + m.y + ' ' + m.status.blockers.map((x) => x.code)));
    }
  console.log('checked', setups.length * 2, 'ships');
}

// --- Running it ---

const picked = new RegExp(option('setups') || '.');
const jobs = setups.flatMap((s, i) => (picked.test(s.group + ': ' + s.name) ? [i] : [])).flatMap((i) => DISTANCES.flatMap((far) => TURNS.flatMap((turned) => [false, true].map((swap) => ({ i, far, turned, swap })))));
if (args[0] === 'work') {
  for await (const line of createInterface({ input: process.stdin })) {
    const j = JSON.parse(line) as (typeof jobs)[number];
    process.stdout.write(JSON.stringify(duel(setups[j.i], j.far, j.turned, j.swap)) + '\n');
  }
} else {
  const only = args[0] && !args[0].startsWith('--') ? args[0] : '';
  const wants = (name: string) => !only || only === name;
  if (tough) console.log('With a rule the game does not have: intercepting a heavy shell takes half its damage, and only a second time stops it');
  if (change) console.log('With other values: ' + change);
  if (only === 'check') await check();
  if (wants('numbers')) numbers();
  if (wants('duels')) {
    const queue = [...jobs];
    const results: Duel[] = [];
    await Promise.all(
      Array.from({ length: +option('jobs') || Math.max(1, cpus().length - 1) }, async () => {
        const child = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), 'work', ...(change ? ['--change', change] : []), ...(tough ? ['--tough'] : [])], { stdio: ['pipe', 'pipe', 'inherit'] });
        const answers = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
        for (let job = queue.shift(); job; job = queue.shift()) {
          child.stdin.write(JSON.stringify(job) + '\n');
          results.push(JSON.parse((await answers.next()).value as string));
        }
        child.stdin.end();
      }),
    );
    duels(results);
    if (option('json')) writeFileSync(option('json'), JSON.stringify(results));
  }
  if (wants('shields')) shields();
  if (wants('supply')) supply();
  if (wants('turning')) turning();
}
