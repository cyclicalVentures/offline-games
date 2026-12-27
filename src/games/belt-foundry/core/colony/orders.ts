import type { Command, RejectCode } from '../../shared';
import type { Answer } from '../orders';
import type { State } from '../state';
import { board, disembark, rescue } from './boarding';
import { extend as goOn } from './clock';
import { deal } from './deals';
import { setFirst } from './storing';

const no = (code: RejectCode): Answer => ({ ok: false, code });
const done: Answer = { ok: true, made: null };

/** Commands that only a colony match knows. */
const KINDS = ['setFirst', 'board', 'disembark', 'deal', 'rescue', 'extend'] as const;
export type ColonyOrder = Extract<Command, { type: (typeof KINDS)[number] }>;
export const isColonyOrder = (command: Command): command is ColonyOrder => (KINDS as readonly string[]).includes(command.type);

/** The host sits in the first seat. */
export function extend(state: State, seat: number): Answer {
  if (seat !== 0) return no('notHost');
  // A draw, or a match that everybody left, is not a matter of time.
  if (state.result?.reason !== 'cash') return no('notOver');
  goOn(state, state.colony!);
  return done;
}
/** Each kind has a file of its own, with an owner of its own. See `docs/belt-foundry/colony-contract.md`. */
export function colonyOrder(state: State, seat: number, command: Exclude<ColonyOrder, { type: 'extend' }>): Answer {
  switch (command.type) {
    case 'setFirst':
      return setFirst(state, seat, command);
    case 'deal':
      return deal(state, seat, command);
    case 'board':
      return board(state, seat, command);
    case 'disembark':
      return disembark(state, seat, command);
    case 'rescue':
      return rescue(state, seat, command);
  }
}
