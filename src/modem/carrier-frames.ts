import type { FrameResult } from './demodulator';

interface Reception {
  frame: FrameResult;
  hz: number;
  firstMs: number;
}

/** Finite receive filters can decode a faint image of a strong adjacent burst.
 * Keep its strongest copy across a few microphone blocks before sending feedback. */
export class CarrierFrames {
  private pending: Reception[] = [];
  readonly settleMs = 65;

  add(frame: FrameResult, hz: number, nowMs: number) {
    if (!frame.ok || !frame.payload) return;
    const bytes = frame.payload;
    const existing = this.pending.find(p => nowMs - p.firstMs <= this.settleMs &&
      p.frame.mode === frame.mode && p.frame.coding === frame.coding &&
      p.frame.payload?.length === bytes.length && bytes.every((b, i) => b === p.frame.payload![i]));
    if (!existing) this.pending.push({ frame, hz, firstMs: nowMs });
    else if (frame.level > existing.frame.level) {
      existing.frame = frame;
      existing.hz = hz;
    }
  }

  take(nowMs: number) {
    const ready: Reception[] = [];
    while (this.pending.length && nowMs - this.pending[0].firstMs >= this.settleMs)
      ready.push(this.pending.shift()!);
    return ready;
  }

  occupied(hz: number) { return this.pending.some(p => p.hz === hz); }
  clear() { this.pending = []; }
}
