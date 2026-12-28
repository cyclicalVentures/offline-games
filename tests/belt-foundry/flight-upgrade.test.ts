import { expect, it } from 'vitest';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { handlingNow } from '../../src/games/belt-foundry/core/flight';
import { newMatch, SCHEMA } from '../../src/games/belt-foundry/core/match';
import { Authority, goesBack, RULES } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { CELL, DRAG, payloadHash, type Command } from '../../src/games/belt-foundry/shared';

async function previous(mode: 'warp' | 'colony', invalid = false) {
  const match = 'old-flight';
  const state = newMatch({ mode, match, seed: 7, players: [{ name: 'Kenneth', human: true }, { name: 'Ben', human: true }] });
  state.schema = 16;
  const { id, x, y } = state.hulls[0];
  const command: Command = { type: 'move', ship: id, x: x + 65 * CELL, y: y + 35 * CELL, heading: null, queue: false };
  const envelope = { seat: 0, seq: 1, match, command, id: 'a', hash: payloadHash(command) };
  const receipt = { id: 'a', seq: 1, tick: invalid ? 1 : 0, ok: true as const, made: null };
  const store = new MemoryStore();
  await store.commit(match, {
    slot: { match, title: 'Old', mode: 'solo', names: [], updated: 0, tick: 140, phase: 'playing', devices: [] },
    checkpoint: { state: JSON.stringify(state), rules: '16.36', tick: 0, after: 0, seats: state.corps.map(() => ({ last: 0, receipts: [] })) },
    journal: [{ n: 1, tick: 0, action: { envelope, receipt } }, { n: 2, tick: 140, action: null }],
  });
  return { match, store, x, y, envelope, receipt };
}

it.each(['warp', 'colony'] as const)('replays an in-flight 0.22.8 %s journal before switching handling', async (mode) => {
  const { match, store, x, y, envelope, receipt } = await previous(mode);
  const saved = (await store.load(match))!;
  expect(goesBack(saved)).toBe(0);
  const current = DRAG;
  const game = await Authority.restore(store, match);
  const ship = game.state.hulls[0];
  // Measured at tick 140 in the signed 0.22.8 simulation, rounded to world units.
  expect([ship.x - x, ship.y - y, ship.vx, ship.vy, ship.heading].map(Math.round)).toEqual([42527, 22658, 5550, 3078, 29261]);
  expect(game.state.schema).toBe(SCHEMA);
  expect(game.state.tick).toBe(140);
  expect(DRAG).toBe(current);
  expect(handlingNow(ship)).toEqual(handlingNow(structuredClone(ship)));
  expect(await game.submit(0, envelope)).toEqual(receipt);
  expect(await store.load(match)).toEqual(saved);
  await game.flush(true);
  expect(await store.load(match)).toMatchObject({ checkpoint: { rules: RULES, tick: 140 }, journal: [] });
  const reopened = await Authority.restore(store, match);
  for (let i = 0; i < 25; i++) {
    game.tick();
    reopened.tick();
  }
  expect(JSON.stringify(reopened.state)).toBe(JSON.stringify(game.state));
  expect([...problems(game.state), ...tallyProblems(game.state)]).toEqual([]);
});

it('leaves current flight and the stored journal alone if an old receipt fails verification', async () => {
  const { match, store } = await previous('warp', true);
  const saved = await store.load(match);
  const current = DRAG;
  await expect(Authority.restore(store, match)).rejects.toThrow('does not add up');
  expect(DRAG).toBe(current);
  expect(await store.load(match)).toEqual(saved);
});
