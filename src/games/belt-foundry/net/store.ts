import type { Envelope, Receipt, Rotor, SaveSlot, View } from '../shared';

/** One accepted or refused command, or a mark that the match reached a tick. */
export interface Entry {
  /** Rises by one with every entry of a match. */
  n: number;
  tick: number;
  action: { envelope: Envelope; receipt: Receipt } | null;
}
/** What the host remembers of each seat's commands. */
export interface SeatLog {
  /** Highest sequence number already answered. */
  last: number;
  /** The newest answers, oldest first, with the payload hash each one belongs to. */
  receipts: { hash: string; receipt: Receipt }[];
}
/** The full state at one tick. `after` is the last journal entry it already contains. */
export interface Checkpoint {
  state: string;
  /** Display only, keyed by the globally unique module ID. */
  rotors?: Record<number, Rotor>;
  tick: number;
  after: number;
  seats: SeatLog[];
  /** The build that wrote it. Its journal only replays on the same rules. */
  rules: string;
}
export interface Slot extends Omit<SaveSlot, 'problem' | 'note'> {
  /** The other phone's verified identity by seat, so nobody else can take its place. */
  devices: (string | null)[];
  /** The rules it was last saved with. */
  rules?: string;
}
/** What a guest keeps: orders the host has not answered. Never a match that still runs. */
export interface GuestNotes {
  pending: Envelope[];
  /** The number for the next order. */
  next: number;
  /** What it saw last of a match that is over, to look back without the host. */
  ended?: View;
}

export interface Write {
  slot?: Slot;
  checkpoint?: Checkpoint;
  journal?: Entry[];
  guest?: GuestNotes;
}

/** Keeps matches on this phone. `commit` stores everything in one go or nothing at all. */
export interface Store {
  commit(match: string, write: Write): Promise<void>;
  list(): Promise<Slot[]>;
  load(match: string): Promise<{
    slot: Slot;
    checkpoint: Checkpoint | null;
    journal: Entry[];
    guest: GuestNotes | null;
  } | null>;
  remove(match: string): Promise<void>;
  /** Claims a match for this page until the returned function is called. Throws if another page has it. */
  hold(match: string): Promise<() => void>;
}
/** A name for a new match that no other match on this phone has. */
export async function newTitle(store: Store): Promise<string> {
  const taken = (await store.list()).map(({ title }) => Number(/^Match (\d+)$/.exec(title)?.[1] ?? 0));
  return `Match ${Math.max(0, ...taken) + 1}`;
}
const TAKEN = 'That match is already open in another window.';

/** Forgets everything when the page closes. For tests and private browsing. */
export class MemoryStore implements Store {
  private rows = new Map<
    string,
    { slot?: Slot; checkpoint?: Checkpoint; journal: Entry[]; guest?: GuestNotes }
  >();
  /** Tests set this to fail or delay a commit at an exact moment. */
  before: ((match: string, write: Write) => Promise<void> | void) | null = null;
  after: ((match: string, write: Write) => Promise<void> | void) | null = null;

  async commit(match: string, write: Write) {
    const copy = structuredClone(write);
    await this.before?.(match, copy);
    const row = this.rows.get(match) ?? { journal: [] };
    if (copy.slot) row.slot = copy.slot;
    if (copy.guest) row.guest = copy.guest;
    if (copy.checkpoint) {
      row.checkpoint = copy.checkpoint;
      row.journal = row.journal.filter((e) => e.n > copy.checkpoint!.after);
    }
    for (const entry of copy.journal ?? [])
      if (entry.n > (row.checkpoint?.after ?? 0)) row.journal.push(entry);
    this.rows.set(match, row);
    await this.after?.(match, copy);
  }
  async list() {
    return structuredClone([...this.rows.values()].flatMap((r) => (r.slot ? [r.slot] : [])));
  }
  async load(match: string) {
    const row = this.rows.get(match);
    if (!row?.slot) return null;
    return structuredClone({
      slot: row.slot,
      checkpoint: row.checkpoint ?? null,
      journal: row.journal,
      guest: row.guest ?? null,
    });
  }
  async remove(match: string) {
    this.rows.delete(match);
  }
  private held = new Set<string>();
  async hold(match: string) {
    if (this.held.has(match)) throw Error(TAKEN);
    this.held.add(match);
    return () => void this.held.delete(match);
  }
}

const NAME = 'offline-games.belt-foundry';
/** Matches in the browser's own database, which survives closing the app. */
export class BrowserStore implements Store {
  private opening: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    return (this.opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('slots', { keyPath: 'match' });
        db.createObjectStore('checkpoints');
        db.createObjectStore('guests');
        db.createObjectStore('journal');
      };
      request.onsuccess = () => {
        const db = request.result;
        // Another tab may need a newer layout. Let go and reopen on the next use.
        db.onversionchange = () => {
          db.close();
          this.opening = null;
        };
        db.onclose = () => (this.opening = null);
        resolve(db);
      };
      request.onerror = () => {
        this.opening = null;
        reject(request.error ?? Error('This browser would not open its storage.'));
      };
      request.onblocked = () => reject(Error('Close other copies of this app and try again.'));
    }));
  }
  private async run<T>(mode: IDBTransactionMode, work: (t: IDBTransaction) => () => T): Promise<T> {
    const begin = async () => {
      const db = await this.open();
      const stores = ['slots', 'checkpoints', 'guests', 'journal'];
      return db.transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : {});
    };
    const t = await begin().catch(() => {
      // A phone can cut the connection to its database while the app sleeps.
      this.opening = null;
      return begin();
    });
    return new Promise((resolve, reject) => {
      const read = work(t);
      t.oncomplete = () => resolve(read());
      t.onerror = t.onabort = () => reject(t.error ?? Error('This phone could not save.'));
    });
  }

  commit(match: string, { slot, checkpoint, journal, guest }: Write) {
    return this.run('readwrite', (t) => {
      if (slot) t.objectStore('slots').put(slot);
      if (guest) t.objectStore('guests').put(guest, match);
      const entries = t.objectStore('journal');
      if (checkpoint) {
        t.objectStore('checkpoints').put(checkpoint, match);
        entries.delete(IDBKeyRange.bound([match, 0], [match, checkpoint.after]));
      }
      for (const entry of journal ?? []) entries.put(entry, [match, entry.n]);
      return () => undefined;
    });
  }
  list() {
    return this.run('readonly', (t) => {
      const all = t.objectStore('slots').getAll();
      return () => all.result as Slot[];
    });
  }
  load(match: string) {
    return this.run('readonly', (t) => {
      const slot = t.objectStore('slots').get(match);
      const checkpoint = t.objectStore('checkpoints').get(match);
      const guest = t.objectStore('guests').get(match);
      const journal = t.objectStore('journal').getAll(IDBKeyRange.bound([match, 0], [match, Infinity]));
      return () =>
        slot.result
          ? {
              slot: slot.result as Slot,
              checkpoint: (checkpoint.result as Checkpoint | undefined) ?? null,
              guest: (guest.result as GuestNotes | undefined) ?? null,
              journal: journal.result as Entry[],
            }
          : null;
    });
  }
  remove(match: string) {
    return this.run('readwrite', (t) => {
      t.objectStore('slots').delete(match);
      t.objectStore('checkpoints').delete(match);
      t.objectStore('guests').delete(match);
      t.objectStore('journal').delete(IDBKeyRange.bound([match, 0], [match, Infinity]));
      return () => undefined;
    });
  }
  hold(match: string): Promise<() => void> {
    if (!navigator.locks) return Promise.resolve(() => {});
    return new Promise((resolve, reject) => {
      // A page that is just closing lets go within a moment.
      const signal = AbortSignal.timeout(2000);
      navigator.locks
        .request(`${NAME}:${match}`, { signal }, () => new Promise<void>((release) => resolve(release)))
        .catch(() => reject(Error(TAKEN)));
    });
  }
}
