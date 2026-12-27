import { describe, expect, it, vi } from 'vitest';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { BINS, KINDS, bag, indexOf, pour } from '../../../src/games/belt-foundry/core/bag';
import { claimsOf, freeAboard } from '../../../src/games/belt-foundry/core/claims';
import { cargoOf, planOf } from '../../../src/games/belt-foundry/core/hull';
import { needsOf } from '../../../src/games/belt-foundry/core/needs';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { Hull, Part, State } from '../../../src/games/belt-foundry/core/state';
import type { ModuleType, OwnShipView } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, pass, reopened } from './fixture';
import { along, liner, shipAt, waiting } from './people-ships';

vi.setConfig({ testTimeout: 60_000 });
const { food: FOOD, water: WATER } = indexOf;
const rooms = (hull: Hull, type: ModuleType) => hull.parts.filter((p) => p.type === type);
const own = (state: State, hull: Hull) => viewFor(state, hull.owner).ships[hull.id] as OwnShipView;
const full = (part: Part) => BINS[part.type]!.every((n, g) => part.input![g] === n);
/** The needs of a hull, the most urgent first. */
const wanted = (state: State, hull: Hull) =>
  needsOf(state, state.corps[hull.owner], hull, claimsOf(state.corps[hull.owner])).sort((a, b) => b.score - a.score);

describe('bins of rooms for people', () => {
  it('are filled by bots out of the storage rooms, and what lies in them is spoken for', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, liner(2), { water: 30, food: 30 });
    const before = freeAboard(hull, claimsOf(state.corps[0]));
    expect([before[FOOD], before[WATER]]).toEqual([30, 30]);
    pass(state, 600, 10);
    const all = planOf(hull);
    for (const part of [...all.services, ...all.airs]) if (BINS[part.type]) expect(full(part), part.type).toBe(true);
    // One barrel is open in the generator, which fills the reserve of the ship.
    const cargo = cargoOf(hull);
    const bins = bag();
    for (const part of hull.parts) if (part.input) pour(bins, part.input);
    expect(cargo[FOOD]).toBe(30 - bins[FOOD]);
    const after = freeAboard(hull, claimsOf(state.corps[0]));
    expect([after[FOOD], after[WATER]]).toEqual([cargo[FOOD], cargo[WATER]]);
    // Nobody carries anything back and forth afterwards.
    pass(state, 300, 10);
    expect(state.corps[0].bots.filter((b) => b.home === hull.id && b.job && b.job.task !== 'operate' && b.job.task !== 'energy')).toEqual([]);
    expect(cargoOf(hull)[FOOD]).toBe(cargo[FOOD]);
    expect(tallyProblems(state)).toEqual([]);
  });

  it('get water for air first of all once somebody is aboard', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, liner(2), { water: 30, food: 30 });
    const [air] = rooms(hull, 'bigOxygen');
    const [counter] = rooms(hull, 'cafeteria');
    /** Places in the order of urgency: water for a room, and the first one of anything else. */
    const at = (part: Part, good: number | null = WATER) => wanted(state, hull).findIndex((n) => 'part' in n.to && n.to.part === part.id && n.good === good);
    const [helm] = rooms(hull, 'command');
    const [engine] = rooms(hull, 'thruster');
    for (const part of hull.parts) {
      state.ledger.energyLost += part.energy;
      part.energy = 0;
    }
    // Nobody breathes yet, so the machines get their energy first.
    expect(at(air)).toBeGreaterThan(at(engine, null));
    waiting(state, 1);
    const guest = state.colony!.people.list.at(-1)!;
    guest.berth = { hull: hull.id, part: rooms(hull, 'cabin')[0].id, bed: 0 };
    const needs = wanted(state, hull);
    const before = needs.slice(0, at(air)).map((n) => (n.to as { part: number }).part);
    expect(new Set(before)).toEqual(new Set([helm.id]));
    expect(needs[at(air)].urgent).toBe(air);
    // Its priority makes no difference to that.
    air.priority = 'low';
    counter.priority = 'high';
    expect(at(air)).toBeLessThan(at(counter));
  });

  it('keep the air good and the counter full for a whole trip', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, liner(3), { water: 40, food: 40 });
    pass(state, 400);
    const people = waiting(state, 6);
    expect(perform(state, 0, { type: 'board', ship: hull.id, count: 6 })).toMatchObject({ ok: true });
    pass(state, 300);
    expect(state.colony!.people.tallies[0].boarded).toBe(6);
    let least = Infinity;
    for (let i = 0; i < 40; i++) {
      pass(state, 100, 100);
      least = Math.min(least, own(state, hull).life!.air.reserve);
    }
    // Seven minutes. Nobody ever breathed from the reserve for long, and nobody is worse off.
    expect(least).toBeGreaterThan(20);
    for (const p of people) expect(p.health, String(p.id)).toBeGreaterThan(90 * 60_000);
    for (const p of people) expect(p.needs.hunger, String(p.id)).toBeGreaterThan(0);
    expect(state.colony!.people.tallies[0].dead).toBe(0);
    expect(state.ledger.consumed[WATER]).toBeGreaterThan(12);
    expect(state.ledger.consumed[FOOD]).toBeGreaterThan(12);
    expect(tallyProblems(state)).toEqual([]);
  });

  it('say what they lack, and whether some is on the way', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, liner(1), { food: 10 });
    const [counter] = rooms(hull, 'cafeteria');
    const [air] = rooms(hull, 'bigOxygen');
    const lacks = (part: Part) => own(state, hull).modules[part.id].status.blockers.filter((b) => b.code === 'noMaterial');
    expect(lacks(counter)).toEqual([
      { code: 'noMaterial', good: 'water', have: 0, need: 1, supply: 'none' },
      { code: 'noMaterial', good: 'food', have: 0, need: 2, supply: 'waiting' },
    ]);
    pass(state, 300);
    expect(lacks(counter)).toMatchObject([{ good: 'water', supply: 'none' }]);
    expect(lacks(air)).toEqual([{ code: 'noMaterial', good: 'water', have: 0, need: 1, supply: 'none' }]);
  });

  it('get nothing while the room is off or broken', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, liner(1), { water: 20, food: 20 });
    const [air] = rooms(hull, 'bigOxygen');
    const [counter] = rooms(hull, 'cafeteria');
    expect(perform(state, 0, { type: 'setActive', ship: hull.id, module: air.id, on: false }).ok).toBe(true);
    counter.hp = 1;
    const to = wanted(state, hull).filter((n) => n.task === 'supply').map((n) => (n.to as { part: number }).part);
    expect(to).not.toContain(air.id);
    expect(to).not.toContain(counter.id);
  });

  it('go on the same after a save at any moment', () => {
    const state = colonyMatch();
    shipAt(state, 0, liner(2), { water: 30, food: 30 });
    waiting(state, 4);
    let copy = reopened(state);
    for (let i = 0; i < 40; i++) {
      pass(state, 11);
      pass(copy, 11);
      copy = reopened(copy);
    }
    expect(copy).toEqual(reopened(state));
    expect(problems(state)).toEqual([]);
  });
});

describe('the storage room for what comes aboard', () => {
  const ship = along(['command', 'quarters', 'reactor', 'smallStorage', 'smallStorage', 'fab1']);
  it('gets loose goods and transfers first, and nothing that lies elsewhere', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, ship, { steel: 10 });
    const [a, b] = rooms(hull, 'smallStorage');
    const holds = (part: Part, good: number) => part.store!.reduce((n, s) => n + (s?.[0] === good ? s[1] : 0), 0);
    const { steel, ice } = indexOf;
    expect([holds(a, steel), holds(b, steel)]).toEqual([10, 0]);
    expect(perform(state, 0, { type: 'setFirst', ship: hull.id, module: b.id, on: true })).toMatchObject({ ok: true });
    expect(own(state, hull).modules[b.id].storage!.first).toBe(true);
    expect(own(state, hull).modules[a.id].storage!.first).toBeUndefined();
    // Goods at the station that this company bought.
    const here = state.accounts[0].stock[0];
    here[steel] += 15;
    here[ice] += 10;
    pour(state.ledger.stations[0].start, bag({ steel: 15, ice: 10 }));
    pour(state.ledger.arrived, bag({ steel: 15, ice: 10 }));
    pour(state.corps[0].tally!.fresh, bag({ steel: 15, ice: 10 }));
    const order = { type: 'transfer', from: 'depot', to: hull.id, goods: { steel: 15, ice: 10 } } as const;
    expect(perform(state, 0, order)).toMatchObject({ ok: true });
    pass(state, 900, 10);
    expect([holds(a, steel), holds(b, steel)]).toEqual([10, 15]);
    expect([holds(a, ice), holds(b, ice)]).toEqual([0, 10]);
    // Switched off again it is a room like any other.
    expect(perform(state, 0, { type: 'setFirst', ship: hull.id, module: b.id, on: false }).ok).toBe(true);
    expect('first' in b).toBe(false);
  });

  it('is one with storage, on a ship of the own company', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, ship);
    const [room] = rooms(hull, 'smallStorage');
    const [fab] = rooms(hull, 'fab1');
    const set = (seat: number, module: number) => perform(state, seat, { type: 'setFirst', ship: hull.id, module, on: true });
    expect(set(0, fab.id)).toMatchObject({ ok: false, code: 'wrongModule' });
    expect(set(1, room.id)).toMatchObject({ ok: false, code: 'noModule' });
    expect(set(0, 999_999)).toMatchObject({ ok: false, code: 'noModule' });
  });
});

describe('stacks', () => {
  it('hold 5 of food or water and 20 of the rest', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, along(['command', 'smallStorage']), { food: 12, water: 5, steel: 40 });
    const stacks = own(state, hull).modules[rooms(hull, 'smallStorage')[0].id].storage!.stacks;
    expect(stacks).toEqual([['steel', 20], ['steel', 20], ['water', 5], ['food', 5], ['food', 5], ['food', 2], null, null]);
    expect(KINDS).toBeGreaterThan(20);
  });
});
