import { afterEach, describe, expect, it, vi } from 'vitest';
import { TICK_RATE, payloadHash, type Command } from '../../src/games/belt-foundry/shared';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { ageVolumes } from '../../src/games/belt-foundry/core/volume';
import { withMarket60 } from '../../src/games/belt-foundry/core/market';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { Authority, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { Bridge } from '../../src/games/belt-foundry/ui/bridge';
import { outcome, PAGES } from '../../src/games/belt-foundry/ui/outcome';
import { priceSeries, tradeDetail } from '../../src/games/belt-foundry/ui/price-detail';
import { endow, quiet } from './settled';
import { Scene } from './scene';

const minute = TICK_RATE * 60;
afterEach(() => vi.unstubAllGlobals());

function fill(s: State, tick: number, price: number, qty = 1) {
  s.tick = tick;
  for (const side of ['sell', 'buy'] as const) {
    const r = perform(s, side === 'sell' ? 1 : 0, { type: 'placeOrder', kind: 'limit', side, good: 'steel',
      station: 0, qty, limit: price, stop: null, maxSpend: null });
    expect(r).toMatchObject({ ok: true, made: { type: 'order', filled: side === 'buy' ? qty : 0 } });
  }
}
function trades(s: State, count: number) {
  quiet(s);
  endow(s, 1, 'steel', count + 5);
  for (let i = 0; i < count; i++) fill(s, i * minute, 100 + i);
}
const finish = (s: State, min: number) => {
  s.tick = min * minute;
  s.result = { reason: s.colony ? 'cash' : 'project', tick: s.tick, winners: [0] };
  return viewFor(s, 0);
};

describe.each(['warp', 'colony'] as const)('end report %s', mode => {
  it.each([30, 40, 50])('keeps first/last prints, volume and genuine gaps over %i minutes', minutes => {
    const { state } = new Scene({ mode, players: 2 });
    trades(state, 1);
    fill(state, 3, 123, 2);
    fill(state, (minutes - 1) * minute, 240);
    const view = finish(state, minutes);
    const report = outcome(view, 'goods');
    expect(report).toContain('data-do="inspectPrice:steel"');
    expect(Object.keys(PAGES)).toEqual(['overall','goods','trade','fights','ships']);
    expect(outcome(view, 'ships')).toContain('inspectHull:');
    expect(priceSeries(view.market.steel, view.tick)).toMatchObject({
      units: 4, partial: false, points: [[0,123,3],[(minutes - 1) * minute,240,1]],
    });
    const html = tradeDetail(view, 'steel');
    expect(html).toContain('1.23 → 2.40 cr/unit · 4 units');
    expect(html).toContain(minutes + ':00');
    expect(html).not.toContain('<line ');
    expect(tradeDetail(view, 'wire')).toContain('No exchange trades');
  });

  it('compacts only old fills and leaves the live depth and the 60 latest candles intact', () => {
    const { state } = new Scene({ mode, players: 2 });
    trades(state, 175);
    const live = viewFor(state, 1).market.steel;
    expect(live.candles.length).toBe(60);
    expect(live.earlier).toBeUndefined();
    const end = finish(JSON.parse(JSON.stringify(state)), 176);
    const book = end.market.steel;
    expect(book.candles).toEqual(live.candles);
    expect(book.earlier!.bars.length).toBeLessThanOrEqual(60);
    expect(book.earlier!.span).toBe(2 * minute);
    const chart = priceSeries(book, end.tick);
    expect(chart.units).toBe(book.volume);
    expect(chart.points[0]).toEqual([0, 101, 2]);
    expect(chart.points.at(-1)).toEqual([174 * minute, 274, 1]);
    expect(chart.points.length).toBeLessThanOrEqual(90);
  });

  it('labels old partial history, never filling it with the report valuation', () => {
    const { state } = new Scene({ mode, players: 2 });
    withMarket60(() => trades(state, 65));
    const end = finish(state, 66);
    expect(end.market.steel.earlier).toBeUndefined();
    expect(tradeDetail(end, 'steel')).toContain('Earlier trades unavailable');
    expect(priceSeries(end.market.steel, end.tick).points[0]).toEqual([5 * minute, 105, 1]);
    end.market.steel.candles = [];
    expect(tradeDetail(end, 'steel')).toContain('history unavailable');
  });

  it('restores a 29.60 journal that evicted its first minute, then archives only new overflow', async () => {
    const { state } = new Scene({ mode, players: 2 });
    trades(state, 60);
    state.tick = 60 * minute;
    ageVolumes(state); // A normal tick ages the volume ledger before a checkpoint.
    const store = new MemoryStore(), { match } = state;
    const host = new Authority(state, [0, 1].map(() => ({ last: 0, receipts: [] })),
      { match, phase: 'playing', tick: state.tick, title: '', mode: 'host', names: ['One', 'Two'], updated: 0, devices: [] }, store);
    await host.flush(true);
    for (const seat of [1, 0]) {
      const command: Command = { type: 'placeOrder', kind: 'limit', station: 0, good: 'steel',
        side: seat ? 'sell' : 'buy', qty: 1, limit: 340, stop: null, maxSpend: null };
      const sent = withMarket60(() => host.submit(seat, { match, seat, id: 'fill-' + seat, seq: 1, command, hash: payloadHash(command) }));
      await host.flush();
      expect((await sent).ok).toBe(true);
    }
    const row = (await store.load(match))!;
    expect(row.journal.filter(r => r.action)).toHaveLength(2);
    row.checkpoint!.rules = '29.60';
    await store.commit(match, { checkpoint: row.checkpoint! });
    expect(goesBack(row)).toBe(0);
    const back = await Authority.restore(store, match);
    expect(back.state).toEqual(state);
    expect(hashOf(back.state)).toBe(hashOf(state));
    fill(back.state, 61 * minute, 344);
    const book = finish(back.state, 62).market.steel;
    expect(book.earlier?.bars).toEqual([[minute, 101, 1]]);
    expect(priceSeries(book, 62 * minute).partial).toBe(true);
  });
  it('replicates the archive to both results and reopens the same guest chart offline', async () => {
    const table = openTable();
    await table.start({ mode, rivals: 0 }, state => {
      trades(state, 70);
      if (state.colony) state.colony.clock.ends = state.tick + 25;
    });
    if (mode === 'warp') for (const phone of [table.host, table.guest]) void phone.send({ type: 'concede' });
    await table.advance(40);
    const view = table.guest.view!;
    expect(view.result).toBeTruthy();
    expect(view.market.steel).toEqual(table.host.view!.market.steel);
    expect(view.market.steel.earlier?.bars[0]).toEqual([0, 100, 1]);
    const detail = tradeDetail(view, 'steel');
    await table.guest.close();
    await table.host.close();
    await table.reopenGuest();
    expect(tradeDetail(table.guest.view!, 'steel')).toBe(detail);
  }, 30000);
});

it('keeps elapsed time through a Colony extension and restores without starting a second series', () => {
  const { state } = new Scene({ mode: 'colony', players: 2 });
  trades(state, 50);
  finish(state, 50);
  expect(perform(state, 0, { type: 'extend' }).ok).toBe(true);
  const back: State = JSON.parse(JSON.stringify(state));
  expect(back.colony!.clock.ends).toBe(70 * minute);
  fill(back, 69 * minute, 720);
  const v = finish(back, 70);
  expect(priceSeries(v.market.steel, v.tick).units).toBe(51);
  expect(tradeDetail(v, 'steel')).toContain('70:00');
});

it('opens only the chosen row in a read-only report, then closes without replacing the scroller', () => {
  const { state } = new Scene({ players: 2 });
  trades(state, 2);
  const v = finish(state, 30);
  const goods = outcome(v, 'goods');
  const key = goods.match(/data-do="(inspectPrice:steel)"/)![1];
  const sheet = { scrollTop: 153, scrollLeft: 18 };
  const modal = { setAttribute() {}, showModal: vi.fn(), querySelector: () => null,
    innerHTML: '', classList: { add() {} }, remove: vi.fn(), close() { this.onclose(); }, onclose() {},
    onclick: (_: unknown) => {} };
  vi.stubGlobal('document', { createElement: () => modal });
  vi.stubGlobal('ResizeObserver', class { disconnect() {} });
  const append = vi.fn();
  const bridge = Object.assign(Object.create(Bridge.prototype), {
    state: { ship: -1 }, page: 'goods', view: v, signal: new AbortController().signal,
    query: (selector: string) => selector === '.console' ? { querySelector: (s: string) => s === '.scroll' ? sheet : null, append } : sheet, render: vi.fn(), session: { send: vi.fn() },
  });
  bridge.run(key);
  expect(modal.showModal).toHaveBeenCalledOnce();
  expect(modal.innerHTML).toContain('1.00 → 1.01');
  expect(modal.innerHTML).toContain('priceBack');
  modal.onclick({ stopPropagation() {}, target: { closest: () => ({ dataset: { do: 'priceBack' } }) } });
  expect(modal.remove).toHaveBeenCalledOnce();
  expect(bridge.page).toBe('goods');
  expect(bridge.render).not.toHaveBeenCalled();
  expect(sheet).toEqual({ scrollTop: 153, scrollLeft: 18 });
  expect(bridge.session.send).not.toHaveBeenCalled();
});
