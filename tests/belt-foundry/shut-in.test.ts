import { describe, expect, it } from 'vitest';
import { CELL, COLONY_STARTER, GOODS, isShut, shutIn, type Good, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { toStock } from '../../src/games/belt-foundry/core/bag';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre, sound } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { RELIEF } from '../../src/games/belt-foundry/core/rules';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { put } from '../../src/games/belt-foundry/core/store';
import { Scene, at } from './scene';
import { AirlockHelp } from '../../src/games/belt-foundry/ui/airlock';

/**
 * A ship beside an exchange whose only airlock is shot away, with nothing aboard to make a new one. These are the ways out that the rules leave
 * a player, and where there is none. What waits at the exchange is paid for and stays there.
 */

// A truly sealed hull. Without this roof the starter has an emergency hatch.
const START = [...COLONY_STARTER.modules, at('plating', -1, -3), at('plating', 0, -3)];
const MORE_BEDS = [at('corridor', -3, -3), at('quarters', -4, -5)];
const FAB = [at('corridor', -5, 3), at('corridor', -5, 4), at('fab1', -4, 3)];
const PAID: Stock = { steel: 20, polymer: 14 };
const purchase = (good: Good, qty: number, more: object = {}) => ({ type: 'placeOrder', kind: 'market', side: 'buy', good, station: 0, qty, limit: null, stop: null, maxSpend: null, ...more }) as const;

function shut({ rooms = [], cargo = {}, before }: { rooms?: Placed[]; cargo?: Stock; before?: (scene: Scene, ship: Hull) => void } = {}) {
  const scene = new Scene();
  const { state } = scene;
  const ship = scene.ship([...START, ...rooms], { cargo });
  const [depot] = state.world.stations;
  Object.assign(scene.hull(), { x: -400 * CELL, y: 400 * CELL });
  Object.assign(ship, { x: depot.x, y: depot.y + depot.radius + 14 * CELL, stance: 'hold' });
  // The traders name their prices first.
  const lies = (good: Good) => scene.view().me.depot.stations[0].stock[good] ?? 0;
  for (const [good, n] of Object.entries(PAID) as [Good, number][])
    for (let i = 0; lies(good) < n; i++) {
      expect(i).toBeLessThan(60);
      scene.run(20);
      if (lies(good) < n) scene.do(purchase(good, n - lies(good)));
    }
  expect(scene.own(ship).near.station).toBe(0);
  before?.(scene, ship);
  const lock = scene.part(ship, 'airlock');
  hurt(state, ship, lock, 9999, partCentre(ship, lock));
  // Its pieces are gone for good.
  for (const pile of state.piles) state.ledger.consumed[pile.good] += pile.n;
  state.piles = [];
  const works = () => ship.parts.some((p) => p.type === 'airlock' && sound(p));
  const way = () => shutIn(scene.view(), ship.id);
  expect(way()).toMatchObject({ lacks: { polymer: 2 }, planned: true });
  /** Bots go to the exchange and back again. */
  const trades = () => {
    scene.until(works, 1500);
    expect(isShut(scene.own(ship))).toBe(false);
    expect(way()).toBeNull();
    scene.ok({ type: 'transfer', from: 'depot', to: ship.id, goods: { steel: 4 } });
    scene.until(() => !Object.keys(scene.view().me.transfers).length, 900);
    expect(scene.view().me.depot.stations[0].stock.steel ?? 0).toBeLessThanOrEqual(PAID.steel! - 4);
  };
  return { scene, state, ship, works, way, trades };
}

describe('a ship without a working airlock', () => {
  it('gets nothing from the exchange beside it, although that is paid for, and nobody comes to help', () => {
    const { scene, state, ship, works, way } = shut();
    // Steel it could get from its drill, but polymer from nowhere.
    expect(way()).toMatchObject({ beyond: { polymer: 2 }, full: false });
    expect(way()!.beyond.steel).toBeUndefined();
    expect(scene.own(ship).near.station).toBeNull();
    for (const command of [
      { type: 'transfer', from: 'depot', to: ship.id, goods: { polymer: 2 } },
      { type: 'transfer', from: ship.id, to: 'depot', goods: { steel: 1 } },
      { type: 'buildShip', near: ship.id, x: ship.x + 40 * CELL, y: ship.y, heading: 0, blueprint: { name: 'B', modules: START } },
    ] as const) expect(scene.do(command)).toMatchObject({ ok: false });
    // The only quarters cannot be taken apart, so what is in them does not count.
    expect(scene.refit(ship, (d) => d.filter((m) => m.type !== 'quarters'))).toMatchObject({ ok: false, layout: 'noQuarters' });
    scene.run(3 * RELIEF);
    expect(works()).toBe(false);
    expect(state.corps[0].reliefs).toBe(0);
    expect(scene.view().me.depot.stations[0].stock).toMatchObject(PAID);
  });

  it('takes a room apart that it can do without, and its bots build the airlock from that', () => {
    const { scene, ship, works, way, trades } = shut({ rooms: MORE_BEDS });
    const [apart] = way()!.ways;
    expect(apart).toMatchObject({ kind: 'apart', type: 'quarters', gives: { steel: 24, polymer: 6, wire: 6, motor: 4, control: 6 } });
    if (apart.kind !== 'apart') throw Error();
    expect(works()).toBe(false);
    expect(scene.refit(ship, (d) => d.filter((m) => m.id !== apart.module))).toMatchObject({ ok: true });
    trades();
    // All that was in the room is still there, but for the airlock.
    expect(scene.stock(ship, 'polymer')).toBe(4);
    expect(scene.stock(ship, 'wire')).toBe(6);
    expect(scene.stock(ship, 'motor')).toBe(4);
    expect(scene.stock(ship, 'control')).toBe(6);
  });

  it('needs a free place for that first, or the parts float away', () => {
    const load = { iron: 320 };
    const lost = shut({ rooms: MORE_BEDS, cargo: load });
    expect(lost.way()).toMatchObject({ full: true });
    const without = ({ scene, ship, way }: typeof lost) => {
      const apart = way()!.ways.find((w) => w.kind === 'apart')!;
      scene.refit(ship, (d) => d.filter((m) => m.id !== (apart as { module: number }).module));
    };
    without(lost);
    lost.scene.run(600);
    expect(lost.works()).toBe(false);
    expect(lost.state.piles.some((p) => p.n)).toBe(true);
    const wise = shut({ rooms: MORE_BEDS, cargo: load });
    wise.scene.ok({ type: 'jettison', ship: wise.ship.id, goods: { iron: 60 } });
    expect(wise.way()).toMatchObject({ full: false });
    without(wise);
    wise.trades();
  });

  it('saves one stack each for steel and polymer with two slots, and spills only the excess', () => {
    const { scene, ship, way, works, state } = shut({ rooms: MORE_BEDS, cargo: { iron: 280 } });
    const apart = way()!.ways.find((w) => w.kind === 'apart')!;
    if (apart.kind !== 'apart') throw Error();
    expect(scene.refit(ship, (d) => d.filter((m) => m.id !== apart.module))).toMatchObject({ ok: true });
    scene.run(1);
    const outside = (good: Good) => state.piles.filter((p) => GOODS[p.good] === good).reduce((n, p) => n + p.n, 0);
    expect(outside('steel')).toBe(4);
    expect(outside('polymer')).toBe(0);
    expect(outside('wire')).toBe(6);
    expect(outside('motor')).toBe(4);
    expect(outside('control')).toBe(6);
    scene.until(works, 1500);
  });

  it('respects filters even if the airlock needs the material outside', () => {
    const { scene, ship, state, works, way } = shut({ rooms: MORE_BEDS });
    for (const p of ship.parts) if (p.store) p.allow = [GOODS.indexOf('steel')];
    const apart = way()!.ways.find((w) => w.kind === 'apart')!;
    if (apart.kind !== 'apart') throw Error();
    expect(scene.refit(ship, (d) => d.filter((m) => m.id !== apart.module))).toMatchObject({ ok: true });
    scene.run(100);
    expect(works()).toBe(false);
    expect(scene.stock(ship, 'polymer')).toBe(0);
    expect(state.piles.filter((p) => GOODS[p.good] === 'polymer').reduce((n, p) => n + p.n, 0)).toBe(6);
  });

  it('reports exactly the surviving parts of damaged Quarters and never refunds shed plates twice', () => {
    const { scene, ship, way, state } = shut({ rooms: MORE_BEDS });
    const first = way()!.ways.find((w) => w.kind === 'apart' && w.type === 'quarters');
    if (first?.kind !== 'apart') throw Error();
    const room = ship.parts.find((p) => p.id === first.module)!;
    hurt(state, ship, room, room.hp / 2, partCentre(ship, room));
    const left = toStock(room.made);
    expect(left.steel).toBe(13);
    expect(left.polymer).toBe(6);
    expect(way()!.ways.find((w) => w.kind === 'apart' && w.module === room.id)).toMatchObject({ gives: left });
    expect(scene.refit(ship, (d) => d.filter((m) => m.id !== room.id))).toMatchObject({ ok: true });
    scene.run(1);
    const outside = state.piles.filter((p) => GOODS[p.good] === 'steel').reduce((n, p) => n + p.n, 0);
    expect(outside).toBe(11);
    expect(state.corps[0].tally?.returned[GOODS.indexOf('steel')]).toBe(13);
  });

  it('makes the part with a fabricator, if what that takes is aboard', () => {
    const { scene, ship, way, trades } = shut({ rooms: FAB, cargo: { carbon: 8, silica: 4, steel: 6 } });
    expect(way()).toMatchObject({ lacks: { polymer: 2 }, beyond: {} });
    const make = way()!.ways.find((w) => w.kind === 'make')!;
    expect(make).toMatchObject({ good: 'polymer' });
    if (make.kind !== 'make') throw Error();
    scene.ok({ type: 'setRecipe', ship: ship.id, module: make.module, good: make.good, limit: null });
    trades();
    const none = shut({ rooms: FAB, cargo: { carbon: 8, steel: 6 } });
    expect(none.way()!.ways.filter((w) => w.kind === 'make')).toEqual([]);
  });

  it('gets the parts from another ship of its company that lies beside it and has an airlock', () => {
    let mate!: Hull;
    const { scene, ship, way, trades } = shut({
      before: (s, near) => {
        mate = s.ship(START, { cargo: { polymer: 10, steel: 20 } });
        Object.assign(mate, { x: near.x + 30 * CELL, y: near.y, stance: 'hold' });
      },
    });
    const [first] = way()!.ways;
    expect(first).toEqual({ kind: 'transfer', ship: mate.id, goods: { steel: 6, polymer: 2 } });
    const v = scene.view();
    v.ships[mate.id].name = '<Tug>';
    const hint = new AirlockHelp().panel(v, ship.id);
    expect(hint).toContain('Transfer supplies from &lt;Tug&gt;');
    expect(hint).not.toContain('<Tug>');
    if (first.kind !== 'transfer') throw Error();
    scene.ok({ type: 'transfer', from: first.ship, to: ship.id, goods: first.goods });
    trades();
  });

  it('is told that nothing helps when only the plan for the airlock is gone, and gets it back with the next design', () => {
    const { scene, ship, way, trades } = shut({ rooms: MORE_BEDS });
    const lock = ship.ghosts.find((m) => m.type === 'airlock')!;
    const { x, y, rot } = lock;
    scene.ok({ type: 'cancelRefit', ship: ship.id });
    expect(way()).toMatchObject({ planned: false, lacks: { steel: 6, polymer: 2 } });
    expect(new AirlockHelp().panel(scene.view(), ship.id)).toContain('Connect an airlock');
    const apart = way()!.ways.find((w) => w.kind === 'apart')!;
    if (apart.kind !== 'apart') throw Error();
    const without = scene.design(ship).filter((m) => m.id !== apart.module);
    expect(scene.do({ type: 'refit', ship: ship.id, modules: without })).toMatchObject({ ok: false, layout: 'noAirlock' });
    scene.ok({ type: 'refit', ship: ship.id, modules: [...without, { id: null, type: 'airlock', x, y, rot }] });
    trades();
  });

  it('mends one that is only broken, with what is left in it and what is aboard', () => {
    const { scene, state, ship } = (() => {
      const scene = new Scene();
      const ship = scene.ship([...START], { cargo: { steel: 10, polymer: 4 } });
      return { scene, state: scene.state, ship };
    })();
    const lock = scene.part(ship, 'airlock');
    hurt(state, ship, lock, 85, partCentre(ship, lock));
    expect(sound(lock)).toBe(false);
    expect(shutIn(scene.view(), ship.id)).toMatchObject({ planned: true, lacks: {} });
    scene.until(() => sound(lock), 900);
    expect(shutIn(scene.view(), ship.id)).toBeNull();
  });

  it('limits the map reminder to one per incident, defers to other notices and clears immediately on repair', () => {
    const help = new AirlockHelp();
    const { scene, ship } = shut();
    const v = scene.view();
    const id = ship.id;
    const intact = v.ships[scene.hull().id];
    expect(help.panel(v, id)).toContain('6 steel · 2 polymer');
    expect(help.reminder(v, id, false)).toBeUndefined();
    expect(help.reminder(v, id, true)).toContain('Systems');
    const fixed = { ...v, ships: { ...v.ships, [id]: intact } };
    expect(help.panel(fixed, id)).toBe('');
    expect(help.reminder(fixed, id, true)).toBeUndefined();
    expect(help.reminder(v, id, true)).toBeUndefined();
    expect(help.reminder({ ...v, tick: v.tick + 300 }, id, true)).toContain('Airlock offline');
    expect(help.reminder({ ...v, tick: v.tick + 1000 }, id, true)).toBeUndefined();
    expect(help.panel({ ...v, practice: true }, id)).toBe('');
    expect(help.panel(v, -1)).toBe('');
    expect(help.panel({ ...v, ships: { ...v.ships, [id]: { ...intact, own: false } } } as typeof v, id)).toBe('');
  });

  /** The game takes the order for every room that it names. */
  const taken = (scene: Scene, ship: Hull) => {
    const { plan, ways } = shutIn(scene.view(), ship.id)!;
    for (const way of ways)
      if (way.kind === 'apart')
        expect(perform(structuredClone(scene.state), 0, { type: 'refit', ship: ship.id, modules: plan.filter((m) => m.id !== way.module) }), way.type).toMatchObject({ ok: true });
    return ways.filter((way) => way.kind === 'apart').length;
  };

  it('counts the corridor that the airlock hangs on, if that is gone as well', () => {
    const { scene, state, ship, way, works, trades } = shut({ rooms: MORE_BEDS });
    const hall = ship.parts.find((p) => p.type === 'corridor' && p.x === 0 && p.y === 1)!;
    hurt(state, ship, hall, 9999, partCentre(ship, hall));
    for (const pile of state.piles) state.ledger.consumed[pile.good] += pile.n;
    state.piles = [];
    expect(way()).toMatchObject({ planned: true, lacks: { steel: 8, polymer: 2 }, beyond: {} });
    const advice = new AirlockHelp().panel(scene.view(), ship.id);
    expect(advice).toContain('8 steel · 2 polymer');
    expect(advice).toContain('Recover parts from Quarters');
    expect(taken(scene, ship)).toBeGreaterThan(3);
    const { plan, ways } = way()!;
    scene.ok({ type: 'refit', ship: ship.id, modules: plan.filter((m) => m.id !== (ways[0] as { module: number }).module) });
    scene.until(works, 1500);
    trades();
  });

  it('leaves out plans that hang on nothing, which the game does not take any more', () => {
    const { scene, state, ship, way, works } = shut({ rooms: MORE_BEDS });
    scene.refit(ship, (d) => [...d, ...[3, 4, 5].map((y) => ({ id: null, ...at('corridor', -5, y) }))]);
    ship.ghosts = ship.ghosts.filter((g) => !(g.type === 'corridor' && g.y === 3));
    expect(ship.ghosts.map((g) => g.type).sort()).toEqual(['airlock', 'corridor', 'corridor']);
    expect(new AirlockHelp().panel(scene.view(), ship.id)).toContain('Remove disconnected plans');
    const all = Object.entries({ ...scene.own(ship).modules, ...scene.own(ship).ghosts }).map(([id, { type, x, y, rot }]) => ({ id: Number(id), type, x, y, rot }));
    const { plan, ways } = way()!;
    const { module } = ways[0] as { module: number };
    expect(perform(structuredClone(state), 0, { type: 'refit', ship: ship.id, modules: all.filter((m) => m.id !== module) })).toMatchObject({ ok: false, layout: 'detached' });
    expect(taken(scene, ship)).toBeGreaterThan(3);
    scene.ok({ type: 'refit', ship: ship.id, modules: plan.filter((m) => m.id !== module) });
    scene.until(works, 1500);
  });

  it.each([
    [28, {}],
    [20, { steel: 1 }],
    [3, { steel: 1 }],
  ])('knows that one with %i percent left takes no more than that to work again', (left, lacks) => {
    const scene = new Scene();
    const ship = scene.ship([...START], { cargo: {} });
    const lock = scene.part(ship, 'airlock');
    // Other rooms need polymer as well. That has nothing to do with the airlock.
    const quarters = scene.part(ship, 'quarters');
    hurt(scene.state, ship, quarters, quarters.hp * 0.6, partCentre(ship, quarters));
    hurt(scene.state, ship, lock, lock.hp * (1 - left / 100), partCentre(ship, lock));
    expect(sound(lock)).toBe(false);
    expect(shutIn(scene.view(), ship.id)).toMatchObject({ planned: true, lacks });
    if (Object.keys(lacks).length) {
      // Without that plate it stays as it is.
      scene.run(600);
      expect(sound(lock)).toBe(false);
      const steel = GOODS.indexOf('steel');
      expect(put(ship.parts.find((p) => p.store)!, steel, 1)).toBe(1);
      scene.state.ledger.start[steel]++;
    }
    scene.until(() => sound(lock), 900);
  });
});

describe('orders of a ship that is shut in', () => {
  it('stay funded, land at the exchange, and are carried aboard once there is an airlock again', () => {
    let limit = 0;
    const { scene, state, ship, works, way, trades } = shut({
      rooms: MORE_BEDS,
      before: (s, near) => {
        const [bid] = s.view().market.wire.bids;
        limit = bid[0];
        s.ok(purchase('wire', 6, { kind: 'limit', limit }));
        // Paid for, and meant for this ship.
        s.ok(purchase('wire', 3, { destination: near.id }));
      },
    });
    const { cashHeld } = scene.view().me;
    expect(cashHeld).toBeGreaterThan(0);
    const money = state.accounts.reduce((n, a) => n + a.cash, 0);
    const wire = () => scene.view().me.depot.stations[0].stock.wire ?? 0;
    scene.run(1200);
    expect(works()).toBe(false);
    expect(state.accounts.reduce((n, a) => n + a.cash, 0)).toBe(money);
    // The order still stands with its money, or was filled at its price.
    const open = Object.values(scene.view().me.orders).filter((o) => o.kind === 'limit');
    const left = open.reduce((n, o) => n + (o.state === 'open' ? o.qty - o.filled : 0), 0);
    expect(scene.view().me.cashHeld).toBe(left * limit);
    expect(wire()).toBe(3 + (6 - left));
    expect(scene.stock(ship, 'wire')).toBe(0);
    const apart = way()!.ways.find((w) => w.kind === 'apart')!;
    if (apart.kind !== 'apart') throw Error();
    scene.refit(ship, (d) => d.filter((m) => m.id !== apart.module));
    trades();
    // The quarters gave 6 of them, and 3 come from the exchange by themselves.
    scene.until(() => scene.stock(ship, 'wire') === 9, 1500);
  });
});
