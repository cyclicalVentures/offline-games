/**
 * Has a player's ship build another one from a blueprint, with everything for it aboard, and says whether it gets done.
 *
 *   npx tsx tests/belt-foundry/new-ship.mts
 *
 * In 0.13.0 some legal blueprints stood still half built: the first ship stopped helping once the new one had bots, even when
 * those could not get out yet, or the new airlock ended up out of reach. Fixed after it, so all of these get done.
 */
import { CELL, GOODS, STARTER, addStock, bomOf, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { hullsOf } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { step } from '../../src/games/belt-foundry/core/step';
import { GUARD } from '../../src/games/belt-foundry/core/rivals/first/guard';
import { MAIN, MAIN_BOW, WARDEN, WARDEN_BOW, draw, wrong } from './lab/ships';
import { Scene } from './scene';

const ships: [string, readonly Placed[]][] = [
  ['Prospector, the first ship', STARTER.modules],
  ['Warden of 0.13.0', WARDEN],
  ['second ship of the present rivals', GUARD.modules],
  ['the same parts with the airlock at the bow', WARDEN_BOW],
  ['a big ship with the airlock at the bow', MAIN_BOW],
];
/** How far off it is laid out, in cells. The way of the bots decides what gets built first. */
const PLACES = [34, 36, 38, 40, 42, 44];
for (const [name, modules] of ships) {
  if (wrong(modules).length) throw Error(`${name}: ${wrong(modules).join(', ')}`);
  const done: string[] = [],
    stuck: string[] = [];
  let shown = '';
  for (const far of PLACES) {
    const scene = new Scene({ players: 1 });
    const { state } = scene;
    const bill = modules.reduce((sum, m) => addStock(sum, bomOf(m.type, { bom: {} as never })), {} as Stock);
    // The guns of the first ship load some steel for themselves. It has room for all of it.
    const room: Placed[] = [0, 1, 2, 3].map((i) => ({ type: 'storage', x: -8, y: -8 - 2 * i, rot: 0 }));
    const yard = scene.ship([...MAIN, ...room, ...room.flatMap((r): Placed[] => [{ type: 'corridor', x: -5, y: r.y + 1, rot: 0 }, { type: 'corridor', x: -5, y: r.y, rot: 0 }]), { type: 'corridor', x: -5, y: -6, rot: 0 }], {
      cargo: addStock({ ...bill }, { steel: 100, wire: 20, polymer: 10, coolant: 10 }),
    });
    Object.assign(yard, { x: 0, y: 330 * CELL, heading: 0, collect: false });
    if (problems(state).length) throw Error('Before it begins: ' + problems(state).join(', '));
    const answer = perform(state, 0, { type: 'buildShip', near: yard.id, x: far * CELL, y: 330 * CELL, heading: 0, blueprint: { name: 'New', modules: [...modules] } });
    if (!answer.ok) {
      stuck.push(`${far}: refused, ${answer.code}`);
      continue;
    }
    const fresh = hullsOf(state, 0).at(-1)!;
    while (state.tick < 9000 && fresh.ghosts.length) step(state);
    if (problems(state).length) throw Error(problems(state).join(', '));
    if (!fresh.ghosts.length) {
      done.push((state.tick / 600).toFixed(1));
      continue;
    }
    const own = state.corps[0].bots.filter((b) => b.home === fresh.id);
    const short = GOODS.flatMap((g, i) => {
      const n = fresh.ghosts.reduce((sum, ghost) => sum + (bomOf(ghost.type, { bom: {} as never })[g] ?? 0) - ghost.made[i], 0);
      return n > scene.stock(yard, g) ? [`${g} ${n - scene.stock(yard, g)}`] : [];
    });
    stuck.push(`${far}: ${fresh.parts.length} of ${modules.length} modules, ${own.filter((b) => !b.job).length} of its ${own.length} bots idle, first ship ${short.length ? 'is short of ' + short.join(', ') : 'has all that is missing'}`);
    shown ||= draw(fresh.parts);
  }
  console.log(`${name}: done at ${done.length} of ${PLACES.length} places${done.length ? ` after ${done.join(', ')} minutes` : ''}`);
  for (const s of stuck) console.log('  STANDS STILL after 15 minutes at ' + s);
  if (shown) console.log(shown + '\n');
}
