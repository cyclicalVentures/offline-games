import { describe, expect, it } from 'vitest';
import { ALL_ROUND, BARE_SIGHT, CELL, MODULES, TURN, crossesArc, reachOf, turnBetween, headingTo, type Cell, type Placed } from '../src/games/belt-foundry/shared';
import { coverageButton, coverageMode, switchCoverage, edgeOf, frontsOf, zonesOf, type Zone } from '../src/games/belt-foundry/ui/coverage';
import { at, UNARMED } from './belt-foundry/scene';

const middle = { x: 0, y: 0 };
const inside = (z: Zone, p: Cell) =>
  z.reaches.some(({ from, radius, heading, arc }) => {
    const [x, y] = [p.x - from.x, p.y - from.y];
    return Math.hypot(x, y) < radius && (arc >= ALL_ROUND || Math.abs(turnBetween(heading, headingTo(x, y))) <= arc);
  });
/** Every piece of the line has the covered area on one side and none on the other. */
function honest(z: Zone) {
  const pieces = edgeOf(z);
  let length = 0;
  for (const run of pieces)
    for (let i = 1; i < run.length; i++) {
      const [a, b] = [run[i - 1], run[i]];
      const long = Math.hypot(b.x - a.x, b.y - a.y);
      length += long;
      if (long < 0.05) continue;
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // The middle of a short straight piece lies a hair inside the arc.
      const n = { x: (-(b.y - a.y) / long) * 0.12, y: ((b.x - a.x) / long) * 0.12 };
      const sides = [inside(z, { x: m.x + n.x, y: m.y + n.y }), inside(z, { x: m.x - n.x, y: m.y - n.y })];
      expect(sides.filter(Boolean), JSON.stringify([z.name, a, b])).toHaveLength(1);
    }
  return length;
}
const own = (m: Placed, more: object = {}) => ({ ...m, on: true, health: 100, status: { state: 'ready' as const, blockers: [] }, ...more });

describe('the lines around a ship', () => {
  it('follow the reach that guns and shields have in the match, turned with the module', () => {
    for (const type of ['cannon', 'heavyCannon', 'beam', 'heavyBeam', 'interceptor', 'shield', 'heavyShield'] as const)
      for (const rot of [0, 1, 2, 3] as const) {
        const m = at(type, 3, -2, rot);
        const [zone] = zonesOf([m], middle);
        expect(zone).toMatchObject({ name: MODULES[type].name, reaches: [reachOf(m)], down: false });
        if (zone.kind !== 'shield') honest(zone);
      }
  });
  it('show of a shield only the edge in front, exactly where the match stops shots', () => {
    for (const type of ['shield', 'heavyShield'] as const)
      for (const rot of [0, 1, 2, 3] as const) {
        const m = at(type, 3, -2, rot);
        const [zone] = zonesOf([m], middle);
        const [{ from, radius, heading, arc }] = zone.reaches;
        const [line, ...more] = frontsOf(zone);
        expect(more).toEqual([]);
        // No walls at the sides or behind: every point is as far out as the edge is.
        for (const p of line) expect(Math.hypot(p.x - from.x, p.y - from.y)).toBeCloseTo(radius, 6);
        // The points of the curve are four degrees apart at most.
        const near = (p: Cell) => Math.min(...line.map((q) => Math.hypot(p.x - q.x, p.y - q.y))) < radius * 0.036;
        for (let i = 0; i < 360; i++) {
          const angle = ((i + 0.5) * Math.PI) / 180;
          const out = (r: number) => ({ x: from.x + Math.cos(angle) * r, y: from.y + Math.sin(angle) * r });
          const stopped = !!crossesArc(out(radius * 2), from, from, radius, heading, arc);
          expect(stopped, `${type} turned ${rot}, ${i}°`).toBe(Math.abs(turnBetween(heading, Math.round((angle * TURN) / (2 * Math.PI)))) <= arc);
          // At its very end the line may be up to two degrees off.
          const end = Math.abs(Math.abs(turnBetween(heading, Math.round((angle * TURN) / (2 * Math.PI)))) - arc) < TURN / 180;
          if (!end) expect(near(out(radius)), `${type} turned ${rot}, ${i}°`).toBe(stopped);
        }
      }
  });
  it('show two shields that overlap as two edges, because each one stops shots, and the same place once', () => {
    const two = zonesOf([at('shield', 0, 0), at('shield', 0, 4), at('shield', 0, 4)], middle)[0];
    expect(frontsOf(two)).toHaveLength(2);
    expect(frontsOf({ reaches: [two.reaches[0]] })[0]).toEqual(frontsOf(two)[0]);
  });
  it('are one line around guns that overlap, and no line inside', () => {
    const two = zonesOf([at('beam', 0, 0), at('beam', 0, 4)], middle)[0];
    expect(two.reaches).toHaveLength(2);
    const one = honest({ ...two, reaches: [two.reaches[0]] });
    expect(honest(two)).toBeLessThan(2 * one - 40);
    // The same place twice is the same line.
    expect(honest({ ...two, reaches: [two.reaches[0], two.reaches[0]] })).toBeCloseTo(one, 6);
    // Back to back they cover everything around.
    const { from, radius } = two.reaches[0];
    const both = { ...two, reaches: [0, TURN / 2].map((heading) => ({ from, radius, heading, arc: TURN / 4 })) };
    expect(honest(both)).toBeCloseTo(2 * Math.PI * radius, 0);
  });
  it('tell apart what a module covers now and what it only would', () => {
    const states: [object, boolean][] = [
      [{}, false],
      [{ on: false }, true],
      [{ health: 20 }, true],
      [{ energy: { stored: 0, capacity: 800, incoming: 0 } }, true],
      [{ status: { state: 'blocked', blockers: [{ code: 'noEnergy', stored: 0, need: 5, supply: 'none' }] } }, true],
      [{ status: { state: 'blocked', blockers: [{ code: 'rockInWay', rock: 4 }] } }, false],
      [{ status: { state: 'ready', blockers: [{ code: 'noTarget' }] } }, false],
    ];
    for (const [more, down] of states) expect(zonesOf([own(at('beam', 0, 0), more)], middle)[0].down, JSON.stringify(more)).toBe(down);
    const mixed = zonesOf([own(at('beam', 0, 0)), own(at('beam', 0, 4), { on: false })], middle).filter((z) => z.kind === 'beam');
    expect(mixed.map((z) => z.down)).toEqual([false, true]);
  });
  it('show how far the ship sees by the best that works, like the match does', () => {
    const sight = (rooms: Parameters<typeof zonesOf>[0]) => zonesOf(rooms, middle).filter((z) => z.kind === 'sight').map((z) => [z.radius, z.down]);
    const command = own(UNARMED.modules.find((m) => m.type === 'command')!);
    const [near, far] = [MODULES.command.sight! / CELL, MODULES.radar.sight! / CELL];
    expect(sight([command])).toEqual([[near, false]]);
    expect(sight([command, own(at('radar', 5, 5))])).toEqual([[far, false]]);
    expect(sight([command, own(at('radar', 5, 5), { on: false })])).toEqual([[near, false], [far, true]]);
    expect(sight([])).toEqual([[BARE_SIGHT / CELL, false]]);
    // Without a bot or energy it still sees a little, switched off or broken it does not.
    const idle = MODULES.command.idleSight! / CELL;
    const lacks = (code: 'noOperator' | 'noEnergy') => ({ status: { state: 'blocked', blockers: [code === 'noOperator' ? { code, bot: 'none' } : { code, supply: 'none' }] } }) as never;
    for (const code of ['noOperator', 'noEnergy'] as const)
      expect(sight([{ ...command, ...(lacks(code) as object) }]), code).toEqual([[idle, false], [near, true]]);
    for (const broken of [{ on: false }, { health: 12 }]) expect(sight([{ ...command, ...broken }])).toEqual([[BARE_SIGHT / CELL, false], [near, true]]);
    expect([near, idle, far, BARE_SIGHT / CELL]).toEqual([150, 80, 260, 45]);
  });
});

it('previews weapons or sight without changing the persistent full overlay', () => {
  expect(coverageMode(false)).toBeUndefined();
  expect(coverageMode(true)).toBe('weapons');
  expect(coverageMode(false, at('radar', 0, 0))).toBe('sight');
  expect(coverageButton()).toContain('aria-label="Ranges and sight"');
  switchCoverage();
  expect(coverageMode(true)).toBe('all');
  expect(coverageMode(false, at('beam', 0, 0))).toBe('all');
  switchCoverage();
  expect(coverageMode(false)).toBeUndefined();
});
