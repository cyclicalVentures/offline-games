import type { MadeGood, Stock } from '../shared';
import { KINDS, REFERENCE, bag, goBy, indexOf, type Bag } from './bag';
import { newBooks } from './market';
import type { Corp, Ghost, Part, State } from './state';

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
  goBy(state);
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
  const add = (list: number[] | null | undefined, from?: readonly number[]) => {
    if (list) for (let g = list.length; g < KINDS; g++) list.push(from?.[g] ?? 0);
  };
  /** One list for a good and a place, or before there were two stations, one for all of them. */
  const each = (lists: Bag[] | Bag) => (typeof lists[0] === 'number' ? add(lists as Bag) : (lists as Bag[]).forEach((list) => add(list)));
  const lots = (list: unknown[][]) => {
    while (list.length < KINDS) list.push([]);
  };
  const rooms = (parts: Part[], ghosts: Ghost[] = []) => {
    for (const { made, input, output, fab } of parts) [made, input, output, fab?.inside].forEach((list) => add(list));
    for (const { made } of ghosts) add(made);
  };
  const company = ({ transfers, tally }: Corp) => {
    for (const { left } of transfers) add(left);
    if (!tally) return;
    const { gathered, made, returned, bought, paid, sold, earned, resold, basis, proceeds, used, fresh } = tally;
    [gathered, made, returned, bought, paid, sold, earned, resold, basis, proceeds, used, fresh].forEach((list) => add(list));
    lots(tally.aboard);
    for (const there of [...tally.depots, ...(tally.way ?? [])]) lots(there);
  };

  state.books.push(...newBooks(!!state.colony).slice(state.books.length));
  for (const d of state.colony?.town.dealings ?? []) {
    add(d.bought);
    add(d.sold);
  }
  for (const { parts, ghosts } of state.hulls) rooms(parts, ghosts);
  for (const { hull, corp } of state.firms ?? []) {
    rooms(hull.parts, hull.ghosts);
    company(corp);
  }
  for (const { ship } of state.rocks) if (ship) rooms(ship.parts);
  state.corps.forEach(company);
  const { start, arrived, produced, consumed, exported, fired, stations } = state.ledger;
  [start, arrived, produced, consumed, exported, fired].forEach((list) => add(list));
  for (const { start, brought, taken } of stations ?? []) [start, brought, taken].forEach((list) => add(list));
  for (const { stock, held, memory, deals } of state.accounts) {
    each(stock);
    each(held);
    if (deals) [deals.goods, deals.bought, deals.sold].forEach((list) => add(list));
    // What traders know about each good: a price to begin with, and that they have not dealt in it.
    for (const [what, list] of Object.entries((memory ?? {}) as Record<string, unknown>))
      if (Array.isArray(list)) {
        if (what === 'heard') while (list.length < KINDS) list.push([0, 0]);
        else add(list, what === 'anchor' || what === 'fair' ? REFERENCE : undefined);
      }
  }
}
