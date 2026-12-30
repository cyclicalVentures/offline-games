import { describe, expect, it } from 'vitest';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import { indexOf } from '../src/games/belt-foundry/core/bag';
import { dealNow, reserve } from '../src/games/belt-foundry/core/colony/economy/offers';
import { perform } from '../src/games/belt-foundry/core/orders';
import { viewFor } from '../src/games/belt-foundry/core/seat';
import { step } from '../src/games/belt-foundry/core/step';
import type { View } from '../src/games/belt-foundry/shared';
import { settlement } from '../src/games/belt-foundry/ui/expedition/offers';
import { TransferPlan, colonyTrade } from '../src/games/belt-foundry/ui/expedition/transfer';
import { sell } from './belt-foundry/colony/economy-hands';
import { payoutMatch } from './belt-foundry/colony/payout-ships';

function own(v: View, id: number) {
  const ship = v.ships[id];
  if (!ship.own) throw Error('Expected the owner view');
  return ship;
}
const order = (ship: number, qty: number, limit: number | null = null) =>
  ({ type: 'deal', side: 'sell', good: 'wafer', qty, limit, ship } as const);

describe('Colony prices in the ship controls', () => {
  it('uses all funded tiers at the posted prices and the same amounts from Transfer or the Colony list', () => {
    const { state, station, host } = payoutMatch();
    const v = viewFor(state, 0), s = own(v, host);
    const original = JSON.stringify(v);
    const plan = new TransferPlan(v, host, station, 'colony');
    expect(plan.command(v, s)).toBeUndefined();
    plan.edit('offer', 'wafer', 'bids', v, s);
    const list = plan.html(v, s, false);
    expect(plan.tab).toBe('colony');
    expect(list).toContain('Wants (units)');
    expect(list).toContain('For sale (units)');
    expect(list).toContain('first 11');
    expect(list).toContain('Free aboard');
    expect(list).toContain('Est. payout · 137 cr for 12 units');
    expect(list).toContain('Partial · 8 unfilled');
    expect(list).toContain('11 × 11.5 cr · 1 × 10.5 cr');
    expect(plan.command(v, s)).toEqual(order(host, 12));
    plan.cargo.edit(3);
    expect(plan.html(v, s, false)).toContain('34.5 cr for 3 units');
    expect(plan.command(v, s)).toEqual(order(host, 3));
    plan.edit('manifest', 'goods', undefined, v, s);
    expect(plan.html(v, s, false)).toContain('34.5 cr for 3 units');
    expect(plan.command(v, s)).toEqual(order(host, 3));
    expect(JSON.stringify(v)).toBe(original);
  });

  it('caps the offer at the treasury after holds and essentials, down to the last cent', () => {
    const { state, station, host } = payoutMatch();
    const town = state.colony!.town;
    const account = state.accounts[town.account];
    account.cashHeld = 24700;
    for (const money of [13700, 13699, 3450, 1150, 1149, 0]) {
      account.cash = reserve(town) + account.cashHeld + money;
      const v = viewFor(state, 0);
      const guest = viewFor(state, 1);
      expect(v.colony!.town.quotes).toEqual(guest.colony!.town.quotes);
      for (const limit of [null, 1150, 1151]) {
        const quote = colonyTrade(v, own(v, host), 'wafer', false, 20, limit);
        const actual = dealNow({ state, station, town }, { seat: 0, side: 'sell', good: indexOf.wafer, n: 20, limit });
        expect(quote.price).toMatchObject({ units: actual.n, cash: actual.cash });
        expect(quote.price.cash).toBeLessThanOrEqual(money);
      }
    }
  });

  it('counts an earlier delivery once across pickup, flight, save, handover and settlement', () => {
    const { state, host } = payoutMatch();
    const start = state.accounts[0].cash;
    expect(perform(state, 0, order(host, 8)).ok).toBe(true);
    let flight = false;
    for (let i = 0; i < 150; i++) {
      const v = viewFor(state, 0);
      const active = Object.values(v.me.transfers)[0];
      const paid = v.volumes!.colonyBuys.wafer ?? 0;
      const quote = colonyTrade(v, own(v, host), 'wafer', false, 20, null);
      expect(quote.capacity).toBe(12);
      expect(new TransferPlan(v, host, state.colony!.station, 'colony').html(v, own(v, host), false))
        .toContain('12 free aboard Prospector');
      expect(quote.ahead).toBe(8 - paid);
      expect(quote.price).toMatchObject({ units: 4, cash: 4500 });
      if (!active) break;
      if (!flight && active.carried.wafer) {
        const restored = viewFor(JSON.parse(JSON.stringify(state)), 0);
        expect(colonyTrade(restored, own(restored, host), 'wafer', false, 20, null)).toEqual(quote);
        flight = true;
      }
      step(state);
    }
    expect(flight).toBe(true);
    expect(state.corps[0].transfers).toHaveLength(0);
    expect(state.accounts[0].cash - start).toBe(9200);
    expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  });

  it('respects earlier minimums and cancellation without booking hypothetical proceeds', () => {
    const { state, host } = payoutMatch();
    const start = state.accounts[0].cash;
    expect(perform(state, 0, order(host, 12, 1150)).ok).toBe(true);
    const quote = () => {
      const v = viewFor(state, 0);
      return colonyTrade(v, own(v, host), 'wafer', false, 20, null);
    };
    expect(quote()).toMatchObject({ ahead: 11, capacity: 8, price: { units: 1, cash: 1050 } });
    expect(perform(state, 0, { type: 'cancelTransfer', transfer: state.corps[0].transfers[0].id }).ok).toBe(true);
    expect(quote()).toMatchObject({ ahead: 0, capacity: 20, price: { units: 12, cash: 13700 } });
    expect(state.accounts[0].cash).toBe(start);
  });

  it('keeps the selected resource through a worse bid and a sellout, refusing stale submissions', () => {
    const { state, host, station } = payoutMatch();
    let v = viewFor(state, 0);
    const plan = new TransferPlan(v, host, station, 'colony');
    plan.edit('offer', 'wafer', 'bids', v, own(v, host));
    plan.html(v, own(v, host), false);
    plan.cargo.edit(1);
    plan.edit('protect', '', undefined, v, own(v, host));
    expect(plan.command(v, own(v, host))).toEqual(order(host, 1, 1150));
    expect(sell(state, 1, 'wafer', 11).n).toBe(11);
    v = viewFor(state, 0);
    expect(plan.command(v, own(v, host))).toBeUndefined();
    expect(plan.html(v, own(v, host), false)).toContain('Outside your price limit');
    plan.edit('protect', '', undefined, v, own(v, host));
    expect(plan.html(v, own(v, host), false)).toContain('10.5 cr for 1 unit');
    expect(sell(state, 1, 'wafer', 1).n).toBe(1);
    v = viewFor(state, 0);
    expect(plan.command(v, own(v, host))).toBeUndefined();
    const html = plan.html(v, own(v, host), false);
    expect(html).toContain('No current offer');
    expect(html).toContain('Est. payout · 0 cr');
    expect(html).toContain('20 unfilled');
    expect(plan.cargo.good).toBe('wafer');
  });

  it('uses only the selected ship, requires a crew, and cannot sell remotely', () => {
    const { state, host, empty, station } = payoutMatch();
    const v = viewFor(state, 0);
    const plan = new TransferPlan(v, empty, station, 'colony');
    const s = own(v, empty);
    plan.edit('offer', 'wafer', 'bids', v, s);
    const remote = plan.html(v, s, false);
    expect(remote).toContain('0 free aboard Empty');
    expect(remote).toContain('Company owns 20');
    expect(remote.match(/data-do="approach"/g)).toHaveLength(1);
    expect(remote).not.toContain('data-do="sendTransfer"');
    expect(remote).toContain('Out of range');
    expect(plan.html(v, s, false)).toContain('Remote estimate · 0:00 elapsed');
    expect(plan.command(v, s)).toBeUndefined();
    const docked = own(v, host);
    plan.switchShip(v, host);
    expect(plan.html(v, docked, false)).toContain('137 cr for 12 units');
    expect(plan.html(v, docked, false)).not.toContain('data-do="approach"');
    expect(plan.command(v, docked)).toEqual(order(host, 12));
    docked.crew.bots = 0;
    expect(plan.command(v, docked)).toBeUndefined();
  });

  it('does not block a colony trade behind unrelated depot jobs', () => {
    const { state, host, station } = payoutMatch();
    const v = viewFor(state, 0), docked = own(v, host);
    const plan = new TransferPlan(v, host, station, 'colony');
    plan.edit('offer', 'wafer', 'bids', v, docked);
    const before = plan.command(v, docked);
    expect(before).toBeDefined();
    for (let i = 0; i < 12; i++) v.me.transfers[i] = {
      from: host, to: 'depot', left: { steel: 1 }, moved: 0, carried: {}, state: 'moving', station: 0,
    };
    expect(plan.command(v, docked)).toEqual(before);
    expect(plan.html(v, docked, false)).not.toContain('Wait for a transfer');
  });

  it('leaves builder quotes read-only without assuming a ship or exposing a flight button', () => {
    const { state } = payoutMatch();
    const v = viewFor(state, 1);
    const html = settlement(v, false);
    expect(html).toContain('Wants (units)');
    expect(html).toContain('For sale (units)');
    expect(html).toContain('11 × 11.5 cr · 1 × 10.5 cr');
    expect(html).not.toMatch(/data-do=|Free aboard|Fly to|Available/);
  });

  it('shows purchasable room and uncommitted cash with the actual cost of the entered quantity', () => {
    const { state, host, station } = payoutMatch();
    const v = viewFor(state, 0), s = own(v, host);
    v.me.cash = 50000;
    v.me.cashHeld = 15000;
    const t = new TransferPlan(v, host, station, 'colony');
    t.edit('offer', 'cultures', 'asks', v, s);
    const initial = t.html(v, s, false);
    expect(initial).toMatch(/Room for [0-9,]+ · 350 cr free/);
    expect(initial).toContain('240 cr for 2 units');
    expect(t.command(v, s)).toMatchObject({ type: 'deal', side: 'buy', ship: host, qty: 2 });
    t.cargo.edit(1);
    expect(t.html(v, s, false)).toContain('120 cr for 1 unit');
    v.me.cashHeld = 49000;
    expect(t.command(v, s)).toBeUndefined();
    expect(t.html(v, s, false)).toContain('Need 110 cr more');
  });
});
