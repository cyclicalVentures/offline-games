import { describe, expect, it } from 'vitest';
import { CELL, TURN, payloadHash, turnBetween, type GameMode } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { withPose54 } from '../../src/games/belt-foundry/core/flight';
import { defOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { REST } from '../../src/games/belt-foundry/core/rules';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { fixture, maneuvers, measure } from './maneuver-lab';

const scenario = (id: string) => maneuvers.find(m => m.id === id)!;
function trip(mode: GameMode, id: string, rig: Parameters<typeof fixture>[1] = 'wheel') {
  const { s, h, setup } = fixture(scenario(id), rig, mode);
  return measure(s, h, setup.goals.at(-1)!, 900);
}

describe.each(['warp', 'colony'] as const)('%s coupled poses', mode => {
  it('turns with the jets and powered wheel together and retains the requested pose', () => {
    const old = withPose54(() => trip(mode, 'diagonal'));
    const now = trip(mode, 'diagonal');
    expect(now.result).toBe('ok');
    expect(now.seconds!).toBeLessThan(old.seconds!);
    expect(now.joint).toBeGreaterThan(old.joint);
    expect(now.all).toBeGreaterThan(0);
    expect(now.touches).toBe(0);
    expect(now.error).toBeLessThan(REST.near / CELL);
    expect(now.angleError).toBeLessThan(REST.turned * 360 / TURN);
    expect([now.speed, now.spin]).toEqual([0, 0]);
  });

  it('redirects a coast without a flip and passes every intermediate waypoint moving', () => {
    const coast = trip(mode, 'redirect');
    expect(coast.result).toBe('ok');
    expect(coast.degrees).toBeLessThan(90);
    const now = trip(mode, 'slalom'), before = withPose54(() => trip(mode, 'slalom'));
    expect(now.result).toBe('ok');
    expect(now.through).toHaveLength(3);
    // The final leg's first impulse is already applied on the third crossing.
    expect(now.through.slice(0, 2)).toEqual(before.through.slice(0, 2));
    expect(Math.min(...now.through)).toBeGreaterThan(0);
  });

  it('optimizes a coasting transfer from dispatch, through braking and into the requested pose', () => {
    const run = (legacy: boolean) => {
      const { s, h, setup } = fixture({ id: 'coast', heading: 28, velocity: [.46, .42],
        goals: [[14, -5, 95]] }, 'wheel', mode);
      const start = s.tick, goal = setup.goals[0];
      expect(Math.hypot(goal.x - h.x, goal.y - h.y)).toBeGreaterThan(150 * CELL);
      expect(Math.hypot(h.vx, h.vy)).toBeGreaterThan(6 * CELL);
      return measure(s, h, goal, 600, () => {
        step(s);
        if (s.tick === start + 1) expect(!!h.route[0]?.slide).toBe(!legacy);
        if (h.route.length) expect(h.route[0].heading).toBe(goal.heading);
      });
    };
    const before = withPose54(() => run(true)), after = run(false);
    expect([before.result, after.result]).toEqual(['ok', 'ok']);
    expect(after.seconds!).toBeLessThan(before.seconds!);
    expect(after.overshoot).toBeLessThan(REST.near / CELL);
    expect(after.error).toBeLessThan(REST.near / CELL);
    expect(after.angleError).toBeLessThan(REST.turned * 360 / TURN);
    expect([after.speed, after.spin, after.touches]).toEqual([0, 0, 0]);
  });

  it('preserves the axial response and fallback on a one-way bank', () => {
    for (const [id, rig] of [['straight', 'wheel'], ['lateral', 'oneWay']] as const) {
      const data = () => {
        const { s, h } = fixture(scenario(id), rig, mode);
        const trace = [];
        do {
          step(s);
          trace.push([h.x, h.y, h.heading, h.spin, h.vx, h.vy, ...planOf(h).thrusters.flatMap(p => [p.push, p.swing, p.energy])]);
        } while (h.route.length && trace.length < 900);
        expect(h.route).toHaveLength(0);
        return trace;
      };
      expect(data()).toEqual(withPose54(data));
    }
  });

  it('obeys the individual ramp, signed 65-stop arc and available energy each tick', () => {
    const { s, h, setup } = fixture(scenario('fast'), 'low', mode);
    const { thrusters } = planOf(h);
    const end = setup.goals[0];
    let active = false;
    for (let tick = 0; tick < 500 && h.route.length; tick++) {
      const high = thrusters.map(p => Math.min(1, p.push + 1 / defOf(p).thrust!.rampTicks,
        (p.energy - p.drain) * 10 / defOf(p).energy!.use));
      step(s);
      active ||= !!h.route[0]?.slide;
      for (const [i, p] of thrusters.entries()) {
        expect(p.push).toBeGreaterThanOrEqual(0);
        expect(p.push).toBeLessThanOrEqual(high[i] + 1e-9);
        if (p.push && high[i] >= .01) expect(p.push).toBeGreaterThanOrEqual(.01);
        expect(Number.isInteger(32 * p.swing) && Math.abs(p.swing) <= 1).toBe(true);
      }
    }
    expect(active).toBe(true);
    expect(h.route).toHaveLength(0);
    expect(Math.abs(turnBetween(h.heading, end.heading!))).toBeLessThan(REST.turned);
  });

  it('leaves an obstructed destination to the existing pilot', () => {
    const run = () => {
      const { s, h, setup } = fixture(scenario('diagonal'), 'offset', mode);
      const station = s.world.stations[0];
      station.x = setup.goals[0].x + station.radius;
      station.y = setup.goals[0].y;
      for (let i = 0; i < 40; i++) step(s);
      expect(h.route[0]?.slide).toBeUndefined();
      return hashOf(s);
    };
    expect(run()).toBe(withPose54(run));
  });

  it.each([true, false])('replays the saved host order and retry exactly, legacy = %s', async legacy => {
    // Play a real single-seat match through the host command/journal API.
    const s = newMatch({ match: 'pose', seed: 7, mode, players: [{ name: 'Pilot', human: true }] });
    const h = s.hulls.find(h => h.owner === 0 && !h.courier)!;
    const store = new MemoryStore();
    const host = new Authority(s, [{ last: 0, receipts: [] }], { match: s.match, title: '', names: ['Pilot'],
      mode: 'solo', phase: 'playing', updated: 0, tick: 0, devices: [] }, store);
    const command = { type: 'move' as const, ship: h.id, x: Math.round(h.x + 6000),
      y: Math.round(h.y + 5400), heading: TURN / 4, queue: false };
    const req = { match: s.match, seat: 0, seq: 1, id: 'pose', hash: payloadHash(command), command };
    await host.flush(true);
    const reply = host.submit(0, req);
    const play = () => { for (let i = 0; i < 50; i++) host.tick(); };
    if (legacy) withPose54(play);
    else play();
    await host.flush();
    const receipt = await reply;
    expect(receipt.ok).toBe(true);
    expect(!!h.route[0]?.slide).toBe(!legacy);
    const row = (await store.load(s.match))!;
    if (legacy) row.checkpoint!.rules = '28.54';
    expect(row.journal.length).toBeGreaterThan(0);
    expect(goesBack(row)).toBe(0);
    await store.commit(s.match, { checkpoint: row.checkpoint! });
    const back = await Authority.restore(store, s.match);
    expect(hashOf(back.state)).toBe(hashOf(s));
    expect(await back.submit(0, req)).toEqual(receipt);
    for (let i = 0; i < 50; i++) { back.tick(); host.tick(); }
    expect(hashOf(back.state)).toBe(hashOf(s));
    await back.flush(true);
    expect((await store.load(s.match))!.checkpoint!.rules).toBe(RULES);
  });
});
