import { describe, expect, it } from 'vitest';
import { bend, designs, passage, routes } from './bend-lab';
import { fly } from './drag-lab';

describe('powered waypoint changes', () => {
  it.each(designs)('passes the bends in order and holds the requested final pose with %s', design => {
    for (const [name, goals] of Object.entries(routes)) {
      const f = bend(name, design);
      const what = design + ' ' + name;
      expect(f.arrived, what).toBe(true);
      expect(f.passes, what).toHaveLength(goals.length - 1);
      expect(f.touched, what).toBeNull();
      expect(Math.max(...f.closest), what).toBeLessThan(design === 'starter' ? 6 : 8);
      expect(f.off, what).toBeLessThan(0.36);
      expect(f.angle, what).toBeLessThan(2);
      expect(f.speed, what).toBeLessThan(0.1);
      expect(f.later, what).toBeLessThan(0.45);
      expect(f.laterSpeed, what).toBeLessThan(0.035);
      if (name === 'station') expect(f.gap, what).toBeGreaterThan(1.5);
      if (design !== 'patchy') expect(f.swings, what).toBeLessThanOrEqual(1);
      if (design !== 'starter') continue;
      if (name === 'right') {
        // Turn into the northbound leg while the ship is still moving east.
        expect(f.passes[0].vx).toBeGreaterThan(2);
        expect(f.passes[0].vy).toBeLessThan(-0.75);
        expect(f.mostTurn).toBeLessThan(170);
        expect(f.mins[0]).toBeGreaterThan(3);
      }
      if (name === 'sweep') {
        expect(Math.min(...f.mins)).toBeGreaterThan(7);
        expect(f.flown).toBeLessThan(470);
      }
      if (name === 'zigzag') expect(Math.min(...f.mins)).toBeGreaterThan(2);
      if (name === 'reverse') expect(f.mins[0]).toBeLessThan(1);
      if (name === 'fast') expect(f.peak).toBeGreaterThan(24);
    }
  });

  it.each(['starter', 'patchy'] as const)('resumes the same turn after saving %s mid-flight', design => {
    const before = bend('zigzag', design);
    const after = bend('zigzag', design, { reload: 133 });
    expect({ ...after, flightMs: 0 }).toEqual({ ...before, flightMs: 0 });
  });

  it('keeps the original waiting deadline across a save while a braking jet is being refilled', () => {
    const before = bend('reverse', 'patchy');
    expect(before.waitingAt).toBeDefined();
    const after = bend('reverse', 'patchy', { reload: before.waitingAt! });
    expect({ ...after, flightMs: 0 }).toEqual({ ...before, flightMs: 0 });
  });

  it('recognises a free point when the player queues the next tap after launch', () => {
    const f = bend('right', 'starter', { queueAt: 50, reload: 60 });
    expect(f.arrived).toBe(true);
    expect(f.passes[0].vy).toBeLessThan(0);
    expect(f.mins[0]).toBeGreaterThan(2);
    expect(f.later).toBeLessThan(0.45);
    expect(f.laterSpeed).toBeLessThan(0.035);
  });

  it('stays clear of the seven rocks without changing to a longer route', () => {
    const f = passage();
    expect(f.touched).toBeNull();
    expect(f.gap).toBeGreaterThan(1.5);
    expect(f.reroutes).toBe(0);
    expect(f.growth).toBeLessThan(10);
    expect(f.off).toBeLessThan(0.35);
  });

  it.each([
    ['full', 40, 30],
    ['starter', 50, 0],
  ] as const)('avoids a long return trip when the %s loses braking power', (ship, period, offset) => {
    const f = fly(ship, 2000, 'patchy', 'tap', { period, offset });
    expect(f.arrived).toBe(true);
    expect(f.touched).toBeNull();
    expect(f.backtrack).toBeLessThan(25);
    expect(f.later).toBeLessThan(0.45);
    expect(f.laterSpeed).toBeLessThan(0.035);
  });

  it('uses the powered helm to line up braking while the sole engine waits for power', () => {
    const f = fly('shuttle', 2000, 'restart');
    expect(f.dry).toBeGreaterThan(10);
    expect(f.arrived).toBe(true);
    expect(f.swings).toBe(0);
    expect(f.backtrack).toBeLessThan(0.5);
    expect(f.later).toBeLessThan(0.35);
    expect(f.laterSpeed).toBeLessThan(0.035);
  });
});
