import { describe, expect, it } from 'vitest';
import {
  CELL,
  MODULES,
  TURN,
  crossesArc,
  entersCircle,
  toRadians,
  type Command,
  type Placed,
} from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { manned } from '../../src/games/belt-foundry/core/staff';
import type { Part, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, at, UNARMED } from './scene';

// A gun platform with no thrusters keeps its bearing. An attack order on
// a ship with its nozzles switched off can still turn it on its flywheel.
const PLAIN = UNARMED.modules.filter((m) => m.type !== 'drill' && m.type !== 'thruster');
const armed = (...guns: Placed[]) => [...PLAIN, at('corridor', 2, 0), at('corridor', 2, -1), ...guns];
const HALF = { shield: 90, heavyShield: 60 } as const;
const inUnits = (degrees: number) => Math.round((degrees * TURN) / 360);
const Y = 330 * CELL;

/**
 * A ship with shields in the middle, and one with a gun at some angle around it, in degrees from the
 * world's east. Shields are manned and full. Nobody moves, and nobody else brings energy. The gun aims at
 * the first shield, or at the room that many cells in front of it.
 */
function siege(gun: 'beam' | 'cannon' | 'heavyCannon', shields: Placed[], { heading = 0, angle = 0, far = 30, ahead = 0 } = {}) {
  const scene = new Scene({ players: 2 });
  const { state } = scene;
  for (const hull of state.hulls) hull.stance = 'hold';
  const b = scene.ship([...PLAIN, at('corridor', 2, 0), at('corridor', 3, 0), ...shields], { seat: 1 });
  Object.assign(b, { x: 0, y: Y, heading: inUnits(heading), stance: 'hold' });
  const a = scene.ship(armed(at(gun, 3, 0)), { cargo: { steel: 40 } });
  const turn = toRadians(inUnits(angle));
  const guards = b.parts.filter((p) => MODULES[p.type].shield);
  const aim = ahead ? b.parts.find((p) => p.x === guards[0].x + ahead && p.y === guards[0].y)! : guards[0];
  const c = partCentre(b, aim);
  Object.assign(a, { heading: inUnits(angle + 180) % TURN, stance: 'hold' });
  const put = () => {
    a.x = a.y = 0;
    const nose = partCentre(a, scene.part(a, gun));
    a.x = Math.round(c.x + Math.cos(turn) * far * CELL - nose.x);
    a.y = Math.round(c.y + Math.sin(turn) * far * CELL - nose.y);
  };
  put();
  const fill = (part: Part, energy = MODULES[part.type].energy!.store) => {
    state.ledger.energyMade += energy - part.energy;
    part.energy = energy;
  };
  scene.until(() => {
    b.provoked = { hull: a.id, tick: state.tick };
    for (const s of guards) fill(s);
    return guards.every((s) => manned(state, s));
  }, 900);
  // What a shield holds from here on is what the test puts there.
  for (const r of b.parts.filter((p) => p.type === 'reactor')) {
    r.on = false;
    scene.drain(r);
  }
  scene.until(() => !state.corps[1].bots.some((bot) => bot.packet), 200);
  for (const s of guards) fill(s);
  fill(scene.part(a, gun));
  // The shot goes for the middle of the target from every side.
  const attack: Command = { type: 'attack', ship: a.id, target: b.id, module: aim.id };
  return { scene, state, a, b, guards, aim, fill, attack };
}
/** What becomes of the first shot. */
function first(s: ReturnType<typeof siege>) {
  s.scene.ok(s.attack);
  s.scene.until(() => s.state.shots.some((x) => x.result !== 'flying'), 300);
  return s.state.shots.find((x) => x.result !== 'flying')!;
}

describe('the edge of a shield', () => {
  it('is met where a line comes in from outside, never where it goes out', () => {
    const c = { x: 0, y: 0 };
    expect(entersCircle({ x: -10, y: 0 }, { x: 10, y: 0 }, c, 5)).toBeCloseTo(0.25);
    expect(entersCircle({ x: 0, y: 0 }, { x: 10, y: 0 }, c, 5)).toBeNull();
    expect(entersCircle({ x: -10, y: 6 }, { x: 10, y: 6 }, c, 5)).toBeNull();
    expect(entersCircle({ x: -10, y: 0 }, { x: -6, y: 0 }, c, 5)).toBeNull();
    expect(entersCircle({ x: -10, y: 0 }, { x: -20, y: 0 }, c, 5)).toBeNull();
  });

  it('is only the curve in front: a line that comes in at the side or behind is not stopped, wherever it goes on to', () => {
    const c = { x: 0, y: 0 };
    const front = (from: [number, number], to: [number, number], degrees = 90) =>
      !!crossesArc({ x: from[0], y: from[1] }, { x: to[0], y: to[1] }, c, 60, 0, inUnits(degrees));
    // To a room 40 in front of the shield, which looks east.
    expect(front([100, 0], [40, 0])).toBe(true);
    expect(front([40, 100], [40, 0])).toBe(true);
    expect(front([-20, 100], [40, 0]), 'in through the front, from a little behind').toBe(true);
    expect(front([-60, 60], [40, 0]), 'in at the side').toBe(false);
    expect(front([-100, 0], [40, 0]), 'in from behind').toBe(false);
    // Out through the front, from inside and right through.
    expect(front([-20, 0], [100, 0])).toBe(false);
    expect(front([-100, 5], [100, 5])).toBe(false);
    // From in front to a room behind the shield it still has to cross the front.
    expect(front([100, 0], [-40, 0])).toBe(true);
    // The heavy one covers less at the sides.
    expect(front([40, 100], [40, 0], 60)).toBe(true);
    expect(front([0, 100], [40, 0], 90)).toBe(true);
    expect(front([0, 100], [40, 0], 60)).toBe(false);
  });

  it('covers half a circle for the light one and a third for the heavy one, whichever way it faces', () => {
    for (const type of ['shield', 'heavyShield'] as const) {
      const { radius, arc } = MODULES[type].shield!;
      for (let facing = 0; facing < TURN; facing += 4321) {
        let covered = 0;
        for (let i = 0; i < 360; i++) {
          const angle = toRadians(facing) + ((i + 0.5) * Math.PI) / 180;
          const from = { x: Math.cos(angle) * radius * 3, y: Math.sin(angle) * radius * 3 };
          const met = crossesArc(from, { x: 0, y: 0 }, { x: 0, y: 0 }, radius, facing, arc);
          const off = Math.min(i + 0.5, 359.5 - i);
          expect(!!met, `${type} ${facing} ${i}`).toBe(off < HALF[type]);
          if (met) covered++;
        }
        expect(covered).toBe(HALF[type] * 2);
      }
    }
  });
});

describe('shields in a fight', () => {
  it.each(['shield', 'heavyShield'] as const)('%s stops shots from the front and lets the back open', (type) => {
    const limit = HALF[type];
    // From the front of the shield, for a ship that has turned and a shield that is turned on it.
    for (const [off, heading, rot] of [
      [0, 0, 0],
      [limit - 8, 0, 0],
      [8 - limit, 130, 0],
      [limit + 8, 0, 0],
      [-limit - 8, 130, 0],
      [180, 40, 0],
      [0, 0, 1],
      [180, 0, 1],
      [0, 200, 3],
    ] as const) {
      const s = siege('beam', [at(type, 4, 0, rot)], { heading, angle: heading + rot * 90 + off });
      const shot = first(s);
      const covered = Math.abs(off) < limit;
      expect(shot.result, `${off}° off, heading ${heading}, turned ${rot}`).toBe(covered ? 'shielded' : 'hit');
      expect(shot.shield).toBe(covered ? s.guards[0].id : undefined);
    }
  }, 40000);

  it('do not cover the room in front of them against shots that come in at the side, from behind or from inside', () => {
    // A light shield that looks along a boom, with a corridor at the end of it four cells away.
    const boom = [at('shield', 4, 0), at('corridor', 4, 1), ...[5, 6, 7, 8].map((x) => at('corridor', x, 1)), at('corridor', 8, 0)];
    for (const [angle, far, held] of [
      [0, 30, true],
      [60, 30, true],
      [-60, 30, true],
      // Over the shoulder of the shield: in where it has no edge.
      [-130, 30, false],
      // The gun is already inside the edge.
      [-90, 3.6, false],
    ] as const) {
      const s = siege('beam', boom, { angle, far, ahead: 4 });
      const energy = s.guards[0].energy;
      const shot = first(s);
      expect([shot.result, shot.shield], `from ${angle}°, ${far} cells away`).toEqual(held ? ['shielded', s.guards[0].id] : ['hit', undefined]);
      if (held) expect(s.guards[0].energy).toBeLessThan(energy);
      else expect([s.guards[0].energy, s.aim.hp < MODULES.corridor.integrity]).toEqual([energy, true]);
      s.scene.check();
    }
  }, 40000);

  it('takes from two that overlap one after the other, and each unit of damage only once', () => {
    const s = siege('heavyCannon', [at('shield', 4, 0), at('corridor', 3, 1), at('shield', 4, 1)]);
    const [one, two] = s.guards;
    s.scene.ok(s.attack);
    const { damage } = MODULES.heavyCannon.weapon!;
    const { energyPerDamage } = MODULES.shield.shield!;
    s.scene.until(() => {
      for (const part of s.guards) s.fill(part, 100 * energyPerDamage);
      return s.state.shots.some((x) => x.result === 'flying' && x.fired === s.state.tick - 3);
    }, 300);
    const whole = s.b.parts.reduce((n, p) => n + p.hp, 0);
    const had = [one.energy, two.energy];
    const { energyUsed } = s.state.ledger;
    let used = 0;
    const shot = s.state.shots.find((x) => x.result === 'flying')!;
    for (let i = 0; i < 20 && shot.result === 'flying'; i++) {
      step(s.state);
      used = had[0] - one.energy + had[1] - two.energy;
    }
    // 100 each is all that this much energy can take, so the second one does the rest.
    expect(shot.result).toBe('shielded');
    expect(used).toBe(damage * energyPerDamage);
    expect([had[0] - one.energy, had[1] - two.energy].sort((x, y) => x - y)).toEqual([80 * energyPerDamage, 100 * energyPerDamage]);
    expect(s.b.parts.reduce((n, p) => n + p.hp, 0)).toBe(whole);
    expect(s.state.ledger.energyUsed - energyUsed).toBeGreaterThanOrEqual(used);
    s.scene.check();
  });

  it('lets through what is left when the energy runs out', () => {
    const s = siege('heavyCannon', [at('shield', 4, 0)]);
    const [shield] = s.guards;
    s.scene.ok(s.attack);
    s.scene.until(() => {
      s.fill(shield, 94);
      return s.state.shots.some((x) => x.result === 'flying' && x.fired === s.state.tick - 3);
    }, 300);
    const shot = s.state.shots.find((x) => x.result === 'flying')!;
    for (let i = 0; i < 20 && shot.result === 'flying'; i++) step(s.state);
    // 94 stops 20, and 160 is more than a light shield can take.
    expect(shot).toMatchObject({ result: 'hit', damage: MODULES.heavyCannon.weapon!.damage - 20, shield: shield.id });
    expect(s.b.parts).not.toContain(shield);
    s.scene.check();
  });

  it('counts only with somebody at it', () => {
    const s = siege('beam', [at('shield', 4, 0)]);
    s.guards[0].on = false;
    expect(first(s).result).toBe('hit');
  });

  it('tells both players which one held, and the shooter not how much is left in it', () => {
    const s = siege('beam', [at('shield', 4, 0)]);
    const { id } = first(s);
    for (const seat of [0, 1])
      expect(s.scene.view(seat).shots[id]).toMatchObject({ result: 'shielded', shield: s.guards[0].id, ship: s.b.id });
    const seen = s.scene.view(0).ships[s.b.id].modules[s.guards[0].id];
    expect(seen).not.toHaveProperty('energy');
  });

  it('goes on the same from a save in the middle of a fight', () => {
    const run = (every: number) => {
      const s = siege('beam', [at('shield', 4, 0), at('corridor', 3, 1), at('heavyShield', 4, 1)], { angle: 50 });
      s.scene.ok(s.attack);
      s.b.provoked = { hull: s.a.id, tick: s.state.tick };
      let state: State = s.state;
      const seen = new Set<string>();
      for (let i = 1; i <= 400; i++) {
        step(state);
        for (const x of state.shots) seen.add(x.result);
        if (every && i % every === 0) state = JSON.parse(JSON.stringify(state)) as State;
      }
      return { hash: hashOf(state), seen: [...seen].sort() };
    };
    const straight = run(0);
    expect(run(7)).toEqual(straight);
    expect(straight.seen).toContain('shielded');
  });
});
