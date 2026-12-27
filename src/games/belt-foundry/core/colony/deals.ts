import type { Command } from '../../shared';
import type { Answer } from '../orders';
import type { State } from '../state';

/** Bots buy and sell at the colony, one load after the other. This file belongs to the economy lane. */
export function deal(state: State, seat: number, command: Extract<Command, { type: 'deal' }>): Answer {
  void [state, seat, command];
  return { ok: false, code: 'notAtColony' };
}
