import { describe, expect, it, vi } from 'vitest';
import { STARTER, ticks, type Blueprint } from '../../src/games/belt-foundry/shared';
import { bag, indexOf, total } from '../../src/games/belt-foundry/core/bag';
import { spill } from '../../src/games/belt-foundry/core/debris';
import { cargoOf, partOf } from '../../src/games/belt-foundry/core/hull';
import { moduleId } from '../../src/games/belt-foundry/shared';
import { put, table, walk } from './table';

// These scenes play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

/** A small station: ore hold on the left, factory in the middle, goods hold on the right. */
const station = (y: number, extra: Blueprint['modules'] = []): Blueprint => ({
  name: 'Works',
  modules: [
    ...walk(y, 0, 9),
    put('smallHold', 0, y - 1),
    put('metalworks', 3, y - 2),
    put('smallHold', 8, y - 1),
    put('reactor', 5, y - 1),
    put('quarters', 1, y + 1),
    put('cabin', 4, y + 1),
    put('airlock', 9, y + 1, 1),
    ...extra,
  ],
});

describe('robots', () => {
  it('feed a factory, clear it and carry its energy, all on foot', () => {
    const t = table();
    const hull = t.spawn(0, station(5), 40_000, 40_000);
    t.give(0, { iron: 24, carbon: 8 }, hull);
    const works = moduleId(3, 3);
    t.order(0, { type: 'setRecipe', ship: 2, module: works, good: 'steel', limit: null });
    t.run(ticks(120));
    const { cargo, modules } = t.ship(0, 2);
    const made = (cargo.stock.steel ?? 0) + (modules[works].output!.steel ?? 0);
    expect(made + t.crew(0).reduce((sum, w) => sum + (w.good === indexOf.steel ? w.n : 0), 0)).toBe(24);
    expect(cargo.stock.iron ?? 0).toBe(0);
    expect(modules[works].status).toBe('noInput');
  });

  it('go around a factory, stop at a gap and carry on once it is closed', () => {
    const t = table();
    // Ore on the left can only reach the airlock on the right along the bottom walkway.
    const hull = t.spawn(0, station(5), 0, -24_000);
    t.give(0, { copper: 24 }, hull);
    const gap = moduleId(5, 5);
    t.order(0, { type: 'remove', ship: 2, modules: [gap] });
    t.until(() => !partOf(hull, gap));
    t.order(0, { type: 'transfer', ship: 2, with: 'depot', load: {}, unload: { copper: 24 } });
    t.run(ticks(20));
    expect(t.stock(0, 'copper')).toBe(0);
    expect(
      t
        .ship(0, 2)
        .work.filter((w) => w.task === 'transfer')
        .map((w) => w.blocked),
    ).toEqual(['unreachable']);
    t.order(0, { type: 'build', ship: 2, modules: [put('corridor', 5, 5)] });
    // The steel of the old floor is still on board.
    t.until(() => t.stock(0, 'copper') === 24);
    expect(partOf(hull, gap)?.phase).toBe('built');
  });

  it('carry more when the walk is shorter and slow down when they crowd one passage', () => {
    const haul = (length: number, crew: number) => {
      const t = table();
      const hull = t.spawn(
        0,
        {
          name: 'Hall',
          modules: [
            ...walk(0, 0, length),
            put('smallHold', 0, -1),
            put('reactor', 2, -1),
            put('airlock', length, 1, 1),
            ...Array.from({ length: crew }, (_, i) => put('quarters', i * 2, 1)),
          ],
        },
        0,
        -24_000,
      );
      t.give(0, { iron: 32 }, hull);
      t.order(0, { type: 'transfer', ship: 2, with: 'depot', load: {}, unload: { iron: 32 } });
      return t.until(() => t.stock(0, 'iron') === 32);
    };
    const [near, far, crowd] = [haul(6, 1), haul(18, 1), haul(18, 4)];
    expect(far).toBeGreaterThan(near * 1.3);
    expect(crowd).toBeLessThan(far);
    // Sixteen robots are not four times as fast as four in one corridor.
    expect(crowd).toBeGreaterThan(far / 4);
  });

  it('give back what they reserved when a transfer is cancelled, and finish what they hold', () => {
    const t = table();
    const hull = t.hull(0);
    Object.assign(hull, { x: 0, y: -22_000 });
    t.give(0, { copper: 20 });
    const made = t.order(0, { type: 'transfer', ship: 1, with: 'depot', load: { copper: 20 }, unload: {} });
    t.until(() => t.crew(0).some((w) => w.n > 0));
    const id = made!.type === 'transfer' ? made!.transfer : 0;
    const inHand = t.crew(0).reduce((sum, w) => sum + w.n, 0);
    t.order(0, { type: 'cancelTransfer', ship: 1, transfer: id });
    expect(t.view(0).me.depot.held).toEqual({});
    t.run(ticks(30));
    expect(t.ship(0).cargo.stock.copper).toBe(inHand);
    expect(t.stock(0, 'copper')).toBe(20 - inHand);
    expect(t.refuse(0, { type: 'cancelTransfer', ship: 1, transfer: id })).toBe('noTransfer');
  });

  it('stop at a full depot and keep every unit in one place', () => {
    const t = table();
    const hull = t.hull(0);
    Object.assign(hull, { x: 0, y: -22_000 });
    t.give(0, { ice: 170 });
    t.give(0, { copper: 20 }, hull);
    t.order(0, { type: 'transfer', ship: 1, with: 'depot', load: {}, unload: { copper: 20 } });
    t.run(ticks(40));
    expect(t.stock(0, 'copper')).toBe(10);
    expect(t.ship(0).cargo.stock.copper).toBe(10);
    expect(Object.values(t.ship(0).transfers)[0]).toMatchObject({
      unload: { copper: 10 },
      moved: 10,
      state: 'noRoom',
    });
  });

  it('stay with exactly one owner and one load when their ship leaves in a hurry', () => {
    const t = table();
    const hull = t.hull(0);
    Object.assign(hull, { x: 0, y: -22_000 });
    t.give(0, { copper: 40 });
    t.order(0, { type: 'transfer', ship: 1, with: 'depot', load: { copper: 24 }, unload: {} });
    t.until(() => t.crew(0).some((w) => w.atDepot && w.n > 0));
    // Thrown out of range by hand, which no order can do.
    Object.assign(hull, { x: 200_000, y: 0 });
    t.run(ticks(30));
    const outside = t.view(0).me.outside;
    expect(Object.keys(outside).length).toBeGreaterThan(0);
    expect(Object.values(outside).every((w) => w.stranded)).toBe(true);
    expect(t.crew(0)).toHaveLength(4);
    Object.assign(hull, { x: 0, y: -22_000 });
    t.until(() => t.crew(0).every((w) => w.hull === hull.id && !w.job));
    expect(t.ship(0).cargo.stock.copper).toBe(24);
    expect(t.stock(0, 'copper')).toBe(16);
  });

  it('come back aboard before the ship flies off', () => {
    const t = table();
    const hull = t.hull(0);
    Object.assign(hull, { x: 0, y: -22_000 });
    t.give(0, { copper: 40 });
    t.order(0, { type: 'transfer', ship: 1, with: 'depot', load: { copper: 40 }, unload: {} });
    t.until(() => t.crew(0).some((w) => w.out || w.atDepot));
    t.order(0, { type: 'move', moves: [{ ship: 1, x: 150_000, y: 0, heading: null }], queue: false });
    t.until(() => Math.abs(hull.vx) > 2000);
    expect(t.crew(0).every((w) => w.hull === hull.id)).toBe(true);
    t.until(() => !hull.route.length);
    expect(Object.values(t.ship(0).transfers)[0].state).toBe('waitingForReach');
  });

  it('serve urgent work first, then priority, and let old requests climb two steps at most', () => {
    const t = table();
    const hull = t.spawn(0, station(5), 40_000, 40_000);
    t.give(0, { iron: 8, carbon: 4 }, hull);
    const cabin = hull.parts.find((p) => p.type === 'cabin')!;
    const spent = cabin.energy - 30;
    cabin.energy = 30;
    t.state.ledger.energyUsed += spent;
    t.order(0, { type: 'setRecipe', ship: 2, module: moduleId(3, 3), good: 'steel', limit: null });
    t.order(0, { type: 'setTaskPriority', ship: 2, task: 'supply', priority: 9 });
    t.run(2);
    const [first] = t.ship(0, 2).work;
    expect(first).toMatchObject({ task: 'energy', urgent: true, to: { module: cabin.id } });
    t.order(0, { type: 'setTaskPriority', ship: 2, task: 'supply', priority: 1 });
    t.order(0, {
      type: 'setActive',
      ship: 2,
      module: hull.parts.find((p) => p.type === 'quarters')!.id,
      on: true,
    });
    for (const worker of t.crew(0)) if (worker.home === hull.id) worker.job = null;
    t.run(1);
    expect(
      Math.max(
        ...t
          .ship(0, 2)
          .work.filter((w) => w.task === 'supply')
          .map((w) => w.priority),
      ),
    ).toBeLessThanOrEqual(3);
  });
});

describe('factories', () => {
  it('pause without energy, keep the running batch and finish it later', () => {
    const t = table();
    const hull = t.spawn(0, station(5), 40_000, 40_000);
    const works = partOf(hull, moduleId(3, 3))!;
    const reactor = partOf(hull, moduleId(5, 4))!;
    t.give(0, { iron: 6, carbon: 2 }, hull);
    t.order(0, { type: 'setRecipe', ship: 2, module: works.id, good: 'steel', limit: null });
    t.until(() => works.factory!.left > 0 && works.factory!.left < 40);
    t.order(0, { type: 'setActive', ship: 2, module: reactor.id, on: false });
    t.state.ledger.energyUsed += works.energy + reactor.energy;
    works.energy = reactor.energy = 0;
    for (const worker of t.crew(0)) {
      t.state.ledger.energyUsed += worker.packet;
      worker.packet = 0;
      if (worker.job?.kind === 'energy') worker.job = null;
    }
    const { left } = works.factory!;
    t.run(50);
    expect(works.factory!.left).toBe(left);
    expect(t.ship(0, 2).modules[works.id].status).toBe('noEnergy');
    // A new recipe waits for this batch. Its ingredients cannot turn into something else.
    t.order(0, { type: 'setRecipe', ship: 2, module: works.id, good: 'wire', limit: null });
    expect(works.factory!.good).toBe(indexOf.steel);
    t.order(0, { type: 'setActive', ship: 2, module: reactor.id, on: true });
    t.until(() => works.factory!.good === indexOf.wire);
    expect(t.state.ledger.produced[indexOf.steel]).toBe(3);
    expect(works.factory!.retool).toBeGreaterThan(ticks(10));
    expect(t.ship(0, 2).modules[works.id].status).toBe('retooling');
  });

  it('empty an arm that is full of a little of everything', () => {
    const t = table({ seats: 1 });
    const tug = t.spawn(0, STARTER, 0, 200_000);
    // Two of each fill the arm's bin without a full load of anything.
    const scrap = bag({ steel: 5, wire: 5, battery: 5, stellium: 5 });
    spill(t.state, 'debris', { x: 0, y: 215_000 }, scrap);
    scrap.forEach((n, g) => (t.state.ledger.start[g] += n));
    const pile = t.state.deposits.at(-1)!;
    t.run(4);
    const [id] = Object.entries(t.view(0).deposits).find(([, d]) => d.kind === 'debris')!;
    t.order(0, { type: 'mine', ship: 2, deposit: Number(id), queue: false });
    t.until(() => total(cargoOf(tug)) === total(scrap), 1800);
    expect(cargoOf(tug)).toEqual(scrap);
    expect(t.state.deposits).not.toContain(pile);
  });

  it('stop at the limit a player sets', () => {
    const t = table();
    const hull = t.spawn(0, station(5), 40_000, 40_000);
    t.give(0, { iron: 24, carbon: 8 }, hull);
    const works = moduleId(3, 3);
    t.order(0, { type: 'setRecipe', ship: 2, module: works, good: 'steel', limit: 7 });
    t.run(ticks(120));
    const steel = t.ship(0, 2).cargo.stock.steel!;
    expect(steel).toBeGreaterThanOrEqual(7);
    expect(steel).toBeLessThanOrEqual(12);
    expect(t.ship(0, 2).modules[works].status).toBe('limitReached');
  });
});

it('starts every corporation alike', () => {
  const t = table({ seats: 5 });
  const views = [0, 1, 2, 3, 4].map((seat) => t.view(seat));
  for (const view of views) {
    expect(view.me.cash).toBe(views[0].me.cash);
    const ship = t.ship(view.seat);
    expect(
      Object.values(ship.modules)
        .map((m) => m.type)
        .sort(),
    ).toEqual(STARTER.modules.map((m) => m.type).sort());
    expect(ship.cargo.stock).toEqual(t.ship(0).cargo.stock);
    const known = (v: typeof view) =>
      Object.values(v.deposits)
        .map(
          (d) =>
            JSON.stringify(d.stock) +
            Math.round(
              Math.hypot(d.x - t.state.world.zones[v.seat].x, d.y - t.state.world.zones[v.seat].y) / 100,
            ),
        )
        .sort();
    expect(known(view)).toEqual(known(views[0]));
  }
});
