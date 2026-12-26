/** Test profile only. Puts one ship into a saved solo match that lacks a
 * different thing in almost every room. The host's own rules decide what is
 * missing, and the game goes on from there by itself. */
import { UNARMED } from './belt-foundry/unarmed';
import { GROWTH } from '../src/games/belt-foundry/core/rivals/first/growth';
import { assemble } from '../src/games/belt-foundry/core/match';
import { put } from '../src/games/belt-foundry/core/store';
import { Authority } from '../src/games/belt-foundry/net/authority';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import { GOODS, type Good, type Placed } from '../src/games/belt-foundry/shared';

const at = (type: Placed['type'], x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });

/** `dark`: no reactor runs and nothing has energy left. Otherwise everything is charged but goods and hands are short. */
export async function saveShortages(dark: boolean) {
  const store = new BrowserStore();
  const [slot, ...more] = await store.list();
  if (!slot || more.length || slot.mode !== 'solo') throw Error('Expected an isolated solo test');
  const unlock = await store.hold(slot.match);
  try {
    const game = await Authority.restore(store, slot.match);
    const { state } = game;
    const first = state.hulls.find((h) => h.owner === 0)!;
    if (state.practice || state.tick > 200) throw Error('Expected a new test race');
    const steps = GROWTH.slice(0, 13).filter((s) => s.name !== 'more bunks');
    const hall = GROWTH.find((s) => s.name === 'more bunks')!.modules.filter((m) => m.type === 'corridor');
    const modules = [
      ...UNARMED.modules.filter((m) => m.type !== 'wedge' || m.x !== 2),
      at('corridor', 2, 1),
      ...hall,
      ...steps.flatMap((s) => s.modules),
      at('heavyCannon', 3, 1),
      // Only armor leads there, so no bot can reach it.
      at('plating', 3, -6),
      at('interceptor', 4, -6),
    ].filter((m, i, all) => all.findIndex((o) => o.x === m.x && o.y === m.y) === i);
    const hull = assemble(state, 0, 'Prospector', modules, { iron: 30, steel: 2 });
    Object.assign(hull, { x: first.x, y: first.y, heading: first.heading, collect: false });
    state.hulls = state.hulls.filter((h) => h !== first);
    state.corps[0].bots = state.corps[0].bots.filter((b) => b.home === hull.id);
    const recipes: Good[] = ['steel', 'wire', 'battery', 'radar'];
    hull.parts.filter((p) => p.fab).forEach((p, i) => (p.fab!.good = GOODS.indexOf(recipes[i])));
    const store0 = hull.parts.find((p) => p.store)!;
    put(store0, GOODS.indexOf('wafer'), 8);
    if (dark)
      for (const part of hull.parts) {
        part.energy = 0;
        if (part.type === 'reactor') part.on = false;
      }
    for (let i = 0; i < 80; i++) game.tick();
    await game.flush(true);
  } finally {
    unlock();
  }
}
