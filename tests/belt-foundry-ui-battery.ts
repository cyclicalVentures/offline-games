/** Test profile only. Puts a ship with four battery rooms into a saved solo match: full, half full, turned
 * and nearly empty, and one that is damaged. Beside the reactor nothing but them holds energy for others. */
import { UNARMED } from './belt-foundry/unarmed';
import { assemble } from '../src/games/belt-foundry/core/match';
import { defOf } from '../src/games/belt-foundry/core/hull';
import { Authority } from '../src/games/belt-foundry/net/authority';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import { inspect, type Placed } from '../src/games/belt-foundry/shared';

const at = (type: Placed['type'], x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const row = (from: number, to: number, y: number) => Array.from({ length: to - from + 1 }, (_, i) => at('corridor', from + i, y));

/** The first ship with a hall on top and the battery rooms along it. */
export const CHARGED: readonly Placed[] = [
  ...UNARMED.modules,
  ...[-3, -4, -5].map((y) => at('corridor', -5, y)),
  ...row(-4, 3, -5),
  at('batteryRoom', -4, -7),
  at('batteryRoom', -1, -7),
  at('batteryRoom', 2, -7, 1),
  at('batteryRoom', 4, -5, 2),
  at('radar', 1, -6),
];
export const SHARES = [1, 0.5, 0.17, 0.8];

export async function saveBatteries() {
  const { issues } = inspect(CHARGED);
  if (issues.length) throw Error('No good ship: ' + JSON.stringify(issues));
  const store = new BrowserStore();
  const [slot, ...more] = await store.list();
  if (!slot || more.length || slot.mode !== 'solo') throw Error('Expected an isolated solo test');
  const unlock = await store.hold(slot.match);
  try {
    const game = await Authority.restore(store, slot.match);
    const { state } = game;
    const first = state.hulls.find((h) => h.owner === 0)!;
    const hull = assemble(state, 0, 'Prospector', CHARGED, { steel: 40 });
    Object.assign(hull, { x: first.x, y: first.y, heading: first.heading, collect: false });
    state.hulls = state.hulls.filter((h) => h !== first);
    state.corps[0].bots = state.corps[0].bots.filter((b) => b.home === hull.id);
    const rooms = hull.parts.filter((p) => p.type === 'batteryRoom');
    rooms.forEach((room, i) => (room.energy = Math.round((defOf(room).battery!.store * SHARES[i]) / 100) * 100));
    rooms[3].hp = Math.round(defOf(rooms[3]).integrity * 0.6);
    // Nothing comes from the reactor, so whatever anybody gets, it is from a battery room.
    const reactor = hull.parts.find((p) => p.type === 'reactor')!;
    Object.assign(reactor, { on: false, energy: 0 });
    // Everybody else needs some soon.
    for (const part of hull.parts) if (defOf(part).energy) part.energy = Math.round(defOf(part).energy!.store * 0.3);
    await game.flush(true);
  } finally {
    unlock();
  }
}
