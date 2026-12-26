import type { MadeGood, Stock } from '../shared';
import { KINDS, REFERENCE, bag, indexOf, type Bag } from './bag';
import { newBooks } from './market';
import { FORMER_RULES } from './rules';
import type { State } from './state';

/** What went into a batch of these up to `FORMER_RULES`, see `openOlder`. */
export const FORMER_BATCHES: Partial<Record<MadeGood, Stock>> = {};

/**
 * Fits a match from an earlier version to the goods and recipes of today. Nothing that is in it changes: there is
 * nothing yet of a good that is new, nobody trades it, and a batch that runs keeps what went into it. This comes
 * before `upgrade`, while it still has one depot.
 */
export function openOlder(state: State, rules: number) {
  addGoods(state);
  if (rules > FORMER_RULES) return;
  for (const [good, inputs] of Object.entries(FORMER_BATCHES))
    for (const { parts } of state.hulls)
      for (const { fab } of parts) if (fab?.left && fab.good === indexOf[good as MadeGood]) fab.inside = bag(inputs);
}

/** Every list that has a place for each good gets one for those that are new. They are the last in `GOODS`. */
function addGoods(state: State) {
  if (state.books.length === KINDS) return;
  const add = (list: number[] | null, from?: readonly number[]) => {
    if (list) for (let g = list.length; g < KINDS; g++) list.push(from?.[g] ?? 0);
  };
  state.books.push(...newBooks().slice(state.books.length));
  for (const { parts, ghosts } of state.hulls) {
    for (const part of parts) [part.made, part.input, part.output].forEach((list) => add(list));
    for (const ghost of ghosts) add(ghost.made);
  }
  for (const { transfers, tally } of state.corps) {
    for (const transfer of transfers) add(transfer.left);
    for (const list of Object.values(tally ?? {}) as unknown[]) {
      if (!Array.isArray(list) || list === tally!.ships) continue;
      // Where it has a place for each good there are numbers, or lists of what the units had cost.
      if (Array.isArray(list[0])) for (let g = list.length; g < KINDS; g++) list.push([]);
      else add(list);
    }
  }
  const { start, arrived, produced, consumed, exported, fired } = state.ledger;
  [start, arrived, produced, consumed, exported, fired].forEach((list) => add(list));
  for (const { stock, held, memory } of state.accounts) {
    [stock, held].forEach((list) => add(list as unknown as Bag));
    // What traders know about each good: a price to begin with, and that they have not dealt in it.
    for (const [what, list] of Object.entries((memory ?? {}) as Record<string, unknown>))
      if (Array.isArray(list)) add(list, what === 'anchor' || what === 'fair' ? REFERENCE : undefined);
  }
}
