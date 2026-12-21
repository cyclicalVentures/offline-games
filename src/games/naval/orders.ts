import type { Player, SessionGame } from '../contract';
import { OpeningWatch, type Action, type Order } from './opening';

export const OPENING_GAME_ID = 23;

/** Only choices cross the link. Bot positions, income, and scores are derived on each phone. */
export function encodeOrder(order: Order): Uint8Array {
  return Uint8Array.of(order.round, order.dest, order.action | order.leave << 2 | order.post << 4);
}

export function decodeOrder(bytes: Uint8Array): Order | null {
  if (bytes.length !== 3 || bytes[2] >> 6) return null;
  return {
    round: bytes[0], dest: bytes[1], action: (bytes[2] & 3) as Action,
    leave: (bytes[2] >> 2) & 3, post: (bytes[2] >> 4) & 3,
  };
}

export class OpeningAdapter implements SessionGame {
  constructor(readonly game: OpeningWatch) {}
  reset() { this.game.reset(); }
  start(players: Player[]) { this.game.start(players); }
  hash() { return this.game.hash(); }
  validate(slot: number, data: Uint8Array): number {
    const order = decodeOrder(data);
    return order && this.game.legal(slot, order) ? 0 : 1;
  }
  apply(slot: number, data: Uint8Array) {
    const order = decodeOrder(data);
    if (order) this.game.lock(slot, order);
  }
}
