import { describe, expect, it } from 'vitest';
import {
  CELL,
  MODULES,
  STARTER,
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
import { Scene, at } from './scene';

const PLAIN = STARTER.modules.filter((m) => m.type !== 'drill');
const armed = (...guns: Placed[]) => [...PLAIN, at('corridor', 2, 0), at('corridor', 2, -1), ...guns];
const HALF = { shield: 90, heavyShield: 60 } as const;
const inUnits = (degrees: number) => Math.round((degrees * TURN) / 360);
const Y = 330 * CELL;

/**
 * A ship with shields in the middle, and one with a gun at some angle around it, in degrees from the
 * world's east. Shields are manned and full. Nobody moves, and nobody else brings energy.
 */
function siege(gun: 'beam' | 'cannon' | 'heavyCannon', shields: Placed[], { heading = 0, angle = 0, far = 30 } = {}) {
  const scene = new Scene({ players: 2 });
  const { state } = scene;
  for (const hull of state.hulls) hull.stance = 'hold';
  const b = scene.ship([...PLAIN, at('corridor', 2, 0), at('corridor', 3, 0), ...shields], { seat: 1 });
  Object.assign(b, { x: 0, y: Y, heading: inUnits(heading), stance: 'hold' });
  const a = scene.ship(armed(at(gun, 3, 0)), { cargo: { steel: 40 } });
  const turn = toRadians(inUnits(angle));
  const guards = b.parts.filter((p) => MODULES[p.type].shield);
  const c = partCentre(b, guards[0]);
  Object.assign(a, { heading: inUnits(angle + 180) % TURN, stance: 'hold' });
  for (const t of [...a.parts, ...b.parts].filter((p) => p.type === 'thruster')) t.on = false;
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
  // The shield itself is the target, so the shot goes for its middle from every side.
  const attack: Command = { type: 'attack', ship: a.id, target: b.id, module: guards[0].id };
  return { scene, state, a, b, guards, fill, attack };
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

  it('takes from two that overlap one after the other, and each unit of damage only once', () => {
    const s = siege('heavyCannon', [at('shield', 4, 0), at('corridor', 3, 1), at('shield', 4, 1)]);
    const [one, two] = s.guards;
    s.scene.ok(s.attack);
    const { damage } = MODULES.heavyCannon.weapon!;
    const { energyPerDamage } = MODULES.shield.shield!;
    s.scene.until(() => {
      for (const part of s.guards) s.fill(part, 600);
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
    // 100 each is all that 600 energy can take, so the second one does the rest.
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
      s.fill(shield, 125);
      return s.state.shots.some((x) => x.result === 'flying' && x.fired === s.state.tick - 3);
    }, 300);
    const shot = s.state.shots.find((x) => x.result === 'flying')!;
    for (let i = 0; i < 20 && shot.result === 'flying'; i++) step(s.state);
    // 125 stops 20, and 160 is more than a light shield can take.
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
