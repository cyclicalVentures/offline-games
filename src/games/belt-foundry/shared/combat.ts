import type { ModuleId, ShipId, Tick } from './units';
import type { WaypointView } from './view';

/** A standing attack, the plan it interrupted and how the last one ended. Only the owner sees any of it. */
export interface CombatView {
  /** Kept until the module is gone, the ship is lost from sight or the player ends it. */
  attack?: {
    ship: ShipId;
    module: ModuleId;
    /** `pursue`: the ship chases by itself. `manual`: it goes where Move sends it, then holds there. It fires either way. */
    helm: 'pursue' | 'manual';
    /** False while only the last known place of the target is marked. */
    visible: boolean;
    /** False while nothing aboard can harm it. A chase stops then, and the target stays. */
    armed: boolean;
  };
  /** What the ship did before. It stays there until `resumeRoute` or `stop`. */
  paused?: {
    /** Empty when the ship only had jobs. */
    route: WaypointView[];
    /** Automatic mining and freight jobs of this ship that `resumeRoute` starts again. */
    jobs: number[];
  };
  /** Why the last attack ended by itself. There until the next attack, flight order, `resumeRoute` or `stop`. */
  ended?: { why: 'destroyed' | 'lost'; ship: ShipId; module: ModuleId; at: Tick };
}
