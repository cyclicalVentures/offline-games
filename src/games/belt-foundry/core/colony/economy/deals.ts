import type { State, Transfer } from '../../state';
import { countDeal } from '../../tally';
import type { ColonyState } from '../state';
import { dealNow, trade } from './offers';

/**
 * What bots need to trade at the colony. The bots, their hands and their ways are the business of `crew.ts`. Here is only
 * what is paid, for how many units, and the goods of the colony.
 *
 * These change the cash of both, the goods of the colony, the books of its station, its dealings and `deal.cash`. They never
 * change `left` and `moved`, a bot, or `stock` of the company. So whoever calls them must not write to the station's books or
 * to the company's stock again: units would be there twice.
 *
 * A bot that bought something owns it. If it cannot put it down and takes it elsewhere, it must not go back into `left`,
 * or the company pays for more than it asked for. What the colony did not take was never sold and does go back into `left`.
 */
type Deal = Pick<Transfer, 'deal'>;

/** The most that one look asks for. No ship holds as much. */
const ALL = 100_000;

/**
 * Units that would change hands right now at the limit of this deal, with the money and the goods that there are. Those in the
 * hands of bots under way are not counted, so the caller takes them off. At 0 the deal waits: the next plan may want more.
 */
export function dealRoom(state: State, { town, station }: ColonyState, seat: number, { deal }: Deal, good: number): number {
  return deal ? dealNow({ state, town, station }, { seat, side: deal.side, good, n: ALL, limit: deal.limit }).n : 0;
}

function settleDeal(state: State, { town, station }: ColonyState, seat: number, { deal }: Deal, good: number, n: number, side: 'buy' | 'sell'): number {
  // A plain transfer never trades, and a deal goes one way only.
  if (deal?.side !== side || n <= 0) return 0;
  const here = { state, town, station };
  const offer = { seat, side, good, n, limit: deal.limit };
  const { parts } = dealNow(here, offer);
  if (!parts.length) return 0;
  // While the goods are still where they were.
  countDeal(state, seat, side === 'buy', good, parts);
  const done = trade(here, offer);
  deal.cash += done.cash;
  return done.n;
}
/** A bot stands in the colony with `n` units in its hands. Returns how many the colony took and has paid for. It keeps the rest. */
export const handOver = (state: State, colony: ColonyState, seat: number, transfer: Deal, good: number, n: number): number => settleDeal(state, colony, seat, transfer, good, n, 'sell');
/** A bot stands in the colony with empty hands and wants up to `n`. Returns how many it has now, and has paid for. */
export const pickUp = (state: State, colony: ColonyState, seat: number, transfer: Deal, good: number, n: number): number => settleDeal(state, colony, seat, transfer, good, n, 'buy');
