import { describe, expect, it } from 'vitest';
import { CELL, DEPOT_BOTS, payloadHash, type Command, type GameMode, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { hashOf, inventory, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { indexOf } from '../../src/games/belt-foundry/core/bag';
import { runCrew } from '../../src/games/belt-foundry/core/crew';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { freeSpace } from '../../src/games/belt-foundry/core/market';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { countPosts } from '../../src/games/belt-foundry/core/staff';
import type { State } from '../../src/games/belt-foundry/core/state';
import { withShipCrews60 } from '../../src/games/belt-foundry/core/transfer-history';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { transfers } from '../../src/games/belt-foundry/ui/controls';
import { ShipSale } from '../../src/games/belt-foundry/ui/ship-sale';
import { along, park, shipAt } from './colony/people-ships';
import { endow, quiet } from './settled';

const layout = along(['command', 'smallStorage', 'smallStorage']);
const { steel, wire } = indexOf;
function trial(mode: GameMode) {
  const s = newMatch({ match: 'workers', mode, seed: 83, players: ['A','B'].map(name => ({ name, human: true })) });
  quiet(s);
  return s;
}
const workers = (s: State, station = 0) => s.corps.flatMap(c => c.bots.filter(b => b.depot === station));
const ok = (s: State, seat: number, cmd: Command) => expect(perform(s, seat, cmd)).toMatchObject({ ok: true });
function clean(s: State) {
  expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
}
function tick(s: State) {
  s.tick++;
  countPosts(s);
  runCrew(s);
}
function until(s: State, done: () => boolean) {
  for (let i = 0; i < 1300 && !done(); i++) tick(s);
  expect(done()).toBe(true);
  clean(s);
}
const load = (ship: number, qty: number, station = 0) => ({ type: 'pickup', station, ship, good: 'wire', qty } as const);
const unload = (ship: number, n: number, station = 0): Command => ({ type: 'unload', station, loads: [{ship, goods: {steel: n}}] });

describe.each(['warp', 'colony'] as const)('%s depot crew', mode => {
  it('shares 30 physical workers between companies and directions on ships without bots', () => {
    const s = trial(mode);
    expect(s.depotCrews).toHaveLength(3);
    expect(DEPOT_BOTS).toBe(30);
    const ships = [0,1].map(i => {
      const h = shipAt(s, 0, layout, {steel: 120}, i);
      if (i) h.y += 16 * CELL;
      endow(s, i, 'wire', 120);
      ok(s, i, load(h.id, 120));
      ok(s, i, unload(h.id, 120));
      expect(perform(s, i, unload(h.id, 1))).toMatchObject({ code: 'noCargo' });
      expect(perform(s, i, load(h.id, 1))).toMatchObject({ code: 'noGoods' });
      return h;
    });
    const all = inventory(s);
    tick(s);
    const bots = workers(s);
    expect(bots).toHaveLength(30);
    expect(new Set(bots.map(b => b.id)).size).toBe(30);
    expect(bots.every(b => b.n === 0)).toBe(true);
    for (const [i, h] of ships.entries()) {
      const v = viewFor(s, i);
      expect((v.ships[h.id] as OwnShipView).crew.bots).toBe(0);
      expect(Object.values(v.bots).filter(b => b.depot === 0)).toHaveLength(15);
      expect(Object.values(v.me.transfers).map(t => t.depotBots)).toEqual([8,7]);
      expect(transfers(v)).toContain('8/30 depot bots');
      expect(s.corps[i].bots.some(b => b.depot === undefined && b.job?.transfer)).toBe(false);
      expect(cargoOf(h)[steel]).toBe(120);
    }
    until(s, () => workers(s).some(b => b.n && b.at.on === 'space'));
    expect(workers(s).some(b => b.n && b.n <= 5 && b.good === wire)).toBe(true);
    expect(inventory(s)).toEqual(all);
    const back: State = JSON.parse(JSON.stringify(s));
    for (const state of [s, back]) {
      until(state, () => !workers(state).length && state.corps.every(c => !c.transfers.length));
      expect(inventory(state)).toEqual(all);
      for (const [seat, h] of ships.entries()) {
        const cargo = cargoOf(state.hulls.find(b => b.id === h.id)!);
        expect([cargo[steel],cargo[wire]]).toEqual([0,120]);
        expect(state.accounts[seat].stock[0][steel]).toBe(120);
      }
    }
    expect(hashOf(back)).toEqual(hashOf(s));
  });

  it('has a separate pool at each exchange, cancels empty trips and keeps the space for a loaded return', () => {
    const s = trial(mode);
    const ships = [0, 1, 2].map(station => {
      const h = shipAt(s, station, layout, {steel: 160});
      ok(s, 0, unload(h.id, 160, station));
      return h;
    });
    const all = inventory(s);
    tick(s);
    const assigned = [0,1,2].flatMap(d => workers(s,d));
    expect(assigned).toHaveLength(90);
    expect(new Set(assigned.map(b => b.id)).size).toBe(90);
    expect(assigned.every(b => b.at.on === 'space' && !b.n)).toBe(true);
    for (const t of [...s.corps[0].transfers]) ok(s, 0, {type:'cancelTransfer', transfer:t.id});
    expect(workers(s)).toHaveLength(30);
    until(s, () => ![0,1,2].some(i => workers(s,i).length));
    expect(inventory(s)).toEqual(all);
    expect(ships.map(h => cargoOf(h)[steel])).toEqual([160,160,160]);
    const h = ships[0];
    endow(s, 0, 'wire', 10);
    s.accounts[0].capacity -= freeSpace(s, 0);
    ok(s, 0, load(h.id,10));
    until(s, () => workers(s).some(b => b.n && b.at.on === 'space'));
    expect(s.accounts[0].stock[0][wire]).toBe(0);
    expect(freeSpace(s, 0)).toBe(0);
    expect(perform(s, 0, unload(h.id, 1))).toMatchObject({code:'depotFull'});
    h.x += 140 * CELL;
    expect(perform(s, 0, load(h.id, 1))).toMatchObject({code:'outOfRange'});
    until(s, () => workers(s).some(b => b.job?.returning));
    expect(transfers(viewFor(s,0))).toContain('returning cargo');
    until(s, () => !workers(s).length);
    expect([cargoOf(h)[wire], s.accounts[0].stock[0][wire]]).toEqual([0,10]);
    expect(viewFor(s,0).me.transfers[4]).toMatchObject({state:'outOfRange', left:{wire:10}, moved:0});
    park(s,h,0);
    until(s, () => !s.corps[0].transfers.length);
    expect([cargoOf(h)[wire], s.accounts[0].stock[0][wire]]).toEqual([10,0]);
  });

  it('sells from a ship with no quarters and only moves cargo accepted by the host', () => {
    const s = trial(mode);
    const h = shipAt(s, 1, layout, {steel: 15}, 1);
    ok(s, 0, {type:'placeOrder', side:'buy', kind:'limit', good:'steel', station:1, qty:12, limit:100, stop:null, maxSpend:null});
    const sale = new ShipSale(h.id), v = viewFor(s,1), ship = v.ships[h.id] as OwnShipView;
    sale.keep('steel', 5);
    const key = sale.html(v, ship, false).match(/data-do="sellHold:all:([^"]+)"/)![1];
    const cmd = sale.command(v, 'all', key)!;
    expect(cmd.lines[0].bids).toEqual([[100,10]]);
    ok(s, 1, cmd);
    tick(s);
    expect(transfers(viewFor(s,1))).toContain('2/30 depot bots');
    expect(s.accounts[1].closed.length).toBe(0);
    until(s, () => !s.corps[1].transfers.length);
    expect(cargoOf(h)[steel]).toBe(5);
    expect(s.accounts[1].closed.at(-1)).toMatchObject({soldFrom:h.id, filled:10, cash:1000});
  });
});


it('keeps a real pool across simultaneous phone commands, host reload and guest reconnection', async () => {
  const table = openTable();
  const ids: number[] = [];
  await table.start({ mode: 'warp', rivals: 0 }, s => {
    quiet(s);
    for (const seat of [0,1]) {
      const h = shipAt(s, 0, layout, {steel:110}, seat);
      h.y += (seat ? 12 : -12) * CELL;
      ids.push(h.id);
    }
  });
  const host = table.host.send(unload(ids[0],110)), guest = table.guest.send(unload(ids[1],110));
  await table.advance(10);
  expect((await host).ok && (await guest).ok).toBe(true);
  const assigned = () => [table.host, table.guest].map(p => p.view!.me.transfers[1].depotBots!);
  const before = assigned();
  expect(before[0] + before[1]).toBe(30);
  expect(Math.min(...before)).toBeGreaterThan(0);
  expect(transfers(table.guest.view!)).toContain(before[1] + '/30 depot bots');
  await table.host.close();
  await table.advance(3);
  await table.reopenHost();
  await table.pair();
  await table.advance(4);
  table.host.resume();
  table.guest.resume();
  await table.advance(6);
  expect(assigned()).toEqual(before);
  await table.advance(420);
  expect(table.guest.view!.seat).toBe(1);
  for (const p of [table.host,table.guest]) {
    expect(p.view!.me.transfers).toEqual({});
    expect(p.view!.me.depot.stations[0].stock.steel).toBe(110);
  }
  await table.guest.close();
  await table.host.close();
  const saved = await Authority.restore(table.phones.host.store,'table');
  expect(workers(saved.state)).toHaveLength(0);
  clean(saved.state);
}, 30000);

it('replays a 29.59 journal with the original ship crew and takes over only free loads on new ticks', async () => {
  const s = trial('warp');
  const h = s.hulls.find(h => h.owner === 1)!;
  park(s,h,0);
  s.nextBot = s.depotCrews![0].first;
  delete s.depotCrews;
  const command = unload(h.id, 20);
  const store = new MemoryStore(), match = s.match;
  const host = new Authority(s, [0,1].map(() => ({last:0,receipts:[]})),
    {match, mode:'host',phase:'playing',devices:[],tick:0,title:'',names:[],updated:0},store);
  await host.flush(true);
  const request = {command, seat:1, seq:1, id:'shipCrew', match, hash:payloadHash(command)};
  const sending = withShipCrews60(() => host.submit(1,request));
  withShipCrews60(() => { for (let i=0; i<10; i++) host.tick(); });
  await host.flush();
  const receipt = await sending;
  expect(receipt.ok).toBe(true);
  expect(s.depotCrews).toBeUndefined();
  const saved = (await store.load(match))!;
  expect(saved.journal.some(j => j.action)).toBe(true);
  saved.checkpoint!.rules = '29.59';
  await store.commit(match,{checkpoint:saved.checkpoint!});
  const restored = await Authority.restore(store,match);
  expect(hashOf(restored.state)).toEqual(hashOf(s));
  expect(await restored.submit(1,request)).toEqual(receipt);
  for (let i=0; i<400; i++) restored.tick();
  expect(restored.state.accounts[1].stock[0][steel]).toBe(20);
  expect(restored.state.corps[1].transfers).toHaveLength(0);
  clean(restored.state);
}, 30000);

it('does not dispatch depot workers to the colony or ship-to-ship orders', () => {
  const s = trial('colony');
  const ship = s.hulls.find(h => h.owner === 0)!;
  park(s, ship, 3);
  expect(perform(s,0,unload(ship.id,1,3))).toMatchObject({code:'noTarget'});
  expect(perform(s,0,load(ship.id,1,3))).toMatchObject({code:'noTarget'});
  const other = shipAt(s,0,layout,{steel:5});
  park(s,ship,0);
  other.y += 18 * CELL;
  ok(s,0,{type:'transfer', from:other.id, to:ship.id, goods:{steel:5}});
  for (let i=0; i<10; i++) tick(s);
  expect(s.corps[0].bots.some(b => b.job?.transfer && b.depot === undefined)).toBe(true);
  expect(s.corps[0].bots.some(b => b.depot !== undefined)).toBe(false);
  expect(viewFor(s,0).me.transfers[1].depotBots).toBeUndefined();
  clean(s);
});
