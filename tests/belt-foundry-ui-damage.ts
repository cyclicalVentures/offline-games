/** Test profile only. Leaves a saved solo match in which one room of the ship is damaged,
 * through the normal way damage is dealt. */
import { hurt } from '../src/games/belt-foundry/core/damage';
import { partCentre } from '../src/games/belt-foundry/core/hull';
import { Authority } from '../src/games/belt-foundry/net/authority';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import { MODULES, type ModuleType } from '../src/games/belt-foundry/shared';

export async function saveDamage(type: ModuleType, percent: number) {
  const store = new BrowserStore();
  const [slot, ...more] = await store.list();
  if (!slot || more.length || slot.mode !== 'solo') throw Error('Expected an isolated solo test');
  const unlock = await store.hold(slot.match);
  try {
    const game = await Authority.restore(store, slot.match);
    const hull = game.state.hulls.find((h) => h.owner === 0)!;
    const part = hull.parts.find((p) => p.type === type);
    if (!part) throw Error('No ' + type);
    hurt(game.state, hull, part, (MODULES[type].integrity * percent) / 100, partCentre(hull, part));
    await game.flush(true);
  } finally {
    unlock();
  }
}
