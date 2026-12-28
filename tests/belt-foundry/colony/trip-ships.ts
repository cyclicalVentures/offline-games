import { MODULES, type ModuleType, type Placed } from '../../../src/games/belt-foundry/shared';

// The economy study's liner and the same Express parts, with one power
// core next to each engine so bots have shorter trips with the packets.
const put = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const hall = (from: number, to: number, y = 0) => Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));
/** Rooms side by side along the corridor, above it or below. */
const row = (types: readonly ModuleType[], below: boolean) => {
  let x = 0;
  return types.map((type) => {
    const { w, h } = MODULES[type];
    const at = put(type, x, below ? 1 : -h);
    x += w;
    return at;
  });
};
/** One corridor with rooms along it, engines behind, and an airlock and a small thruster to brake with in front. */
const ship = (up: readonly ModuleType[], down: readonly ModuleType[], engines: readonly Placed[]) => {
  const long = (types: readonly ModuleType[]) => types.reduce((n, t) => n + MODULES[t].w, 0);
  up = [...up, 'reactionWheel'];
  const to = Math.max(long(up), long(down));
  return [...hall(-1, to), ...[-3, -2, -1, 1, 2, 3].map((y) => put('corridor', -1, y)), put('airlock', to + 1, 0), put('corridor', to, 1), put('thruster', to + 1, 1), ...row(up, false), ...row(down, true), ...engines];
};
const times = (n: number, type: ModuleType) => Array.from({ length: n }, () => type);
export const tripShip = (kind: 'express' | 'liner') => kind === 'express'
  ? ship(['bigReactor', 'quarters', 'cabin', 'oxygen', 'command'], ['bigReactor', 'quarters', 'cabin', 'oxygen', 'smallStorage'], [put('largeThruster', -5, -3, 2), put('largeThruster', -5, 1, 2)])
  : [
      ...ship(
        ['quarters', 'quarters', ...times(8, 'cabin'), 'largeStorage'],
        ['reactor', 'reactor', 'reactor', 'bigOxygen', 'bigOxygen', 'cafeteria', 'bathroom', 'bathroom', 'command', 'recHall'],
        [-3, -2, 2, 3].map((y) => put('thruster', -3, y, 2)),
      ),
      ...hall(0, 21, -3),
      ...row(['cabin', 'cabin', 'smallStorage', ...times(4, 'largeStorage')], false).map((room) => ({ ...room, y: room.y - 3 })),
    ];
