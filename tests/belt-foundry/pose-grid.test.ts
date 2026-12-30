import { describe, expect, it } from 'vitest';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { planOf } from '../../src/games/belt-foundry/core/hull';
import { withPose57 } from '../../src/games/belt-foundry/core/pose';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, goesBack, RULES } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { payloadHash } from '../../src/games/belt-foundry/shared';
import { fixture, measure } from './maneuver-lab';

describe.each(['warp', 'colony'] as const)('%s final Move controls', mode => {
  const run = (rig: 'wheel' | 'low' = 'wheel') =>
    fixture({ id: 'diagonal', goals: [[1.2, .85, 90]] }, rig, mode);

  it('settles a charged diagonal sooner without a contact or a change of heading request', () => {
    function arrival() {
      const { s, h, setup } = run();
      const goal = setup.goals[0];
      return measure(s, h, goal, 180, () => {
        step(s);
        if (h.route.length) expect(h.route[0].heading).toBe(goal.heading);
      });
    }
    const before = withPose57(arrival);
    expect(before).toMatchObject({ result: 'ok', seconds: 8.8 });
    const current = arrival();
    expect(current).toMatchObject({ result: 'ok', touches: 0, seconds: 8.4, speed: 0, spin: 0 });
  });

  it('still uses the original solve on a short supply of jet energy', () => {
    const { s, h } = run('low');
    const saved = JSON.parse(JSON.stringify(s));
    expect(planOf(h).thrusters.some(p => p.energy === 12)).toBe(true);
    step(s);
    withPose57(() => step(saved));
    expect(h.route[0].prediction?.time).toBeGreaterThan(0);
    expect(hashOf(s)).toEqual(hashOf(saved));
  });

  it('replays the pending 28.57 Move before switching grids, without issuing it twice', async () => {
    const { s, h, setup } = run();
    h.route = [];
    const store = new MemoryStore();
    const { match } = s;
    const host = new Authority(s, [{ last: 0, receipts: [] }],
      { match, title: '', names: ['Pilot'], mode: 'host', phase: 'playing', updated: 0, tick: s.tick, devices: [] }, store);
    const command = { type: 'move', ship: h.id, ...setup.goals[0], queue: false } as const;
    const request = { match, seat: 0, seq: 1, id: 'turn', hash: payloadHash(command), command };
    await host.flush(true);
    const pending = host.submit(0, request);
    withPose57(() => { for (let i = 0; i < 30; i++) host.tick(); });
    await host.flush();
    const receipt = await pending;
    expect(receipt.ok).toBe(true);
    expect(h.route[0].prediction?.time).toBeGreaterThan(0);
    const row = (await store.load(match))!;
    expect(row.journal.length).toBeGreaterThan(1);
    row.checkpoint!.rules = '28.57';
    await store.commit(match, { checkpoint: row.checkpoint! });
    expect(goesBack(row)).toBe(0);
    const restored = await Authority.restore(store, match);
    expect(hashOf(restored.state)).toBe(hashOf(s));
    expect(await restored.submit(0, request)).toEqual(receipt);
    for (let i = 0; i < 20; i++) { host.tick(); restored.tick(); }
    expect(hashOf(restored.state)).toBe(hashOf(s));
    await restored.flush(true);
    expect((await store.load(match))!.checkpoint!.rules).toBe(RULES);
    const resumed = await Authority.restore(store, match);
    for (let i = 0; i < 100; i++) { restored.tick(); resumed.tick(); }
    expect(hashOf(resumed.state)).toBe(hashOf(restored.state));
    expect(resumed.state.hulls[0].route).toHaveLength(0);
  });
});
