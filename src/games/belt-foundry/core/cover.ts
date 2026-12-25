import { meets, type Cell, type Met } from '../shared';
import { rockShape } from './physics';
import type { Rock, State } from './state';

/** Where a shot along a straight line would hit a rock or a wreck first. */
export function rockOnLine(
  rocks: readonly Rock[],
  from: Cell,
  to: Cell,
  counts: (rock: Rock) => boolean = () => true,
): (Met & { rock: Rock }) | null {
  let best: (Met & { rock: Rock }) | null = null;
  for (const rock of rocks) {
    const { x, y, heading, pivot, rows } = rock;
    const met = meets({ x, y, heading, pivot, cells: rows, radius: rockShape(rock).radius }, from, to);
    if (met && (!best || met.far < best.far) && counts(rock)) best = { ...met, rock };
  }
  return best;
}
/** Gunners and pilots only reckon with rocks that somebody of their company can see. */
export const inViewOf = (state: State, seat: number) => {
  const { finds } = state.corps[seat];
  return (rock: Rock) => finds.some((f) => f.live && f.rock === rock.id);
};
