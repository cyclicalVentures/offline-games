import { describe, expect, it, vi } from 'vitest';
import { problems } from '../../../src/games/belt-foundry/core/audit';
import { bag, indexOf, pour } from '../../../src/games/belt-foundry/core/bag';
import { claimsOf, freeAboard } from '../../../src/games/belt-foundry/core/claims';
import { cargoOf } from '../../../src/games/belt-foundry/core/hull';
import { lineAt } from '../../../src/games/belt-foundry/core/colony/storing';
import { footing } from '../../../src/games/belt-foundry/core/moves';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import type { Hull, Part, State } from '../../../src/games/belt-foundry/core/state';
import { LIFT_SPOTS, MODULES, RECIPES, spotIn, type ModuleType, type OwnShipView, type Stock } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, reopened } from './fixture';
import { along, shipAt } from './people-ships';

vi.setConfig({ testTimeout: 60_000 });
const { steel: STEEL } = indexOf;
const room = (hull: Hull, type: ModuleType, nth = 0) => hull.parts.filter((p) => p.type === type)[nth];
const module = (state: State, hull: Hull, part: Part) => (viewFor(state, hull.owner).ships[hull.id] as OwnShipView).modules[part.id];
const lift = MODULES.denseStorage.storage!.lift!;
const DENSE = along(['command', 'quarters', 'quarters', 'reactor', 'reactor', 'denseStorage']);
function charge(state: State, part: Part, energy = MODULES.denseStorage.energy!.store) {
  state.ledger.energyMade += energy - part.energy;
  part.energy = energy;
}
/** Goods of the company at the station where the ship lies, ordered aboard. */
function order(state: State, hull: Hull, goods: Stock) {
  pour(state.accounts[0].stock[0], bag(goods));
  pour(state.ledger.stations[0].start, bag(goods));
  pour(state.ledger.arrived, bag(goods));
  pour(state.corps[0].tally!.fresh, bag(goods));
  expect(perform(state, 0, { type: 'transfer', from: 'depot', to: hull.id, goods })).toMatchObject({ ok: true });
}
/** Every ride that ends from now on, in the order of their ends. */
function rides(state: State, part: Part, ticks: number, each?: () => void) {
  const list = new Map<string, { bot: number; do: string; start: number; end: number; came: number }>();
  for (let i = 0; i < ticks; i++) {
    step(state);
    for (const bot of state.corps[0].bots) {
      const { act, job } = bot;
      if (!act || act.good === null || act.end === null || !('part' in act.at) || act.at.part !== part.id || !job) continue;
      if (job.step !== (act.do === 'pickUp' ? 'loading' : 'working')) continue;
      const key = bot.id + ':' + act.end;
      if (!list.has(key)) list.set(key, { bot: bot.id, do: act.do, start: act.start, end: act.end, came: state.tick });
    }
    each?.();
    if (state.tick % 20 === 0) expect(problems(state)).toEqual([]);
  }
  return [...list.values()].sort((a, b) => a.end - b.end);
}

describe('the lift of high-density storage', () => {
  it('takes one bot at a time, in the order in which they came, and a longer time to a higher level', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, DENSE);
    const part = room(hull, 'denseStorage');
    charge(state, part);
    order(state, hull, { steel: 60, ice: 60 });
    const seen: number[] = [];
    const all = rides(state, part, 700, () => {
      const now = lineAt(state, state.corps[0], part);
      if (!now) return;
      expect(now.until).toBeGreaterThan(state.tick);
      seen.push(now.waiting);
      if (state.tick % 10) return;
      expect(module(state, hull, part).storage!.lift).toEqual(now);
      const busy = module(state, hull, part).status.blockers.find((b) => b.code === 'liftBusy');
      expect(busy).toEqual(now.waiting ? { code: 'liftBusy', waiting: now.waiting } : undefined);
    });
    expect(cargoOf(hull)[STEEL]).toBe(60);
    expect(all.length).toBeGreaterThanOrEqual(24);
    // No two rides at once, and nobody goes before somebody who was there first.
    all.forEach((ride, i) => {
      if (!i) return;
      expect(ride.start).toBeGreaterThanOrEqual(all[i - 1].end);
      expect(ride.came).toBeGreaterThanOrEqual(all[i - 1].came);
    });
    for (const { start, end } of all) expect(end - start).toBe(lift.first * 10);
    expect(Math.max(...seen)).toBeGreaterThan(1);
  });

  it('goes up level by level', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, DENSE);
    const part = room(hull, 'denseStorage');
    charge(state, part);
    // Nothing but full stacks on the first three levels.
    for (let i = 0; i < 24; i++) part.store![i] = [i % 8, 20];
    const came = bag();
    for (let i = 0; i < 24; i++) came[i % 8] += 20;
    pour(state.ledger.arrived, came);
    pour(state.corps[0].tally!.fresh, came);
    order(state, hull, { cultures: 5 });
    const [ride] = rides(state, part, 200);
    expect(ride.end - ride.start).toBe(Math.ceil((lift.first + 3 * lift.each) * 10));
    expect(part.store![24]).toEqual([indexOf.cultures, 5]);
  });

  it('has a place for each who waits, and the one that rides stands at the lift', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, DENSE);
    const part = room(hull, 'denseStorage');
    charge(state, part);
    order(state, hull, { steel: 60, ice: 60 });
    const spots = LIFT_SPOTS.map((s) => spotIn(part, s));
    let most = 0;
    rides(state, part, 500, () => {
      const line = state.corps[0].bots
        .filter((b) => b.act && b.act.good !== null && b.act.end! > state.tick && b.job?.step === 'working' && 'part' in b.act.at && b.act.at.part === part.id)
        .sort((a, b) => a.act!.start - b.act!.start);
      const places = line.map((b) => spots.findIndex((s) => Math.abs(s.x - footing(b)!.x) < 0.05 && Math.abs(s.y - footing(b)!.y) < 0.05));
      expect(places).toEqual(line.map((_, i) => Math.min(i, spots.length - 1)));
      most = Math.max(most, line.length);
    });
    expect(most).toBeGreaterThan(2);
  });

  it('takes energy for every ride and stands still without it', () => {
    const state = colonyMatch();
    // No reactor, so nobody brings any.
    const hull = shipAt(state, 0, along(['command', 'quarters', 'denseStorage', 'smallStorage']), { steel: 20 });
    const part = room(hull, 'denseStorage');
    charge(state, part, 2 * lift.energy + 3);
    order(state, hull, { ice: 40 });
    const all = rides(state, part, 600);
    expect(all).toHaveLength(2);
    expect(part.energy).toBe(3);
    // The rest went to the other room, and nothing was left floating about.
    expect(state.piles.filter((p) => p.good === indexOf.ice)).toEqual([]);
    expect(cargoOf(hull)[indexOf.ice]).toBe(40);
    expect(module(state, hull, part).status.blockers).toContainEqual({ code: 'noEnergy', stored: 3, need: lift.energy, supply: 'none' });
    // What lies in it cannot be used until there is energy again.
    expect(freeAboard(hull, claimsOf(state.corps[0]))[STEEL]).toBe(0);
    charge(state, part);
    expect(freeAboard(hull, claimsOf(state.corps[0]))[STEEL]).toBe(20);
  });

  it('gives goods out to machines through the same line', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, along(['command', 'quarters', 'quarters', 'reactor', 'reactor', 'denseStorage', 'fab1', 'fab1']), Object.fromEntries(Object.keys(RECIPES.steel.inputs).map((good) => [good, 60])));
    const part = room(hull, 'denseStorage');
    charge(state, part);
    for (const n of [0, 1]) expect(perform(state, 0, { type: 'setRecipe', ship: hull.id, module: room(hull, 'fab1', n).id, good: 'steel', limit: null }).ok).toBe(true);
    const all = rides(state, part, 1200);
    expect(new Set(all.map((r) => r.do))).toEqual(new Set(['pickUp', 'putDown']));
    all.forEach((ride, i) => i && expect(ride.start).toBeGreaterThanOrEqual(all[i - 1].end));
    expect(state.ledger.produced[STEEL]).toBeGreaterThan(4);
  });

  it('goes on the same when the match is saved in the middle of a ride and while others wait', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, DENSE);
    const part = room(hull, 'denseStorage');
    charge(state, part);
    order(state, hull, { steel: 60, ice: 60 });
    let copy = reopened(state);
    let saved = 0;
    for (let i = 0; i < 700; i++) {
      step(state);
      step(copy);
      const now = lineAt(state, state.corps[0], part);
      if (now?.waiting) {
        copy = reopened(copy);
        saved++;
      }
      if (i % 100 === 0) expect(reopened(copy)).toEqual(reopened(state));
    }
    expect(saved).toBeGreaterThan(20);
    expect(reopened(copy)).toEqual(reopened(state));
    expect(cargoOf(hull)[STEEL]).toBe(60);
  });

  it('lets a room that is taken apart in the middle of it go', () => {
    const state = colonyMatch();
    const hull = shipAt(state, 0, along(['command', 'quarters', 'quarters', 'reactor', 'smallStorage', 'smallStorage', 'denseStorage']));
    const part = room(hull, 'denseStorage');
    charge(state, part);
    expect(perform(state, 0, { type: 'setFirst', ship: hull.id, module: part.id, on: true }).ok).toBe(true);
    order(state, hull, { steel: 60, ice: 40 });
    for (let i = 0; i < 400 && !lineAt(state, state.corps[0], part)?.waiting; i++) step(state);
    expect(lineAt(state, state.corps[0], part)!.waiting).toBeGreaterThan(0);
    const modules = hull.parts.filter((p) => p !== part).map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
    expect(perform(state, 0, { type: 'refit', ship: hull.id, modules })).toMatchObject({ ok: true });
    for (let i = 0; i < 700; i++) step(state);
    expect(hull.parts).not.toContain(part);
    expect(problems(state)).toEqual([]);
    expect(state.corps[0].bots.filter((b) => b.home === hull.id && b.n)).toEqual([]);
  });
});
