import { describe, expect, it } from 'vitest';
import { CELL, distance, type GameMode } from '../../src/games/belt-foundry/shared';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { shapeOf } from '../../src/games/belt-foundry/core/physics';
import { MAP } from '../../src/games/belt-foundry/core/rules';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';

const radius = (p: { x: number; y: number }) => Math.sqrt(p.x ** 2 + p.y ** 2);
const game = (mode: GameMode, seats: number) => ({ match: 'exchange ring', mode, seed: 713 * seats,
  players: Array.from({ length: seats }, (_, i) => ({ name: 'Company ' + i, human: i < Math.ceil(seats / 2) })) });

describe('the shared exchange ring', () => {
  it('restores the uneven 29.59 exchange positions without regenerating either map', async () => {
    const s = newMatch({ ...game('colony', 4), seed: 20001 });
    // Recorded from bf05c724. The first two radii were 235 and the third was 300.
    const points = [[-198504, -125782], [208189, -109006], [-12364, 299745], [-2534099, -1605722]];
    const stations = s.world.stations.map((p, i) => ({ ...p, x: points[i][0], y: points[i][1] }));
    s.world.stations = stations;
    const state = JSON.stringify({ ...s, schema: 29, startingMap: { ...s.startingMap, stations } });
    const match = s.match, store = new MemoryStore();
    await store.commit(match, {
      slot: { match, title: 'Previous game', mode: 'solo', names: [], updated: 0, tick: 0, phase: 'playing', devices: [] },
      checkpoint: { state, tick: 0, after: 0, rules: '29.59', seats: s.corps.map(() => ({ last: 0, receipts: [] })) },
      journal: [],
    });
    const restored = await Authority.restore(store, match);
    expect(restored.state.world.stations).toEqual(stations);
    expect(restored.state.startingMap!.stations).toEqual(stations);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('keeps the seeded belt and clears every start with %i companies', seats => {
    const s = newMatch(game('colony', seats));
    const warp = newMatch(game('warp', seats));
    const depots = s.world.stations.slice(0, 3), town = s.world.stations[3];
    expect(depots).toEqual(warp.world.stations);
    expect(depots).toEqual(newMatch(game('colony', seats)).world.stations.slice(0, 3));
    const r = radius(depots[0]);
    expect(r / CELL).toBeGreaterThanOrEqual(260);
    expect(r / CELL).toBeLessThanOrEqual(320.001);
    // With integer coordinates each rounding moves a point by at most sqrt(.5).
    expect(radius(depots.reduce((sum, p) => ({ x: sum.x + p.x, y: sum.y + p.y }), { x: 0, y: 0 }))).toBeLessThan(2.13);
    expect(depots.filter(p => p.x * town.x + p.y * town.y > 0 &&
      Math.abs(p.x * town.y - p.y * town.x) / radius(p) < 0.71)).toHaveLength(1);
    for (const [i, p] of depots.entries()) {
      const q = depots[(i + 1) % 3];
      expect(Math.abs(radius(p) - r)).toBeLessThan(1.42);
      expect(Math.abs(distance(p.x, p.y, q.x, q.y) - Math.sqrt(3) * r)).toBeLessThan(2.65);
      expect(distance(p.x, p.y, q.x, q.y)).toBeGreaterThan(p.safe + q.safe);
      expect(radius(p) - p.safe).toBeGreaterThan(MAP.quasar!.reach + 60 * CELL);
      expect(s.rocks.every(o => distance(o.x, o.y, p.x, p.y) > shapeOf(o).radius + p.safe + MAP.off!)).toBe(true);
      for (const z of s.world.zones) expect(distance(z.x, z.y, p.x, p.y)).toBeGreaterThan(z.radius + p.safe + 140 * CELL);
    }
    for (const [seat, z] of s.world.zones.entries()) {
      const hulls = s.hulls.filter(h => h.owner === seat);
      expect(hulls.length).toBeGreaterThan(0);
      for (const h of hulls) {
        expect(distance(h.x, h.y, z.x, z.y)).toBeLessThan(z.radius);
        for (const station of [0, 1, 2]) {
          expect(perform(s, seat, { type: 'visitDepot', ship: h.id, station, queue: false })).toMatchObject({ ok: true });
        }
      }
    }
  }, 30000);
});

