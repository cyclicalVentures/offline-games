import { locksOf } from '../../src/games/belt-foundry/core/relics';
import type { Rock } from '../../src/games/belt-foundry/core/state';

/** The cell of a wreck's own grid that is its airlock. */
export function doorOf(rock: Rock) {
  const [{ part }] = locksOf(rock);
  return (part.y - rock.ship!.dy) * 64 + part.x - rock.ship!.dx;
}
