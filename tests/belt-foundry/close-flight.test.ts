import { describe, expect, it } from 'vitest';
import { CELL, TURN, PROSPECTOR, inspect, distance, turnBetween } from '../../src/games/belt-foundry/shared';
import { newMatch, assemble } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { step } from '../../src/games/belt-foundry/core/step';
import { handlingNow, withApproach50 } from '../../src/games/belt-foundry/core/flight';

function vessel(mode: 'warp' | 'colony', reverse: boolean) {
  // Leave both forward jets in place. Replace the reverse jet and its wedge
  // with a powered wheel so the control can still turn around.
  const modules = PROSPECTOR.modules.filter(m => reverse ||
    !(m.type === 'thruster' && m.rot === 0 || m.type === 'wedge' && m.x === 0));
  if (!reverse) modules.push({ type: 'reactionWheel', x: 0, y: 1, rot: 0 });
  expect(inspect(modules).issues).toEqual([]);
  const s = newMatch({ match: 'close', mode, seed: 7, players: [{ name: 'Pilot', human: true }] });
  s.rocks = [];
  s.arrivals = [];
  s.hulls = [];
  for (const c of s.corps) { c.finds = []; c.bots = []; }
  const h = assemble(s, 0, 'Prospector', modules, { copper: 45, silica: 100 });
  Object.assign(h, { x: 0, y: 300 * CELL, heading: 0, vx: 0, vy: 0, spin: 0 });
  expect(handlingNow(h).astern > 0).toBe(reverse);
  expect(handlingNow(h).turn).toBeGreaterThan(0);
  return { s, h };
}

describe.each(['warp', 'colony'] as const)('%s loaded near-field moves', mode => {
  it('replays the old overshoot before recovering on a new tick', () => {
    const { s, h } = vessel(mode, true);
    const goal = { x: 5 * CELL, y: 300.5 * CELL, heading: 0 };
    expect(perform(s, 0, { type: 'move', ship: h.id, ...goal, queue: false }).ok).toBe(true);
    withApproach50(() => {
      for (let i = 0; i < 120; i++) step(s);
    });
    expect(h.route[0]?.course?.braking).toBe(true);
    expect(h.x).toBeGreaterThan(12 * CELL);
    while (h.route.length && s.tick < 600) step(s);
    expect(h.route).toHaveLength(0);
    expect(s.corps[0].notices.some(n => n.ship === h.id && n.code === 'arrived')).toBe(true);
    for (let i = 0; i < 30; i++) step(s);
    expect(distance(h.x, h.y, goal.x, goal.y)).toBeLessThan(.35 * CELL);
    expect(Math.abs(turnBetween(h.heading, 0))).toBeLessThan(2 * TURN / 360);
    expect([h.vx, h.vy, h.spin]).toEqual([0, 0, 0]);
  });

  for (const reverse of [true, false]) {
    it('stops ahead and behind with the same final heading ' + (reverse ? 'with reverse' : 'using a turn'), () => {
      for (const dx of [5, -5]) for (const dy of [0, .5, 2, -2]) {
        const { s, h } = vessel(mode, reverse);
        const target = { x: dx * CELL, y: (300 + dy) * CELL, heading: 0 };
        const order = { type: 'move' as const, ship: h.id, ...target, queue: false };
        expect(perform(s, 0, order).ok).toBe(true);
        let peak = 0;
        while (h.route.length && s.tick < 900) {
          step(s);
          peak = Math.max(peak, Math.abs(turnBetween(h.heading, 0)));
        }
        const goal = JSON.stringify({ dx, dy, x: h.x, y: h.y, heading: h.heading, vx: h.vx, vy: h.vy });
        expect(h.route, goal).toHaveLength(0);
        expect(s.corps[0].notices.some(n => n.ship === h.id && n.code === 'arrived'), goal).toBe(true);
        for (let i = 0; i < 30; i++) step(s);
        expect(distance(h.x, h.y, target.x, target.y), goal).toBeLessThan(.35 * CELL);
        expect(Math.abs(turnBetween(h.heading, 0)), goal).toBeLessThan(2 * TURN / 360);
        expect([h.vx, h.vy, h.spin], goal).toEqual([0, 0, 0]);
        if (!reverse && dx < 0) expect(peak).toBeGreaterThan(TURN / 4);
      }
    });
  }
});
