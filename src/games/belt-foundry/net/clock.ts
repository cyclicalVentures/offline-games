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

/** Lets stored work and messages finish, like the gap between two timers on a real page. */
function breathe(): Promise<void> {
  const { setImmediate } = globalThis as { setImmediate?: (call: () => void) => void };
  if (setImmediate) return new Promise((resolve) => setImmediate(resolve));
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(0);
  });
}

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
  /** Calls back once. */
  after(ms: number, call: () => void) {
    const stop = this.every(ms, () => {
      stop();
      call();
    });
    return stop;
  }
  /** The phone stops running for a while. Whatever was due in between happens once, afterwards. */
  nap(ms: number) {
    this.time += ms;
    for (const timer of this.timers) timer.next = Math.max(timer.next, this.time);
  }
  async advance(ms: number) {
    const end = this.time + ms;
    for (;;) {
      let due: { ms: number; next: number; call: () => void } | null = null;
      for (const t of this.timers) if (t.next <= end && (!due || t.next < due.next)) due = t;
      if (!due) break;
      this.time = due.next;
      due.next += due.ms;
      due.call();
      await breathe();
    }
    this.time = end;
  }
}
