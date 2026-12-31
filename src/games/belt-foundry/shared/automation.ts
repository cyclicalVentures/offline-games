import type { FabGood, Good, RawGood, Stock } from './goods';
import type { ProductionView } from './view';

export type AutomationEndpoint = { station: number } | { ship: number };
export type AutomationPlan =
  | { kind: 'industry'; good: FabGood; target: 'make' | 'maintain'; qty: number }
  /** Omit the destination or send null to keep ore aboard for pickup. Without
   * a region the ship goes on to the nearest known deposit, wherever it is. */
  | { kind: 'mine'; ore: RawGood; region: number | null; to?: AutomationEndpoint | null }
  | { kind: 'freight'; good: Good; from: AutomationEndpoint; to: AutomationEndpoint; minStock: number; minCargo: number };

export type AutomationStatus = ProductionView['status'] | 'queued' | 'noCore' | 'corePower'
  | 'moving' | 'mining' | 'loading' | 'unloading' | 'noOre' | 'noSource' | 'noDestination'
  | 'noDrill' | 'minCargo' | 'busy' | 'manualRoute' | 'threat' | 'depleted' | 'destinationFull' | 'sourceLow' | 'cargoFull';

export interface AutomationJobView {
  id: number;
  plan: AutomationPlan;
  paused: boolean;
  /** Exactly one slot while true. A queued or blocked job can have zero slots. */
  active: boolean;
  status: AutomationStatus;
  /** Units made for Make, units aboard for Maintain, mining and freight. */
  progress: number;
  modules: number[];
  missing?: Stock;
  /** Shortage for the whole remaining target before reducing to runnable lots.
   * Empty when funded. Absent when no industrial forecast was possible. */
  remainingMissing?: Stock;
  /** Associated ship production order, if any. */
  order?: number;
}

export interface AutomationView {
  cores: number;
  powered: number;
  slots: number;
  used: number;
  jobs: AutomationJobView[];
}

export const AUTOMATION_SLOTS = 2;
export const MAX_AUTOMATION_JOBS = 32;
