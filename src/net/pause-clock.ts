import type { Clock } from './link';

/** A microphone interruption consumes none of a receipt or retry window. */
export class PauseClock implements Clock {
  private pausedAt: number | null = null;
  private pausedMs = 0;
  private waits = new Set<{ end: number; finish: () => void; timer?: ReturnType<typeof setTimeout> }>();
  private closed = false;
  get paused() { return this.pausedAt !== null; }
  now() { return (this.pausedAt ?? Date.now()) - this.pausedMs; }
  sleep(ms: number): Promise<void> {
    if (this.closed) return Promise.resolve();
    return new Promise(resolve => {
      const wait = { end: this.now() + ms, finish: () => { this.waits.delete(wait); resolve(); }, timer: undefined as ReturnType<typeof setTimeout> | undefined };
      this.waits.add(wait);
      if (!this.paused) wait.timer = setTimeout(wait.finish, Math.max(0, ms));
    });
  }
  pause() {
    if (this.paused || this.closed) return;
    this.pausedAt = Date.now();
    for (const wait of this.waits) clearTimeout(wait.timer);
  }
  resume() {
    if (this.pausedAt === null || this.closed) return;
    this.pausedMs += Date.now() - this.pausedAt;
    this.pausedAt = null;
    for (const wait of this.waits) wait.timer = setTimeout(wait.finish, Math.max(0, wait.end - this.now()));
  }
  close() {
    this.closed = true;
    for (const wait of this.waits) { clearTimeout(wait.timer); wait.finish(); }
  }
}
