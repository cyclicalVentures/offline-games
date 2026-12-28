import { describe, expect, it, vi } from 'vitest';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { TICK_RATE, type GameMode, type Side } from '../../src/games/belt-foundry/shared';
import { Alerts, noticeText } from '../../src/games/belt-foundry/ui/match';
import { tradeBanner, tradeResult } from '../../src/games/belt-foundry/ui/order-feedback';
import { endow } from './settled';

function table(mode: GameMode) {
  const players = ['Ada', 'Ben', 'Cal'].map((name) => ({ name, human: true }));
  const state = newMatch({ match: 'alerts', mode, seed: 7, players });
  const view = (seat = 0) => viewFor(state, seat);
  const feed = (seat = 0) => Object.values(view(seat).feed).filter((n) => n.order);
  const trade = (seat: number, side: Side, qty: number, limit: number | null = null, stop: number | null = null) => {
    const kind = stop ? (limit ? 'stopLimit' : 'stop') : (limit ? 'limit' : 'market');
    expect(perform(state, seat, { type: 'placeOrder', kind, side, qty, limit, stop, maxSpend: null, good: 'steel', station: 0 })).toMatchObject({ ok: true });
  };
  const cancel = (seat: number, order: number) =>
    expect(perform(state, seat, { type: 'cancelOrder', order })).toMatchObject({ ok: true });
  return { state, view, feed, trade, cancel };
}

describe.each(['warp', 'colony'] as const)('%s private order alerts', (mode) => {
  it('returns a live inline confirmation and keeps private alerts without a duplicate toast', () => {
    const { state, view, trade } = table(mode);
    endow(state, 1, 'steel', 5);
    trade(1, 'sell', 1, 100);
    const initial = view(), bell = new Alerts(initial);
    const command = { type: 'placeOrder', kind: 'limit', side: 'buy', good: 'steel', qty: 4,
      limit: 100, station: 0, stop: null, maxSpend: null } as const;
    const receipt = { ...perform(state, 0, command), id: 'one', seq: 1, tick: state.tick };
    if (!receipt.ok) throw Error(receipt.code);
    const confirmation = { command, made: receipt.made };
    expect(tradeResult(initial, confirmation)).toBe('Buy Steel · Partial 1/4 · 1 cr · 3 open');
    bell.confirmed(command, receipt);
    expect(bell.update(view())).toBeUndefined();
    expect(bell.count(view())).toBe(1);
    state.tick++;
    trade(1, 'sell', 2, 100);
    expect(bell.update(view())).toContain('Bought 3/4');
    expect(tradeResult(view(), confirmation)).toContain('Partial 3/4 · 3 cr · 1 open');
    trade(1, 'sell', 1, 100);
    expect(bell.update(view())).toContain('Bought 4 Steel');
    expect(tradeResult(view(), confirmation)).toBe('Buy Steel · Filled 4/4 · 4 cr');
    const invalid = tradeBanner(view(), undefined, 'Check <amount>');
    expect(invalid).toContain('role="alert"');
    expect(invalid).toContain('&lt;amount&gt;');
    expect(invalid).not.toContain('showOrders');
  });

  it('sums tiers in cents and keeps identical trades separate for resting, incoming and uninvolved players', () => {
    const { state, trade, feed } = table(mode);
    endow(state, 1, 'steel', 3);
    trade(1, 'sell', 1, 100);
    trade(1, 'sell', 1, 100);
    trade(1, 'sell', 1, 101);
    expect(feed(1)).toEqual([]);
    trade(0, 'buy', 3);
    expect(feed()).toMatchObject([{ urgent: true, code: 'orderFilled', n: 3, order: { side: 'buy', cash: 301, id: 1 } }]);
    expect(noticeText(feed()[0])).toContain('Bought 3 Steel · Paid 3.01 cr');
    expect(feed(1).map((n) => [n.order?.id, n.n, n.order?.cash])).toEqual([[1, 1, 100], [2, 1, 100], [3, 1, 101]]);
    expect(noticeText(feed(1)[0])).toContain('Sold 1 Steel · Received 1 cr');
    expect(feed(2)).toEqual([]);
  });

  it('updates one partial row, rate-limits toasts, re-arms after read and reports completion once', () => {
    const { state, trade, view, feed } = table(mode);
    endow(state, 0, 'steel', 7);
    const bell = new Alerts(view());
    trade(0, 'sell', 7, 210);
    trade(1, 'buy', 1);
    expect(bell.update(view())).toContain('Sold 1/7');
    expect(bell.update(view())).toBeUndefined();
    expect(bell.count(view())).toBe(1);
    bell.open(view());
    expect(bell.count(view())).toBe(0);
    state.tick++;
    trade(1, 'buy', 2);
    expect(bell.update(view())).toBeUndefined();
    expect(feed()).toMatchObject([{ code: 'orderPartial', n: 3, order: { qty: 7, cash: 630 } }]);
    expect(bell.count(view())).toBe(1);
    state.tick += 5 * TICK_RATE;
    trade(2, 'buy', 1);
    expect(bell.update(view())).toContain('Sold 4/7');
    trade(1, 'buy', 3);
    expect(bell.update(view())).toContain('Sold 7 Steel · Received 14.7 cr');
    expect(bell.update(view())).toBeUndefined();
    expect(feed()).toMatchObject([{ code: 'orderFilled', n: 7, order: { cash: 1470 } }]);
    expect(bell.count(view())).toBe(1);
  });

  it('distinguishes a triggered but resting stop limit from a later fill and a cancelled stop', () => {
    const { state, trade, view, feed, cancel } = table(mode);
    endow(state, 1, 'steel', 6);
    const bell = new Alerts(view());
    trade(0, 'buy', 3, 100, 180);
    trade(0, 'buy', 1, 100, 180);
    cancel(0, 2);
    trade(1, 'sell', 1, 200);
    expect(feed()).toEqual([]);
    trade(2, 'buy', 1);
    expect(feed()).toMatchObject([{ code: 'stopTriggered', urgent: true, price: 180, order: { side: 'buy', id: 1, hit: 200 } }]);
    expect(noticeText(feed()[0])).toContain('triggered · Steel at 2 cr · Threshold 1.8 cr');
    expect(bell.update(view())).toContain('stop #1 triggered');
    expect(view().me.orders[1].filled).toBe(0);
    expect(feed(1).some((n) => n.code === 'stopTriggered')).toBe(false);
    trade(1, 'sell', 3, 100);
    expect(feed().map((n) => n.code)).toEqual(['stopTriggered', 'orderFilled']);
    expect(bell.update(view())).toContain('Paid 3 cr');
    expect(bell.count(view())).toBe(2);
  });

  it.each([0, 2, 4])('reports the triggering trade separately when a sell stop can fill %i/4', (qty) => {
    const { state, trade, feed, view } = table(mode);
    const bell = new Alerts(view());
    endow(state, 0, 'steel', 4);
    endow(state, 2, 'steel', 1);
    trade(0, 'sell', 4, null, 300);
    trade(1, 'buy', 1, 260);
    if (qty) trade(1, 'buy', qty, 230);
    trade(2, 'sell', 1);
    expect(feed()).toMatchObject([
      { code: 'stopTriggered', price: 300, order: { hit: 260 } },
      { code: !qty ? 'orderCut' : qty < 4 ? 'orderPartial' : 'orderFilled', order: { id: 1, ...(qty && { cash: qty * 230 }) } },
    ]);
    const text = bell.update(view());
    expect(text).toContain('Stop #1 triggered');
    expect(text).toContain(qty ? 'Sold ' + qty : 'No fill');
    if (qty === 2) expect(noticeText(feed()[1])).toContain('2 unfilled');
    expect(bell.update(view())).toBeUndefined();
    expect(state.accounts[0].held[0].every((q) => !q)).toBe(true);
  });

  it('keeps read and toast counters local to a match and player without erasing the host history', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k), setItem: (k: string, v: string) => data.set(k, v) });
    try {
      const { state, view, trade, feed, cancel } = table(mode);
      const empty = view(1);
      const phone = new Alerts(empty);
      endow(state, 1, 'steel', 6);
      trade(1, 'sell', 6, 150);
      trade(0, 'buy', 2);
      expect(phone.update(view(1))).toContain('Sold 2/6');
      cancel(1, 1);
      expect(phone.update(view(1))).toBeUndefined();
      const stale = new Alerts(empty);
      expect(stale.update(view(1))).toBeUndefined();
      expect(stale.count(view(1))).toBe(1);
      stale.open(view(1));
      const back = new Alerts(view(1));
      expect(back.update(view(1))).toBeUndefined();
      expect(back.count(view(1))).toBe(0);
      expect(feed(1)).toHaveLength(1);
      expect(new Alerts(view()).count(view())).toBe(1);
      expect(new Alerts({ ...view(1), match: 'other' }).count(view(1))).toBe(1);
      expect(noticeText({ code: 'orderFilled', tick: 10, good: 'steel', n: 2, urgent: false })).toContain('Steel');
    } finally { vi.unstubAllGlobals(); }
  });
});
