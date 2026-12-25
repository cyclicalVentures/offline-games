import type { DepositId, ModuleId, ModuleType, ShipId, Tick } from '../../shared';

/**
 * What a rival remembers between looks at its view. Plain JSON, saved with the
 * match, so a resumed rival carries on with the same intentions.
 */
export interface Mind {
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
  /** Best saving it has seen lately from money spent, in seconds per credit. */
  money: number;
  /** Things that did not work, and the tick when they are worth another try. */
  wait: Record<string, number>;
  /** When each factory last changed its recipe. */
  changed: Record<ModuleId, Tick>;
  /** Since when its factories have been holding what others lack. */
  jam: Tick | null;
}
export type Errand =
  | { kind: 'idle'; since: number }
  | { kind: 'mine'; deposit: DepositId; since: number }
  | { kind: 'depot'; since: number; loading: boolean }
  | { kind: 'scout'; x: number; y: number; since: number };

export const newMind = (): Mind => ({
  looks: 0,
  plan: [],
  finish: 0,
  ship: 0,
  errand: { kind: 'idle', since: 0 },
  crew: { seconds: 60, loads: 12, hands: [] },
  money: 0.05,
  wait: {},
  changed: {},
  jam: null,
});

export const waits = (mind: Mind, key: string, tick: number) => (mind.wait[key] ?? 0) > tick;
export function hold(mind: Mind, key: string, until: number) {
  mind.wait[key] = until;
}
