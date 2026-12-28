import { describe, expect, it, vi } from 'vitest';
import { hashOf, problems } from '../../../src/games/belt-foundry/core/audit';
import { loadOf } from '../../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import type { PirateMind } from '../../../src/games/belt-foundry/core/rivals/colony/pirates';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { CELL, aimProblem, distance, isProtected } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, pass, reopened } from './fixture';

vi.setConfig({ testTimeout: 180_000 });

const pirates = (state: State) => state.corps.find((c) => c.raider)!;
const fleet = (state: State) => state.hulls.filter((h) => h.owner === pirates(state).seat);
const FIRST = 3600;

/** Shortly before they come, with the ship of the first company out in the open, close to where one of them will be. */
function soon(seats = 2) {
  const state = colonyMatch({ seats, humans: seats });
  for (const corp of state.corps) corp.truce = 0;
  state.tick = FIRST - 5;
  return state;
}
/** Puts the first ship of a company near a pirate, but in no safe zone and clear of all rocks. */
function meet(state: State) {
  const [pirate] = fleet(state);
  const prey = state.hulls.find((h) => h.owner === 0)!;
  for (let i = 0; i < 400; i++) {
    const x = Math.round(pirate.x * (0.95 - (i % 20) * 0.01)),
      y = Math.round(pirate.y * (0.95 - Math.floor(i / 20) * 0.01));
    const away = distance(x, y, pirate.x, pirate.y);
    if (away < 40 * CELL || away > 140 * CELL || isProtected(state.world, { x, y })) continue;
    if (state.rocks.some((r) => distance(r.x, r.y, x, y) < 45 * CELL) || state.hulls.some((h) => h !== prey && distance(h.x, h.y, x, y) < 25 * CELL)) continue;
    return Object.assign(prey, { x, y, vx: 0, vy: 0, spin: 0, route: [], moved: state.tick });
  }
  throw new Error('no place for them to meet');
}

describe('the seat of the pirates', () => {
  it('comes after all companies, without money, and is there in colony matches only', () => {
    const state = colonyMatch({ seats: 3 });
    const { seat } = pirates(state);
    expect(state.corps.map((c) => !!c.raider)).toEqual([false, false, false, true]);
    expect(seat).toBe(3);
    expect(state.accounts[seat]).toMatchObject({ kind: 'corp', cash: 0 });
    expect(state.accounts[state.colony!.town.account].kind).toBe('colony');
    expect(state.world.zones).toHaveLength(3);
    const warp = newMatch({ match: 'w', seed: 3, players: [{ name: 'A', human: true }, { name: 'B', human: false }] });
    expect(warp.corps).toHaveLength(2);
    expect(JSON.stringify(warp)).not.toContain('raider');
  });
  it('is in no list of companies, and nobody has to agree to anything with it', () => {
    const state = colonyMatch({ seats: 2, humans: 2 });
    for (const seat of [0, 1]) expect(Object.keys(viewFor(state, seat).corps)).toEqual(['0', '1']);
    for (const seat of [0, 1]) expect(Object.keys(viewFor(state, seat).colony!.town.brought)).toEqual(['0', '1']);
    for (const seat of [0, 1]) expect(perform(state, seat, { type: 'offerDraw', on: true })).toMatchObject({ ok: true });
    expect(state.result).toMatchObject({ reason: 'draw', winners: [] });
    const { report } = viewFor(state, 0);
    expect(Object.keys(report!.companies)).toEqual(['0', '1']);
    expect(Object.keys(report!.colony!.companies)).toEqual(['0', '1']);
  });
  it('has no pirates in a match from before there were any', () => {
    const state = soon();
    // Such a match has no seat for them at all. All that matters here is that nobody finds one.
    const seat = pirates(state).seat;
    const initial = state.hulls.map(h => h.id);
    delete pirates(state).raider;
    pass(state, 40);
    expect(state.hulls.filter((h) => h.owner === seat)).toEqual([]);
    expect(state.hulls.map(h => h.id)).toEqual(initial);
  });
});

describe('raids', () => {
  it('lets the loaded starter pull clear of an actual first-wave Skiff', () => {
    const state = pass(soon(1), 5);
    const [pirate] = fleet(state);
    const prey = state.hulls.find(h => h.owner === 0)!;
    // Face the same way on the unprotected side of the belt. The Skiff
    // has its real crew, ammunition, AI and orders from here on.
    const y = 500 * CELL;
    for (const [h, x] of [[prey, 500], [pirate, 430]] as const)
      Object.assign(h, { x: x * CELL, y, heading: 0, moved: state.tick });
    expect(pirate.name).toBe('Skiff');
    expect(loadOf(prey)).toBeGreaterThanOrEqual(100);
    expect(isProtected(state.world, prey)).toBe(false);
    expect(isProtected(state.world, pirate)).toBe(false);
    expect(perform(state, 0, { type: 'move', ship: prey.id, x: 2500 * CELL, y, heading: null, queue: false }).ok).toBe(true);
    let chased = false, nearest = Infinity;
    for (let i = 0; i < 400; i++) {
      step(state);
      chased ||= pirate.route[0]?.kind === 'attack';
      nearest = Math.min(nearest, distance(prey.x, prey.y, pirate.x, pirate.y) / CELL);
    }
    const separation = distance(prey.x, prey.y, pirate.x, pirate.y) / CELL;
    expect(chased).toBe(true);
    expect(nearest).toBeGreaterThan(50);
    expect(separation).toBeGreaterThan(320);
    expect(prey.touched).toBeNull();
    expect(state.corps[0].tally!.taken).toBe(0);
    expect(problems(state)).toEqual([]);
  });

  it('bring one ship for every company that still races, tell everybody, and count all that comes', () => {
    const state = soon(3);
    // Whoever has left gets none.
    perform(state, 2, { type: 'concede' });
    const others = { ...state.streams };
    pass(state, 5);
    expect(fleet(state)).toHaveLength(2);
    expect(problems(state)).toEqual([]);
    for (const hull of fleet(state)) expect(isProtected(state.world, hull)).toBe(false);
    for (const seat of [0, 1]) expect(state.corps[seat].notices.at(-1)).toMatchObject({ code: 'raidersSighted', n: 2 });
    // The side they come from is drawn from a stream that nothing else uses.
    for (const [name, value] of Object.entries(state.streams)) if (name === 'raiders') expect(value).not.toEqual(others[name]);
    // They find nobody whom they do not see: the safe zones are far away from where they come in.
    pass(state, 40);
    for (const hull of fleet(state)) expect(hull.target).toBeNull();
  });
  it('shoot at a ship in the open that they see, which can shoot back, and go on the same from a save in the middle of it', () => {
    const state = pass(soon(), 5);
    const prey = meet(state);
    const health = () => prey.parts.reduce((n, p) => n + p.hp, 0);
    const before = health();
    const mind = () => pirates(state).mind as PirateMind;
    for (let i = 0; i < 900 && !Object.values(mind()?.raids ?? {}).some((r) => r.prey === prey.id); i++) step(state);
    const [pirate] = fleet(state).filter((h) => mind().raids[h.id]?.prey === prey.id);
    expect(pirate).toBeDefined();
    // Whoever sees them can take aim at them.
    const view = viewFor(state, 0);
    const seen = view.ships[pirate.id];
    expect(seen).toMatchObject({ own: false, owner: pirates(state).seat });
    const target = Number(Object.keys(seen.modules)[0]);
    expect(['truce', 'protected']).not.toContain(aimProblem(view, pirate.id, target));
    expect(perform(state, 0, { type: 'attack', ship: prey.id, target: pirate.id, module: target })).toMatchObject({ ok: true });
    // Bots repair what was hit as soon as the pirate has had enough, so what counts is the worst of it.
    let worst = before;
    const watch = (ticks: number) => {
      for (let i = 0; i < ticks; i += 10) {
        pass(state, 10);
        worst = Math.min(worst, health());
      }
    };
    watch(100);
    const saved = reopened(state);
    watch(700);
    pass(saved, 700);
    expect(hashOf(saved)).toBe(hashOf(state));
    expect(worst).toBeLessThan(before);
    expect(problems(state)).toEqual([]);
  });
  it('end after a few minutes: they fly off with all they have, or leave a wreck to whoever wants it', () => {
    const state = pass(soon(), 5);
    const [stays, goes] = fleet(state);
    // This one has no engine any more and cannot get away.
    for (const part of stays.parts) if (part.type === 'thruster') part.on = false;
    const { exported } = structuredClone(state.ledger);
    for (let i = 0; i < 4700 && fleet(state).length; i++) step(state);
    expect(fleet(state)).toEqual([]);
    expect(pirates(state).bots).toEqual([]);
    expect(problems(state)).toEqual([]);
    expect(state.rocks.some((r) => r.ship?.owner === goes.owner)).toBe(true);
    // Only the one that flew off is gone from the match.
    expect(state.ledger.exported.reduce((n, k, g) => n + k - exported[g], 0)).toBeGreaterThan(50);
    expect(state.tick).toBeLessThan(FIRST + 4800);
  });
});
