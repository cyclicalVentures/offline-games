import { describe, expect, it } from 'vitest';
import {
  PRICES,
  CELL,
  GOOD_INFO,
  MODULES,
  PACKET,
  addStock,
  bomOf,
  boxOf,
  inspect,
  type Good,
  type ModuleDef,
  type ModuleType,
  type Placed,
  type Rot,
  type Stock,
} from '../../src/games/belt-foundry/shared';
import { thrustOf } from '../../src/games/belt-foundry/ui/capacity';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { hullsOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { step } from '../../src/games/belt-foundry/core/step';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/first/growth';
import { crewOf } from '../../src/games/belt-foundry/core/staff';
import type { Hull, Part, State } from '../../src/games/belt-foundry/core/state';
import { renew } from '../../src/games/belt-foundry/ui/plan';
import { SHIPS } from './flight-lab';
import { FIRST_UNARMED } from './unarmed';
import { Scene, UNARMED, at } from './scene';

const SIZES = ['thruster', 'mediumThruster', 'largeThruster'] as const;
const def = (t: ModuleType) => MODULES[t] as ModuleDef;
const worth = (t: ModuleType) => Object.entries(def(t).bom).reduce((sum, [good, n]) => sum + GOOD_INFO[good as Good].reference * n!, 0);
const sizes = SIZES.map((t) => {
  const { w, h, mass, thrust, energy, clear } = def(t);
  return { type: t, main: thrust!.main, side: thrust!.side, cells: w * h, across: h, clear: clear!, mass, use: energy!.use, value: worth(t) };
});
type Of = (s: (typeof sizes)[number]) => number;
const [small, medium, large] = sizes;
const rising = (of: Of) => expect(of(small) < of(medium) && of(medium) < of(large)).toBe(true);
const falling = (of: Of) => rising((s) => -of(s));

describe('three sizes of thruster', () => {
  it('leave the small one as it was in every match so far, but for a smaller store and no push aside', () => {
    expect(def('thruster')).toMatchObject({
      w: 2, h: 1, bom: { steel: 8, wire: 6 }, mass: 6, integrity: 130, clear: 2, energy: { store: 225, use: 20 }, thrust: { main: 130 },
    });
  });
  it('push more the bigger they are, also for the room they take and the edge they need', () => {
    rising((s) => s.main);
    rising((s) => s.main / s.cells);
    rising((s) => s.main / s.across);
    // Counting the free cells behind them as well.
    rising((s) => s.main / (s.cells + s.clear * s.across));
  });
  it('weigh, cost and use more the bigger they are, also for the room they take', () => {
    for (const of of [(s) => s.mass, (s) => s.value, (s) => s.use] as Of[]) {
      rising(of);
      rising((s) => of(s) / s.cells);
    }
  });
  it('push less for the same money and the same energy, and never to the side', () => {
    falling((s) => s.main / s.value);
    falling((s) => s.main / s.use);
    for (const { side } of sizes) expect(side).toBe(0);
  });
  it('need 2, 3 and 4 free cells behind the nozzle', () => {
    expect(sizes.map((s) => s.clear)).toEqual([2, 3, 4]);
  });
});

describe('the room behind a thruster', () => {
  const turns = SIZES.flatMap((type) => ([0, 1, 2, 3] as Rot[]).map((rot) => ({ type, rot })));
  it.each(turns)('is as wide as the nozzle and ends where it should: $type turned $rot', ({ type, rot }) => {
    const it_ = at(type, 0, 0, rot);
    const box = boxOf(it_);
    const { clear } = def(type);
    const far = 6;
    for (let x = -far; x < box.w + far; x++)
      for (let y = -far; y < box.h + far; y++) {
        const inside = x >= 0 && y >= 0 && x < box.w && y < box.h;
        if (inside) continue;
        const beside = rot % 2 ? x >= 0 && x < box.w : y >= 0 && y < box.h;
        const behind = [x - box.w + 1, y - box.h + 1, -x, -y][rot];
        const shut = beside && behind >= 1 && behind <= clear!;
        const list = [it_, at('plating', x, y)];
        expect([x, y, thrustOf(list).ahead + thrustOf(list).astern + thrustOf(list).left + thrustOf(list).right === 0]).toEqual([x, y, shut]);
        expect([x, y, inspect(list).issues.some((i) => i.code === 'blockedFront' && i.at === 0)]).toEqual([x, y, shut]);
      }
  });
  it.each(['medium', 'large'])('blocked means no push and no energy used, and the ship says so: %s', (kind) => {
    const scene = new Scene();
    const { modules } = SHIPS[kind];
    const big = modules.find((m) => /medium|large/.test(m.type))!;
    const { clear } = def(big.type);
    // Something at the far end of the room that has to be free. No plan can be made like that, only an old ship can be.
    const hull = scene.ship([...modules, at('plating', big.x - clear!, big.y)], { dy: 60 });
    const part = scene.part(hull, big.type);
    expect(scene.module(hull, part).status.blockers).toContainEqual({ code: 'choked', clear });
    const [x, y, energy] = [hull.x, hull.y, part.energy];
    scene.do({ type: 'move', ship: hull.id, x: x + 60 * CELL, y, heading: null, queue: false });
    scene.run(100);
    expect([hull.x, hull.y, part.energy, part.push]).toEqual([x, y, energy, 0]);
  });
  it('is kept free by every change to a ship', () => {
    const scene = new Scene();
    const hull = scene.ship(SHIPS.medium.modules, { dy: 60 });
    const { x, y } = scene.part(hull, 'mediumThruster');
    scene.give(hull, { steel: 60 });
    expect(scene.add(hull, at('plating', x, y - 1), at('plating', x - 1, y - 1), at('plating', x - 1, y))).toMatchObject({ ok: false, layout: 'blockedFront' });
    expect(scene.add(hull, at('plating', x, y - 1))).toMatchObject({ ok: true });
  });
});

/** Sends a ship far away and tells what its biggest thruster did. */
function away(kind: string, cells: number) {
  const scene = new Scene();
  const { state } = scene;
  const hull = scene.ship(SHIPS[kind].modules);
  Object.assign(hull, { x: -cells * 0.5 * CELL, y: 300 * CELL, collect: false });
  const part = hull.parts.find((p) => /medium|large/.test(p.type)) ?? scene.part(hull, 'thruster');
  const go = () => scene.ok({ type: 'move', ship: hull.id, x: cells * 0.5 * CELL, y: 300 * CELL, heading: null, queue: false });
  return { scene, state, hull, part, go };
}
function flown(kind: string, seconds: number) {
  const { scene, state, hull, part, go } = away(kind, 600);
  go();
  let together = 0,
    brought = 0,
    used = 0;
  const first = part.energy;
  for (let i = 0; i < seconds * 10; i++) {
    const { energy } = part;
    step(state);
    const coming = crewOf(state, hull).filter(({ job }) => job?.task === 'energy' && typeof job.to === 'object' && 'part' in job.to && job.to.part === part.id).length;
    together = Math.max(together, coming);
    // A bot leaves a whole packet, and in the same tick a little may be used.
    const packets = Math.ceil(Math.max(0, part.energy - energy) / PACKET);
    brought += packets;
    used += packets * PACKET + energy - part.energy;
  }
  scene.check();
  return { hull, part, first, together, brought, used };
}

describe('the energy of a thruster', () => {
  it('comes by bot, packet by packet, and more bots carry at once for a big one', () => {
    const runs = ['starter', 'medium', 'large'].map((kind) => flown(kind, 40));
    for (const { part, first, brought, used } of runs) {
      expect(brought).toBeGreaterThan(0);
      expect(part.energy).toBe(first + brought * PACKET - used);
      expect(used).toBeLessThanOrEqual(def(part.type).energy!.use * 40 + 1);
    }
    expect(runs[0].together).toBeLessThanOrEqual(3);
    expect(runs[2].together).toBeGreaterThan(3);
    expect(runs[2].used).toBeGreaterThan(runs[1].used);
    expect(runs[1].used).toBeGreaterThan(runs[0].used);
  });
  it.each(['medium', 'large'])('runs out when nobody brings any, and then the ship only drifts: %s', (kind) => {
    const { scene, hull, part, go } = away(kind, 900);
    const full = part.energy;
    for (const p of hull.parts) if (p.type === 'reactor') scene.drain(p), (p.on = false);
    go();
    // At full push its store lasts this long, and not shorter.
    const { use } = def(part.type).energy!;
    const ticks = scene.until(() => part.energy === 0 || !hull.route.length, 1500);
    expect(part.energy).toBe(0);
    expect(ticks).toBeGreaterThanOrEqual(Math.floor((full / use) * 10) - 1);
    const speed = Math.hypot(hull.vx, hull.vy);
    scene.run(20);
    expect(part.push).toBe(0);
    expect(Math.hypot(hull.vx, hull.vy)).toBeLessThan(speed);
  });
});

/** The first ship with one more storage room and lots of steel, and a plan beside it that has no small thruster. */
function laid(modules: readonly Placed[]) {
  const scene = new Scene();
  const near = scene.ship([...UNARMED.modules, ...GROWTH.find((s) => s.name === 'more storage')!.modules]);
  Object.assign(near, { x: 0, y: 330 * CELL, heading: 0, collect: false });
  scene.give(near, modules.reduce((sum, m) => addStock(sum, bomOf(m.type, { bom: {} as never, prices: PRICES })), { steel: 40 } as Stock));
  expect(perform(scene.state, 0, { type: 'buildShip', near: near.id, x: 38 * CELL, y: 330 * CELL, heading: 0, blueprint: { name: 'New', modules: [...modules] } })).toMatchObject({ ok: true });
  return { scene, state: scene.state, fresh: hullsOf(scene.state, 0).at(-1)! };
}

describe('building with bigger thrusters', () => {
  // The first ship with its small thrusters swapped for one bigger one.
  const swapped = (type: ModuleType, x: number) => renew([...SHIPS.medium.modules.filter((m) => m.type !== 'mediumThruster'), at(type, x, -1, 2)]);
  it.each([
    { type: 'mediumThruster', x: -8 },
    { type: 'largeThruster', x: -9 },
  ] as const)('a new ship is ready once its only thruster stands, and then it flies: $type', ({ type, x: place }) => {
    const modules = swapped(type, place);
    expect(inspect(modules).operational).toBe(true);
    const { scene, state, fresh } = laid(modules);
    const stands = () => fresh.parts.some((p) => def(p.type).thrust);
    for (let i = 0; i < 9000 && fresh.foundation; i++) {
      step(state);
      if (!fresh.foundation) expect(stands()).toBe(true);
    }
    expect(fresh.foundation).toBe(false);
    scene.until(() => !fresh.ghosts.length, 9000);
    expect(fresh.parts).toHaveLength(modules.length);
    const { x } = fresh;
    scene.ok({ type: 'move', ship: fresh.id, x: x + 60 * CELL, y: fresh.y, heading: null, queue: false });
    scene.until(() => !fresh.route.length, 1200);
    expect(Math.abs(fresh.x - x - 60 * CELL)).toBeLessThan(CELL);
  });
  it('bots put a medium one where small ones stood', () => {
    const scene = new Scene();
    const hull = scene.ship(FIRST_UNARMED.modules, { dy: 60 });
    scene.give(hull, def('mediumThruster').bom);
    const keep = SHIPS.medium.modules;
    const same = (a: Placed, b: Placed) => a.type === b.type && a.x === b.x && a.y === b.y && a.rot === b.rot;
    expect(
      scene.refit(hull, (now) => [
        ...now.filter((m) => keep.some((k) => same(k, m))),
        ...keep.filter((k) => !now.some((m) => same(k, m))).map((k) => ({ ...k, id: null })),
      ]),
    ).toMatchObject({ ok: true });
    scene.until(() => !hull.ghosts.length && !hull.parts.some((p) => p.leaving), 6000);
    expect(hull.parts.filter((p) => def(p.type).thrust).map((p) => p.type)).toEqual(['mediumThruster']);
    expect(planOf(hull).choked).toEqual([]);
  });
});

describe('a match with every size of thruster', () => {
  const start = () => {
    const scene = new Scene({ players: 2 });
    const kinds = ['medium', 'large', 'large and small', 'two medium'];
    kinds.forEach((kind, i) => scene.ship(SHIPS[kind].modules, { seat: i % 2, dy: 60 + 45 * Math.floor(i / 2), cargo: { iron: 40 } }));
    for (const hull of scene.state.hulls)
      for (const [x, y] of [[60, 20], [-30, 50]])
        perform(scene.state, hull.owner, { type: 'move', ship: hull.id, x: hull.x + x * CELL, y: hull.y + y * CELL, heading: null, queue: !!hull.route.length });
    return scene.state;
  };
  it('goes on the same however often it is saved', () => {
    const straight = start();
    let saved = JSON.parse(JSON.stringify(straight)) as State;
    const mostPush = new Map<number, number>();
    const big = (s: State) => s.hulls.flatMap((h: Hull) => h.parts).filter((p: Part) => /medium|large/.test(p.type));
    for (let i = 0; i < 1200; i++) {
      if (i % 7 === 0) saved = JSON.parse(JSON.stringify(saved)) as State;
      step(straight);
      step(saved);
      for (const p of big(straight)) mostPush.set(p.id, Math.max(mostPush.get(p.id) ?? 0, Math.abs(p.push)));
      if (i % 50 === 0) expect([i, hashOf(saved)]).toEqual([i, hashOf(straight)]);
    }
    expect(hashOf(saved)).toBe(hashOf(straight));
    expect(problems(saved)).toEqual([]);
    expect(big(straight)).toHaveLength(5);
    for (const p of big(straight)) expect(mostPush.get(p.id)).toBeGreaterThan(0);
  });
});
