/** Test profile only. Puts two more ships of the player of a saved solo match beside the quasar of its map: a "Miner" with
 * two shields that it turns to the quasar, and a "Runner" without any. The first ship stays at home. From there on it is
 * the real game. */
import { bag, pour } from '../src/games/belt-foundry/core/bag';
import { assemble } from '../src/games/belt-foundry/core/match';
import { step } from '../src/games/belt-foundry/core/step';
import { Authority } from '../src/games/belt-foundry/net/authority';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import { CELL, TURN, cosine, sine, type Placed } from '../src/games/belt-foundry/shared';
import { UNARMED } from './belt-foundry/unarmed';

const at = (type: Placed['type'], x: number, y: number): Placed => ({ type, x, y, rot: 0 });
const PLAIN = UNARMED.modules.filter((m) => m.type !== 'drill');
const SHIELDED = [...PLAIN, at('corridor', 2, 0), at('corridor', 2, -1), at('shield', 3, 0), at('shield', 3, -1), at('quarters', -1, 3)];

export async function saveQuasar() {
  const store = new BrowserStore();
  const [slot, ...more] = await store.list();
  if (!slot || more.length || slot.mode !== 'solo') throw Error('Expected an isolated solo test');
  const unlock = await store.hold(slot.match);
  try {
    const game = await Authority.restore(store, slot.match);
    const { state } = game;
    const quasar = state.world.quasar!;
    // Ways out from the quasar with no rock on them.
    const free = Array.from({ length: 48 }, (_, i) => (i * TURN) / 48).filter((heading) =>
      [15, 30, 45, 60, 75, 90].every((far) => {
        const [x, y] = [quasar.x + cosine(heading) * far * CELL, quasar.y + sine(heading) * far * CELL];
        return state.rocks.every((r) => Math.hypot(r.x - x, r.y - y) > 26 * CELL);
      }),
    );
    if (free.length < 2) throw Error('No free place beside the quasar');
    const put = (name: string, modules: Placed[], heading: number, far: number) => {
      const cargo = { steel: 30 };
      const hull = assemble(state, 0, name, modules, cargo);
      Object.assign(hull, { x: Math.round(quasar.x + cosine(heading) * far * CELL), y: Math.round(quasar.y + sine(heading) * far * CELL) });
      Object.assign(hull, { heading: (heading + TURN / 2) % TURN, stance: 'hold', collect: false });
      for (const part of hull.parts) pour(state.ledger.start, part.made);
      pour(state.ledger.start, bag(cargo));
      return hull;
    };
    put('Miner', SHIELDED, free[0], 58);
    for (let i = 0; i < 300; i++) step(state);
    const other = free.reduce((a, b) => (Math.abs(((b - free[0] + TURN) % TURN) - TURN / 2) < Math.abs(((a - free[0] + TURN) % TURN) - TURN / 2) ? b : a));
    put('Runner', PLAIN, other, 62);
    for (let i = 0; i < 30; i++) step(state);
    await game.flush(true);
  } finally {
    unlock();
  }
}
