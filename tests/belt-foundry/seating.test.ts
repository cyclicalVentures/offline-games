import { describe, expect, it } from 'vitest';
import { distance, GOODS, inspect, type Placed } from '../../src/games/belt-foundry/shared';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { oreIn } from '../../src/games/belt-foundry/core/rocks';
import { HOME_RADIUS, HOME_RING } from '../../src/games/belt-foundry/core/rules';
import { placed } from '../../src/games/belt-foundry/core/world';

const match = (seed: number, people: number, rivals: number) =>
  newMatch({
    match: 'm',
    seed,
    players: Array.from({ length: people + rivals }, (_, i) => ({ name: 'C' + i, human: i < people })),
  });

describe('places on the map', () => {
  it('leaves the order alone for one or two people', () => {
    expect(placed([3, 1, 0, 2], 1)).toEqual([3, 1, 0, 2]);
    expect(placed([3, 1, 0, 2], 2)).toEqual([3, 1, 0, 2]);
  });
  it('spreads three or four people as evenly as the table allows', () => {
    for (let people = 3; people <= 4; people++)
      for (let seats = people; seats <= people + 4; seats++) {
        const order = Array.from({ length: seats }, (_, i) => i).sort((a, b) => ((a * 5) % 11) - ((b * 5) % 11));
        const places = placed(order, people);
        expect([...places].sort()).toEqual([...order].sort());
        const at = places.flatMap((seat, i) => (seat < people ? [i] : []));
        const gaps = at.map((p, i) => (at[(i + 1) % people] - p + seats) % seats || seats);
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
        // The draw still decides who sits where.
        expect(places.filter((s) => s < people)).toEqual(order.filter((s) => s < people));
      }
  });
  it('gives everybody at a full table of four people and four rivals the same way to the next friend, and enough ore', () => {
    const state = match(5, 4, 4);
    const homes = state.world.zones;
    const next = homes.slice(0, 4).map((a, i) => Math.min(...homes.slice(0, 4).flatMap((b, j) => (i === j ? [] : [distance(a.x, a.y, b.x, b.y)]))));
    expect(Math.max(...next) / Math.min(...next)).toBeLessThan(1.01);
    expect(Math.min(...next)).toBeGreaterThan(1.4 * HOME_RING);
    const each = (s: typeof state) => {
      const free = s.rocks.filter((r) => s.world.zones.every((h) => distance(r.x, r.y, h.x, h.y) > HOME_RADIUS));
      return free.reduce((sum, r) => sum + oreIn(r).slice(0, GOODS.length).reduce((a, b) => a + b, 0), 0) / s.corps.length;
    };
    // As much for each of eight as for each of six.
    expect(each(state)).toBeGreaterThan(0.95 * each(match(5, 4, 2)));
  });
});

describe('a machine between two parts of a ship', () => {
  it('counts as reachable when the part with the bots touches it, also if another part is listed first', () => {
    const modules: Placed[] = [
      // A corridor nobody can get to, on the far side of the reactor.
      { type: 'corridor', x: 6, y: 0, rot: 0 },
      { type: 'quarters', x: 0, y: 0, rot: 0 },
      { type: 'corridor', x: 3, y: 0, rot: 0 },
      { type: 'reactor', x: 4, y: 0, rot: 0 },
    ];
    const issues = inspect(modules).issues.flatMap((i) => (i.at === undefined ? [] : [i.code + ' ' + modules[i.at].type]));
    expect(issues).toContain('cutOff corridor');
    expect(issues).not.toContain('noAccess reactor');
  });
});
