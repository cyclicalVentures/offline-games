import { describe, expect, it } from 'vitest';
import { CELL, parseCommand, payloadHash, usedDepot, type Command, type GameMode, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { indexOf, STEEL } from '../../src/games/belt-foundry/core/bag';
import { runCrew } from '../../src/games/belt-foundry/core/crew';
import { runFreight } from '../../src/games/belt-foundry/core/freight';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { freeGoods, freeSpace, ordersOf } from '../../src/games/belt-foundry/core/market';
import { newMatch, SCHEMA, upgrade } from '../../src/games/belt-foundry/core/match';
import { MAKERS } from '../../src/games/belt-foundry/core/rules';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { countPosts } from '../../src/games/belt-foundry/core/staff';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { Haul, spaceFor } from '../../src/games/belt-foundry/ui/controls';
import { TransferPlan } from '../../src/games/belt-foundry/ui/expedition/transfer';
import { Unload } from '../../src/games/belt-foundry/ui/unload';
import { along, liner, park, shipAt } from './colony/people-ships';
import { endow } from './settled';
import { UNARMED } from './unarmed';

const sell = (ship: number, aboard = 12, limit: number | null = null, ready = 0) =>
  ({ type: 'sellCargo', ship, station: 0, good: 'steel', qty: aboard + ready, aboard, limit, stop: null } as const);
const bid = (qty: number, limit: number) =>
  ({ type: 'placeOrder', kind: 'limit', side: 'buy', station: 0, good: 'steel', qty, limit, stop: null, maxSpend: null } as const);
const batch = (ship: number, qty = 8) =>
  ({ type: 'unload' as const, station: 0, loads: [{ ship, goods: { wire: qty, polymer: 3 } }] });

function scene(mode: GameMode) {
  const state = newMatch({ match: 'delivery', seed: 7, mode, players: ['Ada', 'Bo'].map((name) => ({ name, human: true })) });
  const ship = state.hulls.find((h) => !h.owner)!;
  park(state, ship, 0);
  const corp = state.corps[0], me = state.accounts[0], buyer = state.accounts[1];
  const view = () => viewFor(state, 0);
  const cargo = () => (view().ships[ship.id] as OwnShipView).cargo;
  const send = (c: Command, seat = 0) => {
    expect(parseCommand(c)).toEqual(c);
    const answer = perform(state, seat, c);
    expect(answer).toMatchObject({ ok: true });
  };
  // Keep the exchange under test between two people. Only advance actual crew, with no repricing by NPCs.
  const until = (done: () => boolean) => {
    for (let i = 0; i < 600 && !done(); i++) {
      state.tick++;
      countPosts(state);
      runCrew(state);
    }
    expect(done()).toBe(true);
  };
  const check = () => {
    expect(problems(state)).toEqual([]);
    expect(tallyProblems(state)).toEqual([]);
    const { depot } = view().me;
    expect(usedDepot(depot)).toBe(depot.capacity - freeSpace(state, 0));
    expect(freeSpace(state, 0)).toBeGreaterThanOrEqual(0);
  };
  // Make the buyer occupy 27 of 30 workers before a sale. This creates
  // genuinely separate waves instead of assuming different walking times.
  const startOtherLoad = () => {
    const other = shipAt(state, 0, along(['command', 'smallStorage']), { steel: 135 }, 1);
    other.y += 14 * CELL;
    send({ type: 'unload', station: 0, loads: [{ ship: other.id, goods: { steel: 135 } }] }, 1);
    until(() => state.corps[1].bots.filter(b => b.depot === 0).length === 27);
  };
  return { state, ship, id: ship.id, corp, me, buyer, view, cargo, send, until, check, startOtherLoad };
}

describe.each(['warp', 'colony'] as const)('%s depot deliveries', (mode) => {
  it('shares 2,000 spaces between stations of the same player, including pending buys and bot loads', () => {
    const { state, me, view, id, corp, send, until, check } = scene(mode);
    expect(view().me.depot).toMatchObject({ capacity: 2000, expansion: null });
    expect(perform(state, 0, { type: 'expandDepot', station: 0 })).toMatchObject({ code: 'depotMax' });
    endow(state, 0, 'iron', 999);
    endow(state, 0, 'wire', 1000, 1);
    expect(usedDepot(view().me.depot)).toBe(1999);
    expect(freeSpace(state, 1)).toBe(2000);
    expect(perform(state, 0, sell(id, 2))).toMatchObject({ code: 'depotFull' });
    send({ ...bid(1, 1), station: 1 });
    expect(usedDepot(view().me.depot)).toBe(2000);
    expect(perform(state, 0, bid(1, 1))).toMatchObject({ code: 'depotFull' });
    expect(perform(state, 0, sell(id, 1))).toMatchObject({ code: 'depotFull' });
    send({ type: 'cancelOrder', order: 1 });
    expect(freeSpace(state, 0)).toBe(1);
    send(sell(id, 1, 9999));
    expect(freeSpace(state, 0)).toBe(0);
    send({ type: 'cancelTransfer', transfer: 1 });
    expect(freeSpace(state, 0)).toBe(1);
    send(sell(id, 1, 9999));
    until(() => corp.bots.some((b) => b.n && b.job?.transfer));
    send({ type: 'cancelTransfer', transfer: 2 });
    expect(usedDepot(view().me.depot)).toBe(2000);
    expect(perform(state, 0, { ...bid(1, 1), station: 1 })).toMatchObject({ code: 'depotFull' });
    until(() => me.stock[0][STEEL] === 1);
    expect(view().me.depot.incoming).toBe(0);
    expect(freeSpace(state, 0)).toBe(0);
    expect(me.nextOrder).toBe(2);
    check();
  });

  it('counts a paid freight load as the final space until it lands, then counts only the received unit', () => {
    const { state, me, send, id, check, view } = scene(mode);
    endow(state, 0, 'iron', 1999);
    endow(state, 1, 'steel', 1);
    send({ ...bid(1, 123), side: 'sell' }, 1);
    send({ ...bid(1, 123), station: 1 });
    expect(me.stock[1][STEEL]).toBe(0);
    expect(view().me.depot.incoming).toBe(1);
    expect(perform(state, 0, sell(id, 1))).toMatchObject({ code: 'depotFull' });
    check();
    state.tick = state.freight.trips[0].due;
    runFreight(state);
    expect(me.stock[1][STEEL]).toBe(1);
    expect(view().me.depot.incoming).toBe(0);
    expect(usedDepot(view().me.depot)).toBe(2000);
    check();
  });

  it('upgrades old player capacities once through the host checkpoint, preserving stock, freight, holds and neutral accounts', async () => {
    const { state, me, buyer, send } = scene(mode);
    state.schema = 14;
    me.capacity = 400;
    buyer.capacity = 1800;
    buyer.level = 3;
    endow(state, 0, 'iron', 300, 1);
    endow(state, 0, 'steel', 98);
    endow(state, 1, 'steel', 1);
    send({ ...bid(1, 123), side: 'sell' }, 1);
    send({ ...bid(1, 123), station: 1 });
    send({ ...bid(98, 9999), side: 'sell' });
    send(bid(1, 1));
    expect(freeSpace(state, 0)).toBe(0);
    const others = state.accounts.filter((a) => a.kind !== 'corp');
    expect(MAKERS.map((a) => a.capacity)).toEqual([1400, 900]);
    expect(others.filter((a) => a.kind === 'maker')).toHaveLength(2);
    const store = new MemoryStore();
    await store.commit(state.match, {
      slot: { match: state.match, title: '', names: [], mode: 'host', phase: 'playing', updated: 0, tick: 0, devices: [] },
      checkpoint: { state: JSON.stringify(state), tick: 0, after: 0, rules: '14.31', seats: [0, 1].map(() => ({ last: 0, receipts: [] })) },
    });
    const host = await Authority.restore(store, state.match);
    const current = host.state;
    expect(current.schema).toBe(SCHEMA);
    expect(current.accounts[0]).toEqual({ ...me, capacity: 2000 });
    expect(current.accounts[1]).toEqual({ ...buyer, capacity: 2000 });
    expect(current.accounts.filter((a) => a.kind !== 'corp')).toEqual(others);
    expect(current.freight).toEqual(state.freight);
    expect(freeSpace(current, 0)).toBe(1600);
    expect(problems(current)).toEqual([]);
    await host.flush(true);
    const reopened = (await Authority.restore(store, state.match)).state;
    expect(reopened.accounts).toEqual(current.accounts);
    for (const capacity of [600, 1000]) {
      state.schema = 14;
      me.capacity = capacity;
      upgrade(state);
      expect(me.capacity).toBe(2000);
    }
  });

  it('selects free bulk cargo per ship, leaving reservations, edited amounts and explicit supplies alone', () => {
    const { state, id, view, send, check } = scene(mode);
    const supplies = mode === 'colony' ? { food: 3, water: 2 } : {};
    const other = shipAt(state, 0, UNARMED.modules, { steel: 5, wire: 4, ...supplies });
    other.y += 20 * CELL;
    send(batch(id, 2));
    const v = view(), draft = new Unload(0);
    draft.toggle(v, id, 'steel');
    draft.amount(v, 'load-' + id + '-steel', 9);
    draft.toggleShip(v, id);
    const first = { ship: id, goods: { steel: 9, wire: 12, polymer: 7, wafer: 8 } };
    if (mode === 'colony') draft.toggle(v, other.id, 'water');
    draft.toggleShip(v, other.id);
    const second = { ship: other.id, goods: { steel: 5, wire: 4, ...(mode === 'colony' && { water: 2 }) } };
    const command = { type: 'unload', station: 0, loads: [first, second] } as const;
    expect(draft.command(v)).toEqual(command);
    draft.toggleShip(v, other.id);
    expect(draft.command(v)).toEqual({ ...command, loads: mode === 'colony' ? [first, { ship: other.id, goods: { water: 2 } }] : [first] });
    draft.toggleShip(v, other.id);
    send(draft.command(v)!);
    expect(draft.command(view())).toBeUndefined();
    check();
  });

  it('bounds the available list and the checked quantities by stock and remaining shared room in check order', () => {
    const { state, id, send, view, check } = scene(mode);
    endow(state, 0, 'iron', 1985, 1);
    send({ type: 'unload', station: 0, loads: [{ ship: id, goods: { wafer: 8, wire: 2 } }] });
    const v = view(), s = v.ships[id] as OwnShipView;
    const plan = mode === 'colony' ? new TransferPlan(v, id, 0) : undefined;
    const h = plan?.cargo ?? new Haul();
    const draw = () => plan ? plan.html(v, s, false) : h.html(v, id, s);
    expect(h.options(v, id)).toEqual(['steel', 'wire', 'polymer'].map((good) => ({ good, max: 5 })));
    expect(draw()).toContain('5 available');
    expect(h.n).toBe(5);
    h.edit(2);
    h.select('wire');
    draw();
    expect(h.n).toBe(5);
    h.select('steel');
    draw();
    expect(h.n).toBe(2);
    const draft = new Unload(0);
    expect(draft.html(v, false)).not.toContain('loadShip:' + id);
    draft.toggleShip(v, id);
    expect(draft.command(v)).toBeUndefined();
    expect(draft.html(v, false)).not.toContain('load:' + id + ':wafer');
    draft.toggle(v, id, 'wire');
    draft.amount(v, 'load-' + id + '-wire', 2);
    draft.toggle(v, id, 'polymer');
    draft.toggle(v, id, 'steel');
    draft.amount(v, 'load-' + id + '-polymer', 100);
    expect(draft.html(v, false)).toContain('0 spaces left');
    expect(draft.command(v)).toEqual({ type: 'unload', station: 0, loads: [{ ship: id, goods: { wire: 2, polymer: 3 } }] });
    expect(state.corps[0].transfers).toHaveLength(1);
    send(bid(1, 1));
    expect(draft.command(view())).toBeUndefined();
    check();
  });

  it('reserves only free depot stock and reachable ship slots for explicit pickups, releasing on cancel', () => {
    const { state, id, me, corp, view, cargo, send, until, check } = scene(mode);
    const pickup = { type: 'pickup', ship: id, station: 0, good: 'steel', qty: 20 } as const;
    const room = () => spaceFor(view().ships[id] as OwnShipView, 'steel');
    const before = room();
    endow(state, 0, 'steel', before + 1);
    expect(perform(state, 0, { ...pickup, qty: before + 1 })).toMatchObject({ code: 'noStorage' });
    send({ ...bid(before - 19, 10000), side: 'sell' });
    expect(perform(state, 0, { ...pickup, qty: 21 })).toMatchObject({ code: 'noGoods' });
    expect(perform(state, 0, { ...pickup, station: 1 })).toMatchObject({ code: 'outOfRange' });
    send(pickup);
    expect(room()).toBe(before - 20);
    expect(freeGoods(state, 0, 0, STEEL)).toBe(0);
    expect(perform(state, 0, pickup)).toMatchObject({ code: 'noGoods' });
    expect(perform(state, 0, { ...bid(1, 10), side: 'sell' })).toMatchObject({ code: 'noGoods' });
    send({ type: 'cancelTransfer', transfer: 1 });
    expect(room()).toBe(before);
    expect(freeGoods(state, 0, 0, STEEL)).toBe(20);
    send(pickup);
    until(() => !!corp.bots.some((b) => b.n && b.job?.transfer));
    expect(room()).toBe(before - 20);
    check();
    until(() => !corp.transfers.length);
    expect(cargo().stock.steel).toBe(68 + 20);
    expect(me.stock[0][STEEL]).toBe(me.held[0][STEEL]);
    expect(me.cash).toBe(100_000);
    check();
  });

  it('uses the bid at physical arrival, exactly once, and releases a partial market remainder', () => {
    const { state, id, me, buyer, corp, cargo, view, send, until, check } = scene(mode);
    send(bid(12, 500), 1);
    const start = me.cash, other = buyer.cash;
    send(sell(id));
    expect(cargo()).toMatchObject({ stock: { steel: 68 }, held: { steel: 12 } });
    expect(me.stock[0][STEEL]).toBe(0);
    expect(view().me.depot.incoming).toBe(12);
    expect(view().me.orders).toEqual({});
    expect(viewFor(state, 1).me.transfers).toEqual({});
    expect(perform(state, 0, sell(id, 57))).toMatchObject({ code: 'noCargo' });
    expect(perform(state, 0, { type: 'jettison', ship: id, goods: { steel: 57 } })).toMatchObject({ code: 'noCargo' });
    check();
    until(() => corp.bots.some((b) => b.n && b.job?.transfer));
    expect(view().me.depot.incoming).toBe(12);
    expect(me.cash).toBe(start);
    expect(buyer.cashHeld).toBe(6000);
    send({ type: 'cancelOrder', order: 1 }, 1);
    send(bid(7, 350), 1);
    until(() => !!me.closed.length);
    expect(me.closed).toMatchObject([{ kind: 'market', placed: state.tick, state: 'cancelled', filled: 7, cash: 2450 }]);
    expect([me.cash, buyer.cash, buyer.cashHeld]).toEqual([start + 2450, other - 2450, 0]);
    expect([cargo().stock.steel, me.stock[0][STEEL], me.held[0][STEEL], buyer.stock[0][STEEL]]).toEqual([56, 5, 0, 7]);
    expect(corp.transfers).toEqual([]);
    expect(me.nextOrder).toBe(2);
    check();
  });

  it('combines staged stock and several loads, protects every arrival, then rests and cancels the limit balance', () => {
    const { state, id, me, corp, send, until, check, startOtherLoad } = scene(mode);
    send({ type: 'unload', station: 0, loads: [{ ship: id, goods: { steel: 3 } }] });
    until(() => !corp.transfers.length);
    send(bid(4, 401), 1);
    send(bid(6, 399), 1);
    startOtherLoad();
    send(sell(id, 45, 400, 3));
    expect(freeGoods(state, 0, 0, STEEL)).toBe(0);
    until(() => me.stock[0][STEEL] > 3);
    expect(me.stock[0][STEEL]).toBeLessThan(48);
    expect([...ordersOf(state, 0)]).toEqual([]);
    expect(freeGoods(state, 0, 0, STEEL)).toBe(0);
    expect(perform(state, 0, { ...bid(1, 1), side: 'sell' })).toMatchObject({ code: 'noGoods' });
    expect(perform(state, 0, { type: 'transfer', from: 'depot', to: id, goods: { steel: 1 } })).toMatchObject({ code: 'noGoods' });
    check();
    until(() => !corp.transfers.length);
    expect([...ordersOf(state, 0)]).toMatchObject([{ qty: 48, filled: 4, limit: 400, cash: 1604, state: 'open' }]);
    expect(me.held[0][STEEL]).toBe(44);
    check();
    send({ type: 'cancelOrder', order: 1 });
    expect(freeGoods(state, 0, 0, STEEL)).toBe(44);
    expect(viewFor(state, 0).volumes!.market).toEqual({ steel: 4 });
    check();
  });

  it('cancels before pickup or after some loads land, without taking goods back from a bot in flight', () => {
    const { state, id, corp, me, cargo, send, until, check, startOtherLoad } = scene(mode);
    const start = me.cash;
    startOtherLoad();
    send(sell(id, 68));
    send({ type: 'cancelTransfer', transfer: 1 });
    expect(cargo().held).toEqual({});
    expect(freeSpace(state, 0)).toBe(me.capacity);
    send(sell(id, 68));
    until(() => !!me.stock[0][STEEL] && corp.bots.some((b) => b.job?.transfer && b.n));
    const due = me.stock[0][STEEL] + corp.bots.reduce((n, b) => n + (b.job?.transfer ? b.n : 0), 0);
    send({ type: 'cancelTransfer', transfer: 2 });
    expect(perform(state, 0, { type: 'cancelTransfer', transfer: 2 })).toMatchObject({ code: 'noTransfer' });
    expect(me.held[0][STEEL]).toBe(0);
    until(() => me.stock[0][STEEL] === due);
    expect((cargo().stock.steel ?? 0) + due).toBe(68);
    expect([me.cash, me.nextOrder]).toEqual([start, 1]);
    expect(viewFor(state, 0).volumes!.market).toEqual({});
    check();
  });

  it('holds a ready sale at the order limit, then activates once when a slot opens', () => {
    const { state, id, me, view, corp, send, until, check } = scene(mode);
    for (let i = 0; i < 40; i++) send(bid(1, 1));
    send(sell(id, 3, 9999));
    until(() => me.stock[0][STEEL] === 3);
    expect(view().me.transfers[1].moved).toBe(3);
    expect(freeGoods(state, 0, 0, STEEL)).toBe(0);
    expect(me.nextOrder).toBe(41);
    check();
    send({ type: 'cancelOrder', order: 1 });
    until(() => !corp.transfers.length);
    expect(me.nextOrder).toBe(42);
    expect(view().me.orders[41]).toMatchObject({ qty: 3, state: 'open', limit: 9999 });
    expect(me.held[0][STEEL]).toBe(3);
    check();
  });

  it('waits out of range without plotting a route, then releases the staging hold on cancellation', () => {
    const { state, id, me, ship, view, send, until, check } = scene(mode);
    endow(state, 0, 'steel', 1);
    send(sell(id, 12, 200, 1));
    park(state, ship, 1);
    until(() => state.tick >= 30);
    expect(view().me.transfers[1]).toMatchObject({ state: 'outOfRange', left: { steel: 12 }, moved: 0 });
    expect(ship.route).toEqual([]);
    expect(me.held[0][STEEL]).toBe(1);
    send({ type: 'cancelTransfer', transfer: 1 });
    expect(me.held[0][STEEL]).toBe(0);
    expect(me.nextOrder).toBe(1);
    check();
  });

  it('rejects stale range, ownership, or quantity atomically and cannot spend an incoming space twice', () => {
    const { state, id, me, ship, corp, send, cargo, until, check } = scene(mode);
    const other = shipAt(state, 0, UNARMED.modules, { wire: 4 });
    const unload = { ...batch(id), loads: [...batch(id).loads, { ship: other.id, goods: { wire: 4 } }] };
    const before = structuredClone(unload);
    unload.loads[1].goods.wire++;
    expect(perform(state, 0, unload)).toMatchObject({ code: 'noCargo' });
    expect(perform(state, 1, before)).toMatchObject({ code: 'noShip' });
    expect(perform(state, 0, { ...sell(id), station: 1 })).toMatchObject({ code: 'outOfRange' });
    expect(ship.route).toEqual([]);
    me.capacity = 14;
    expect(perform(state, 0, before)).toMatchObject({ code: 'depotFull' });
    expect(corp.nextTransfer).toBe(1);
    expect(corp.transfers).toEqual([]);
    me.capacity = 15;
    send(before);
    expect(freeSpace(state, 0)).toBe(0);
    expect(cargo().held).toEqual({ wire: 8, polymer: 3 });
    expect(perform(state, 0, sell(id, 1))).toMatchObject({ code: 'depotFull' });
    expect(perform(state, 0, bid(1, 5))).toMatchObject({ code: 'depotFull' });
    check();
    until(() => !corp.transfers.length);
    expect(cargo().stock).toEqual({ steel: 68, wire: 6, polymer: 7, wafer: 8 });
    expect([me.stock[0][indexOf.wire], me.stock[0][indexOf.polymer]]).toEqual([12, 3]);
    check();
  });

  it('persists a guest intent, replays the journal and returns one receipt even after its fill', async () => {
    const { state } = scene(mode);
    const ship = state.hulls.find((h) => h.owner === 1)!;
    park(state, ship, 1);
    const command = { ...sell(ship.id, 5), station: 1 };
    const envelope = { match: state.match, seat: 1, seq: 1, command, id: 'sale-1', hash: payloadHash(command) };
    const store = new MemoryStore();
    const start = state.accounts[1].cash;
    const host = new Authority(state, [0, 1].map(() => ({ last: 0, receipts: [] })),
      { match: state.match, title: '', names: [], mode: 'host', phase: 'playing', updated: 0, tick: 0, devices: [] }, store);
    await host.flush(true);
    const pending = host.submit(1, envelope);
    await host.flush();
    const receipt = await pending;
    expect(receipt.ok).toBe(true);
    for (let i = 0; i < 200 && !state.corps[1].bots.some((b) => b.job?.transfer && b.n); i++) host.tick();
    expect(state.corps[1].bots.some((b) => b.job?.transfer && b.n)).toBe(true);
    await host.flush(true);
    const back = await Authority.restore(store, state.match);
    expect(await back.submit(1, envelope)).toEqual(receipt);
    expect(viewFor(back.state, 1).me.transfers[1].sale?.qty).toBe(5);
    for (let i = 0; i < 500 && back.state.corps[1].transfers.length; i++) back.tick();
    const [sale] = back.state.accounts[1].closed;
    expect(sale).toMatchObject({ qty: 5, station: 1, state: 'filled' });
    expect(sale.cash).toBeGreaterThan(0);
    while (back.state.tick % 10) back.tick();
    await back.flush();
    const again = await Authority.restore(store, state.match);
    expect(await again.submit(1, envelope)).toEqual(receipt);
    expect(again.state.accounts[1].nextOrder).toBe(2);
    expect(again.state.accounts[1].held[1][STEEL]).toBe(0);
    expect(again.state.accounts[1].cash).toBe(start + sale.cash);
    expect(viewFor(again.state, 1).feed).toEqual(viewFor(back.state, 1).feed);
    expect(Object.values(viewFor(again.state, 1).feed).filter((n) => n.order)).toMatchObject([
      { code: 'orderFilled', n: 5, order: { id: 1, side: 'sell', cash: sale.cash } },
    ]);
    expect(Object.values(viewFor(again.state, 0).feed).filter((n) => n.order)).toEqual([]);
    expect(problems(again.state)).toEqual([]);
  }, 30000);
});

it('checks every nested load and rejects a duplicate ship, empty load or an invalid split', () => {
  const one = batch(3);
  for (const loads of [[...one.loads, ...one.loads], [], [{ ship: 3, goods: {} }], [{ ship: 3, goods: { wire: -1 } }], [{ ship: 3, goods: { steel: 2 }, extra: 1 }]])
    expect(parseCommand({ ...one, loads })).toBeNull();
  expect(parseCommand({ ...sell(3), qty: 1 })).toBeNull();
  expect(parseCommand({ ...sell(3), price: 100 })).toBeNull();
});

it('keeps unchecked life supplies aboard and Colony workers cannot claim checked units twice', () => {
  const { state, send, check } = scene('colony');
  const hull = shipAt(state, 0, liner(2), { food: 20, water: 20, steel: 3 });
  send({ type: 'unload', station: 0, loads: [{ ship: hull.id, goods: { food: 15, steel: 2 } }] });
  for (let i = 0; i < 500 && state.corps[0].transfers.length; i++) step(state);
  const depot = state.accounts[0].stock[0];
  expect([depot[indexOf.food], depot[indexOf.water], depot[STEEL], cargoOf(hull)[STEEL]]).toEqual([15, 0, 2, 1]);
  check();
});
