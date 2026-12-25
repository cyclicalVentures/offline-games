import { parseCommand, payloadHash, type Envelope, type Receipt, type RejectCode } from '../shared';
import { SCHEMA } from '../core/match';
import { perform } from '../core/orders';
import { RULES_VERSION } from '../core/rules';
import { step } from '../core/step';
import type { State } from '../core/state';
import type { Checkpoint, Entry, SeatLog, Slot, Store, Write } from './store';

/** Answers kept for every seat. A phone never has this many commands unanswered. */
const KEEP = 128;
/** Ticks between marks that let a crash lose at most a second, and between full copies. */
const MARK = 10;
const CHECKPOINT = 150;

export const RULES = SCHEMA + '.' + RULES_VERSION;

/**
 * Holds the one real match. Each command changes the state once, and its answer
 * leaves only after the change and the answer are stored together.
 */
export class Authority {
  /** Entries not stored yet, oldest first. */
  private queue: Entry[] = [];
  private entry = 0;
  private copied = 0;
  private wantCopy = true;
  private writing: Promise<void> | null = null;
  private waiting: { n: number; resolve: (receipt: Receipt) => void; receipt: Receipt }[] = [];
  private changedSlot = false;
  /** Set while the phone cannot store the match. Play must stand still. */
  failure = '';
  savedTick = 0;

  constructor(
    readonly state: State,
    readonly seats: SeatLog[],
    private slot: Slot,
    private readonly store: Store,
    /** Called after every commit, with the answers that are now safe to send. */
    private readonly committed: () => void = () => {},
  ) {}

  static async restore(store: Store, match: string, committed?: () => void): Promise<Authority> {
    const row = await store.load(match);
    if (!row?.checkpoint) throw Error('That match is not saved on this phone.');
    const { slot, checkpoint, journal } = row;
    if (checkpoint.rules !== RULES && (journal.length || !checkpoint.rules.startsWith(SCHEMA + '.')))
      throw Error('That match was saved by another version of the game.');
    const state = JSON.parse(checkpoint.state) as State;
    const authority = new Authority(state, checkpoint.seats, slot, store, committed);
    authority.entry = checkpoint.after;
    // The same steps and commands in the same order lead to the same match.
    for (const { n, tick, action } of journal) {
      while (state.tick < tick) step(state);
      if (action) {
        const { envelope, receipt } = action;
        const again = authority.apply(envelope);
        if (JSON.stringify(again) !== JSON.stringify(receipt)) throw Error('The saved match does not add up.');
      }
      authority.entry = n;
    }
    authority.savedTick = state.tick;
    authority.copied = checkpoint.tick;
    return authority;
  }

  /** Moves the match on by one tick. Does nothing while the phone cannot save. */
  tick() {
    if (this.failure || this.state.result) return;
    step(this.state);
    if (this.state.tick % MARK === 0) this.log(null);
    if (this.state.tick - this.copied >= CHECKPOINT || this.state.result) this.wantCopy = true;
  }

  /**
   * Answers a command. The promise settles once the answer is stored. A repeated
   * command gets its first answer again and changes nothing.
   */
  submit(seat: number, value: unknown): Promise<Receipt> {
    const envelope = readEnvelope(value);
    if (!envelope) return Promise.resolve(refusal(value, this.state.tick, 'malformed'));
    const { id, seq, hash, match } = envelope;
    const refuse = (code: RejectCode): Receipt => ({ id, seq, tick: this.state.tick, ok: false, code });
    if (match !== this.state.match) return Promise.resolve(refuse('wrongMatch'));
    if (envelope.seat !== seat) return Promise.resolve(refuse('wrongSeat'));
    const log = this.seats[seat];
    const known = log.receipts.find((r) => r.receipt.id === id);
    if (known) {
      if (known.hash !== hash) return Promise.resolve(refuse('idReused'));
      // The first answer may still be on its way to storage.
      const pending = this.waiting.find((w) => w.receipt.id === id);
      return pending ? new Promise((resolve) => this.waiting.push({ ...pending, resolve })) : Promise.resolve(known.receipt);
    }
    if (seq <= log.last) return Promise.resolve(refuse('expired'));
    const receipt = this.apply(envelope);
    this.log({ envelope, receipt });
    return new Promise((resolve) => this.waiting.push({ n: this.entry, resolve, receipt }));
  }
  /** The sequence number a seat should use next. */
  next = (seat: number) => this.seats[seat].last + 1;

  private apply(envelope: Envelope): Receipt {
    const { id, seq, seat, hash, command } = envelope;
    const answer = perform(this.state, seat, command);
    const receipt: Receipt = { id, seq, tick: this.state.tick, ...answer };
    const log = this.seats[seat];
    log.last = seq;
    log.receipts.push({ hash, receipt });
    if (log.receipts.length > KEEP) log.receipts.shift();
    return receipt;
  }

  private log(action: Entry['action']) {
    this.queue.push({ n: ++this.entry, tick: this.state.tick, action });
  }

  /** Changes what the list of saves shows. Stored with the next commit. */
  describe(change: Partial<Slot>) {
    this.slot = { ...this.slot, ...change };
    this.changedSlot = true;
  }
  get row(): Readonly<Slot> {
    return this.slot;
  }

  /** Stores everything that is waiting. One write runs at a time. */
  async flush(exact = false): Promise<void> {
    if (exact) this.wantCopy = true;
    while (this.writing) await this.writing.catch(() => {});
    if (!this.queue.length && !this.wantCopy && !this.changedSlot) return;
    const journal = this.queue;
    const tick = this.state.tick;
    const write: Write = { journal };
    if (this.wantCopy) {
      write.checkpoint = this.copy();
      write.journal = [];
    }
    if (this.wantCopy || this.changedSlot)
      write.slot = this.slot = { ...this.slot, tick, updated: Date.now(), phase: this.state.result ? 'over' : 'playing' };
    const upTo = this.entry;
    this.writing = this.store.commit(this.state.match, write);
    try {
      await this.writing;
    } catch (error) {
      this.failure = error instanceof Error && error.message ? error.message : 'This phone could not save.';
      throw error;
    } finally {
      this.writing = null;
    }
    this.failure = '';
    this.queue = this.queue.filter((e) => e.n > upTo);
    if (write.checkpoint) {
      this.wantCopy = false;
      this.copied = tick;
    }
    this.changedSlot = false;
    this.savedTick = write.checkpoint ? tick : (journal.at(-1)?.tick ?? this.savedTick);
    const safe = this.waiting.filter((w) => w.n <= upTo);
    this.waiting = this.waiting.filter((w) => w.n > upTo);
    for (const { resolve, receipt } of safe) resolve(receipt);
    this.committed();
  }

  private copy(): Checkpoint {
    return {
      state: JSON.stringify(this.state),
      tick: this.state.tick,
      after: this.entry,
      seats: structuredClone(this.seats),
      rules: RULES,
    };
  }
}

/** Checks everything about a command that does not depend on the match. */
export function readEnvelope(value: unknown): Envelope | null {
  if (typeof value !== 'object' || value === null) return null;
  const { match, seat, seq, id, hash, command } = value as Record<string, unknown>;
  const parsed = parseCommand(command);
  if (typeof match !== 'string' || match.length > 64) return null;
  if (!Number.isInteger(seat) || !Number.isSafeInteger(seq) || (seq as number) < 1) return null;
  if (typeof id !== 'string' || !id || id.length > 64) return null;
  if (!parsed || hash !== payloadHash(parsed)) return null;
  return { match, seat: seat as number, seq: seq as number, id, hash: hash as string, command: parsed };
}
function refusal(value: unknown, tick: number, code: RejectCode): Receipt {
  const { id, seq } = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  return {
    id: typeof id === 'string' ? id.slice(0, 64) : '',
    seq: Number.isSafeInteger(seq) ? (seq as number) : 0,
    tick,
    ok: false,
    code,
  };
}
