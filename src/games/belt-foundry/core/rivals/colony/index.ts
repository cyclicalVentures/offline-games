import type { State } from '../../state';

/**
 * Rivals in a colony match. This folder belongs to the AI lane. It is called once a tick, after people, the town and the
 * market, and does everything through `viewFor` and `perform` like a player. `corp.mind` is null at the start and belongs to
 * this folder too: plain JSON, saved with the match.
 */
export function runColonyRivals(state: State) {
  void state;
}
