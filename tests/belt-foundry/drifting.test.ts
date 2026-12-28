import { describe, expect, it, vi } from 'vitest';
import { CELL, GOODS, distance, type View } from '../../src/games/belt-foundry/shared';
import { eyesOf } from '../../src/games/belt-foundry/core/sight';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Rock, State } from '../../src/games/belt-foundry/core/state';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import type { Authority } from '../../src/games/belt-foundry/net/authority';
import { noticeText } from '../../src/games/belt-foundry/ui/match';
import { Scene } from './scene';

vi.setConfig({ testTimeout: 60_000 });

/** An empty belt into which one rock drifts now. */
function arriving(players = 1, seed = 3) {
  const scene = new Scene({ players, seed });
  const { state } = scene;
  state.arrivals = [{ tick: state.tick + 1, good: GOODS.indexOf('iron') }];
  scene.run(1);
  state.arrivals = [];
  const [rock] = state.rocks;
  return { scene, state, rock, mark: (seat = 0) => viewFor(state, seat).rocks[rock.id] as View['rocks'][number] | undefined };
}
const alert = (state: State, rock: Rock, seat = 0) => {
  const view = viewFor(state, seat);
  return noticeText(Object.values(view.feed).find((n) => n.code === 'rockSighted' && n.rock === rock.id)!, view);
};
/** Puts a ship somewhere, at rest. */
const place = (state: State, seat: number, x: number, y: number) =>
  Object.assign(state.hulls.find((h) => h.owner === seat)!, { x: Math.round(x), y: Math.round(y), vx: 0, vy: 0, spin: 0, route: [], moved: state.tick });
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => distance(a.x, a.y, b.x, b.y) / CELL;
/** Somewhere no company can see. */
const hidden = (state: State, rock: Rock) => state.corps.every((c) => eyesOf(state, c).every((e) => distance(e.x, e.y, rock.x, rock.y) > e.range + 40 * CELL));

describe('a rock that drifts in', () => {
  it.each([12, 13, 15, 16, 18])('brakes and mines before the approaching rock settles, seed %i', seed => {
    const { scene, state, rock, mark } = arriving(3, seed);
    state.corps[2].human = false;
    const first = mark()!;
    let drilling = false;
    while (state.tick < first.due!) {
      scene.run(10);
      drilling ||= scene.hull(2).parts.some(p => !!p.dig);
    }
    expect(drilling).toBe(true);
    expect(scene.hull(2).touched).toBeNull();
    expect(apart(first, rock)).toBeLessThan(1);
  });

  it('is announced to all, rivals too, with the place where it should come to rest, and rests there', () => {
    const { scene, state, rock, mark } = arriving(3);
    state.corps[2].human = false;
    const first = mark()!;
    expect(first).toMatchObject({ live: false, stock: null });
    expect(first.due).toBeGreaterThan(state.tick + 600);
    expect(apart(first, rock)).toBeGreaterThan(200);
    for (const seat of [1, 2]) expect(mark(seat)).toEqual(first);
    expect(alert(state, rock)).toBe('Rock expected here · Iron ore');
    while (state.tick < first.due!) scene.run(10);
    // Seat 0 briefly saw the incoming rock. Seat 1 never did, so it must
    // still have the exact original announcement even after the rival mines.
    expect(mark(1)).toEqual(first);
    expect(mark()).toMatchObject({ x: first.x, y: first.y, live: false, stock: null, sighting: 1 });
    expect(mark()!.seen).toBeGreaterThan(first.seen);
    // A rival can start mining before the rock settles. A collision
    // would invalidate the original prediction even with correct rock drag.
    expect(scene.hull(2).touched).toBeNull();
    expect(rock.vx || rock.vy).toBe(0);
    expect(apart(first, rock)).toBeLessThan(1);
  });

  it('that somebody pushed meanwhile tells nobody: the mark stays, and the ship flies to it and not to the rock', () => {
    const { scene, state, rock, mark } = arriving(2);
    const first = mark()!;
    const ship = scene.hull();
    // Its start is on the way there, but far enough off to see neither.
    const far = Math.hypot(first.x, first.y) || 1;
    place(state, 0, first.x + (first.x / far) * 200 * CELL, first.y + (first.y / far) * 200 * CELL);
    place(state, 1, -first.x, -first.y);
    // Off to the side, where nobody looks.
    Object.assign(rock, { x: first.y * 1.2, y: -first.x * 1.2, vx: 0, vy: 0, spin: 0 });
    expect(hidden(state, rock)).toBe(true);
    scene.run(4);
    expect(mark()).toEqual(first);
    expect(scene.do({ type: 'mine', ship: ship.id, rock: rock.id, queue: false })).toMatchObject({ ok: true });
    const goal = ship.route[0];
    expect(apart(goal, first)).toBeLessThan(40);
    expect(apart(goal, rock)).toBeGreaterThan(100);
    let seen = false;
    for (let i = 0; i < 300 && !seen; i++) {
      scene.run(10);
      expect(mark()?.live ?? false).toBe(false);
      if (ship.route.length) expect(apart(ship.route[0], first)).toBeLessThan(40);
      seen = apart(ship, first) < 60;
    }
    expect(seen).toBe(true);
    // It is not due yet, so an empty place says nothing. Once it is, the mark goes.
    while (state.tick <= first.due!) scene.run(10);
    scene.run(4);
    expect(mark()).toBeUndefined();
    expect(ship.route).toEqual([]);
    expect(alert(state, rock)).toBe('Rock not there any more · Iron ore');
    expect(Object.values(viewFor(state, 0).feed).filter((n) => n.code === 'targetGone')).toHaveLength(1);
    // Who has not looked still has it.
    expect(mark(1)).toEqual(first);
    expect(scene.do({ type: 'mine', ship: ship.id, rock: rock.id, queue: false })).toMatchObject({ ok: false, code: 'noTarget' });
  });

  it('is followed while it is in sight, and gets a new estimate from the last look when it is lost', () => {
    const { scene, state, rock, mark } = arriving();
    scene.run(200);
    const beside = () => place(state, 0, rock.x + 60 * CELL, rock.y);
    beside();
    scene.run(2);
    for (let i = 0; i < 5; i++) {
      scene.run(20);
      expect(mark()).toMatchObject({ live: true });
      expect(mark()!.due).toBeUndefined();
      expect(apart(mark()!, rock)).toBeLessThan(1);
    }
    expect(alert(state, rock)).toBe('Rock in sight · Iron ore');
    const last = { x: rock.x, y: rock.y };
    place(state, 0, -rock.x, -rock.y);
    scene.run(2);
    const lost = mark()!;
    expect(lost.live).toBe(false);
    expect(apart(lost, last)).toBeGreaterThan(20);
    // A push nobody sees changes nothing.
    rock.vx = -rock.vx;
    scene.run(50);
    expect(mark()).toEqual(lost);
  });

  it('is picked up on the way: the ship goes on to where the rock really is', () => {
    const { scene, state, rock, mark } = arriving();
    const first = mark()!;
    while (state.tick <= first.due! + 10) scene.run(10);
    // It lies a little off the marked place, so that it comes into sight on the way.
    rock.x += 50 * CELL;
    const far = Math.hypot(first.x, first.y);
    const ship = place(state, 0, first.x - (first.x / far) * 250 * CELL, first.y - (first.y / far) * 250 * CELL);
    expect(hidden(state, rock)).toBe(true);
    scene.do({ type: 'mine', ship: ship.id, rock: rock.id, queue: false });
    expect(apart(ship.route[0], first)).toBeLessThan(40);
    for (let i = 0; i < 200 && !mark()?.live; i++) scene.run(10);
    expect(mark()).toMatchObject({ live: true });
    scene.run(30);
    expect(apart(ship.route[0], rock)).toBeLessThan(40);
  });

  it('announced by a version with the larger belt stays a last known place, and goes when somebody looks', () => {
    const { scene, state, rock, mark } = arriving();
    const [find] = state.corps[0].finds;
    // What 0.15.0 saved: where it came in, and nothing about its speed.
    const rim = { x: state.world.radius * 0.97, y: 0 };
    delete find.due;
    Object.assign(find, rim);
    Object.assign(rock, { x: 0, y: -400 * CELL, vx: 0, vy: 0, spin: 0 });
    place(state, 0, 0, 500 * CELL);
    scene.run(100);
    expect(mark()).toMatchObject({ ...rim, live: false });
    expect(mark()!.due).toBeUndefined();
    expect(alert(state, rock)).toBe('Rock last seen here · Iron ore');
    place(state, 0, rim.x - 50 * CELL, 0);
    scene.run(2);
    expect(mark()).toBeUndefined();
    expect(alert(state, rock)).toBe('Rock not there any more · Iron ore');
  });

  it('is marked the same for the host and a guest, and after the match is saved and opened again', async () => {
    const table = openTable();
    // With this map the rock comes in where nobody sees it.
    await table.start({ seed: 20002, rivals: 1 });
    const state = () => (table.host as unknown as { authority: Authority }).authority.state;
    state().arrivals = [{ tick: state().tick + 5, good: GOODS.indexOf('ice') }];
    await table.advance(20);
    const { id } = state().rocks.at(-1)!;
    const host = table.host.view!.rocks[id];
    expect(host).toMatchObject({ live: false });
    expect(host.due).toBeGreaterThan(state().tick);
    expect(table.guest.view!.rocks[id]).toEqual(host);
    expect(viewFor(state(), 2).rocks[id]).toEqual(host);
    await table.host.close();
    await table.reopenHost();
    expect(table.host.view!.rocks[id]).toEqual(host);
    expect(state().rocks.at(-1)!.vx || state().rocks.at(-1)!.vy).not.toBe(0);
  });
});
