import type { Command } from '../../shared';
import type { Answer } from '../orders';
import type { State } from '../state';

/** The storage room that goods go to first, and the lift of high-density storage. This file belongs to the goods lane. */
export function setFirst(state: State, seat: number, command: Extract<Command, { type: 'setFirst' }>): Answer {
  void [state, seat, command];
  return { ok: false, code: 'wrongModule' };
}
