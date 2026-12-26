import { describe, expect, it } from 'vitest';
import { step } from '../../src/games/belt-foundry/core/step';
import { Exposure, summary } from './lab/exposure';
import { Scene } from './scene';

describe('the counter for time without protection', () => {
  it('sees a ship leave its start, somebody armed near it, and that it comes to the station', () => {
    const scene = new Scene({ players: 2 });
    const { state } = scene;
    const [a, b] = state.hulls;
    const { zones, stations: [depot] } = state.world;
    const watch = new Exposure(2);
    const run = (until: () => boolean, most = 4000) => {
      for (let i = 0; i < most && !until(); i++) {
        watch.look(state);
        step(state);
      }
      expect(until()).toBe(true);
    };
    run(() => state.tick >= 50);
    expect(watch.out.trips).toEqual([]);
    scene.ok({ type: 'visitDepot', ship: a.id, station: null, queue: false }, 0);
    // Somebody armed waits half way.
    Object.assign(b, { x: Math.round((zones[0].x + depot.x) / 2) + 40_000, y: Math.round((zones[0].y + depot.y) / 2) + 40_000 });
    run(() => !a.route.length);
    const { trips, time } = watch.end(state);
    const [own] = trips.filter((t) => t.seat === 0);
    expect(own).toMatchObject({ start: 'home', end: 'station', stellium: false, ore: false, who: [1], shotBy: [] });
    expect(own.near).toBeGreaterThan(0);
    expect(own.near).toBeLessThanOrEqual(own.to - own.from);
    const all = summary([watch.out]);
    expect(all.station).toBeCloseTo((own.to - own.from) / (time[0] + time[1]), 5);
    expect(all).toMatchObject({ matches: 1, won: 0, stellium: 0 });
  });
});
