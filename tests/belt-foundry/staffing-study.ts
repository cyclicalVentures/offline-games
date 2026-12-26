/**
 * What the same ships get done with the way bots are shared between posts and carrying. Also runs on a
 * copy of older code, to compare the two line by line:
 *
 *   npx tsx tests/belt-foundry/staffing-study.ts [--only mining] [--json file]
 */
import { writeFileSync } from 'node:fs';
import { CELL, GOODS, MADE, MODULES, RECIPES, type MadeGood, type ModuleType, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { crewOf, staffed } from '../../src/games/belt-foundry/core/staff';
import { put, stored } from '../../src/games/belt-foundry/core/store';
import { takeFrom } from '../../src/games/belt-foundry/core/crew';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { Scene, at, UNARMED } from './scene';

const option = (name: string) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? '' : process.argv[i + 1];
};
/** A hall with rooms on both sides. */
export function hall(rooms: ModuleType[], { quarters = 1, stores = 2, reactors = 1, thrusters = 1 } = {}): Placed[] {
  const list: Placed[] = [at('airlock', -1, 0, 2)];
  const end = [0, 0];
  const put = (type: ModuleType) => {
    const { w, h, floor } = MODULES[type];
    // Guns stand on one side and look away from the hall, everything else lies along it.
    const gun = !!MODULES[type].weapon;
    const [wide, deep] = gun ? [h, w] : [w, h];
    const side = gun || end[0] <= end[1] ? 0 : 1;
    const y = side ? 1 : -deep;
    list.push(at(type, end[side], y, gun ? 3 : side && floor === 'machine' ? 2 : 0));
    end[side] += wide;
  };
  put('command');
  for (let i = 0; i < reactors; i++) put('reactor');
  for (let i = 0; i < quarters; i++) put('quarters');
  for (let i = 0; i < stores; i++) put('storage');
  rooms.forEach(put);
  const long = Math.max(...end);
  for (let x = 0; x < long; x++) list.push(at('corridor', x, 0));
  for (let i = 0; i < thrusters; i++) list.push(at('thruster', -2, i % 2 ? 1 + (i >> 1) : -1 - (i >> 1), 2));
  return list;
}
const many = (type: ModuleType, n: number): ModuleType[] => Array(n).fill(type);
const feed = (good: MadeGood, n: number): Stock => Object.fromEntries(Object.entries(RECIPES[good].inputs).map(([g, k]) => [g, k! * n]));

interface Case {
  name: string;
  design: Placed[];
  cargo?: Stock;
  recipe?: MadeGood;
  mine?: boolean;
  fly?: boolean;
  fight?: boolean;
  drained?: boolean;
  seconds?: number;
}
const cases: Case[] = [
  { name: 'factory 2, 10 bots', design: hall(many('fab1', 2)), recipe: 'wire', cargo: feed('wire', 40) },
  { name: 'factory 4, 10 bots', design: hall(many('fab1', 4)), recipe: 'wire', cargo: feed('wire', 40) },
  { name: 'factory 8, 10 bots', design: hall(many('fab1', 8), { stores: 3 }), recipe: 'wire', cargo: feed('wire', 60) },
  { name: 'factory 8, 30 bots', design: hall(many('fab1', 8), { stores: 3, quarters: 3, reactors: 2 }), recipe: 'wire', cargo: feed('wire', 90) },
  { name: 'assembly 4, 10 bots', design: hall(many('fab2', 4)), recipe: 'motor', cargo: feed('motor', 24) },
  { name: 'assembly 4, 20 bots', design: hall(many('fab2', 4), { quarters: 2 }), recipe: 'motor', cargo: feed('motor', 24) },
  { name: 'little power, 6 fabricators, 20 bots', design: hall(many('fab2', 6), { quarters: 2, stores: 3 }), recipe: 'truss', cargo: feed('truss', 40), drained: true },
  { name: 'mining, first ship', design: [...UNARMED.modules], mine: true },
  { name: 'flying, 6 thrusters, 10 bots', design: hall(many('fab1', 1), { thrusters: 4 }), fly: true },
  { name: 'fight, 4 cannons, 10 bots', design: hall(many('cannon', 4)), fight: true, cargo: { steel: 200 } },
  { name: 'fight, 9 light beams, 10 bots', design: hall(many('beam', 9)), fight: true, cargo: { steel: 40 } },
  { name: 'fight, 4 heavy cannons, 10 bots', design: hall(many('heavyCannon', 4)), fight: true, cargo: { steel: 200 } },
  { name: 'fight, 4 heavy beams, 20 bots', design: hall(many('heavyBeam', 4), { quarters: 2, reactors: 2 }), fight: true, cargo: { steel: 40 } },
  { name: 'fight and factory, 10 bots', design: hall([...many('cannon', 3), ...many('fab1', 3)]), fight: true, recipe: 'wire', cargo: { steel: 120, copper: 100 } },
  { name: 'idle, first ship', design: [...UNARMED.modules], cargo: {} },
];

function run({ name, design, cargo, recipe, mine, fly, fight, drained, seconds = +(option('seconds') || 90) }: Case) {
  const scene = new Scene({ players: fight ? 2 : 1, seed: 5, empty: !mine });
  const { state } = scene;
  let hull: Hull;
  if (mine) hull = scene.hull();
  else hull = scene.ship(design, { cargo, dx: fight ? 200 : 0, dy: 40 });
  const fabs = hull.parts.filter((p) => p.fab),
    stores = hull.parts.filter((p) => p.store);
  for (const part of fabs) if (recipe) scene.ok({ type: 'setRecipe', ship: hull.id, module: part.id, good: recipe, limit: null });
  if (drained) for (const part of hull.parts) if (part.energy) scene.drain(part);
  if (mine) {
    scene.ok({ type: 'setCollect', ship: hull.id, on: true });
    const [rock] = [...state.rocks].sort((a, b) => Math.hypot(a.x - hull.x, a.y - hull.y) - Math.hypot(b.x - hull.x, b.y - hull.y));
    scene.ok({ type: 'mine', ship: hull.id, rock: rock.id, queue: false });
  }
  if (fly) scene.ok({ type: 'move', ship: hull.id, x: hull.x - 900 * CELL, y: hull.y, heading: null, queue: false });
  let target: Hull | undefined;
  if (fight) {
    // In open space, in front of an unarmed ship that never breaks.
    target = scene.ship(UNARMED.modules, { seat: 1 });
    Object.assign(hull, { x: 0, y: 300 * CELL });
    Object.assign(target, { x: 0, y: 274 * CELL });
    for (const h of state.hulls) h.stance = 'hold';
    scene.run(80);
    scene.ok({ type: 'attack', ship: hull.id, target: target.id, module: target.parts.find((p) => p.type === 'plating')!.id });
  }
  const start = { x: hull.x, made: { ...bags(state.ledger.produced) }, fired: total(state.ledger.fired), used: state.ledger.energyUsed };
  let changes = 0,
    carrying = 0,
    posts = 0,
    running = 0,
    empty = 0,
    idle = 0,
    firing = 0;
  const last = new Map<number, string>();
  const ticks = seconds * 10;
  for (let i = 0; i < ticks; i++) {
    if (target) {
      for (const part of target.parts) part.hp = MODULES[part.type].integrity;
    }
    // Neither ore nor space ever runs out, so only the bots count.
    if (recipe && i % 10 === 0)
      for (const good of GOODS) {
        const g = GOODS.indexOf(good),
          need = RECIPES[recipe].inputs[good];
        const all = () => stores.reduce((n, p) => n + stored(p, g), 0);
        for (const p of stores) {
          const n = need ? Math.max(0, 60 - all()) : good === recipe ? Math.min(0, 40 - all()) : 0;
          state.ledger.start[g] += n > 0 ? put(p, g, n) : -takeFrom(p, g, -n);
        }
      }
    const before = hull.parts.map((p) => p.energy);
    scene.run(1);
    for (const bot of crewOf(state, hull)) {
      const { job } = bot;
      const now = !job ? '' : job.task === 'operate' && job.to !== 'depot' && 'part' in job.to ? 'post' + job.to.part : 'carry';
      const old = last.get(bot.id);
      if (now.startsWith('post') && old !== undefined && old !== now) changes++;
      last.set(bot.id, now);
      if (!job) idle++;
      else if (job.task === 'operate') posts++;
      else carrying++;
    }
    running += fabs.filter((p) => p.fab!.left && staffed(state, p) >= MODULES[p.type].posts!.length && p.energy > 0).length;
    hull.parts.forEach((p, k) => {
      if (MODULES[p.type].energy && p.energy <= 0) empty++;
      if (MODULES[p.type].weapon && p.energy < before[k]) firing++;
    });
  }
  const bots = crewOf(state, hull).length;
  const made = Object.entries(bags(state.ledger.produced)).reduce((sum, [g, n]) => sum + n - (start.made[g] ?? 0), 0);
  return {
    name,
    bots,
    made,
    running: +(running / ticks).toFixed(2),
    shots: firing,
    mined: mine ? total(hull.parts.flatMap((p) => p.store?.map((s) => s?.[1] ?? 0) ?? [])) : 0,
    way: fly ? Math.round(Math.abs(hull.x - start.x) / CELL) : 0,
    empty: +(empty / ticks).toFixed(2),
    posts: +(posts / ticks).toFixed(1),
    carrying: +(carrying / ticks).toFixed(1),
    idle: +(idle / ticks).toFixed(1),
    /** Times a bot took up a post, for each bot and minute. */
    changes: +((changes * 60) / seconds / bots).toFixed(2),
  };
}
const total = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const bags = (list: readonly number[]): Record<string, number> => Object.fromEntries(list.map((n, i) => [i, n]));
void MADE;

const only = option('only'),
  not = option('not');
const results = cases.filter((c) => c.name.includes(only) && !(not && c.name.includes(not))).map(run);
console.table(Object.fromEntries(results.map(({ name, ...rest }) => [name, rest])));
if (option('json')) writeFileSync(option('json'), JSON.stringify(results));
