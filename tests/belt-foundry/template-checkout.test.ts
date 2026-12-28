import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CELL, GOOD_INFO, MODULES, PRICES, COLONY_PRICES, RECIPE_LIST, addStock, bomOf, coreOf, expand,
  inspect, type GameMode, type Good, type Placed, type Stock,
} from '../../src/games/belt-foundry/shared';
import { tripLane } from '../../src/games/belt-foundry/core/empty-trip';
import { planOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { step } from '../../src/games/belt-foundry/core/step';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { designs, readDesign, writeDesign } from '../../src/games/belt-foundry/ui/designs';
import { exampleDraft, examplesFor } from '../../src/games/belt-foundry/ui/examples';
import { accommodation, incompatible } from '../../src/games/belt-foundry/ui/expedition/planning';
import { launchOf, shortOf } from '../../src/games/belt-foundry/ui/parts';
import { Plan } from '../../src/games/belt-foundry/ui/plan';
import { review } from '../../src/games/belt-foundry/ui/procurement';
import { exampleCards } from '../../src/games/belt-foundry/ui/shelf';

// Required posts, energy/s at full use, capacity, empty speed, reference credits.
const stats: Record<string, number[]> = {
  miner: [4, 86, 160, 57.8, 2181],
  freighter: [2, 71, 640, 55.5, 2321],
  factory: [3, 83, 320, 55.8, 2325],
  escort: [4, 71, 160, 57.8, 2469],
  shuttle: [2, 91, 320, 49.1, 2885],
};
const value = (bill: Stock) => Object.entries(bill).reduce((n, [g, qty]) => n + GOOD_INFO[g as Good].reference * qty! / 100, 0);
function addHall(pieces: Placed[]) {
  for (const { x, y, type } of pieces) if (type === 'corridor') {
    for (const i of [-1, 1]) {
      const longer: Placed[] = [...pieces, { x, y: y + i, type: 'corridor', rot: 0 }];
      if (inspect(longer).operational) return longer;
    }
  }
  // An extra corridor can go behind the forward thruster.
  const bow = pieces.find(p => p.type === 'thruster' && p.rot === 0)!;
  return [...pieces.filter(p => p !== bow), { ...bow, type: 'corridor' as const }, { ...bow, x: bow.x + 1 }];
}
function begin(mode: GameMode) {
  const state = newMatch({ match: mode, mode, seed: 7, players: ['A', 'B'].map(name => ({ name, human: true })) });
  while (state.tick < 60) step(state);
  return { v: viewFor(state, 0), id: state.hulls[0].id };
}

afterEach(() => vi.unstubAllGlobals());
describe.each(['warp', 'colony'] as const)('%s examples in a fresh match', mode => {
  it('checks the connected launch core, stock, starter quotes and the nominal stats on every card', () => {
    const { v, id } = begin(mode);
    expect(v.me.cash).toBe(100_000);
    expect(v.project).toMatchObject({ prices: mode === 'warp' ? PRICES : COLONY_PRICES, recipes: RECIPE_LIST });
    const html = exampleCards(mode);
    for (const { key, pieces } of examplesFor(mode)) {
      const r = inspect(pieces, v.project);
      expect(r.issues, key).toEqual([]);
      expect(r).toMatchObject({ operational: true, mobile: true, bots: 10, output: 90 });
      // The three installed jets cannot all burn at once. The pilot either
      // thrusts in one direction or uses a single opposed pair for a turn.
      expect(pieces.filter(p => p.type === 'thruster').map(p => p.rot).sort()).toEqual([0, 2, 2]);
      expect(pieces.filter(p => p.type === 'reactionWheel')).toHaveLength(1);
      expect(r.demand - MODULES.thruster.energy!.use).toBeLessThanOrEqual(r.output);
      expect(r.posts).toBeLessThanOrEqual(r.bots);
      expect(r.handling.ahead).toBeGreaterThan(0);
      expect(r.handling.astern).toBeGreaterThan(0);
      expect(r.handling.turn).toBeGreaterThan(0);
      const speed = +(r.handling.speed / CELL).toFixed(1);
      expect([r.posts, r.demand, r.storage, speed, value(r.bom)]).toEqual(stats[key]);
      expect(html).toContain(`10 bots · 90 energy/s · ${speed.toFixed(1)} cells/s max empty`);
      expect(r.bom).toEqual(pieces.reduce((sum, p) => addStock(sum, bomOf(p.type, v.project)), {} as Stock));
      expect(expand(r.bom).raw).toHaveProperty('iron');
      const launch = launchOf(pieces, v.project)!;
      expect(launch.rooms.map(m => m.type)).toEqual(expect.arrayContaining(['command', 'airlock', 'reactor', 'quarters', 'thruster']));
      expect(coreOf(launch.rooms)).not.toBeNull();
      expect(shortOf(v, id, launch)).toMatchObject({ motor: 4, control: 6 });
      const core = review(v, id, new Plan(v, id, 'ship', [...launch.rooms]), 0);
      expect(core.short).toBe(0);
      const warpPrice = key === 'shuttle' ? 54300 : key === 'miner' || key === 'factory' ? 44100 : 39250;
      expect(core.total).toBe(warpPrice - (mode === 'colony' ? 125 : 0));
      expect(core.total).toBeLessThanOrEqual(v.me.cash);
      const all = review(v, id, new Plan(v, id, 'ship', pieces), 0);
      expect(all.total).toBeLessThanOrEqual(v.me.cash);
      expect(all.short).toBeGreaterThan(0);
      if (key === 'shuttle') expect(accommodation(pieces)).toMatchObject({ beds: 2, air: 2 });
    }
  });
});

it('edits, closes and reopens a copy of every ship with mode gating and unchanged originals', () => {
  const cache: Record<string, string> = {};
  vi.stubGlobal('localStorage', Object.assign(cache, {
    getItem: (k: string) => cache[k] ?? null,
    setItem: (k: string, v: string) => { cache[k] = v; },
  }));
  const originals = JSON.stringify(examplesFor());
  for (const { key, pieces } of examplesFor()) {
    const draft = exampleDraft(key)!;
    draft.pieces = addHall(draft.pieces);
    draft.name += ' II';
    const saved = writeDesign(draft);
    for (const mode of ['warp', 'colony', 'warp'] as const) {
      const again = readDesign(saved.id)!;
      expect(again).toEqual(saved);
      const allowed = mode !== 'warp' || key !== 'shuttle';
      expect(!incompatible(mode, again.pieces)).toBe(allowed);
      expect(!!exampleDraft(key, mode)).toBe(allowed);
      if (!allowed) continue;
      const before = inspect(pieces), after = inspect(again.pieces);
      expect(after.issues, key).toEqual([]);
      expect(after.bom).toEqual(addStock({ ...before.bom }, MODULES.corridor.bom));
      expect(after.mass).toBe(before.mass + MODULES.corridor.mass);
      expect(coreOf(again.pieces)).not.toBeNull();
      expect(after.handling.speed).toBeLessThan(before.handling.speed);
    }
  }
  expect(designs()).toHaveLength(5);
  expect(JSON.stringify(examplesFor())).toBe(originals);
});

it('flies the passenger example on reactor power with life support and a wheel', () => {
  const { pieces } = examplesFor('colony').find(x => x.key === 'shuttle')!;
  const { state, ship, order } = tripLane(pieces);
  expect(order.ok).toBe(true);
  state.practice = true;
  const { thrusters } = planOf(ship);
  let peak = 0;
  while (ship.route.length && state.tick < 1200) {
    step(state);
    peak = Math.max(peak, thrusters.filter(p => p.push > 0).length);
  }
  expect(peak).toBe(2);
  expect(state.corps[0].notices.some(n => n.code === 'arrived' && n.ship === ship.id)).toBe(true);
  const { demand, output } = inspect(pieces);
  expect(demand - (thrusters.length - peak) * MODULES.thruster.energy!.use).toBe(71);
  expect(output).toBe(90);
});
