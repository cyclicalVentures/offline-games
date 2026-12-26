/**
 * Dev test only. A saved match with an abandoned ship at some distance from the player: a rival ship that lost its
 * helm and its bot quarters, with cargo aboard. With `beside` every company has its ship in reach of it.
 */
import { Authority } from '../src/games/belt-foundry/net/authority';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import { CELL, MODULES, type ModuleDef } from '../src/games/belt-foundry/shared';
import { bag, pour } from '../src/games/belt-foundry/core/bag';
import { hurt } from '../src/games/belt-foundry/core/damage';
import { cargoOf, partCentre } from '../src/games/belt-foundry/core/hull';
import { insideOf } from '../src/games/belt-foundry/core/industry';
import { assemble } from '../src/games/belt-foundry/core/match';
import { put } from '../src/games/belt-foundry/core/store';
import type { Hull, State } from '../src/games/belt-foundry/core/state';
import { UNARMED } from './belt-foundry/unarmed';

/** Goods that were there from the start, so that the books stay right. */
function stock(state: State, hull: Hull, goods: ReturnType<typeof bag>) {
  goods.forEach((n, good) => {
    let left = n;
    for (const part of hull.parts) if (left && part.store) left -= put(part, good, left);
    state.ledger.start[good] += n - left;
    state.corps[hull.owner].tally!.fresh[good] += n - left;
  });
}
export async function saveWreck({ away = 62, beside = false } = {}) {
  const store = new BrowserStore();
  const [slot] = await store.list();
  const unlock = await store.hold(slot.match);
  try {
    const game = await Authority.restore(store, slot.match);
    const { state } = game;
    const own = state.hulls.find((h) => h.owner === 0)!;
    // A place with nothing around it, and nothing on the way there.
    const clear = (x: number, y: number, room: number) => state.rocks.every((r) => Math.hypot(r.x - x, r.y - y) > (Math.max(r.rows.length, r.rows[0].length) / 2 + room) * CELL);
    const angles = Array.from({ length: 72 }, (_, i) => (i * Math.PI) / 36);
    const angle = angles.find((a) => Array.from({ length: away + 20 }, (_, i) => i).every((d) => clear(own.x + Math.cos(a) * d * CELL, own.y + Math.sin(a) * d * CELL, 14)));
    if (angle === undefined) throw new Error('no free place');
    const spot = { x: Math.round(own.x + Math.cos(angle) * away * CELL), y: Math.round(own.y + Math.sin(angle) * away * CELL) };
    const prey = assemble(state, 1, 'Lantern', UNARMED.modules, { steel: 40, wire: 25, wafer: 8 });
    Object.assign(prey, { ...spot, collect: false });
    for (const part of prey.parts) {
      const inside = insideOf(part);
      pour(state.ledger.start, part.made);
      pour(state.ledger.start, inside);
      pour(state.corps[1].tally!.fresh, inside);
    }
    if (beside)
      for (const [seat, hull] of [0, 1].map((seat) => [seat, state.hulls.find((h) => h.owner === seat && h !== prey)!] as const))
        Object.assign(hull, { x: spot.x + (seat ? 1 : -1) * 32 * CELL, y: spot.y, vx: 0, vy: 0, route: [], stance: 'hold', collect: false });
    for (const type of ['command', 'quarters']) for (const part of prey.parts.filter((p) => p.type === type)) hurt(state, prey, part, 1e6, partCentre(prey, part));
    // Enough to build both again, as far as there is room for it.
    for (const seat of beside ? [0, 1] : [0]) {
      const hull = state.hulls.find((h) => h.owner === seat && h !== prey)!;
      for (const type of ['command', 'quarters'] as const) stock(state, hull, bag((MODULES[type] as ModuleDef).bom));
    }
    for (let i = 0; i < 40 && state.hulls.includes(prey); i++) game.tick();
    const wreck = state.rocks.find((r) => r.ship?.name === 'Lantern');
    await game.flush(true);
    return { wreck: wreck?.id, rooms: wreck?.ship?.parts.length, cargo: cargoOf(own).length };
  } finally {
    unlock();
  }
}
