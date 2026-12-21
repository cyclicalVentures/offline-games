import type { Player } from '../contract';
import { LocalRoom } from '../../play/local-room';
import type { GameRoom, OpenRoom, SaveStore } from '../../play/room';
import { CAPTAINS, OpeningWatch, type Order } from './opening';
import { encodeOrder, OPENING_GAME_ID, OpeningAdapter } from './orders';

const SAVE = 'opening-watch.local.v1';
type Kind = 'setup' | 'local' | 'host' | 'crew';
export interface OpeningState {
  kind: Kind; seat: number | null; handoff: boolean; busy: boolean;
  restored: boolean; status: string; players: Player[];
}

export class OpeningController {
  readonly game = new OpeningWatch();
  private readonly adapter = new OpeningAdapter(this.game);
  private room: GameRoom | null = null;
  private kind: Kind = 'setup';
  private handoff = false;
  private busy = false;
  private message = '';
  private restored = false;
  private generation = 0;
  onChange: (() => void) | null = null;

  constructor(private open: OpenRoom, private store?: SaveStore) {
    this.room = LocalRoom.restore(this.adapter, store, SAVE);
    if (this.room) {
      this.kind = 'local';
      this.handoff = !this.game.done;
      this.restored = true;
    }
  }

  get state(): OpeningState {
    const next = this.game.orders.findIndex(order => order === null);
    const seat = this.kind === 'local' ? (next < 0 ? null : next) : this.room?.seat ?? null;
    return { kind: this.kind, seat, handoff: this.handoff, busy: this.busy, restored: this.restored,
      status: this.message || this.room?.status || '', players: this.room?.players ?? [] };
  }

  local(count: number) {
    if (this.kind !== 'setup' || !Number.isInteger(count) || count < 2 || count > 6) return;
    const players = CAPTAINS.slice(0, count).map((name, slot) => ({ slot, name }));
    this.room = new LocalRoom(players, this.adapter, this.store, SAVE);
    this.kind = 'local'; this.handoff = true; this.message = '';
    this.room.start();
    this.onChange?.();
  }

  host(name: string) { return this.connect('host', name); }
  join(name: string) { return this.connect('crew', name); }

  private async connect(role: 'host' | 'crew', name: string) {
    if (this.kind !== 'setup' || this.busy) return;
    const generation = ++this.generation;
    this.kind = role; this.busy = true; this.message = 'Opening microphone…';
    this.onChange?.();
    try {
      const room = await this.open(role, name.trim() || (role === 'host' ? 'Bridge' : 'Crew'),
        this.adapter, { gameId: OPENING_GAME_ID, maxPlayers: 6 }, () => this.onChange?.());
      if (generation !== this.generation) { await room.close(); return; }
      this.room = room;
      this.message = '';
    } catch (error) {
      if (generation !== this.generation) return;
      this.kind = 'setup';
      this.message = error instanceof Error ? error.message : 'Could not open the microphone.';
    } finally {
      if (generation === this.generation) { this.busy = false; this.onChange?.(); }
    }
  }

  start() {
    if (this.kind === 'host' && this.room && !this.room.started && this.room.players.length >= 2) this.room.start();
  }
  ready() { this.handoff = false; this.restored = false; this.onChange?.(); }

  async submit(order: Order) {
    const { seat } = this.state;
    if (!this.room || this.busy || this.handoff || seat === null || !this.game.legal(seat, order)) return;
    const generation = this.generation;
    this.busy = true; this.message = '';
    this.onChange?.();
    try {
      const accepted = await this.room.submit(seat, encodeOrder(order));
      if (generation !== this.generation) return;
      if (!accepted) this.message = this.room.status || 'Order unconfirmed. You can try again.';
      else if (this.kind === 'local') this.handoff = !this.game.done;
    } catch (error) {
      if (generation === this.generation) this.message = error instanceof Error ? error.message : 'The order could not be sent.';
    } finally {
      if (generation === this.generation) { this.busy = false; this.onChange?.(); }
    }
  }

  async requestUpdate() {
    if (this.kind !== 'crew' || this.busy || !this.room?.requestUpdate) return;
    const generation = this.generation;
    this.busy = true;
    this.onChange?.();
    try {
      await this.room.requestUpdate();
      if (generation === this.generation) this.message = '';
    } catch (error) {
      if (generation === this.generation) this.message = error instanceof Error ? error.message : 'Could not request a game update.';
    } finally {
      if (generation === this.generation) { this.busy = false; this.onChange?.(); }
    }
  }

  async close() {
    ++this.generation;
    const room = this.room;
    this.room = null;
    await room?.close();
  }

  async restart() {
    await this.close();
    try { this.store?.removeItem(SAVE); } catch { /* Storage can be unavailable. */ }
    this.game.reset(); this.kind = 'setup'; this.handoff = false; this.busy = false;
    this.restored = false; this.message = '';
    this.onChange?.();
  }
}
