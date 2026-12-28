import { describe, expect, it } from 'vitest';
import { PRICES, CELL, GOODS, STARTER, addStock, bomOf, coreBill, coreOf, inspect, materialsFor, stockInReach, type Good, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { queueOf } from '../../src/games/belt-foundry/core/building';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { hullsOf } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { GUARD } from '../../src/games/belt-foundry/core/rivals/first/guard';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/first/growth';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { SHIPS } from './flight-lab';
import { renew } from '../../src/games/belt-foundry/ui/plan';
import { Scene, UNARMED as FIRST, at, g } from './scene';

const project = { bom: {} as never, prices: PRICES };
const billOf = (list: readonly Placed[]) => list.reduce((sum, m) => addStock(sum, bomOf(m.type, project)), {} as Stock);
const names = (list: readonly Placed[], core = coreOf(list)) => core?.map((i) => list[i].type).filter((t) => t !== 'corridor');
const halls = (cells: [number, number][]) => cells.map(([x, y]) => at('corridor', x, y));
const units = (s: Stock) => Object.values(s).reduce((a, b) => a + b, 0);

/** The first ship with more storage rooms, far from anything else, and nothing aboard. */
/** As it is built today. */
const UNARMED = { ...FIRST, modules: renew(FIRST.modules) };
const YARD = [...FIRST.modules, ...GROWTH.find((s) => s.name === 'more storage')!.modules];
function yard(cargo: Stock) {
  const scene = new Scene();
  const near = scene.ship(YARD);
  Object.assign(near, { x: 0, y: 330 * CELL, heading: 0, collect: false });
  scene.give(near, cargo);
  return { scene, state: scene.state, near };
}
const order = (near: Hull, modules: readonly Placed[], far = 34) => ({
  type: 'buildShip' as const, near: near.id, x: near.x + far * CELL, y: near.y, heading: 0, blueprint: { name: 'New', modules: [...modules] },
});
const lay = (scene: Scene, near: Hull, modules: readonly Placed[] = UNARMED.modules, far?: number) => {
  scene.ok(order(near, modules, far));
  return hullsOf(scene.state, 0).at(-1)!;
};
const core = coreBill(UNARMED.modules, project);
const full = billOf(UNARMED.modules);
const less = (a: Stock, b: Stock) => addStock(addStock({}, a), b, -1);

describe('the core of a ship', () => {
  it('is one of each room that a ship cannot work without, and the corridors between them', () => {
    for (const list of [STARTER.modules, UNARMED.modules, GUARD.modules, SHIPS.large.modules, SHIPS['large and small'].modules]) {
      const picked = coreOf(list)!;
      expect(names(list)!.map((t) => (/hruster/.test(t) ? 'thruster' : t))).toEqual(['command', 'airlock', 'quarters', 'reactor', 'thruster']);
      expect(new Set(picked).size).toBe(picked.length);
      // It works on its own, and it hangs together at every step on the way there.
      const alone = picked.map((i) => list[i]);
      expect(inspect(alone).operational).toBe(true);
      for (let n = 1; n <= alone.length; n++) expect(inspect(alone.slice(0, n)).issues.map((i) => i.code)).not.toContain('detached');
      // Bots of its own can always go out once they move in.
      const until = alone.slice(0, alone.findIndex((m) => m.type === 'quarters') + 1);
      expect(inspect(until).issues.map((i) => i.code)).not.toContain('noAccess');
      expect(until.some((m) => m.type === 'airlock')).toBe(true);
    }
  });
  it('takes the cheapest thruster there is, and none for a station', () => {
    expect(names(SHIPS['large and small'].modules)).toContain('thruster');
    expect(names(SHIPS.large.modules)).toContain('largeThruster');
    expect(names(UNARMED.modules.filter((m) => m.type !== 'thruster'))).toEqual(['command', 'airlock', 'quarters', 'reactor']);
  });
  it('costs less than the whole ship', () => {
    expect(coreBill(STARTER.modules, project)).toMatchObject({ steel: 76, wire: 26, wafer: 4, polymer: 8, coolant: 6, motor: 4, control: 6 });
    expect(billOf(STARTER.modules)).toMatchObject({ steel: 146, wire: 44 });
    for (const good of GOODS) expect(core[good] ?? 0).toBeLessThanOrEqual(full[good] ?? 0);
  });
  it('does not exist without corridors that join it', () => {
    const rooms = [at('command', 0, 0), at('airlock', 2, 0), at('quarters', 0, 2), at('reactor', 3, 2), at('thruster', -2, 0, 2)];
    expect(coreOf(rooms)).toBeNull();
    expect(coreOf([])).toBeNull();
    for (const t of ['command', 'airlock', 'quarters', 'reactor']) expect(coreOf(UNARMED.modules.filter((m) => m.type !== t))).toBeNull();
    // Two halves with a hallway each.
    const two = [...UNARMED.modules.filter((m) => m.type !== 'reactor'), ...halls([[20, 0]]), at('reactor', 21, 0)];
    expect(coreOf(two)).toBeNull();
  });
  it('prefers what stands already', () => {
    const list = [...UNARMED.modules, at('airlock', -6, 0, 2)];
    const second = list.length - 1;
    const first = list.findIndex((m) => m.type === 'airlock');
    expect(coreOf(list, new Set([second]))).toContain(second);
    expect(coreOf(list, new Set([first]))).toContain(first);
  });
});

describe('laying down a new ship', () => {
  it('needs exactly the core in reach, not the whole ship', () => {
    const { scene, state, near } = yard(core);
    const before = state.hulls.length;
    for (const good of Object.keys(core) as Good[]) {
      const one = yard({ ...core, [good]: core[good]! - 1 });
      expect([good, one.scene.do(order(one.near, UNARMED.modules))]).toEqual([good, { ok: false, code: 'coreShort' }]);
      expect(one.state.hulls).toHaveLength(before);
    }
    lay(scene, near);
    expect(state.hulls).toHaveLength(before + 1);
    scene.check();
  });
  it('says when corridors do not join the core', () => {
    const { scene, near } = yard(full);
    // The reactor stands behind the storage room, where no corridor leads.
    const cut = [...UNARMED.modules.filter((m) => m.type !== 'reactor'), at('reactor', -2, 3)];
    expect(inspect(cut).buildable).toBe(true);
    expect(scene.do(order(near, cut))).toEqual({ ok: false, code: 'coreApart' });
  });
  it('counts own ships beside it and the depot when they are in reach, buys nothing, and counts nothing else', () => {
    const { scene, state, near } = yard(less(core, { steel: 40 }));
    const helper = scene.ship(UNARMED.modules, { dy: 0 });
    Object.assign(helper, { x: near.x - 200 * CELL, y: near.y, collect: false });
    scene.give(helper, { steel: 40 });
    expect(scene.do(order(near, UNARMED.modules))).toEqual({ ok: false, code: 'coreShort' });
    helper.x = near.x - 30 * CELL;
    const { cash } = state.accounts[0];
    lay(scene, near);
    expect(state.accounts[0].cash).toBe(cash);

    const far = yard(less(core, { steel: 40 }));
    far.state.accounts[0].stock[0][g('steel')] += 40;
    far.state.ledger.start[g('steel')] += 40;
    far.state.ledger.stations[0].start[g('steel')] += 40;
    expect(far.scene.do(order(far.near, UNARMED.modules))).toEqual({ ok: false, code: 'coreShort' });
    const [depot] = far.state.world.stations;
    Object.assign(far.near, { x: depot.x + depot.radius + 20 * CELL, y: depot.y });
    const before = far.scene.view().me.owned.steel!;
    lay(far.scene, far.near);
    // Held where it lies, half here and half there, and not free any more anywhere.
    const view = far.scene.view();
    expect(view.me.depot.stations[0].held.steel).toBe(40);
    expect(before - (view.me.owned.steel ?? 0)).toBe(core.steel);
  });
  it('shows the phone the same goods in reach as the match counts', () => {
    const { scene, near } = yard(addStock({ steel: 10, motor: 3 }, core));
    expect(stockInReach(scene.view(), near.id)).toEqual(addStock({ steel: 10, motor: 3 }, core));
    lay(scene, near);
    expect(stockInReach(scene.view(), near.id)).toEqual({ steel: 10, motor: 3 });
  });
});

describe('the core of a ship that is laid down', () => {
  it('is held once: a second ship needs its own', () => {
    const { scene, near } = yard(addStock(addStock({}, core), core));
    lay(scene, near);
    lay(scene, near, UNARMED.modules, -34);
    expect(scene.do({ ...order(near, UNARMED.modules), y: near.y + 34 * CELL, x: near.x })).toEqual({ ok: false, code: 'coreShort' });
    const once = yard(addStock({ steel: 20 }, core));
    lay(once.scene, once.near);
    expect(once.scene.do(order(once.near, UNARMED.modules, -34))).toEqual({ ok: false, code: 'coreShort' });
  });
  it('cannot be sent away, thrown out, or built into something else', () => {
    const { scene, near } = yard(core);
    const other = scene.ship(UNARMED.modules, { dy: 0 });
    Object.assign(other, { x: near.x, y: near.y - 30 * CELL, collect: false });
    lay(scene, near);
    expect(scene.do({ type: 'transfer', from: near.id, to: other.id, goods: { steel: 4 } })).toEqual({ ok: false, code: 'reserved' });
    expect(scene.do({ type: 'jettison', ship: near.id, goods: { steel: 4 } })).toEqual({ ok: false, code: 'reserved' });
    // A plan of the first ship waits instead of taking it.
    expect(scene.add(near, at('plating', -1, -3))).toMatchObject({ ok: true });
    expect(near.ghosts).toHaveLength(1);
    // What comes on top is free to use.
    scene.give(near, { steel: 4 });
    scene.run(10);
    expect(near.ghosts).toHaveLength(0);
  });
  it('is free again once the new ship is cancelled, with nothing lost', () => {
    const { scene, state, near } = yard(full);
    const fresh = lay(scene, near);
    scene.until(() => fresh.parts.length >= 3, 2000);
    scene.ok({ type: 'cancelRefit', ship: fresh.id });
    expect(scene.view().ships[near.id]).toMatchObject({ cargo: { held: {} } });
    scene.run(200);
    expect(problems(state)).toEqual([]);
  });
  it('is built first, room by room, and then the ship is ready', () => {
    const { scene, state, near } = yard(full);
    const fresh = lay(scene, near);
    const wanted = new Set(coreOf(fresh.ghosts)!.map((i) => fresh.ghosts[i].id));
    let most = 0;
    while (fresh.foundation) {
      step(state);
      // Nothing beyond the core before the ship is ready.
      expect(fresh.parts.every((p) => wanted.has(p.id)) || !fresh.foundation).toBe(true);
      expect(fresh.ghosts.filter((h) => !wanted.has(h.id) && units(h.made as never))).toEqual([]);
      most = Math.max(most, fresh.ghosts.filter((h) => h.made.some(Boolean)).length);
      if (fresh.foundation) expect(fresh.parts.length).toBeLessThan(wanted.size);
      expect(state.tick).toBeLessThan(6000);
    }
    // Four bots with a load each may have four rooms begun, never the whole ship.
    expect(most).toBeLessThanOrEqual(4);
    expect(fresh.parts.map((p) => p.id).sort()).toEqual([...wanted].sort());
    expect(inspect(fresh.parts).operational).toBe(true);
    scene.until(() => !fresh.ghosts.length, 6000);
    expect(fresh.parts).toHaveLength(UNARMED.modules.length);
  });
  it('flies with only its core when the rest is not there, and the rest follows when goods arrive', () => {
    const { scene, near } = yard(core);
    const fresh = lay(scene, near);
    scene.until(() => !fresh.foundation, 6000);
    const waiting = fresh.ghosts.length;
    expect(waiting).toBeGreaterThan(3);
    expect(scene.own(fresh).activity).not.toBe('foundation');
    scene.run(300);
    expect(fresh.ghosts).toHaveLength(waiting);
    scene.give(near, less(full, core));
    scene.until(() => !fresh.ghosts.length, 6000);
    expect(fresh.parts).toHaveLength(UNARMED.modules.length);
  });
  it('two at once both get finished', () => {
    const { scene, near } = yard(addStock(addStock({}, core), core));
    const a = lay(scene, near);
    const b = lay(scene, near, UNARMED.modules, -34);
    scene.until(() => !a.foundation && !b.foundation, 9000);
    expect(units(scene.own(near).cargo.stock)).toBe(0);
  });
});

describe('a whole launch with nothing to spare', () => {
  // The mother ship has exactly the core, a cannon of its own is planned that wants the same steel, and the rest of
  // what the company owns lies on a ship that is too far away.
  const setting = (cargo: Stock) => {
    const made = yard({});
    const { scene, near } = made;
    const far = scene.ship(YARD);
    Object.assign(far, { x: near.x - 260 * CELL, y: near.y, collect: false });
    scene.give(far, addStock({ steel: 60 }, full));
    expect(scene.add(near, at('cannon', -1, -5, 3))).toMatchObject({ ok: true });
    scene.give(near, cargo);
    return { ...made, far };
  };
  const plain = (state: State) => JSON.stringify(state);

  it('is refused for one missing unit, and nothing changes', () => {
    for (const good of Object.keys(core) as Good[]) {
      const { scene, state, near } = setting({ ...core, [good]: core[good]! - 1 });
      const before = plain(state);
      expect(scene.do(order(near, UNARMED.modules))).toEqual({ ok: false, code: 'coreShort' });
      expect(plain(state)).toBe(before);
      // The table on the phone names the same unit. It is owned, so it only has to be brought.
      const rows = materialsFor(scene.view(), near.id, core).filter((r) => r.available < r.needed);
      expect(rows).toEqual([expect.objectContaining({ good, available: core[good]! - 1, missing: 0, bring: 1 })]);
    }
  });
  it('sets the exact stock aside once, and brings the core to its end before anything else, also from a save', () => {
    const { scene, state, near, far } = setting(core);
    const cash = state.accounts[0].cash;
    const [cannon] = near.ghosts;
    const fresh = lay(scene, near);
    expect(state.accounts[0].cash).toBe(cash);
    expect(stockInReach(scene.view(), near.id)).toEqual({});
    const refused = plain(state);
    expect(scene.do(order(near, UNARMED.modules, -34))).toEqual({ ok: false, code: 'coreShort' });
    expect(plain(state)).toBe(refused);

    // The phone knows which rooms are the core, that nothing is missing for them, and what the others still take.
    const wanted = new Set(coreOf(fresh.ghosts)!.map((i) => fresh.ghosts[i].id));
    const { ghosts } = scene.own(fresh);
    expect(Object.keys(ghosts).filter((k) => ghosts[+k].core).map(Number).sort()).toEqual([...wanted].sort());
    for (const k of wanted) expect(ghosts[k].core).toEqual(ghosts[k].wanting);

    // Saved in the middle of a delivery and taken up again, it goes on the same.
    scene.until(() => fresh.parts.length > 2 && state.corps[0].bots.some((b) => b.n && b.job?.task === 'build'), 3000);
    const carried = Object.values(scene.own(fresh).ghosts).filter((h) => h.core && units(h.incoming));
    expect(carried.length).toBeGreaterThan(0);
    for (const h of carried) expect(addStock(addStock({}, h.incoming), h.core!)).toEqual(h.wanting);
    const saved = JSON.parse(JSON.stringify(state)) as State;
    for (let i = 0; i < 6000 && saved.hulls.find((h) => h.id === fresh.id)!.foundation; i++) {
      step(saved);
      step(state);
      const mine = saved.hulls.find((h) => h.id === near.id)!;
      expect(mine.ghosts.map((h) => [h.id, units(h.made as never)])).toEqual([[cannon.id, 0]]);
    }
    expect(hashOf(saved)).toBe(hashOf(state));
    expect(fresh.foundation).toBeFalsy();
    expect(fresh.parts.map((p) => p.id).sort()).toEqual([...wanted].sort());
    expect(problems(saved)).toEqual([]);
    // Every unit went into the core. The cannon and the other rooms follow when the far ship comes close to both.
    expect(units(scene.own(near).cargo.stock)).toBe(0);
    scene.give(far, bomOf('cannon', project));
    Object.assign(far, { x: near.x + 17 * CELL, y: near.y + 30 * CELL });
    scene.until(() => !near.ghosts.length && !fresh.ghosts.length, 9000);
    scene.check();
  });
  it('shows what builders can reach on the sheet of the new ship', () => {
    const { scene, near } = yard(addStock({ steel: 10 }, core));
    const fresh = lay(scene, near);
    expect(fresh.parts).toHaveLength(0);
    expect(stockInReach(scene.view(), fresh.id)).toEqual({ steel: 10 });
  });
});

describe('building onto a ship', () => {
  it('goes outwards from what stands and brings all of a room before the next one', () => {
    const scene = new Scene();
    const hull = scene.ship(UNARMED.modules, { dy: 60 });
    // A hall with a radar at the far end. The plan names the far end first.
    const hall = [-3, -4, -5, -6].map((y) => at('corridor', -5, y)).reverse();
    scene.refit(hull, (now) => [...now, { ...at('radar', -4, -6), id: null }, ...hall.map((h) => ({ ...h, id: null }))]);
    expect(queueOf(hull).map((h) => h.type + h.y)).toEqual(['corridor-3', 'corridor-4', 'corridor-5', 'corridor-6', 'radar-6']);
  });
  it('puts a room back once each time it is shot away', () => {
    const scene = new Scene();
    const hull = scene.ship(UNARMED.modules);
    scene.give(hull, { steel: 60 });
    const id = scene.part(hull, 'plating').id;
    for (let i = 0; i < 4; i++) {
      hurt(scene.state, hull, hull.parts.find((p) => p.id === id)!, 1e6, { x: hull.x, y: hull.y });
      expect(hull.parts.some((p) => p.id === id)).toBe(false);
      expect(hull.ghosts.map((h) => h.id)).toEqual([id]);
      scene.until(() => hull.parts.some((p) => p.id === id), 2000);
      expect(hull.ghosts).toEqual([]);
    }
  });
  it('finishes the room that can be finished, and leaves the others alone', () => {
    const scene = new Scene();
    const near = scene.ship(UNARMED.modules);
    Object.assign(near, { x: 0, y: 330 * CELL, collect: false });
    const store = scene.ship(UNARMED.modules, { dy: 0 });
    Object.assign(store, { x: near.x + 30 * CELL, y: near.y, collect: false });
    // Two of the three rooms could be begun with this, but only the radar can be finished.
    const radar = bomOf('radar', project);
    scene.give(store, addStock({ steel: 3 }, radar));
    const hall = [-3, -4, -5].map((y) => at('corridor', -5, y));
    scene.give(near, { steel: 6 });
    expect(scene.add(near, ...hall)).toMatchObject({ ok: true });
    scene.run(10);
    expect(near.ghosts).toEqual([]);
    expect(scene.add(near, at('reactor', -4, -5), at('radar', -6, -5))).toMatchObject({ ok: true });
    const [reactor, dish] = near.ghosts;
    scene.until(() => !near.ghosts.includes(dish), 1500);
    // Once somebody brings the last of what the radar needs, the 3 spare steel may go on to the reactor.
    expect(units(reactor.made as never)).toBeLessThanOrEqual(3);
  });
});

describe('saves', () => {
  const both = () => {
    const { scene, near } = yard(addStock(addStock({ steel: 30 }, core), core));
    lay(scene, near);
    lay(scene, near, UNARMED.modules, -34);
    return scene.state;
  };
  it('go on the same in the middle of building, however often', () => {
    const straight = both();
    let saved = JSON.parse(JSON.stringify(straight)) as State;
    for (let i = 0; i < 1500; i++) {
      if (i % 7 === 0) saved = JSON.parse(JSON.stringify(saved)) as State;
      step(straight);
      step(saved);
      if (i % 50 === 0) expect([i, hashOf(saved)]).toEqual([i, hashOf(straight)]);
    }
    expect(hashOf(saved)).toBe(hashOf(straight));
    expect(problems(saved)).toEqual([]);
  });
  it('of ships that were begun under the old rule are finished with what is there, and nothing is taken back', () => {
    // A ship laid down without its core paid for, and with goods in rooms that are not part of the core.
    const { scene, state, near } = yard(full);
    const fresh = lay(scene, near);
    const drill = fresh.ghosts.find((h) => h.type === 'drill')!;
    drill.made[g('steel')] = 3;
    state.ledger.start[g('steel')] += 3;
    scene.strip(near);
    scene.give(near, addStock({ steel: 10 }, bomOf('command', project)));
    // What there is goes into the first rooms of the core, one after the other. It does not hang.
    scene.until(() => fresh.parts.length >= 5, 2000);
    expect(drill.made[g('steel')]).toBe(3);
    scene.strip(near);
    scene.give(near, full);
    scene.until(() => !fresh.ghosts.length, 9000);
    expect(problems(state)).toEqual([]);
  });
  it('of ships that never had a joined core are finished too', () => {
    const { scene, state, near } = yard(full);
    const fresh = lay(scene, near);
    // As laid out before every room needed a corridor.
    const reactor = fresh.ghosts.find((h) => h.type === 'reactor')!;
    Object.assign(reactor, { x: -2, y: 3 });
    expect(coreOf(fresh.ghosts)).toBeNull();
    scene.until(() => !fresh.foundation, 9000);
    expect(perform(state, 0, { type: 'cancelRefit', ship: fresh.id }).ok || !fresh.ghosts.length).toBe(true);
  });
});
