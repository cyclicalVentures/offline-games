import { afterEach, describe, expect, it } from 'vitest';
import {
  BLUEPRINTS, BUILDABLE, GOOD_INFO, MODULES, STARTER, bomOf, inspect, isProject, playBy,
  type DesignPart, type Good,
} from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { toStock, total } from '../../src/games/belt-foundry/core/bag';
import { lacks, strengthOf } from '../../src/games/belt-foundry/core/claims';
import { tripLane } from '../../src/games/belt-foundry/core/empty-trip';
import { asPlaced, planOf } from '../../src/games/belt-foundry/core/hull';
import { MAP } from '../../src/games/belt-foundry/core/rules';
import { Scene } from './scene';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { billOf, OPTIONS } from '../../src/games/belt-foundry/core/rivals/colony/design';
import { oreIn } from '../../src/games/belt-foundry/core/rivals/design';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/growth';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { cargoIn, thrustOf } from '../../src/games/belt-foundry/ui/capacity';
import { purchase, review, type Checkout } from '../../src/games/belt-foundry/ui/procurement';
import { statRows } from '../../src/games/belt-foundry/ui/stats';
import { park } from './colony/people-ships';

const current = { steel: 24, motor: 1, control: 1, wire: 4 };
const original = { steel: 32, motor: 6, control: 4, wire: 6 };
const more: DesignPart[] = [
  { id: null, type: 'corridor', x: -5, y: 3, rot: 0 },
  { id: null, type: 'corridor', x: -5, y: 4, rot: 0 },
  { id: null, type: 'denseStorage', x: -4, y: 3, rot: 0 },
];
afterEach(() => playBy());

it('changes only the dense room bill and empty mass, keeping the single powered lift', () => {
  const d = MODULES.denseStorage;
  expect(d.bom).toEqual(current);
  expect(d.mass).toBe(22);
  expect(d.energy).toEqual({ store: 225, use: 0 });
  expect(d.storage).toEqual({ slots: 40, size: 20, lift: { levels: 5, first: 1, each: 0.25, energy: 6 } });
  expect(Object.entries(d.bom).reduce((s, [g, n]) => s + n! * GOOD_INFO[g as Good].reference, 0)).toBe(34400);
  const room = more[2];
  // Alternate modes and vintages to catch a cached weight or rival valuation leaking into the next match.
  for (const prices of [10, 8, 7, 11, 9, 6, 5, 3, undefined, 8]) {
    const project = { prices, recipes: 1, bom: BLUEPRINTS[0] };
    const old = (prices ?? 0) < 8;
    const mass = old ? 26 : 22;
    playBy(project);
    expect(inspect([room], project)).toMatchObject({ mass, storage: 800, handling: { mass }, bom: old ? original : current });
    expect(oreIn('denseStorage')).toBeCloseTo((old ? 800 : 460) / 12);
    expect(statRows(room.type)).toContainEqual(['Size', '4 × 2 cells · ' + mass + ' mass']);
    const thrust = thrustOf([room], 50);
    expect(cargoIn([room], thrust.mass)).toBe(50);
    expect(billOf([room], project)).toEqual(old ? original : current);
  }
});

describe.each(['warp', 'colony'] as const)('%s dense storage', mode => {
  const previous = mode === 'warp' ? 6 : 7;
  const prices = mode === 'warp' ? 10 : 11;
  it('keeps the preceding engine prices, Colony lattice costs and rival build plans', () => {
    const before = { prices: previous, bom: BLUEPRINTS[0] };
    const after = { ...before, prices };
    for (const type of BUILDABLE) if (type !== 'denseStorage' && !isProject(type))
      expect(bomOf(type, after), type).toEqual(bomOf(type, before));
    const plan = mode === 'warp' ? GROWTH : OPTIONS;
    for (const { modules } of plan) expect(billOf(modules, after)).toEqual(billOf(modules, before));
    const layout = [...STARTER.modules, ...more];
    for (const list of [previous, prices]) {
      const { ship } = tripLane(layout, list);
      expect(planOf(ship).frame.mass).toBe(list === previous ? 156 : 152);
    }
  });

  it.each([false, true])('buys only the shortage and completes a partly delivered save (legacy %s)', async legacy => {
    // The added rooms and frame masses above belong to the single-miner layout.
    const { state: s } = new Scene({ mode, seed: 7, players: 3, plan: MAP, empty: false });
    expect(s.project.prices).toBe(prices);
    if (legacy) {
      s.project.prices = previous;
      s.project.recipes = 1;
      // These are undamaged starters from the earlier catalogue.
      playBy(s.project);
      for (const h of s.hulls) for (const p of h.parts) p.hp = MODULES[p.type].integrity;
    }
    const expected = legacy ? original : current;
    const ship = s.hulls[0];
    park(s, ship, 0);
    for (let i = 0; i < 60; i++) step(s);
    const modules = [...ship.parts.map(p => ({ ...asPlaced(p), id: p.id })), ...more];
    expect(perform(s, 0, { type: 'refit', ship: ship.id, modules }).ok).toBe(true);
    const view = () => viewFor(s, 0);
    const cart: Checkout = review(view(), ship.id, undefined, 0);
    expect(cart.short).toBe(0);
    const shortage = { motor: expected.motor, control: expected.control };
    expect(Object.fromEntries(cart.rows.map(r => [r.good, r.need]))).toEqual(shortage);
    const cash = s.accounts[0].cash;
    let seq = 0;
    await purchase(cart, view, async command => ({ ...perform(s, 0, command), id: 'buy' + ++seq, tick: s.tick, seq }));
    expect(cart.stopped).toBeUndefined();
    const staged = () => ship.ghosts.find(p => p.type === 'denseStorage');
    for (let n = 0; n < 700 && staged() && !total(staged()!.made); n++) step(s);
    expect(total(staged()!.made)).toBeGreaterThan(0);
    const store = new MemoryStore();
    const rules = legacy ? '21.44' : RULES;
    const checkpoint = {
      state: JSON.stringify(legacy ? { ...s, schema: 21 } : s), rules, tick: s.tick, after: 0,
      seats: s.corps.map(() => ({ last: 0, receipts: [] })),
    };
    for (let n = 0; n < 20; n++) step(s);
    const saved = { checkpoint, journal: [{ n: 1, tick: s.tick, action: null }] };
    expect(goesBack(saved)).toBe(0);
    await store.commit(s.match, {
      slot: { match: s.match, title: '', phase: 'playing', mode: 'solo', names: [], updated: 0, devices: [], tick: s.tick, rules },
      ...saved,
    });
    const host = await Authority.restore(store, s.match);
    expect(hashOf(host.state)).toBe(hashOf(s));
    const finished = () => host.state.hulls[0].parts.find(p => p.type === 'denseStorage');
    for (let n = 0; n < 900 && !finished(); n++) host.tick();
    expect(toStock(finished()!.made)).toEqual(expected);
    expect(total(lacks(host.state, finished()!))).toBe(0);
    expect(strengthOf(host.state, finished()!)).toBe(320);
    expect(planOf(host.state.hulls[0]).frame.mass).toBe(legacy ? 156 : 152);
    expect(host.state.accounts[0].cash).toBe(cash - cart.total);
    expect(toStock(host.state.corps[0].tally!.bought)).toEqual(shortage);
    expect([...problems(host.state), ...tallyProblems(host.state)]).toEqual([]);
    await host.flush(true);
    const again = await Authority.restore(store, s.match);
    expect(hashOf(again.state)).toBe(hashOf(host.state));
    expect(planOf(again.state.hulls[0]).frame.mass).toBe(legacy ? 156 : 152);
  }, 30000);
});
