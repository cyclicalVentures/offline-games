import { describe, expect, it, vi } from 'vitest';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { pour, total } from '../../src/games/belt-foundry/core/bag';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { withNearest62 } from '../../src/games/belt-foundry/core/ore-path';
import type { Mind } from '../../src/games/belt-foundry/core/rivals';
import { BARE, STILL } from '../../src/games/belt-foundry/core/rivals/digging';
import { cut, makeAsteroid, oreIn, rockCell } from '../../src/games/belt-foundry/core/rocks';
import type { Hull, Rock, State } from '../../src/games/belt-foundry/core/state';
import { replayStep38, step } from '../../src/games/belt-foundry/core/step';
import { Authority, goesBack, RULES } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { CELL } from '../../src/games/belt-foundry/shared';

vi.setConfig({ testTimeout: 60_000 });

const solid = (rock: Rock) => rock.rows.join('').replace(/\./g, '').length;
const ore = (rock: Rock) => total(oreIn(rock));

/**
 * A rival on its way to the only rock far and wide: iron in the middle, and so many cells of bare rock around it. On real
 * maps up to seven lie over Stellium, and its first ship has one drill.
 */
function rivalAt(shell: number, radius = 4) {
  const state = newMatch({ match: 'race', seed: 3, players: [{ name: 'R', human: false }] });
  while (state.tick < 40) step(state);
  const [hull] = state.hulls;
  const { x, y } = hull;
  state.rocks = state.rocks.filter((rock) => {
    if (Math.hypot(rock.x - x, rock.y - y) > 400 * CELL) return true;
    oreIn(rock).forEach((n, g) => (state.ledger.start[g] -= n));
    return false;
  });
  const rock = makeAsteroid(state.streams, 'rocks', state.nextBody++, x + 90 * CELL, y, radius, 0.8, { iron: 1 }, shell);
  state.rocks.push(rock);
  pour(state.ledger.start, oreIn(rock));
  const mind = state.corps[0].mind as Mind;
  // It has to see the rock before it can be sent there.
  for (let i = 0; i < 100 && !state.corps[0].finds.some((f) => f.rock === rock.id); i++) step(state);
  hull.route = [];
  expect(perform(state, 0, { type: 'mine', ship: hull.id, rock: rock.id, queue: false }).ok).toBe(true);
  mind.errand = { kind: 'mine', target: rock.id, since: state.tick };
  mind.gain = { ore: 0, tick: state.tick };
  return { state, hull, rock, mind };
}
const drillOf = (hull: Hull) => hull.parts.filter((p) => p.type === 'drill');
const isAt = (mind: Mind, rock: Rock) => mind.errand.kind === 'mine' && mind.errand.target === rock.id;
/** Plays until the rival turns to something else or `done` says so, and returns the ticks since its drills had the rock before them. */
function stay({ state, hull, rock, mind }: ReturnType<typeof rivalAt>, { most, by = step, each, done }: { most: number; by?: (state: State) => void; each?: () => void; done?: () => boolean }) {
  let began = 0;
  const until = state.tick + most;
  while (state.tick < until && isAt(mind, rock) && !done?.()) {
    by(state);
    each?.();
    if (!began && drillOf(hull).some((p) => p.dig?.rock === rock.id)) began = state.tick;
  }
  return began ? state.tick - began : -1;
}
const sound = (state: State) => expect([...problems(state), ...tallyProblems(state)]).toEqual([]);

describe('A rival at a rock', () => {
  it('cuts its way through bare rock to the ore, where it used to give up a few cells before that', () => {
    const previous = withNearest62(() => {
      const before = rivalAt(8);
      const full = ore(before.rock),
        whole = solid(before.rock);
      stay(before, { most: 3000, by: replayStep38, done: () => ore(before.rock) < full });
      expect(ore(before.rock)).toBe(full);
      expect(solid(before.rock)).toBeLessThan(whole - 50);
      expect(before.mind.skip[before.rock.id]).toBeGreaterThan(before.state.tick);

      const now = rivalAt(8);
      const took = stay(now, { most: 3000, done: () => ore(now.rock) < full });
      expect(ore(now.rock)).toBeLessThan(full);
      expect(isAt(now.mind, now.rock)).toBe(true);
      expect(took).toBeGreaterThan(STILL);
      expect(took).toBeLessThan(BARE);
      sound(now.state);
      return took;
    });

    const current = rivalAt(8);
    const initial = ore(current.rock);
    const faster = stay(current, { most: 3000, done: () => ore(current.rock) < initial });
    expect(ore(current.rock)).toBeLessThan(initial);
    expect(isAt(current.mind, current.rock)).toBe(true);
    expect(faster).toBeGreaterThan(0);
    expect(faster).toBeLessThan(previous);
    sound(current.state);
  });

  it('gives up a rock when it has cut nothing but bare rock for four minutes', () => {
    const game = rivalAt(24, 2);
    const { state, rock, mind } = game;
    const full = ore(rock),
      whole = solid(rock);
    const took = stay(game, { most: 6000 });
    expect(took).toBeGreaterThan(BARE - 200);
    expect(took).toBeLessThan(BARE + 200);
    // Its drills never stood still. That alone is no reason to stay for good.
    expect(solid(rock)).toBeLessThan(whole - 150);
    expect(ore(rock)).toBe(full);
    expect(mind.skip[rock.id]).toBeGreaterThan(state.tick + 2900);
    sound(state);
  });

  it('leaves after 45 seconds when its drills have no energy, also when somebody else digs there', () => {
    for (const others of [false, true]) {
      const game = rivalAt(8);
      const { state, hull, rock, mind } = game;
      const whole = solid(rock);
      const took = stay(game, {
        most: 3000,
        each: () => {
          for (const drill of drillOf(hull)) if (drill.dig) drill.energy = 0;
          if (!others || state.tick % 50) return;
          const y = rock.rows.findIndex((row) => row.includes('#'));
          cut(state, rock, rockCell(rock.rows[y].indexOf('#'), y), { x: rock.x, y: rock.y });
        },
      });
      expect(took, String(others)).toBeGreaterThanOrEqual(STILL - 20);
      expect(took, String(others)).toBeLessThan(STILL + 80);
      if (others) expect(solid(rock)).toBeLessThan(whole - 5);
      else expect(solid(rock)).toBe(whole);
      expect(mind.skip[rock.id]).toBeGreaterThan(state.tick);
    }
  });

  it('does not wait at a rock without a drill that works', () => {
    const game = rivalAt(8);
    const { state, hull, rock, mind } = game;
    for (const drill of drillOf(hull)) drill.hp = 5;
    const { tick } = state;
    stay(game, { most: 3000, each: () => drillOf(hull).forEach((drill) => (drill.hp = Math.min(drill.hp, 5))) });
    expect(isAt(mind, rock)).toBe(false);
    expect(state.tick - tick).toBeLessThan(1500);
    expect(mind.skip[rock.id]).toBeGreaterThan(state.tick);
  });

  it('does not wait for good beside a rock that its drills never get near', () => {
    const hold = (by: (state: State) => void, most: number) => {
      const game = rivalAt(8);
      const { state, hull, rock, mind } = game;
      // Something keeps it a little further off than its drills reach.
      const spot = { x: rock.x - Math.round((Math.max(...rock.rows.map((r) => r.length)) / 2 + 40) * CELL), y: rock.y, vx: 0, vy: 0, spin: 0, heading: 0 };
      const from = state.tick;
      stay(game, { most, by, each: () => void Object.assign(hull, spot) });
      expect(drillOf(hull).some((p) => p.dig)).toBe(false);
      return { gone: !isAt(mind, rock), after: state.tick - from };
    };
    expect(hold(replayStep38, 6000)).toEqual({ gone: false, after: 6000 });
    const { gone, after } = hold(step, 6000);
    expect(gone).toBe(true);
    expect(after).toBeLessThan(BARE + 200);
  });

  it('goes on with a memory from before it looked at the cells, and the same after a break', () => {
    const { state, rock } = rivalAt(8);
    const whole = solid(rock);
    for (let i = 0; i < 1500 && solid(rock) > whole - 60; i++) step(state);
    const old = JSON.parse(JSON.stringify(state)) as State;
    const { gain } = old.corps[0].mind as Mind;
    delete gain.solid;
    delete gain.fed;
    const full = ore(rock);
    for (const game of [old, JSON.parse(JSON.stringify(state)) as State]) {
      const here = game.rocks.find((r) => r.id === rock.id)!;
      for (let i = 0; i < 1500 && ore(here) === full; i++) step(game);
      expect(ore(here)).toBeLessThan(full);
      sound(game);
    }
    const again = JSON.parse(JSON.stringify(state)) as State;
    for (let i = 0; i < 900; i++) [state, again].forEach(step);
    expect(hashOf(again)).toBe(hashOf(state));
  });
});

it.each(['16.36', '18.38', '19.38'])('finishes a journal of rules %s with the rivals of that time, and only then changes them', async (rules) => {
  const game = rivalAt(8);
  const { state, rock, mind } = game;
  const full = ore(rock);
  // It has been cutting bare rock for nearly 45 s when the app is closed.
  for (let i = 0; i < 2000 && state.tick - mind.gain.tick <= STILL - 60; i++) replayStep38(state);
  expect(isAt(mind, rock)).toBe(true);
  state.schema = Number(rules.split('.')[0]);
  const { match, tick } = state;
  const store = new MemoryStore();
  await store.commit(match, {
    slot: { match, title: '', mode: 'solo', names: [], updated: 0, tick, phase: 'playing', devices: [] },
    checkpoint: { state: JSON.stringify(state), tick, rules, after: 0, seats: state.corps.map(() => ({ last: 0, receipts: [] })) },
    journal: [{ n: 1, tick: tick + 140, action: null }],
  });
  const saved = (await store.load(match))!;
  expect(goesBack(saved)).toBe(0);
  const back = await Authority.restore(store, match);
  expect(back.state.tick).toBe(tick + 140);
  for (let i = 0; i < 140; i++) replayStep38(state);
  // Then it gave the rock up, with everything still in it, and so it does while the journal is played.
  expect(isAt(back.state.corps[0].mind as Mind, rock)).toBe(false);
  expect(back.state.corps[0].mind).toEqual(state.corps[0].mind);
  expect(ore(back.state.rocks.find((r) => r.id === rock.id)!)).toBe(full);
  for (let i = 0; i < 50; i++) back.tick();
  await back.flush();
  expect(await store.load(match)).toMatchObject({ checkpoint: { rules: RULES, tick: tick + 190 }, journal: [] });
  const reopened = await Authority.restore(store, match);
  expect(JSON.stringify(reopened.state)).toEqual(JSON.stringify(back.state));
  sound(reopened.state);
});
