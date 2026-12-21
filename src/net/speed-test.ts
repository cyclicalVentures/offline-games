import { Signal, SPEED_BLOCK_BYTES, SPEED_BLOCKS, type SpeedSignal } from './table-frame';

type Send = (type: SpeedSignal, peer: number, token: number, body: Uint8Array, current?: () => boolean) => Promise<boolean>;

export interface SpeedResult {
  peer: number;
  token: number;
  stage: 'sending' | 'report' | 'complete' | 'unconfirmed' | 'failed' | 'cancelled';
  sent: number;
  attempt: number;
  confirmed: number | null;
  startedAt: number;
  endedAt: number | null;
}

/** Three one-way data blocks, followed by a poll for one cumulative receipt.
 * A missing poll or reply can be retried without altering the delivery sample. */
export class LinkSpeedTest {
  result: SpeedResult | null = null;
  private seen = new Map<number, { token: number; mask: number }>();
  private wake: (() => void) | null = null;
  private closed = false;

  constructor(private send: Send, private changed: () => void, private reportTimeoutMs: number) {}

  get active(): boolean { return this.result?.stage === 'sending' || this.result?.stage === 'report'; }

  close() {
    this.closed = true;
    if (this.active && this.result) {
      this.result.stage = 'cancelled';
      this.result.endedAt = performance.now();
    }
    this.wake?.();
    this.seen.clear();
  }

  receive(type: SpeedSignal, peer: number, token: number, data: Uint8Array) {
    if (this.closed) return;
    const previous = this.seen.get(peer);
    if (type === Signal.SpeedBlock) {
      const mask = previous?.token === token ? previous.mask : 0;
      this.seen.set(peer, { token, mask: mask | (1 << data[0]) });
    } else if (type === Signal.SpeedRequest) {
      const mask = previous?.token === token ? previous.mask : 0;
      void this.send(Signal.SpeedReport, peer, token, Uint8Array.of(mask));
    } else {
      const run = this.result;
      if (run?.stage !== 'report' || run.peer !== peer || run.token !== token) return;
      let confirmed = 0;
      for (let i = 0; i < SPEED_BLOCKS; i++) confirmed += (data[0] >>> i) & 1;
      run.confirmed = confirmed;
      run.endedAt = performance.now();
      run.stage = 'complete';
      this.wake?.();
      this.changed();
    }
  }

  private waitForReply(): Promise<void> {
    return new Promise(resolve => {
      const finish = () => {
        clearTimeout(timer);
        this.wake = null;
        resolve();
      };
      const timer = setTimeout(finish, this.reportTimeoutMs);
      this.wake = finish;
    });
  }

  async start(peer: number, token: number): Promise<boolean> {
    if (this.closed || this.active) return false;
    const run: SpeedResult = { peer, token, stage: 'sending', sent: 0, attempt: 0, confirmed: null, startedAt: performance.now(), endedAt: null };
    this.result = run;
    this.changed();
    const current = () => !this.closed && this.result === run && run.endedAt === null;
    for (let i = 0; i < SPEED_BLOCKS; i++) {
      const body = new Uint8Array(SPEED_BLOCK_BYTES + 1);
      body[0] = i;
      for (let j = 1; j < body.length; j++) body[j] = (i + 29 * j) & 0xff;
      if (!await this.send(Signal.SpeedBlock, peer, token, body, current)) break;
      run.sent++;
      this.changed();
    }
    let requestedReport = false;
    if (current() && run.sent === SPEED_BLOCKS) {
      run.stage = 'report';
      for (let attempt = 1; attempt <= 2 && current(); attempt++) {
        run.attempt = attempt;
        this.changed();
        if (!await this.send(Signal.SpeedRequest, peer, token, new Uint8Array(0), current)) break;
        requestedReport = true;
        if (current()) await this.waitForReply();
      }
    }
    if (current()) {
      run.stage = requestedReport ? 'unconfirmed' : 'failed';
      run.endedAt = performance.now();
      this.changed();
    }
    return run.confirmed !== null;
  }
}
