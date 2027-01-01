/**
 * Units used by every command, view and saved match.
 *
 * World axes follow the screen: x grows right, y grows down. A heading of 0
 * points along +x and headings grow clockwise, so a canvas can rotate by
 * `toRadians(heading)` directly.
 */

/** Bump when a command, view or receipt changes shape. Both phones must match. */
// Each nozzle carries its paid fraction of full thrust and its individual angle. Views can contain a reaction wheel.
// Views also select the recipes and room prices the match began with.
// The end report can show materials stowed again after editing a ship.
// The owner can see when a bot may next pass through Command.
// A private ship view distinguishes the issued freighter from a later build.
// Ship production orders and machine assignments are private to the owner.
// Owners also see when a new hull would be moving too fast to start.
// Owners see the material priority and build order of their planned rooms.
// The owner sees shared automation slots, jobs and powered cores.
// Lobby options include a host-selected pirate level for new matches.
// Both phones must agree on the weapon catalogue used to display damage.
// Cargo sales carry the reviewed bid levels and use one receipt for the whole selection.
// Depot workers and end-of-match history only. Keep this wire format distinct from contract 36.
// Contract 38 is reserved. Both seats must agree when a drill can accept Attack.
// Both seats must understand the explicit scrap order and its refusals.
// A wheel shows its signed travel to owner and observers.
// Owners see their attack order apart from the paused route, and have three orders for them.
export const CONTRACT = 42;
/** Also part of the local empty trip cache key. */
// 71 belongs to production. 70 was the split mining order before 72 and was never released.
export const RULES_VERSION = 73;

/** Host simulation steps per second of match time. */
export const TICK_RATE = 10;
/** One bot at a time, sharing a cycle in both directions. */
export const COMMAND_CYCLE = 5 * TICK_RATE;
/** Production and power use the last minute of simulated time. */
export const RATE_TICKS = 60 * TICK_RATE;
/** World units to one hull cell. World positions, distances and ranges use world units. */
export const CELL = 1000;
/** Headings are whole numbers. 65536 to a full turn. */
export const TURN = 65536;
/** Money is a whole number of cents. 100 to one credit. */
export const CREDIT = 100;

/** Units of one good a bot carries at a time. */
export const CARRY = 5;
/** A fixed shared crew at each exchange. Idle bots stay inside the depot. */
export const DEPOT_BOTS = 30;
/** Energy in one packet. A bot carries one packet at a time. */
export const PACKET = 75;
/** How far bots fly between an airlock and another airlock, a loose pile or the depot's edge. */
export const BOT_RANGE = 45 * CELL;
/** Ticks a bot takes for each step of its path aboard. */
export const PACE = 3;

/** Quarter turns clockwise. A hull faces +x at 0, a module's front faces +x at 0. */
export type Rot = 0 | 1 | 2 | 3;
export type Seat = number;
export type Tick = number;
/** Ships and rocks count from the same counter, so one number never names both. */
export type ShipId = number;
export type RockId = number;
/** A pile of loose goods floating in space. */
export type PileId = number;
/** Stays with a module when it moves. Unique in the whole match. */
export type ModuleId = number;
export type BotId = number;
/** Counts up from 1 for every corporation. */
export type OrderId = number;

export const ticks = (seconds: number) => Math.round(seconds * TICK_RATE);
export const toRadians = (heading: number) => (heading * 2 * Math.PI) / TURN;
export const fromRadians = (radians: number) => wrapHeading(Math.round((radians * TURN) / (2 * Math.PI)));
export const wrapHeading = (heading: number) => ((heading % TURN) + TURN) % TURN;
/** Shortest signed turn from one heading to another, in heading units. */
export const turnBetween = (from: number, to: number) => {
  const d = wrapHeading(to - from);
  return d > TURN / 2 ? d - TURN : d;
};

/** Hull cells run from GRID_MIN to GRID_MAX on each axis. */
export const GRID_MIN = -32;
export const GRID_MAX = 31;
const COLUMNS = GRID_MAX - GRID_MIN + 1;
/** One number for a cell on the hull grid. */
export const cellNumber = (x: number, y: number) => (y - GRID_MIN) * COLUMNS + (x - GRID_MIN);
export const cellOf = (n: number) => ({ x: (n % COLUMNS) + GRID_MIN, y: Math.floor(n / COLUMNS) + GRID_MIN });
export const onGrid = (x: number, y: number) =>
  x >= GRID_MIN && y >= GRID_MIN && x <= GRID_MAX && y <= GRID_MAX;
