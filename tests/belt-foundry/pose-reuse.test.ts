import { describe, expect, it } from 'vitest';
import { CELL, TURN, type GameMode } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { changed, draw, planOf } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { shifted } from '../../src/games/belt-foundry/core/pose';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import type { State } from '../../src/games/belt-foundry/core/state';
import { fixture } from './maneuver-lab';

const copy = (s: State): State => JSON.parse(JSON.stringify(s));
const flight = (mode: GameMode, far: boolean) => {
  const f = fixture({ id: 'reuse', goals: [far ? [6, 5, 90] : [1.2, .85, 90]] }, 'wheel', mode);
  step(f.s);
  expect(f.h.route[0].prediction?.tick).toBe(f.s.tick);
  expect(f.h.route[0].prediction?.time === 0).toBe(far);
  return f;
};

it('shifts 0.1 seconds of the block, preserving the impulse left before the next change', () => {
  expect(shifted(1, 0, .4) * .4).toBeCloseTo(.3, 14);
  expect(shifted(0, 1, .4) * .4).toBeCloseTo(.1, 14);
  expect(shifted(-.7, .3, .5)).toBeCloseTo((-.7 * .4 + .3 * .1) / .5, 14);
  expect(shifted(0, 1, .1)).toBe(1);
});

describe.each(['warp', 'colony'] as const)('%s prediction continuity', mode => {
  it.each([true, false])('replays with cold geometry and JSON checkpoints, long transfer = %s', far => {
    const { s, h, setup } = flight(mode, far);
    const waypoint = h.route[0], prediction = waypoint.prediction!;
    expect(prediction.values).toHaveLength(far ? 64 : 6);
    expect(JSON.stringify(viewFor(s, 0))).not.toContain('"prediction"');
    const cold = copy(s);
    delete cold.hulls[0].route[0].prediction;
    let resumed = copy(s);
    step(s);
    step(cold);
    step(resumed);
    expect(hashOf(cold)).not.toBe(hashOf(s));
    expect(hashOf(resumed)).toBe(hashOf(s));
    let near = false;
    for (let i = 0; h.route.length && i < 450; i++) {
      if (i % 11 === 0) resumed = copy(resumed);
      near ||= !!h.route[0].prediction?.time;
      step(s);
      step(resumed);
      const back = resumed.hulls[0];
      expect([back.x, back.y, back.heading, back.spin, back.vx, back.vy]).toEqual([h.x, h.y, h.heading, h.spin, h.vx, h.vy]);
      if (h.route.length) expect(h.route[0].heading).toBe(setup.goals[0].heading);
    }
    expect(near).toBe(true);
    expect(h.route).toHaveLength(0);
    expect(hashOf(resumed)).toBe(hashOf(s));
  });

  it('drops the old solution when the destination is now occupied', () => {
    const { s, h } = flight(mode, true);
    const station = s.world.stations[0];
    station.x = h.route[0].x;
    station.y = h.route[0].y;
    const cold = copy(s);
    delete cold.hulls[0].route[0].prediction;
    step(s);
    step(cold);
    expect(h.route[0]?.prediction).toBeUndefined();
    expect(hashOf(s)).toBe(hashOf(cold));
  });

  it('starts a new order with the requested heading and no previous guess', () => {
    const { s, h } = flight(mode, true);
    expect(perform(s, 0, { type: 'move', ship: h.id, x: 2 * CELL, y: 299 * CELL, heading: TURN / 2, queue: false }).ok).toBe(true);
    expect(h.route[0].prediction).toBeUndefined();
    step(s);
    expect(h.route[0].heading).toBe(TURN / 2);
  });
});

it.each(['goal', 'heading', 'revision', 'power', 'wheel', 'throttle', 'idle', 'contact'] as const)(
  'rebuilds the solve after a change in %s', change => {
    const {s, h} = flight('warp', true);
    const {thrusters, wheels} = planOf(h);
    const goal = h.route[0];
    switch (change) {
      case 'goal': goal.x += CELL; break;
      case 'heading': goal.heading = TURN / 2; break;
      case 'revision': changed(h); break;
      case 'power': draw(s, h, thrusters[0], 1); break;
      case 'wheel': wheels[0].on = false; break;
      case 'throttle': thrusters[0].push = .2; break;
      case 'idle': goal.prediction!.tick--; break;
      case 'contact': h.touched = s.tick; break;
    }
    const cold = copy(s);
    delete cold.hulls[0].route[0].prediction;
    step(s);
    step(cold);
    expect(hashOf(s)).toBe(hashOf(cold));
  });
