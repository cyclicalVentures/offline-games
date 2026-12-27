import type { Command } from '../../shared';
import type { Answer } from '../orders';
import type { State } from '../state';

/** How people come aboard and get off again. This file belongs to the human lane. */
export function board(state: State, seat: number, command: Extract<Command, { type: 'board' }>): Answer {
  void [state, seat, command];
  return { ok: false, code: 'noBerth' };
}
export function disembark(state: State, seat: number, command: Extract<Command, { type: 'disembark' }>): Answer {
  void [state, seat, command];
  return { ok: false, code: 'notAtColony' };
}
export function rescue(state: State, seat: number, command: Extract<Command, { type: 'rescue' }>): Answer {
  void [state, seat, command];
  return { ok: false, code: 'nobodyThere' };
}
