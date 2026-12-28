import { PRICES, ROOM_PRICES, RULES_VERSION, TICK_RATE, type Placed } from '../shared';
import { tripIssue, type TripRequest, type TripResult } from '../shared/empty-trip';
import { placed } from './plan';
import { displayTime } from './presentation';

const results = new Map<string, number>();
const labels = {
  command: 'Needs command',
  power: 'Needs power',
  bots: 'Needs bots',
  propulsion: 'Needs thrust',
  steering: 'Needs steering',
  layout: 'Check layout',
  timeout: 'Timed out',
  stopped: 'Didn’t finish',
  unavailable: 'Unavailable',
};

export function tripText(result: TripResult) {
  if ('issue' in result) return labels[result.issue];
  return displayTime(result.ticks) + '.' + Math.floor((result.ticks % TICK_RATE) * 10 / TICK_RATE);
}

/** One simulation at a time. Edits replace the plan array. Panning, live cargo and parts in hand do not. */
export class TripMeter {
  private previous?: readonly Placed[];
  private worker?: Worker;
  private timer?: number;
  private busy = false;

  constructor(private output: HTMLElement) {}

  private show(result: TripResult) {
    this.output.textContent = tripText(result);
  }

  close() {
    window.clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = undefined;
    this.busy = false;
  }

  update(pieces: readonly Placed[]) {
    if (pieces === this.previous) return;
    this.previous = pieces;
    window.clearTimeout(this.timer);
    if (this.busy) this.close();
    const modules = pieces.map(placed);
    const prices = ROOM_PRICES ?? PRICES;
    const key = JSON.stringify([RULES_VERSION, prices, modules]);
    const ticks = results.get(key);
    if (ticks !== undefined) return this.show({ ticks });
    const issue = tripIssue(modules);
    if (issue) return this.show({ issue });
    this.output.textContent = 'Timing…';
    this.timer = window.setTimeout(() => this.run({ modules, prices }, key), 320);
  }

  private run(request: TripRequest, key: string) {
    try {
      const worker = this.worker ??= new Worker(new URL('../core/empty-trip-worker.ts', import.meta.url), { type: 'module' });
      this.busy = true;
      worker.onmessage = ({ data }: MessageEvent<TripResult>) => {
        if (this.worker !== worker) return;
        window.clearTimeout(this.timer);
        this.busy = false;
        if ('ticks' in data) {
          results.set(key, data.ticks);
          if (results.size > 32) results.delete(results.keys().next().value!);
        }
        this.show(data);
      };
      worker.onerror = () => {
        if (this.worker !== worker) return;
        this.close();
        this.show({ issue: 'unavailable' });
      };
      this.timer = window.setTimeout(() => {
        this.close();
        this.show({ issue: 'timeout' });
      }, 10_000);
      worker.postMessage(request);
    } catch {
      this.close();
      this.show({ issue: 'unavailable' });
    }
  }
}
