import type { DepositId, ModuleId, ModuleType, Seat, ShipId, Side, Tick } from '../../shared';
import type { Deal } from './deals';
import type { StyleName } from './styles';

/**
 * What a rival remembers between looks at its view. Plain JSON, saved with the
 * match, so a resumed rival carries on with the same intentions.
 */
export interface Mind {
  /** What kind of company it is. */
  style: StyleName;
  /** How often it has looked. Also decides which ideas it tries next. */
  looks: number;
  /** Modules it wants to add, in order. Only the first few are acted on. */
  plan: ModuleType[];
  /** Seconds its best plan was expected to take, and when it worked that out. */
  finish: number;
  /** Its main ship. */
  ship: ShipId;
  errand: Errand;
  /** Robot work it has watched: busy seconds and loads delivered, fading over time. */
  crew: { seconds: number; loads: number; hands: number[] };
  /** Units others took from rocks while it was away, over how long: resting rocks, then drifting ones. */
  taken: [units: number, seconds: number][];
  /** What was on each rock when it lost sight of it. */
  left: Record<DepositId, { units: number; seen: Tick; drifts: boolean }>;
  /** What buying a little of each good would save, in seconds, and its price in credits, when it last asked. */
  ideas: Record<number, [seconds: number, credits: number]>;
  /** What it makes for someone else right now. */
  deal: Deal | null;
  /** Its last trade in each good. */
  last: Record<number, { side: Side; price: number; tick: Tick }>;
  /** The last trade it has taken note of. */
  noted: number;
  /** What it offered last for goods nobody sells, in cents, by good. */
  bids: Record<number, number>;
  /** When each company last fired at it. */
  foes: Record<Seat, Tick>;
  /** Things that did not work, and the tick when they are worth another try. */
  wait: Record<string, number>;
  /** When each factory last changed its recipe. */
  changed: Record<ModuleId, Tick>;
  /** Since when its factories have been holding what others lack. */
  jam: Tick | null;
  /** Colours what it thinks of each plan until then, so that it is wrong in a steady way and does not waver. */
  mood?: { seed: number; until: Tick };
}
export type Errand =
  | { kind: 'idle'; since: number }
  | { kind: 'mine'; deposit: DepositId; since: number }
  | { kind: 'depot'; since: number; loading: boolean }
  | { kind: 'scout'; x: number; y: number; since: number }
  /** On its way to a protected zone, or waiting in one. */
  | { kind: 'flee'; since: number }
  /** `hull` is how sound it was at the start. */
  | { kind: 'fight'; target: ShipId; hull: number; since: number };

export const newMind = (style: StyleName = 'mixed'): Mind => ({
  style,
  looks: 0,
  plan: [],
  finish: 0,
  ship: 0,
  errand: { kind: 'idle', since: 0 },
  crew: { seconds: 60, loads: 12, hands: [] },
  taken: [
    [0, 0],
    [0, 0],
  ],
  left: {},
  ideas: {},
  deal: null,
  last: {},
  noted: 0,
  bids: {},
  foes: {},
  wait: {},
  changed: {},
  jam: null,
});

export const waits = (mind: Mind, key: string, tick: number) => (mind.wait[key] ?? 0) > tick;
export function hold(mind: Mind, key: string, until: number) {
  mind.wait[key] = until;
}

/** Ticks for which it stands by a trade and does not do the opposite at a loss. */
const REGRET = 1800;
/** The price of its last trade in a good, if that was a moment ago and on this side of the book. */
export function recent({ last }: Mind, good: number, side: Side, tick: Tick): number | null {
  const trade = last[good] as Mind['last'][number] | undefined;
  return trade?.side === side && tick - trade.tick < REGRET ? trade.price : null;
}

/** Seconds this much money would save, spent on the best ideas it has, best first. */
export function useOf({ ideas }: Mind, credits: number): number {
  let saved = 0;
  for (const [seconds, price] of ranked(ideas)) {
    const part = Math.min(1, credits / price);
    saved += seconds * part;
    credits -= price;
    if (credits <= 0) break;
  }
  return saved;
}
/** Seconds a credit the best idea it cannot afford any more would save. Buying anything worse can wait. */
export function marginOf({ ideas }: Mind, credits: number): number {
  for (const [seconds, price] of ranked(ideas)) {
    credits -= price;
    if (credits < 0) return seconds / price;
  }
  return 0;
}
const ranked = (ideas: Mind['ideas']) =>
  Object.values(ideas)
    .filter(([seconds]) => seconds > 0)
    .sort((a, b) => b[0] / b[1] - a[0] / a[1]);
