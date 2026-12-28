import { withPorts44 } from '../../src/games/belt-foundry/core/ports';
import { describe, expect, it } from 'vitest';
import { CELL, COLONY_STARTER, GOODS, inspect, isShut, shutIn, units, type Command, type ModuleType, type OwnShipView, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { bag, pour } from '../../src/games/belt-foundry/core/bag';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { cargoOf, partCentre, sound } from '../../src/games/belt-foundry/core/hull';
import { SCHEMA, assemble, newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { decide } from '../../src/games/belt-foundry/core/rivals';
import { decideColony, newColonyMind, type ColonyMind } from '../../src/games/belt-foundry/core/rivals/colony';
import { designOf } from '../../src/games/belt-foundry/core/rivals/growth';
import { OPTIONS } from '../../src/games/belt-foundry/core/rivals/colony/design';
import { newMind, type Mind } from '../../src/games/belt-foundry/core/rivals/survey';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { put } from '../../src/games/belt-foundry/core/store';
import { replayStep38, step } from '../../src/games/belt-foundry/core/step';
import { startTallies } from '../../src/games/belt-foundry/core/tally';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';

/** Rivals in both modes whose only airlock is shot away beside an exchange, with none of what a new one is made of aboard. */

const roomsOf = (...names: string[]): Placed[] => names.flatMap((name) => OPTIONS.find((o) => o.name === name)!.modules);
type Mode = 'colony' | 'warp';
interface Setup {
  mode?: Mode;
  chosen?: string[];
  cargo?: Stock;
  gone?: ModuleType[];
  /** Comes aboard only after that. */
  later?: Stock;
  /** What else happens to it. */
  spoil?: (state: State, hull: Hull) => void;
}
/** One rival with the ship that it would have after these steps of its plan. */
function rival({ mode = 'colony', chosen = [], cargo = {}, gone = ['airlock'], later = {}, spoil }: Setup = {}, legacy = false) {
  const state = newMatch({ match: 'shut', seed: 7, ...(mode === 'colony' && { mode, minutes: 30 }), players: [0, 1].map((i) => ({ name: 'R' + i, human: false })) });
  // Before the first planner tick an old company uses the uniform fabrication list.
  if (legacy) {
    state.project.prices = mode === 'warp' ? 6 : 7;
    state.project.recipes = 1;
  }
  const [old] = state.hulls;
  // The ship from the start was never there.
  pour(state.ledger.start, cargoOf(old), -1);
  for (const part of old.parts) {
    pour(state.ledger.start, part.made, -1);
    state.ledger.energyLost += part.energy;
  }
  state.hulls = state.hulls.filter((h) => h !== old);
  state.corps[0].bots = [];
  // Keep this recovery fixture sealed. Offer the extra bunks first so
  // taking them apart doesn't open a new Command edge by the original bunk.
  // The historical control had no roof or Command hatch. Extra plating
  // changes the approach to the exchange, including how often the old pilot retries.
  const roof: Placed[] = legacy ? [] : [-1, 0].map(x => ({ type: 'plating', x, y: -3, rot: 0 }));
  const hull = assemble(state, 0, 'Rival', [...roomsOf(...chosen), ...COLONY_STARTER.modules, ...roof], cargo);
  for (const part of hull.parts) pour(state.ledger.start, part.made);
  pour(state.ledger.start, bag(cargo));
  const [depot] = state.world.stations;
  Object.assign(hull, { x: depot.x, y: depot.y + depot.radius + 18 * CELL });
  if (mode === 'colony') {
    const mind = newColonyMind();
    mind.colony.chosen = [...chosen];
    state.corps[0].mind = mind;
  } else state.corps[0].mind = newMind();
  state.corps[1].conceded = true;
  for (let i = 0; i < 40; i++) step(state);
  for (const type of gone)
    for (const part of hull.parts.filter((p) => p.type === type)) hurt(state, hull, part, 1e6, partCentre(hull, part));
  spoil?.(state, hull);
  for (const pile of state.piles) state.ledger.consumed[pile.good] += pile.n;
  state.piles = [];
  bag(later).forEach((n, g) => {
    for (const part of hull.parts) if (part.store && n) n -= put(part, g, n);
    if (n) throw Error('There is no room for that.');
  });
  pour(state.ledger.start, bag(later));
  startTallies(state);
  return { state, hull };
}
const own = (state: State) => Object.values(viewFor(state, 0).ships).find((s): s is OwnShipView => s.own)!;
const works = (hull: Hull) => hull.parts.some((p) => p.type === 'airlock' && sound(p));
/** What it would order at its next look. */
function next(state: State, old = false): Command[] {
  const view = viewFor(state, 0),
    mind = structuredClone(state.corps[0].mind);
  return state.colony ? decideColony(view, mind as ColonyMind, view.colony!.clock.ends, 'standard', false, old) : decide(view, mind as Mind, 'standard', old);
}
/** Plays on and counts every kind of order, for as long as asked or until it can work again. */
function play({ state, hull }: ReturnType<typeof rival>, ticks: number, { by = step, until = false } = {}) {
  const orders: Partial<Record<Command['type'], number>> = {};
  const routes = new Set<string>();
  const from = state.tick;
  while (state.tick < from + ticks && !(until && works(hull))) {
    if (state.tick % 10 === 0) for (const { type } of next(state, by === replayStep38)) orders[type] = (orders[type] ?? 0) + 1;
    by(state);
    if (hull.route.length) routes.add(hull.route[0].kind);
    if (state.tick % 100 === 0) expect(problems(state)).toEqual([]);
  }
  expect(tallyProblems(state)).toEqual([]);
  return { orders, routes, after: state.tick - from };
}
const GOES = ['visitDepot', 'transfer', 'pickup', 'mine', 'move'] as const;
const goes = (orders: Partial<Record<Command['type'], number>>) => GOES.reduce((n, type) => n + (orders[type] ?? 0), 0);

describe.each(['colony', 'warp'] as const)('a rival without an airlock, %s', (mode) => {
  it('takes its second quarters apart for one, and goes back to work', () => {
    const game = rival({ mode, chosen: ['more bunks'], cargo: { steel: 20 } });
    const { after } = play(game, 1500, { until: true });
    expect(works(game.hull)).toBe(true);
    expect(after).toBeLessThan(600);
    // The pilot can accept a trip between the ten-tick decision samples.
    // Check the resulting route on the real ship, within the same interval.
    expect(game.hull.route).toHaveLength(0);
    // This roof changes the hull. Warp can start mining straight from
    // the exchange, with no second depot order needed to get there.
    expect(own(game.state).near.station).toBe(0);
    const { routes } = play(game, 900);
    if (mode === 'warp') {
      expect(routes).toContain('mine');
      expect(own(game.state).cargo.stock.copper).toBeGreaterThan(0);
    } else expect(routes).toContain('depot');
    expect(isShut(own(game.state))).toBe(false);
  }, 60_000);

  it('keeps still when nothing could free it, buys nothing, and takes nothing apart for half of an airlock', () => {
    const game = rival({ mode, cargo: { iron: 40 } });
    expect(units(shutIn(viewFor(game.state, 0), game.hull.id)!.beyond)).toBeGreaterThan(0);
    const rooms = game.hull.parts.length;
    const { orders } = play(game, 3000);
    expect(goes(orders)).toBe(0);
    expect(orders.refit ?? 0).toBeLessThanOrEqual(1);
    expect(orders.placeOrder ?? 0).toBeLessThanOrEqual(3);
    expect(game.hull.parts).toHaveLength(rooms);
    expect(game.hull.route).toEqual([]);
  }, 60_000);

  it('makes room in full holds first, and loses nothing that the airlock takes', () => {
    const game = rival({ mode, chosen: ['more bunks'], later: { iron: 200, copper: 120 } });
    expect(own(game.state).cargo.used).toBe(own(game.state).cargo.slots);
    // A decision can be made in the tick the ship stops. Sampling the next
    // order every ten ticks would miss the ore that just went overboard.
    const { state } = game;
    for (let i = 0; i < 1500 && !state.piles.length; ++i) step(state);
    const ore = state.piles.filter(p => GOODS[p.good] === 'iron').reduce((n, p) => n + p.n, 0);
    expect(ore).toBeGreaterThan(0);
    expect(own(state).cargo.stock).toMatchObject({ iron: 200 - ore, copper: 120 });
    expect(state.piles.every(p => GOODS[p.good] === 'iron')).toBe(true);
    expect(game.hull.collect).toBe(false);
    play(game, 1500, { until: true });
    expect(works(game.hull)).toBe(true);
  }, 60_000);

  it('makes the parts itself when it has what they take', () => {
    const game = rival({ mode, chosen: ['first fabricator'], cargo: { steel: 12, carbon: 12, silica: 8 } });
    play(game, 2400, { until: true });
    expect(works(game.hull)).toBe(true);
  }, 60_000);

  it('gets over the loss of its engines as well', () => {
    const game = rival({ mode, chosen: ['more bunks'], cargo: { steel: 60, wire: 40, wafer: 10 }, gone: ['airlock', 'thruster'] });
    play(game, 1500, { until: true });
    expect(works(game.hull)).toBe(true);
    play(game, 3000);
    expect(game.hull.parts.some((p) => p.type === 'thruster' && sound(p))).toBe(true);
  }, 60_000);

  it('takes one small room apart for a broken airlock, however much else is damaged', () => {
    const game = rival({ mode, chosen: ['more bunks'], gone: [] });
    const { state, hull } = game;
    for (const part of hull.parts) if (part.type !== 'corridor') hurt(state, hull, part, part.hp * (part.type === 'airlock' ? 0.9 : 0.5), partCentre(hull, part));
    for (const pile of state.piles) state.ledger.consumed[pile.good] += pile.n;
    state.piles = [];
    expect(shutIn(viewFor(state, 0), hull.id)).toMatchObject({ lacks: { steel: 1 }, beyond: {} });
    const rooms = hull.parts.length;
    play(game, 1500, { until: true });
    expect(works(hull)).toBe(true);
    expect(hull.parts.length).toBeGreaterThanOrEqual(rooms - 1);
  }, 60_000);

  it('gets away from whoever shoots at it before it stops to mend', () => {
    const game = rival({ mode, chosen: ['more bunks'], cargo: { steel: 20 } });
    const { state, hull } = game;
    const zone = state.world.zones[0];
    Object.assign(hull, { x: zone.x + zone.radius * 3, y: zone.y });
    const mind = state.corps[0].mind as Mind;
    const shot = () => (mind.feuds[1] = state.tick);
    shot();
    const rooms = hull.parts.length;
    // Without a course it sets one for home, and keeps to it for as long as they shoot.
    for (let i = 0; i < 200; i++) {
      step(state);
      if (i % 50 === 0) shot();
    }
    expect(state.corps[0].mind).toMatchObject({ errand: { kind: 'home' } });
    expect(hull.route.length).toBe(1);
    expect(hull.parts.length).toBe(rooms);
    expect(hull.x).toBeLessThan(zone.x + zone.radius * 3);
    play(game, 2400, { until: true });
    expect(works(hull)).toBe(true);
  }, 60_000);

  it('waits at home when nothing could free it, and sets off for there once', () => {
    const game = rival({ mode, cargo: { iron: 40 } });
    const { state, hull } = game;
    const zone = state.world.zones[0];
    Object.assign(hull, { x: zone.x + zone.radius * 1.5, y: zone.y });
    const { orders } = play(game, 3000);
    // This looks more often than the rival does, and may see the same order twice.
    expect(orders.move).toBeLessThanOrEqual(2);
    expect(goes(orders)).toBe(orders.move);
    expect(Math.hypot(hull.x - zone.x, hull.y - zone.y)).toBeLessThan(zone.radius);
    expect(hull.route).toEqual([]);
  }, 60_000);

  const hall = ({ type, x, y }: Placed) => type === 'corridor' && x === 0 && y === 1;
  const shoots = (state: State, hull: Hull) => {
    const part = hull.parts.find(hall)!;
    hurt(state, hull, part, 1e6, partCentre(hull, part));
  };
  it('builds the corridor to it again as well', () => {
    const game = rival({ mode, chosen: ['more bunks'], spoil: shoots });
    play(game, 1500, { until: true });
    expect(works(game.hull)).toBe(true);
    expect(game.hull.parts.some(hall)).toBe(true);
  }, 60_000);

  it('finds that corridor also when only the airlock is not planned any more', () => {
    const game = rival({
      mode,
      chosen: ['more bunks'],
      spoil: (state, hull) => {
        shoots(state, hull);
        hull.ghosts = hull.ghosts.filter((g) => g.type !== 'airlock');
      },
    });
    play(game, 1500, { until: true });
    expect(works(game.hull)).toBe(true);
  }, 60_000);

  it('drops a plan that hangs on nothing, which the game would refuse for ever', () => {
    const game = rival({ mode, chosen: ['more bunks'] });
    const { state, hull } = game;
    const lock = hull.ghosts.find((g) => g.type === 'airlock')!;
    hull.ghosts.push({ ...structuredClone(lock), id: 9001, type: 'corridor', x: -5, y: 5, rot: 0 });
    const { ships } = viewFor(state, 0);
    expect(inspect(designOf(ships[hull.id] as OwnShipView)).issues.map(({ code }) => code)).toContain('detached');
    play(game, 1500, { until: true });
    expect(works(hull)).toBe(true);
  }, 60_000);

  it('plans it again when the plan for it is gone', () => {
    const game = rival({ mode, chosen: ['more bunks'], cargo: { steel: 20 } });
    expect(perform(game.state, 0, { type: 'cancelRefit', ship: game.hull.id })).toMatchObject({ ok: true });
    play(game, 1500, { until: true });
    expect(works(game.hull)).toBe(true);
  }, 60_000);

  it('restores the same corridor recovery from a fresh checkpoint and journal', async () => {
    const game = rival({ mode, chosen: ['more bunks'], spoil: shoots });
    const { state, hull } = game;
    const { match, tick } = state;
    const store = new MemoryStore();
    await store.commit(match, {
      slot: { match, title: '', mode: 'solo', names: [], updated: 0, tick, phase: 'playing', devices: [] },
      checkpoint: { state: JSON.stringify(state), tick, rules: RULES, after: 0, seats: state.corps.map(() => ({ last: 0, receipts: [] })) },
      journal: [{ n: 1, tick: tick + 80, action: null }],
    });
    const back = await Authority.restore(store, match);
    for (let i = 0; i < 80; i++) step(state);
    expect(hashOf(back.state)).toBe(hashOf(state));
    for (let i = 0; i < 1500 && !works(hull); i++) {
      back.tick();
      step(state);
    }
    expect(works(hull)).toBe(true);
    expect(hull.parts.some(hall)).toBe(true);
    await back.flush(true);
    const saved = (await store.load(match))!;
    expect(saved).toMatchObject({ checkpoint: { rules: RULES, tick: state.tick }, journal: [] });
    expect(goesBack(saved)).toBe(0);
    const again = await Authority.restore(store, match);
    expect(hashOf(again.state)).toBe(hashOf(state));
    expect(problems(again.state)).toEqual([]);
    expect(tallyProblems(again.state)).toEqual([]);
  }, 30_000);

  it('goes on the same after a save in the middle of it', () => {
    const game = rival({ mode, chosen: ['more bunks'], cargo: { steel: 20 } });
    for (let i = 0; i < 30; i++) step(game.state);
    const again = JSON.parse(JSON.stringify(game.state)) as State;
    for (let i = 0; i < 900; i++) [game.state, again].forEach(step);
    expect(hashOf(again)).toBe(hashOf(game.state));
  }, 60_000);

  it.each(['16.36', '18.38', '19.38'])('finishes a journal of rules %s as the rivals of that time did, and only then knows better', async (rules) => {
    const { state } = rival({ mode, chosen: ['more bunks'], cargo: { steel: 20 } });
    state.schema = Number(rules.split('.')[0]);
    const { match, tick } = state;
    const store = new MemoryStore();
    await store.commit(match, {
      slot: { match, title: '', mode: 'solo', names: [], updated: 0, tick, phase: 'playing', devices: [] },
      checkpoint: { state: JSON.stringify(state), tick, rules, after: 0, seats: state.corps.map(() => ({ last: 0, receipts: [] })) },
      journal: [{ n: 1, tick: tick + 140, action: null }],
    });
    expect(goesBack((await store.load(match))!)).toBe(0);
    const back = await Authority.restore(store, match);
    for (let i = 0; i < 140; i++) replayStep38(state);
    state.schema = SCHEMA;
    expect(hashOf(back.state)).toBe(hashOf(state));
    expect(works(back.state.hulls.find((h) => h.owner === 0)!)).toBe(false);
    for (let i = 0; i < 1500; i++) back.tick();
    await back.flush();
    expect(works(back.state.hulls.find((h) => h.owner === 0)!)).toBe(true);
    expect(await store.load(match)).toMatchObject({ checkpoint: { rules: RULES }, journal: [] });
  }, 60_000);
});

it('flew to the exchange beside it over and over again before', () => {
  const setup: Setup = { cargo: { iron: 40 } };
  const old = withPorts44(() => rival(setup, true));
  // All that it needs lies there, and it takes that for its own.
  const paid = ({ state }: ReturnType<typeof rival>) => {
    pour(state.accounts[0].stock[0], bag({ steel: 6, polymer: 2 }));
    pour(state.ledger.start, bag({ steel: 6, polymer: 2 }));
    pour(state.ledger.stations[0].start, bag({ steel: 6, polymer: 2 }));
    startTallies(state);
    return state;
  };
  paid(old);
  const before = withPorts44(() => play(old, 3000, { by: replayStep38 })).orders;
  expect(before.visitDepot).toBeGreaterThan(5);
  const game = rival(setup);
  paid(game);
  expect(play(game, 3000).orders.visitDepot ?? 0).toBe(0);
  expect(viewFor(game.state, 0).me.depot.stations[0].stock).toMatchObject({ steel: 6, polymer: 2 });
}, 60_000);
