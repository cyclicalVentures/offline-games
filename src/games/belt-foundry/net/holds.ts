import type { PauseView, Seat } from '../shared';

const HOST = 0;
type Missing = 'away' | 'disconnected';

/**
 * Every reason the match stands still. Time goes on only when none is left, and
 * after a short countdown when someone had to come back to the screen.
 */
export class Holds {
  private asked: 'host' | 'asked' | 'restored' | null = null;
  private agreed = new Set<Seat>();
  private missing = new Map<Seat, Missing>();
  private failed = false;
  private reason: PauseView['reason'] | null = null;
  private stopped: number | null = null;
  private warn = false;
  private interrupted: { since: number; left: number } | null = null;
  /** When play goes on, while counting down. */
  private at: number | null = null;

  constructor(
    /** Everybody who plays from a phone. */
    public humans: readonly Seat[],
    private readonly countdown: number,
    private readonly grace = 0,
  ) {}

  /**
   * Someone wants a break, or a saved match was opened. After that everyone has to
   * agree to go on. Only when the host stopped the match does the host decide alone.
   */
  ask(reason: 'host' | 'asked' | 'restored') {
    this.warn = true;
    this.interrupted = null;
    if (!this.asked) this.agreed.clear();
    this.asked ??= reason;
  }
  agree(seat: Seat) {
    this.agreed.add(seat);
    if (!this.unsure().length) this.asked = null;
  }
  /** Who still has to say that play may go on. */
  private unsure(): Seat[] {
    return this.humans.filter((s) => !this.agreed.has(s) && (this.asked !== 'host' || s === HOST));
  }
  /** Null when the player is back. */
  miss(seat: Seat, why: Missing | null, long = false) {
    if (why && long) this.warn = true;
    if (why) this.missing.set(seat, why);
    else this.missing.delete(seat);
  }
  fail(on: boolean) {
    if (on) this.warn = true;
    this.failed = on;
  }

  /** Why time stands still at `now`, or null while it runs. Also keeps the countdown. */
  check(now: number, syncing: Seat[] = []): PauseView | null {
    const missing = (why: Missing) => this.humans.filter((s) => this.missing.get(s) === why);
    const stop = (reason: PauseView['reason'], waitingFor: Seat[] = []): PauseView => {
      this.stopped ??= now;
      this.reason = reason;
      if (this.at !== null && !this.asked && !this.failed)
        this.interrupted = { since: now, left: Math.max(0, this.at - now) };
      this.at = null;
      return { reason, waitingFor, resumesIn: null };
    };
    if (this.failed) return stop('saveFailed');
    for (const why of ['disconnected', 'away'] as const) {
      const seats = missing(why);
      if (seats.length) return stop(why, seats);
    }
    if (this.asked) return stop(this.asked, this.unsure());
    if (!this.reason) return null;
    if (syncing.length) return stop('disconnected', syncing);
    // A short route change during a countdown freezes it at the number everyone saw.
    if (this.interrupted && now - this.interrupted.since < this.grace)
      this.at = now + this.interrupted.left;
    this.interrupted = null;
    // A brief automatic hold can end as soon as every human has the stopped view.
    if (!this.warn && now - this.stopped! < this.grace) this.at = now;
    // Alone, tapping resume is enough of a warning.
    if (this.humans.length === 1 && this.reason !== 'away') this.at = now;
    this.at ??= now + this.countdown;
    if (now >= this.at) {
      this.reason = this.at = null;
      this.stopped = null;
      this.warn = false;
      return null;
    }
    return { reason: this.reason, waitingFor: [], resumesIn: Math.ceil((this.at - now) / 1000) * 1000 };
  }
}
