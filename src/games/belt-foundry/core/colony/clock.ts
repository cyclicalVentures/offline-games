import { EXTRA_MINUTES, ticks } from '../../shared';
import { notify } from '../notices';
import type { State } from '../state';
import type { Clock, ColonyState } from './state';

/** This file belongs to the economy lane. */
export const newClock = (minutes: number): Clock => ({ ends: ticks(minutes * 60), minutes, extended: [] });

/** The last thing in a tick. Whoever arrived in it is paid already. */
export function runClock(state: State, { clock }: ColonyState) {
  if (state.result) return;
  const left = clock.ends - state.tick;
  if (left === ticks(300) || left === ticks(60))
    for (const corp of state.corps) notify(state, corp.seat, { code: 'minutesLeft', urgent: true, n: left / ticks(60) });
  if (left > 0) return;
  // Only money counts. Who has the same has won as well.
  const racing = state.corps.filter((c) => !c.conceded);
  const most = Math.max(...racing.map((c) => state.accounts[c.seat].cash));
  state.result = { tick: state.tick, winners: racing.filter((c) => state.accounts[c.seat].cash === most).map((c) => c.seat), reason: 'cash' };
  for (const corp of state.corps) notify(state, corp.seat, { code: 'over', urgent: true });
}

/** The same match goes on from the very tick at which it ended. Nothing in it changes but the clock. */
export function extend(state: State, { clock }: ColonyState) {
  clock.extended.push(state.tick);
  clock.ends = state.tick + ticks(EXTRA_MINUTES * 60);
  state.result = null;
  for (const corp of state.corps) notify(state, corp.seat, { code: 'extended', urgent: false, n: EXTRA_MINUTES });
}
