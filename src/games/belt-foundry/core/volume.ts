import { GOODS, VOLUME_TICKS, type TradeVolume, type Tick } from '../shared';
import type { State } from './state';

type Channel = keyof TradeVolume;
type Clock = Pick<State, 'tick' | 'volumes'>;

/** One bucket only for ticks with executions. No order ids or counterparties.
 * The public totals never contain the event history itself. */
export interface VolumeLedger {
  through: Tick;
  ready: Tick;
  totals: TradeVolume;
  buckets: Record<Tick, Partial<TradeVolume>>;
}

export function newVolumes(resumedAt?: Tick): VolumeLedger {
  return {
    through: resumedAt ?? 0,
    ready: resumedAt === undefined ? 0 : resumedAt + VOLUME_TICKS,
    totals: { market: {}, colonyBuys: {}, colonySells: {} },
    buckets: {},
  };
}

/** Keep (tick - 15 minutes, tick]. A paused game never advances this clock.
 * Also support tools that advance several ticks between settlements. */
export function ageVolumes({ tick, volumes }: Clock) {
  if (!volumes || volumes.through === tick) return;
  const expired = tick - VOLUME_TICKS;
  if (expired >= 0) {
    if (volumes.through + 1 === tick) expire(volumes, expired);
    else for (const key of Object.keys(volumes.buckets)) if (+key <= expired) expire(volumes, +key);
  }
  volumes.through = tick;
}

function expire({ totals, buckets }: VolumeLedger, tick: Tick) {
  const bucket = buckets[tick];
  if (!bucket) return;
  for (const key of Object.keys(bucket) as Channel[]) {
    const stock = bucket[key]!;
    for (const good of GOODS)
      if (stock[good]) {
        const left = totals[key][good]! - stock[good];
        if (left) totals[key][good] = left;
        else delete totals[key][good];
      }
  }
  delete buckets[tick];
}

/** Call once for a matched pair or a paid load, never once for each account. */
export function recordVolume(clock: Clock, channel: Channel, g: number, qty: number) {
  const { tick, volumes } = clock;
  if (!volumes || qty <= 0) return;
  ageVolumes(clock);
  const bucket = (volumes.buckets[tick] ??= {});
  const here = (bucket[channel] ??= {});
  const total = volumes.totals[channel];
  const good = GOODS[g];
  here[good] = (here[good] ?? 0) + qty;
  total[good] = (total[good] ?? 0) + qty;
}

export function publicVolume({ tick, volumes }: Clock): TradeVolume | undefined {
  if (!volumes || tick < volumes.ready) return;
  const { market, colonyBuys, colonySells } = volumes.totals;
  return { market: { ...market }, colonyBuys: { ...colonyBuys }, colonySells: { ...colonySells } };
}
