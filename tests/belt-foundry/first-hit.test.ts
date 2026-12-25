import { describe, expect, it } from 'vitest';
import { CELL, STARTER, TURN, explain, type Command, type Placed } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { firstOnLine } from '../../src/games/belt-foundry/core/cover';
import { muzzle, partCentre } from '../../src/games/belt-foundry/core/hull';
import type { Hull, Shot, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, at } from './scene';

const PLAIN = STARTER.modules.filter((m) => m.type !== 'drill');
const armed = (...guns: Placed[]) => [...PLAIN, at('corridor', 2, 0), at('corridor', 2, -1), ...guns];
const CANNON = at('cannon', 3, 0),
  BEAM = at('beam', 3, 0);
const Y = 330;

/** Ships in open space, each with its place in cells. The first one is armed and looks along the line. */
function scene(players: number, gun: Placed) {
  const world = new Scene({ players });
  const { state } = world;
  for (const hull of state.hulls) hull.stance = 'hold';
  const place = (seat: number, modules: readonly Placed[], x: number, y = 0, heading = TURN / 2) => {
    const hull = world.ship(modules, { seat, cargo: { steel: 40 } });
    Object.assign(hull, { x: x * CELL, y: (Y + y) * CELL, heading, stance: 'hold' });
    return hull;
  };
  const a = place(0, armed(gun), 0, 0, 0);
  /** Nobody flies anywhere, so the line stays what it is. */
  const anchor = () => {
    for (const hull of state.hulls) for (const t of hull.parts) if (t.type === 'thruster') t.on = false;
  };
  return { world, state, a, place, anchor };
}
const attack = (a: Hull, b: Hull, module: number): Command => ({ type: 'attack', ship: a.id, target: b.id, module });
const strength = (hull: Hull) => hull.parts.reduce((n, p) => n + p.hp, 0);
/** The module of a ship that is hidden behind others, seen from the gun. */
function hidden(a: Hull, b: Hull, type: string) {
  const gun = a.parts.find((p) => p.type === type)!;
  const found = b.parts
    .map((part) => ({ part, first: firstOnLine([b], muzzle(a, gun), partCentre(b, part))! }))
    .filter(({ part, first }) => first.part !== part);
  expect(found.length).toBeGreaterThan(0);
  return { aim: found[found.length - 1].part, front: found[found.length - 1].first.part! };
}
const over = (s: Shot) => s.result !== 'flying' && s.owner === 0;

for (const gun of [CANNON, BEAM])
  describe(`a ${gun.type}`, () => {
    it('damages the module in front of the one it was aimed at, and nothing else', () => {
      const { world, state, a, place, anchor } = scene(2, gun);
      const b = place(1, PLAIN, 32);
      anchor();
      world.run(80);
      const { aim, front } = hidden(a, b, gun.type);
      const before = new Map(b.parts.map((p) => [p.id, p.hp]));
      world.ok(attack(a, b, aim.id));
      world.until(() => state.shots.some(over), 400);
      const shot = state.shots.find(over)!;
      expect(shot).toMatchObject({ result: 'hit', target: { hull: b.id, part: aim.id }, struck: { hull: b.id, part: front.id } });
      for (const p of b.parts) expect(p.hp).toBe(before.get(p.id)! - (p === front ? shot.damage : 0));
      // Both sides are told where it really went.
      for (const seat of [0, 1])
        expect(world.view(seat).shots[shot.id]).toMatchObject({
          result: 'hit',
          ship: b.id,
          module: front.id,
          to: { x: shot.x, y: shot.y },
          lands: shot.lands,
        });
      world.check();
    });

    it('hits the module it was aimed at when nothing is in front', () => {
      const { world, state, a, place, anchor } = scene(2, gun);
      const b = place(1, PLAIN, 32);
      anchor();
      world.run(80);
      const from = muzzle(a, world.part(a, gun.type));
      const aim = b.parts.find((p) => firstOnLine([b], from, partCentre(b, p))!.part === p)!;
      world.ok(attack(a, b, aim.id));
      world.until(() => state.shots.some(over), 400);
      expect(state.shots.find(over)).toMatchObject({ result: 'hit', struck: { hull: b.id, part: aim.id } });
    });

    it('damages the ship of a third company that is in the way, once, and that company holds it against the shooter', () => {
      const { world, state, a, place, anchor } = scene(3, gun);
      const b = place(1, PLAIN, 40),
        c = place(2, PLAIN, 20);
      anchor();
      world.run(80);
      const had = [strength(b), strength(c)];
      world.ok(attack(a, b, world.part(b, 'plating').id));
      world.until(() => state.shots.some(over), 400);
      const shot = state.shots.find(over)!;
      expect(shot).toMatchObject({ result: 'hit', target: { hull: b.id }, struck: { hull: c.id } });
      expect([strength(b), strength(c)]).toEqual([had[0], had[1] - shot.damage]);
      expect(c.provoked).toEqual({ hull: a.id, tick: shot.lands });
      expect(b.provoked).toEqual({ hull: a.id, tick: shot.lands });
      for (const seat of [0, 1, 2]) {
        expect(world.view(seat).shots[shot.id]).toMatchObject({ result: 'hit', ship: c.id, module: shot.struck!.part });
        if (seat) expect(Object.values(world.view(seat).feed).filter((n) => n.code === 'attacked')).toHaveLength(1);
      }
      // It is over, however long it stays in sight.
      const { hp } = c.parts.find((p) => p.id === shot.struck!.part)!;
      world.part(a, gun.type).on = false;
      world.run(9);
      expect(c.parts.find((p) => p.id === shot.struck!.part)!.hp).toBe(hp);
      world.check();
    });

    it('holds fire while its own ship is in the way, and flies round it', () => {
      const { world, state, a, place, anchor } = scene(2, gun);
      const b = place(1, PLAIN, 40),
        own = place(0, PLAIN, 20);
      anchor();
      world.run(80);
      const whole = strength(own);
      world.ok(attack(a, b, world.part(b, 'plating').id));
      world.run(150);
      expect(state.shots).toEqual([]);
      const why = world.module(a, world.part(a, gun.type)).status.blockers[0];
      expect(why).toEqual({ code: 'shipInWay', ship: own.id });
      expect(explain(why).label).toBe('Ship in the way');
      for (const t of a.parts) if (t.type === 'thruster') t.on = true;
      world.until(() => state.shots.some((s) => s.struck?.hull === b.id), 1500);
      expect(strength(own)).toBe(whole);
    });

    it('does no harm to a protected ship, and is stopped by it all the same', () => {
      const { world, state, a, place, anchor } = scene(3, gun);
      const b = place(1, PLAIN, 40),
        c = place(2, PLAIN, 20);
      anchor();
      world.run(80);
      world.ok(attack(a, b, world.part(b, 'plating').id));
      const beam = world.part(a, gun.type);
      if (gun === BEAM) {
        // The gunner sees that it is protected and does not even try.
        state.corps[2].truce = state.tick + 1000;
        world.run(100);
        expect(state.shots).toEqual([]);
        expect(world.module(a, beam).status.blockers[0]).toEqual({ code: 'shipInWay', ship: c.id });
        return;
      }
      world.until(() => state.shots.some((s) => s.result === 'flying'), 400);
      const [shot] = state.shots;
      state.corps[2].truce = state.tick + 1000;
      const had = [strength(b), strength(c)];
      const { provoked } = c;
      world.until(() => shot.result !== 'flying', 30);
      expect(shot).toMatchObject({ result: 'blocked', struck: { hull: c.id } });
      expect(shot.rock).toBeUndefined();
      expect([strength(b), strength(c)]).toEqual(had);
      expect(c.provoked).toEqual(provoked);
      expect(world.view(1).shots[shot.id]).toMatchObject({ result: 'blocked', ship: c.id });
    });

    it('is soaked up by the shield of the ship it really hits', () => {
      const { world, state, a, place, anchor } = scene(3, gun);
      const b = place(1, PLAIN, 40),
        c = place(2, armed(at('shield', 3, 0)), 20);
      anchor();
      world.run(80);
      // Shields only wake up in a fight.
      c.provoked = { hull: a.id, tick: state.tick };
      const shield = world.part(c, 'shield');
      world.until(() => ((c.provoked!.tick = state.tick), shield.energy >= 300), 900);
      const had = strength(c);
      world.ok(attack(a, b, world.part(b, 'plating').id));
      world.until(() => state.shots.some(over), 400);
      expect(state.shots.find(over)).toMatchObject({ result: 'shielded', struck: { hull: c.id }, shield: shield.id });
      expect(strength(c)).toBe(had);
    });
  });

describe('a shell in flight', () => {
  it('hits a ship that moves into its way, on the side it comes from', () => {
    const { world, state, a, place, anchor } = scene(3, CANNON);
    const b = place(1, PLAIN, 44),
      c = place(2, PLAIN, 24, 60);
    anchor();
    world.run(80);
    world.ok(attack(a, b, world.part(b, 'plating').id));
    world.until(() => state.shots.some((s) => s.result === 'flying'), 400);
    const [shot] = state.shots;
    // Towards the shell, faster than its hull is long in one tick.
    Object.assign(c, { x: 32 * CELL, y: a.y, vx: -30 * CELL });
    const had = strength(c);
    world.until(() => shot.result !== 'flying', 30);
    expect(shot.struck!.hull).toBe(c.id);
    expect(strength(c)).toBe(had - shot.damage);
    // The spot is on its outside, not somewhere inside.
    const first = firstOnLine([c], shot.from, { x: shot.x + 20 * CELL, y: shot.y })!;
    expect(first.part!.id).toBe(shot.struck!.part);
  });

  it('damages an own ship that gets in between', () => {
    const { world, state, a, place, anchor } = scene(2, CANNON);
    const b = place(1, PLAIN, 44),
      own = place(0, PLAIN, 24, 60);
    anchor();
    world.run(80);
    world.ok(attack(a, b, world.part(b, 'plating').id));
    world.until(() => state.shots.some((s) => s.result === 'flying'), 400);
    const [shot] = state.shots;
    own.y = a.y;
    const had = strength(own);
    world.until(() => shot.result !== 'flying', 30);
    expect(shot).toMatchObject({ result: 'hit', struck: { hull: own.id } });
    expect(strength(own)).toBe(had - shot.damage);
    // Nobody declares war on themselves.
    expect(own.provoked).toBeNull();
    expect(Object.values(world.view(0).feed).some((n) => n.code === 'attacked')).toBe(false);
  });

  it('is stopped by the interceptor of the ship it is about to hit', () => {
    const { world, state, a, place, anchor } = scene(3, CANNON);
    const b = place(1, PLAIN, 44),
      c = place(2, armed(at('interceptor', 3, 0)), 22);
    anchor();
    world.run(80);
    const interceptor = world.part(c, 'interceptor');
    world.until(() => ((c.provoked = { hull: a.id, tick: state.tick }), interceptor.energy >= 20 && interceptor.input!.some(Boolean)), 900);
    const had = strength(c);
    world.ok(attack(a, b, world.part(b, 'plating').id));
    world.until(() => state.shots.some(over), 400);
    expect(state.shots.find(over)!.result).toBe('intercepted');
    expect(strength(c)).toBe(had);
  });

  it('comes out the same with and without saving on the way', () => {
    const run = (every: number) => {
      const { world, state: first, a, place } = scene(3, CANNON);
      const b = place(1, PLAIN, 44),
        c = place(2, PLAIN, 24, 6);
      world.run(80);
      world.ok(attack(a, b, world.part(b, 'plating').id));
      let state = first;
      const struck = new Set<number>();
      for (let i = 0; i < 700; i++) {
        // Somebody who flies back and forth across the line.
        state.hulls.find((h) => h.id === c.id)!.vy = (i % 80 < 40 ? -4 : 4) * CELL;
        if (every && i % every === 0) state = JSON.parse(JSON.stringify(state)) as State;
        step(state);
        for (const s of state.shots) if (s.struck) struck.add(s.struck.hull);
      }
      return { hash: hashOf(state), struck: [...struck].sort(), b: b.id, c: c.id };
    };
    const straight = run(0);
    expect(run(7)).toEqual(straight);
    expect(straight.struck).toEqual([straight.b, straight.c].sort());
  });
});

it('leaves strangers alone while a ship only defends itself', () => {
  const { world, state, a, place, anchor } = scene(3, BEAM);
  const b = place(1, PLAIN, 36),
    c = place(2, PLAIN, 20);
  anchor();
  world.run(80);
  a.stance = 'defend';
  for (let i = 0; i < 150; i++) {
    a.provoked = { hull: b.id, tick: state.tick };
    world.run(1);
  }
  expect(a.target!.hull).toBe(b.id);
  expect(state.shots).toEqual([]);
  expect(world.module(a, world.part(a, 'beam')).status.blockers[0]).toEqual({ code: 'shipInWay', ship: c.id });
});
