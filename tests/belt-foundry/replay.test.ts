import { expect, it, vi } from 'vitest';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { streamSeed } from '../../src/games/belt-foundry/core/random';
import { step } from '../../src/games/belt-foundry/core/step';
import { fresh, play, type Entry } from './again';
import { anyCommand } from './monkey';

// These play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

it('goes on the same way after saving in the middle of any flight', () => {
  // Ships that wind their way through rocks, dock, mine and turn round, saved and loaded all the time.
  const state = fresh(6);
  const [rock] = state.rocks.filter((r) => r.kind === 'asteroid').slice(-1);
  const log: Entry[] = state.hulls.flatMap(({ id, owner }) => [
    { tick: 0, seat: owner, command: { type: 'move', ship: id, x: Math.round(rock.x), y: Math.round(rock.y), heading: 0, queue: false } },
    { tick: 500, seat: owner, command: { type: 'mine', ship: id, rock: Number(Object.keys(viewFor(state, owner).rocks)[0]), queue: false } },
    { tick: 700, seat: owner, command: { type: 'visitDepot', ship: id, station: null, queue: true } },
  ]);
  log.sort((a, b) => a.tick - b.tick);
  const end = play(fresh(6), log, 1400);
  expect(problems(end)).toEqual([]);
  expect(hashOf(play(fresh(6), log, 1400, 37))).toBe(hashOf(end));
});

it('gives the same match for the same orders over 10,000 ticks, however often it is saved', () => {
  const streams = { monkey: streamSeed(3, 'monkey') };
  const log: Entry[] = [];
  let state = fresh(3);
  while (state.tick < 10_000) {
    if (state.tick % 12 === 0) {
      const seat = (state.tick / 12) % 3;
      const command = anyCommand(viewFor(state, seat), streams);
      log.push({ tick: state.tick, seat, command });
      perform(state, seat, command);
    }
    step(state);
  }
  const hash = hashOf(state);
  expect(problems(state)).toEqual([]);
  expect(hashOf(play(fresh(3), log, 10_000))).toBe(hash);
  expect(hashOf(play(fresh(3), log, 10_000, 331))).toBe(hash);
  expect(hashOf(play(fresh(4), log, 1000))).not.toBe(hashOf(play(fresh(3), log, 1000)));
}, 240_000);
