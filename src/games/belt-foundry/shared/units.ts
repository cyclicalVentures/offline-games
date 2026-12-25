/**
 * Units used by every command, view and saved match.
 *
 * World axes follow the screen: x grows right, y grows down. A heading of 0
 * points along +x and headings grow clockwise, so a canvas can rotate by
 * `toRadians(heading)` directly.
 */

/** Bump when a command, view or receipt changes shape. Both phones must match. */
export const CONTRACT = 1;

/** Host simulation steps per second of match time. */
export const TICK_RATE = 10;
/** World positions, distances and ranges are whole numbers. 1000 to one hull cell. */
export const CELL = 1000;
/** Headings are whole numbers. 65536 to a full turn. */
export const TURN = 65536;
/** Money is a whole number of cents. 100 to one credit. */
export const CREDIT = 100;

/** Quarter turns clockwise. A hull faces +x at 0, a module's front faces +x at 0. */
export type Rot = 0 | 1 | 2 | 3;
export type Seat = number;
export type Tick = number;
/** Your own hulls count up from 1. Rival hulls you have seen count up from 1001. */
export type ShipId = number;
/** Derived from the module's top-left cell. See `moduleId`. */
export type ModuleId = number;
/** Numbered in the order your corporation discovered them. */
export type DepositId = number;
export type OrderId = number;
export type WorkerId = number;

export const ticks = (seconds: number) => Math.round(seconds * TICK_RATE);
export const toRadians = (heading: number) => (heading * 2 * Math.PI) / TURN;
export const fromRadians = (radians: number) => wrapHeading(Math.round((radians * TURN) / (2 * Math.PI)));
export const wrapHeading = (heading: number) => ((heading % TURN) + TURN) % TURN;
/** Shortest signed turn from one heading to another, in heading units. */
export const turnBetween = (from: number, to: number) => {
  const d = wrapHeading(to - from);
  return d > TURN / 2 ? d - TURN : d;
};

// Hull cells run from -32 to 31 on each axis. Two modules never share a cell,
// so a module's top-left cell names it without a counter that could reveal
// how many modules a rival has built.
export const GRID_MIN = -32;
export const GRID_MAX = 31;
export const moduleId = (x: number, y: number): ModuleId => (y - GRID_MIN) * 64 + (x - GRID_MIN);
export const cellOf = (id: ModuleId) => ({ x: (id % 64) + GRID_MIN, y: Math.floor(id / 64) + GRID_MIN });
