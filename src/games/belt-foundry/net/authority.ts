import { Recorder } from '../debug/record';
import { noteFailure } from '../debug/store';
import { OLD_ROOMS, parseCommand, payloadHash, type Envelope, type Receipt, type RejectCode } from '../shared';
import { OLDER, SCHEMA, upgrade } from '../core/match';
import { adoptQueues } from '../core/build-jobs';
import { openOlder } from '../core/older';
import { withTransfers49, withTransferCrews52, withTransfers58, withShipCrews60 } from '../core/transfer-history';
import { withCrew53, withStaffing63 } from '../core/crew';
import { withBatch65 } from '../core/looks';
import { withEnergy56 } from '../core/needs';
import { withMarket60 } from '../core/market';
import { withMiningOnly61 } from '../core/drill-attack';
import { adoptAttacks, isCombatOrder, withRoutes71 } from '../core/engagement';
import { withNearest62 } from '../core/ore-path';
import { withSalvage59 } from '../core/salvage';
import { withBays58 } from '../core/bay-refit';
import { withPose57 } from '../core/pose';
import { restoreRotors, saveRotors } from '../core/rotor';
import { perform } from '../core/orders';
import { RULES_VERSION } from '../core/rules';
import { MODULES, withEngines40, withFlight39, withSteering43 } from '../shared';
import { replayStep35, replayStep38, replayStep39, step } from '../core/step';
import { withBuild47, withProduction48, withProduction68, withRefit46 } from '../core/worksite';
import { withPorts44, withPorts45 } from '../core/ports';
import { withApproach50, withDocking53, withPose54, withPose55 } from '../core/flight';
import { withPirates51 } from '../core/colony/raiders';
import { withCrew42, type State } from '../core/state';
import type { Checkpoint, Entry, SeatLog, Slot, Store, Write } from './store';

/** Answers kept for every seat. A phone never has this many commands unanswered. */
const KEEP = 128;
/** Ticks between marks that let a crash lose at most a second, and between full copies. */
const MARK = 10;
const CHECKPOINT = 150;

export const RULES = SCHEMA + '.' + RULES_VERSION;
// Both prior builds used the same Colony planner. Only the earlier one
// also needs the pre-logistics crew rules while replaying the journal.
const PRE_LOGISTICS = '15.34';
const previousPlanner = (rules: string) => rules === PRE_LOGISTICS || rules === '16.35';
// Finish journals saved before the changes to mining and airlock recovery under their original rules.
// Orders of 16.36 lack a destination and replay unchanged without creating pickup reservations.
const previousRivals = (rules: string) => rules === '16.36' || rules === '18.38' || rules === '19.38';
// 20.40 lacks corridor recovery. As in 20.41, resume that version from a full checkpoint.
const previousEngines = (rules: string) => rules === '20.41';
/** Matches of 0.15 with a bigger thruster are marked `10b.`, so that older versions leave them alone. */
const rulesOf = (checkpoint: Checkpoint | null) => checkpoint?.rules.replace('b.', '.');
/** Rooms that got another size since keep the one they have. Every room of a match says what it is as `"type":"…"`, and no name that a player typed can look like that. */
export function keepSizes(state: string, rules: number) {
  for (const [old, { now, until }] of Object.entries(OLD_ROOMS))
    if (rules <= until) state = state.replaceAll(`"type":"${now}"`, `"type":"${old}"`);
  return state;
}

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
  private changedSlot = false;
  private writing: Promise<void> = Promise.resolve();
  /** The next round of writing, while it has not begun. */
  private queued: Promise<void> | null = null;
  private waiting: { resolve: (receipt: Receipt) => void; receipt: Receipt }[] = [];
  /** Set while the phone cannot store the match. Play must stand still. */
  failure = '';
  savedTick = 0;

  constructor(
    readonly state: State,
    readonly seats: SeatLog[],
    private slot: Slot,
    private readonly store: Store,
    /** Called once every order so far is stored, right before the answers go out. */
    public committed: () => void = () => {},
  ) {}

  static async restore(store: Store, match: string): Promise<Authority> {
    const row = await store.load(match);
    if (!row?.checkpoint) throw Error('That match is not saved on this phone.');
    const { slot, checkpoint, journal } = row;
    const problem = problemOf(row);
    if (problem) throw Error(problem);
    const savedRules = rulesOf(checkpoint)!;
    const rules = Number(savedRules.split('.')[1]);
    const state = JSON.parse(keepSizes(checkpoint.state, rules)) as State;
    openOlder(state, rules);
    if (checkpoint.rotors) restoreRotors(state, checkpoint.rotors);
    // Leave schema 15 in place only for this synchronous replay. The first
    // flush writes a full copy under the new rules before any new journal.
    const replay = savedRules === PRE_LOGISTICS;
    const advance = previousPlanner(savedRules) ? replayStep35 : previousRivals(savedRules) ? replayStep38 : savedRules === '19.39' ? replayStep39 : step;
    const underRules = advance !== step ? withFlight39 : previousEngines(savedRules) ? withEngines40 : null;
    if (!replay) upgrade(state);
    const authority = new Authority(state, checkpoint.seats, slot, store);
    authority.entry = checkpoint.after;
    // Under other rules the orders after the full copy would lead somewhere else. The match goes on from the copy, and
    // the next one takes the place of those orders, so their numbers are used up.
    const old = goesBack(row) > 0;
    if (old) authority.entry = journal.at(-1)!.n;
    // The same steps and commands in the same order lead to the same match.
    else {
      const play = () => {
        for (const { n, tick, action } of journal) {
          while (state.tick < tick) advance(state);
          if (action) {
            const { envelope, receipt } = action;
            // 32.64 replays unchanged. Only a new checkpoint can introduce a scrap order.
            if (rules < 65 && envelope.command.type === 'scrapShip')
              throw Error('The saved match does not add up.');
            if (rules < 72 && isCombatOrder(envelope.command)) throw Error('The saved match does not add up.');
            const again = authority.apply(envelope);
            // Older closed buys omitted the display-only parcel key. Keep
            // their retry receipt byte for byte, including its absence.
            if (again.ok && again.made?.type === 'order' && receipt.ok && receipt.made?.type === 'order'
                && receipt.made.purchase === undefined) delete again.made.purchase;
            if (JSON.stringify(again) !== JSON.stringify(receipt))
              throw Error('The saved match does not add up.');
          }
          authority.entry = n;
        }
      };
      // Only new ticks can pull loose parts directly into a planned build.
      // Preserve earlier movement and engine rules for their journals too.
      // Up to 28.58 both dismantling and the company transfer cap affect receipts.
      // 29.60 added wreck mining but retained ship-only transfer crews
      // and discarded older prices. Replay both limits before upgrading.
      const routes = () => rules <= 71 ? withRoutes71(play) : play();
      // Before rules 74 a construction queue borrowed one fabricator beside the normal scheduler.
      const queues = () => rules < 74 ? withProduction68(routes) : routes();
      const batches = () => rules <= 65 ? withBatch65(state, queues) : queues();
      const staffing = () => rules <= 63 ? withStaffing63(state, batches) : batches();
      const paths = () => rules <= 62 ? withNearest62(staffing) : staffing();
      // A drill-only Attack was rejected and mixed hulls could only fire their guns.
      const attacks = () => rules <= 61 ? withMiningOnly61(paths) : paths();
      const trades = () => rules <= 60 ? withShipCrews60(() => withMarket60(attacks)) : attacks();
      const mining = () => rules <= 59 ? withSalvage59(trades) : trades();
      const refits = () => rules <= 58 ? withTransfers58(() => withBays58(mining)) : mining();
      const energy = () => rules <= 56 ? withEnergy56(state, refits) : refits();
      const pose = () => rules <= 54 ? withPose54(energy) : rules === 55 ? withPose55(energy)
        : rules <= 57 ? withPose57(energy) : energy();
      const docking = () => rules <= 53 ? withDocking53(() => withCrew53(state, pose)) : pose();
      const crews = () => rules <= 52 ? withTransferCrews52(docking) : docking();
      const raids = () => rules <= 51 ? withPirates51(crews) : crews();
      const approach = () => rules <= 50 ? withApproach50(raids) : raids();
      const resume = () => underRules ? underRules(approach) : approach();
      const steering = () => rules <= 43 ? withSteering43(() => rules <= 42 ? withCrew42(state, resume) : resume()) : resume();
      const ports = () => rules <= 44 ? withPorts44(steering) : rules === 45 ? withPorts45(steering) : steering();
      const builds = () => rules <= 47 ? withBuild47(() => rules <= 46 ? withRefit46(ports) : ports()) : ports();
      const production = () => rules <= 48 ? withProduction48(builds) : builds();
      if (rules <= 49) withTransfers49(production);
      else production();
    }
    if (replay) upgrade(state);
    if (rules <= 71) adoptAttacks(state);
    if (rules < 74) adoptQueues(state);
    // The last paid angle is visible on a paused save. Convert its signed
    // fraction once, after the old journal, without changing push or energy.
    if (rules <= 43) for (const { parts } of state.hulls) for (const p of parts) {
      const thrust = MODULES[p.type].thrust;
      if (thrust && p.swing && thrust.tilt !== 10) p.swing *= 10 / thrust.tilt;
    }
    authority.savedTick = state.tick;
    authority.copied = checkpoint.tick;
    return authority;
  }

  trace?: Recorder;
  traceFailure = false;
  record(on: boolean) {
    if (!on) {
      this.trace?.stop();
      this.trace = undefined;
      this.traceFailure = false;
      return;
    }
    if (this.trace || this.slot.mode === 'guest') return;
    try {
      this.trace = new Recorder(this.state, this.slot.mode, RULES, this.entry, () => this.seats.map(s => s.last));
      if (!this.unsaved) this.trace.saved(this.savedTick, this.copied, this.entry, true);
    } catch {
      this.traceFailure = true;
      noteFailure(true);
    }
  }

  /** Moves the match on by one tick. Does nothing while the phone cannot save. */
  tick() {
    if (this.failure || this.state.result) return;
    if (!this.trace) step(this.state);
    else {
      const start = performance.now();
      try { step(this.state); }
      catch (error) { this.trace.error('step'); throw error; }
      this.trace.tick(performance.now() - start);
    }
    if (this.state.tick % MARK === 0) this.log(null);
    if (this.state.tick - this.copied >= CHECKPOINT || this.state.result) this.wantCopy = true;
  }

  /**
   * Answers a command. The promise settles once the answer is stored. A repeated
   * command gets its first answer again and changes nothing.
   */
  submit(seat: number, value: unknown): Promise<Receipt> {
    const envelope = readEnvelope(value);
    if (!envelope) {
      this.trace?.error('invalid');
      return Promise.resolve(refusal(value, this.state.tick, 'malformed'));
    }
    const { id, seq, hash, match } = envelope;
    const refuse = (code: RejectCode): Receipt => {
      this.trace?.refusal(seat, code);
      return { id, seq, tick: this.state.tick, ok: false, code };
    };
    if (match !== this.state.match) return Promise.resolve(refuse('wrongMatch'));
    if (envelope.seat !== seat) return Promise.resolve(refuse('wrongSeat'));
    const log = this.seats[seat];
    const known = log.receipts.find((r) => r.receipt.id === id);
    if (known) {
      if (known.hash !== hash) return Promise.resolve(refuse('idReused'));
      // The first answer may still be on its way to storage.
      if (!this.waiting.some((w) => w.receipt.id === id)) return Promise.resolve(known.receipt);
      return new Promise((resolve) => this.waiting.push({ resolve, receipt: known.receipt }));
    }
    if (seq <= log.last) return Promise.resolve(refuse('expired'));
    let receipt: Receipt;
    try { receipt = this.apply(envelope); }
    catch (error) { this.trace?.error('command'); throw error; }
    this.log({ envelope, receipt });
    this.trace?.order(seat, seq, this.entry, envelope.command, receipt);
    // The list of saved matches has to say that this one is not over any more.
    if (receipt.ok && envelope.command.type === 'extend') this.wantCopy = true;
    return new Promise((resolve) => this.waiting.push({ resolve, receipt }));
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

  /** Different whenever there may be something new to show. */
  get version() {
    return this.state.tick + '.' + this.entry;
  }
  /** True while an order has changed the match but is not stored yet. Nobody may see it. */
  get unsaved() {
    return this.queue.some((e) => e.action);
  }

  /**
   * Stores everything that is waiting. One write runs at a time, and orders that
   * arrive meanwhile go into the next one before anything is shown or answered.
   */
  flush(exact = false): Promise<void> {
    if (exact) this.wantCopy = true;
    // Everyone who asks during a write shares the one after it.
    this.queued ??= this.writing = this.writing
      .catch(() => {})
      .then(async () => {
        this.queued = null;
        while (this.queue.length || this.wantCopy || this.changedSlot) {
          await this.write();
          if (!this.unsaved) break;
        }
      });
    return this.queued;
  }

  private async write() {
    const journal = this.queue;
    const { tick } = this.state;
    const write: Write = { journal };
    if (this.wantCopy) {
      write.checkpoint = this.copy();
      write.journal = [];
    }
    if (this.wantCopy || this.changedSlot)
      write.slot = this.slot = {
        ...this.slot,
        rules: RULES,
        game: this.state.mode, practice: this.state.practice, seat: 0, ends: this.state.colony?.clock.ends,
        tick,
        updated: Date.now(),
        phase: this.state.result ? 'over' : 'playing',
      };
    const upTo = this.entry;
    this.wantCopy = this.changedSlot = false;
    try {
      await this.store.commit(this.state.match, write);
    } catch (error) {
      this.trace?.error('save');
      this.wantCopy ||= !!write.checkpoint;
      this.changedSlot ||= !!write.slot;
      this.failure = error instanceof Error && error.message ? error.message : 'This phone could not save.';
      throw error;
    }
    this.failure = '';
    this.queue = this.queue.filter((e) => e.n > upTo);
    if (write.checkpoint) this.copied = tick;
    this.savedTick = write.checkpoint ? tick : (journal.at(-1)?.tick ?? this.savedTick);
    if (this.unsaved) return;
    this.trace?.saved(this.savedTick, this.copied, upTo, !!write.checkpoint || journal.some(e => e.action));
    // Show the result first, so an answer never arrives before what it talks about.
    this.committed();
    const answers = this.waiting;
    this.waiting = [];
    for (const { resolve, receipt } of answers) resolve(receipt);
  }

  private copy(): Checkpoint {
    const state = JSON.stringify(this.state);
    const rotors = saveRotors(this.state);
    return { state, ...(Object.keys(rotors).length && { rotors }), tick: this.state.tick, after: this.entry, seats: structuredClone(this.seats), rules: RULES };
  }
}

interface Saved {
  checkpoint: Checkpoint | null;
  journal: readonly Entry[];
}
/** Why this build cannot open a saved match, or nothing. A full copy of the same shape keeps working under changed rules. */
export function problemOf({ checkpoint }: Saved): string {
  const rules = rulesOf(checkpoint);
  return !rules || [SCHEMA, ...OLDER].some((shape) => rules.startsWith(shape + '.')) ? '' : 'That match was saved by another version of the game.';
}
/**
 * Ticks of play that opening this match leaves out, at most one distance between full copies. That happens only when the
 * app was ended in the middle of play and then updated: whoever leaves, pauses or goes to another app writes a full copy.
 */
export function goesBack({ checkpoint, journal }: Saved): number {
  const rules = rulesOf(checkpoint);
  // Only a mining job without a region behaves differently since 35.68, and no journal up to then can hold one.
  if (rules === '33.65' || rules === '34.66' || rules === '35.67' || rules === '35.68') return 0;
  // An attack replaced the route until then, see `withRoutes71`.
  if (rules === '35.69') return 0;
  // Mining insert-first was added in 35.73. Both journals replay before
  // the old borrowed-fabricator queue is adopted as a construction job.
  if (rules === '35.72' || rules === '35.73') return 0;
  if (!checkpoint || !rules || rules === RULES || rules === '32.64' || rules === '31.63' || rules === '31.62' || rules === '30.62' || rules === '30.61' || rules === '29.60' || rules === '29.59' || rules === '28.58' || rules === '28.57' || rules === '28.56' || rules === '28.55' || rules === '28.54' || rules === '28.53' || rules === '28.52' || rules === '27.51' || rules === '26.50' || rules === '26.49' || rules === '25.48' || rules === '24.47' || rules === '23.46' || rules === '22.46' || rules === '22.45' || rules === '21.44' || rules === '21.43' || rules === '21.42' || previousEngines(rules) || rules === '19.39' || previousRivals(rules) || previousPlanner(rules) || !journal.length) return 0;
  return Math.max(1, journal.at(-1)!.tick - checkpoint.tick);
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
