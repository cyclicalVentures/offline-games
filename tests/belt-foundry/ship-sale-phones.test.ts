import { expect, it, vi } from 'vitest';
import { Bridge } from '../../src/games/belt-foundry/ui/bridge';
import { Exchange } from '../../src/games/belt-foundry/ui/exchange';
import { ShipSale } from '../../src/games/belt-foundry/ui/ship-sale';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import type { State } from '../../src/games/belt-foundry/core/state';
import { park } from './colony/people-ships';

// Invoke the real action dispatcher and session. The shell is headless. No canvas or browser.
it.each([['warp', 0, 874, 402], ['colony', 1, 800, 360]] as const)(
  '%s Market, seat %i uses ship cargo and keeps its own choices', async (mode, seat, width, height) => {
    const table = openTable();
    let state!: State, id!: number;
    await table.start({ mode, rivals: 0 }, s => {
      state = s;
      const hull = s.hulls.find(h => h.owner === seat)!;
      id = hull.id;
      park(s, hull, 0);
      expect(perform(s, seat, { type: 'unload', station: 0, loads: [{ ship: id, goods: { steel: 3 } }] }).ok).toBe(true);
      for (const good of ['wire','steel'] as const)
        expect(perform(s, 1 - seat, { type: 'placeOrder', side: 'buy', kind: 'limit', station: 0, good, qty: 80,
          limit: 110, stop: null, maxSpend: null }).ok).toBe(true);
    });
    const session = seat ? table.guest : table.host;
    const sale = new ShipSale(id);
    const market = new Exchange();
    const b: Bridge = Object.assign(Object.create(Bridge.prototype), {
      state: { ship: id }, view: session.view, market, session, floor: '', panel: '', sales: new Map([[id, sale]]),
      signal: new AbortController().signal, render() {}, refresh() {},
    });
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', height);
    try {
      b.run('resources');
      b.run('floor:market');
      expect(market.tab).toBe('cargo');
      const draw = () => sale.html(session.view!, b.ship!, b.busy);
      const key = () => draw().match(/data-do="(sellHold:all:[^"]+)"/)![1];
      expect(draw()).toContain('Include Steel');
      expect(draw()).toContain('Include Wire');
      const first = key();
      b.run('includeCargo:wire');
      sale.keep('steel', 4);
      const n = b.ship!.cargo.stock.steel! - b.ship!.cargo.held.steel! - 4;
      expect(draw()).toContain('aria-checked="false"');
      expect(draw()).toContain('name="keep-' + id + '-steel"');
      b.run(first); // obsolete snapshot
      expect(b.busy).toBe(false);
      const action = key();
      b.run(action);
      b.run(action);
      await table.advance(7);
      const corp = state.corps[seat];
      const sales = corp.transfers.filter(t => t.sale);
      expect(sales, sale.message).toHaveLength(1);
      expect(sales[0].sale?.qty).toBe(n);
      expect(sales[0].from).toBe(id);
      expect(market.tab).toBe('cargo');
      expect(session.view!.me.transfers[sales[0].id].sale?.good).toBe('steel');
      if (seat === 1) {
        await table.guest.close();
        await table.advance(3);
        await table.reopenGuest();
        await table.pair();
        await table.advance(4);
        table.host.resume();
        table.guest.resume();
        await table.advance(60);
        expect(table.guest.pause).toBeFalsy();
        expect(corp.transfers.filter(t => t.sale)).toHaveLength(1);
        expect(table.guest.view!.me.transfers[sales[0].id].sale?.qty).toBe(n);
      }
      const cancel = (seat ? table.guest : table.host).send({ type: 'cancelTransfer', transfer: sales[0].id });
      await table.advance(8);
      expect(await cancel).toMatchObject({ ok: true });
      expect(corp.transfers.some(t => t.sale)).toBe(false);
      expect(problems(state)).toEqual([]);
      expect(tallyProblems(state)).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 30000);
