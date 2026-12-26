/**
 * Dev test only. A saved match just before its end: some minutes of real play by rivals, a deal with known numbers, a
 * ship that was shot, and then a ship with all three warp drive rooms. The browser plays the last seconds itself.
 */
import { Authority } from '../src/games/belt-foundry/net/authority';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import { CELL, type Placed } from '../src/games/belt-foundry/shared';
import { bag, indexOf, pour } from '../src/games/belt-foundry/core/bag';
import { hurt } from '../src/games/belt-foundry/core/damage';
import { insideOf } from '../src/games/belt-foundry/core/industry';
import { assemble } from '../src/games/belt-foundry/core/match';
import { perform } from '../src/games/belt-foundry/core/orders';
import { GROWTH } from '../src/games/belt-foundry/core/rivals/growth';
import { quiet } from './belt-foundry/quiet';
import { UNARMED } from './belt-foundry/unarmed';

export async function saveFinale({ winner = 0, ticks = 3000, counted = true } = {}) {
  const store = new BrowserStore();
  const [slot] = await store.list();
  const unlock = await store.hold(slot.match);
  try {
    const game = await Authority.restore(store, slot.match);
    const { state } = game;
    for (let i = 0; i < ticks; i++) game.tick();
    const gift = (seat: number, name: string, modules: readonly Placed[], cargo = {}) => {
      const home = state.world.zones[seat];
      const hull = assemble(state, seat, name, modules, cargo);
      Object.assign(hull, { x: home.x + 40 * CELL, y: home.y + 40 * CELL, heading: 0, collect: false });
      for (const part of hull.parts) {
        pour(state.ledger.start, part.made);
        const inside = insideOf(part);
        pour(state.ledger.start, inside);
        if (state.corps[seat].tally) pour(state.corps[seat].tally!.fresh, inside);
      }
      return hull;
    };
    // The other one pays company 0 for steel that it had bought before.
    const cash = (seat: number, n: number) => {
      state.accounts[seat].cash += n;
      state.ledger.cashStart += n;
    };
    cash(0, 200000);
    cash(1, 200000);
    const steel = indexOf.steel;
    quiet(state);
    state.accounts[1].stock[0][steel] += 80;
    state.ledger.stations[0].start[steel] += 80;
    state.ledger.start[steel] += 80;
    if (state.corps[1].tally) state.corps[1].tally.fresh[steel] += 80;
    const order = (seat: number, side: 'buy' | 'sell', qty: number, price: number) =>
      perform(state, seat, { type: 'placeOrder', kind: 'limit', side, good: 'steel', station: 0, qty, limit: price * 100, stop: null, maxSpend: null });
    const deal = [order(1, 'sell', 80, 10), order(0, 'buy', 80, 10), order(1, 'buy', 30, 14), order(0, 'sell', 30, 14)].map((a) => a.ok);
    const lost = gift(1 - winner, 'Lantern', UNARMED.modules);
    for (const part of [...lost.parts]) if (lost.parts.includes(part)) hurt(state, lost, part, 1e6, lost, winner);
    const jump = gift(winner, 'Farsight', [...UNARMED.modules, ...GROWTH.flatMap((s) => s.modules)].filter((m, i, all) => all.findIndex((o) => o.x === m.x && o.y === m.y) === i), { steel: 60 });
    for (const part of jump.parts) if (part.type === 'warpCore' || part.type === 'manifold' || part.type === 'warpGnc') part.energy = 500;
    if (!counted) for (const corp of state.corps) delete corp.tally;
    await game.flush(true);
    return { deal, tick: state.tick, parts: jump.parts.length, bag: bag().length };
  } finally {
    unlock();
  }
}
