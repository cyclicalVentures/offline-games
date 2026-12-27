import { describe, expect, it, vi } from 'vitest';
import { hashOf, problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import { CELL, LIFE, POINT, fareOf } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, pass, reopened } from './fixture';
import { EXPRESS, park, serve, shipAt, waiting } from './people-ships';

vi.setConfig({ testTimeout: 60_000 });

describe('a trip', () => {
  it('begins at the exchange, goes through the airlock to a bed, and is paid for when they stand in the colony', () => {
    const state = colonyMatch();
    const ship = shipAt(state, 0, EXPRESS, { water: 10, food: 10 });
    serve(state, ship);
    const people = waiting(state, 6);
    pass(state, 5);
    // Four beds, so four come, and the first four of those who wait.
    expect(perform(state, 0, { type: 'board', ship: ship.id, count: 6 })).toMatchObject({ ok: true });
    expect(state.colony!.people.tallies[0].boarded).toBe(0);
    expect(viewFor(state, 0).colony!.people[people[0].id]).toMatchObject({ state: 'boarding', place: 'depot', berth: { ship: ship.id } });
    expect(viewFor(state, 0).ships[ship.id]).toMatchObject({ life: { berths: 4, taken: 4, people: 0, free: 0 } });
    pass(state, 200, 10);
    const { people: folk } = state.colony!;
    expect(folk.tallies[0].boarded).toBe(4);
    expect(people.map((p) => p.at.on)).toEqual(['hull', 'hull', 'hull', 'hull', 'exchange', 'exchange']);
    expect(new Set(people.slice(0, 4).map((p) => `${p.berth!.part}.${p.berth!.bed}`)).size).toBe(4);
    expect(people.slice(0, 4).every((p) => p.suit === null && p.owner === 0)).toBe(true);
    expect(state.corps[0].notices.filter((n) => n.code === 'boarded')).toMatchObject([{ n: 4, ship: ship.id }]);
    const view = viewFor(state, 0);
    expect(Object.values(view.colony!.people)).toHaveLength(4);
    expect(Object.values(viewFor(state, 1).colony!.people)).toHaveLength(0);

    expect(perform(state, 0, { type: 'disembark', ship: ship.id, people: null, least: null })).toMatchObject({ ok: false, code: 'notAtColony' });
    // Seven minutes later, when the colony wants people.
    state.tick = 7 * 600 + (state.tick % 600);
    park(state, ship, state.colony!.station);
    state.tick = 12 * 600;
    for (const p of people) p.due = state.tick;
    pass(state, 10);
    const cash = state.accounts[0].cash;
    expect(perform(state, 0, { type: 'disembark', ship: ship.id, people: null, least: null })).toMatchObject({ ok: true });
    expect(state.accounts[0].cash).toBe(cash);
    pass(state, 250, 10);
    expect(people.slice(0, 4).map((p) => p.at.on)).toEqual(['colony', 'colony', 'colony', 'colony']);
    const { delivered, fares, dead } = folk.tallies[0];
    expect([delivered, dead]).toEqual([4, 0]);
    expect(fares).toBeGreaterThan(0);
    expect(state.accounts[0].cash).toBe(cash + fares);
    expect(state.corps[0].notices.filter((n) => n.code === 'delivered')).toMatchObject([{ n: 4, price: fares }]);
    expect(problems(state)).toEqual([]);
    expect(tallyProblems(state)).toEqual([]);
  });

  it('can be ordered while the ship still comes to rest: people go through the airlock once it has', () => {
    const state = colonyMatch();
    state.tick = 12 * 600;
    const ship = shipAt(state, 0, EXPRESS, { water: 10, food: 10 });
    serve(state, ship);
    const people = waiting(state, 4);
    const places = () => people.map((p) => p.at.on);
    /** In reach of the station all the time, too fast for anybody to cross. */
    const sway = (n: number) => {
      const { x, y } = ship;
      for (let i = 0; i < n; i++) {
        Object.assign(ship, { x, y, vx: 0, vy: 4 * CELL });
        step(state);
      }
      Object.assign(ship, { x, y, vx: 0, vy: 0, spin: 0 });
    };
    ship.vy = 4 * CELL;
    expect(viewFor(state, 0).ships[ship.id]).toMatchObject({ near: { station: 0 } });
    expect(perform(state, 0, { type: 'board', ship: ship.id, count: 4 }).ok).toBe(true);
    sway(60);
    expect(places()).toEqual(['depot', 'depot', 'depot', 'depot']);
    // Whoever still waits there can be called back.
    expect(perform(state, 0, { type: 'board', ship: ship.id, count: 0 }).ok).toBe(true);
    expect(places()).toEqual(['exchange', 'exchange', 'exchange', 'exchange']);
    expect(perform(state, 0, { type: 'board', ship: ship.id, count: 4 }).ok).toBe(true);
    sway(60);
    pass(state, 200, 10);
    expect(places()).toEqual(['hull', 'hull', 'hull', 'hull']);

    park(state, ship, state.colony!.station);
    ship.vy = 4 * CELL;
    expect(perform(state, 0, { type: 'disembark', ship: ship.id, people: null, least: null }).ok).toBe(true);
    sway(60);
    expect(places()).toEqual(['hull', 'hull', 'hull', 'hull']);
    pass(state, 250, 10);
    expect(places()).toEqual(['colony', 'colony', 'colony', 'colony']);
    expect(state.colony!.people.tallies[0]).toMatchObject({ boarded: 4, delivered: 4, dead: 0 });
    expect(tallyProblems(state)).toEqual([]);
  });

  it('goes on the same after it was saved at any moment of it', () => {
    const state = colonyMatch();
    state.tick = 12 * 600;
    const ship = shipAt(state, 0, EXPRESS, { water: 10, food: 10 });
    serve(state, ship);
    waiting(state, 4);
    perform(state, 0, { type: 'board', ship: ship.id, count: 4 });
    let copy = reopened(state);
    const both = (n: number) => {
      for (let i = 0; i < n; i++) {
        step(state);
        step(copy);
        if (i % 7 === 0) copy = reopened(copy);
      }
      expect(hashOf(copy)).toBe(hashOf(state));
    };
    both(150);
    for (const s of [state, copy]) {
      park(s, s.hulls.find((h) => h.id === ship.id)!, s.colony!.station);
      expect(perform(s, 0, { type: 'disembark', ship: ship.id, people: null, least: null }).ok).toBe(true);
    }
    both(150);
    expect(state.colony!.people.tallies[0].delivered).toBe(4);
  });

  it('pays less for people who are not well, and nothing for the dead', () => {
    expect(fareOf(30_000, 100 * POINT, 100 * POINT)).toBe(45_000);
    expect(fareOf(30_000, 50 * POINT, 0)).toBe(15_000);
    expect(fareOf(30_000, 0, 0)).toBe(0);
    expect(LIFE.suit).toBe(30);
  });
});
