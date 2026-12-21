import type { Player, SessionGame } from '../games/contract';
import type { GameRoom, SaveStore } from './room';

interface Save {
  version: 1; players: Player[]; events: { slot: number; bytes: number[] }[];
}

/** Replaying the committed input log also reconstructs a partially planned round. */
export class LocalRoom implements GameRoom {
  readonly seat = null;
  readonly status = '';
  started = false;
  private events: Save['events'] = [];

  constructor(readonly players: Player[], private game: SessionGame,
    private store: SaveStore | undefined, private key: string) {}

  static restore(game: SessionGame, store: SaveStore | undefined, key: string): LocalRoom | null {
    try {
      const raw = store?.getItem(key);
      if (!raw) return null;
      const save: Save = JSON.parse(raw);
      if (save.version !== 1 || !Array.isArray(save.players) || !Array.isArray(save.events)
        || !save.players.every((p, i) => p?.slot === i && typeof p.name === 'string')) return null;
      const room = new LocalRoom(save.players, game, store, key);
      game.start(room.players, new Uint8Array());
      for (const { slot, bytes } of save.events) {
        if (!Array.isArray(bytes) || !bytes.every(b => Number.isInteger(b) && b >= 0 && b <= 255)) throw new Error();
        const data = Uint8Array.from(bytes);
        if (game.validate(slot, data)) throw new Error();
        game.apply(slot, data);
      }
      room.events = save.events;
      room.started = true;
      return room;
    } catch {
      game.reset();
      return null;
    }
  }

  private save() {
    const save: Save = { version: 1, players: this.players, events: this.events };
    try { this.store?.setItem(this.key, JSON.stringify(save)); } catch { /* An unsaved watch can still finish. */ }
  }
  start() {
    if (this.started) return;
    this.game.start(this.players, new Uint8Array());
    this.started = true;
    this.save();
  }
  async submit(slot: number, data: Uint8Array): Promise<boolean> {
    if (!this.started || this.game.validate(slot, data)) return false;
    this.game.apply(slot, data);
    this.events.push({ slot, bytes: Array.from(data) });
    this.save();
    return true;
  }
  async close() { this.started = false; }
}
