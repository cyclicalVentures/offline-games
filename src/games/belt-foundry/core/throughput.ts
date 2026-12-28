import { GOODS, RATE_TICKS, TICK_RATE, type MaterialFlow, type ShipFlow, type Stock, type Tick } from '../shared';
import type { Hull, State } from './state';

type Channel = 'made' | 'used' | 'mined';
type Entry = [at: Tick, kind: Channel, good: number, units: number, machine: number];

/** Host-only, saved with the hull. Power changes every tick, goods only on
 * completed work. Never infer either from a difference in cargo or charge. */
export interface FlowMeter {
  since: Tick;
  through: Tick;
  /** Interleaved generation and consumption, at most one minute of pairs. */
  power: number[];
  goods: Entry[];
}
export const newMeter = (tick: Tick): FlowMeter => ({ since: tick, through: tick, power: [], goods: [] });

/** The window is (now - 60s, now]. No wall clock and no catch-up after a pause. */
export function advanceMeter(hull: Hull, tick: Tick) {
  const m = hull.meter ??= newMeter(tick - 1);
  if (m.through === tick) return m;
  const expired = tick - RATE_TICKS;
  while (m.goods.length && m.goods[0][0] <= expired) m.goods.shift();
  // Usually just the next slot. A gap longer than the window clears one ring.
  for (let t = Math.max(m.through, expired) + 1; t <= tick; t++) {
    const i = 2 * ((t - m.since - 1) % RATE_TICKS);
    m.power[i] = 0;
    m.power[i + 1] = 0;
  }
  m.through = tick;
  return m;
}

export function recordPower({ tick }: State, hull: Hull, direction: 'made' | 'used', n: number) {
  if (!n) return;
  const m = advanceMeter(hull, tick);
  if (tick <= m.since) return;
  const i = 2 * ((tick - m.since - 1) % RATE_TICKS);
  m.power[direction === 'made' ? i : i + 1] += n;
}
export function recordGoods({ tick }: State, hull: Hull, kind: Channel, good: number, units: number, machine = 0) {
  if (units) advanceMeter(hull, tick).goods.push([tick, kind, good, units, machine]);
}

function add(stock: Stock, g: number, n: number) {
  const key = GOODS[g];
  stock[key] = (stock[key] ?? 0) + n;
}

/** Read without advancing the clock or sharing any bucket with a view.
 * A rebuilt machine can reuse an id. Its predecessor's work remains in the
 * ship total, but is not work performed by the replacement. */
export function readMeter(hull: Hull, tick: Tick) {
  const m = hull.meter;
  const start = Math.max(m?.since ?? tick, tick - RATE_TICKS);
  const ticks = tick - start;
  const flow: ShipFlow = { ticks, made: {}, used: {}, mined: {} };
  const machines = new Map<number, MaterialFlow>();
  for (const p of hull.parts) if (p.fab) {
    machines.set(p.id, { ticks: tick - Math.max(start, p.fab.installed ?? start), made: {}, used: {} });
  }
  let made = 0, used = 0;
  if (m && ticks > 0) {
    for (let t = start + 1; t <= m.through; t++) {
      const i = 2 * ((t - m.since - 1) % RATE_TICKS);
      made += m.power[i];
      used += m.power[i + 1];
    }
    for (const [at, kind, g, n, id] of m.goods) {
      if (at <= start) continue;
      add(flow[kind], g, n);
      const fab = machines.get(id);
      if (fab && kind !== 'mined' && at > tick - fab.ticks) add(fab[kind], g, n);
    }
  }
  // The wire only needs millesimal rates. All accounting stays in whole units.
  const perSecond = (n: number) => ticks ? Math.round(n * TICK_RATE * 1000 / ticks) / 1000 : 0;
  return { flow, machines, generated: perSecond(made), consumed: perSecond(used) };
}
