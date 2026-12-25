import { describe, expect, it } from 'vitest';
import {
  MODULES,
  STARTER,
  moduleId,
  ticks,
  units,
  type Command,
  type Stock,
} from '../../src/games/belt-foundry/shared';
import { indexOf, total } from '../../src/games/belt-foundry/core/bag';
import { cargoOf, partOf } from '../../src/games/belt-foundry/core/hull';
import { put, table, walk } from './table';

const top = moduleId(5, 0),
  bottom = moduleId(5, 3);
const connect = STARTER.modules.findIndex((m) => m.type === 'airlock' && m.rot === 1);
const bill = STARTER.modules.reduce((sum, m) => sum + units(MODULES[m.type].bom), 0);
/** Everything one more starter needs. */
const kit: Stock = {
  steel: 32,
  polymer: 5,
  coolant: 1,
  control: 8,
  motor: 7,
  wire: 3,
  exchanger: 1,
  battery: 4,
};

const beside = () => {
  const t = table();
  // Bottom airlock towards the depot, top one free for the new hull.
  Object.assign(t.hull(0), { x: 0, y: -22_000, heading: 0 });
  return t;
};

describe('refits', () => {
  it('use up exactly the listed parts and give all of them back when taken apart', () => {
    const t = beside();
    const before = t.ship(0).cargo.stock;
    t.order(0, { type: 'build', ship: 1, modules: [put('corridor', 6, 2), put('metalworks', 7, 2)] });
    t.until(() => partOf(t.hull(0), moduleId(7, 2))?.phase === 'built');
    const after = t.ship(0).cargo.stock;
    expect(before.steel! - (after.steel ?? 0)).toBe(3);
    expect(before.motor! - (after.motor ?? 0)).toBe(1);
    expect(before.control! - (after.control ?? 0)).toBe(1);
    t.order(0, { type: 'remove', ship: 1, modules: [moduleId(6, 2), moduleId(7, 2)] });
    t.until(() => !partOf(t.hull(0), moduleId(6, 2)));
    t.until(() => t.crew(0).every((w) => !w.job && !w.n));
    expect(t.ship(0).cargo.stock).toEqual(before);
  });

  it('cancel half way without losing or making a single part', () => {
    const t = beside();
    const before = t.ship(0).cargo.stock;
    t.order(0, { type: 'build', ship: 1, modules: [put('corridor', 6, 2), put('electronics', 7, 2)] });
    t.until(() => total(partOf(t.hull(0), moduleId(7, 2))?.made ?? []) > 0);
    t.order(0, { type: 'cancelBuild', ship: 1, modules: [moduleId(7, 2)] });
    t.until(() => !partOf(t.hull(0), moduleId(7, 2)));
    t.until(() => t.crew(0).every((w) => !w.job && !w.n));
    expect({ ...t.ship(0).cargo.stock, steel: t.ship(0).cargo.stock.steel! + 1 }).toEqual(before);
  });

  it('refuse layouts that overlap, float free, block a nozzle or split the ship', () => {
    const t = beside();
    const build = (...modules: ReturnType<typeof put>[]) => t.refuse(0, { type: 'build', ship: 1, modules });
    expect(build(put('armor', 1, 1))).toBe('badLayout');
    expect(build(put('armor', 20, 20))).toBe('badLayout');
    expect(build(put('armor', -1, 1))).toBe('badLayout');
    expect(t.refuse(0, { type: 'remove', ship: 1, modules: [moduleId(3, 2)] })).toBe('lastQuarters');
    expect(t.hull(0).parts).toHaveLength(STARTER.modules.length);
    const hull = t.spawn(
      0,
      { name: 'Dumbbell', modules: [...walk(0, 0, 4), put('smallHold', 0, 1), put('smallHold', 3, 1)] },
      0,
      60_000,
    );
    expect(t.refuse(0, { type: 'remove', ship: 2, modules: [moduleId(2, 0)] })).toBe('keepsHull');
    expect(hull.parts.every((p) => p.phase === 'built')).toBe(true);
  });

  it('take parts straight from the depot when the ship is close enough', () => {
    const t = beside();
    t.order(0, { type: 'jettison', ship: 1, stock: t.ship(0).cargo.stock });
    t.give(0, { steel: 3 });
    t.order(0, { type: 'build', ship: 1, modules: [put('smallHold', 6, 2, 0), put('corridor', 8, 2)] });
    t.run(ticks(20));
    // One steel is still missing, and the view says so.
    expect(t.ship(0).shortage).toEqual({ steel: 1 });
    t.give(0, { steel: 1 });
    t.until(() => t.hull(0).parts.every((p) => p.phase === 'built'));
    expect(t.stock(0, 'steel')).toBe(0);
  });

  it('reach plating on the outside from the nearest walkway', () => {
    const t = beside();
    t.order(0, { type: 'build', ship: 1, modules: [put('armor', 1, -1), put('armor', 1, -2)] });
    t.until(() => t.hull(0).parts.every((p) => p.phase === 'built'));
  });
});

describe('new hulls', () => {
  const start = (stock: Stock = kit) => {
    const t = beside();
    t.order(0, { type: 'jettison', ship: 1, stock: t.ship(0).cargo.stock });
    t.give(0, stock);
    const made = t.order(0, {
      type: 'buildShip',
      parent: 1,
      airlock: top,
      blueprint: { ...STARTER, name: 'Second' },
      connect,
    });
    expect(made).toEqual({ type: 'ship', ship: 2 });
    return t;
  };

  it('grow through paired airlocks from real parts, crew themselves and launch', () => {
    const t = start();
    expect(units(kit)).toBe(bill);
    expect(t.ship(0, 2).activity).toBe('underConstruction');
    let crossed = 0;
    t.until(() => {
      crossed += t.crew(0).filter((w) => w.home === t.hull(0).id && w.hull === t.hull(0, 2).id).length;
      return !t.hull(0, 2).building && t.hull(0, 2).parts.every((p) => p.phase === 'built');
    });
    expect(crossed).toBeGreaterThan(100);
    expect(units(t.view(0).me.depot.stock)).toBe(0);
    expect(t.crew(0)).toHaveLength(8);
    t.until(() => t.ship(0, 2).activity === 'docked' && hasPower(t));
    t.order(0, { type: 'move', moves: [{ ship: 2, x: 60_000, y: -60_000, heading: null }], queue: false });
    t.until(() => !t.hull(0, 2).route.length);
    expect(t.state.links).toEqual([]);
    for (const n of [1, 2]) {
      const hull = t.hull(0, n);
      expect(t.crew(0).filter((w) => w.hull === hull.id && w.home === hull.id)).toHaveLength(4);
    }
  });
  const hasPower = (t: ReturnType<typeof table>) =>
    t
      .hull(0, 2)
      .parts.filter((p) => p.type === 'cabin' || p.type === 'thruster')
      .every((p) => p.energy > 200);

  it('are never complete on purchase alone and wait for what is missing', () => {
    const t = start({ ...kit, wire: 1 });
    t.run(ticks(240));
    const ship = t.ship(0, 2);
    expect(ship.activity).toBe('underConstruction');
    expect(ship.shortage.wire).toBe(2);
    expect(t.refuse(0, { type: 'move', moves: [{ ship: 2, x: 0, y: 0, heading: null }], queue: false })).toBe(
      'unfinished',
    );
  });

  it('fall apart into loose cargo when dropped before the first airlock stands', () => {
    const t = start();
    t.until(() => t.hull(0, 2).parts.some((p) => total(p.made) > 0));
    t.order(0, { type: 'undock', ship: 1 });
    t.until(() => !t.state.links.length);
    t.run(ticks(20));
    expect(t.hull(0, 2)).toBeUndefined();
    expect(t.state.deposits.some((d) => d.kind === 'debris')).toBe(true);
  });

  /** Everything of ours that is aboard, in robots' hands or at the depot. */
  const owned = (t: ReturnType<typeof table>) => {
    const sum = t.state.accounts[0].stock.map((n, g) => n + cargoOf(t.hull(0))[g]);
    for (const w of t.crew(0)) if (w.n) sum[w.good!] += w.n;
    return sum;
  };
  const planned = (t: ReturnType<typeof table>) =>
    t
      .hull(0, 2)
      .parts.filter((p) => p.phase === 'planned')
      .map((p) => p.id);

  it('hang on their first airlock, so that one is cancelled last or with all the rest', () => {
    const t = start();
    const [lock, ...rest] = planned(t);
    expect(t.refuse(0, { type: 'cancelBuild', ship: 2, modules: [lock] })).toBe('docked');
    t.order(0, { type: 'cancelBuild', ship: 2, modules: rest });
    t.order(0, { type: 'cancelBuild', ship: 2, modules: [lock] });
    expect(t.hull(0, 2)).toBeUndefined();
    expect(t.state.links).toEqual([]);
    // The airlock beside it is free again.
    t.order(0, { type: 'buildShip', parent: 1, airlock: top, blueprint: STARTER, connect });
  });

  it.each([
    ['the hold next door', 0],
    ['the depot when that hold is full', 64],
  ])('hand back what they had when cancelled half way, to %s', (_, ice) => {
    const t = start({ steel: 2 });
    t.give(0, { ice }, t.hull(0));
    // Two of the three parts of an airlock, and nobody has anything left to do.
    t.until(() => total(t.hull(0, 2).parts[0].made) === 2 && t.crew(0).every((w) => !w.job));
    t.order(0, { type: 'cancelBuild', ship: 2, modules: planned(t) });
    t.until(() => !t.hull(0, 2));
    t.until(() => t.crew(0).every((w) => !w.job && !w.n));
    expect(cargoOf(t.hull(0))[indexOf.steel]).toBe(ice ? 0 : 2);
    expect(t.stock(0, 'steel')).toBe(ice ? 2 : 0);
    expect(t.state.links).toEqual([]);
  });

  it('can be given up altogether before they fly, and cost nothing but time', () => {
    const t = start();
    const before = owned(t);
    t.until(() => t.hull(0, 2).parts.filter((p) => p.phase === 'built').length > 9);
    const all = t.hull(0, 2).parts.map((p) => p.id);
    const [lock] = all;
    expect(t.refuse(0, { type: 'remove', ship: 2, modules: [lock] })).toBe('docked');
    t.order(0, { type: 'remove', ship: 2, modules: all });
    t.until(() => !t.hull(0, 2) && t.crew(0).every((w) => !w.job && !w.n));
    expect(owned(t)).toEqual(before);
    t.run(ticks(30));
    const { id } = t.hull(0);
    expect(t.crew(0).map((w) => [w.home, w.hull])).toEqual(Array(4).fill([id, id]));
  });

  it('come apart when the parent leaves before the last piece is back', () => {
    const t = start();
    t.until(() => t.hull(0, 2).parts.some((p) => total(p.made) > 0));
    t.order(0, { type: 'cancelBuild', ship: 2, modules: planned(t) });
    expect(t.hull(0, 2).parts.map((p) => p.phase)).toEqual(['removing']);
    t.order(0, { type: 'undock', ship: 1 });
    t.until(() => !t.state.links.length);
    expect(t.hull(0, 2)).toBeUndefined();
  });

  it('can be taken apart as a whole later too, but only from a ship beside them that stays', () => {
    const t = start();
    t.until(() => !t.hull(0, 2).building && t.hull(0, 2).parts.every((p) => p.phase === 'built'));
    const all = (ship: number): Command => ({
      type: 'remove',
      ship,
      modules: t.hull(0, ship).parts.map((p) => p.id),
    });
    const other = table({ state: structuredClone(t.state) });
    other.order(0, { type: 'undock', ship: 1 });
    other.until(() => !other.state.links.length);
    expect(other.refuse(0, all(2))).toBe('keepsHull');
    // One of the two has to stay, because someone has to do the work.
    t.order(0, all(2));
    expect(t.refuse(0, all(1))).toBe('keepsHull');
    t.until(() => !t.hull(0, 2), ticks(300));
    expect(t.hull(0).parts.every((p) => p.phase === 'built')).toBe(true);
  });

  it('cannot start where another hull is in the way', () => {
    const t = start();
    expect(t.refuse(0, { type: 'buildShip', parent: 1, airlock: top, blueprint: STARTER, connect })).toBe(
      'noAirlock',
    );
    expect(
      t.refuse(0, { type: 'buildShip', parent: 1, airlock: bottom, blueprint: STARTER, connect: 0 }),
    ).toBe('noAirlock');
  });
});

describe('the project', () => {
  /** A station with room for all three project modules. */
  const yard = {
    name: 'Yard',
    modules: [
      ...walk(0, 0, 13),
      put('reactor', 0, -1),
      put('reactor', 2, -1),
      put('cabin', 4, -1),
      put('largeHold', 6, -2),
      put('largeQuarters', 9, -2),
      put('airlock', 13, -1, 3),
    ],
  };
  const project = [put('warpCore', 0, 1), put('manifold', 3, 1), put('warpGnc', 7, 1)];

  it('wins the moment all three modules run on one hull, and never before', () => {
    const t = table();
    const hull = t.spawn(0, yard, 0, -24_000);
    const { bom } = t.state.project;
    for (const part of Object.values(bom)) t.give(0, part, hull);
    t.order(0, { type: 'build', ship: 2, modules: project });
    let all = 0;
    t.until(() => {
      const online = Object.values(t.view(1).corps[0].project).filter((p) => p.online).length;
      if (online === 3) all++;
      return t.state.result;
    }, 20_000);
    expect(all).toBe(1);
    expect(t.state.result).toEqual({ tick: t.state.tick, winners: [0], reason: 'project' });
    expect(cargoOf(hull)[indexOf.core]).toBe(0);
    const { tick } = t.state;
    t.run(5);
    expect(t.state.tick).toBe(tick);
    expect(t.refuse(0, { type: 'concede' })).toBe('over');
  });

  it('does not count modules spread over two hulls', () => {
    const t = table();
    const { bom } = t.state.project;
    const a = t.spawn(0, yard, 0, -24_000),
      b = t.spawn(0, yard, 0, 24_000);
    t.give(0, bom.warpCore, a);
    t.give(0, bom.manifold, a);
    t.give(0, bom.warpGnc, b);
    t.order(0, { type: 'build', ship: 2, modules: project.slice(0, 2) });
    t.order(0, { type: 'build', ship: 3, modules: project.slice(2) });
    t.until(
      () =>
        [a, b].every((h) =>
          h.parts.every((p) => p.phase === 'built' && (p.energy > 0 || !MODULES[p.type].energy)),
        ),
      12_000,
    );
    t.run(ticks(20));
    expect(t.state.result).toBeNull();
  });

  it('shares the win when two corporations finish in the same tick', () => {
    const t = table();
    for (const seat of [0, 1]) {
      const hull = t.spawn(
        seat,
        { ...yard, modules: [...yard.modules, ...project] },
        seat ? 60_000 : -60_000,
        80_000,
      );
      for (const part of hull.parts)
        if (project.some((m) => m.type === part.type)) {
          t.state.ledger.energyUsed += part.energy;
          part.energy = seat ? 0 : part.energy;
          if (!seat) t.state.ledger.energyUsed -= part.energy;
          part.on = false;
        }
    }
    t.run(20);
    expect(t.state.result).toBeNull();
    t.until(() => t.hull(1, 2).parts.length > 0);
    for (const seat of [0, 1])
      for (const part of t.hull(seat, 2).parts)
        if (project.some((m) => m.type === part.type)) {
          part.on = true;
          t.state.ledger.energyMade += 480 - part.energy;
          part.energy = 480;
        }
    t.run(1);
    expect(t.state.result!.winners).toEqual([0, 1]);
  });
});
