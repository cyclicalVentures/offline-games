export interface CarrierScore {
  channel: number;
  hz: number;
  sent: number;
  times: number[];
}
export interface CarrierCheckResult {
  peer: number;
  state: 'running' | 'complete' | 'cancelled';
  current: number;
  rows: CarrierScore[];
}
export const CHECK_PASSES = 2;
export function rankedCarriers(rows: CarrierScore[]) {
  const mean = (r: CarrierScore) => r.times.reduce((a,b) => a + b, 0) / (r.times.length || 1);
  return [...rows].sort((a,b) => b.times.length - a.times.length || mean(a) - mean(b));
}

/** Count a round trip only when the addressed peer echoes this probe on the
 * very same carrier. A good return path elsewhere cannot mask a dead lane. */
export class CarrierCheck {
  result: CarrierCheckResult | null = null;
  private wait: { token:number; channel:number; pass:number; received:() => void; cancel:() => void } | null = null;
  constructor(private changed: () => void) {}

  async run(peer: number, token: number, candidates: {channel:number; hz:number}[], echoWindow: number,
    send: (channel:number, pass:number, active:() => boolean) => Promise<boolean>) {
    if (this.result?.state === 'running' || !candidates.length) return false;
    const run: CarrierCheckResult = {peer, state:'running', current:0, rows:candidates.map(c => ({...c, sent:0, times:[]}))};
    this.result = run;
    const active = () => this.result === run && run.state === 'running';
    for (let pass = 0; pass < CHECK_PASSES; pass++) {
      for (const row of run.rows) {
        if (!active()) return false;
        run.current = row.channel;
        row.sent++;
        this.changed();
        const start = performance.now();
        let finish!: (ok: boolean) => void;
        const answer = new Promise<boolean>(resolve => { finish = resolve; });
        this.wait = {token, channel:row.channel, pass, received:() => finish(true), cancel:() => finish(false)};
        const sent = await send(row.channel, pass, active);
        if (!active()) return false;
        if (!sent) finish(false);
        const timer = setTimeout(() => finish(false), echoWindow);
        if (await answer) row.times.push(performance.now() - start);
        clearTimeout(timer);
        if (!active()) return false;
        this.wait = null;
        this.changed();
      }
    }
    run.state = 'complete';
    this.changed();
    return true;
  }

  echo(from:number, token:number, channel:number, pass:number) {
    const w = this.wait;
    if (this.result?.state === 'running' && this.result.peer === from && w?.token === token && w.channel === channel && w.pass === pass) w.received();
  }
  cancel() {
    if (this.result?.state !== 'running') return;
    this.result.state = 'cancelled';
    this.wait?.cancel();
    this.wait = null;
    this.changed();
  }
}
