import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CELL } from '../../src/games/belt-foundry/shared';
import { Watch, playMatch, type MatchReport, type Stall } from './matches';
import { table } from './table';

// These scenes play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

/** Matches that once came to a standstill, and what stood still. */
const STALLED = [
  [1, 'two factories each held what the other one lacked'],
  [3, 'the ship parked by the depot where robots could not cross'],
  [4, 'the ship sat beside a rock that no arm could reach'],
  [6, 'a stock limit stopped the last batch'],
] as const;

describe.each(STALLED)('seed %i once stood still because %s', (seed) => {
  let report: MatchReport;
  const stalls = (kind: Stall['kind']) => report.stalls.filter((s) => s.kind === kind);
  beforeAll(() => {
    report = playMatch({ seed, minutes: 60 });
  }, 120_000);

  it('and now the game carries out every order', () => expect(stalls('simulation')).toEqual([]));
  it('and the rival always finds something to do', () => expect(stalls('policy')).toEqual([]));
  it('and it ends with a finished project and nothing lost or made up', () => {
    expect(report.winners).toEqual([0]);
    expect(report.audit).toEqual([]);
  });
});

describe('a standstill is blamed on', () => {
  const watched = () => {
    const t = table({ seats: 1 });
    const watch = new Watch(t.state);
    return { t, run: (ticks: number) => t.run(ticks, () => watch.look()), watch };
  };
  /** Puts the ship at a rock it cannot reach, the way it used to park. */
  const strand = ({ t }: ReturnType<typeof watched>) => {
    const hull = t.hull(0),
      rock = t.state.deposits[0];
    hull.route = [];
    Object.assign(hull, { x: rock.x + 30 * CELL, y: rock.y, mining: rock.id });
  };

  it('the game when an order is not carried out', () => {
    const scene = watched();
    strand(scene);
    scene.run(200);
    expect(scene.watch.finish()).toMatchObject([
      { kind: 'simulation', seat: 0, what: 'ship 1 sits at a rock no arm can reach' },
    ]);
  });
  it('the game when a ship that could fly does not', () => {
    const { t, watch } = watched();
    const hull = t.hull(0),
      { x, y } = hull;
    t.order(0, { type: 'move', moves: [{ ship: 1, x, y: y - 60 * CELL, heading: null }], queue: false });
    t.run(600, () => {
      Object.assign(hull, { x, y, vx: 0, vy: 0 });
      watch.look();
    });
    expect(watch.finish()).toMatchObject([
      { kind: 'simulation', seat: 0, what: 'ship 1 does not follow its move order' },
    ]);
  });
  it('the player when nothing was ordered', () => {
    const scene = watched();
    scene.run(1700);
    expect(scene.watch.finish()).toMatchObject([{ kind: 'policy', seat: 0 }]);
  });
  it('the player who sends a ship to where it already is, however often', () => {
    const { t, watch } = watched();
    const { x, y } = t.hull(0);
    t.run(1700, () => {
      if (t.state.tick % 10 === 9)
        t.order(0, { type: 'move', moves: [{ ship: 1, x, y, heading: null }], queue: false });
      watch.look();
    });
    expect(watch.finish()).toMatchObject([{ kind: 'policy', seat: 0 }]);
  });
  it('only the game when a player waits for an order that is never carried out', () => {
    const scene = watched();
    strand(scene);
    scene.run(1700);
    expect(scene.watch.finish().map((s) => s.kind)).toEqual(['simulation']);
  });
});
