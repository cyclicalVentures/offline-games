/**
 * What a battery room is worth next to its alternatives, for the same ship in the same fight or at the same
 * work: nothing, a battery room of three sizes, a second reactor in front or behind.
 *
 *   npx tsx tests/belt-foundry/battery-study.ts [--seconds 20,60,120]
 */
import { CELL, GOOD_INFO, MODULES, type Good, type ModuleType, type Placed } from '../../src/games/belt-foundry/shared';
import { crewOf } from '../../src/games/belt-foundry/core/staff';
import { Scene, at } from './scene';

const option = (name: string, otherwise: string) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? otherwise : process.argv[i + 1];
};
const times = option('seconds', '30,90').split(',').map(Number);
const row = (x: number, n: number, y = 0) => Array.from({ length: n }, (_, i) => at('corridor', x + i, y));

/** Reactor and bunks at the back, a hall of 18 cells, and what needs energy in front. */
const hull = (...front: Placed[]): Placed[] => [
  at('airlock', -1, 0, 2),
  ...row(0, 22),
  at('command', 0, -2),
  at('reactor', 2, -2),
  at('quarters', 0, 1),
  at('quarters', 3, 1),
  at('storage', 6, 1),
  ...[-4, -3, -2, -1, 1, 2, 3].map((y) => at('corridor', 21, y)),
  ...front,
];
const fronts: Record<string, Placed[]> = {
  '4 heavy beams, 147 energy a second': [-4, -2, 0, 2].map((y) => at('heavyBeam', 22, y)),
  '8 light beams, 133 energy a second': [-4, -3, -2, -1, 0, 1, 2, 3].map((y) => at('beam', 22, y)),
  '4 heavy cannons, 15 energy a second': [-4, -2, 0, 2].map((y) => at('heavyCannon', 22, y)),
};
const store = MODULES.batteryRoom.battery!;
const extras: [string, Placed[], number?][] = [
  ['nothing', []],
  ['battery room 2,000', [at('batteryRoom', 16, 1)], 2000],
  ['battery room 3,000', [at('batteryRoom', 16, 1)], 3000],
  ['battery room 4,000', [at('batteryRoom', 16, 1)], 4000],
  ['2 battery rooms 3,000', [at('batteryRoom', 16, 1), at('batteryRoom', 18, 1)], 3000],
  ['reactor in front', [at('reactor', 16, 1)]],
  ['reactor behind', [at('reactor', 4, -2)]],
];
const worth = (type: ModuleType) => Object.entries(MODULES[type].bom).reduce((n, [good, k]) => n + k! * GOOD_INFO[good as Good].reference, 0);

function fight(front: Placed[], extra: Placed[], seconds: number) {
  const scene = new Scene({ players: 2 });
  const { state } = scene;
  const mine = scene.ship(hull(...front, ...extra), { cargo: { steel: 200 }, dx: 200, dy: 40 });
  const target = scene.ship([at('command', 0, 0), at('quarters', 0, 2), at('heavyCannon', 2, 0)], { seat: 1 });
  Object.assign(mine, { x: 0, y: 300 * CELL });
  Object.assign(target, { x: 32 * CELL, y: 300 * CELL });
  for (const h of state.hulls) h.stance = 'hold';
  // Long enough to fill everything, as before any real fight.
  for (const part of mine.parts) if (MODULES[part.type].battery) {
    state.ledger.energyMade += MODULES[part.type].battery!.store - part.energy;
    part.energy = MODULES[part.type].battery!.store;
  }
  scene.run(300);
  scene.ok({ type: 'attack', ship: mine.id, target: target.id, module: scene.part(target, 'heavyCannon').id });
  const guns = mine.parts.filter((p) => MODULES[p.type].weapon);
  let shots = 0;
  const seen = new Set<number>();
  for (let i = 0; i < seconds * 10; i++) {
    for (const part of target.parts) part.hp = MODULES[part.type].integrity;
    scene.run(1);
    for (const s of state.shots) if (s.owner === 0 && !seen.has(s.id)) (seen.add(s.id), shots++);
  }
  const best = guns.reduce((n, p) => n + (seconds * 1) / MODULES[p.type].weapon!.reload, 0);
  return { shots, share: shots / best, bots: crewOf(state, mine).length };
}
for (const [what, front] of Object.entries(fronts).filter(([k]) => k.includes(option('only', '')))) {
  console.log(`\n${what}, share of the shots they could fire, and shots`);
  for (const [name, extra, size] of extras) {
    if (size) store.store = size;
    const cost = extra.reduce((n, p) => n + worth(p.type), 0),
      mass = extra.reduce((n, p) => n + MODULES[p.type].mass, 0);
    console.log(
      name.padEnd(22),
      times.map((s) => {
        const { shots, share } = fight(front, extra, s);
        return `${s} s: ${Math.round(share * 100)}% (${shots})`.padEnd(18);
      }).join(''),
      `worth ${cost}, mass ${mass}`,
    );
  }
}
