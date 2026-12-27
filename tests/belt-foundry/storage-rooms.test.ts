import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { GOODS, MODULES, OLD_ROOMS, RECIPES, buildableIn, goodsIn, inspect, isOld, stackSize, strangersIn, type Good, type ModuleDef, type ModuleType, type Placed } from '../../src/games/belt-foundry/shared';
import { hashOf, inventory, problems } from '../../src/games/belt-foundry/core/audit';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { cargoOf, partCentre } from '../../src/games/belt-foundry/core/hull';
import { lineAt } from '../../src/games/belt-foundry/core/storing';
import { step } from '../../src/games/belt-foundry/core/step';
import type { State } from '../../src/games/belt-foundry/core/state';
import { SCHEMA } from '../../src/games/belt-foundry/core/match';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { layOver, renew, validate, type Piece } from '../../src/games/belt-foundry/ui/plan';
import { Scene, at, g } from './scene';

vi.setConfig({ testTimeout: 60_000 });
const NEW = ['smallStorage', 'largeStorage', 'denseStorage'] as const;
const def = (type: ModuleType) => MODULES[type] as ModuleDef;
const hall = (from: number, to: number, y = 0) => Array.from({ length: to - from + 1 }, (_, i) => at('corridor', from + i, y));

describe('storage rooms of both games', () => {
  it('are the 2 by 2, the 4 by 2 and the one with a lift, and the 3 by 2 is no longer offered', () => {
    for (const mode of ['warp', 'colony'] as const) {
      const rooms = buildableIn(mode).filter((t) => def(t).storage);
      expect(rooms).toEqual([...NEW]);
      expect(strangersIn(mode, NEW.map((type) => ({ type })))).toEqual([]);
      // Nothing goes into them that the game does not know.
      for (const type of NEW) for (const good of Object.keys(def(type).bom)) expect(goodsIn(mode), `${type} ${mode}`).toContain(good as Good);
    }
    expect(NEW.map((t) => [def(t).w, def(t).h])).toEqual([[2, 2], [4, 2], [4, 2]]);
    expect(isOld('storage')).toBe(true);
  });

  it('cost and hold as much for their size as the old one did', () => {
    const { storage, smallStorage, largeStorage, denseStorage } = MODULES;
    const per = ({ bom, storage: s, w, h }: ModuleDef) => [bom.steel! / s!.slots, s!.slots / (w * h), s!.size];
    for (const type of [smallStorage, largeStorage]) expect(per(type)).toEqual(per(storage));
    // Two small ones never weigh less or stand more than a large one.
    expect(2 * smallStorage.mass).toBeGreaterThanOrEqual(largeStorage.mass);
    expect(largeStorage.integrity).toBeLessThan(2 * smallStorage.integrity);
    // Much in little space costs parts of machines, and energy for every ride.
    expect(denseStorage.storage!.slots / largeStorage.storage!.slots).toBe(2.5);
    for (const good of ['motor', 'control', 'wire'] as const) expect(denseStorage.bom[good]).toBeGreaterThan(0);
    expect(denseStorage.storage!.lift!.energy).toBeGreaterThan(0);
  });

  it('can be built in a warp race, and the old one cannot', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    scene.give(hull, { steel: 60, motor: 6, control: 4, wire: 6 });
    const refused = scene.add(hull, at('corridor', -5, 3), at('storage', -4, 3));
    expect(refused).toMatchObject({ ok: false, code: 'badLayout', layout: 'oldRoom' });
    expect(scene.add(hull, at('corridor', -5, 3), at('corridor', -5, 4), at('denseStorage', -4, 3))).toMatchObject({ ok: true });
    scene.until(() => scene.part(hull, 'denseStorage'), 1500);
    scene.check();
  });

  it('give every good of a warp race stacks of 20', () => {
    for (const good of goodsIn('warp')) expect(stackSize(good), good).toBe(20);
    expect(GOODS.filter((good) => stackSize(good) !== 20)).toEqual(['water', 'food']);
  });
});

describe('a warp race', () => {
  const SHIP = [...hall(-1, 10), at('airlock', 11, 0), at('command', 0, -2), at('quarters', 2, -2), at('quarters', 5, -2), at('reactor', 8, -2), at('denseStorage', 0, 1), at('smallStorage', 4, 1), at('fab1', 6, 1)];
  it('has a lift that bots wait for, one after the other', () => {
    const scene = new Scene();
    const hull = scene.ship(SHIP, { cargo: Object.fromEntries(Object.keys(RECIPES.steel.inputs).map((good) => [good, 100])) });
    const dense = scene.part(hull, 'denseStorage');
    scene.state.ledger.energyMade += 225 - dense.energy;
    dense.energy = 225;
    scene.ok({ type: 'setRecipe', ship: hull.id, module: scene.part(hull, 'fab1').id, good: 'steel', limit: null });
    let rides = 0,
      last = 0,
      most = 0;
    for (let i = 0; i < 900; i++) {
      step(scene.state);
      const line = lineAt(scene.state, scene.state.corps[0], dense);
      if (line && line.until !== last) {
        rides++;
        last = line.until;
      }
      most = Math.max(most, line?.waiting ?? 0);
    }
    scene.check();
    expect(rides).toBeGreaterThan(5);
    expect(most).toBeGreaterThan(0);
    expect(scene.module(hull, dense).energy!.stored).toBeLessThan(225);
    expect(scene.state.ledger.produced[g('steel')]).toBeGreaterThan(4);
  });

  it('knows a room that gets first what comes aboard', () => {
    const scene = new Scene();
    const hull = scene.ship(SHIP);
    const small = scene.part(hull, 'smallStorage');
    scene.ok({ type: 'setFirst', ship: hull.id, module: small.id, on: true });
    expect(scene.module(hull, small).storage!.first).toBe(true);
    expect(scene.do({ type: 'setFirst', ship: hull.id, module: scene.part(hull, 'fab1').id, on: true })).toMatchObject({ ok: false, code: 'wrongModule' });
    expect(scene.do({ type: 'setFirst', ship: hull.id, module: small.id, on: true }, 0)).toMatchObject({ ok: true });
    scene.ok({ type: 'setFirst', ship: hull.id, module: small.id, on: false });
    expect(scene.module(hull, small).storage!.first).toBeUndefined();
  });
});

describe('a match of 0.21.0', () => {
  /** As the version before saved it. Its rules had the number 30. */
  async function reopen(state: State, store = new MemoryStore(), rules = '10b.30') {
    await store.commit(state.match, {
      slot: { match: state.match, title: '', mode: 'solo', names: [], updated: 0, tick: state.tick, phase: 'playing', devices: [], rules },
      checkpoint: { state: JSON.stringify(state), tick: state.tick, after: 0, seats: state.corps.map(() => ({ last: 0, receipts: [] })), rules },
      journal: [],
    });
    return Authority.restore(store, state.match);
  }
  it('keeps its 3 by 2 rooms and all that is in them, through play, a hit, and another save', async () => {
    const scene = new Scene();
    const cargo = { iron: 240, copper: 100, steel: 140 };
    const hull = scene.ship([...hall(-1, 9), at('airlock', 10, 0), at('command', 0, -2), at('quarters', 2, -2), at('reactor', 5, -2), at('storage', 0, 1), at('storage', 3, 1), at('storage', 6, 1), at('plating', 9, 1)], { cargo });
    scene.run(20);
    const names = (state: State) => state.hulls.map((h) => h.parts.map((p) => `${p.id} ${p.type} ${p.x} ${p.y} ${p.rot}`));
    const { state } = await reopen(scene.state);
    expect(names(state)).toEqual(names(scene.state));
    expect(inventory(state)).toEqual(inventory(scene.state));
    const again = state.hulls.find((h) => h.id === hull.id)!;
    const rooms = again.parts.filter((p) => p.type === 'storage');
    expect(rooms).toHaveLength(3);
    expect(cargoOf(again)[g('iron')]).toBe(240);
    for (let i = 0; i < 100; i++) step(state);
    expect(problems(state)).toEqual([]);
    // Saved a second time, now by today's version.
    const store = new MemoryStore();
    const third = (await reopen(state, store, SCHEMA + '.31')).state;
    expect(hashOf(third)).toBe(hashOf(state));
    expect(names(third)).toEqual(names(state));
  });

  it('goes on from a real save after 33 minutes: a full room is hit, mended, shot away and built again', async () => {
    const saved = JSON.parse(gunzipSync(readFileSync(new URL('./saves/0.21.0.json.gz', import.meta.url))).toString()) as { rules: string; state: State };
    const stores = (state: State) => state.hulls.flatMap((h) => h.parts.filter((p) => p.type === 'storage').map((p) => ({ hull: h.id, id: p.id, x: p.x, y: p.y, rot: p.rot, store: p.store })));
    const before = stores(saved.state);
    expect(before).toHaveLength(6);
    const full = before.filter((p) => p.store!.every(Boolean));
    expect(full).toHaveLength(3);
    const { state } = await reopen(structuredClone(saved.state), new MemoryStore(), saved.rules);
    expect(stores(state)).toEqual(before);
    // Every unit is there, and nothing of the goods that came since.
    const kinds = saved.state.ledger.start.length;
    expect(kinds).toBeLessThan(GOODS.length);
    expect(inventory(state)).toEqual(inventory(saved.state).map((n, good) => (good < kinds ? n : 0)));
    const place = full[0];
    const hull = state.hulls.find((h) => h.id === place.hull)!;
    const room = () => hull.parts.find((p) => p.id === place.id);
    const go = (done: () => boolean, most: number) => {
      let n = 0;
      while (!done() && n++ < most) step(state);
      expect(done(), 'after ' + most / 10 + ' s').toBe(true);
      expect(problems(state)).toEqual([]);
    };
    const { hp } = room()!;
    hurt(state, hull, room()!, 40, partCentre(hull, room()!));
    expect(room()!.hp).toBeLessThan(hp);
    go(() => room()!.hp >= hp, 1500);
    hurt(state, hull, room()!, 9999, partCentre(hull, room()!));
    expect(room()).toBeUndefined();
    go(() => hull.parts.some((p) => p.type === 'storage' && p.x === place.x && p.y === place.y), 3000);
    const again = (await reopen(structuredClone(state), new MemoryStore(), SCHEMA + '.31')).state;
    expect(hashOf(again)).toBe(hashOf(state));
    expect(stores(again)).toEqual(stores(state));
  });

  it('can still move, repair, finish and take apart such a room', () => {
    const scene = new Scene();
    const hull = scene.ship([...hall(-1, 9), at('airlock', 10, 0), at('command', 0, -2), at('quarters', 2, -2), at('reactor', 5, -2), at('storage', 0, 1), at('storage', 3, 1)], { cargo: { steel: 100, iron: 60 } });
    const [first, second] = hull.parts.filter((p) => p.type === 'storage');
    const before = inventory(scene.state);
    // Moved with everything in it.
    expect(scene.refit(hull, (d) => d.map((m) => (m.id === second.id ? { ...m, x: 6 } : m)))).toMatchObject({ ok: true });
    scene.until(() => second.x === 6, 400);
    // A place where one was planned before, or stood until it was shot away.
    hull.ghosts.push({ id: scene.state.nextModule++, type: 'storage', x: 3, y: 1, rot: 0, made: before.map(() => 0), lost: true, priority: 'medium', fab: null, allow: null });
    expect(scene.refit(hull, (d) => [...d, { id: null, type: 'corridor', x: -2, y: 0, rot: 0 }])).toMatchObject({ ok: true });
    scene.until(() => hull.parts.filter((p) => p.type === 'storage').length === 3, 3000);
    // Taken apart it gives its steel and its goods back.
    expect(scene.refit(hull, (d) => d.filter((m) => m.id !== first.id))).toMatchObject({ ok: true });
    scene.until(() => !hull.parts.includes(first), 600);
    scene.run(200);
    expect(inventory(scene.state)).toEqual(before);
  });
});

describe('a saved design with a 3 by 2 room', () => {
  const issues = (design: readonly Placed[]) => inspect(design).issues.map((i) => i.code);
  const base = [...hall(-1, 6), at('airlock', 7, 0), at('command', 0, -2), at('quarters', 2, -2), at('reactor', 5, -2)];
  it('gets the 2 by 2 room, in the place that leaves the fewest faults', () => {
    const design = [...base, at('storage', 1, 1), at('thruster', -3, 0, 2)];
    const now = renew(design);
    expect(now.some((m) => m.type === 'storage')).toBe(false);
    expect(now.filter((m) => m.type === 'smallStorage')).toEqual([at('smallStorage', 1, 1)]);
    expect(now).toHaveLength(design.length);
    expect(validate(now, 'design').problem ?? '').toBe('');
  });
  it('stays in one piece: corridor holds what hung on the end of the old room', () => {
    // The plating touches nothing but the far end of the room.
    const design = [...base, at('storage', 1, 1), at('plating', 0, 2), at('plating', 4, 2)];
    expect(issues(design)).toEqual(['oldRoom']);
    const now = renew(design);
    expect(issues(now)).toEqual([]);
    expect(now.filter((m) => m.type === 'corridor')).toHaveLength(base.filter((m) => m.type === 'corridor').length + 2);
  });
  it('leaves an old room alone that already stands there', () => {
    const design = [...base, at('storage', 1, 1), at('plating', 0, 2), at('plating', 4, 2)];
    const ship = design.map((m, id): Piece => ({ ...m, id }));
    const plan = layOver(ship, renew(design));
    expect(plan.map((m) => m.id).sort((a, b) => a! - b!)).toEqual(ship.map((m) => m.id));
    expect(plan.find((m) => m.type === 'storage')).toEqual(ship.find((m) => m.type === 'storage'));
    expect(plan.filter((m) => m.type === 'smallStorage')).toEqual([]);
  });
  it('has nothing to do with rooms that only got another size', () => {
    expect(OLD_ROOMS.storage!.until).toBe(-1);
    expect(OLD_ROOMS.oldFab3!.until).toBe(24);
  });
});
