/** Test profile only. Gives the player of a saved solo match a ship with three small fabricators: one at its limit,
 * one without a limit that lacks copper, and one that is switched off. From there on it is the real game. */
import { bag, pour } from '../src/games/belt-foundry/core/bag';
import { assemble } from '../src/games/belt-foundry/core/match';
import { Authority } from '../src/games/belt-foundry/net/authority';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import { GOODS, type Placed } from '../src/games/belt-foundry/shared';
import { UNARMED } from './belt-foundry/unarmed';

const at = (type: Placed['type'], x: number, y: number): Placed => ({ type, x, y, rot: 0 });
export async function saveWorks() {
  const store = new BrowserStore();
  const [slot, ...more] = await store.list();
  if (!slot || more.length || slot.mode !== 'solo') throw Error('Expected an isolated solo test');
  const unlock = await store.hold(slot.match);
  try {
    const game = await Authority.restore(store, slot.match);
    const { state } = game;
    const old = state.hulls.find((h) => h.owner === 0)!;
    const cargo = { steel: 40, iron: 60, carbon: 40, silica: 20 };
    const row = Array.from({ length: 9 }, (_, i) => at('corridor', -5 + i, 3));
    const hull = assemble(state, 0, 'Works', [...UNARMED.modules, ...row, at('fab1', -5, 4), at('fab1', -2, 4), at('fab1', 1, 4)], cargo);
    Object.assign(hull, { x: old.x, y: old.y, collect: false });
    for (const part of hull.parts) pour(state.ledger.start, part.made);
    pour(state.ledger.start, bag(cargo));
    const [steel, wire, polymer] = hull.parts.filter((p) => p.fab);
    Object.assign(steel.fab!, { good: GOODS.indexOf('steel'), limit: 40 });
    Object.assign(wire.fab!, { good: GOODS.indexOf('wire'), limit: null });
    Object.assign(polymer.fab!, { good: GOODS.indexOf('polymer'), limit: 10 });
    polymer.on = false;
    // The ship it began with leaves the match, bots and all.
    state.hulls = state.hulls.filter((h) => h !== old);
    state.corps[0].bots = state.corps[0].bots.filter((b) => b.home === hull.id);
    await game.flush(true);
  } finally {
    unlock();
  }
}
