import { describe, expect, it, vi } from 'vitest';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { RAIDS, PIRATES, decidePirates, entries, newPirateMind, shipOfWave, waveAt } from '../../../src/games/belt-foundry/core/rivals/colony/pirates';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import { CELL, COLONY_STARTER, distance, handlingOf, inspect, isBuildableIn, isProtected } from '../../../src/games/belt-foundry/shared';
import { colonyMatch } from './fixture';

vi.setConfig({ testTimeout: 60_000 });

describe('pirates', () => {
  it('come from minute 6 on, every 8 minutes, and not in the last 4', () => {
    const waves = (minutes: number) => Array.from({ length: minutes * 600 }, (_, tick) => tick).filter((tick) => waveAt(tick, minutes * 600) !== null).map((tick) => tick / 600);
    expect(waves(30)).toEqual([6, 14, 22]);
    expect(waves(40)).toEqual([6, 14, 22, 30]);
    // Twenty minutes more go on with the same waves, and none of them comes twice.
    expect(waves(60)).toEqual([6, 14, 22, 30, 38, 46, 54]);
    expect(waveAt(RAIDS.first, 24_000)).toBe(0);
    expect(shipOfWave(9)).toBe(PIRATES.at(-1));
  });
  it('have ships that work, that anybody could build, and that nobody has to be afraid of', () => {
    const start = handlingOf(COLONY_STARTER.modules, 100).speed;
    for (const { modules } of PIRATES) {
      expect(inspect(modules).issues).toEqual([]);
      expect(modules.filter((m) => !isBuildableIn('colony', m.type))).toEqual([]);
      // Everybody can fly away from them, even with a hundred units aboard.
      expect(handlingOf(modules, 0).speed).toBeLessThan(start * 0.8);
    }
  });
  it.each([2, 3, 4])('come in equally far from every one of %i companies, and outside the safe zones', (seats) => {
    const state = colonyMatch({ seats });
    const { map } = viewFor(state, 0);
    const spots = entries({ map }, state.world.zones, 1) ?? entries({ map }, state.world.zones, -1);
    expect(spots).toHaveLength(seats);
    const far = spots!.map((s, i) => distance(s.x, s.y, state.world.zones[i].x, state.world.zones[i].y));
    for (const [i, spot] of spots!.entries()) {
      expect(isProtected(map, spot)).toBe(false);
      expect(Math.abs(far[i] - far[0])).toBeLessThan(CELL);
      expect(distance(spot.x, spot.y, 0, 0)).toBeLessThan(map.radius);
    }
  });
  it('go for a hold out in the open, leave when they have stayed long enough, and never fight in a safe zone', () => {
    // The second company plays the pirate here, with the ship that everybody starts with.
    const state = colonyMatch({ seats: 2 });
    for (const corp of state.corps) corp.truce = 0;
    const [prey, pirate] = [0, 1].map((seat) => state.hulls.find((h) => h.owner === seat)!);
    const { map } = viewFor(state, 1);
    const open = Array.from({ length: 64 }, (_, i) => ({ x: Math.round(map.radius * 0.8 - i * 6 * CELL), y: Math.round(map.radius * 0.3) })).find((p) => !isProtected(map, p) && state.rocks.every((r) => distance(r.x, r.y, p.x, p.y) > 60 * CELL))!;
    Object.assign(prey, open);
    Object.assign(pirate, { x: open.x, y: open.y + 45 * CELL });
    const mind = newPirateMind();
    const seen: string[] = [];
    const health = () => prey.parts.reduce((n, p) => n + p.hp, 0);
    const before = health();
    let lowest = before;
    let gone: number[] = [];
    for (let i = 0; i < 2900 && !gone.length; i++) {
      step(state);
      lowest = Math.min(lowest, health());
      if (state.tick % 20) continue;
      const act = decidePirates(viewFor(state, 1), mind);
      gone = act.gone;
      for (const order of act.orders) {
        if (order.type === 'attack') {
          expect(isProtected(map, prey)).toBe(false);
          expect(isProtected(map, pirate)).toBe(false);
        }
        expect(perform(state, 1, order)).toMatchObject({ ok: true });
        seen.push(order.type);
      }
    }
    expect(seen).toContain('attack');
    expect(lowest).toBeLessThan(before);
    expect(state.corps[0].tally?.taken).toBeGreaterThanOrEqual(before - lowest);
    expect(state.corps[1].tally?.dealt).toBe(state.corps[0].tally?.taken);
    expect(mind.raids[pirate.id].leaves).toBe(true);
    expect(gone).toContain(pirate.id);
    // Signed 0.22.3 had both ships out of combat and the target repaired
    // at tick 1080. Lower drag gets the attacker to the edge one decision
    // earlier. Check both deadlines independently and keep the same end time.
    expect(state.tick).toBeLessThanOrEqual(1080);
    const taken = state.corps[0].tally!.taken;
    const deadline = Math.min(1080, state.tick + 20);
    while (state.tick < deadline) step(state);
    expect(state.corps[0].tally!.taken).toBe(taken);
    expect(health()).toBe(before);
    expect(problems(state)).toEqual([]);
    expect(tallyProblems(state)).toEqual([]);
    // Giving orders all the time would be more than anybody could do.
    expect(seen.length).toBeLessThan(40);
  });
});
