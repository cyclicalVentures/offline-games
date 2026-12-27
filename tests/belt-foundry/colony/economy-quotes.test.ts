import { expect, it, vi } from 'vitest';
import { FULL, GOODS, type Good } from '../../../src/games/belt-foundry/shared';
import { EXPORTS, IMPORTS, MINUTE } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { quotesOf, settleArrivals, townView } from '../../../src/games/belt-foundry/core/colony/town';
import { below, roll, streamSeed } from '../../../src/games/belt-foundry/core/random';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { alone, busy, buy, endow, match, people, sell } from './economy-hands';

vi.setConfig({ testTimeout: 120_000 });

/** The prices are kept for as long as nothing changes. A match that was just opened from a save has none that were kept. */
const now = (state: State) => quotesOf(state, state.colony!);
const opened = (state: State) => JSON.parse(JSON.stringify(state)) as State;
/** They are what the opened match would say. */
function fresh(state: State) {
  const quotes = now(state);
  expect(quotes).toEqual(now(opened(state)));
  return quotes;
}

it('works the prices out once for everybody who looks at the same moment, and keeps nothing of it in the match', () => {
  const state = busy(match(3), 14 * MINUTE + 7);
  const before = JSON.stringify(state);
  const quotes = now(state);
  expect(quotes.fares.length).toBeGreaterThan(0);
  expect(now(state)).toBe(quotes);
  expect(townView(state, state.colony!).quotes).toBe(quotes);
  expect(JSON.stringify(state)).toBe(before);
  // Two matches side by side do not get in each other's way.
  const other = opened(state);
  expect(sell(other, 0, Object.keys(quotes.bids)[0] as Good, 5).n).toBe(5);
  expect(fresh(other)).not.toEqual(quotes);
  expect(now(state)).toBe(quotes);
});

it('says the new price at once after a sale, a purchase or an arrival in the same tick', () => {
  const state = match(3);
  endow(state, { cultures: 12 });
  alone(state, 16 * MINUTE + 7);
  let last = fresh(state);
  const changed = () => {
    const quotes = fresh(state);
    expect(quotes).not.toEqual(last);
    last = quotes;
  };
  const { tick } = state;
  const good = Object.keys(last.bids)[0] as Good;
  expect(sell(state, 0, good, 5).n).toBe(5);
  changed();
  expect(buy(state, 1, 'cultures', 1).n).toBe(1);
  changed();
  expect(settleArrivals(state, state.colony!, people(10, 2))[0]).toBeGreaterThan(0);
  changed();
  expect(state.tick).toBe(tick);
  // And what each company sees goes by them.
  expect(viewFor(state, 0).colony!.town.quotes).toEqual(last);
});

it('is never behind, whatever happens in a match', () => {
  const state = match(3, 50);
  const streams = { s: streamSeed(4, 's') };
  let moments = 0;
  while (state.tick < 34 * MINUTE) {
    busy(state, state.tick + 1 + below(streams, 's', 160));
    fresh(state);
    // Straight after one another, with the prices looked up in between.
    for (let i = below(streams, 's', 4); i > 0; i--) {
      const seat = below(streams, 's', 3);
      const what = roll(streams, 's');
      if (what < 0.5) sell(state, seat, GOODS[IMPORTS[below(streams, 's', IMPORTS.length)]], 1 + below(streams, 's', 8));
      else if (what < 0.7) buy(state, seat, GOODS[EXPORTS[below(streams, 's', EXPORTS.length)].good], 1 + below(streams, 's', 4));
      else if (state.tick > 10 * MINUTE) settleArrivals(state, state.colony!, people(1 + below(streams, 's', 5), seat, { health: Math.round(roll(streams, 's') * FULL) }));
      fresh(state);
      moments++;
    }
  }
  expect(moments).toBeGreaterThan(100);
  expect(state.colony!.town.people).toBeGreaterThan(20);
});
