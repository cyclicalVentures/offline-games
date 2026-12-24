import type { SessionGame } from '../games/contract';

// Preserve the original one-byte header for ordinary rounds. Zero is reserved
// for archived results, 255 introduces a full turn number.
export function turnHeader(turn: number): Uint8Array {
  if (!Number.isSafeInteger(turn) || turn < 1 || turn > 0xffffffff) throw Error('Invalid turn.');
  if (turn < 255) return Uint8Array.of(turn);
  return Uint8Array.of(255, turn >>> 24, turn >>> 16, turn >>> 8, turn);
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

/** A private host-side inbox. No individual order is written to the public log. */
export class TurnInbox {
  private inputs = new Map<number, Uint8Array>();
  get mask() {
    return [...this.inputs.keys()].reduce((mask, slot) => mask | (1 << slot), 0);
  }
  snapshot(): [number, number[]][] {
    return [...this.inputs].map(([slot, data]) => [slot, [...data]]);
  }
  stage(game: SessionGame, count: number, slot: number, data: Uint8Array): boolean {
    if (!game.simultaneous?.turn || slot < 0 || slot >= count || data.length !== game.simultaneous.inputBytes)
      return false;
    const existing = this.inputs.get(slot);
    if (existing) return sameBytes(existing, data);
    if (game.validate(slot, data)) return false;
    this.inputs.set(slot, data.slice());
    return true;
  }
  take(game: SessionGame, count: number): Uint8Array | null {
    if (this.inputs.size !== count || !game.simultaneous) return null;
    const { turn, inputBytes } = game.simultaneous;
    const header = turnHeader(turn);
    const batch = new Uint8Array(header.length + count * inputBytes);
    batch.set(header);
    for (let slot = 0; slot < count; slot++)
      batch.set(this.inputs.get(slot)!, header.length + slot * inputBytes);
    this.inputs.clear();
    return batch;
  }
}

export function readBatch(batch: Uint8Array, count: number, inputBytes: number): Uint8Array[] {
  const offset = batch[0] === 255 ? 5 : 1;
  if (!count || batch.length !== offset + count * inputBytes) throw new Error('Incomplete round reveal.');
  return Array.from({ length: count }, (_, i) =>
    batch.slice(offset + i * inputBytes, offset + (i + 1) * inputBytes),
  );
}

export function applyBatch(game: SessionGame, batch: Uint8Array, seats: number) {
  const turns = game.simultaneous;
  if (!turns || !turns.turn) throw new Error('Unexpected round reveal.');
  const archived = batch[0] === 0;
  if (archived) {
    if (!turns.restoreResult) throw new Error('Unexpected archived result.');
    batch = batch.subarray(1);
  }
  const header = turnHeader(turns.turn);
  if (!sameBytes(header, batch.subarray(0, header.length))) throw new Error('Unexpected round reveal.');
  const inputs = readBatch(batch, seats, turns.inputBytes);
  if (inputs.some((input, slot) => game.validate(slot, input)))
    throw new Error('Round reveal contains an invalid order.');
  if (archived) turns.restoreResult!(inputs);
  else turns.reveal(inputs);
}
