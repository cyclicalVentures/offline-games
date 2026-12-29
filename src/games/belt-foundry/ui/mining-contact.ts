import type { OwnShipView } from '../shared';

/** A Mine order keeps its approach pose while the drill is on the rock.
 * Highlight that rock, not the old parking spot. Other drills can cut a
 * passing rock without changing the pilot's actual destination. */
export function miningContact(ship: OwnShipView) {
  const first = ship.route[0];
  if (first?.kind !== 'mine' || first.target === null) return;
  let paused = false;
  for (const module of Object.values(ship.modules)) {
    if (module.drill?.rock !== first.target) continue;
    if (module.drill.cut.pace && module.status.state === 'running')
      return { rock: first.target, cutting: true };
    paused = true;
  }
  if (paused) return { rock: first.target, cutting: false };
}
