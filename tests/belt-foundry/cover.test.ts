import { describe, expect, it } from 'vitest';
import { CELL, STARTER, TURN, explain, meets, toWorld, type Cell, type Command, type Placed } from '../../src/games/belt-foundry/shared';
import { hashOf, inventory } from '../../src/games/belt-foundry/core/audit';
import { pour } from '../../src/games/belt-foundry/core/bag';
import { firstOnLine } from '../../src/games/belt-foundry/core/cover';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { streamSeed } from '../../src/games/belt-foundry/core/random';
import { cut, makeAsteroid, makeWreck, oreIn, rockCell } from '../../src/games/belt-foundry/core/rocks';
import { rockShape } from '../../src/games/belt-foundry/core/physics';
import type { Hull, Rock, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, at, g } from './scene';

/** A ship without a drill, which would eat the rock. */
const PLAIN = STARTER.modules.filter((m) => m.type !== 'drill');
const armed = (...guns: Placed[]) => [
  ...PLAIN,
  at('corridor', 2, 0),
  at('corridor', 2, -1),
  ...guns,
];
const CANNON = at('cannon', 3, 0),
  BEAM = at('beam', 3, 0);
const Y = 330;

/** Puts a slab of rock with some ore into the world, held by its middle. */
function slab(scene: Scene, x: number, y: number, wide = 5, high = 13, kind: Rock['kind'] = 'asteroid') {
  const { state } = scene;
  const cells = Array.from({ length: wide * high }, (_, i) => ({ x: i % wide, y: Math.floor(i / wide), stock: (i % 3 ? [] : [5]).concat(Array(19).fill(0)).slice(0, 19) }));
  const rock = makeWreck(state.nextBody++, cells, { id: 0, x: x * CELL, y: y * CELL, heading: 0, vx: 0, vy: 0, spin: 0, moved: 0 }, { x: (wide * CELL) / 2, y: (high * CELL) / 2 });
  rock.kind = kind;
  state.rocks.push(rock);
  pour(state.ledger.start, oreIn(rock));
  return rock;
}
/** Two ships nose to nose in open space with room for a rock between them. */
function duel(mine: Placed[], { far = 34, theirs = PLAIN } = {}) {
  const scene = new Scene({ players: 2 });
  const { state } = scene;
  for (const hull of state.hulls) hull.stance = 'hold';
  const place = (seat: number, modules: readonly Placed[], x: number, heading: number) => {
    const hull = scene.ship(modules, { seat, cargo: { steel: 40 } });
    Object.assign(hull, { x: x * CELL, y: Y * CELL, heading, stance: 'hold' });
    return hull;
  };
  const a = place(0, mine, 0, 0);
  const b = place(1, theirs, far, TURN / 2);
  scene.run(80);
  return { scene, state, a, b };
}
const attack = (a: Hull, b: Hull, type: string): Command => ({
  type: 'attack',
  ship: a.id,
  target: b.id,
  module: b.parts.find((p) => p.type === type)!.id,
});
const strength = (hull: Hull) => hull.parts.reduce((n, p) => n + p.hp, 0);

describe('a straight line through rock', () => {
  it('stops at the first solid cell, whichever way the rock is turned', () => {
    const streams = { rock: streamSeed(5, 'rock') };
    let hits = 0,
      misses = 0;
    for (let n = 0; n < 60; n++) {
      const rock = makeAsteroid(streams, 'rock', n, 3000 * n, -900 * n, 4 + (n % 9), 0.4, { iron: 1 });
      rock.heading = (n * 7919) % TURN;
      const { solid, radius } = rockShape(rock);
      const cover = { ...rock, cells: rock.rows, radius };
      const end = (k: number): Cell => ({ x: rock.x + Math.cos(k) * 20 * CELL, y: rock.y + Math.sin(k) * 20 * CELL });
      const from = end(n),
        to = end(n + 2 + (n % 5) * 0.4);
      const met = meets(cover, from, to);
      // The same thing the slow way, in steps of a hundredth of a cell.
      const long = Math.hypot(to.x - from.x, to.y - from.y);
      let slow = Infinity;
      const cos = Math.cos((rock.heading / TURN) * 2 * Math.PI),
        sin = Math.sin((rock.heading / TURN) * 2 * Math.PI);
      for (let d = 0; d <= long && slow === Infinity; d += CELL / 100) {
        const dx = from.x + ((to.x - from.x) * d) / long - rock.x,
          dy = from.y + ((to.y - from.y) * d) / long - rock.y;
        if (solid(Math.floor((rock.pivot.x + dx * cos + dy * sin) / CELL), Math.floor((rock.pivot.y - dx * sin + dy * cos) / CELL))) slow = d;
      }
      if (met) {
        hits++;
        expect(Math.abs(met.far - slow)).toBeLessThan(CELL / 20);
        expect(solid(met.x, met.y)).toBe(true);
        const middle = toWorld(rock, rock.pivot, { x: (met.x + 0.5) * CELL, y: (met.y + 0.5) * CELL });
        expect(Math.hypot(middle.x - met.at.x, middle.y - met.at.y)).toBeLessThan(CELL);
      } else {
        misses++;
        // It may at most have brushed a corner.
        expect(slow).toBe(Infinity);
      }
    }
    expect(hits).toBeGreaterThan(15);
    expect(misses).toBeGreaterThan(5);
  });
});

describe('rock between two ships', () => {
  for (const gun of [CANNON, BEAM]) {
    it(`keeps a ${gun.type} from reaching the module behind it, until the rock is mined away`, () => {
      const { scene, state, a, b } = duel(armed(gun));
      const rock = slab(scene, 17, Y, 5, 41);
      // Nobody flies around it here.
      for (const t of a.parts.filter((p) => p.type === 'thruster')) t.on = false;
      a.stance = 'attack';
      const part = scene.part(a, gun.type);
      const whole = strength(b),
        { fired } = structuredClone(state.ledger),
        rows = [...rock.rows];
      scene.until(() => scene.module(a, part).status.blockers.some((x) => x.code === 'rockInWay'), 200);
      const why = scene.module(a, part).status.blockers.find((x) => x.code === 'rockInWay')!;
      expect(why).toEqual({ code: 'rockInWay', rock: rock.id });
      expect(explain(why).label).toBe('Rock in the way');
      scene.run(200);
      // No shot, no steel and no harm to anyone, the rock included.
      expect(state.shots).toEqual([]);
      expect(state.ledger.fired).toEqual(fired);
      expect(strength(b)).toBe(whole);
      expect(rock.rows).toEqual(rows);
      // Away from the line it changes nothing.
      for (let x = 0; x < 5; x++) cut(state, rock, rockCell(x, 3), a);
      scene.run(60);
      expect(strength(b)).toBe(whole);
      // Drilled through where the shots go, it does.
      const muzzle = partCentre(a, part),
        aim = partCentre(b, scene.part(b, 'plating'));
      for (let met; (met = firstOnLine(state.rocks, muzzle, aim)); ) cut(state, met.rock!, rockCell(met.x, met.y), a);
      scene.until(() => state.shots.some((s) => s.result === 'hit'), 300);
      expect(strength(b)).toBeLessThan(whole);
      scene.check();
    });
  }

  it('lets a shot through a hole one cell high, and not beside it', () => {
    const { scene } = duel(armed(BEAM));
    const rock = slab(scene, 17, Y, 5, 21);
    const row = 10;
    const line = (y: number): [Cell, Cell] => [
      { x: 0, y: rock.y - rock.pivot.y + y * CELL },
      { x: 34 * CELL, y: rock.y - rock.pivot.y + y * CELL },
    ];
    const cover = () => ({ ...rock, cells: rock.rows, radius: rockShape(rock).radius });
    expect(meets(cover(), ...line(row + 0.5))).not.toBeNull();
    // Leaving the edges on both sides keeps the rock in one piece.
    rock.rows = rock.rows.map((r, y) => (y === row ? '.'.repeat(r.length) : r));
    rock.revision++;
    expect(meets(cover(), ...line(row + 0.5))).toBeNull();
    expect(meets(cover(), ...line(row - 0.1))).toMatchObject({ x: 0, y: row - 1 });
    expect(meets(cover(), ...line(row + 1.1))).toMatchObject({ x: 0, y: row + 1 });
  });

  it('stops a shell in flight when it drifts into its way, and only the rock is named', () => {
    const { scene, state, a, b } = duel(armed(CANNON), { far: 40 });
    scene.ok(attack(a, b, 'plating'));
    scene.until(() => state.shots.some((s) => s.result === 'flying'), 400);
    const [shot] = state.shots;
    const whole = strength(b);
    const rock = slab(scene, 26, Y, 3, 13);
    const before = inventory(state);
    scene.until(() => shot.result !== 'flying', 20);
    expect(shot.result).toBe('blocked');
    expect(shot.lands).toBe(state.tick);
    // On the near face of the rock, before the ship it was meant for.
    expect(Math.abs(shot.x - (rock.x - rock.pivot.x))).toBeLessThan(CELL / 2);
    expect(strength(b)).toBe(whole);
    expect(inventory(state)).toEqual(before);
    for (const seat of [0, 1]) {
      const seen = scene.view(seat).shots[shot.id];
      expect(seen).toMatchObject({ result: 'blocked', rock: rock.id, to: { x: shot.x, y: shot.y }, lands: shot.lands });
      expect(seen.module).toBeUndefined();
      expect(seen.ship).toBeUndefined();
    }
    // Whoever was shot at still knows about it.
    expect(Object.values(scene.view(1).feed).some((n) => n.code === 'attacked')).toBe(true);
  });

  it('stops a beam as well when nobody on board can have seen the rock yet', () => {
    const { scene, state, a, b } = duel(armed(BEAM));
    scene.ok(attack(a, b, 'plating'));
    const beam = scene.part(a, 'beam');
    scene.until(() => state.shots.some((s) => s.result === 'hit'), 400);
    const whole = () => strength(b);
    // Ships look around on even ticks, so a rock that turns up now is news to the gunner.
    scene.until(() => beam.timer === 1 && state.tick % 2 === 0 && beam.energy >= 25, 600);
    const had = whole();
    const rock = slab(scene, 17, Y, 3, 13);
    step(state);
    const shot = state.shots.find((s) => s.fired === state.tick)!;
    expect(shot).toMatchObject({ result: 'blocked', rock: rock.id });
    expect(whole()).toBe(had);
    // The other seats only hear about rocks that they see themselves.
    state.corps[1].finds = [];
    expect(scene.view(1).shots[shot.id].rock).toBeUndefined();
    scene.check();
  });

  it('works the same for a wreck, which ships bump into as well', () => {
    const { scene, state, a, b } = duel(armed(BEAM));
    slab(scene, 17, Y, 3, 41, 'wreck');
    for (const t of a.parts.filter((p) => p.type === 'thruster')) t.on = false;
    a.stance = 'attack';
    const whole = strength(b);
    scene.run(200);
    expect(state.shots).toEqual([]);
    expect(strength(b)).toBe(whole);
  });

  it('sends a ship with an attack order round to where its guns have a clear line', () => {
    const { scene, state, a, b } = duel(armed(CANNON));
    const rock = slab(scene, 17, Y, 9, 15);
    scene.ok(attack(a, b, 'plating'));
    const target = scene.part(b, 'plating');
    const whole = strength(b);
    scene.until(() => state.shots.some((s) => s.result === 'hit'), 900);
    expect(strength(b)).toBeLessThan(whole);
    expect(a.route[0]).toMatchObject({ kind: 'attack', aim: target.id });
    // From the gun, which turns all the way round and fires as soon as it sees past the corner.
    const { from, x, y } = state.shots.find((s) => s.result === 'hit')!;
    expect(meets({ ...rock, cells: rock.rows, radius: rockShape(rock).radius }, from, { x, y })).toBeNull();
    scene.run(50);
  });

  it('makes gunners without an order pick whoever is not behind it', () => {
    const { scene, state, a, b } = duel(armed(BEAM));
    slab(scene, 14, Y, 3, 9);
    // Somebody farther away, but in the open.
    const c = scene.ship(PLAIN, { seat: 1 });
    Object.assign(c, { x: 24 * CELL, y: (Y + 22) * CELL, stance: 'hold' });
    b.x = 26 * CELL;
    for (const t of a.parts.filter((p) => p.type === 'thruster')) t.on = false;
    a.stance = 'attack';
    scene.until(() => state.shots.some((s) => s.result === 'hit'), 400);
    expect(a.target!.hull).toBe(c.id);
  });

  it('comes out the same with and without saving while shells fly', () => {
    const run = (every: number) => {
      const { scene, state: first, a, b } = duel(armed(CANNON));
      slab(scene, 17, Y, 9, 15);
      scene.ok(attack(a, b, 'plating'));
      let state = first,
        blocked = 0;
      for (let i = 0; i < 900; i++) {
        // A rock that wanders across the line stops a shell now and then.
        if (i % 60 === 30) state.rocks[0].vy = i % 120 === 30 ? 9000 : -9000;
        if (every && i % every === 0) state = JSON.parse(JSON.stringify(state)) as State;
        step(state);
        blocked += state.shots.filter((s) => s.result === 'blocked' && s.lands === state.tick).length;
      }
      return { hash: hashOf(state), blocked, steel: state.ledger.fired[g('steel')] };
    };
    const straight = run(0);
    expect(run(7)).toEqual(straight);
    expect(straight.steel).toBeGreaterThan(3);
  });
});
