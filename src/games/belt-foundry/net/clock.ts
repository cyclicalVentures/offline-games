export interface Clock {
  /** Milliseconds that only ever rise. */
  now(): number;
  /** Calls back again and again until the returned function is called. */
  every(ms: number, call: () => void): () => void;
}

export const browserClock: Clock = {
  now: () => performance.now(),
  every(ms, call) {
    const timer = setInterval(call, ms);
    return () => clearInterval(timer);
  },
};

/** Moves only when told to. Makes a session run the same way every time. */
export class ManualClock implements Clock {
  private time = 0;
  private timers = new Set<{ ms: number; next: number; call: () => void }>();
  now() {
    return this.time;
  }
  every(ms: number, call: () => void) {
    const timer = { ms, next: this.time + ms, call };
    this.timers.add(timer);
    return () => void this.timers.delete(timer);
  }
  /** Lets stored work finish between timers, like a real page would. */
  async advance(ms: number) {
    const end = this.time + ms;
    for (;;) {
      const [due] = [...this.timers].filter((t) => t.next <= end).sort((a, b) => a.next - b.next);
      if (!due) break;
      this.time = due.next;
      due.next += due.ms;
      due.call();
      await new Promise<void>((resolve) => setTimeout(resolve));
    }
    this.time = end;
  }
}
