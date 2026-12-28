import { describe, expect, it } from 'vitest';
import { exchanges, quote, CELL, GOODS, payloadHash, type GameMode } from '../../src/games/belt-foundry/shared';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { inventory, hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { indexOf } from '../../src/games/belt-foundry/core/bag';
import { placeOrder } from '../../src/games/belt-foundry/core/market';
import type { State } from '../../src/games/belt-foundry/core/state';
import { Authority, RULES } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { tripsOf, placeOf, onTheWay } from '../../src/games/belt-foundry/ui/freight';
import { stops } from '../../src/games/belt-foundry/ui/station';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { step } from '../../src/games/belt-foundry/core/step';
import { bestStation } from '../../src/games/belt-foundry/core/rivals/trade';
import { newMind, survey } from '../../src/games/belt-foundry/core/rivals/survey';
import { newColonyMind } from '../../src/games/belt-foundry/core/rivals/colony/mind';
import { colonySurvey } from '../../src/games/belt-foundry/core/rivals/colony/survey';
import { model, options, root } from '../../src/games/belt-foundry/core/rivals/colony/plan';
import { read } from '../../src/games/belt-foundry/core/rivals/colony/read';
import { ferry } from '../../src/games/belt-foundry/core/rivals/courier';
import { runTraders } from '../../src/games/belt-foundry/core/traders';
import { MAP } from '../../src/games/belt-foundry/core/rules';
import { runPeople } from '../../src/games/belt-foundry/core/colony/people';

const pair = { ...MAP, stations: { ...MAP.stations!, three: false } };
const setup = (mode: GameMode) => ({ match: 'triangle', seed: 7, mode,
  players: [0, 1, 2, 3].map(i => ({ name: 'Company ' + i, human: true })) });
const g = indexOf.iron;
function ship(s: State) {
  const maker = s.accounts.findIndex(a => a.kind === 'maker' && a.stock[0][g] >= 70);
  expect(maker).toBeGreaterThan(0);
  const post = (owner: number, station: number, qty: number, limit: number) => placeOrder(s, owner, { side: owner === maker ? 'sell' : 'buy', kind: 'limit', good: g, station, qty, limit, maxSpend: null, stop: null });
  expect(post(maker, 0, 70, 100).ok).toBe(true);
  expect(post(maker, 1, 15, 300).ok).toBe(true);
  expect(post(maker, 2, 5, 100).ok).toBe(true);
  const v = viewFor(s, 1);
  const freight = new Map<number, number>();
  expect(quote(v.market.iron, 'buy', 2, 90, { freight }).apart).toBe(85);
  expect([...freight]).toEqual([[0, 70], [1, 15]]);
  expect(stops(v)[2].wait(85, freight)).toBe(50);
  expect(post(1, 2, 90, 300)).toMatchObject({ ok: true, order: { cash: 12000, filled: 90 } });
}
const clean = (state: State) => expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
for (const mode of ['warp', 'colony'] as const)
  describe('three exchanges in ' + mode, () => {
    it('preserves material endowments, company spawns, ore, field names, outer town and practice', () => {
      const game = setup(mode);
      const before = newMatch(game, pair);
      const s = newMatch(game);
      expect(exchanges(s.world)).toBe(3);
      expect(s.rocks).toEqual(before.rocks);
      expect(s.hulls).toEqual(before.hulls);
      expect(s.streams).toEqual(before.streams);
      expect(s.world.zones).toEqual(before.world.zones);
      expect(s.startingMap!.regions).toEqual(before.startingMap!.regions);
      expect(s.startingMap!.stations).toEqual(s.world.stations);
      expect(s.accounts.map(a => a.cash)).toEqual(before.accounts.map(a => a.cash));
      expect(s.accounts.map(a => GOODS.map((_, i) => a.stock.reduce((n, b) => n + b[i], 0))))
        .toEqual(before.accounts.map(a => GOODS.map((_, i) => a.stock.reduce((n, b) => n + b[i], 0))));
      expect(inventory(s)).toEqual(inventory(before));
      expect(s.firms!.map(f => f.station)).toEqual([0, 1, 2]);
      if (mode === 'colony') {
        expect(s.world.stations[3].colony).toBe(true);
        expect(s.colony!.people.groups).toEqual(before.colony!.people.groups);
        expect(s.colony!.station).toBe(3);
      }
      const training = newMatch({ ...game, practice: true });
      expect(training.practice).toBe(true);
      expect(exchanges(training.world)).toBeLessThan(3);
      clean(s);
    }, 30000);
    it('fills the real shared maker bid at Depot 3 without cash duplication or a second freight leg', () => {
      const s = newMatch(setup(mode));
      // Give each maker its first scheduled turn quoting iron. No player, firm or contract orders.
      for (; s.tick <= 2 * g + 1; s.tick++) runTraders(s);
      const book = s.books[g], buyer = book.bids[0];
      expect(buyer).toMatchObject({ station: 0, limit: 550 });
      expect(new Set(book.bids.map(b => b.owner))).toEqual(new Set([buyer.owner]));
      const maker = s.accounts[buyer.owner];
      expect(maker.kind).toBe('maker');
      expect(maker.cashHeld).toBeGreaterThanOrEqual(1650);
      const goods = inventory(s);
      for (const side of ['buy', 'sell'] as const) {
        const price = side === 'buy' ? 650 : 550;
        const amount = side === 'buy' ? 3 : -3;
        const preview = quote(viewFor(s, 0).market.iron, side, 2, 3);
        expect(preview).toMatchObject({ filled: 3, apart: 0, cash: 3 * price, left: 0 });
        const before = structuredClone(s.accounts);
        const volume = book.volume;
        expect(perform(s, 0, { type: 'placeOrder', kind: 'market', side, good: 'iron', station: 2,
          qty: 3, limit: null, stop: null, maxSpend: null })).toMatchObject({ ok: true, made: { filled: 3, cash: 3 * price, open: 0 } });
        expect(book.trades.at(-1)).toEqual([s.tick, price, 3, side, 2]);
        expect(book.volume).toBe(volume + 3);
        for (const [i, a] of s.accounts.entries()) {
          const delta = i === 0 ? amount : i === buyer.owner ? -amount : 0;
          expect(a.cash).toBe(before[i].cash - delta * price);
          expect(a.fills.length).toBe(before[i].fills.length + Number(delta !== 0));
          if (delta) expect(a.fills.at(-1)).toMatchObject({ station: 2, qty: 3, price, side: delta > 0 ? 'buy' : 'sell' });
          if (delta) before[i].stock[2][g] += delta;
          expect(a.stock).toEqual(before[i].stock);
        }
        expect(maker.cashHeld).toBe(before[buyer.owner].cashHeld - (side === 'sell' ? 1650 : 0));
        expect(maker.incoming).toBe(before[buyer.owner].incoming - (side === 'sell' ? 3 : 0));
        expect(s.freight.trips).toEqual([]);
        expect(inventory(s)).toEqual(goods);
        clean(s);
      }
    }, 30000);
    it('tracks parallel cargo by sailing, keeps other owners private and rounds the quasar', () => {
      const s = newMatch(setup(mode));
      ship(s);
      const v = viewFor(s, 1);
      const trips = tripsOf(v);
      expect(trips.map(t => [t.from, t.to, t.due])).toEqual([[0, 2, 400], [0, 2, 500], [1, 2, 400]]);
      expect(stops(v).map(d => d.name)).toEqual(['Depot 1', 'Depot 2', 'Depot 3']);
      const panel = (i: number) => onTheWay(v, 2, trips[i]);
      expect(panel(0)).toContain('40 iron');
      expect(panel(0)).not.toContain('15 iron');
      expect(panel(2)).toContain('15 iron');
      expect(panel(2)).not.toContain('40 iron');
      expect(onTheWay(viewFor(s, 0), 2, trips[0])).toBe('');
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++)
          if (a !== b)
            for (let tick = 0; tick <= 400; tick += 10) {
              const point = placeOf({ from: a, to: b, left: 100, due: 400 }, v.map, tick);
              expect(Math.hypot(point.x, point.y)).toBeGreaterThan(150 * CELL);
            }
      clean(s);
    }, 30000);
    it('keeps the guest purchase and a live guest bid through host reload and delivery', async () => {
      const table = openTable();
      await table.start({ mode, rivals: 0, seed: 7 }, ship);
      const v = () => table.guest.view!;
      expect(exchanges(v().map)).toBe(3);
      expect(v().me.depot.stations[2].stock.iron).toBe(5);
      expect(v().me.depot.incoming).toBe(85);
      expect(Object.keys(table.host.view!.me.freight ?? {})).toHaveLength(0);
      const send = table.guest.send({ type: 'placeOrder', side: 'buy', kind: 'limit', good: 'copper', qty: 1, limit: 1, station: 2, stop: null, maxSpend: null });
      await table.advance(10);
      expect(await send).toMatchObject({ ok: true });
      expect(v().me.cashHeld).toBe(1);
      await table.host.close();
      await table.advance(3);
      await table.reopenHost();
      await table.pair();
      await table.advance(4);
      table.host.resume();
      table.guest.resume();
      await table.advance(520);
      expect(v().seat).toBe(1);
      expect(v().me.depot.stations[2].stock.iron).toBe(90);
      expect(v().me.depot.incoming).toBe(1);
      expect(v().me.cashHeld).toBe(1);
      expect(v().me.cash).toBe(88000);
      await table.guest.close();
      await table.host.close();
      const saved = await Authority.restore(table.phones.host.store, 'table');
      expect(saved.state.corps[1].tally!.depots[2][g]).toEqual([[45, 100], [15, 300], [30, 100]]);
      clean(saved.state);
    }, 60000);
    for (const thirdExchange of [false, true])
      it('replays a real journal and deduplicates a ticket with ' + (thirdExchange ? 3 : 2) + ' exchanges', async () => {
        const s = newMatch(setup(mode), thirdExchange ? MAP : pair);
        if (thirdExchange)
          ship(s);
        const match = s.match, store = new MemoryStore();
        const station = thirdExchange ? 2 : 1;
        const command = { type: 'placeOrder', side: 'buy', kind: 'limit', good: 'copper', qty: 2, limit: 1, station, stop: null, maxSpend: null } as const;
        const envelope = { command, match, seat: 0, seq: 1, id: 'buy', hash: payloadHash(command) };
        await store.commit(match, {
          slot: { match, title: 'Trial', mode: 'solo', names: [], updated: 0, tick: 0, phase: 'playing', devices: [] },
          checkpoint: { state: JSON.stringify(s), tick: 0, after: 0, rules: thirdExchange ? RULES : '24.47', seats: s.corps.map(() => ({ last: 0, receipts: [] })) },
          journal: [],
        });
        const host = await Authority.restore(store, match);
        await host.flush();
        for (let t = 0; t < 57; t++)
          host.tick();
        const pending = host.submit(0, envelope);
        await host.flush();
        const receipt = await pending;
        expect(receipt.ok).toBe(true);
        for (let t = 0; t < 33; t++)
          host.tick();
        await host.flush();
        expect((await store.load(match))!.journal.some(j => j.action)).toBe(true);
        const again = await Authority.restore(store, match);
        expect(hashOf(again.state)).toBe(hashOf(host.state));
        expect(await again.submit(0, envelope)).toEqual(receipt);
        expect(again.state.accounts[0].cashHeld).toBe(2);
        for (let t = 0; t < 420; t++) {
          host.tick();
          again.tick();
        }
        expect(hashOf(again.state)).toBe(hashOf(host.state));
        expect(exchanges(again.state.world)).toBe(station + 1);
        clean(again.state);
      }, 60000);
  });

it('rotates two original passenger clocks across three queues without increasing the total intake or waiting capacity', () => {
  const before = newMatch(setup('colony'), pair), after = newMatch(setup('colony'));
  const cohorts = [0, 0, 0];
  for (let i = 0; i < 45; i++) {
    expect(after.colony!.people.groups).toEqual(before.colony!.people.groups);
    for (const state of [before, after]) {
      const colony = state.colony!;
      state.tick = Math.min(...colony.people.groups);
      colony.people.list = [];
      runPeople(state, colony);
    }
    expect(after.colony!.people.list.length).toBe(before.colony!.people.list.length);
    expect(after.streams.people).toBe(before.streams.people);
    const { at } = after.colony!.people.list[0];
    if (at.on !== 'exchange') throw Error('expected waiting passengers');
    cohorts[at.station]++;
  }
  expect(cohorts).toEqual([15, 15, 15]);
  for (const state of [before, after]) {
    const colony = state.colony!;
    for (let i = 0; i < 100; i++) {
      state.tick = Math.min(...colony.people.groups);
      runPeople(state, colony);
    }
    expect(colony.people.list).toHaveLength(120);
  }
}, 30000);

it('lets rivals choose Depot 3 and keeps the Colony out of exchange sales', () => {
  for (const mode of ['warp', 'colony'] as const) {
    const state = newMatch({ ...setup(mode), players: [{ name: 'Pilot', human: true }] });
    for (let i = 0; i < 60; i++) step(state);
    const view = viewFor(state, 0);
    if (mode === 'warp') {
      expect(bestStation(survey(view, newMind())!).station).toBe(2);
      continue;
    }
    const mind = newColonyMind(), crew = colonySurvey(view, mind)!;
    const facts = read(view, mind, crew.ship, crew, 2400);
    const m = model(facts);
    expect(options(m, root(m)).flatMap(a => a.do === 'sell' ? [a.station] : [])).toEqual([0, 1, 2]);
    expect(facts.stations.reduce((n, s) => n + s.comes, 0)).toBeCloseTo(0.1);
    // Test the decision boundary at the destination using only this seat's local view.
    const boat = crew.courier!.ship, town = view.colony!.station;
    Object.assign(boat, { x: view.map.stations[town].x, y: view.map.stations[town].y });
    boat.near.station = town;
    boat.cargo.stock = { iron: 20 };
    const [job] = ferry(crew, crew.keeps);
    expect(job).toMatchObject({ type: 'visitDepot', station: expect.any(Number) });
    if (job?.type === 'visitDepot') expect([0, 1, 2]).toContain(job.station);
  }
}, 30000);
