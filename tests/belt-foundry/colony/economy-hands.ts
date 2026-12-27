import { FULL, type Good, type Stock } from '../../../src/games/belt-foundry/shared';
import { problems } from '../../../src/games/belt-foundry/core/audit';
import { bag, indexOf } from '../../../src/games/belt-foundry/core/bag';
import type { Here } from '../../../src/games/belt-foundry/core/colony/economy/accounts';
import { MINUTE } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { quotesOf, runTown, settleArrivals, tradeAtColony } from '../../../src/games/belt-foundry/core/colony/town';
import type { Arrival } from '../../../src/games/belt-foundry/core/colony/state';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import { below, roll, streamSeed } from '../../../src/games/belt-foundry/core/random';
import type { State } from '../../../src/games/belt-foundry/core/state';

/** What the tests of the colony's economy share: a match in which only the colony lives, and hands that bring and fetch. */

export const g = indexOf;
export const match = (players = 2, minutes: 30 | 40 | 50 = 40, seed = 5) =>
  newMatch({ match: 'town', seed, mode: 'colony', minutes, players: Array.from({ length: players }, (_, i) => ({ name: 'P' + i, human: true })) });
/** Only the colony lives in these. Everything else is left out, so that a match takes a moment. */
export const alone = (state: State, ticks = 1) => {
  for (let i = 0; i < ticks; i++) {
    state.tick++;
    runTown(state, state.colony!);
  }
};
export const hereOf = (state: State): Here => ({ state, town: state.colony!.town, station: state.colony!.station });
/** Goods in the hands of the colony as if they had always been there. */
export function endow(state: State, stock: Stock) {
  const { town, station } = state.colony!;
  bag(stock).forEach((n, good) => {
    state.accounts[town.account].stock[station][good] += n;
    state.ledger.start[good] += n;
    state.ledger.stations[station].start[good] += n;
  });
}
/** Sells like a bot does: the units are its own until the colony takes them. */
export function sell(state: State, seat: number, good: Good, n: number, limit: number | null = null) {
  const deal = tradeAtColony(state, state.colony!, { seat, side: 'sell', good: g[good], n, limit });
  state.ledger.start[g[good]] += deal.n;
  return deal;
}
export function buy(state: State, seat: number, good: Good, n: number, limit: number | null = null) {
  const deal = tradeAtColony(state, state.colony!, { seat, side: 'buy', good: g[good], n, limit });
  state.ledger.start[g[good]] -= deal.n;
  return deal;
}
export const people = (n: number, seat = 0, more: Partial<Arrival> = {}): Arrival[] =>
  Array.from({ length: n }, (_, i) => ({ person: seat * 1000 + i, seat, health: FULL, happiness: 0.7 * FULL, least: null, ...more }));
export const cashIn = (state: State) => state.accounts.reduce((sum, a) => sum + a.cash, 0);
/** What the audit finds wrong, but for the goods and the people that these tests make up. */
export const wrong = (state: State) => problems(state);

/** Four made-up companies that bring and fetch what pays, for as long as it lasts. */
export function busy(state: State, until: number, seed = 1) {
  const streams = ((state as State & { lab?: Record<string, number> }).lab ??= { lab: streamSeed(seed, 'lab') });
  const colony = state.colony!;
  while (state.tick < until) {
    alone(state);
    const seat = below(streams, 'lab', state.corps.length);
    if (roll(streams, 'lab') < 0.04) {
      const { bids } = quotesOf(state, colony);
      const goods = Object.keys(bids) as Good[];
      if (goods.length) sell(state, seat, goods[below(streams, 'lab', goods.length)], 1 + below(streams, 'lab', 5));
    }
    if (roll(streams, 'lab') < 0.004) buy(state, seat, roll(streams, 'lab') < 0.5 ? 'cultures' : 'lattice', 1 + below(streams, 'lab', 3));
    if (roll(streams, 'lab') < 0.006 && state.tick > 10 * MINUTE)
      settleArrivals(state, colony, people(1 + below(streams, 'lab', 4), seat, { health: Math.round((0.5 + roll(streams, 'lab') / 2) * FULL), happiness: Math.round(roll(streams, 'lab') * FULL) }));
  }
  return state;
}
