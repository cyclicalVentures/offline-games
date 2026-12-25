import type { PauseView, Seat } from '../shared';

type Missing = 'away' | 'disconnected';

/**
 * Every reason the match stands still. Time goes on only when none is left, and
 * after a short countdown when someone had to come back to the screen.
 */
export class Holds {
  private asked: 'asked' | 'restored' | null = null;
  private agreed = new Set<Seat>();
  private missing = new Map<Seat, Missing>();
  private failed = false;
  private reason: PauseView['reason'] | null = null;
  /** When play goes on, while counting down. */
  private at: number | null = null;

  constructor(
    private readonly humans: readonly Seat[],
    private readonly countdown: number,
  ) {}

  /** Someone wants a break, or a saved match was opened. Everyone has to agree to go on. */
  ask(reason: 'asked' | 'restored') {
    if (!this.asked) this.agreed.clear();
    this.asked ??= reason;
  }
  agree(seat: Seat) {
    this.agreed.add(seat);
    if (this.humans.every((s) => this.agreed.has(s))) this.asked = null;
  }
  /** Null when the player is back. */
  miss(seat: Seat, why: Missing | null) {
    if (why) this.missing.set(seat, why);
    else this.missing.delete(seat);
  }
  fail(on: boolean) {
    this.failed = on;
  }

  /** Why time stands still at `now`, or null while it runs. Also keeps the countdown. */
  check(now: number): PauseView | null {
    const missing = (why: Missing) => this.humans.filter((s) => this.missing.get(s) === why);
    const stop = (reason: PauseView['reason'], waitingFor: Seat[] = []): PauseView => {
      this.reason = reason;
      this.at = null;
      return { reason, waitingFor, resumesIn: null };
    };
    if (this.failed) return stop('saveFailed');
    for (const why of ['disconnected', 'away'] as const) {
      const seats = missing(why);
      if (seats.length) return stop(why, seats);
    }
    if (this.asked)
      return stop(
        this.asked,
        this.humans.filter((s) => !this.agreed.has(s)),
      );
    if (!this.reason) return null;
    // Alone, tapping resume is enough of a warning.
    if (this.humans.length === 1 && this.reason !== 'away') this.at = now;
    this.at ??= now + this.countdown;
    if (now >= this.at) {
      this.reason = this.at = null;
      return null;
    }
    return { reason: this.reason, waitingFor: [], resumesIn: Math.ceil((this.at - now) / 1000) * 1000 };
  }
}
