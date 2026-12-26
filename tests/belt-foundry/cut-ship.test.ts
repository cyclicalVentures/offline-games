import { describe, expect, it } from 'vitest';
import { CELL, GOODS, inspect, type Good, type Placed } from '../../src/games/belt-foundry/shared';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { drop } from '../../src/games/belt-foundry/core/rocks';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { stored } from '../../src/games/belt-foundry/core/store';
import { Scene, at, g } from './scene';

const halls = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at('corridor', from + i, 0));
/** Two halves with bots of their own. Only the corridor at 0, 0 joins them, and armor holds them together without it. */
const LONG: Placed[] = [
  ...halls(-7, 7),
  at('quarters', -7, -2), at('command', -4, -2), at('reactor', -2, -2), at('airlock', -8, 0, 2), at('storage', -7, 1), at('storage', -4, 1),
  at('plating', -1, 1), at('plating', 0, 1),
  at('quarters', 1, -2), at('storage', 4, -2), at('storage', 1, 1), at('reactor', 4, 1),
];
const WEST = 0, EAST = 2;
const hallAt = (hull: Hull, x: number) => hull.parts.find((p) => p.type === 'corridor' && p.x === x && p.y === 0);
const room = (hull: Hull, nth: number) => hull.parts.filter((p) => p.type === 'storage')[nth];

/** The ship with its middle corridor shot away, and goods put into single rooms. What broke off is gone. */
function cut(rooms: [nth: number, good: Good, n: number][], { collect = false, gaps = [0] } = {}) {
  const scene = new Scene();
  const { state } = scene;
  const hull = scene.ship(LONG);
  Object.assign(hull, { x: 0, y: 330 * CELL, heading: 0, collect });
  scene.strip(hull);
  for (const [nth, good, n] of rooms) {
    // Twenty to a stack.
    const { store } = room(hull, nth);
    for (let left = n, i = store!.indexOf(null); left > 0; left -= 20, i++) store![i] = [g(good), Math.min(20, left)];
    state.ledger.start[g(good)] += n;
  }
  for (const x of gaps) hurt(state, hull, hallAt(hull, x)!, 999, partCentre(hull, hallAt(hull, x)!));
  sweep(state);
  scene.check();
  return { scene, state, hull };
}
function sweep(state: State) {
  for (const pile of state.piles) state.ledger.start[pile.good] -= pile.n;
  state.piles = [];
}
function float(state: State, hull: Hull, good: Good, n: number) {
  const spot = { x: hull.x - 14 * CELL, y: hull.y };
  drop(state, g(good), n, spot, spot);
  state.ledger.start[g(good)] += n;
}
/** Every place that was in anybody's job while it went on, and how often somebody picked goods up. */
function watch(scene: Scene, ticks: number) {
  const goals = new Set<number>();
  let trips = 0;
  for (let i = 0; i < ticks; i++) {
    scene.run(1);
    for (const { job, act } of scene.state.corps[0].bots) {
      if (job && job.task !== 'operate' && job.to !== 'depot' && 'part' in job.to) goals.add(job.to.part);
      if (act?.do === 'pickUp' && act.good !== null && act.start === scene.state.tick) trips++;
    }
  }
  return { goals, trips };
}

describe('a ship that was shot in two', () => {
  it('is one design that works, and stays one ship without the corridor in the middle', () => {
    expect(inspect(LONG).issues).toEqual([]);
    const { state, hull } = cut([]);
    expect(state.hulls).toContain(hull);
    expect(hull.ghosts.map((p) => [p.type, p.x, p.y, p.lost])).toEqual([['corridor', 0, 0, true]]);
  });
  it('is joined again from whichever side has the steel', () => {
    for (const side of [WEST, EAST]) {
      const { scene, hull } = cut([[side, 'steel', 20]]);
      expect(scene.until(() => hallAt(hull, 0), 600), `side ${side}`).toBeLessThan(300);
    }
  });
  it('is joined again across a wide gap, a piece at a time', () => {
    for (const side of [WEST, EAST]) {
      const { scene, hull } = cut([[side, 'steel', 20]], { gaps: [-1, 0, 1] });
      scene.until(() => !hull.ghosts.length, 1500);
    }
  });
  it('is joined again with loose steel when nothing aboard can be used', () => {
    // The near rooms are full, and there is no steel anywhere aboard.
    const { scene, state, hull } = cut([[0, 'iron', 240], [1, 'iron', 240]], { collect: true });
    float(state, hull, 'steel', 5);
    scene.until(() => hallAt(hull, 0), 900);
    // What is left of it has a way into the far rooms now.
    scene.until(() => scene.stock(hull, 'steel') === 3, 1500);
    expect(state.piles).toEqual([]);
  });
  it('leaves loose goods alone that it was told not to collect', () => {
    const { scene, state, hull } = cut([[0, 'iron', 240], [1, 'iron', 240]]);
    float(state, hull, 'steel', 5);
    scene.run(600);
    expect(hallAt(hull, 0)).toBeUndefined();
    expect(state.piles.map((p) => p.n)).toEqual([5]);
  });
});

describe('bots of a ship in two pieces', () => {
  it('bring loose goods to a room they can get to, not to one behind the gap', () => {
    // The far room has some of it already, which makes it the better one otherwise.
    const { scene, state, hull } = cut([[EAST, 'copper', 5]], { collect: true });
    float(state, hull, 'copper', 15);
    const { goals } = watch(scene, 600);
    expect(state.piles).toEqual([]);
    expect(goals).not.toContain(room(hull, 2).id);
    expect(stored(room(hull, 0), g('copper')) + stored(room(hull, 1), g('copper'))).toBe(15);
  });
  it('do not fly out again and again for goods that they have no room for', () => {
    const { scene, state, hull } = cut([[0, 'iron', 240], [1, 'iron', 240]], { collect: true });
    float(state, hull, 'copper', 15);
    const { trips } = watch(scene, 900);
    expect(trips).toBe(0);
    expect(state.piles.map((p) => [GOODS[p.good], p.n])).toEqual([['copper', 15]]);
  });
  it('do not sort goods into a room behind the gap', () => {
    const { scene, state, hull } = cut([[0, 'iron', 20], [1, 'copper', 240]]);
    room(hull, 0).allow = [g('steel')];
    hull.revision++;
    const { trips } = watch(scene, 600);
    expect(trips).toBe(0);
    expect(stored(room(hull, 0), g('iron'))).toBe(20);
    // It says so.
    expect(scene.module(hull, room(hull, 0)).status.blockers).toContainEqual({ code: 'outputFull', good: 'iron', room: false });
    expect(state.corps[0].bots.every((b) => !b.n)).toBe(true);
  });
});
