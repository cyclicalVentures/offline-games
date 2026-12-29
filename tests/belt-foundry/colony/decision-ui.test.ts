import { describe, expect, it } from 'vitest';
import { announceDelivery } from '../../../src/games/belt-foundry/core/notices';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { step } from '../../../src/games/belt-foundry/core/step';
import { distance, flightTime, handlingOf, ticks, wantedBy } from '../../../src/games/belt-foundry/shared';
import { guide } from '../../../src/games/belt-foundry/ui/expedition/guide';
import { outcome } from '../../../src/games/belt-foundry/ui/outcome';
import { Exchange } from '../../../src/games/belt-foundry/ui/exchange';
import { directTrip, settlement } from '../../../src/games/belt-foundry/ui/expedition/offers';
import { passengerSheet } from '../../../src/games/belt-foundry/ui/expedition/passengers';
import { Alerts, arrived } from '../../../src/games/belt-foundry/ui/match';
import { instruments, moduleText } from '../../../src/games/belt-foundry/ui/presentation';
import { colonyMatch, pass, reopened } from './fixture';
import { EXPRESS, liner, park, serve, shipAt, waiting } from './people-ships';

describe('What is public at the colony', () => {
  it('reports a single resident on both results pages without crediting any company', () => {
    const state = colonyMatch();
    state.colony!.clock.ends = 1;
    step(state);
    const v = viewFor(state, 0);
    expect(outcome(v, 'overall')).toContain('1 person lives in the colony.');
    expect(outcome(v, 'colony')).toContain('1 settler ·');
    expect(Object.values(v.colony!.town.brought).every((n) => n === 0)).toBe(true);
  });

  it('separates target, cumulative arrivals and current residents, and uses only residents for consumption', () => {
    const v = viewFor(colonyMatch(), 0);
    const { town, waiting } = v.colony!;
    expect(wantedBy(ticks(600))).toBe(0);
    expect(wantedBy(ticks(660))).toBe(3);
    expect(guide(v).body).toContain('3 settlers per minute after minute 10');
    // One person lives there from the beginning, and the store lasts for hours.
    expect(town).toMatchObject({ population: 1, brought: { 0: 0 } });
    expect(settlement(v)).toContain('1 settler</strong>');
    expect(settlement(v)).toContain('≈ 120 min');
    // Matches that were begun before may still have nobody there, and then there is nothing to reckon.
    town.population = town.healthy = 0;
    expect(settlement(v)).toContain('0 settlers</strong>');
    expect(settlement(v)).not.toMatch(/Infinity|NaN|undefined|≈/);
    expect(settlement(v)).toContain('Fares open in 10:00');
    Object.assign(town, {
      population: 10, wanted: 17, healthy: 2, stock: { food: 80, water: 3 }, brought: { 0: 5, 1: 8 },
    });
    v.corps[1].name = 'B & <Co>';
    waiting[0].count = 44;
    waiting[1].count = 12;
    town.quotes.fares = [[23000, 3], [19000, 2], [7000, 1]];
    const html = settlement(v);
    for (const text of ['10 settlers', 'Target 17', '7 short', '13 total', 'B &amp; &lt;Co&gt;', '10/min · ≈ 8 min',
      '5/min · &lt;1 min', '44 waiting', '12 waiting', '3 × 230 cr', '2 × 190 cr', '1 × 70 cr'])
      expect(html).toContain(text);
    town.wanted = 8;
    town.stock = {};
    expect(settlement(v)).toContain('No shortfall');
    expect(settlement(v)).toContain('5/min · ≈ 0 min');
  });

  it('uses current handling for the selected destination and suppresses zero-distance or powerless estimates', () => {
    const v = viewFor(colonyMatch(), 0);
    const ship = Object.values(v.ships).find((s) => s.own)!;
    if (!ship.own) throw Error('Missing ship');
    const target = v.colony!.station;
    const modules = Object.values(ship.modules);
    ship.handling = handlingOf(modules, 0);
    const empty = directTrip(v, ship, target);
    expect(empty).toContain('Direct flight ≈');
    // The signed .24 Prospector at this seed takes 107.0, 111.3 and
    // 115.6 seconds. The display rounds up to the next five seconds.
    expect(empty).toContain('Direct flight ≈ 1:50');
    const to = v.map.stations[target];
    const gap = distance(ship.x, ship.y, to.x, to.y) - ship.radius - to.radius;
    const seconds = flightTime(ship.handling, gap)!;
    ship.handling = handlingOf(modules, 100);
    expect(flightTime(ship.handling, gap)).toBeGreaterThan(seconds);
    expect(directTrip(v, ship, target)).toContain('Direct flight ≈ 1:55');
    ship.handling = handlingOf(modules, 200);
    const loaded = directTrip(v, ship, target);
    expect(loaded).toContain('Direct flight ≈ 2:00');
    expect(loaded).toContain('Current load');
    expect(loaded).not.toEqual(empty);
    ship.near.station = null;
    expect(directTrip(v, ship, 0)).not.toEqual(loaded);
    ship.handling = handlingOf(modules, 100, () => false);
    expect(directTrip(v, ship, target)).toContain('ETA unavailable');
    ship.near.station = target;
    expect(directTrip(v, ship, target)).toBe('');
  });

  it('counts enabled service places for a passenger ship without counting switched-off or damaged rooms', () => {
    const state = colonyMatch();
    const { id } = shipAt(state, 0, liner(2));
    const v = viewFor(state, 0);
    const s = v.ships[id];
    if (!s.own) throw Error('Missing liner');
    const places = () => passengerSheet(v, id, s)?.body;
    expect(places()).toMatch(/[1-9]\d* dining seats/);
    for (const m of Object.values(s.modules)) {
      if (m.type === 'cafeteria') m.on = false;
      if (m.type === 'bathroom') m.health = 29;
    }
    expect(places()).toMatch(/0 dining seats · 0 wash stalls · [1-9]\d* recreation places/);
    expect(moduleText('oxygen', 'colony')).toContain('0.2 water/min and 10 energy/s');
    expect(moduleText('bigOxygen', 'colony')).toContain('0.15 water/min and 5 energy/s');
  });

  it('keeps public buyer schedules separate from executable market depth and out of Warp', () => {
    for (const mode of ['colony', 'warp'] as const) {
      const v = viewFor(colonyMatch({ mode }), 0);
      const exchange = new Exchange();
      const item = () => instruments(v).find((i) => i.id === 'steel')!;
      const unchanged = item().bids;
      v.news = { 7: { good: 'steel', qty: 23, filled: 0, opens: v.tick + ticks(5) + 1, closes: v.tick + ticks(311), price: 1901, state: 'announced' } };
      expect(item().bids).toEqual(unchanged);
      if (mode === 'warp') {
        expect(exchange.depth(item())).not.toContain('Outside buyer');
        continue;
      }
      expect(exchange.depth(item())).toContain('23 × 19.01 cr</b> · Planned · Opens in 0:06 · Closes in 5:11');
      Object.assign(v.news[7], { state: 'open', filled: 12 });
      expect(exchange.depth(item())).toContain('11 × 19.01 cr</b> · In bids');
      v.news[7].state = 'closed';
      expect(exchange.depth(item())).not.toContain('Outside buyer');
    }
  });
});

describe('Settlement alerts', () => {
  it('queues equal adjacent batches and concurrent companies, never their ships or receipts on another seat', () => {
    const state = colonyMatch({ seats: 3, humans: 2 });
    const before = viewFor(state, 0);
    const alerts = new Alerts(before);
    state.tick = 70;
    announceDelivery(state, 1, 10, 2, 54000, 5);
    announceDelivery(state, 1, 10, 2, 54000, 40);
    announceDelivery(state, 2, 11, 1, 22500, 40);
    const v = viewFor(state, 0);
    expect(arrived(before, v)).toBeUndefined();
    expect(alerts.update(v)).toBeUndefined();
    expect(alerts.count(v)).toBe(3);
    for (const line of Object.values(v.feed).filter((n) => n.code === 'delivered'))
      expect(Object.keys(line).sort()).toEqual(['code', 'n', 'seat', 'tick', 'urgent']);
    for (const expected of ['Company 2 delivered 2 settlers', 'Company 2 delivered 2 settlers', 'Company 3 delivered 1 settler']) {
      alerts.update(viewFor(state, 0));
      expect(alerts.nextDelivery(v)).toBe(expected);
    }
    expect(alerts.nextDelivery(v)).toBeUndefined();
    alerts.open(v);
    expect(alerts.count(v)).toBe(0);
    expect(new Alerts(v).count(v)).toBe(0);
  });

  it('does not replay a crossing before save, disconnected snapshots or catch-up on reconnect', () => {
    const state = colonyMatch();
    state.tick = 12;
    const alerts = new Alerts(viewFor(reopened(state), 0));
    for (const [tick, live] of [[40, true], [80, false], [120, true], [160, true]] as const) {
      state.tick = tick;
      announceDelivery(state, 1, 10, 1, 1900, tick - 30);
      const v = viewFor(state, 0);
      alerts.update(v, live);
      expect(alerts.nextDelivery(v)).toBe(tick === 160 ? 'Company 2 delivered 1 settler' : undefined);
      expect(alerts.count(v)).toBe(tick === 160 ? 1 : 0);
    }
  });

  it('flushes a real arrival on the winning tick, even with the usual three seconds of grouping still to go', () => {
    const state = colonyMatch();
    state.tick = 12 * 600;
    const hull = shipAt(state, 0, EXPRESS, { food: 10, water: 10 });
    serve(state, hull);
    waiting(state, 4);
    expect(perform(state, 0, { type: 'board', ship: hull.id, count: 4 }).ok).toBe(true);
    pass(state, 200);
    park(state, hull, state.colony!.station);
    expect(perform(state, 0, { type: 'disembark', ship: hull.id, people: null, least: null }).ok).toBe(true);
    const next = reopened(state);
    while (next.colony!.people.tallies[0].delivered < 4 && next.tick < state.tick + 250) step(next);
    expect(next.colony!.people.tallies[0].delivered).toBe(4);
    state.colony!.clock.ends = next.tick;
    const alerts = new Alerts(viewFor(state, 1));
    pass(state, next.tick - state.tick);
    const v = viewFor(state, 1);
    expect(v.result?.reason).toBe('cash');
    expect(v.colony!.town.brought[0]).toBe(4);
    alerts.update(v);
    expect(alerts.nextDelivery(v)).toBe('Company 1 delivered 4 settlers');
    expect(alerts.nextDelivery(v)).toBeUndefined();
    expect(Object.values(viewFor(state, 0).feed).filter((n) => n.code === 'delivered')).toMatchObject([
      { n: 4, ship: hull.id, price: state.colony!.people.tallies[0].fares },
    ]);
  });
});
