/** Test profile only. Gives the player of a saved solo match a ship with fabricators of every size, all with work to do.
 * `before` writes the match as 0.15.1 would have: its Fabricator III takes three by three cells and has the present name,
 * and beside it there is room for a new one. From there on it is the real game. `more` lies in its storage as well. */
import { bag, pour } from '../src/games/belt-foundry/core/bag';
import { assemble } from '../src/games/belt-foundry/core/match';
import { Authority } from '../src/games/belt-foundry/net/authority';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import { GOODS, type Good, type Placed, type Stock } from '../src/games/belt-foundry/shared';
import { UNARMED } from './belt-foundry/unarmed';

const at = (type: Placed['type'], x: number, y: number): Placed => ({ type, x, y, rot: 0 });
const MAKES: Partial<Record<Placed['type'], Good>> = { fab1: 'steel', fab2: 'motor', fab3: 'radar', oldFab3: 'radar' };
/** Where the old one stands, and the free place for the new one. */
export const OLD = { x: 5, y: 6 };
export const FREE = { x: 1, y: 6 };

export async function saveFabricators(before: boolean, more: Stock = {}) {
  const store = new BrowserStore();
  const [slot, ...others] = await store.list();
  if (!slot || others.length || slot.mode !== 'solo') throw Error('Expected an isolated solo test');
  const unlock = await store.hold(slot.match);
  try {
    const game = await Authority.restore(store, slot.match);
    const { state } = game;
    const old = state.hulls.find((h) => h.owner === 0)!;
    // Enough for a new Fabricator III, however long the others work before it is ordered, and for several batches in all.
    const cargo = { iron: 30, carbon: 10, steel: 60, truss: 28, wire: 60, control: 60, wafer: 60, motor: 20, exchanger: 8, ...more };
    const hall = [...[3, 4, 5].map((y) => at('corridor', -5, y)), ...Array.from({ length: 12 }, (_, i) => at('corridor', -4 + i, 5))];
    const hull = assemble(
      state,
      0,
      'Works',
      [
        ...UNARMED.modules,
        ...hall,
        ...[at('storage', -4, 3), at('quarters', -1, 3), at('reactor', 2, 3), at('reactor', 4, 3)],
        ...[at('fab1', -4, 6), at('fab2', -2, 6), at('oldFab3', OLD.x, OLD.y)],
        ...(before ? [] : [at('fab3', FREE.x, FREE.y)]),
      ],
      cargo,
    );
    Object.assign(hull, { x: old.x, y: old.y, collect: false });
    for (const part of hull.parts) {
      pour(state.ledger.start, part.made);
      const makes = MAKES[part.type];
      if (makes) Object.assign(part.fab!, { good: GOODS.indexOf(makes), set: GOODS.indexOf(makes), limit: null });
    }
    pour(state.ledger.start, bag(cargo));
    // The ship it began with leaves the match, bots and all.
    state.hulls = state.hulls.filter((h) => h !== old);
    state.corps[0].bots = state.corps[0].bots.filter((b) => b.home === hull.id);
    await game.flush(true);
    if (!before) return;
    const { slot: row, checkpoint } = (await store.load(slot.match))!;
    const [schema] = checkpoint!.rules.split(/b?\./);
    await store.commit(slot.match, {
      slot: row,
      checkpoint: { ...checkpoint!, rules: parseInt(schema) + '.20', state: checkpoint!.state.replaceAll('"type":"oldFab3"', '"type":"fab3"') },
      journal: [],
    });
  } finally {
    unlock();
  }
}
