import { describe, expect, it } from 'vitest';
import { payloadHash, type Command, type GameMode, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { VERSION } from '../../src/games/belt-foundry/net/wire';

const mine = (ship: number, ore: 'iron' | 'carbon', region: number | null): Command =>
  ({ type: 'automate', ship, plan: { kind: 'mine', ore, region, to: { station: 0 } } });

/** Plays orders after a full copy, as an app that was closed in the middle of play leaves them on the phone. */
async function played(mode: GameMode, rules: string, regions: (number | null)[]) {
  const s = newMatch({ mode, seed: 7, match: 'saves', players: [{ name: 'One', human: true }] });
  for (let i = 0; i < 50; i++) step(s);
  const checkpoint = { rules, state: JSON.stringify({ ...s, schema: parseInt(rules) }), after: 0, seats: [{ last: 0, receipts: [] }], tick: s.tick };
  const journal = regions.map((region, i) => {
    const command = mine(s.hulls[0].id, i ? 'carbon' : 'iron', region), seq = i + 1, id = 'c' + seq, tick = s.tick;
    const receipt = { id, seq, tick, ...perform(s, 0, command) };
    expect(receipt.ok).toBe(true);
    for (let k = 0; k < 400; k++) step(s);
    return { n: seq, tick, action: { envelope: { match: s.match, seat: 0, seq, id, hash: payloadHash(command), command }, receipt } };
  });
  const rows = [...journal, { n: journal.length + 1, tick: s.tick, action: null }] as never;
  const store = new MemoryStore();
  await store.commit(s.match, { checkpoint, journal: rows,
    slot: { match: s.match, title: '', mode: 'solo', phase: 'playing', devices: [], names: ['One'], updated: 0, tick: s.tick } });
  return { s, store, back: goesBack({ checkpoint, journal: rows } as never) };
}
const plans = (s: State) => (viewFor(s, 0).ships[s.hulls[0].id] as OwnShipView).automation!.jobs.map(j => j.plan);

it('does not pair with a phone that would refuse a job without a region', () => {
  expect(RULES).toBe('36.74');
  expect(VERSION.split('.').slice(1, 3).join('.')).toBe(RULES);
  // What 0.22.76 and 0.22.77 say.
  expect(VERSION).not.toBe('41.35.68.dc7d7e5869ec7876');
});

describe.each(['warp', 'colony'] as const)('%s saves', mode => {
  it.each(['35.68', '35.69', '35.72', '35.73'])('takes up a %s match at its last tick, and then gives and keeps the new order', async rules => {
    const { s, store, back } = await played(mode, rules, [0, 0]);
    expect(back).toBe(0);
    const authority = await Authority.restore(store, s.match);
    expect(authority.state.tick).toBe(s.tick);
    expect(hashOf(authority.state)).toBe(hashOf(s));
    // The next full copy carries the new rules.
    await authority.flush(true);
    expect((await store.load(s.match))!.checkpoint!.rules).toBe(RULES);
    expect(perform(authority.state, 0, mine(s.hulls[0].id, 'iron', null)).ok).toBe(true);
    for (let i = 0; i < 100; i++) step(authority.state);
    await authority.flush(true);
    const again = await Authority.restore(store, s.match);
    expect(hashOf(again.state)).toBe(hashOf(authority.state));
    expect(plans(again.state).map(p => p.kind === 'mine' && p.region)).toEqual([0, 0, null]);
    expect([...problems(again.state), ...tallyProblems(again.state)]).toEqual([]);
  }, 60_000);

  it.each(['35.69', '35.72', '35.73', RULES])('replays the new order from a %s journal', async rules => {
    const { s, store, back } = await played(mode, rules, [null, null]);
    expect(back).toBe(0);
    const { state } = await Authority.restore(store, s.match);
    expect(hashOf(state)).toBe(hashOf(s));
    for (const one of [s, state]) for (let i = 0; i < 300; i++) step(one);
    expect(hashOf(state)).toBe(hashOf(s));
  }, 60_000);
});
