import { describe, expect, it } from 'vitest';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { viewFor } from '../src/games/belt-foundry/core/seat';
import { extend, runClock } from '../src/games/belt-foundry/core/colony/clock';
import { EXTRA_MINUTES, MATCH_MINUTES, ticks, type LifeView, type MatchMinutes, type PersonView } from '../src/games/belt-foundry/shared';
import { livingRoom, passengerHud, passengerSheet } from '../src/games/belt-foundry/ui/expedition/passengers';
import { incompatible, supplyPlan } from '../src/games/belt-foundry/ui/expedition/planning';
import { TransferPlan } from '../src/games/belt-foundry/ui/expedition/transfer';
import { estimate, passengerEstimate } from '../src/games/belt-foundry/ui/expedition/offers';
import { deadline, guide, timeLeft } from '../src/games/belt-foundry/ui/expedition/guide';
import { headline, outcome } from '../src/games/belt-foundry/ui/outcome';
import { resourcesButton } from '../src/games/belt-foundry/ui/stores';
import { orders } from '../src/games/belt-foundry/ui/exchange';
import { Contact } from '../src/games/belt-foundry/ui/controls';
import { status } from '../src/games/belt-foundry/ui/inspection';
import { noticeText } from '../src/games/belt-foundry/ui/match';

const start = (minutes: MatchMinutes = 40) => newMatch({
  match: 'expedition', mode: 'colony', minutes, seed: 7,
  players: [{ name: 'Pilot', human: true }, { name: 'Engineer', human: true }],
});

describe('Colony cash deadline', () => {
  it('shares only public competitors’ scores, uses cash including holds and ranks tied winners together', () => {
    const players = ['A <B>', 'Ben', 'Juniper', 'Skye'].map((name, seat) => ({ name, human: seat < 2 }));
    const state = newMatch({ players, seed: 7, match: 'scores', mode: 'colony', minutes: 30 });
    const colony = state.colony!;
    state.accounts[0].cash = state.accounts[2].cash = 60123;
    state.accounts[1].cash = 60000;
    state.accounts[0].cashHeld = 60000;
    state.accounts[3].cash = 77700;
    state.corps[3].conceded = true;
    for (const seat of [0, 1]) {
      const v = viewFor(state, seat);
      expect(v.colony!.scores).toEqual({ 0: 60123, 1: 60000, 2: 60123, 3: 77700 });
      expect(v.corps[1 - seat]).not.toHaveProperty('cashHeld');
      const board = guide(v).body.match(/<ol.*?<\/ol>/s)![0];
      expect(board).toContain(`data-key="seat-${seat}" class="mine"`);
      expect(board).toMatch(/>1<.*A &lt;B&gt;.*601\.23 cr.*>1<.*Juniper.*>AI<.*601\.23 cr.*>3<.*Ben.*600 cr.*Skye.*Conceded/s);
    }
    state.tick = colony.clock.ends;
    runClock(state, colony);
    expect(state.result?.winners).toEqual([0, 2]);
    extend(state, colony);
    state.accounts[1].cash = 60200;
    expect(guide(viewFor(state, 0)).body).toMatch(/>1<.*Ben.*602 cr.*>2<.*601\.23 cr/s);
    const warp = viewFor(newMatch({ players, seed: 7, match: 'w' }), 0);
    expect(warp.colony).toBeUndefined();
    for (const corp of Object.values(warp.corps)) expect(Object.keys(corp)).not.toContain('scores');
  });

  it('shows cash including reservations on the map and keeps settlement stock out of pickups', () => {
    const v = viewFor(start(), 0);
    v.me.cash = 60000;
    v.me.cashHeld = 15000;
    expect(resourcesButton(v)).toContain('600 credits total');
    v.me.depot.stations[0].stock.steel = 2;
    v.me.depot.stations[v.colony!.station] = { stock: { steel: 8 }, held: {} };
    expect(orders(v, true)).toContain('pickup:steel:0');
    expect(orders(v, true)).not.toContain('pickup:steel:' + v.colony!.station);
  });

  it.each(MATCH_MINUTES)('uses the %i minute host clock, including the last fraction of a second', (minutes) => {
    const state = start(minutes);
    const v = viewFor(state, 0);
    expect(timeLeft(v)).toEqual(minutes * 60);
    expect(guide(v).body).toContain('Most cash wins');
    expect(guide(v).body).not.toMatch(/warp/i);
    state.tick = v.colony!.clock.ends - 1;
    expect(timeLeft(viewFor(state, 0))).toBe(1);
  });

  it.each(MATCH_MINUTES)('warns at 10 and 1 minute and resets after an extension in a %i minute race', (minutes) => {
    const state = start(minutes);
    const colony = state.colony!;
    for (const [seconds, label, tone] of [
      [601, '10:01', 'plain'], [600, '10:00', 'warn'], [61, '1:01', 'warn'], [60, '1:00', 'danger'],
    ] as const) {
      state.tick = colony.clock.ends - ticks(seconds);
      for (const seat of [0, 1]) {
        const html = deadline(viewFor(state, seat));
        expect(html).toContain(`class="${tone} deadline"`);
        expect(html).toContain(`aria-label="${label}"`);
        expect(html).toContain(`<span>${label}</span>`);
      }
    }
    state.tick = colony.clock.ends;
    runClock(state, colony);
    expect(deadline(viewFor(state, 0))).toContain('danger deadline');
    extend(state, colony);
    for (const seat of [0, 1]) {
      const html = deadline(viewFor(state, seat));
      expect(html).toContain('plain deadline');
      expect(html).toContain('aria-label="20:00"');
    }
  });

  it('keeps both winners, shows only cash for ranking and allows only the host to extend', () => {
    const state = start();
    state.tick = state.colony!.clock.ends;
    runClock(state, state.colony!);
    const host = viewFor(state, 0);
    expect(headline(host).title).toContain('Tie');
    const result = outcome(host, 'overall', true);
    expect(result).toContain('Extend +20 min');
    expect(result).not.toMatch(/warp|all together/i);
    expect(outcome(host, 'colony')).toContain('Delivered alive');
    expect(outcome(viewFor(state, 1), 'overall', true)).not.toContain('data-do="extend"');
    expect(outcome(host, 'overall', false)).not.toContain('data-do="extend"');
    extend(state, state.colony!);
    expect(timeLeft(viewFor(state, 0))).toBe(EXTRA_MINUTES * 60);
    state.tick += ticks(EXTRA_MINUTES * 60);
    runClock(state, state.colony!);
    expect(outcome(viewFor(state, 0), 'overall', true)).toContain('Extend +20 min');
  });
});

function deck() {
  const v = viewFor(start(), 0);
  const id = Number(Object.keys(v.ships).find((key) => v.ships[+key].own));
  const ship = v.ships[id];
  if (!ship.own) throw new Error('Missing starter ship');
  const life: LifeView = {
    taken: 1, berths: 2, people: 1, free: 1, health: 90, happiness: 72,
    air: { people: 2, reserve: 29, capacity: 30 }, food: 4, water: 0,
  };
  const person: PersonView = {
    ship: id, berth: { ship: id, module: 1, bed: 0 }, looks: 0, since: 0, until: null,
    place: { ship: id, path: [[0, 0]], start: 0 }, state: 'aboard', doing: 'queue',
    needs: [98, 72, 65, 50, 42], health: 90, happiness: 72, suit: ticks(8),
  };
  v.colony!.people = { 7: person };
  return { v, id, ship, life, person };
}

describe('Passenger controls', () => {
  it('names the ship and scarce supply once and distinguishes a current estimate from a past warning', () => {
    const { v, id, ship, life } = deck();
    ship.life = life;
    const n = { code: 'supplyLow', tick: 7, urgent: true, ship: id } as const;
    expect(noticeText({ ...n, good: 'water' }, v)).toBe(ship.name + ' · Water low · Now under 1 min');
    life.food = 1;
    expect(noticeText({ ...n, good: 'food' }, v)).toBe(ship.name + ' · Food low · Now ≈ 1 min');
    expect(noticeText(n, v)).toContain('Air running low');
    life.food = null;
    expect(noticeText({ ...n, good: 'food' }, v)).toBe(ship.name + ' · Food low');
    expect(noticeText({ ...n, good: 'water' })).toBe('Water low');
  });

  it('offers rescue for someone stranded outside, without displaying private passenger data', () => {
    const { v, ship, id, life } = deck();
    ship.life = life;
    const sheet = () => passengerSheet(v, id, ship)!.body;
    const place = { from: { x: 0, y: 0 }, to: { x: 1, y: 1 }, start: 0, end: 10 };
    v.colony!.strangers[123] = { looks: 2, owner: null, place, doing: 'cross' };
    expect(sheet()).not.toContain('rescue:outside');
    v.tick = 11;
    expect(sheet()).toContain('rescue:outside');
    expect(sheet()).not.toContain('person:123');
  });

  it('renders a pirate contact without a company or a place in the standings', () => {
    const { v, id, ship } = deck();
    v.ships[121] = { ...ship, own: false, modules: {}, sighting: 1, owner: 99 };
    expect(new Contact(121, 1, id).body(v)).toContain('Pirates');
    expect(noticeText({ code: 'attacked', tick: 9, urgent: true, seat: 99, ship: id }, v)).toContain('attacked by pirates');
  });

  it('keeps empty hulls clear and shows accessible supplies on a ship with a berth', () => {
    const { v, id, ship, life } = deck();
    expect(passengerHud(ship)).toBe('');
    expect(passengerSheet(v, id, ship)).toBeUndefined();
    ship.life = life;
    const hud = passengerHud(ship);
    expect(hud).toContain('Low · Water');
    expect(hud).toContain('Health 90%, happiness 72%');
    const { body: detail, foot } = passengerSheet(v, id, ship, 7)!;
    expect(detail.match(/role="meter"/g)).toHaveLength(5);
    expect(detail).toContain('Suit air · 8s');
    expect(foot).toContain('data-do="passengers"');
    ship.life.berths = 0;
    expect(passengerSheet(v, id, ship, 7)).toBeUndefined();
  });

  it('shows a room queue from the owner view only, with wait and partial barrel', () => {
    const { v, ship, id, life } = deck();
    ship.life = life;
    const room = { ...Object.values(ship.modules)[0], living: { users: [null], queue: [7, 99], wait: 6, opened: 0.5 } };
    const html = livingRoom(v, id, room);
    expect(html).toContain('2 waiting · ≈ 6s');
    expect(html).toContain('0.5');
    expect(html).toContain('person:7');
    expect(html).not.toContain('person:99');
  });

  it('warns about the wrong catalogue before loading and advises on cabins only', () => {
    const parts = [{ type: 'cabin' as const, x: 0, y: 0, rot: 0 as const }];
    expect(incompatible('warp', parts)).toContain('Cabin');
    expect(incompatible('colony', parts)).toBe('');
    expect(supplyPlan([])).toBe('');
    expect(supplyPlan(parts)).toContain('Short by 2');
  });
});

describe('Resources and passenger orders', () => {
  it('warns before boarding when air falls short and still lets the player decide', () => {
    const { id, ship, v, life } = deck();
    ship.life = life;
    life.air.people = 0;
    ship.near.station = 0;
    v.colony!.waiting[0].count = 3;
    const plan = new TransferPlan(v, id, 0, 'passengers');
    expect(plan.html(v, ship, false)).toContain('Air for 0 of 2');
    expect(plan.command(v, ship)).toEqual({ type: 'board', ship: id, count: 1 });
    const generator = { ...Object.values(ship.modules)[0], type: 'oxygen' as const,
      input: { stock: {}, incoming: {}, want: {} }, living: { opened: 0, making: 0 },
      status: { state: 'running' as const, blockers: [] } };
    expect(status(generator)).toContain('No water at generator');
  });

  it('boards only the requested number within range, without switching depots silently', () => {
    const { id, ship, v, life } = deck();
    v.colony!.waiting[0].count = 6;
    ship.near.station = 0;
    const plan = new TransferPlan(v, id, 0, 'passengers');
    expect(plan.command(v, ship)).toBeUndefined();
    ship.life = life;
    expect(plan.command(v, ship)).toEqual({ type: 'board', ship: id, count: 1 });
    plan.cargo.n = 2;
    expect(plan.command(v, ship)).toBeUndefined();
    plan.edit('transferMax', '', undefined, v, ship);
    expect(plan.cargo.n).toBe(1);
    ship.near.station = 1;
    expect(plan.command(v, ship)).toBeUndefined();
    expect(plan.html(v, ship, false)).toContain('Fly to Depot 1');
  });

  it('distinguishes my stock from settlement deals and rechecks current offers and free cargo', () => {
    const { id, ship, v } = deck();
    const town = v.colony!.station;
    const plan = new TransferPlan(v, id, 0);
    ship.cargo.stock.steel = 5;
    ship.cargo.held.steel = 2;
    ship.near.station = 0;
    expect(plan.html(v, ship, false)).toContain('aria-label="Steel, 3 available"');
    expect(plan.command(v, ship)).toEqual({ type: 'unload', station: 0, loads: [{ ship: id, goods: { steel: 3 } }] });
    plan.choose('transferWith', 'station:' + town);
    v.colony!.town.quotes.bids.steel = [[700, 1], [500, 1]];
    expect(plan.command(v, ship)).toBeUndefined();
    ship.near.station = town;
    expect(plan.maximum(v, ship)).toBe(2);
    expect(plan.html(v, ship, false)).toContain('12 cr for 2 units');
    expect(plan.command(v, ship)).toEqual({ type: 'deal', ship: id, good: 'steel', side: 'sell', qty: 2, limit: null });
    plan.edit('protect', '', undefined, v, ship);
    v.colony!.town.quotes.bids.steel = [[499, 3]];
    expect(plan.command(v, ship)).toBeUndefined();
    expect(plan.html(v, ship, false)).toContain('Outside your price limit');
    plan.edit('direction', 'receive', undefined, v, ship);
    v.colony!.town.quotes.asks = { steel: [[1000, 5]] };
    v.me.cash = 1500;
    v.me.cashHeld = 1000;
    expect(plan.maximum(v, ship)).toBe(0);
    expect(plan.html(v, ship, false)).toContain('Need 5 cr more');
    v.me.cashHeld = 0;
    expect(plan.html(v, ship, false)).toContain('<span>Steel</span><small>Buy up to 1</small>');
    expect(plan.command(v, ship)).toEqual({ type: 'deal', ship: id, good: 'steel', side: 'buy', qty: 1, limit: null });
  });

  it('uses living IDs only, honors partial availability and never assumes a payment', () => {
    const { v, id, ship, person, life } = deck();
    ship.life = life;
    ship.near.station = v.colony!.station;
    const plan = new TransferPlan(v, id, ship.near.station, 'passengers');
    v.colony!.people[8] = { ...person, looks: 1, health: 0 };
    v.colony!.people[9] = { ...person, looks: 2, health: 100, happiness: 100 };
    v.colony!.town.quotes.fares = [[20000, 1]];
    expect(plan.command(v, ship)).toBeUndefined();
    plan.edit('selectAboard', '', undefined, v, ship);
    expect([...plan.selected]).toEqual([7, 9]);
    expect(plan.command(v, ship)).toBeUndefined();
    plan.edit('traveller', '9', undefined, v, ship);
    expect(plan.html(v, ship, false)).toContain('Estimated payout · 252 cr');
    expect(plan.command(v, ship)).toEqual({ type: 'disembark', ship: id, people: [7], least: null });
    person.state = 'leaving';
    expect(plan.command(v, ship)).toBeUndefined();
    expect(plan.html(v, ship, false)).toContain('Recall passengers');
    expect(v.colony!.town.quotes.fares).toEqual([[20000, 1]]);
  });

  it('reads the whole ladder and shares one estimated base across a group', () => {
    const { person } = deck();
    expect(estimate([[80, 4], [95, 5]], 7, 415)).toEqual({ units: 5, cash: 415, last: 95 });
    expect(passengerEstimate([[200, 1], [100, 1]], [person, person])).toEqual({ base: 150, total: 378 });
  });
});
