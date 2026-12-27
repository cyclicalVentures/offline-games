import { describe, expect, it } from 'vitest';
import { CELL, MODULES, RECIPES, TICK_RATE, distance, inspect, type MadeGood, type Placed } from '../../src/games/belt-foundry/shared';
import { FLIGHT, HANDLE } from '../../src/games/belt-foundry/core/rules';
import { loadOf } from '../../src/games/belt-foundry/core/hull';
import { crewOf } from '../../src/games/belt-foundry/core/staff';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { FLYING, HANDLING, ORE, botsLine, capacityOf, capacityPanel, cargoIn, fewBots, lowPower, meters, powerLine, thrustOf } from '../../src/games/belt-foundry/ui/capacity';
import { Scene, at, UNARMED } from './scene';

/** A corridor with rooms on both sides: as many fabricators and quarters as asked for, enough storage and power. */
function factory(fabs: number, quarters: number, type: 'fab1' | 'fab2' = 'fab1'): Placed[] {
  const { w } = MODULES[type];
  const rooms = [at('command', 0, -2), at('reactor', 2, -2), at('smallStorage', 0, 1), at('quarters', 3, 1), at('corridor', -1, 0), at('airlock', -1, 1, 2), at('thruster', -3, 0, 2)];
  for (let i = 0; i < fabs; i++) rooms.push(at(type, (i % 2 ? 6 : 4) + (i >> 1) * w, i % 2 ? 1 : -2, i % 2 ? 2 : 0));
  let x = 6 + Math.ceil(fabs / 2) * w;
  rooms.push(at('smallStorage', x, -2), at('smallStorage', x, 1));
  for (let i = 1; i < quarters; i++) rooms.push(at('quarters', (x += i % 2 ? 3 : 0), i % 2 ? -2 : 1));
  rooms.push(at('reactor', (x += 3), -2));
  return [...rooms, ...Array.from({ length: x + 2 }, (_, i) => at('corridor', i, 0))];
}
/** Runs for a while. Gives back energy a second and how many bots were busy with something else than a post. */
function watch(scene: Scene, hull: Hull, ticks: number) {
  const before = scene.state.ledger.energyUsed;
  let carrying = 0;
  for (let i = 0; i < ticks; i++) {
    scene.run(1);
    carrying += crewOf(scene.state, hull).filter((b) => b.job && b.job.task !== 'operate').length / ticks;
  }
  const others = scene.state.hulls.length - 1;
  return { carrying, power: ((scene.state.ledger.energyUsed - before) * TICK_RATE) / ticks - others * MODULES.command.energy!.use };
}
const near = (guess: number, real: number) => {
  expect(guess / real).toBeGreaterThan(0.75);
  expect(guess / real).toBeLessThan(1.35);
};

describe('bots and power of a design', () => {
  it('match the catalogue for the first ship', () => {
    const c = capacityOf(UNARMED.modules);
    expect(c).toMatchObject({ bots: 10, output: 90, stored: { reactors: 1500, rooms: 900 }, shields: [] });
    expect(c.each).toMatchObject({ work: { posts: 2, power: 3 }, mining: { posts: 4, power: 18 }, flying: { posts: 2, power: 43 } });
    expect(c.each.fight).toBeUndefined();
    expect(c.advised.power).toBe(43);
    expect([fewBots(c), lowPower(c)]).toEqual([false, false]);
    expect(botsLine(c)).toBe(`10 bots · about ${c.advised.bots} advised`);
    expect(powerLine(c)).toBe('Makes 90/s · about 43/s advised');
  });

  it('use the numbers of the simulation', () => {
    expect(HANDLING).toBe((2 * HANDLE) / TICK_RATE);
    expect(FLYING).toBe(FLIGHT / CELL);
    const shares = [1, 2, 3].flatMap((seed) =>
      new Scene({ seed, empty: false }).state.rocks.map(({ rows }) => {
        const cells = rows.join('').replaceAll('.', '');
        return cells.replace(/[^a-z]/g, '').length / cells.length;
      }),
    );
    expect(shares.sort((a, b) => a - b)[shares.length >> 1]).toBeCloseTo(ORE, 1);
  });

  it('count guns at their real rate of fire, and leave shields out because nobody can know', () => {
    const armed = (...more: Placed[]) => capacityOf([...UNARMED.modules, ...more]);
    expect(armed(at('cannon', 0, 9), at('heavyBeam', 0, 11)).each.fight!.power).toBe(Math.round(3 + 5 / 2 + 110 / 3));
    const shielded = armed(at('shield', 0, 9), at('heavyShield', 0, 11), at('shield', 1, 9));
    expect(shielded.each.fight).toMatchObject({ posts: 5, power: 3 });
    expect(shielded.advised.power).toBe(43);
    expect(shielded.shields).toEqual([4.5]);
    expect(shielded.stored.rooms).toBe(900 + 600 + 1800 + 600);
    expect(capacityPanel([...UNARMED.modules, at('shield', 0, 9)])).toContain('take 4.5 energy for each damage');
  });

  it.each([
    [2, 2, 'fab1', 'wire'],
    [4, 3, 'fab1', 'wire'],
    [2, 2, 'fab2', 'truss'],
    [4, 3, 'fab2', 'control'],
  ] as const)('come close to a real factory: %i fabricators, %i quarters, %s, %s', (fabs, quarters, type, good) => {
    const design = factory(fabs, quarters, type);
    expect(inspect(design).issues).toEqual([]);
    const c = capacityOf(design, new Map(design.flatMap((p, i) => (p.type === type ? [[i, good] as const] : []))));
    expect(fewBots(c)).toBe(false);
    const scene = new Scene();
    const { inputs, seconds } = RECIPES[good as MadeGood];
    const batches = Math.ceil(fabs * (37 / seconds + 2));
    const hull = scene.ship(design, { cargo: Object.fromEntries(Object.entries(inputs).map(([g, n]) => [g, n! * batches])) });
    for (const part of hull.parts) if (part.fab) scene.ok({ type: 'setRecipe', ship: hull.id, module: part.id, good, limit: null });
    scene.run(150);
    const real = watch(scene, hull, 220);
    near(c.each.work!.carrying, real.carrying);
    // The upper limit: between two batches a fabricator looks around for a moment.
    expect(real.power).toBeLessThanOrEqual(c.each.work!.power + 1);
    expect(real.power).toBeGreaterThan(c.each.work!.power * 0.85);
  });

  it('come close to a ship that mines, and rather advise a bot or two too many', () => {
    const c = capacityOf(UNARMED.modules);
    let carrying = 0,
      power = 0;
    const maps = [2, 5, 8, 11];
    for (const seed of maps) {
      const scene = new Scene({ seed, empty: false });
      const hull = scene.hull();
      scene.ok({ type: 'setCollect', ship: hull.id, on: true });
      const [rock] = scene.state.rocks.map((r) => ({ id: r.id, far: distance(r.x, r.y, hull.x, hull.y) })).sort((a, b) => a.far - b.far);
      scene.ok({ type: 'mine', ship: hull.id, rock: rock.id, queue: false });
      scene.until(() => hull.parts.some((p) => p.dig));
      scene.run(100);
      const real = watch(scene, hull, 600);
      carrying += real.carrying / maps.length;
      power += real.power / maps.length;
    }
    // Now and then it moves up to what is left of the rock. That took the thrusters 5 a second on three of these maps.
    expect(Math.abs(power - c.each.mining!.power)).toBeLessThan(6);
    // One rock is not like another: the guess is one and a half times to twice what bots needed.
    expect(c.each.mining!.carrying).toBeGreaterThan(carrying);
    expect(c.each.mining!.carrying - carrying).toBeLessThan(2.5);
  });

  it('come close to a ship on a long way', () => {
    const c = capacityOf(UNARMED.modules);
    const scene = new Scene();
    const hull = scene.hull();
    scene.ok({ type: 'move', ship: hull.id, x: hull.x - 500 * CELL, y: hull.y, heading: null, queue: false });
    // While it speeds up. Later it turns round to brake, which takes less.
    scene.until(() => Math.abs(hull.vx) > 5 * CELL, 300);
    const real = watch(scene, hull, 100);
    expect(hull.route.length).toBe(1);
    expect(Math.abs(real.power - c.each.flying!.power)).toBeLessThan(3);
  });

  it('say so when a ship has fewer than advised, and only as advice', () => {
    const design = factory(8, 1);
    const c = capacityOf(design);
    expect(c.bots).toBe(10);
    expect(fewBots(c)).toBe(true);
    expect(meters(c, thrustOf(design))).toMatch(/class="line low">.*10 · \d+<span class="word"> advised/s);
    const text = capacityPanel(design);
    expect(text).toContain('With fewer bots the ship still works');
    expect(text).toContain('You can build with less.');
    const weak = capacityOf([...UNARMED.modules, ...Array.from({ length: 8 }, (_, i) => at('fab1', 20 + 2 * i, 20))]);
    expect(weak.advised.power).toBe(3 + 8 * 12 + 40);
    expect(lowPower(weak)).toBe(true);
  });

  it('name rooms that bots cannot get to apart from the count', () => {
    expect(capacityPanel(UNARMED.modules)).not.toContain('cannot get to');
    expect(capacityPanel([...UNARMED.modules, at('radar', 20, 0)])).toContain('Bots cannot get to: Radar.');
  });

  it('tell what a batch takes when the recipe is known', () => {
    expect(capacityPanel(UNARMED.modules)).not.toContain('Each batch');
    const text = capacityPanel([...UNARMED.modules, at('fab2', 20, 20)], new Map([[UNARMED.modules.length, 'steel']]));
    expect(text).toContain('Steel in Fabricator II: 108 energy over 6 s');
  });

  it('do not fall over on an empty grid', () => {
    expect(capacityOf([]).advised).toEqual({ bots: 0, power: 0 });
    expect(meters(capacityOf([]), thrustOf([]))).not.toContain('NaN');
    expect(capacityPanel([])).not.toContain('NaN');
  });
});

describe('Thrust to weight', () => {
  const start = UNARMED.modules;
  const mass = (list: readonly Placed[]) => list.reduce((n, m) => n + MODULES[m.type].mass, 0);
  it('is the push of the thrusters divided by the mass, each way', () => {
    const { main, side } = MODULES.thruster.thrust!;
    // Two that push ahead, one that pushes to the left, one that brakes. Each also angles a little every other way.
    const list = [at('command', 0, 0), at('thruster', -2, 0, 2), at('thruster', -2, 1, 2), at('thruster', 0, 2, 1), at('thruster', 2, 0, 0)];
    const t = thrustOf(list);
    expect(t.mass).toBe(mass(list));
    expect(t.ahead).toBeCloseTo((2 * main + 2 * side) / t.mass, 1);
    expect(t.astern).toBeCloseTo((main + 3 * side) / t.mass, 1);
    expect(t.left).toBeCloseTo((main + 3 * side) / t.mass, 1);
    expect(t.right).toBeCloseTo((4 * side) / t.mass, 1);
  });
  it('is what the match flies by, empty and loaded', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    for (const goods of [{}, { iron: 100 }, { iron: 80 }]) {
      scene.give(hull, goods);
      const own = scene.own(hull);
      const modules = Object.values(own.modules);
      const cargo = cargoIn(modules, own.handling.mass);
      expect(cargo).toBe(loadOf(hull));
      const t = thrustOf(modules, cargo);
      const { ahead, astern, left, right } = own.handling;
      for (const [push, flown] of [[t.ahead, ahead], [t.astern, astern], [t.left, left], [t.right, right]]) expect(push * CELL).toBeCloseTo(flown, 6);
      expect(t.mass).toBeCloseTo(own.handling.mass, 6);
    }
  });
  it('follows every change and never says a number that is not there', () => {
    const before = thrustOf(start).ahead;
    const back = at('thruster', -20, 0, 2);
    expect(thrustOf([...start, back]).ahead).toBeGreaterThan(before);
    // The same one turned round pushes the other way and is only weight ahead, apart from the little it can angle.
    const turned = thrustOf([...start, { ...back, rot: 0 }]);
    expect(turned.ahead).toBeLessThan(thrustOf([...start, back]).ahead);
    expect(turned.astern).toBeGreaterThan(thrustOf(start).astern);
    expect(thrustOf([...start, at('plating', -20, 0)]).ahead).toBeLessThan(before);
    expect(thrustOf(start, 200).ahead).toBeLessThan(before);
    expect(thrustOf(start.filter((m) => m.type !== 'thruster'))).toMatchObject({ ahead: 0, astern: 0, left: 0, right: 0 });
    expect(thrustOf([])).toEqual({ ahead: 0, astern: 0, left: 0, right: 0, mass: 0 });
  });
  it('is on the line and in full on the page, with the cargo only where there is some', () => {
    expect(meters(capacityOf(start), thrustOf(start))).toContain('Thrust/weight </span>' + thrustOf(start).ahead.toFixed(1));
    const empty = capacityPanel(start);
    expect(empty).toContain('ahead without cargo');
    expect(empty).not.toContain('<dt>Now</dt>');
    const loaded = capacityPanel(start, undefined, 200);
    expect(loaded).toContain('with 200 units aboard');
    expect(loaded).toContain(thrustOf(start, 200).ahead.toFixed(1) + ' ahead with what is aboard now');
  });
});
describe('A battery room in the advice', () => {
  it('counts as an amount, never as energy each second, and as more to carry', () => {
    const list = [...UNARMED.modules, at('batteryRoom', 8, 8)];
    const [a, b] = [capacityOf(UNARMED.modules), capacityOf(list)];
    expect(b.output).toBe(a.output);
    expect(b.advised.power).toBe(a.advised.power);
    expect(b.stored.batteries).toBe(MODULES.batteryRoom.battery!.store);
    expect(b.each.work!.posts).toBe(a.each.work!.posts);
    expect(b.advised.bots).toBeGreaterThanOrEqual(a.advised.bots);
    expect(capacityPanel(list)).toContain('of it in battery rooms');
    expect(capacityPanel(UNARMED.modules)).not.toContain('battery rooms');
  });
});
