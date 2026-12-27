import { describe, expect, it, vi } from 'vitest';
import { hashOf, problems } from '../../../src/games/belt-foundry/core/audit';
import { takeOver } from '../../../src/games/belt-foundry/core/claiming';
import { peopleIn, peopleOn } from '../../../src/games/belt-foundry/core/colony/folk';
import type { Person } from '../../../src/games/belt-foundry/core/colony/state';
import { hurt } from '../../../src/games/belt-foundry/core/damage';
import { hullOf, planOf } from '../../../src/games/belt-foundry/core/hull';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import type { Hull, Part, State } from '../../../src/games/belt-foundry/core/state';
import { CELL, LIFE, MODULES, POINT, type ModuleDef, type ModuleType } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, pass, reopened } from './fixture';
import { EXPRESS, WATER, along, park, serve, shipAt, waiting } from './people-ships';

vi.setConfig({ testTimeout: 60_000 });

const partsOf = (hull: Hull, type: ModuleType) => hull.parts.filter((p) => p.type === type);
const shoot = (state: State, hull: Hull, part: Part) => hurt(state, hull, part, 100_000, { x: hull.x + 9 * CELL, y: hull.y });
/** A ship at an exchange with everybody in their beds. */
function settled(modules = EXPRESS, n = 4, seat = 0) {
  const state = colonyMatch();
  const ship = shipAt(state, 0, modules, { water: 20, food: 20 }, seat);
  serve(state, ship);
  const people = waiting(state, n);
  expect(perform(state, seat, { type: 'board', ship: ship.id, count: n }).ok).toBe(true);
  pass(state, 150, 10);
  expect(people.every((p) => p.at.on === 'hull')).toBe(true);
  return { state, ship, people };
}
const alive = (people: Person[]) => people.filter((p) => p.at.on !== 'dead');
/** Far from everything, so that nothing else happens to it. */
const away = (state: State, hull: Hull) => Object.assign(hull, { x: state.world.radius * 0.7, y: 0, route: [], moved: state.tick });

describe('air', () => {
  it('takes the water and the energy that the generators are said to need', () => {
    const { state, ship, people } = settled(along(['command', 'quarters', 'reactor', 'reactor', 'oxygen', 'oxygen', 'cabin', 'smallStorage']), 2);
    // The reserve is full, so from here on only breath counts.
    for (let i = 0; i < 600; i++) {
      if (i % 20 === 0) serve(state, ship);
      step(state);
    }
    const generators = partsOf(ship, 'oxygen');
    const barrels = () => generators.reduce((n, p) => n + p.input![WATER] * 60_000 + p.room!.opened, 0) - state.ledger.arrived[WATER] * 60_000;
    const before = barrels();
    const air = ship.air!;
    for (let i = 0; i < 600; i++) {
      if (i % 20 === 0) serve(state, ship);
      step(state);
    }
    // Two people, a fifth of a barrel a minute for each.
    expect(before - barrels()).toBe(2 * 0.2 * 60_000);
    expect(ship.air).toBe(air);
    expect(air).toBe(4 * LIFE.reserve * 10);
    expect(people.every((p) => p.needs.oxygen === 100 * POINT)).toBe(true);
    expect(viewFor(state, 0).ships[ship.id]).toMatchObject({ life: { air: { people: 4, reserve: 60, capacity: 60 } } });
  });

  it('that runs out sends everybody to the suit in their own locker, and only then costs health', () => {
    const { state, ship, people } = settled();
    away(state, ship);
    for (const part of partsOf(ship, 'oxygen')) perform(state, 0, { type: 'setActive', ship: ship.id, module: part.id, on: false });
    ship.air = 0;
    pass(state, 60, 5);
    expect(people.every((p) => p.suit !== null)).toBe(true);
    // The time to the locker cost some breath, and no health.
    expect(people.every((p) => p.health === 100 * POINT && p.needs.oxygen > 60 * POINT)).toBe(true);
    pass(state, 200, 20);
    expect(people.every((p) => p.health === 100 * POINT)).toBe(true);
    // Switched on again in time: they put the suits back, and those fill up.
    for (const part of partsOf(ship, 'oxygen')) perform(state, 0, { type: 'setActive', ship: ship.id, module: part.id, on: true });
    for (let i = 0; i < 400; i++) {
      if (i % 20 === 0) serve(state, ship);
      step(state);
    }
    expect(people.every((p) => p.suit === null && p.tank === LIFE.suit * 10 && p.needs.oxygen === 100 * POINT)).toBe(true);
  });

  it('that never comes back kills after the suit is empty, once, and nobody is paid for the dead', () => {
    const { state, ship, people } = settled();
    away(state, ship);
    for (const part of partsOf(ship, 'oxygen')) perform(state, 0, { type: 'setActive', ship: ship.id, module: part.id, on: false });
    ship.air = 0;
    let first = 0;
    for (let i = 0; i < 1200 && !first; i++) {
      step(state);
      if (people.some((p) => p.at.on === 'dead')) first = i;
    }
    // 30 seconds of suit, then some breath, then 20 seconds of harm.
    expect(first).toBeGreaterThan(600);
    pass(state, 300);
    expect(alive(people)).toHaveLength(0);
    expect(state.colony!.people.tallies[0]).toMatchObject({ dead: 4, delivered: 0 });
    expect(state.corps[0].notices.filter((n) => n.code === 'personDied').reduce((n, l) => n + l.n!, 0)).toBe(4);
    expect(state.corps[0].notices.some((n) => n.code === 'supplyLow')).toBe(true);
  });

  it('that is too little for all goes round, so that nobody dies while there is enough for most', () => {
    const { state, ship, people } = settled();
    away(state, ship);
    const [one] = partsOf(ship, 'oxygen');
    perform(state, 0, { type: 'setActive', ship: ship.id, module: one.id, on: false });
    for (const p of people) p.tank = 0;
    ship.air = 0;
    for (let i = 0; i < 300; i++) {
      if (i % 20 === 0) serve(state, ship);
      step(state);
    }
    const left = people.map((p) => p.needs.oxygen / POINT);
    expect(Math.max(...left) - Math.min(...left)).toBeLessThan(5);
    expect(alive(people)).toHaveLength(4);
  });
});

describe('a ship that breaks', () => {
  it('leaves people whose cabin is gone without a bed, or gives them another one', () => {
    const { state, ship, people } = settled(along(['command', 'quarters', 'reactor', 'reactor', 'oxygen', 'oxygen', 'cabin', 'cabin', 'cabin', 'smallStorage']), 4);
    const cabin = ship.parts.find((p) => p.id === people[0].berth!.part)!;
    const mates = people.filter((p) => p.berth!.part === cabin.id);
    for (let i = 0; i < 1000 && !mates.every((p) => p.doing.what === 'chat' || p.doing.what === 'rest'); i++) {
      if (i % 20 === 0) serve(state, ship);
      step(state);
    }
    shoot(state, ship, cabin);
    pass(state, 100, 5);
    expect(mates).toHaveLength(2);
    for (const p of mates) {
      expect(p.at.on).toBe('hull');
      expect(p.berth!.part).not.toBe(cabin.id);
    }
    expect(new Set(people.map((p) => `${p.berth!.part}.${p.berth!.bed}`)).size).toBe(4);
    // Those two were in it.
    expect(mates.every((p) => p.health < 100 * POINT)).toBe(true);
  });

  it('in two takes everybody along with the half they are in, with its share of the air', () => {
    const rooms: ModuleType[] = ['command', 'quarters', 'reactor', 'reactor', 'oxygen', 'oxygen', 'cabin', 'cabin', 'oxygen', 'cabin', 'oxygen', 'smallStorage'];
    const { state, ship, people } = settled(along(rooms), 6);
    away(state, ship);
    for (let i = 0; i < 300; i++) {
      if (i % 20 === 0) serve(state, ship);
      step(state);
    }
    const all = ship.air!;
    expect(all).toBeGreaterThan(200);
    // The corridor right behind the airlock and everything that hangs on it goes, one cell after the other.
    const halls = partsOf(ship, 'corridor').sort((a, b) => b.x - a.x);
    const cut = halls[Math.floor(halls.length / 2)];
    const beside = ship.parts.filter((p) => p !== cut && MODULES[p.type].floor === 'room' && p.x <= cut.x && p.x + (MODULES[p.type] as ModuleDef).w > cut.x && Math.abs(p.y) < 3 && p.type !== 'corridor');
    for (const part of [cut, ...beside]) if (ship.parts.includes(part)) shoot(state, ship, part);
    expect(problems(state)).toEqual([]);
    const hulls = state.hulls.filter((h) => h.owner === 0);
    const wrecks = state.rocks.filter((r) => r.ship);
    const airs = [...hulls.map((h) => h.air ?? 0), ...wrecks.map((r) => r.ship!.air ?? 0)];
    expect(airs.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(all);
    const places = people.map((p) => p.at.on);
    expect(places.every((on) => on === 'hull' || on === 'wreck' || on === 'space')).toBe(true);
    const copy = reopened(state);
    pass(state, 100, 5);
    pass(copy, 100, 5);
    expect(hashOf(copy)).toBe(hashOf(state));
  });

  it('for good becomes a wreck with people in it, and any company can save them', () => {
    const { state, ship, people } = settled(EXPRESS, 4, 0);
    away(state, ship);
    // Without its command module and its quarters nobody steers it and nobody lives on it.
    for (const type of ['quarters', 'command'] as const) for (const part of partsOf(ship, type)) shoot(state, ship, part);
    pass(state, 20, 5);
    expect(hullOf(state, ship.id)).toBeUndefined();
    const wreck = state.rocks.find((r) => r.ship && peopleIn(state, r.id).length)!;
    expect(peopleIn(state, wreck.id)).toHaveLength(4);
    expect(viewFor(state, 0).colony!.people[people[0].id]).toMatchObject({ state: 'stranded', place: { rock: wreck.id } });
    expect(wreck.ship!.air).toBeGreaterThan(0);

    const other = shipAt(state, 0, EXPRESS, { water: 10 }, 1);
    serve(state, other);
    // From far away nobody knows of them.
    expect(perform(state, 1, { type: 'rescue', ship: other.id, rock: wreck.id })).toMatchObject({ ok: false, code: 'noTarget' });
    expect(perform(state, 1, { type: 'rescue', ship: other.id, rock: state.nextBody + 1 })).toMatchObject({ ok: false, code: 'noTarget' });
    Object.assign(other, { x: wreck.x + planOf(other).radius + 110 * CELL, y: wreck.y, heading: 32768 });
    pass(state, 20, 5);
    // It flies there by itself, and somebody who sends it elsewhere calls that off.
    const save = () => perform(state, 1, { type: 'rescue', ship: other.id, rock: wreck.id });
    expect(save()).toMatchObject({ ok: true });
    expect(viewFor(state, 1).ships[other.id]).toMatchObject({ life: { rescue: wreck.id }, route: [{ target: wreck.id }] });
    expect(hashOf(reopened(state))).toBe(hashOf(state));
    expect(people.every((p) => p.berth?.hull !== other.id)).toBe(true);
    expect(perform(state, 1, { type: 'stop', ship: other.id }).ok).toBe(true);
    expect(other.rescue).toBeUndefined();
    expect(save().ok).toBe(true);
    expect(perform(state, 1, { type: 'undoWaypoint', ship: other.id }).ok).toBe(true);
    expect(other.rescue).toBeUndefined();
    expect(save().ok).toBe(true);
    perform(state, 1, { type: 'move', ship: other.id, x: other.x, y: other.y + 20 * CELL, heading: null, queue: false });
    pass(state, 10, 5);
    expect(other.rescue).toBeUndefined();
    expect(save()).toMatchObject({ ok: true });
    for (let i = 0; i < 900 && other.rescue !== undefined; i++) step(state);
    expect(people.filter((p) => p.errand?.do === 'board')).toHaveLength(4);
    // Another ship cannot redirect people already walking to the airlock.
    const second = shipAt(state, 0, EXPRESS, { water: 10 }, 1);
    expect(perform(state, 1, { type: 'rescue', ship: second.id, rock: wreck.id })).toMatchObject({ ok: false, code: 'nobodyThere' });
    expect(people.every((p) => p.berth?.hull === other.id)).toBe(true);
    expect(hashOf(reopened(state))).toBe(hashOf(state));
    pass(state, 250, 5);
    expect(peopleOn(state, other)).toHaveLength(4);
    expect(people.every((p) => p.owner === 1 && p.berth!.hull === other.id)).toBe(true);
    expect(state.colony!.people.tallies.slice(0, 2).map((t) => [t.rescued, t.dead])).toEqual([[0, 0], [4, 0]]);
    expect(perform(state, 1, { type: 'rescue', ship: other.id, rock: wreck.id })).toMatchObject({ ok: false, code: 'nobodyThere' });
  });

  it('and is taken over has the people aboard who were in the wreck', () => {
    const { state, ship, people } = settled();
    away(state, ship);
    for (const type of ['quarters', 'command'] as const) for (const part of partsOf(ship, type)) shoot(state, ship, part);
    pass(state, 20, 5);
    const wreck = state.rocks.find((r) => peopleIn(state, r.id).length)!;
    const n = peopleIn(state, wreck.id).length;
    const other = shipAt(state, 0, EXPRESS, { water: 10 }, 1);
    Object.assign(other, { x: wreck.x + planOf(other).radius + 30 * CELL, y: wreck.y });
    const bot = state.corps[1].bots.find((b) => b.home === other.id)!;
    expect(takeOver(state, state.corps[1], bot, wreck)).toBe(true);
    expect(problems(state)).toEqual([]);
    const hull = state.hulls.at(-1)!;
    expect(peopleOn(state, hull)).toHaveLength(n);
    expect(people.every((p) => p.owner === 1)).toBe(true);
    pass(state, 50, 5);
  });
});

describe('outside', () => {
  it('people who lost their room go back aboard while the ship lies still', () => {
    const { state, ship, people } = settled(along(['command', 'quarters', 'reactor', 'reactor', 'oxygen', 'oxygen', 'cabin', 'cabin', 'smallStorage']), 2);
    away(state, ship);
    const [p] = people;
    Object.assign(p, { at: { on: 'space', x: ship.x + 30 * CELL, y: ship.y + 20 * CELL, from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, start: state.tick, end: state.tick }, errand: null, due: state.tick });
    pass(state, 120, 5);
    expect(p.at.on).toBe('hull');
    expect(p.health).toBe(100 * POINT);
  });

  it('people who were called aboard go back when the ship leaves, and can be called by another one', () => {
    const state = colonyMatch();
    const ship = shipAt(state, 0, EXPRESS);
    serve(state, ship);
    const people = waiting(state, 4);
    expect(perform(state, 0, { type: 'board', ship: ship.id, count: 4 }).ok).toBe(true);
    pass(state, 14, 1);
    expect(people.some((p) => p.at.on === 'space')).toBe(true);
    const from = { x: ship.x, y: ship.y };
    Object.assign(ship, { x: ship.x + 900 * CELL, vx: 40 * CELL });
    pass(state, 150, 5);
    expect(people.filter((p) => p.at.on === 'exchange' || p.at.on === 'hull')).toHaveLength(4);
    expect(people.filter((p) => p.at.on === 'exchange').every((p) => p.owner === null && !p.berth)).toBe(true);
    expect(from.x).not.toBe(ship.x);
  });

  it('those who have not left the station yet can be called back', () => {
    const state = colonyMatch();
    const ship = shipAt(state, 0, EXPRESS);
    const people = waiting(state, 4);
    const orders = () => perform(state, 0, { type: 'board', ship: ship.id, count: 4 });
    expect(orders().ok).toBe(true);
    expect(perform(state, 0, { type: 'board', ship: ship.id, count: 0 }).ok).toBe(true);
    expect(people.every((p) => p.at.on === 'exchange' && p.owner === null)).toBe(true);
    expect(perform(state, 0, { type: 'board', ship: ship.id, count: 0 })).toMatchObject({ ok: false, code: 'nobodyThere' });
    // Two companies after the same four people.
    const rival = shipAt(state, 0, EXPRESS, {}, 1);
    park(state, rival, 0);
    expect(orders().ok).toBe(true);
    expect(perform(state, 1, { type: 'board', ship: rival.id, count: 4 })).toMatchObject({ ok: false, code: 'nobodyThere' });
  });
});
