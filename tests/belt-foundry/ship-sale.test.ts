import { describe, expect, it } from 'vitest';
import { parseCommand, payloadHash, type Command, type GameMode, type Good, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { indexOf, STEEL } from '../../src/games/belt-foundry/core/bag';
import { runCrew } from '../../src/games/belt-foundry/core/crew';
import { freeSpace, ordersOf } from '../../src/games/belt-foundry/core/market';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { countPosts } from '../../src/games/belt-foundry/core/staff';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { ShipSale } from '../../src/games/belt-foundry/ui/ship-sale';
import { park } from './colony/people-ships';
import { endow } from './settled';

function fixture(mode: GameMode, seat = 0) {
  const state = newMatch({ match: 'sale', seed: 7, mode, players: ['Ada', 'Bo'].map(name => ({ name, human: true })) });
  const hull = state.hulls.find(h => h.owner === seat)!;
  const id = hull.id;
  park(state, hull, 0);
  const corp = state.corps[seat], me = state.accounts[seat];
  const view = () => viewFor(state, seat);
  const sale = new ShipSale(id);
  const ship = () => view().ships[id] as OwnShipView;
  function tap(which = 'all') {
    const v = view();
    const html = sale.html(v, v.ships[id] as OwnShipView, false);
    const key = html.match(new RegExp('data-do="sellHold:' + which + ':([^"]+)"'))?.[1];
    return sale.command(v, which, key);
  }
  function send(cmd: Command, who = seat) {
    expect(parseCommand(cmd)).toEqual(cmd);
    const ack = perform(state, who, cmd);
    if (!ack.ok) throw Error(ack.code);
    return ack.made;
  }
  function bid(good: Good, qty: number, limit: number, who = 1 - seat) {
    send({ type: 'placeOrder', side: 'buy', kind: 'limit', station: 0, good, qty, limit, stop: null, maxSpend: null }, who);
    return state.accounts[who].nextOrder - 1;
  }
  function until(done: () => boolean = () => !corp.transfers.length) {
    for (let i = 0; i < 1200 && !done(); i++) {
      state.tick++;
      countPosts(state);
      runCrew(state);
    }
    expect(done()).toBe(true);
    expect(problems(state)).toEqual([]);
    expect(tallyProblems(state)).toEqual([]);
  }
  return { state, corp, hull, id, me, view, sale, ship, tap, send, bid, until };
}

describe.each(['warp','colony'] as const)('%s ship sale', mode => {
  it('checks free cargo and the selected ship, excludes a row, keeps extra units and respects full depth before our own bid', () => {
    const { id, state, sale, ship, view, me, tap, send, bid, until } = fixture(mode);
    const n = ship().cargo.stock.steel!;
    endow(state, 0, 'steel', 11);
    send({ type: 'placeOrder', kind: 'limit', side: 'sell', good: 'steel', station: 0, qty: 7, limit: 700, stop: null, maxSpend: null });
    send({ type: 'unload', station: 0, loads: [{ ship: id, goods: { steel: 3 } }] });
    bid('steel', 2, 256);
    bid('steel', n, 129);
    bid('wire', 2, 220);
    const v = view();
    const line = () => sale.plan(v, ship()).rows.find(r => r.good === 'steel')!;
    expect(line()).toMatchObject({ aboard: n, held: 3, n: n - 3, local: 11, checked: true });
    expect(tap()!.lines).toHaveLength(2);
    sale.toggle('wire');
    sale.keep('steel', 4);
    expect(line()).toMatchObject({ n: n - 7, value: 512 + (n - 9) * 129 });
    const cmd = tap()!;
    expect(cmd.lines).toEqual([{ good: 'steel', keep: 4, bids: [[256, 2], [129, n - 9]] }]);
    expect(tap('wire')).toBeUndefined();
    expect(tap('steel')).toEqual(cmd);
    send(cmd);
    expect(tap()).toBeUndefined();
    expect(perform(state, 1, cmd)).toMatchObject({ ok: false, code: 'noShip' });
    until();
    expect(ship().cargo.stock.steel).toBe(4);
    expect(me.stock[0][STEEL]).toBe(14);
    expect(me.held[0][STEEL]).toBe(7);
    expect(me.closed.at(-1)).toMatchObject({ soldFrom: id, filled: n - 7, cash: 512 + (n - 9) * 129 });
    expect(Object.values(viewFor(state, 1).me.orders).some(o => o.soldFrom === id)).toBe(false);
  });
  it('refuses changed terms as one selection, then cancels only unprotected units on arrival', () => {
    const { id, state, me, sale, corp, view, ship, bid, send, tap, until } = fixture(mode);
    bid('steel', 2, 300);
    const worse = bid('steel', 4, 200);
    bid('steel', 5, 150);
    bid('steel', 8, 190, 0);
    const wire = bid('wire', 2, 70);
    const cmd = tap()!;
    expect(cmd.lines.find(l => l.good === 'steel')?.bids).toEqual([[300,2],[200,4]]);
    const stale = sale.html(view(), ship(), false).match(/sellHold:all:([^"]+)/)![1];
    send({ type: 'cancelOrder', order: wire }, 1);
    expect(sale.command(view(), 'all', stale)).toBeUndefined();
    expect(perform(state, 0, cmd)).toMatchObject({ code: 'bidsChanged' });
    expect(corp.transfers).toHaveLength(0);
    send(tap()!);
    send({ type: 'cancelOrder', order: worse }, 1);
    until();
    expect(me.closed.at(-1)).toMatchObject({ soldFrom: id, qty: 6, filled: 2, cash: 600, why: 'ownOrder' });
    expect(me.stock[0][STEEL]).toBe(4);
    expect([...ordersOf(state, 0)].some(o => o.side === 'sell')).toBe(false);
    expect(sale.html(view(), ship(), false)).toContain('Sold 2/6');
  });
  it('rechecks the extra keep amount if a competing unload arrives before the tap', () => {
    const { state, id, ship, sale, tap, bid, send } = fixture(mode);
    bid('steel', 4, 200);
    sale.keep('steel', ship().cargo.stock.steel! - 4);
    const command = tap()!;
    send({ type: 'unload', station: 0, loads: [{ ship: id, goods: { steel: 1 } }] });
    expect(perform(state, 0, command)).toMatchObject({ code: 'noCargo' });
  });
  it('does not let a cheap last tier replace a lost high bid, even if the old minimum still clears', () => {
    const { me, bid, send, tap, until } = fixture(mode);
    const high = bid('steel', 1, 200);
    bid('steel', 5, 100);
    send(tap()!);
    send({ type: 'cancelOrder', order: high }, 1);
    until();
    expect(me.closed.at(-1)).toMatchObject({ qty: 6, filled: 0, cash: 0, why: 'price' });
    expect(me.stock[0][STEEL]).toBe(6);
  });
  it('shows empty bids and real depot capacity, and offers a route without dispatching when far away', () => {
    const { state, hull, view, sale, ship, tap, bid, send } = fixture(mode);
    expect(tap()).toBeUndefined();
    expect(sale.html(view(), ship(), false)).toContain('No bids');
    bid('steel', 10, 100);
    bid('wire', 10, 90);
    endow(state, 0, 'iron', 1997);
    expect(sale.plan(view(), ship()).qty).toBe(3);
    const small = tap()!;
    hull.x += 300000;
    expect(tap()).toBeUndefined();
    expect(sale.html(view(), ship(), false)).toContain('Fly to Depot');
    expect(perform(state, 0, small)).toMatchObject({ code: 'outOfRange' });
    park(state, hull, 0);
    send(small);
    expect(freeSpace(state, 0)).toBe(0);
    expect(tap()).toBeUndefined();
  });
  it('admits more than eight shipments in both directions, cancels separately and never promises a unit twice', () => {
    const { state, id, corp, me, ship, send, until, bid, tap } = fixture(mode);
    const start = ship().cargo.stock.steel!;
    endow(state, 0, 'wire', 1);
    const one = (n: number): Command => ({ type: 'unload', station: 0, loads: [{ ship: id, goods: { steel: n } }] });
    for (let i = 0; i < 10; i++) send(one(1));
    bid('steel', 2, 200);
    send(tap()!);
    expect(perform(state, 0, one(start - 11))).toMatchObject({ code: 'noCargo' });
    send({ type: 'pickup', station: 0, ship: id, good: 'wire', qty: 1 });
    expect(corp.transfers.length).toBe(12);
    send({ type: 'cancelTransfer', transfer: 2 });
    expect(corp.transfers.length).toBe(11);
    until();
    expect(me.stock[0][indexOf.wire]).toBe(0);
    expect(me.stock[0][STEEL]).toBe(9);
    expect(ship().cargo.stock.steel).toBe(start - 11);
  });
  it('restores the host ledger and retries the same guest tap in flight and after delivery', async () => {
    const { state, id, corp, bid, tap } = fixture(mode, 1);
    bid('steel', 7, 565);
    bid('wire', 3, 620);
    const command = tap()!;
    const envelope = { command, match: state.match, seat: 1, seq: 1, id: 'bulk', hash: payloadHash(command) };
    const store = new MemoryStore();
    const host = new Authority(state, [0, 1].map(() => ({ last: 0, receipts: [] })),
      { match: state.match, title: '', names: [], mode: 'host', phase: 'playing', updated: 0, tick: 0, devices: [] }, store);
    await host.flush(true);
    const pending = host.submit(1, envelope);
    await host.flush();
    const receipt = await pending;
    expect(receipt.ok).toBe(true);
    expect(corp.transfers).toHaveLength(2);
    for (let i = 0; i < 200 && !corp.bots.some(b => b.n && b.job?.transfer); i++) host.tick();
    expect(corp.bots.some(b => b.n && b.job?.transfer)).toBe(true);
    await host.flush(true);
    const back = await Authority.restore(store, state.match);
    expect(await back.submit(1, envelope)).toEqual(receipt);
    for (let i = 0; i < 600 && back.state.corps[1].transfers.length; i++) back.tick();
    while (back.state.tick % 10) back.tick();
    await back.flush();
    const again = await Authority.restore(store, state.match);
    expect(await again.submit(1, envelope)).toEqual(receipt);
    expect(again.state.corps[1].transfers).toHaveLength(0);
    expect(again.state.accounts[1].closed.filter(o => o.soldFrom === id)).toHaveLength(2);
    expect(problems(again.state)).toEqual([]);
    expect(tallyProblems(again.state)).toEqual([]);
  }, 30000);
});
it('rejects malformed and duplicate sale lines on the wire', () => {
  const base = { type: 'sellHold', station: 0, ship: 12 };
  const line = { good: 'steel', keep: 0, bids: [[100, 2]] };
  for (const lines of [[], [line,line], [{...line, keep: -1}], [{ ...line, extra: 3 }], [{ ...line, bids: [[1, 1],[2, 1]] }],
    [{ ...line, bids: [[0, 3]] }], [{ ...line, bids: [[5, 0]] }], [{ ...line, bids: [[100, 100001]] }]]) {
    expect(parseCommand({ ...base, lines })).toBeNull();
  }
});
