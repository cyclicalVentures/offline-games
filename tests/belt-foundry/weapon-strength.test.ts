import { afterEach, describe, expect, it } from 'vitest';
import { MODULES, MODULE_TYPES, PIRATE_SCHEDULE, TICK_RATE, bomOf, massOf, playBy, type GameMode } from '../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { goBy } from '../../src/games/belt-foundry/core/bag';
import { sound } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { newPart } from '../../src/games/belt-foundry/core/refit';
import { step } from '../../src/games/belt-foundry/core/step';
import { statRows } from '../../src/games/belt-foundry/ui/stats';

const guns = [
  ['cannon', 160, 112, 40],
  ['heavyCannon', 450, 340, 180],
  ['beam', 140, 105, 24],
  ['heavyBeam', 370, 280, 120],
  ['interceptor', 120, 90, 0],
] as const;
const game = (mode: GameMode) => newMatch({
  match: 'integrity', mode, pirates: 'standard', seed: 37,
  players: [{ name: 'Pilot', human: true }, { name: 'Rival', human: false }],
});

afterEach(() => playBy());

describe.each(['warp', 'colony'] as const)('%s weapons', (mode) => {
  it('keeps the integrity of earlier rooms and their replacements, including in the builder', () => {
    const current = game(mode);
    const previous = { ...current.project, prices: mode === 'warp' ? 8 : 9 };
    const stats = () => MODULE_TYPES.map(type => [MODULES[type].integrity, massOf(type)]);
    const latest = stats();
    for (const old of [true, false, true]) {
      const project = old ? previous : current.project;
      goBy({ mode, project });
      for (const [type, before, now, damage] of guns) {
        const hp = old ? before : now;
        const part = newPart(1, { type, x: 0, y: 0, rot: 0 });
        expect(part.hp).toBe(hp);
        expect(statRows(type)).toContainEqual(['Strength', hp + ' damage to destroy it']);
        expect(MODULES[type].weapon!.damage).toBe(damage);
        part.hp = Math.ceil(hp * 0.3);
        expect(sound(part)).toBe(true);
        part.hp--;
        expect(sound(part)).toBe(false);
      }
      const rooms = stats();
      MODULE_TYPES.forEach((type, i) => {
        expect(bomOf(type, project)).toEqual(bomOf(type, current.project));
        expect(rooms[i][1]).toBe(latest[i][1]);
        if (!MODULES[type].weapon) expect(rooms[i][0]).toBe(latest[i][0]);
      });
    }
  });

  it('applies the same strengths to player, rival and newly arrived pirate weapons', () => {
    const state = game(mode);
    state.tick = PIRATE_SCHEDULE.standard.first * 60 * TICK_RATE - 1;
    step(state);
    const owners = new Set<number>();
    for (const ship of state.hulls) for (const part of ship.parts) {
      if (!MODULES[part.type].weapon) continue;
      const entry = guns.find(([type]) => type === part.type)!;
      expect(part.hp).toBe(entry[2]);
      owners.add(ship.owner);
    }
    expect(owners).toEqual(new Set([0, 1, 2]));
    expect(state.corps[2].raider).toBe(true);
    expect(problems(state)).toEqual([]);
    expect(tallyProblems(state)).toEqual([]);
  });
});
