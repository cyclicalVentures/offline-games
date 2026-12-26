import type { Cell } from './layout';
import type { ShipId } from './units';
import { PACE } from './units';
import type { BotPlace } from './view';

/** Ticks to pick up or put down a load. */
export const HANDLE = 4;
/** At least this many bots, and this share of them, stay free to carry things. */
export const HAULERS = { least: 2, share: 0.35 };
/** How many bots of a crew may stand at posts at once. Someone always flies the ship and minds the reactor, even beyond that. */
export const operatorsFrom = (crew: number) => Math.max(0, crew - Math.max(HAULERS.least, Math.floor(crew * HAULERS.share)));

/** Where to draw a bot. `x`, `y` are cells on the hull grid aboard a ship, and world units outside. */
export interface BotSpot extends Cell {
  ship: ShipId | null;
  moving: boolean;
  /** The way it moves, one unit long, in the same axes. Zero while it stands. */
  dx: number;
  dy: number;
}

/**
 * A bot's position at a match tick, which may be a fraction (use
 * `session.poses.time(now)`). Null while it is inside the depot.
 */
export function botAt(place: BotPlace, tick: number): BotSpot | null {
  if (place === 'depot') return null;
  if ('ship' in place) {
    const { ship, path, start } = place;
    const last = path.length - 1;
    const far = Math.max(0, Math.min(last, (tick - start) / PACE));
    const i = Math.min(Math.floor(far), Math.max(0, last - 1));
    const [ax, ay] = path[i];
    const [bx, by] = path[Math.min(last, i + 1)];
    const moving = far < last;
    return { ship, x: ax + (bx - ax) * (far - i), y: ay + (by - ay) * (far - i), moving, ...way(ax, ay, bx, by, moving) };
  }
  const { from, to, start, end } = place;
  const part = end > start ? Math.max(0, Math.min(1, (tick - start) / (end - start))) : 1;
  const moving = part < 1;
  return {
    ship: null,
    x: from.x + (to.x - from.x) * part,
    y: from.y + (to.y - from.y) * part,
    moving,
    ...way(from.x, from.y, to.x, to.y, moving),
  };
}
function way(ax: number, ay: number, bx: number, by: number, moving: boolean) {
  const long = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2);
  return moving && long ? { dx: (bx - ax) / long, dy: (by - ay) / long } : { dx: 0, dy: 0 };
}

/** Where a pile floats at a tick. It slows down on the way to its place. */
export function pileAt(pile: { from: Cell; x: number; y: number; start: number; end: number }, tick: number): Cell {
  const { from, x, y, start, end } = pile;
  const part = end > start ? Math.max(0, Math.min(1, (tick - start) / (end - start))) : 1;
  const eased = 1 - (1 - part) * (1 - part);
  return { x: from.x + (x - from.x) * eased, y: from.y + (y - from.y) * eased };
}
