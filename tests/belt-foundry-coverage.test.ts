import { describe, expect, it } from 'vitest';
import { ALL_ROUND, BARE_SIGHT, CELL, MODULES, reachOf, turnBetween, headingTo, type Cell, type Placed } from '../src/games/belt-foundry/shared';
import { edgeOf, zonesOf, type Zone } from '../src/games/belt-foundry/ui/coverage';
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
        honest(zone);
      }
  });
  it('are one line around guns or shields that overlap, and no line inside', () => {
    const two = zonesOf([at('shield', 0, 0), at('shield', 0, 4)], middle)[0];
    expect(two.reaches).toHaveLength(2);
    const one = honest({ ...two, reaches: [two.reaches[0]] });
    expect(honest(two)).toBeLessThan(2 * one - 6);
    // The same place twice is the same line.
    expect(honest({ ...two, reaches: [two.reaches[0], two.reaches[0]] })).toBeCloseTo(one, 6);
    // Back to back they cover everything around.
    const both = zonesOf([at('shield', 0, 0), at('shield', 0, 0, 2)], middle)[0];
    expect(honest(both)).toBeCloseTo(2 * Math.PI * both.radius, 0);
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
