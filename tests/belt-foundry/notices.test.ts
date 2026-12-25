import { describe, expect, it, vi } from 'vitest';
import { CELL, STARTER, ticks, type NoticeCode, type Notice } from '../../src/games/belt-foundry/shared';
import { cancelOrder, ordersOf } from '../../src/games/belt-foundry/core/market';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { put, table } from './table';

// These scenes play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

type Table = ReturnType<typeof table>;
const told = (t: Table, seat: number, code: NoticeCode): Notice[] =>
  Object.values(t.view(seat).feed).filter((n) => n.code === code);
/** Leaves only these two players on the exchange. */
const quietMarket = (t: Table) =>
  t.state.accounts.forEach((_, owner) =>
    [...ordersOf(t.state, owner)].forEach((o) => cancelOrder(t.state, owner, o.id)),
  );
/** Empties the holds of a ship. */
const strip = (t: Table, seat: number) => {
  for (const { hold } of t.hull(seat).parts)
    hold?.forEach((n, g) => {
      t.state.ledger.start[g] -= n;
      hold[g] = 0;
    });
};

describe('notices', () => {
  it('report trades that happen while an order waits, and stops that wake', () => {
    const t = table();
    quietMarket(t);
    t.give(0, { radar: 6 });
    const order = (
      seat: number,
      side: 'buy' | 'sell',
      qty: number,
      limit: number,
      stop: number | null = null,
    ) =>
      t.order(seat, {
        type: 'placeOrder',
        kind: stop ? 'stopLimit' : 'limit',
        side,
        good: 'radar',
        qty,
        limit,
        stop,
        maxSpend: null,
      });
    order(0, 'sell', 4, 1000);
    order(0, 'sell', 2, 800, 1000);
    order(1, 'buy', 1, 1000);
    expect(told(t, 0, 'orderPartial')).toMatchObject([{ good: 'radar', n: 1, price: 1000 }]);
    expect(told(t, 0, 'stopTriggered')).toMatchObject([{ good: 'radar', price: 1000 }]);
    // The next trades say nothing new until the order is complete.
    order(1, 'buy', 2, 800);
    expect(told(t, 0, 'orderFilled')).toMatchObject([{ good: 'radar', n: 2, price: 800 }]);
    order(1, 'buy', 3, 1000);
    expect(told(t, 0, 'orderFilled')).toMatchObject([{ n: 2 }, { good: 'radar', n: 4, price: 1000 }]);
    // The buyer took them at once and knows it from the receipt.
    expect(Object.values(t.view(1).feed)).toEqual([]);
  });

  it('say why a crew cannot go on, once and not all the time', () => {
    const t = table();
    strip(t, 0);
    t.order(0, { type: 'build', ship: 1, modules: [put('smallRadar', 6, 2)] });
    t.run(ticks(100));
    expect(told(t, 0, 'missingParts')).toMatchObject([{ ship: 1, good: 'steel', n: 1 }]);
    t.run(ticks(30));
    expect(told(t, 0, 'missingParts')).toHaveLength(2);
    t.give(0, { steel: 1, wire: 1, radar: 1 }, t.hull(0));
    t.until(() => told(t, 0, 'moduleBuilt').length);
    expect(told(t, 0, 'moduleBuilt')).toMatchObject([{ ship: 1, urgent: false }]);
  });

  it('warn about a full hold, a full depot and modules without energy', () => {
    const t = table();
    const ship = t.hull(0);
    strip(t, 0);
    t.give(0, { iron: 64 }, ship);
    const [id] = Object.entries(t.view(0).deposits).find(([, d]) => d.stock.iron)!;
    t.order(0, { type: 'mine', ship: 1, deposit: Number(id), queue: false });
    t.until(() => told(t, 0, 'holdFull').length, ticks(120));
    expect(told(t, 0, 'depotFull')).toEqual([]);

    const { capacity, stock } = t.state.accounts[0];
    t.give(0, { carbon: capacity - stock.reduce((a, b) => a + b, 0) });
    t.order(0, { type: 'visitDepot', ship: 1, queue: false });
    t.order(0, { type: 'transfer', ship: 1, with: 'depot', load: {}, unload: { iron: 5 } });
    t.until(() => told(t, 0, 'depotFull').length, ticks(120));

    const reactor = ship.parts.find((p) => p.type === 'reactor')!;
    t.state.ledger.energyLost += reactor.energy;
    reactor.energy = 0;
    t.order(0, { type: 'setActive', ship: 1, module: reactor.id, on: false });
    t.order(0, { type: 'move', moves: [{ ship: 1, x: 0, y: 200 * CELL, heading: null }], queue: false });
    t.until(() => told(t, 0, 'noEnergy').length, ticks(200));
    expect(told(t, 0, 'noEnergy')[0]).toMatchObject({ ship: 1, module: expect.any(Number) });
  });

  it('tell everyone when a project module stands', () => {
    const t = table({ seats: 3 });
    t.state.project.bom.warpCore = { steel: 3 };
    strip(t, 1);
    t.give(1, { steel: 3 }, t.hull(1));
    const ship = t.spawn(
      1,
      { name: 'Site', modules: STARTER.modules.filter((m) => m.type !== 'miner') },
      0,
      220_000,
    );
    t.give(1, { steel: 3 }, ship);
    t.order(1, { type: 'build', ship: 2, modules: [put('warpCore', 7, 1)] });
    t.until(() => told(t, 1, 'projectPart').length, ticks(200));
    expect(told(t, 1, 'rivalProjectPart')).toEqual([]);
    for (const seat of [0, 2])
      expect(told(t, seat, 'rivalProjectPart')).toMatchObject([{ seat: 1, urgent: true }]);
  });

  it('count robots that float in space with nowhere to go', () => {
    const t = table();
    const lost = t.spawn(0, STARTER, 0, 220 * CELL);
    const own = () => t.state.hulls.filter((h) => h.owner === 0 && h !== t.hull(0));
    while (own().length)
      hurt(
        t.state,
        own()[0],
        own()[0].parts.find((p) => p.phase !== 'planned')!,
        9999,
        {
          x: lost.x,
          y: lost.y,
        },
      );
    t.run(20);
    expect(told(t, 0, 'robotStranded')).toMatchObject([{ n: 4 }]);
    expect(Object.values(t.view(0).me.outside).every((w) => w.stranded)).toBe(true);
    // They make their own way to the depot and wait there.
    t.until(() => t.crew(0).filter((w) => w.atDepot).length === 4, ticks(60));
  });
});
