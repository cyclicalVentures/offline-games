import type { Player, SessionGame } from '../games/contract';
import { LocalRoom } from './local-room';
import type { GameRoom, OpenRoom, SaveStore } from './room';
interface Game<O> {
  ships: Player[];
  done: boolean;
  reset(): void;
  idle(slot: number): O;
  draft?(slot: number): O;
  preview(slot: number, o: O): { legal: boolean };
}
interface TableRules<O, C, H> {
  id: number;
  save: string;
  hostSave: string;
  names: readonly string[];
  hulls: readonly H[];
  config: (c: C, n: number) => Uint8Array;
  encode: (slot: number, o: O) => Uint8Array;
}
type Kind = 'setup' | 'local' | 'host' | 'crew';
export interface GameState {
  kind: Kind;
  seat: number | null;
  handoff: boolean;
  busy: boolean;
  restored: boolean;
  status: string;
  players: Player[];
  locked: number[];
  resumeHost: boolean;
  resumeCrew: boolean;
  resumeLocal: boolean;
  soundPaused: boolean;
  catchingUp: boolean;
  awaitingOrder: boolean;
}

export class TableController<O, C extends { hulls?: H[] }, H extends string, G extends Game<O>> {
  private room: GameRoom | null = null;
  private kind: Kind = 'setup';
  private handoff = false;
  private busy = false;
  private message = '';
  private restored = false;
  private generation = 0;
  private opening?: AbortController;
  private unwrittenDraft?: {key:string; value:string};
  onChange: (() => void) | null = null;

  constructor(
    readonly game: G,
    private adapter: SessionGame,
    private rules: TableRules<O, C, H>,
    private open: OpenRoom,
    private store?: SaveStore,
  ) {
    if (!this.saved(this.rules.save + '.parked') && !this.saved(this.rules.hostSave) && !this.saved(this.guestKey))
      this.resumeLocal();
  }

  resumeLocal() {
    if (this.kind !== 'setup') return;
    this.room = LocalRoom.restore(this.adapter, this.store, this.rules.save);
    if (this.room) {
      this.kind = 'local';
      this.handoff = !this.game.done;
      this.restored = true;
      this.remove(this.rules.save + '.parked');
      this.onChange?.();
    } else if (this.saved(this.rules.save)) {
      this.message = 'This phone could not read the saved game.';
      this.onChange?.();
    }
  }

  transport: 'wifi' | 'sound' = 'sound';
  async pairWifi() { await this.room?.pair?.(); }
  get wifi() { return this.room?.wifi; }
  get connections() { return this.room?.connections ?? []; }

  get state(): GameState {
    const locked = this.room?.locked ?? [];
    const next = this.game.ships.findIndex((ship) => !locked.includes(ship.slot));
    const seat = this.kind === 'local' ? (next < 0 ? null : next) : (this.room?.seat ?? null);
    return {
      kind: this.kind,
      seat,
      locked,
      resumeHost: this.kind === 'setup' && this.saved(this.rules.hostSave),
      resumeCrew: this.kind === 'setup' && this.saved(this.guestKey),
      resumeLocal: this.kind === 'setup' && this.saved(this.rules.save),
      soundPaused: !!this.room?.soundPaused,
      catchingUp: !!this.room?.catchingUp,
      awaitingOrder: !!this.room?.awaitingOrder,
      handoff: this.handoff,
      busy: this.busy,
      restored: this.restored,
      status: this.message || this.room?.status || '',
      players: this.room?.players ?? [],
    };
  }

  private get guestKey() { return this.rules.save + '.guest'; }
  private saved(key: string): boolean {
    try {
      return !!this.store?.getItem(key);
    } catch {
      return false;
    }
  }
  private remove(key: string) {
    try { this.store?.removeItem(key); } catch { /* Storage may be unavailable. */ }
  }
  saveDraft(key: string, order: O) {
    if (!this.store) return;
    const storageKey = this.rules.save + '.draft.' + this.kind, value = JSON.stringify({key, order});
    try { this.store.setItem(storageKey, value); this.unwrittenDraft = undefined; }
    catch { this.unwrittenDraft = {key:storageKey, value}; }
  }
  readDraft(key: string, slot: number): O {
    try {
      const entry = JSON.parse(this.store?.getItem(this.rules.save + '.draft.' + this.kind) ?? 'null');
      if (entry?.key === key && this.game.preview(slot, entry.order).legal) return entry.order;
    } catch { /* Use a fresh order for an unreadable draft. */ }
    return this.game.draft?.(slot) ?? this.game.idle(slot);
  }
  local(options: C = {} as C, names: readonly string[] = [], count = this.rules.names.length) {
    if (this.kind !== 'setup') return;
    const players = this.rules.names
      .slice(0, count)
      .map((fallback, slot) => ({ slot, name: names[slot]?.trim() || fallback }));
    this.room = new LocalRoom(players, this.adapter, this.store, this.rules.save);
    this.kind = 'local';
    this.remove(this.rules.save + '.parked');
    this.handoff = true;
    this.message = '';
    this.room.start(this.rules.config(options, count));
    this.onChange?.();
  }

  host(name: string, hull: H = this.rules.hulls[0]) {
    return this.connect('host', name, false, hull);
  }
  resumeHost(name: string) {
    return this.connect('host', name, true);
  }
  resumeCrew(name: string) {
    return this.connect('crew', name, true);
  }
  async resumeSound() {
    const room = this.room;
    if (!room?.resumeSound) return;
    this.message = '';
    try { await room.resumeSound(); }
    catch (error) {
      if (this.room === room) this.message = error instanceof Error ? error.message : 'Could not reopen the microphone.';
    }
    this.onChange?.();
  }
  join(name: string, hull: H = this.rules.hulls[0]) {
    return this.connect('crew', name, false, hull);
  }

  private async connect(role: 'host' | 'crew', name: string, resume = false, hull: H = this.rules.hulls[0]) {
    if (this.kind !== 'setup' || this.busy) return;
    const generation = ++this.generation;
    this.opening = new AbortController();
    this.kind = role;
    this.busy = true;
    if (resume) {
      try { this.transport = this.store?.getItem(this.rules.save + '.' + role + '.transport') === 'wifi' ? 'wifi' : 'sound'; } catch {}
    }
    this.message = this.transport === 'wifi' ? 'Opening local Wi-Fi…' : 'Opening microphone…';
    this.onChange?.();
    try {
      const room = await this.open(
        role,
        name.trim(),
        this.adapter,
        {
          transport: this.transport,
          gameId: this.rules.id,
          maxPlayers: this.rules.names.length,
          lobbyChoice: this.rules.hulls.indexOf(hull),
          resume,
          guestKey: this.guestKey,
          signal: this.opening.signal,
          store: this.store,
        },
        () => this.onChange?.(),
      );
      if (generation !== this.generation) {
        await room.close();
        return;
      }
      this.room = room;
      try { this.store?.setItem(this.rules.save + '.' + role + '.transport', this.transport); } catch {}
      this.message = '';
    } catch (error) {
      if (generation !== this.generation) return;
      this.kind = 'setup';
      this.message = error instanceof Error ? error.message : 'Could not open the microphone.';
    } finally {
      if (generation === this.generation) {
        this.opening = undefined;
        this.busy = false;
        this.onChange?.();
      }
    }
  }

  start(options: C = {} as C) {
    if (
      this.kind !== 'host' ||
      !this.room ||
      this.room.soundPaused ||
      this.room.catchingUp ||
      this.room.started ||
      this.room.players.length < (this.adapter.minPlayers ?? 2)
    )
      return;
    const hulls = this.room.players
      .slice()
      .sort((a, b) => a.slot - b.slot)
      .map((p) => this.rules.hulls[p.lobbyChoice ?? 0]);
    this.room.start(this.rules.config({ ...options, hulls }, this.room.players.length));
    try {
      this.store?.setItem(this.rules.hostSave, '1');
    } catch {
      /* Play without a save. */
    }
  }
  standIn(slot: number) {
    if (
      this.kind !== 'host' ||
      !this.room?.standIn ||
      this.game.done ||
      this.room.locked.includes(slot) ||
      !this.game.ships[slot]
    )
      return;
    this.room.standIn(slot, this.rules.encode(slot, this.game.idle(slot)));
  }
  ready() {
    this.handoff = false;
    this.restored = false;
    this.onChange?.();
  }

  async submit(order: O) {
    const { seat } = this.state;
    if (
      !this.room ||
      this.room.soundPaused ||
      this.room.catchingUp ||
      this.busy ||
      this.handoff ||
      seat === null ||
      this.room.locked.includes(seat) ||
      !this.game.preview(seat, order).legal
    )
      return;
    const generation = this.generation;
    this.busy = true;
    this.message = '';
    this.onChange?.();
    try {
      const accepted = await this.room.submit(seat, this.rules.encode(seat, order));
      if (generation !== this.generation) return;
      if (!accepted) this.message = this.room.status || 'Order unconfirmed. You can try again.';
      else if (this.kind === 'local') this.handoff = !this.game.done;
    } catch (error) {
      if (generation === this.generation)
        this.message = error instanceof Error ? error.message : 'The order could not be sent.';
    } finally {
      if (generation === this.generation) {
        this.busy = false;
        this.onChange?.();
      }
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
      if (generation === this.generation)
        this.message = error instanceof Error ? error.message : 'Could not request a game update.';
    } finally {
      if (generation === this.generation) {
        this.busy = false;
        this.onChange?.();
      }
    }
  }

  async close() {
    ++this.generation;
    this.opening?.abort();
    this.opening = undefined;
    const room = this.room;
    this.room = null;
    await room?.close();
  }

  async restart() {
    if (this.room?.started || (this.kind === 'crew' && this.room?.seat != null)) {
      this.room?.discard?.();
      if (this.kind === 'host') this.remove(this.rules.hostSave);
      if (this.kind === 'local') this.remove(this.rules.save);
      this.remove(this.rules.save + '.draft.' + this.kind);
    }
    await this.leave();
  }

  saveForLater(): boolean {
    if (!this.room?.started) return true;
    if (!this.store || !this.room.save?.()) return false;
    try {
      if (this.unwrittenDraft) this.store.setItem(this.unwrittenDraft.key, this.unwrittenDraft.value);
      if (this.kind === 'host') this.store.setItem(this.rules.hostSave, '1');
      this.unwrittenDraft = undefined;
      return true;
    } catch { return false; }
  }

  async leave() {
    if (this.kind === 'local' && this.saved(this.rules.save)) {
      try { this.store?.setItem(this.rules.save + '.parked', '1'); } catch { /* Optional storage. */ }
    }
    await this.close();
    this.unwrittenDraft = undefined;
    this.game.reset();
    this.kind = 'setup';
    this.handoff = false;
    this.busy = false;
    this.restored = false;
    this.message = '';
    this.onChange?.();
  }
}
