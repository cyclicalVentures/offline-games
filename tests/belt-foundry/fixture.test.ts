import { expect, it, vi } from 'vitest';
import { openFixture } from '../../src/games/belt-foundry/net/fixture';
import { ticks, type OwnShipView, type View } from '../../src/games/belt-foundry/shared';

// These scenes play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

const starter = (view: View) => view.ships[1] as OwnShipView;
const nearest = (view: View, good: string) =>
  Number(Object.entries(view.deposits).find(([, d]) => (d.stock as Record<string, number>)[good])![0]);

it('mines, hauls, sells real stock and refits, the same way every time', async () => {
  const run = async () => {
    const { session, advance } = await openFixture({ rivals: 3 });
    const { view } = session;
    expect(starter(view!).robots.total).toBe(4);
    expect(view!.me).toMatchObject({ cash: 35_000, depot: { stock: {}, capacity: 180 } });
    expect(
      await session.send({ type: 'mine', ship: 1, deposit: nearest(view!, 'iron'), queue: false }),
    ).toMatchObject({ ok: true });
    await advance(ticks(60));
    expect(starter(session.view!).cargo.stock.iron).toBeGreaterThan(8);
    expect(starter(session.view!).activity).toBe('mining');

    await session.send({ type: 'setStockRule', ship: 1, good: 'iron', min: null, max: 0 });
    await session.send({ type: 'visitDepot', ship: 1, queue: false });
    await advance(ticks(45));
    const iron = session.view!.me.depot.stock.iron!;
    expect(iron).toBeGreaterThan(8);
    expect(starter(session.view!).cargo.stock.iron).toBeUndefined();

    const [best] = session.view!.market.iron.bids;
    const sale = await session.send({
      type: 'placeOrder',
      kind: 'market',
      side: 'sell',
      good: 'iron',
      qty: 4,
      limit: 1,
      stop: null,
      maxSpend: null,
    });
    expect(sale).toMatchObject({ ok: true, made: { type: 'order', filled: 4, open: 0 } });
    await advance(2);
    expect(session.view!.me.depot.stock.iron).toBe(iron - 4);
    expect(session.view!.me.cash).toBeGreaterThan(35_000 + best[0] * 2);

    // The parts are already on board, so robots can start at once.
    const refit = await session.send({
      type: 'build',
      ship: 1,
      modules: [
        { type: 'corridor', x: 6, y: 2, rot: 0 },
        { type: 'metalworks', x: 7, y: 2, rot: 0 },
      ],
    });
    expect(refit).toMatchObject({ ok: true, made: { type: 'modules' } });
    await advance(ticks(60));
    const works = Object.values(starter(session.view!).modules).find((m) => m.type === 'metalworks')!;
    expect(works.built).toBe(true);
    const seen = JSON.stringify(session.view);
    await session.close();
    return seen;
  };
  expect(await run()).toBe(await run());
}, 60_000);
