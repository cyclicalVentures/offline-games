import { perform } from '../../../src/games/belt-foundry/core/orders';
import { newColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { proceeds } from '../../../src/games/belt-foundry/core/rivals/colony/prices';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { GOODS, quote, walk, type Good } from '../../../src/games/belt-foundry/shared';
import { colonyMatch } from './fixture';

/**
 * A study, not a test: what a whole load brings, against what the first price in the book promises. The numbers in `depth.ts` come from this.
 *   node --import tsx tests/belt-foundry/colony/book-depth.ts seed=21 minutes=15
 * 1. How much of a load finds nobody in the book. 2. How long a book stays better or worse than usual. 3. What comes in, and when, for twice
 * as much as the book takes: that is really sold, in a copy of the match, by the last company, which does nothing else there.
 */
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const { seed = '21', minutes = '15' } = args;
const LIST: readonly Good[] = ['iron', 'copper', 'carbon', 'silica', 'stellium', 'steel', 'wire', 'polymer'];
const LOT = 60;
const EVERY = 100;
const WAITS = [300, 600, 1200, 3000] as const;
const PROBE = 3000;
const LOOKS = [0, 300, 900, 1800] as const;

const state = colonyMatch({ seed: Number(seed), minutes: 30, seats: 4, humans: 0 });
for (const corp of state.corps.slice(0, 4)) corp.mind = newColonyMind('search');
const bidsOf = (s: State, good: Good) => viewFor(s, 0).market[good].bids.map(([price, qty]) => [price, qty] as const);

/** For each good and each sample what a load brought there and then, and the units that nobody wanted. */
const books = Object.fromEntries(LIST.map((good) => [good, [] as { cash: number; left: number }[]])) as Record<Good, { cash: number; left: number }[]>;
/** Cents that came in up to each of `LOOKS`, and what was in the book and reckoned with. */
const sold = { seen: 0, reckoned: 0, came: LOOKS.map(() => 0), tries: 0 };

/** Sells a load in a copy of the match, again whenever there is somebody who wants some. */
function sell(goods: readonly Good[]) {
  const copy = structuredClone(state);
  const seat = 3;
  copy.corps[seat].human = true;
  const left = new Map(
    goods.map((good) => {
      const bids = bidsOf(copy, good);
      const n = Math.max(24, 2 * bids.reduce((sum, [, qty]) => sum + qty, 0));
      copy.accounts[seat].stock[0][GOODS.indexOf(good)] += n;
      sold.seen += walk(bids, 0, n).cash;
      sold.reckoned += proceeds(bids, good, 0, n);
      sold.tries++;
      return [good, n] as const;
    }),
  );
  let paid = 0;
  for (let i = 0; i <= LOOKS.at(-1)!; i++) {
    if (i % 50 === 0)
      for (const [good, n] of left) {
        const { filled } = n ? quote(viewFor(copy, seat).market[good], 'sell', 0, n, {}) : { filled: 0 };
        if (!filled) continue;
        const { cash } = copy.accounts[seat];
        if (!perform(copy, seat, { type: 'placeOrder', kind: 'market', side: 'sell', good, station: 0, qty: filled, limit: null, stop: null, maxSpend: null }).ok) continue;
        paid += copy.accounts[seat].cash - cash;
        left.set(good, n - filled);
      }
    const look = (LOOKS as readonly number[]).indexOf(i);
    if (look >= 0) sold.came[look] += paid;
    step(copy);
  }
}

while (!state.result && state.tick < Number(minutes) * 600) {
  step(state);
  if (state.tick >= 1200 && state.tick % EVERY === 0) for (const good of LIST) books[good].push(walk(bidsOf(state, good), 0, LOT));
  if (state.tick % PROBE === 0) for (let part = 0; part < 2; part++) sell(LIST.filter((_, i) => i % 2 === part));
}

const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
console.log(`seed ${seed}, ${minutes} minutes. Of a load of ${LOT} units, nobody in the book wants:`);
console.log('  ' + LIST.map((good) => `${good} ${Math.round((100 * mean(books[good].map((b) => b.left))) / LOT)}%`).join(', '));
console.log('Of what a book is better or worse than usual, so much is left after:');
console.log(
  '  ' +
    WAITS.map((wait) => {
      const [far, both] = LIST.reduce(
        ([a, b], good) => {
          const list = books[good].map((x) => x.cash);
          const usual = mean(list);
          const off = usual ? list.map((x) => x / usual - 1) : [];
          for (let i = 0; i + wait / EVERY < off.length; i++) (a += off[i] ** 2), (b += off[i] * off[i + wait / EVERY]);
          return [a, b];
        },
        [0, 0],
      );
      return `${wait / 10} s ${Math.round((100 * both) / Math.max(1e-9, far))}%`;
    }).join(', '),
);
const credits = (cents: number) => Math.round(cents / 100 / Math.max(1, sold.tries));
console.log(`Twice as much as the book takes, ${sold.tries} loads, credits for one: in the book ${credits(sold.seen)}, reckoned with ${credits(sold.reckoned)}, came in ${sold.came.map((c, i) => `${LOOKS[i] / 10} s ${credits(c)}`).join(', ')}`);
