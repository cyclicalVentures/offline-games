import { describe, expect, it } from 'vitest';
import { encounter } from './pirate-encounter';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { withPirates51 } from '../../src/games/belt-foundry/core/colony/raiders';
import { decidePirates, newPirateMind } from '../../src/games/belt-foundry/core/rivals/colony/pirates';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import type { State } from '../../src/games/belt-foundry/core/state';
import { Authority, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { CELL, isProtected } from '../../src/games/belt-foundry/shared';

function advance(s: State, ticks: number) {
  for (let i = 0; i < ticks; i++) step(s);
}

describe.each(['warp', 'colony'] as const)('%s pirate decisions', mode => {
  it.each([['easy', 53, 60, 20], ['standard', 33, 40, 14]] as const)(
    '%s commits to a visible flank for one decision, then corrects the approach after a save', (level, first, interval, offset) => {
      const { state, miner, pirate } = encounter(mode, level, 42, 30);
      advance(state, first - 1);
      expect(pirate.route).toHaveLength(0);
      const before = structuredClone(state.streams);
      step(state);
      const pass = pirate.route[0];
      expect(pass.kind).toBe('move');
      expect(Math.abs(pass.y - miner.y)).toBe(offset * CELL);
      expect(isProtected(state.world, pass)).toBe(false);
      expect(state.streams.raiders).toBe(before.raiders);
      const copy = JSON.parse(JSON.stringify(state)) as State;
      advance(state, interval - 1);
      expect(pirate.route[0].kind).toBe('move');
      step(state);
      expect(pirate.route[0]).toMatchObject({ kind: 'attack', target: miner.id });
      expect(Math.abs(pirate.y - miner.y)).toBeGreaterThan(CELL);
      advance(copy, interval);
      expect(hashOf(copy)).toBe(hashOf(state));
    }, 20000);

  it('keeps Hard on its original pursuit without consuming other random draws', () => {
    const { state } = encounter(mode, 'hard', 7);
    const control = structuredClone(state);
    withPirates51(() => advance(control, 100));
    advance(state, 100);
    expect(state.corps[0].tally!.taken).toBeGreaterThan(0);
    expect(hashOf(state)).toBe(hashOf(control));
  }, 20000);

  it('finishes a 27.51 journal at the old reaction speed before resuming live decisions', async () => {
    const { state, pirate } = encounter(mode, 'easy', 42, 30);
    const store = new MemoryStore();
    const host = new Authority(state, [{ last: 0, receipts: [] }], { match: state.match,
      mode: 'solo', phase: 'playing', tick: state.tick, updated: 0, names: ['Pilot'], devices: [], title: 'Raid' }, store);
    await host.flush(true);
    // Hold the catalogue constant here to isolate the replay boundary.
    const checkpoint = (await store.load(state.match))!.checkpoint!;
    await store.commit(state.match, { checkpoint: { ...checkpoint, rules: '27.51' } });
    withPirates51(() => { for (let i = 0; i < 20; i++) host.tick(); });
    await host.flush();
    expect(pirate.route[0]?.kind).toBe('attack');
    const saved = (await store.load(state.match))!;
    expect(saved.journal).toHaveLength(2);
    expect(goesBack(saved)).toBe(0);
    const restored = await Authority.restore(store, state.match);
    expect(hashOf(restored.state)).toBe(hashOf(state));
    for (let i = 0; i < 33; i++) restored.tick();
    expect(restored.state.hulls.find(h => h.id === pirate.id)!.route[0]?.kind).toBe('move');
  }, 20000);
});

it('avoids a protected flank and reacts to a forced retreat before the next targeting decision', () => {
  const { state, pirate, miner } = encounter('warp', 'easy', 42, 30);
  advance(state, 12);
  const view = structuredClone(viewFor(state, pirate.owner));
  const mind = newPirateMind();
  decidePirates(view, mind, 'easy', state.seed);
  view.tick += 40;
  const decide = () => decidePirates(view, structuredClone(mind), 'easy', state.seed);
  const pass = decide().orders.find(o => o.type === 'move')!;
  expect(decide().orders).toContainEqual(pass);
  view.map.zones[0] = { x: pass.x, y: pass.y, radius: CELL };
  expect(decide().orders).toContainEqual(expect.objectContaining({ type: 'attack', target: miner.id }));
  view.tick += 20;
  mind.raids[pirate.id].strength *= 2;
  expect(decide().gone).toContain(pirate.id);
});
