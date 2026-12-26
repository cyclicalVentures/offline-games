import type { Placed } from '../../src/games/belt-foundry/shared';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { cellUnder } from '../../src/games/belt-foundry/core/moves';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import type { Bot, Hull, Part, State } from '../../src/games/belt-foundry/core/state';
import { at } from './scene';

export const row = (y: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at('corridor', from + i, y));
export const column = (x: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at('corridor', x, from + i));

/** Two halves, an airlock in each, everybody at home in the west. Armor holds them together without the middle corridor. */
export const SHIP: Placed[] = [
  ...row(0, -7, 7),
  at('quarters', -7, -2), at('command', -4, -2), at('reactor', -2, -2), at('airlock', -8, 0, 2), at('storage', -7, 1), at('storage', -4, 1),
  at('plating', -1, 1), at('plating', 0, 1),
  at('storage', 1, -2), at('radar', 5, -1), at('storage', 1, 1), at('airlock', 8, 0),
];
export const hallAt = (hull: Hull, x: number) => hull.parts.find((p) => p.type === 'corridor' && p.x === x && p.y === 0);
export const shoot = (state: State, hull: Hull, part: Part) => {
  hurt(state, hull, part, 999, partCentre(hull, part));
  // What broke off is gone.
  for (const pile of state.piles) state.ledger.start[pile.good] -= pile.n;
  state.piles = [];
};
export const side = (bot: Bot, hull: Hull) => (bot.at.on === 'hull' && bot.at.hull === hull.id ? (cellUnder(bot.at) % 64 < 32 ? 'west' : 'east') : 'out');
