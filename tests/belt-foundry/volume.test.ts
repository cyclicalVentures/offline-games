import { expect, it } from 'vitest';
import { TICK_RATE, VOLUME_TICKS, type Side } from '../../src/games/belt-foundry/shared';
import { upgrade } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { ageVolumes, recordVolume } from '../../src/games/belt-foundry/core/volume';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { Exchange } from '../../src/games/belt-foundry/ui/exchange';
import { settlement } from '../../src/games/belt-foundry/ui/expedition/offers';
import { instruments } from '../../src/games/belt-foundry/ui/presentation';
import { fresh } from './again';
import { alone, match, sell } from './colony/economy-hands';
import { endow, quiet } from './settled';

const order = (s: State, seat: number, side: Side, qty: number, station = 0) => {
  expect(
    perform(s, seat, {
      type: 'placeOrder',
      kind: 'limit',
      side,
      good: 'steel',
      qty,
      station,
      limit: 100,
      stop: null,
      maxSpend: null,
    }),
  ).toMatchObject({ ok: true });
};
const displayed = (s: State) => new Exchange().html(instruments(viewFor(s, 0)), 600, 100, '');
const jump = (s: State, tick: number) => {
  s.tick = tick;
  ageVolumes(s);
};

it('sums the two exchanges once per execution, including a partial fill across depots and a cancelled remainder', () => {
  const s = fresh(7, 2);
  expect(displayed(s)).toContain('0 units since start');
  endow(s, 1, 'steel', 5, 0);
  endow(s, 1, 'steel', 12, 1);
  order(s, 1, 'sell', 5);
  order(s, 1, 'sell', 12, 1);
  expect(viewFor(s, 0).volumes!.market).toEqual({});
  order(s, 0, 'buy', 9);
  const v = viewFor(s, 0);
  expect(v.market.steel.trades.map((t) => [t[2], t[4]])).toEqual([
    [5, 0],
    [4, 1],
  ]);
  expect(v.volumes).toEqual({ market: { steel: 9 }, colonyBuys: {}, colonySells: {} });
  expect(perform(s, 1, { type: 'cancelOrder', order: 2 })).toMatchObject({ ok: true });
  expect(viewFor(s, 1).volumes).toEqual(v.volumes);
  expect(displayed(s)).toContain('9 units since start');
  expect(Object.keys(s.volumes!.buckets)).toEqual(['0']);
  v.volumes!.market.steel = 500;
  expect(viewFor(s, 0).volumes!.market.steel).toBe(9);
});

it('expires at the exact tick even if the last 20 fills have already pushed a trade off the tape', () => {
  const s = fresh(8, 2);
  quiet(s);
  endow(s, 1, 'steel', 60);
  jump(s, 77);
  order(s, 1, 'sell', 60);
  order(s, 0, 'buy', 8);
  recordVolume(s, 'colonyBuys', 0, 5);
  jump(s, 78);
  for (let i = 0; i < 24; i++) order(s, 0, 'buy', 1);
  recordVolume(s, 'colonySells', 0, 3);
  jump(s, 77 + VOLUME_TICKS - 1);
  const before = viewFor(s, 0);
  expect(before.market.steel.trades.length).toBe(20);
  expect(before.volumes!.market.steel).toBe(32);
  expect(displayed(s)).toContain('32 units in 15 min');
  const saved = JSON.parse(JSON.stringify(s)) as State;
  upgrade(saved);
  step(saved);
  expect(viewFor(saved, 0).volumes).toEqual({
    market: { steel: 24 },
    colonyBuys: {},
    colonySells: { iron: 3 },
  });
  step(saved);
  expect(viewFor(saved, 0).volumes).toEqual({ market: {}, colonyBuys: {}, colonySells: {} });
  expect(saved.volumes!.buckets).toEqual({});
  expect(viewFor(saved, 0).market.steel.volume).toBe(32);
  expect(before.volumes!.market.steel).toBe(32);
});

it('reports unavailable history after a legacy restore until the whole rolling interval is known', () => {
  const s = fresh(9, 2);
  delete s.volumes;
  s.tick = 173;
  upgrade(s);
  expect(displayed(s)).toContain('15 min volume unavailable');
  jump(s, 175);
  endow(s, 1, 'steel', 6);
  order(s, 1, 'sell', 6);
  order(s, 0, 'buy', 6);
  jump(s, 172 + VOLUME_TICKS);
  expect(viewFor(s, 0).volumes).toBeUndefined();
  jump(s, 173 + VOLUME_TICKS);
  expect(viewFor(s, 0).volumes!.market).toEqual({ steel: 6 });
  jump(s, 175 + VOLUME_TICKS);
  expect(displayed(s)).toContain('0 units in 15 min');
});

it('keeps a filled Colony offer readable until it ages out, without offering another sale', () => {
  const s = match();
  alone(s, 12 * 60 * TICK_RATE);
  ageVolumes(s);
  const before = viewFor(s, 0);
  expect(settlement(before)).toContain('offer:steel:bids');
  expect(settlement(before)).toContain('0 units since start');
  expect(settlement({ ...before, volumes: undefined })).toContain('15 min volume unavailable');
  const { n } = sell(s, 1, 'steel', 10000);
  expect(n).toBeGreaterThan(1);
  const filled = settlement(viewFor(s, 0));
  expect(filled).toContain(n + ' units since start');
  expect(filled).toContain('No current offer');
  expect(filled).not.toContain('offer:steel:bids');
  jump(s, s.tick + VOLUME_TICKS);
  expect(settlement(viewFor(s, 0))).not.toContain('No current offer');
});

it.each(['warp', 'colony'] as const)(
  'keeps public %s counts equal across a paused host, guest and checkpoint',
  async (mode) => {
    const table = openTable();
    await table.start({ mode, rivals: 0 }, (s) => {
      endow(s, 1, 'steel', 9);
      order(s, 1, 'sell', 9);
      order(s, 0, 'buy', 9);
    });
    await table.advance(12);
    table.host.askPause();
    await table.advance(3);
    const { tick, volumes } = table.host.view!;
    expect(volumes!.market.steel).toBeGreaterThanOrEqual(9);
    expect(table.guest.view!.volumes).toEqual(volumes);
    expect(JSON.stringify(table.guest.view!.volumes)).not.toContain('buckets');
    await table.advance(100);
    expect(table.host.view!.tick).toBe(tick);
    expect(table.guest.view!.volumes).toEqual(volumes);
    await table.host.save();
    const restored = await Authority.restore(table.phones.host.store, 'table');
    expect(viewFor(restored.state, 0).volumes).toEqual(volumes);
    expect(viewFor(restored.state, 1).volumes).toEqual(volumes);
    await table.guest.close();
    await table.host.close();
  },
  20000,
);
