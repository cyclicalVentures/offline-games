import { describe, expect, it } from 'vitest';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { takesPeople } from '../../src/games/belt-foundry/core/colony/economy/offers';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { handlingOf, ticks, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { Exchange, orders } from '../../src/games/belt-foundry/ui/exchange';
import { fares } from '../../src/games/belt-foundry/ui/expedition/offers';
import { boardingNeeds, tripSupplies } from '../../src/games/belt-foundry/ui/expedition/passage';
import { TransferPlan } from '../../src/games/belt-foundry/ui/expedition/transfer';
import { tradeBanner } from '../../src/games/belt-foundry/ui/order-feedback';
import { instruments } from '../../src/games/belt-foundry/ui/presentation';
import { purchaseLocation } from '../../src/games/belt-foundry/ui/purchases';
import { colonyMatch } from './colony/fixture';
import { along, shipAt } from './colony/people-ships';
import { loadingShips } from './loading-ships';

describe.each(['warp', 'colony'] as const)('%s market decisions', (mode) => {
  it('shows the actual reserve before confirming and keeps the unfilled order easy to cancel', () => {
    const state = colonyMatch({ mode });
    const v = viewFor(state, 0);
    const m = new Exchange();
    const item = m.item(instruments(v));
    m.open(item, 'ticket', true, 1, 1000);
    m.trigger = m.price = 12;
    m.kind = 'stop';
    m.review = true;
    expect(m.ticket(item, 1000, 2000)).toContain('Reserves 1,000 cr now · 0 cr spendable');
    expect(m.ticket(item, 1000, 2000)).toContain('at or above 12 cr');
    expect(perform(state, 0, m.command(item, [])).ok).toBe(true);
    expect(viewFor(state, 0).me.cashHeld).toBe(100000);
    const html = orders(viewFor(state, 0));
    expect(html).not.toContain('0/0 delivered');
    expect(html).toContain('Cancel unfilled');
    expect(html.indexOf('Cancel unfilled')).toBeLessThan(html.indexOf('Pickup after fill'));
    expect(perform(state, 0, { type: 'cancelOrder', order: 1 }).ok).toBe(true);
    m.kind = 'stopLimit';
    expect(m.ticket(item, 1000, 2000)).toContain('Reserves 12 cr now · 988 cr spendable');
    expect(perform(state, 0, m.command(item, [])).ok).toBe(true);
    expect(viewFor(state, 0).me.cashHeld).toBe(1200);
    m.buy = false;
    expect(m.preview(item, 988, 2000).summary).toContain('at or below 12 cr');
  });

  it('keeps a paid guest fill linked to its own cargo through partial pickup and reconnect', async () => {
    const table = openTable();
    let id = -1;
    await table.start({ mode, rivals: 0 }, (s) => { id = loadingShips(s).a.id; });
    const command = { type: 'placeOrder', kind: 'market', side: 'buy', qty: 10, station: 0, good: 'wire',
      destination: id, limit: null, stop: null, maxSpend: 30000 } as const;
    const promise = table.guest.send(command);
    await table.advance(6);
    const r = await promise;
    if (!r.ok) throw Error(r.code);
    expect(r.made).toMatchObject({ order: null, purchase: 1, filled: 10, cash: 1000 });
    await table.advance(140);
    const checked = () => {
      const v = table.guest.view!;
      const location = '6 at Depot 1 · 4 loaded';
      expect(purchaseLocation(v, 1)).toBe(location);
      expect(tradeBanner(v, { command, made: r.made })).toContain(location);
      expect(orders(v)).toContain(location);
      expect(table.host.view!.me.purchases).toBeUndefined();
    };
    checked();
    await table.guest.close();
    await table.advance(3);
    await table.reopenGuest();
    await table.pair();
    await table.advance(4);
    table.host.resume();
    table.guest.resume();
    await table.advance(60);
    checked();
  });
});

function voyage() {
  const state = colonyMatch();
  const { id } = shipAt(state, 0, along(['command', 'quarters', 'reactor', 'reactionWheel', 'oxygen', 'oxygen', 'cabin', 'cabin', 'smallStorage']), { wafer: 40, water: 10 });
  const v = viewFor(state, 0);
  const ship = v.ships[id] as OwnShipView;
  return { v, ship, id };
}

describe('Colony handovers', () => {
  it('deducts only the selected sale, distinguishes the price ladder from the balance and updates cash before a buy', () => {
    const { v, ship, id } = voyage();
    const { station, town } = v.colony!;
    town.quotes.bids.wafer = [[1300, 4], [1250, 4]];
    town.quotes.asks.cultures = [[13000, 12]];
    const plan = new TransferPlan(v, id, station, 'colony');
    plan.edit('offer', 'wafer', 'bids', v, ship);
    const html = () => plan.html(v, ship, false);
    expect(html()).toContain('102 cr for 8 units');
    expect(html()).toContain('32 would remain free aboard');
    expect(html()).not.toContain('unfilled');
    plan.cargo.edit(3);
    expect(html()).toContain('37 would remain free aboard');
    expect(html()).not.toContain('unfilled');
    plan.edit('offer', 'cultures', 'asks', v, ship);
    v.me.cashHeld = 10000;
    html();
    plan.cargo.edit(2);
    expect(html()).toContain('640 cr left after purchase');
  });

  it('uses the host opening boundary, then distinguishes absent demand from a selection that is too large', () => {
    expect(takesPeople(ticks(600) - 1)).toBe(false);
    expect(fares([], ticks(600) - 1)).toContain('Fares open in 0:01');
    expect(takesPeople(ticks(600))).toBe(true);
    expect(fares([], ticks(600))).toContain('No funded fares');
    expect(fares([[1000, 1]], ticks(600))).toContain('1 × 10 cr');
  });

  it('estimates food, service water and air before boarding, excluding reserved and incoming cargo', () => {
    const { v, ship } = voyage();
    ship.handling = handlingOf(Object.values(ship.modules), 50);
    ship.cargo.held.water = 2;
    ship.cargo.incoming.food = 20;
    ship.life!.air.people = 4;
    for (const m of Object.values(ship.modules)) if (m.type === 'oxygen') {
      m.energy!.stored = 10;
      m.input!.stock.water = 1;
    }
    expect(tripSupplies(ship, 4, 120)).toMatchObject({ food: 8, water: 8, airShort: false, supply: { food: 0, water: 10 } });
    const text = boardingNeeds(v, ship, 4, 0);
    expect(text).toContain('To Colony ≈');
    expect(text).toContain('Food 0/');
    ship.handling = handlingOf([], 0);
    ship.life!.air.people = 2;
    expect(boardingNeeds(v, ship, 4, 0)).toContain('No ETA');
    expect(boardingNeeds(v, ship, 4, 0)).toContain('Air for 2 of 4');
  });
});
