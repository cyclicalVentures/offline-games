import type { Command } from '../../shared';
import { indexOf, total } from '../bag';
import { stationBy, type Claims } from '../claims';
import { hullOf } from '../hull';
import { notify } from '../notices';
import { transfer, type Answer } from '../orders';
import type { Corp, State, Transfer } from '../state';
import { dealRoom } from './economy/deals';
import type { ColonyState } from './state';

/** Bots buy and sell at the colony, one load after the other. This file belongs to the economy lane. */
export function deal(state: State, seat: number, { ship, side, good, qty, limit }: Extract<Command, { type: 'deal' }>): Answer {
  const own = (id: number) => {
    const hull = hullOf(state, id);
    return hull?.owner === seat ? hull : undefined;
  };
  const [from, to] = side === 'sell' ? ([ship, 'depot'] as const) : (['depot', ship] as const);
  return transfer(state, seat, { type: 'transfer', from, to, goods: { [good]: qty } }, own, { side, limit, cash: 0 });
}

/** The colony, when that is the station that is meant. */
export const colonyAt = ({ colony }: State, station: number | null | undefined): ColonyState | null => (colony && station === colony.station ? colony : null);

/**
 * Units of a good for which another bot of this company can still set out. What its other bots fetch there or bring there
 * already counts, for whichever of its ships they do it.
 */
export function dealLeft(state: State, colony: ColonyState, corp: Corp, claims: Claims, one: Transfer, good: number): number {
  let under = 0;
  if (one.deal?.side === 'buy') under = claims.depotOut.get(colony.station)?.[good] ?? 0;
  else for (const t of corp.transfers) if (t.deal?.side === 'sell') under += (claims.fetching.get(t.id)?.[good] ?? 0) + (claims.carried.get(t.id)?.[good] ?? 0);
  return Math.max(0, dealRoom(state, colony, corp.seat, one, good) - under);
}
/** The ship that a deal is about. */
const shipOf = ({ from, to }: Transfer) => (from === 'depot' ? to : from) as number;
/** Tells the company what a deal came to. */
export const tellDeal = (state: State, corp: Corp, one: Transfer, good?: number) =>
  notify(state, corp.seat, { code: 'dealDone', urgent: false, ship: shipOf(one), ...(good !== undefined && { good }), n: one.moved, price: one.deal!.cash });
/** Ends a deal and says so once the last unit of it has changed hands and no other bot still brings any. */
export function dealDone(state: State, corp: Corp, one: Transfer, good: number) {
  if (total(one.left) || corp.bots.some((b) => b.job?.transfer === one.id)) return;
  corp.transfers = corp.transfers.filter((t) => t !== one);
  tellDeal(state, corp, one, good);
}
/** Whether the ship is no longer where its bots can cross to the station of the deal. */
export function awayFrom(state: State, one: Transfer): boolean {
  const ship = hullOf(state, shipOf(one));
  return !ship || stationBy(state, ship) !== one.station;
}
/** Whether the colony ever sells or buys this good. */
export const trades = (side: 'buy' | 'sell', good: number) => (good === indexOf.cultures || good === indexOf.lattice || good === indexOf.niu) === (side === 'buy');
