/** Dev test only, run after both players leave a new match in clean browser
 * profiles. Use only the host's saved orders and normal ticks. Never write a
 * result. Both phones must play the final interval after they reconnect. */
import { Authority } from '../src/games/belt-foundry/net/authority';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
export async function advanceRace() {
  const store = new BrowserStore();
  const slots = await store.list();
  if (slots.length !== 1 || slots[0].mode !== 'host') throw Error('Expected a fresh host test profile');
  const match = slots[0].match;
  const unlock = await store.hold(match);
  try {
    const game = await Authority.restore(store, match);
    const { state } = game;
    if (state.corps.length !== 4 || state.corps.filter((c) => c.human).length !== 2 || state.tick > 600)
      throw Error('Wrong test match');
    if (game.next(0) < 2 || game.next(1) < 2) throw Error('Both seats must play first');
    const start = state.tick;
    while (!state.result && state.tick < 72000) {
      game.tick();
      if (state.tick % 100 === 0 && !state.result) await game.flush(true);
    }
    if (!state.result || state.result.reason !== 'project') throw Error('No project victory');
    const winner = state.corps[state.result.winners[0]];
    if (winner.human) throw Error('Expected a rival corporation');
    return { start, resume: game.savedTick, finish: state.tick, winner: winner.name };
  } finally {
    unlock();
  }
}
