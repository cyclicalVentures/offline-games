import { describe, expect, it, vi } from 'vitest';
import { hashOf, problems } from '../../../src/games/belt-foundry/core/audit';
import { hullOf, partOf, planOf } from '../../../src/games/belt-foundry/core/hull';
import { cellUnder } from '../../../src/games/belt-foundry/core/moves';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import { put, stored } from '../../../src/games/belt-foundry/core/store';
import { DAY, POINT, type ModuleType, type Stock } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, pass, reopened } from './fixture';
import { FOOD, WATER, decks, liner, serve, shipAt, waiting } from './people-ships';

vi.setConfig({ testTimeout: 60_000 });

const BASE: ModuleType[] = ['command', 'quarters', 'reactor', 'reactor', 'bigOxygen'];
/** People aboard at the beginning of a day, all of them hungry to the same degree. */
function crowd(rooms: readonly ModuleType[], n: number, cargo: Stock = {}, fill = true) {
  const state = colonyMatch();
  // Whoever lives in the colony eats as well. This is only about who is aboard.
  state.colony!.town.people = 0;
  const cabins = Array.from({ length: Math.ceil(n / 2) }, () => 'cabin' as const);
  const ship = shipAt(state, 0, rooms.length > 20 ? liner(n / 2) : decks([...BASE, ...cabins, ...rooms]), cargo);
  serve(state, ship);
  const people = waiting(state, n);
  expect(perform(state, 0, { type: 'board', ship: ship.id, count: n }).ok).toBe(true);
  while (people.some((p) => p.at.on !== 'hull' || p.doing.what !== 'rest') && state.tick < 700) {
    if (fill && state.tick % 20 === 0) serve(state, ship);
    step(state);
  }
  // The evening before.
  state.tick = DAY * 2 - 30;
  for (const p of people) {
    Object.assign(p, { due: state.tick, errand: null, day: { number: 1, meals: 1, washes: 0, plays: 0 } });
    Object.assign(p.needs, { hunger: 40 * POINT, thirst: 40 * POINT, hygiene: 95 * POINT, recreation: 95 * POINT });
  }
  return { state, ship, people };
}
const room = (state: ReturnType<typeof colonyMatch>, ship: { id: number }, type: ModuleType) => hullOf(state, ship.id)!.parts.find((p) => p.type === type)!;

describe('a meal', () => {
  it('is eaten by five at a time, the others stand in line, and everybody has had one in the end', () => {
    const { state, ship, people } = crowd(['cafeteria'], 12);
    const cafeteria = room(state, ship, 'cafeteria');
    let most = 0,
      line = 0;
    const before = [FOOD, WATER].map((g) => state.ledger.consumed[g]);
    const order: number[] = [];
    for (let i = 0; i < 900; i++) {
      if (i % 20 === 0) serve(state, ship);
      step(state);
      const eating = people.filter((p) => p.doing.what === 'eat');
      most = Math.max(most, eating.length);
      line = Math.max(line, cafeteria.room!.queue.length);
      for (const p of eating) {
        if (!order.includes(p.id)) order.push(p.id);
        // Really there, and at a place of their own.
        expect(p.at.on === 'hull' && planOf(ship).at.get(cellUnder(p.at))).toBe(cafeteria);
      }
      expect(new Set(eating.map((p) => p.errand?.do === 'visit' && p.errand.spot)).size).toBe(eating.length);
    }
    expect(most).toBe(5);
    expect(line).toBeGreaterThan(2);
    expect(order).toHaveLength(12);
    expect(people.every((p) => p.day.meals === 1)).toBe(true);
    // Two food and one barrel for each, and water for the air on top.
    expect(state.ledger.consumed[FOOD] - before[0]).toBe(24);
    expect(state.ledger.consumed[WATER] - before[1]).toBeGreaterThanOrEqual(12);
    expect(problems(state)).toEqual([]);
  });

  it('waits at an empty counter, and comes out of a storage room when nobody fills it', () => {
    const { state, ship, people } = crowd(['cafeteria', 'smallStorage'], 2, { food: 5, water: 5 }, true);
    const cafeteria = room(state, ship, 'cafeteria');
    const store = room(state, ship, 'smallStorage');
    // Its bins stay empty: what bots bring goes back to where it came from.
    const clear = () => {
      for (const g of [FOOD, WATER]) cafeteria.input![g] -= put(store, g, cafeteria.input![g]);
    };
    clear();
    for (const p of people) Object.assign(p.needs, { hunger: 28 * POINT, thirst: 28 * POINT });
    let stood = false;
    for (let i = 0; i < 900 && people.some((p) => !p.day.meals || p.day.number !== 2); i++) {
      clear();
      step(state);
      stood ||= people.some((p) => p.doing.what === 'queue');
    }
    expect(stood).toBe(true);
    expect(people.every((p) => p.day.meals === 1 && p.needs.hunger > 60 * POINT)).toBe(true);
    expect(problems(state)).toEqual([]);
  });

  it('on a small ship is taken out of the storage room, the same food and water as at a table', () => {
    const { state, ship, people } = crowd(['smallStorage'], 4, { food: 20, water: 20 });
    const store = room(state, ship, 'smallStorage');
    const eaten = () => state.ledger.consumed[FOOD];
    const before = eaten(),
      had = stored(store, FOOD);
    pass(state, 800, 20);
    expect(eaten() - before).toBe(8);
    expect(stored(store, FOOD)).toBe(had - 8);
    expect(people.every((p) => p.day.meals === 1)).toBe(true);
  });

  it('with an extra portion gives health back, slowly, and only for food that is really there', () => {
    const { state, ship, people } = crowd(['cafeteria'], 2);
    for (const p of people) p.health = 50 * POINT;
    const before = state.ledger.consumed[FOOD];
    for (let i = 0; i < 400; i++) {
      if (i % 20 === 0) serve(state, ship);
      step(state);
    }
    expect(state.ledger.consumed[FOOD] - before).toBe(6);
    const [a] = people;
    expect(a.health).toBeGreaterThan(50 * POINT);
    expect(a.health).toBeLessThan(54 * POINT);
  });
});

describe('washing and playing', () => {
  it('two visits to the bathroom take one barrel, one person at a time', () => {
    const { state, ship, people } = crowd(['bathroom'], 4);
    for (const p of people) Object.assign(p.needs, { hunger: 99 * POINT, thirst: 99 * POINT, hygiene: 20 * POINT });
    const bath = room(state, ship, 'bathroom');
    let used = 0,
      had = bath.input![WATER],
      most = 0;
    for (let i = 0; i < 700; i++) {
      step(state);
      if (bath.input![WATER] < had) used += had - bath.input![WATER];
      if (i % 20 === 0) serve(state, ship);
      had = bath.input![WATER];
      most = Math.max(most, people.filter((p) => p.doing.what === 'wash').length);
    }
    expect(most).toBe(1);
    expect(people.every((p) => p.day.washes === 1 && p.needs.hygiene > 50 * POINT)).toBe(true);
    expect(used).toBe(2);
  });

  it('four play at once, and boredom only ever leads to a quarrel, never straight to harm', () => {
    const { state, people } = crowd(['recHall'], 6);
    for (const p of people) Object.assign(p.needs, { hunger: 99 * POINT, thirst: 99 * POINT, recreation: 10 * POINT });
    let most = 0;
    for (let i = 0; i < 560; i++) {
      step(state);
      most = Math.max(most, people.filter((p) => p.doing.what === 'play').length);
    }
    expect(most).toBe(4);
    expect(people.every((p) => p.day.plays >= 1)).toBe(true);

    const bored = crowd([], 4);
    for (const p of bored.people) p.needs.recreation = 0;
    let argued = false;
    for (let i = 0; i < 1500; i++) {
      if (i % 20 === 0) serve(bored.state, bored.ship);
      for (const p of bored.people) Object.assign(p.needs, { hunger: 99 * POINT, thirst: 99 * POINT, hygiene: 99 * POINT });
      step(bored.state);
      argued ||= bored.people.some((p) => p.doing.what === 'argue');
    }
    expect(argued).toBe(true);
    const lost = bored.people.reduce((n, p) => n + 100 - p.health / POINT, 0);
    expect(lost % 6).toBe(0);
    expect(lost).toBeLessThanOrEqual(4 * 6);
  });
});

describe('a line', () => {
  it('is left for another room where the turn comes much sooner, and nobody ever stands in two', () => {
    const { state, ship, people } = crowd(['cafeteria', 'cafeteria', 'smallStorage'], 8, { food: 20, water: 20 });
    const tables = hullOf(state, ship.id)!.parts.filter((p) => p.type === 'cafeteria');
    tables[1].on = false;
    for (let i = 0; i < 300 && !tables[0].room!.queue.length; i++) step(state);
    const last = tables[0].room!.queue.at(-1)!;
    expect(last).toBeDefined();
    tables[1].on = true;
    let changed = false;
    for (let i = 0; i < 700; i++) {
      if (i % 20 === 0) serve(state, ship);
      step(state);
      const { errand } = people.find((q) => q.id === last)!;
      changed ||= errand?.do === 'visit' && errand.part === tables[1].id;
      const places = tables.flatMap((b) => [...b.room!.users.filter((id) => id !== null), ...b.room!.queue]);
      expect(new Set(places).size).toBe(places.length);
    }
    expect(changed).toBe(true);
    expect(people.every((p) => p.day.meals === 1)).toBe(true);
    expect(problems(state)).toEqual([]);
  });

  it('is left by somebody who gets really hungry, if there is something to eat', () => {
    const { state, people, ship } = crowd(['recHall', 'smallStorage'], 6, { food: 20, water: 20 });
    const hall = room(state, ship, 'recHall');
    state.tick = DAY * 2 + 600;
    for (const p of people) Object.assign(p.needs, { hunger: 90 * POINT, thirst: 90 * POINT, hygiene: 90 * POINT, recreation: 30 * POINT });
    for (const p of people) Object.assign(p, { due: state.tick, errand: null });
    for (let i = 0; i < 300 && hall.room!.queue.length < 2; i++) step(state);
    const p = people.find((q) => q.id === hall.room!.queue.at(-1))!;
    p.needs.hunger = 20 * POINT;
    for (let i = 0; i < 150 && p.doing.what !== 'eat'; i++) step(state);
    expect(p.doing.what).toBe('eat');
    expect(hall.room!.queue).not.toContain(p.id);
    // Once that is done, the hall comes next.
    for (let i = 0; i < 900 && !p.day.plays; i++) step(state);
    expect(p.day.plays).toBe(1);
  });
});

describe('two companies', () => {
  it('that call the same people get each of them once, and nobody more than there are', () => {
    const state = colonyMatch();
    const ships = [0, 1].map((seat) => shipAt(state, 0, liner(8), { food: 10, water: 10 }, seat));
    const at = state.world.stations[0];
    // On the other side of the station.
    Object.assign(ships[1], { x: 2 * at.x - ships[1].x, heading: 0 });
    for (const ship of ships) serve(state, ship);
    state.colony!.people.groups = state.colony!.people.groups.map(() => 1e9);
    const people = waiting(state, 5);
    const rest = state.colony!.people.list.filter((p) => p.at.on === 'exchange' && p.at.station === 0).length - people.length;
    for (const [seat, ship] of ships.entries()) perform(state, seat, { type: 'board', ship: ship.id, count: 4 });
    pass(state, 200, 10);
    const on = ships.map((ship) => state.colony!.people.list.filter((p) => p.at.on === 'hull' && p.at.hull === ship.id));
    expect(on[0].length + on[1].length).toBe(Math.min(8, people.length + rest));
    expect(on[0]).toHaveLength(4);
    expect(on[1].every((p) => p.owner === 1) && on[0].every((p) => p.owner === 0)).toBe(true);
    expect(state.colony!.people.tallies.slice(0, 2).map((t) => t.boarded)).toEqual(on.map((o) => o.length));
    expect(problems(state)).toEqual([]);
  });
});

describe('saved in the middle of it', () => {
  it('twenty people in line, at the table, in the bath and at play go on exactly as they would have', () => {
    const { state, ship, people } = crowd(liner(10).map((p) => p.type), 20, { food: 20, water: 20 });
    for (const p of people.slice(0, 5)) Object.assign(p.needs, { hygiene: 30 * POINT, recreation: 60 * POINT });
    let copy = reopened(state);
    const seen = new Set<string>();
    for (let i = 0; i < 700; i++) {
      for (const s of [state, copy]) {
        if (i % 20 === 0) serve(s, hullOf(s, ship.id)!);
        step(s);
      }
      for (const p of state.colony!.people.list) seen.add(p.doing.what);
      if (i % 40 === 0) {
        expect(hashOf(copy)).toBe(hashOf(state));
        copy = reopened(copy);
      }
    }
    expect(hashOf(copy)).toBe(hashOf(state));
    for (const what of ['walk', 'queue', 'eat', 'wash', 'play', 'rest']) expect(seen, what).toContain(what);
    const { living } = viewFor(state, 0).ships[ship.id].modules[room(state, ship, 'cafeteria').id] as { living?: { users?: unknown[] } };
    expect(living!.users).toHaveLength(5);
    expect(partOf(hullOf(state, ship.id)!, room(state, ship, 'recHall').id)).toBeDefined();
  });
});
