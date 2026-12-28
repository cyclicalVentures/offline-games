import { describe, expect, it } from 'vitest';
import { CELL, parseCommand, payloadHash, usedDepot, type Command, type GameMode, type Good, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { indexOf } from '../../src/games/belt-foundry/core/bag';
import { abandon } from '../../src/games/belt-foundry/core/damage';
import { freeGoods, freeSpace } from '../../src/games/belt-foundry/core/market';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch, upgrade } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { along, park, shipAt } from './colony/people-ships';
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
    until(() => info()?.delivered === 6 && !corp.transfers.length);
    expect(cargoOf(ship)[indexOf.wire]).toBe(159);
    expect(mine.stock[1][indexOf.wire]).toBe(5);
  });

  it('separates stopping pickup from the remaining bid and finishes carried units', () => {
    const { state, ship, mine, corp, send, until, run, info } = shop(mode);
    sell(state, 47);
    send({ ...buy(ship.id, 60), kind: 'limit', limit: 100, maxSpend: null });
    until(() => corp.bots.some((b) => b.job?.parcels && b.n));
    const carried = corp.bots.reduce((n, b) => n + (b.job?.parcels ? b.n : 0), 0);
    expect(carried).toBeGreaterThan(0);
    expect(carried).toBeLessThan(47);
    send({ type: 'routePurchase', ship: null, order: 1 });
    expect(mine.cashHeld).toBe(1300);
    expect(freeGoods(state, 0, 0, indexOf.wire)).toBe(47 - carried);
    sell(state, 13);
    run(300);
    expect(info()).toMatchObject({ paid: 60, ship: null, delivered: carried });
    expect(cargoOf(ship)[indexOf.wire]).toBe(carried);
    expect(mine.stock[0][indexOf.wire]).toBe(60 - carried);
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
