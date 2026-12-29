import { describe, expect, it } from 'vitest';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { handlingOf, type Good, type OwnShipView, type PriceTier } from '../../../src/games/belt-foundry/shared';
import { colonyDepth } from '../../../src/games/belt-foundry/ui/expedition/offers';
import { routeComparison, routeValue, marketRoute } from '../../../src/games/belt-foundry/ui/expedition/route-value';
import { along, shipAt } from './people-ships';
import { colonyMatch } from './fixture';
import { endow, quiet } from '../settled';

const tiers: PriceTier[] = [[1300, 4], [1250, 4]];
const owned = { source: 'aboard', station: 0, tiers } as const;
const market = { source: 'market', station: 0, tiers } as const;
const imports = { source: 'colony', station: 0, tiers } as const;
function deal() {
  const state = colonyMatch({ seats: 3 });
  quiet(state);
  const { id } = shipAt(state, 0, along(['command', 'quarters', 'reactor', 'reactionWheel',
    'oxygen', 'oxygen', 'cabin', 'cabin', 'largeStorage'], 2), { wafer: 40 });
  const post = (side: 'buy' | 'sell', qty: number, limit: number, seat: number, good: Good = 'wafer', station = 0) => {
    if (side === 'sell') endow(state, seat, good, qty, station);
    const placed = perform(state, seat, { type: 'placeOrder', kind: 'limit', side,
      qty, good, station, limit, stop: null, maxSpend: null });
    expect(placed.ok).toBe(true);
  };
  const read = () => {
    const v = viewFor(state, 0);
    v.colony!.town.quotes.bids.wafer = tiers;
    const ship = v.ships[id] as OwnShipView;
    ship.handling = handlingOf(Object.values(ship.modules), 40);
    return { v, ship };
  };
  return { state, id, post, read };
}

describe('Prices for the same cargo on both sides of the route', () => {
  it('compares a sale from the hold with eligible bid proceeds for identical units, up to the first own bid', () => {
    const { post, read } = deal();
    post('buy', 3, 1100, 1);
    post('buy', 2, 1000, 2);
    post('buy', 1, 1000, 0);
    post('buy', 9, 900, 1);
    const { v, ship } = read();
    const q = routeValue(v, ship, 'wafer', 8, owned);
    expect(q).toMatchObject({ units: 5, local: 5300, colony: 6450, gross: 1150, margin: 1150 });
    expect(q.rate).toBeCloseTo(1150 * 60 / q.flight!);
    const text = routeComparison(v, ship, 'wafer', 8, owned);
    for (const item of ['5/8 units priced', '3 excluded', '10.6 cr/unit', '12.9 cr/unit', 'cr/min'])
      expect(text).toContain(item);
    ship.near.station = v.colony!.station;
    expect(routeComparison(v, ship, 'wafer', 8, owned)).toContain('Already at Colony · cr/min unavailable');
  });

  it('checks a multi-depot purchase against an actual fill, with freight delay, budget and pending Colony sales', () => {
    const { state, post, read, id } = deal();
    post('sell', 3, 1010, 1);
    post('sell', 4, 1100, 2, 'wafer', 1);
    const { v, ship } = read();
    const q = routeValue(v, ship, 'wafer', 8, market);
    expect(q).toMatchObject({ units: 7, local: 7430, colony: 8950, wait: 40, margin: 1520 });
    expect(q.rate).toBeCloseTo(1520 * 60 / (40 + q.flight!));
    expect(routeValue(v, ship, 'wafer', 8, { ...market, budget: 4129 })).toMatchObject({ units: 3, local: 3030, wait: 0 });
    const r = perform(state, 0, { type: 'placeOrder', kind: 'market', side: 'buy', good: 'wafer',
      qty: 8, station: 0, limit: null, stop: null, maxSpend: 9000, destination: id });
    expect(r).toMatchObject({ ok: true, made: { cash: q.local, filled: q.units, cut: 1 } });
    v.me.transfers[1] = { station: v.colony!.station, deal: { side: 'sell', limit: null }, state: 'moving',
      left: { wafer: 3 }, carried: { wafer: 1 } } as typeof v.me.transfers[number];
    expect(colonyDepth(v, 'wafer', false, null).allowed).toEqual([[1250, 4]]);
    expect(marketRoute(v, id, 0, 'wafer', 8, 9000)).toContain('4/8 units priced');
  });

  it('values Colony exports against real buyers only, keeps losses signed and respects depot capacity and uncommitted cash', () => {
    const { post, read } = deal();
    post('buy', 2, 1050, 1, 'cultures');
    post('buy', 4, 900, 2, 'cultures');
    const { v, ship } = read();
    const leg = { ...imports, tiers: [[1000, 2], [1200, 4]] as PriceTier[] };
    expect(routeValue(v, ship, 'cultures', 6, leg)).toMatchObject({ local: 5700, colony: 6800, margin: -1100 });
    v.me.cashHeld = v.me.cash - 2500;
    expect(routeValue(v, ship, 'cultures', 6, leg)).toMatchObject({ units: 2, margin: 100 });
    v.me.depot.incoming = v.me.depot.capacity;
    expect(routeValue(v, ship, 'cultures', 6, leg)).toMatchObject({ reason: 'Depot full' });
    v.me.depot.incoming = 0;
    expect(routeComparison(v, ship, 'niu', 1, leg)).toContain('No eligible market bids');
  });

  it('counts replacement depth once and withholds net credits per minute for missing supplies or unavailable flight time', () => {
    const { post, read } = deal();
    post('sell', 2, 100, 2, 'water');
    post('sell', 60, 300, 2, 'water');
    post('sell', 60, 200, 1, 'food');
    const { v, ship } = read();
    ship.life!.people = 4;
    ship.life!.air.people = 4;
    for (const m of Object.values(ship.modules)) if (m.type === 'oxygen') {
      m.energy!.stored = 10;
      m.input!.stock.water = 1;
    }
    const q = routeValue(v, ship, 'water', 2, market);
    const food = Math.ceil(4 * q.flight! / 60), water = Math.ceil(3.8 * q.flight! / 60);
    expect(q.supplies?.cost).toBe(food * 200 + water * 300);
    expect(q.margin).toBe(q.gross! - q.supplies!.cost!);
    v.market.food.asks = [];
    expect(routeValue(v, ship, 'water', 2, market)).toMatchObject({ margin: undefined, rate: undefined });
    ship.handling = handlingOf([], 0);
    expect(routeComparison(v, ship, 'water', 2, market)).toContain('Flight time unavailable');
  });
});
