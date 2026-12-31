import type { FourGame } from './rules';

/** A redraw can reflect a pending send, an acknowledgement, or a replay.
 * Only one new cell between consecutive live pictures is a falling disc. */
export class Drops {
  private previous?: Pick<FourGame, 'seats' | 'round' | 'moves' | 'board'>;

  update(game: FourGame, live: boolean) {
    const old = this.previous;
    const { seats, round, moves, board, lastDrop } = game;
    this.previous = live ? { seats, round, moves, board: board.slice() } : undefined;
    // start() replaces the seats even when a replay has identical names.
    return live && old?.seats === seats && old.round === round && old.moves + 1 === moves &&
      old.board[lastDrop] === 0 && !!board[lastDrop] &&
      old.board.every((seat, i) => i === lastDrop || board[i] === seat);
  }
}

/** Start just outside the rim. Constant acceleration gives a fall time
 * proportional to the square root of the distance, then one small rebound. */
export function fall(board: HTMLElement, disc: HTMLElement) {
  const rim = board.getBoundingClientRect();
  const cell = disc.getBoundingClientRect();
  const distance = cell.bottom - rim.top;
  if (!cell.height || distance <= 0 || !disc.animate) return;
  const travel = 350 * Math.sqrt(distance / rim.height);
  const duration = travel + 84;
  const lift = Math.min(4, cell.height * 0.08, distance * 0.025);
  const gravity = 'cubic-bezier(.333, 0, .667, .333)';
  return disc.animate([
    { transform: 'translateY(-' + distance + 'px)', easing: gravity },
    { transform: 'translateY(0)', offset: travel / duration, easing: 'cubic-bezier(.333, .667, .667, 1)' },
    { transform: 'translateY(-' + lift + 'px)', offset: (travel + 42) / duration, easing: gravity },
    { transform: 'translateY(0)' },
  ], { duration });
}
