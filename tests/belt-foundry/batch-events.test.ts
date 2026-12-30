import { describe, expect, it } from 'vitest';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { signOf, withBatch65 } from '../../src/games/belt-foundry/core/looks';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { crewOf } from '../../src/games/belt-foundry/core/staff';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { payloadHash, type GameMode } from '../../src/games/belt-foundry/shared';
import { along, shipAt } from './colony/people-ships';

function workshop(mode: GameMode) {
  const players = ['A', 'B'].map(name => ({ name, human: true }));
  const s = newMatch({ match: 'batches', mode, players, seed: 7 });
  const h = shipAt(s, 0, along(['command', 'smallBotBay', 'reactor', 'storage', 'fab1', 'fab2', 'storage']),
    { carbon: 80, iron: 100, silica: 40 }, 1);
  const [a, b] = h.parts.filter(p => p.fab);
  for (const [part, good] of [[a, 'steel'], [b, 'polymer']] as const)
    expect(perform(s, 1, { type: 'setRecipe', ship: h.id, module: part.id, good, limit: null }).ok).toBe(true);
  return { s, h, b };
}

describe.each(['warp', 'colony'] as const)('%s busy fabricators', mode => {
  it('notices a batch boundary with no idle hand, and ignores ordinary progress', () => {
    const { s, h } = workshop(mode);
    const crew = crewOf(s, h);
    const sign = () => signOf(s, s.corps[1], h, crew);
    for (let n = 0; n < 500; ++n) {
      step(s);
      const p = h.parts.find(part => (part.fab?.left ?? 0) > 1);
      if (!p || !crew.every(b => b.job)) continue;
      const active = sign();
      const old = withBatch65(s, sign);
      p.fab!.left--;
      expect(sign()).toBe(active);
      p.fab!.left = 0;
      expect(withBatch65(s, sign)).toBe(old);
      expect(sign()).not.toBe(active);
      return;
    }
    throw Error('No batch with a busy crew');
  });

  it('replays a 33.65 guest order and the neutral yards before switching schedules', async () => {
    const { s, h, b } = workshop(mode);
    const store = new MemoryStore();
    const host = new Authority(s, s.corps.map(() => ({ last: 0, receipts: [] })),
      { match: s.match, title: '', names: ['A','B'], mode: 'host', phase: 'playing', updated: 0, tick: 0, devices: [] }, store);
    await host.flush(true);
    const command = { type: 'setPriority', ship: h.id, module: b.id, priority: 'high' } as const;
    const req = { match: s.match, seat: 1, seq: 1, id: 'priority', hash: payloadHash(command), command };
    const pending = host.submit(1, req);
    withBatch65(s, () => { while (s.tick < 140) host.tick(); });
    await host.flush();
    const receipt = await pending;
    expect(receipt.ok).toBe(true);
    const row = (await store.load(s.match))!;
    expect(row.journal.some(e => e.action)).toBe(true);
    const checkpoint = { ...row.checkpoint!, rules: '33.65', state: JSON.stringify({ ...JSON.parse(row.checkpoint!.state), schema: 33 }) };
    expect(goesBack({ ...row, checkpoint })).toBe(0);
    await store.commit(s.match, { checkpoint });
    const back = await Authority.restore(store, s.match);
    expect(hashOf(back.state)).toBe(hashOf(s));
    expect(s.firms?.some(f => f.corp.bots.some(b => b.job))).toBe(true);
    expect(await back.submit(1, req)).toEqual(receipt);
    await back.flush();
    expect((await store.load(s.match))!.checkpoint!.rules).toBe(RULES);
    for (let n = 0; n < 80; n++) back.tick();
    await back.flush();
    const resumed = await Authority.restore(store, s.match);
    expect(hashOf(resumed.state)).toBe(hashOf(back.state));
    expect(await resumed.submit(1, req)).toEqual(receipt);
    expect([...problems(resumed.state), ...tallyProblems(resumed.state)]).toEqual([]);
  }, 20000);
});
