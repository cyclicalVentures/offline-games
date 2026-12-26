/** Test profile only. Puts one middle-sized ship with every kind of join, armor,
 * a damaged room and a part no bot can walk to into a saved solo match, and a
 * rival's ship beside it. The game goes on from there by itself. */
import { UNARMED } from './belt-foundry/unarmed';
import { GROWTH } from '../src/games/belt-foundry/core/rivals/first/growth';
import { GUARD } from '../src/games/belt-foundry/core/rivals/first/guard';
import { assemble } from '../src/games/belt-foundry/core/match';
import { defOf } from '../src/games/belt-foundry/core/hull';
import { Authority } from '../src/games/belt-foundry/net/authority';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import { CELL, GOODS, type Good, type Placed } from '../src/games/belt-foundry/shared';

const at = (type: Placed['type'], x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });

/** Only armor leads to the storage room and the shield at the front, so no bot gets there. */
export const ROOMY: readonly Placed[] = [
  ...UNARMED.modules.filter((m) => m.type !== 'wedge' || m.x !== 2),
  ...GROWTH.slice(0, 7).flatMap((s) => s.modules),
  at('corridor', -1, 5),
  at('corridor', 0, 5),
  at('corridor', 0, 4),
  at('cannon', 0, 3),
  at('plating', -7, -1),
  at('plating', -7, 1),
  at('plating', 2, -2),
  at('plating', 2, -3),
  at('corridor', 3, -3),
  at('storage', 3, -5),
  at('shield', 4, -3),
  at('storage', -7, 4, 1),
].filter((m, i, all) => all.findIndex((o) => o.x === m.x && o.y === m.y) === i);

export async function saveRooms() {
  const store = new BrowserStore();
  const [slot, ...more] = await store.list();
  if (!slot || more.length || slot.mode !== 'solo') throw Error('Expected an isolated solo test');
  const unlock = await store.hold(slot.match);
  try {
    const game = await Authority.restore(store, slot.match);
    const { state } = game;
    const first = state.hulls.find((h) => h.owner === 0)!;
    const cargo = { iron: 80, copper: 60, silica: 40, ice: 20, carbon: 60 };
    const hull = assemble(state, 0, 'Prospector', ROOMY, cargo);
    Object.assign(hull, { x: first.x, y: first.y, heading: first.heading, collect: false });
    state.hulls = state.hulls.filter((h) => h !== first);
    state.corps[0].bots = state.corps[0].bots.filter((b) => b.home === hull.id);
    const recipes: Good[] = ['steel', 'wire', 'polymer'];
    hull.parts.filter((p) => p.fab).forEach((p, i) => (p.fab!.good = GOODS.indexOf(recipes[i])));
    // Without thrusters it stays where it is.
    const visitor = assemble(state, 1, 'Warden', GUARD.modules.filter((m) => m.type !== 'thruster'), { steel: 30 });
    Object.assign(visitor, { x: first.x + 17 * CELL, y: first.y - 2 * CELL, heading: first.heading });
    for (let i = 0; i < 60; i++) game.tick();
    // One room has a hole in it, two others a few scratches.
    for (const [type, part, turned] of [
      ['reactor', 0.35, 0],
      ['fab2', 0.6, 0],
      ['storage', 0.6, 1],
    ] as const) {
      const room = hull.parts.find((p) => p.type === type && p.rot === turned)!;
      room.hp = Math.round(defOf(room).integrity * part);
    }
    // A mixed hold, a full one, an empty one, and a turned one with a bit of everything.
    const [mixed, full, empty, turned] = hull.parts.filter((p) => p.store);
    const kinds: Good[] = ['iron', 'copper', 'silica', 'ice', 'carbon', 'steel', 'wire', 'polymer', 'wafer', 'coolant', 'truss', 'motor'];
    const stack = (good: Good, n: number): [number, number] => [GOODS.indexOf(good), n];
    mixed.store = [stack('iron', 20), stack('iron', 12), stack('copper', 20), null, stack('carbon', 17), stack('steel', 3), stack('silica', 9), null, null, stack('wire', 20), stack('wafer', 6), null];
    full.store = kinds.map((good) => stack(good, 20));
    empty.store = empty.store!.map(() => null);
    turned.store = kinds.map((good, i) => (i % 4 === 3 ? null : stack(good, i * 2 + 1)));
    await game.flush(true);
  } finally {
    unlock();
  }
}

/** The first ship with a thruster in every direction, an angled plate in every corner, and a storage room. */
export const EDGES: readonly Placed[] = [
  ...UNARMED.modules,
  ...[-5, -4, -3, -2].map((x) => at('corridor', x, 3)),
  at('corridor', -5, -3),
  at('thruster', -1, 3),
  at('thruster', -4, 4, 1),
  at('thruster', -4, -4, 3),
  // Something to fix a room to that is in the way of the first of these.
  at('plating', 0, 4),
  at('plating', 1, 4),
];
/** What a rival has aboard here must not show. The two ships differ in nothing else. */
export const VISITOR: readonly Placed[] = [
  ...GUARD.modules.filter((m) => m.type !== 'thruster'),
  at('batteryRoom', -4, 3),
];
/** The same ship at an odd angle, with a rival's beside it whose stores are full or empty. */
export async function saveEdges(full: boolean) {
  const store = new BrowserStore();
  const [slot] = await store.list();
  const unlock = await store.hold(slot.match);
  try {
    const game = await Authority.restore(store, slot.match);
    const { state } = game;
    const old = state.hulls.filter((h) => h.owner < 2);
    const first = old.find((h) => h.owner === 0)!;
    const hull = assemble(state, 0, 'Prospector', EDGES, { iron: 60, copper: 25, steel: 17 });
    Object.assign(hull, { x: first.x, y: first.y, heading: 6700, collect: false });
    const visitor = assemble(state, 1, 'Warden', VISITOR, full ? { steel: 100, nav: 20, core: 7, iron: 80 } : {});
    Object.assign(visitor, { x: first.x + 3 * CELL, y: first.y - 19 * CELL, heading: 9000 });
    for (const p of visitor.parts) if (p.type === 'batteryRoom') p.energy = full ? 3000 : 0;
    state.hulls = state.hulls.filter((h) => !old.includes(h));
    // Nor bots of the visitor, who would walk through the picture.
    for (const corp of state.corps) corp.bots = corp.bots.filter((b) => b.home !== visitor.id && !old.some((h) => h.id === b.home));
    await game.flush(true);
  } finally {
    unlock();
  }
}
