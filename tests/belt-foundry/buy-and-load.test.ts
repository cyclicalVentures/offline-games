import { describe, expect, it } from 'vitest';
import { CELL, coreBill, parseCommand, payloadHash, usedDepot, type Command, type GameMode, type Good, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { indexOf } from '../../src/games/belt-foundry/core/bag';
import { claimsFor } from '../../src/games/belt-foundry/core/claims';
import { abandon } from '../../src/games/belt-foundry/core/damage';
import { freeGoods, freeSpace } from '../../src/games/belt-foundry/core/market';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch, upgrade } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { onOrder } from '../../src/games/belt-foundry/ui/parts';
import { PickupDraft } from '../../src/games/belt-foundry/ui/purchases';
import { along, park, shipAt } from './colony/people-ships';
import { loadingShips } from './loading-ships';
import { endow, quiet } from './settled';

const layout = along(['command', 'reactor', 'quarters', 'smallStorage']);
const buy = (destination: number | null, qty: number, station = 0, good: Good = 'wire') =>
  ({ type: 'placeOrder', good, station, qty, destination, side: 'buy', kind: 'market', maxSpend: 30000, limit: null, stop: null } as const);
const sell = (state: State, qty: number, station = 0, price = 100, good: Good = 'wire', seat = 1) => {
  endow(state, seat, good, qty, station);
  expect(perform(state, seat, { type: 'placeOrder', side: 'sell', kind: 'limit', station, qty, good, limit: price, stop: null, maxSpend: null }).ok).toBe(true);
};
function clean(state: State) {
  expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  const depot = viewFor(state, 0).me.depot;
  expect(usedDepot(depot)).toBe(2000 - freeSpace(state, 0));
  expect(freeSpace(state, 0)).toBeGreaterThanOrEqual(0);
}
function shop(mode: GameMode, stock: Stock = {}) {
  const state = newMatch({ mode, seed: 7, match: 'loads', players: ['Buyer', 'Supplier'].map(name => ({ name, human: true })) });
  quiet(state);
  const ship = shipAt(state, 0, layout, stock);
  const mine = state.accounts[0], corp = state.corps[0];
  const send = (c: Command) => {
    expect(parseCommand(c)).toEqual(c);
    expect(perform(state, 0, c)).toMatchObject({ ok: true });
  };
  const run = (n: number) => { for (let i = 0; i < n; i++) step(state); clean(state); };
  const until = (done: () => unknown, max = 800) => {
    for (let i = 0; i < max && !done(); i++) step(state);
    clean(state);
    expect(!!done()).toBe(true);
  };
  const info = (id = 1) => viewFor(state, 0).me.purchases?.[id];
  return { state, ship, corp, mine, send, run, until, info };
}

describe.each(['warp', 'colony'] as const)('%s paid pickup', (mode) => {
  it('keeps six landed wire for A when B needs six but only two are free, across selection and guest reconnect', async () => {
    const table = openTable();
    const w = indexOf.wire;
    let state!: State, a!: Hull, b!: Hull;
    await table.start({ mode, rivals: 0 }, (s) => {
      state = s;
      ({ a, b } = loadingShips(s));
    });
    const mine = state.accounts[1], corp = state.corps[1], cash = mine.cash;
    const fab = b.parts.find((p) => p.fab)!;
    const send = async (command: Command) => {
      const receipt = table.guest.send(command);
      await table.advance(6);
      const result = await receipt;
      expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
    };
    const pending = () => {
      expect(table.guest.view!.me.purchases?.[1]).toMatchObject({
        ship: a.id, paid: 10, delivered: 4, status: 'Waiting for space', available: [{ fill: 1, trip: 0, qty: 6 }],
      });
      expect(cargoOf(a)[w]).toBe(20);
      expect(mine).toMatchObject({ cash: cash - 1000, nextOrder: 2, nextFill: 2 });
      expect(claimsFor(state, corp).depotOut.get(0)?.[w]).toBe(6);
      clean(state);
    };
    await send(buy(a.id, 10));
    await table.advance(140);
    pending();
    expect(mine.stock[0][w]).toBe(8);
    expect(freeGoods(state, 1, 0, w)).toBe(2);
    const draft = new PickupDraft().forShip(a.id);
    expect(draft.forShip(b.id).command(table.guest.view!)).toBeUndefined();
    await send({ type: 'setRecipe', ship: b.id, module: fab.id, good: 'powerAssembly', limit: 4 });
    await table.advance(160);
    expect(fab.input![w]).toBe(6); // Four local and two from the depot. A batch takes ten.
    expect(mine.stock[0][w]).toBe(6);
    expect(freeGoods(state, 1, 0, w)).toBe(0);
    await table.guest.close();
    await table.advance(3);
    await table.reopenGuest();
    await table.pair();
    await table.advance(4);
    table.host.resume();
    table.guest.resume();
    await table.advance(60);
    expect(table.guest.pause).toBeFalsy();
    pending();
    expect(fab.input![w]).toBe(6);

    // With aboard sharing back on, B can physically fetch four from A.
    // Only A may collect from this receipt, and only the four that now fit.
    const shared = JSON.parse(JSON.stringify(state)) as State;
    upgrade(shared);
    expect(perform(shared, 1, { type: 'setSharing', ship: a.id, on: true }).ok).toBe(true);
    for (let i = 0; i < 270; i++) step(shared);
    expect(shared.hulls.find((h) => h.id === b.id)!.parts.find((p) => p.id === fab.id)!.input![w]).toBe(10);
    expect(cargoOf(shared.hulls.find((h) => h.id === a.id)!)[w]).toBe(20);
    expect(shared.accounts[1].stock[0][w]).toBe(2);
    expect(shared.accounts[1].cash).toBe(cash - 1000);
    expect(viewFor(shared, 1).me.purchases?.[1]).toMatchObject({ ship: a.id, delivered: 8, available: [{ qty: 2 }] });
    expect(freeGoods(shared, 1, 0, w)).toBe(0);
    clean(shared);

    // Fork the same full-hold checkpoint. Stopping pickup lets B take its
    // missing four from the released six. It must never charge the buyer.
    const stopped = JSON.parse(JSON.stringify(state)) as State;
    upgrade(stopped);
    expect(perform(stopped, 1, { type: 'routePurchase', order: 1, ship: null }).ok).toBe(true);
    expect(freeGoods(stopped, 1, 0, w)).toBe(6);
    for (let i = 0; i < 160; i++) step(stopped);
    expect(stopped.hulls.find((h) => h.id === b.id)!.parts.find((p) => p.id === fab.id)!.input![w]).toBe(10);
    expect(stopped.accounts[1].stock[0][w]).toBe(2);
    expect(stopped.accounts[1].cash).toBe(cash - 1000);
    expect(viewFor(stopped, 1).me.purchases?.[1]).toMatchObject({ ship: null, delivered: 4, available: [{ qty: 2 }] });
    clean(stopped);

    await send({ type: 'unload', station: 0, loads: [{ ship: a.id, goods: { iron: 20 } }] });
    await table.advance(340);
    expect(table.guest.view!.me.purchases?.[1]).toMatchObject({ ship: a.id, paid: 10, delivered: 10, status: 'Complete' });
    expect([cargoOf(a)[w], fab.input![w], mine.stock[0][w]]).toEqual([26, 6, 0]);
    expect(mine).toMatchObject({ cash: cash - 1000, nextOrder: 2, nextFill: 2 });
    expect(corp.bots.some((bot) => bot.good === w && bot.n)).toBe(false);
    expect(corp.transfers).toEqual([]);
    clean(state);
    await table.guest.close();
    await table.host.close();
  });

  it('rejects a hidden receipt even when another order has enough free wire', () => {
    const { state, ship, info, send } = shop(mode);
    sell(state, 10);
    send(buy(null, 5));
    send(buy(null, 5));
    send({ type: 'placeOrder', kind: 'limit', side: 'sell', good: 'wire', station: 0, qty: 5, limit: 200, stop: null, maxSpend: null });
    expect(info(1)?.available[0].qty).toBe(5);
    expect(info(2)?.available).toEqual([]);
    expect(perform(state, 0, { type: 'collectPurchases', station: 0, ship: ship.id,
      lines: [{ order: 2, fill: 2, trip: 0, qty: 1 }] })).toMatchObject({ code: 'noGoods' });
    expect(perform(state, 0, { type: 'routePurchase', order: 2, ship: ship.id })).toMatchObject({ code: 'noGoods' });
    clean(state);
  });

  it('keeps the exact paid launch core reserved even as new stock arrives at that depot', () => {
    const { state, ship, mine, send, until, info } = shop(mode);
    const core = coreBill(layout, state.project);
    for (const [good, n] of Object.entries(core)) {
      if (good !== 'steel') endow(state, 0, good as Good, n);
    }
    sell(state, core.steel! + 3, 0, 100, 'steel');
    send(buy(null, core.steel!, 0, 'steel'));
    send({ type: 'buildShip', near: ship.id, x: ship.x, y: ship.y + 25 * CELL, heading: 0,
      blueprint: { name: 'Reserved', modules: layout } });
    expect(info()?.available).toEqual([]);
    expect(perform(state, 0, { type: 'routePurchase', order: 1, ship: ship.id })).toMatchObject({ code: 'noGoods' });
    send(buy(ship.id, 3, 0, 'steel'));
    expect(mine.stock[0][indexOf.steel]).toBe(core.steel! + 3);
    expect(freeGoods(state, 0, 0, indexOf.steel)).toBe(core.steel);
    until(() => state.corps[0].purchases?.[1]?.delivered === 3);
    expect(info(1)?.delivered).toBe(0);
    expect(mine.cashHeld).toBe(0);
  });

  it('separates orders that share one freighter, including a stopped pickup', () => {
    const { state, ship, send, until, info, mine } = shop(mode);
    sell(state, 15, 1);
    send(buy(ship.id, 8));
    send(buy(ship.id, 7));
    send({ type: 'routePurchase', order: 1, ship: null });
    expect(state.freight.trips[0].loads.filter((l) => l.owner === 0)).toMatchObject([{ n: 15 }]);
    until(() => state.corps[0].purchases?.[1]?.delivered === 7);
    expect(info(2)?.status).toBe('Complete');
    expect(info(1)?.available).toEqual([{ fill: 1, trip: 1, qty: 8 }]);
    expect(mine.stock[0][indexOf.wire]).toBe(8);
    expect(cargoOf(ship)[indexOf.wire]).toBe(7);
  });

  it('stops at the 2,000 unit depot limit, including a stop-limit and a freight hold', () => {
    const { state, ship, mine, send, info } = shop(mode);
    endow(state, 0, 'iron', 1990);
    send({ ...buy(ship.id, 8), kind: 'stopLimit', stop: 90, limit: 100, maxSpend: null });
    expect(info()?.status).toBe('Waiting for fill');
    sell(state, 10, 1, 90);
    send(buy(null, 2));
    expect(mine.incoming).toBe(10);
    expect(mine.stock[0][indexOf.wire]).toBe(0);
    expect(info(1)).toMatchObject({ paid: 8, transit: 8, loading: 0 });
    expect(info(2)).toMatchObject({ paid: 2, transit: 2, loading: 0 });
    expect(perform(state, 0, buy(ship.id, 1))).toMatchObject({ code: 'depotFull' });
    expect(freeSpace(state, 0)).toBe(0);
    expect(mine.cashHeld).toBe(0);
    clean(state);
  });

  it('never sells or shares an assigned lot, then allows its delivered ingredients to supply a nearby fabrication queue', () => {
    const { state, ship, send, info, until, run } = shop(mode);
    const all = along(['command', 'quarters', 'reactor', 'fab1', 'smallStorage', 'smallStorage']);
    const room = all.filter((m) => m.type === 'smallStorage')[1];
    const yard = shipAt(state, 0, all.filter((m) => m !== room), { carbon: 4 });
    yard.y += 18 * CELL;
    const modules = yard.parts.map(({ id, x, y, type, rot }) => ({ id, x, y, type, rot }));
    send({ type: 'refit', ship: yard.id, modules: [...modules, { ...room, id: null }] });
    send({ type: 'queueParts', ship: yard.id, module: yard.parts.find((p) => p.fab)!.id, action: 'start' });
    ship.x += 100 * CELL;
    sell(state, 12, 0, 100, 'iron');
    send(buy(ship.id, 12, 0, 'iron'));
    expect(onOrder(viewFor(state, 0)).iron).toBe(12);
    expect(perform(state, 0, { type: 'placeOrder', good: 'iron', side: 'sell', kind: 'market',
      qty: 1, station: 0, stop: null, limit: null, maxSpend: null })).toMatchObject({ code: 'noGoods' });
    run(100);
    expect(state.accounts[0].stock[0][indexOf.iron]).toBe(12);
    expect(state.ledger.produced[indexOf.steel]).toBe(0);
    park(state, ship, 0);
    until(() => !yard.ghosts.length, 1400);
    expect(info()).toMatchObject({ status: 'Complete', delivered: 12 });
    expect(state.corps[0].tally!.made[indexOf.steel]).toBe(12);
    expect(state.accounts[0].stock[0][indexOf.iron]).toBe(0);
  });

  it('rechecks a changed filter while en route and waits for a real compatible slot', () => {
    const { state, ship, corp, mine, send, until, run, info } = shop(mode);
    sell(state, 6);
    send(buy(ship.id, 6));
    // The carrier now starts at the goods, so the first flight is loaded.
    until(() => corp.bots.some((b) => b.depot === 0 && b.at.on === 'space' && b.n));
    expect(mine.stock[0][indexOf.wire]).toBe(0);
    const module = ship.parts.find((p) => p.store)!.id;
    send({ type: 'setStorage', ship: ship.id, module, allow: ['iron'] });
    run(120);
    expect(mine.stock[0][indexOf.wire]).toBe(6);
    expect(info()?.status).toBe('Waiting for space');
    send({ type: 'setStorage', ship: ship.id, module, allow: null });
    until(() => cargoOf(ship)[indexOf.wire] === 6);
    expect(info()?.delivered).toBe(6);
  });

  it('selects only unassigned receipts at this depot and leaves manual edits alone', () => {
    const { state, ship, send, info } = shop(mode);
    const other = state.hulls[0].id;
    sell(state, 12);
    send(buy(null, 3));
    send(buy(other, 5));
    send(buy(null, 4));
    sell(state, 2, 1, 100, 'steel');
    send(buy(null, 2, 1, 'steel'));
    const v = viewFor(state, 0);
    const draft = new PickupDraft().forShip(ship.id);
    draft.selectPaid(v);
    const first = { order: 1, fill: 1, trip: 0, qty: 3 };
    const third = { order: 3, fill: 3, trip: 0, qty: 4 };
    expect(draft.command(v)).toEqual({ type: 'collectPurchases', station: 0, ship: ship.id, lines: [first, third] });
    draft.amount('1-0', 1);
    draft.selectPaid(v);
    expect(draft.command(v)?.lines).toEqual([{ ...first, qty: 1 }, third]);
    send({ type: 'routePurchase', order: 3, ship: other });
    expect(draft.command(viewFor(state, 0))).toBeUndefined();
    expect(draft.html(viewFor(state, 0), false)).toContain('Pickup changed');
    send({ type: 'routePurchase', order: 3, ship: null });
    send(draft.command(viewFor(state, 0))!);
    expect(draft.command(viewFor(state, 0))).toBeUndefined();
    expect(info(2)).toMatchObject({ ship: other, available: [{ qty: 5 }] });
    expect(info(4)).toMatchObject({ station: 1, available: [{ qty: 2 }] });
    clean(state);
  });

  it('leaves a single receipt and more than eight receipts to individual selection', () => {
    const { state, ship, send } = shop(mode);
    const draft = new PickupDraft().forShip(ship.id);
    sell(state, 9);
    for (let i = 1; i <= 9; i++) {
      send(buy(null, 1));
      if (i !== 1 && i !== 9) continue;
      const v = viewFor(state, 0);
      expect(draft.html(v, false)).not.toContain('data-do="selectPaid"');
      draft.selectPaid(v);
      expect(draft.command(v)).toBeUndefined();
    }
    const v = viewFor(state, 0);
    draft.toggle(v, '9-0');
    expect(draft.command(v)?.lines).toEqual([{ order: 9, fill: 9, trip: 0, qty: 1 }]);
  });

  it('uses the last real stack in check order, never silently changes selected amounts', () => {
    const { state, ship, send, until } = shop(mode, { steel: 140 });
    sell(state, 8, 0, 100, 'copper');
    sell(state, 10);
    send(buy(null, 8, 0, 'copper'));
    send(buy(null, 10));
    const draft = new PickupDraft().forShip(ship.id);
    const view = viewFor(state, 0);
    expect(draft.html(view, false)).not.toContain('data-do="selectPaid"');
    draft.selectPaid(view);
    expect(draft.command(view)).toBeUndefined();
    draft.toggle(view, '2-0');
    draft.toggle(view, '1-0');
    expect(draft.command(view)?.lines).toEqual([{ order: 2, fill: 2, trip: 0, qty: 10 }]);
    draft.toggle(view, '2-0');
    draft.toggle(view, '1-0');
    const command = draft.command(view)!;
    expect(command.lines).toEqual([{ order: 1, fill: 1, trip: 0, qty: 8 }]);
    send(command);
    expect(draft.command(viewFor(state, 0))).toBeUndefined();
    until(() => cargoOf(ship)[indexOf.copper] === 8);
    expect(freeGoods(state, 0, 0, indexOf.wire)).toBe(10);
  });

  it('checks actual purchase IDs and forbids invalid order destinations', () => {
    const { state, ship, send, mine } = shop(mode);
    const before = mine.cash;
    const enemy = state.hulls.find((h) => h.owner === 1)!;
    expect(parseCommand({ ...buy(ship.id, 2), side: 'sell', maxSpend: null })).toBeNull();
    expect(parseCommand({ ...buy(ship.id, 2), destination: -1 })).toBeNull();
    expect(perform(state, 0, buy(enemy.id, 2))).toMatchObject({ code: 'noShip' });
    sell(state, 3, 1);
    send(buy(ship.id, 3));
    const line = { order: 1, fill: 1, trip: 1, qty: 3 };
    const c = { type: 'collectPurchases' as const, ship: ship.id, station: 0, lines: [line] };
    expect(parseCommand({ ...c, lines: [line, line] })).toBeNull();
    expect(perform(state, 0, c)).toMatchObject({ code: 'noGoods' });
    expect(mine.cash).toBe(before - 300);
    expect(state.corps[0].transfers).toEqual([]);
    clean(state);
  });

  it('tracks local, remote and later resting fills without mixing deliveries or cash', () => {
    const { state, ship, corp, mine, send, until, info } = shop(mode);
    const cash = mine.cash;
    sell(state, 7, 0, 80);
    sell(state, 45, 1, 90);
    send({ ...buy(ship.id, 60), kind: 'limit', limit: 100, maxSpend: null });
    expect(mine.cashHeld).toBe(800);
    expect(mine.incoming).toBe(53);
    expect(corp.purchases![0].parcels.map((l) => [l.fill, l.trip, l.qty])).toEqual([[1, 0, 7], [2, 1, 40], [2, 2, 5]]);
    expect(info()).toMatchObject({ paid: 52, transit: 45, due: 400 });
    expect(freeGoods(state, 0, 0, indexOf.wire)).toBe(0);
    expect(viewFor(state, 0).me.depot.stations[0].held.wire).toBe(7);
    until(() => cargoOf(ship)[indexOf.wire] === 7);
    expect(info()?.status).toBe('In transit');
    sell(state, 4, 0, 95);
    send({ type: 'cancelOrder', order: 1 });
    expect(mine.cashHeld).toBe(0);
    expect(mine.incoming).toBe(45);
    until(() => state.tick >= 400);
    expect(info()?.transit).toBe(5);
    until(() => cargoOf(ship)[indexOf.wire] === 56);
    expect(info()).toMatchObject({ status: 'Complete', paid: 56, delivered: 56, transit: 0 });
    expect(mine.cash).toBe(cash - 7 * 80 - 45 * 90 - 4 * 100);
    for (const stock of mine.stock) expect(stock[indexOf.wire]).toBe(0);
    expect(ship.route).toEqual([]);
  });

  it('waits at the chosen exchange and only books compatible space as it becomes free', () => {
    const { state, ship, mine, corp, send, until, run, info } = shop(mode, { wire: 158 });
    sell(state, 6, 1);
    send(buy(ship.id, 6, 1));
    run(40);
    expect(info()?.status).toBe('Waiting for range');
    expect(ship.route).toEqual([]);
    expect(corp.transfers).toHaveLength(0);
    park(state, ship, 1);
    until(() => cargoOf(ship)[indexOf.wire] === 160);
    run(30);
    expect(info()).toMatchObject({ status: 'Waiting for space', delivered: 2 });
    expect(mine.stock[1][indexOf.wire]).toBe(4);
    send({ type: 'unload', station: 1, loads: [{ ship: ship.id, goods: { wire: 5 } }] });
    until(() => corp.purchases?.[0]?.delivered === 6 && !corp.transfers.length);
    expect(cargoOf(ship)[indexOf.wire]).toBe(159);
    expect(mine.stock[1][indexOf.wire]).toBe(5);
  });

  it('separates stopping pickup from the remaining bid and finishes carried units', () => {
    const { state, ship, mine, corp, send, until, run, info } = shop(mode);
    // One wave of 30 carriers can collect 150. Leave seven units behind.
    sell(state, 157);
    send({ ...buy(ship.id, 170), kind: 'limit', limit: 100, maxSpend: null });
    until(() => corp.bots.some((b) => b.job?.parcels && b.n));
    const carried = corp.bots.reduce((n, b) => n + (b.job?.parcels ? b.n : 0), 0);
    expect(carried).toBeGreaterThan(0);
    expect(carried).toBeLessThan(157);
    send({ type: 'routePurchase', ship: null, order: 1 });
    expect(mine.cashHeld).toBe(1300);
    expect(freeGoods(state, 0, 0, indexOf.wire)).toBe(157 - carried);
    sell(state, 13);
    run(300);
    expect(info()).toMatchObject({ paid: 170, ship: null, delivered: carried });
    expect(cargoOf(ship)[indexOf.wire]).toBe(carried);
    expect(mine.stock[0][indexOf.wire]).toBe(170 - carried);
  });

  it('protects a waiting purchase from other orders, handles a departing ship and reroutes only pending loads', () => {
    const { state, ship, send, corp, until, run, info } = shop(mode);
    const next = shipAt(state, 0, layout);
    next.y += 22 * CELL;
    sell(state, 6);
    send(buy(ship.id, 6));
    until(() => corp.bots.some((b) => b.job?.transfer && !b.n));
    ship.x += 100 * CELL;
    run(2);
    expect(info()?.status).toBe('Waiting for range');
    expect(perform(state, 0, { type: 'pickup', station: 0, ship: next.id, qty: 1, good: 'wire' })).toMatchObject({ code: 'noGoods' });
    expect(perform(state, 0, { type: 'routePurchase', order: 1, ship: state.hulls.find((h) => h.owner === 1)!.id })).toMatchObject({ code: 'noShip' });
    send({ type: 'routePurchase', order: 1, ship: next.id });
    until(() => cargoOf(next)[indexOf.wire] === 6);
    expect(cargoOf(ship)[indexOf.wire]).toBe(0);
    expect(info()?.delivered).toBe(6);
  });

  it('reserves only selected receipts, rolls back stale batches and reconciles ordinary manual pickup', () => {
    const { state, ship, mine, send, until, info } = shop(mode);
    sell(state, 12);
    send(buy(null, 5));
    send(buy(null, 7));
    const lines = [{ order: 2, fill: 2, trip: 0, qty: 4 }, { order: 1, fill: 1, trip: 0, qty: 3 }];
    const command = { type: 'collectPurchases', station: 0, ship: ship.id, lines } as const;
    expect(perform(state, 0, { ...command, lines: [lines[0], { ...lines[1], fill: 2 }] })).toMatchObject({ code: 'noGoods' });
    expect(info(2)?.available[0].qty).toBe(7);
    send(command);
    expect(perform(state, 0, command)).toMatchObject({ code: 'noGoods' });
    expect(info(2)?.available[0].qty).toBe(3);
    send({ type: 'cancelTransfer', transfer: 1 });
    expect(info(2)?.available[0].qty).toBe(7);
    send({ type: 'pickup', station: 0, ship: ship.id, good: 'wire', qty: 4 });
    until(() => cargoOf(ship)[indexOf.wire] === 7);
    expect(info(1)?.delivered).toBe(5);
    expect(info(2)?.delivered).toBe(2);
    expect(mine.stock[0][indexOf.wire]).toBe(5);
    expect(info(2)?.available).toEqual([{ fill: 2, trip: 0, qty: 5 }]);
  });

  it('retains a paid freight delivery across ship loss, reassigns it and replays deterministically', () => {
    const { state, ship, send, run, info, mine, until } = shop(mode);
    const next = shipAt(state, 0, layout);
    next.y += 19 * CELL;
    sell(state, 6, 1);
    send(buy(ship.id, 6));
    abandon(state, ship);
    run(10);
    expect(info()).toMatchObject({ status: 'Ship lost', ship: null, transit: 6 });
    send({ type: 'routePurchase', order: 1, ship: next.id });
    const clone = JSON.parse(JSON.stringify(state)) as State;
    upgrade(clone);
    until(() => cargoOf(next)[indexOf.wire] === 6);
    while (clone.tick < state.tick) step(clone);
    clean(clone);
    expect(hashOf(clone)).toBe(hashOf(state));
    expect(mine.incoming).toBe(0);
    expect(info()?.status).toBe('Complete');
  });

  it('replays one guest envelope with cargo in hand and after completion', async () => {
    const { state } = shop(mode);
    const ship = state.hulls.find((h) => h.owner === 1)!;
    park(state, ship, 0);
    sell(state, 3, 0, 100, 'wire', 0);
    const start = state.accounts[1].cash;
    const command = buy(ship.id, 3);
    const msg = { match: state.match, seat: 1, seq: 1, command, id: 'load-1', hash: payloadHash(command) };
    const store = new MemoryStore();
    const host = new Authority(state, [0, 1].map(() => ({ last: 0, receipts: [] })),
      { match: state.match, title: '', names: [], mode: 'host', phase: 'playing', updated: 0, tick: 0, devices: [] }, store);
    await host.flush(true);
    const answer = host.submit(1, msg);
    await host.flush();
    const receipt = await answer;
    expect(receipt.ok).toBe(true);
    const carrying = () => state.corps[1].bots.some((b) => b.n && b.job?.parcels);
    for (let i = 0; i < 260 && !carrying(); i++) host.tick();
    expect(carrying()).toBe(true);
    await host.flush(true);
    const back = await Authority.restore(store, state.match);
    expect(await back.submit(1, msg)).toEqual(receipt);
    for (let i = 0; i < 220; i++) back.tick();
    await back.flush(true);
    const again = await Authority.restore(store, state.match);
    expect(await again.submit(1, msg)).toEqual(receipt);
    expect(again.state.accounts[1]).toMatchObject({ cash: start - 300, nextOrder: 2 });
    expect(viewFor(again.state, 1).me.purchases?.[1]).toMatchObject({ paid: 3, delivered: 3, status: 'Complete' });
    clean(again.state);
  });

  it('keeps the guest destination private and loads once after reconnecting', async () => {
    const table = openTable();
    let id = 0;
    await table.start({ mode, rivals: 0 }, (state) => {
      quiet(state);
      const hull = state.hulls.find((h) => h.owner === 1)!;
      id = hull.id;
      park(state, hull, 0);
      sell(state, 4, 0, 100, 'wire', 0);
    });
    const before = table.guest.view!.me.cash;
    const receipt = table.guest.send(buy(id, 4));
    await table.advance(8);
    expect(await receipt).toMatchObject({ ok: true });
    expect(table.guest.view!.me.purchases?.[1]?.paid).toBe(4);
    expect(table.host.view!.me.purchases).toBeUndefined();
    await table.guest.close();
    await table.advance(3);
    await table.reopenGuest();
    await table.pair();
    await table.advance(4);
    table.host.resume();
    table.guest.resume();
    await table.advance(160);
    const me = table.guest.view!.me;
    expect(me.purchases?.[1]).toMatchObject({ status: 'Complete', delivered: 4, paid: 4, ship: id });
    expect(me.cash).toBe(before - 400);
    expect(Object.keys(me.orders)).toEqual(['1']);
    await table.guest.close();
    await table.host.close();
  });
});
