import { FABRICATED, GOODS, MADE, RAW, type FabGood, type Good } from './goods';
import { BUILDABLE, COLONY_MODULES, isProject, type ModuleType } from './modules';

/**
 * Two games on the same rules of flight, bots, trade and fights. `warp` is a race for the warp drive. `colony` is a race for
 * cash against the clock. A match keeps its mode for good. A saved match without one is a warp race.
 */
export const GAME_MODES = ['warp', 'colony'] as const;
export type GameMode = (typeof GAME_MODES)[number];
export const isGameMode = (value: unknown): value is GameMode => (GAME_MODES as readonly unknown[]).includes(value);

/** How long a colony match can last, in minutes, and how much longer the host can make it at the end. */
export const MATCH_MINUTES = [30, 40, 50] as const;
export type MatchMinutes = (typeof MATCH_MINUTES)[number];
export const isMatchMinutes = (value: unknown): value is MatchMinutes => (MATCH_MINUTES as readonly unknown[]).includes(value);
export const EXTRA_MINUTES = 20;

/** Market order, independent of the saved numeric good IDs. */
const KNOWN: Readonly<Record<GameMode, readonly Good[]>> = { warp: [...RAW, ...MADE], colony: GOODS };
export const goodsIn = (mode: GameMode) => KNOWN[mode];
export const canFabricate = (mode: GameMode, good: Good): good is FabGood =>
  (FABRICATED as readonly Good[]).includes(good) && (mode === 'warp' ? good !== 'water' : good !== 'niu');

/** Rooms of the warp race that a colony match has something else for. */
const REPLACED: readonly ModuleType[] = ['batteryRoom'];
const ROOMS: Readonly<Record<GameMode, readonly ModuleType[]>> = {
  warp: BUILDABLE.filter((t) => !COLONY_MODULES.includes(t)),
  colony: BUILDABLE.filter((t) => !isProject(t) && !REPLACED.includes(t)),
};
/** Everything that can be ordered in a match of that kind. */
export const buildableIn = (mode: GameMode) => ROOMS[mode];
const sets = { warp: new Set(ROOMS.warp), colony: new Set(ROOMS.colony) };
export const isBuildableIn = (mode: GameMode, type: ModuleType) => sets[mode].has(type);
/** Rooms of a design that nobody can build in a match of that kind, each kind once. An old blueprint can have some. */
export const strangersIn = (mode: GameMode, modules: readonly { type: ModuleType }[]): ModuleType[] =>
  [...new Set(modules.map((m) => m.type))].filter((t) => !isBuildableIn(mode, t));
