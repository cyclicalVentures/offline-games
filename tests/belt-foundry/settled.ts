/**
 * One deal with known numbers, for everything that counts trades: buy 80 steel at 10, save and load the match, fetch some
 * of it, sell 30 at 14. The same case is meant for the screen at the end of a match and for the study of the balance.
 */
import { indexOf } from '../../src/games/belt-foundry/core/bag';
import { MAP } from '../../src/games/belt-foundry/core/rules';
import type { State } from '../../src/games/belt-foundry/core/state';
import type { Good, Side } from '../../src/games/belt-foundry/shared';
import { quiet } from './quiet';
import { Scene } from './scene';

export { quiet };

export const credits = (n: number) => n * 100;
/** Units that a company has at a station as if they had always been there. */
export function endow(state: State, seat: number, good: Good, n: number, station = 0) {
  state.accounts[seat].stock[station][indexOf[good]] += n;
  state.ledger.stations[station].start[indexOf[good]] += n;
  state.ledger.start[indexOf[good]] += n;
  state.corps[seat].tally!.fresh[indexOf[good]] += n;
}
export function limit(s: Scene, seat: number, side: Side, good: Good, qty: number, price: number, station = 0) {
  return s.ok({ type: 'placeOrder', kind: 'limit', side, good, station, qty, limit: credits(price), stop: null, maxSpend: null }, seat);
}
/**
 * Company 0 deals with company 1. `between` is what happens while the goods are there: saving, loading, fetching. They lie
 * at the first station, company 0 fetches them at `fetch`, and they are sold at `sells`.
 */
export function settledDeal(between: (s: Scene) => Scene | void = () => {}, sells = 0, fetch = 0) {
  let s = new Scene({ players: 2, plan: sells || fetch ? MAP : undefined });
  quiet(s.state);
  endow(s.state, 1, 'steel', 80);
  // More than a company starts with.
  for (const seat of [0, 1]) {
    s.state.accounts[seat].cash += credits(1000);
    s.state.ledger.cashStart += credits(1000);
  }
  const before = s.state.accounts[0].cash;
  limit(s, 1, 'sell', 'steel', 80, 10);
  limit(s, 0, 'buy', 'steel', 80, 10, fetch);
  s = between(s) ?? s;
  quiet(s.state);
  limit(s, 1, 'buy', 'steel', 30, 14, sells);
  limit(s, 0, 'sell', 'steel', 30, 14, sells);
  return { s, change: s.state.accounts[0].cash - before };
}
