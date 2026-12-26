import type { MadeGood, Stock } from '../shared';
import { KINDS, REFERENCE, bag, indexOf, type Bag } from './bag';
import { newBooks } from './market';
import type { State } from './state';

/** What went into a batch of these until 0.15.6 and how many came out, with the last `RULES_VERSION` that knew it so, see `openOlder`. */
export const FORMER_BATCHES: { until: number; output: number; inputs: Partial<Record<MadeGood, Stock>> } = {
  until: 24,
  output: 2,
  inputs: {
    core: { steel: 6, control: 4, exchanger: 4, battery: 2, stellium: 2 },
    nav: { radar: 4, control: 4, battery: 4, stellium: 2 },
  },
};

/**
 * Fits a match from an earlier version to the goods and recipes of today. Nothing that is in it changes: there is
 * nothing yet of a good that is new, nobody trades it, and a batch that runs keeps what went into it. This comes
 * before `upgrade`, while it still has one depot.
 */
export function openOlder(state: State, rules: number) {
  addGoods(state);
  if (rules > FORMER_BATCHES.until) return;
  // Changing a recipe took no time. Every fabricator is set up for the one it has.
  for (const { parts } of state.hulls) for (const { fab } of parts) if (fab) fab.set = fab.good;
  for (const [good, inputs] of Object.entries(FORMER_BATCHES.inputs))
    for (const { parts } of state.hulls)
      for (const { fab } of parts) if (fab?.left && fab.good === indexOf[good as MadeGood]) Object.assign(fab, { inside: bag(inputs), yields: FORMER_BATCHES.output });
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
  for (const corp of state.corps) for (const transfer of corp.transfers) add(transfer.left);
  const { start, arrived, produced, consumed, exported, fired } = state.ledger;
  [start, arrived, produced, consumed, exported, fired].forEach((list) => add(list));
  for (const { stock, held, memory } of state.accounts) {
    [stock, held].forEach((list) => add(list as unknown as Bag));
    // What traders know about each good: a price to begin with, and that they have not dealt in it.
    for (const [what, list] of Object.entries((memory ?? {}) as Record<string, unknown>))
      if (Array.isArray(list)) add(list, what === 'anchor' || what === 'fair' ? REFERENCE : undefined);
  }
}
