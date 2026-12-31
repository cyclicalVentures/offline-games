import { describe, expect, it } from 'vitest';
import { Drops } from '../src/games/four/drop';
import { FourGame, dropEvent, rematchEvent } from '../src/games/four/rules';

function fixture() {
  const drops = new Drops();
  const game = new FourGame();
  const seats = [{ name: 'A', slot: 0 }, { name: 'B', slot: 1 }];
  game.start(seats);
  const play = (col: number) => game.apply(game.turn, dropEvent(col));
  const show = (live = true) => drops.update(game, live);
  return { game, seats, play, show };
}

describe('Four Fathoms drop animation', () => {
  it('animates each committed disc exactly once through sends, acknowledgements and a full column', () => {
    const { game, play, show } = fixture();
    expect(show()).toBe(false);
    for (let row = 0; row < 6; row++) {
      expect(show()).toBe(false);
      play(4);
      expect(show()).toBe(true);
      expect(game.lastDrop).toBe(row * 7 + 4);
      expect(show()).toBe(false);
    }
    expect(game.dropRow(4)).toBe(-1);
  });

  it('absorbs a restored board, reconnect, hidden updates and multi-move catch-up', () => {
    const { play, show } = fixture();
    play(1);
    expect(show()).toBe(false);
    expect(show(false)).toBe(false);
    play(2);
    expect(show()).toBe(false);
    play(3);
    expect(show(false)).toBe(false);
    expect(show()).toBe(false);
    play(0);
    play(2);
    expect(show()).toBe(false);
    play(5);
    expect(show()).toBe(true);
  });

  it('skips a rebuilt log even if its next move looks identical to a live drop', () => {
    const { game, seats, play, show } = fixture();
    play(1);
    show();
    game.reset();
    game.start(seats);
    play(1);
    play(2);
    expect(show()).toBe(false);
    play(3);
    expect(show()).toBe(true);
  });

  it('animates the winning move and clears the table without another drop', () => {
    const { game, play, show } = fixture();
    show();
    for (const col of [1, 2, 1, 2, 1, 2, 1]) {
      play(col);
      expect(show()).toBe(true);
    }
    expect(game.winner).toBe(0);
    game.apply(1, rematchEvent());
    expect(show()).toBe(false);
    play(4);
    expect(show()).toBe(true);
  });
});
