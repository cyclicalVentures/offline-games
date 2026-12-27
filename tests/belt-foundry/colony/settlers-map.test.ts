import { describe, expect, it } from 'vitest';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import { perform } from '../../../src/games/belt-foundry/core/orders';

import { CELL, distance, isProtected } from '../../../src/games/belt-foundry/shared';
import { colonyMatch } from './fixture';

/** Making a map takes a moment, so all of these are made once. `MAPS=200` looks at more of them. */
const MAPS = Array.from({ length: Number(process.env.MAPS ?? 12) }, (_, i) => colonyMatch({ seed: i + 1 }));

describe('the place of the colony', () => {
  it('is 3,012 cells from both exchanges on every map, half of what it was', () => {
    for (const { world } of MAPS) {
      const { stations } = world;
      const colony = stations.at(-1)!;
      for (const s of stations.slice(0, 2)) {
        const cells = distance(s.x, s.y, colony.x, colony.y) / CELL;
        expect(cells).toBeGreaterThan(3011);
        expect(cells).toBeLessThan(3013);
        // The way that ships really fly, from berth to berth, was 6,006 cells less the same berths.
        expect(cells / Math.hypot(6000, 270)).toBeCloseTo(0.5, 2);
      }
    }
  });
  it('is clear of the belt, the quasar and every rock, and ships can fly all around it', () => {
    for (const { world, rocks } of MAPS) {
      const colony = world.stations.at(-1)!;
      const out = distance(0, 0, colony.x, colony.y);
      expect(out - colony.safe).toBeGreaterThan(world.radius + 1000 * CELL);
      expect(out - colony.safe).toBeGreaterThan(world.quasar!.reach);
      expect(out + colony.safe).toBeLessThan(world.reach! - 500 * CELL);
      for (const r of rocks) expect(distance(r.x, r.y, colony.x, colony.y)).toBeGreaterThan(colony.safe + 1000 * CELL);
      // The straight way from an exchange goes away from the quasar and never through its reach.
      for (const s of world.stations.slice(0, 2)) {
        for (let k = 0; k <= 100; k++) {
          const at = { x: s.x + ((colony.x - s.x) * k) / 100, y: s.y + ((colony.y - s.y) * k) / 100 };
          expect(distance(at.x, at.y, 0, 0)).toBeGreaterThan(world.quasar!.reach);
        }
        expect(isProtected(world, colony)).toBe(true);
      }
    }
  });
  it('can be flown to and around, and not further than ships can fly', () => {
    const state = colonyMatch({ seed: 3 });
    const { x, y } = state.world.stations.at(-1)!;
    const go = (k: number) => perform(state, 0, { type: 'move', ship: state.hulls[0].id, x: Math.round(x * k), y: Math.round(y * k), heading: 0, queue: false }).ok;
    expect(go(1.2)).toBe(true);
    expect(go(1.3)).toBe(false);
    expect(perform(state, 0, { type: 'visitDepot', ship: state.hulls[0].id, station: state.colony!.station, queue: false }).ok).toBe(true);
  });
  it('is nowhere in Warp', () => {
    const { world, colony } = newMatch({ match: 'w', seed: 5, players: [{ name: 'A', human: true }, { name: 'B', human: false }] });
    expect(world.stations.length).toBeLessThan(3);
    expect(world.reach).toBeUndefined();
    expect(colony).toBeUndefined();
  });
});

