import { FABRICATED, GOODS, MADE, RAW, freeAutomation, type FabGood, type Good } from './goods';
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
const EARLIER: Readonly<Record<GameMode, readonly Good[]>> = { warp: [...RAW, ...MADE], colony: GOODS };
/** The NIU comes last in both, so every other good keeps its place in the books. */
const KNOWN: typeof EARLIER = { warp: EARLIER.warp.filter((g) => g !== 'niu'), colony: GOODS.filter((g) => g !== 'niu') };
export const goodsIn = (mode: GameMode) => (freeAutomation() ? KNOWN : EARLIER)[mode];
export const canFabricate = (mode: GameMode, good: Good): good is FabGood =>
  (FABRICATED as readonly Good[]).includes(good) && (mode === 'warp' ? good !== 'water' : good !== 'niu') &&
  (good !== 'niu' || !freeAutomation());

/** Rooms of the warp race that a colony match has something else for. */
const REPLACED: readonly ModuleType[] = ['batteryRoom'];
const ROOMS: Readonly<Record<GameMode, readonly ModuleType[]>> = {
  warp: BUILDABLE.filter((t) => !COLONY_MODULES.includes(t)),
  colony: BUILDABLE.filter((t) => !isProject(t) && !REPLACED.includes(t)),
};
const COREFREE: typeof ROOMS = {
  warp: ROOMS.warp.filter((t) => t !== 'automationCore'),
  colony: ROOMS.colony.filter((t) => t !== 'automationCore'),
};
/** Everything that can be ordered in a match of that kind. Only a match with core rules still offers the core. */
export const buildableIn = (mode: GameMode) => (freeAutomation() ? COREFREE : ROOMS)[mode];
export const isBuildableIn = (mode: GameMode, type: ModuleType) => buildableIn(mode).includes(type);
/** Rooms of a design that nobody can build in a match of that kind, each kind once. An old blueprint can have some. */
export const strangersIn = (mode: GameMode, modules: readonly { type: ModuleType }[]): ModuleType[] =>
  [...new Set(modules.map((m) => m.type))].filter((t) => !isBuildableIn(mode, t));
