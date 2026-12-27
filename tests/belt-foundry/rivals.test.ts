import { describe, expect, it, vi } from 'vitest';
import { BLUEPRINTS, CELL, GOODS, GOOD_INFO, MADE, RECIPES, STARTER, bomOf, distance, expand, inspect, projectWork, units, type Command, type DesignPart, type OwnShipView, type Placed } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { cancelOrder } from '../../src/games/belt-foundry/core/market';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { decide, newMind, type Mind } from '../../src/games/belt-foundry/core/rivals';
import * as first from '../../src/games/belt-foundry/core/rivals/first';
import { FRONTS, oreIn, shipWith } from '../../src/games/belt-foundry/core/rivals/design';
import { build } from '../../src/games/belt-foundry/core/rivals/factory';
import { choose } from '../../src/games/belt-foundry/core/rivals/goals';
import { GROWTH, fit, planFor, shipAfter, withStep } from '../../src/games/belt-foundry/core/rivals/growth';
import { GUARD } from '../../src/games/belt-foundry/core/rivals/guard';
import { survey } from '../../src/games/belt-foundry/core/rivals/survey';
import { bestRock, travel } from '../../src/games/belt-foundry/core/rivals/travel';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';

// These play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 60_000 });

const race = (seed: number, humans = [false, false]) =>
  newMatch({ match: 'race', seed, players: humans.map((human, i) => ({ name: 'R' + i, human })) });

it('gives every version of the project about the same amount of work, much of it for a Fabricator III', () => {
  const work = BLUEPRINTS.map(projectWork);
  const minutes = ({ batches }: (typeof work)[number], from: number) =>
    MADE.reduce((sum, good) => sum + (RECIPES[good].tier >= from ? (batches[good] ?? 0) * RECIPES[good].seconds : 0), 0) / 60;
  const within = (all: number[], least: number, most: number) => {
    expect(Math.min(...all)).toBeGreaterThanOrEqual(least);
    expect(Math.max(...all)).toBeLessThanOrEqual(most);
    expect(Math.max(...all) / Math.min(...all)).toBeLessThan(1.05);
  };
  within(work.map((w) => units(w.raw)), 780, 820);
  within(work.map((w) => w.machineSeconds / 60), 36, 39);
  within(work.map((w) => minutes(w, 3)), 10, 12);
  // 24 cores and 2 more come out of seven batches of four, so four of the 76 are left over in two cores.
  for (const { raw } of work) expect(raw.stellium).toBe(76);
  // At the very best, with two Fabricators I and one II beside them. In play fetching, power and ore come on top.
  const best = (w: (typeof work)[number], third: number) => Math.max(minutes(w, 3) / third, minutes(w, 2) / (third + 1), minutes(w, 1) / (third + 3));
  const at = [1, 2, 3, 4].map((n) => Math.max(...work.map((w) => best(w, n))));
  expect(at[0]).toBeGreaterThan(10);
  expect(at[2]).toBeLessThan(7);
  // The second saves some minutes and each one after that less. More was planned for, see the notes of 0.16.0.
  expect(at[0] - at[1]).toBeGreaterThan(3);
  expect(at[1] - at[2]).toBeGreaterThan(1.5);
  expect(at[2] - at[3]).toBeGreaterThan(0.5);
});

it('starts a rival with exactly what a player gets', () => {
  const state = race(4, [true, false]);
  const [player, rival] = [0, 1].map((seat) => {
    const { cargo, modules, crew } = Object.values(viewFor(state, seat).ships).find((s) => s.own) as OwnShipView;
    return {
      cargo: cargo.stock,
      bots: crew.bots,
      modules: Object.values(modules).map(({ type, x, y, rot, health }) => ({ type, x, y, rot, health })),
      cash: state.accounts[seat].cash,
      known: Object.values(viewFor(state, seat).rocks).map((r) => r.ores.join() + ' ' + units(r.stock ?? {})).sort(),
    };
  });
  expect(rival).toEqual(player);
});

it('decides from its own view alone, and leaves that view as it was', () => {
  const state = race(5);
  while (state.tick < 1200) step(state);
  const view = JSON.parse(JSON.stringify(viewFor(state, 0))) as ReturnType<typeof viewFor>;
  const mind = JSON.stringify(state.corps[0].mind ?? newMind());
  const before = JSON.stringify(view);
  const first = decide(view, JSON.parse(mind));
  expect(JSON.stringify(view)).toBe(before);
  // What the other side does out of its sight makes no difference.
  const hidden = JSON.parse(JSON.stringify(state)) as State;
  hidden.accounts[1].cash = 1;
  hidden.corps[1].bots = [];
  const other = JSON.parse(JSON.stringify(viewFor(hidden, 0))) as ReturnType<typeof viewFor>;
  expect(decide(other, JSON.parse(mind))).toEqual(first);
});

it('plans a ship that bots can reach every room of at every step, whichever ship it begins with', () => {
  const project = { variant: 0, bom: BLUEPRINTS[0], prices: 2 };
  // The second ship may have to go on as the main one, with its extra gun and shield.
  // Every front it can choose, built early, late or half and half.
  const plans = FRONTS.flatMap(({ steps }) => [planFor(steps), planFor(steps, 8, 3), planFor(steps, 5, steps.length)]);
  for (const [start, plan] of [STARTER.modules, GUARD.modules].flatMap((s) => plans.map((p) => [s, p] as const))) {
    let next = 1;
    let ship: DesignPart[] = start.map((m) => ({ ...m, id: next++ }));
    for (let missing = fit(ship, plan).missing; missing.length; { missing } = fit(ship, plan)) {
      const [{ step, modules }] = missing;
      const design = withStep(ship, plan, modules, []);
      // Nothing gets lost on the way but a gun that a heavy one takes the place of, and only what the step asks for is new.
      expect(ship.filter(({ id, type }) => !(step.instead ?? []).some((m) => m.type === type) && !design.some((m) => m.id === id))).toEqual([]);
      expect(design.filter((m) => m.id === null).length).toBe(modules.length);
      ship = design.map((m) => ({ ...m, id: m.id ?? next++ }));
      const { operational, issues } = inspect(ship, project);
      expect([step.name, operational, issues]).toEqual([step.name, true, []]);
    }
    expect(fit(ship, plan).astray).toBe(false);
    // Both ways lead to the same ship.
    const shape = (list: readonly Placed[]) => list.map((m) => `${m.type} ${m.x} ${m.y}`).sort();
    expect(shape(ship)).toEqual(shape(shipAfter(plan)));
  }
});

it('lets the rivals of a match from before go on as they began', () => {
  const state = race(8);
  // That is how 0.13.0 left them.
  state.corps[0].mind = first.newMind();
  while (state.tick < 900) step(state);
  expect(state.corps.map((c) => 'brain' in (c.mind as object))).toEqual([false, true]);
  const cabin = (seat: number) => state.hulls.find((h) => h.owner === seat)!.parts.find((p) => p.type === 'command')!;
  const { x, y } = STARTER.modules.find((m) => m.type === 'command')!;
  expect([cabin(0).x, cabin(0).y]).toEqual([x, y]);
  expect([cabin(1).x, cabin(1).y]).not.toEqual([x, y]);
});

it('builds up with what it mined itself, and goes on the same way after saving', () => {
  const a = race(6);
  let b = race(6);
  const size = (s: State) => s.hulls.filter((h) => h.owner === 0).reduce((n, h) => n + h.parts.length, 0);
  const before = size(a);
  while (a.tick < 3000) {
    step(a);
    if (b.tick % 311 === 310) b = JSON.parse(JSON.stringify(b)) as State;
    step(b);
    if (a.tick % 500 === 0) expect(problems(a)).toEqual([]);
  }
  expect(hashOf(b)).toBe(hashOf(a));
  expect(size(a)).toBeGreaterThan(before + 6);
  expect(a.ledger.produced[GOODS.indexOf('steel')]).toBeGreaterThan(40);
});

/** A rival that has just come to its nearest station, with this aboard on top of what it began with. */
function atStation(aboard: Partial<Record<(typeof GOODS)[number], number>>) {
  const state = race(4, [false, true]);
  for (let i = 0; i < 40; i++) step(state);
  const hull = state.hulls.find((h) => h.owner === 0)!;
  const stores = hull.parts.filter((p) => p.store);
  for (const [good, n] of Object.entries(aboard) as [(typeof GOODS)[number], number][]) {
    const g = GOODS.indexOf(good);
    for (let left = n; left > 0; left -= 20) {
      const room = stores.find((p) => p.store!.some((s) => !s))!.store!;
      room[room.findIndex((s) => !s)] = [g, Math.min(20, left)];
    }
    state.ledger.arrived[g] += n;
  }
  const { station } = state.world.stations.reduce((best, s, i) => (Math.hypot(s.x - hull.x, s.y - hull.y) < best.far ? { station: i, far: Math.hypot(s.x - hull.x, s.y - hull.y) } : best), { station: 0, far: Infinity });
  hull.route = [];
  perform(state, 0, { type: 'visitDepot', ship: hull.id, station, queue: false });
  const [goal] = hull.route;
  Object.assign(hull, { x: goal.x, y: goal.y, vx: 0, vy: 0, heading: goal.heading ?? hull.heading, route: [] });
  Object.assign(state.corps[0].mind as object, { errand: { kind: 'depot', target: station, since: state.tick }, offered: false });
  return { state, hull, station };
}
/** Nobody but the companies has any of it any more. */
function sellOut(state: State, good: (typeof GOODS)[number]) {
  const g = GOODS.indexOf(good);
  for (const order of [...state.books[g].asks]) cancelOrder(state, order.owner, order.id);
  for (const { stock } of state.accounts.slice(2))
    stock.forEach((here, at) => {
      state.ledger.exported[g] += here[g];
      state.ledger.stations[at].taken[g] += here[g];
      here[g] = 0;
    });
}
const madeOf = (sum: readonly number[]) => sum.reduce((n, k, g) => n + ((MADE as readonly string[]).includes(GOODS[g]) ? k : 0), 0);

it('buys finished goods that save it digging, has them carried aboard, and pays no more than it has', () => {
  const { state, hull, station } = atStation({});
  const { cash } = state.accounts[0];
  // Nobody has iron any more, but somebody has steel.
  for (const good of ['iron', 'steel'] as const) sellOut(state, good);
  const steel = GOODS.indexOf('steel');
  state.accounts[1].stock[station][steel] += 60;
  state.ledger.arrived[steel] += 60;
  state.ledger.stations[station].brought[steel] += 60;
  expect(perform(state, 1, { type: 'placeOrder', kind: 'limit', side: 'sell', good: 'steel', station, qty: 60, limit: GOOD_INFO.steel.reference, stop: null, maxSpend: null }).ok).toBe(true);
  for (let i = 0; i < 900; i++) step(state);
  const tally = state.corps[0].tally!;
  expect(tally.bought[steel]).toBeGreaterThan(8);
  expect(madeOf(tally.bought)).toBeGreaterThan(8);
  expect(state.accounts[0].cash).toBeGreaterThanOrEqual(0);
  expect(state.accounts[0].cash).toBeLessThan(cash - 200 * 100);
  // Nothing it paid for stays behind when it leaves.
  expect(units(viewFor(state, 0).me.depot.stations.reduce((sum, { stock }) => ({ ...sum, ...stock }), {}))).toBe(0);
  expect(state.hulls).toContain(hull);
  expect(problems(state)).toEqual([]);
});
it('sells what it does not need yet when somebody pays well for it, and buys with the money', () => {
  const { state, station } = atStation({ ice: 60 });
  // Somebody wants ice for half more than usual.
  const ice = GOODS.indexOf('ice');
  const { reference } = GOOD_INFO.ice;
  sellOut(state, 'ice');
  expect(perform(state, 1, { type: 'placeOrder', kind: 'limit', side: 'buy', good: 'ice', station, qty: 60, limit: Math.round(reference * 1.5), stop: null, maxSpend: null }).ok).toBe(true);
  for (let i = 0; i < 900; i++) step(state);
  const tally = state.corps[0].tally!;
  expect(tally.sold[ice]).toBeGreaterThan(20);
  expect(tally.peers.units).toBeGreaterThan(20);
  expect(tally.bought.reduce((n, k) => n + k, 0)).toBeGreaterThan(8);
  expect(problems(state)).toEqual([]);
});

it('stays at a rock as long as that gives ore, though its machines use up what comes in', () => {
  const state = race(13002);
  const left: number[] = [];
  let stops = 0;
  while (state.tick < 6600) {
    const was = state.corps.map(({ mind }) => ({ ...(mind as Mind | null)?.errand }));
    step(state);
    state.corps.forEach(({ mind, seat }, i) => {
      const { errand, skip, feuds } = mind as Mind;
      if (was[i].kind !== 'mine' || errand.since === was[i].since || Object.keys(feuds).length) return;
      stops++;
      // It keeps away from what it takes for empty or no good.
      if (skip[was[i].target!] > state.tick) left.push(units(viewFor(state, seat).rocks[was[i].target!]?.stock ?? {}));
    });
  }
  expect(stops).toBeGreaterThan(6);
  expect(Math.max(0, ...left)).toBeLessThan(100);
});

it('knows what every room costs in a match of today', () => {
  const { project } = race(1);
  for (const type of ['fab1', 'fab2', 'fab3', 'heavyCannon', 'storage'] as const) {
    const twelve = Object.fromEntries(Object.entries(bomOf(type, project)).map(([good, n]) => [good, n * 12]));
    expect(oreIn(type), type).toBe(units(expand(twelve).raw) / 12);
  }
});

describe('near the quasar', () => {
  /** A rival in its first ship, so many cells from the quasar, that came back from there two minutes ago. */
  function close(cells: number, health: number) {
    const state = race(3);
    while (state.tick < 40) step(state);
    const { quasar } = state.world;
    const [hull] = state.hulls;
    Object.assign(hull, { x: quasar!.x + cells * CELL, y: quasar!.y, vx: 0, vy: 0, route: [] });
    const mind = state.corps[0].mind as Mind;
    const strong = viewFor(state, 0);
    decide(strong, mind);
    const view = viewFor(state, 0);
    const ship = Object.values(view.ships).find((s) => s.own) as OwnShipView;
    for (const m of Object.values(ship.modules)) m.health = health;
    Object.assign(mind, { mends: view.tick - 1300, met: -1e9, feuds: {} });
    return { view, mind, ship, quasar: quasar!, hull };
  }
  const goesTo = (list: Command[]) => list.filter((c) => c.type === 'move' || c.type === 'mine');

  it('leaves whenever its ship is badly hit, also when it has just been away', () => {
    const { view, mind, quasar } = close(40, 50);
    const [order] = goesTo(decide(view, mind));
    expect(order.type).toBe('move');
    const { x, y } = order as { x: number; y: number };
    expect(distance(x, y, quasar.x, quasar.y)).toBeGreaterThan(quasar.reach);
  });

  /** Two rocks alike, one on either side of the ship: the first closer to the quasar, the second further out. */
  function between(health: number, second: number) {
    const all = close(90, health);
    const [[id, rock]] = Object.entries(all.view.rocks).filter(([, r]) => r.kind === 'asteroid' && r.ores.includes('iron'));
    const at = (cells: number) => ({ ...rock, x: all.quasar.x + cells * CELL, y: all.quasar.y, stock: { iron: 200, carbon: 200, copper: 200 } });
    all.view.rocks = { [id]: at(30), 9001: at(second) };
    all.mind.skip = {};
    return { ...all, near: Number(id), far: 9001, pick: () => bestRock(survey(all.view, all.mind)!).rock };
  }
  it('digs further out rather than close to it, where twice as many bolts hit at half the distance', () => {
    const { far, pick } = between(100, 150);
    expect(pick()).toBe(far);
  });

  it('does not dig where bolts come while its ship is broken or has lost rooms', () => {
    const broken = between(60, 400);
    expect(broken.pick()).toBe(broken.far);
    delete (broken.view.rocks as Record<number, unknown>)[broken.far];
    expect(broken.pick()).toBeNull();
    const holes = between(100, 400);
    delete (holes.view.rocks as Record<number, unknown>)[holes.far];
    expect(holes.pick()).toBe(holes.near);
    const rooms = Object.keys(holes.ship.modules).filter((k) => !['command', 'reactor', 'quarters'].includes(holes.ship.modules[Number(k)].type));
    for (const key of rooms.slice(0, rooms.length / 2)) delete holes.ship.modules[Number(key)];
    expect(holes.pick()).toBeNull();
  });
});

it('arms against stronger guns before the project, and once it builds that finishes it first', () => {
  const state = race(3);
  while (state.tick < 40) step(state);
  const view = viewFor(state, 0);
  const grown = (...more: Placed[]) => {
    const ship = Object.values(viewFor(state, 0).ships).find((s) => s.own) as OwnShipView;
    const some = Object.values(ship.modules)[0];
    ship.modules = Object.fromEntries([...shipWith(4), ...more].map((m, i) => [i + 1, { ...some, ...m, health: 100 }]));
    return ship;
  };
  const threatened = () => {
    const mind = newMind();
    mind.feuds = { 1: view.tick };
    mind.sights = { 99: { owner: 1, tick: view.tick, arms: 1, need: FRONTS.length - 1, next: FRONTS.length - 1 } };
    return mind;
  };
  const names = (mind: Mind, ship: OwnShipView) => {
    const now = Object.values(ship.modules).map((m, i) => ({ type: m.type, x: m.x, y: m.y, rot: m.rot, id: i }));
    return fit(now, choose(view, mind, ship)).missing.map(({ step }) => step.name);
  };
  const before = threatened();
  expect(names(before, grown())).toContain('a heavy gun');
  expect(before.goal.kind).toBe('defence');
  const after = threatened();
  const nav = GROWTH.find((s) => s.name === 'warpGnc')!.modules;
  expect(names(after, grown(...nav))).toEqual(['manifold', 'warpCore']);
  expect(after.goal.kind).not.toBe('defence');
});

it('throws out ore it has no use for when that takes the room of ore it still has to find', () => {
  const state = race(3);
  while (state.tick < 40) step(state);
  const view = viewFor(state, 0);
  const mind = state.corps[0].mind as Mind;
  const s = survey(view, mind)!;
  const crammed = (slots: number, stock: Record<string, number>, whole: Record<string, number>) => {
    Object.assign(mind, { errand: { kind: 'idle', target: 0, since: view.tick }, refuse: [], skip: {} });
    s.ship.cargo = { ...s.ship.cargo, stock, held: {} };
    return travel({ ...s, slots, wants: {}, soon: {}, whole, scarce: [] });
  };
  expect(crammed(3, { iron: 98, ice: 56, copper: 40 }, { copper: 30 })).toEqual([{ type: 'jettison', ship: s.id, goods: { iron: 20 } }]);
  expect(mind.refuse).toEqual(['iron']);
  // What it still needs stays, and with nothing else left to find it keeps everything.
  expect(crammed(3, { copper: 98 }, { copper: 30 })).toEqual([]);
  // Unless there is no room at all.
  expect(crammed(1, { copper: 98 }, { copper: 30 })).toEqual([{ type: 'jettison', ship: s.id, goods: { copper: 20 } }]);
  expect(crammed(3, { iron: 98 }, {})).toEqual([]);
  // With room again it goes and gets the rest, from a rock or a station, and does not wait.
  const ore = Object.values(view.rocks).find((r) => r.kind === 'asteroid')!.ores[0];
  expect(crammed(12, {}, { [ore]: 30 }).map(({ type }) => ['mine', 'visitDepot'].includes(type))).toEqual([true]);
});

it('runs home from somebody with guns, and turns back to work as soon as nobody follows', () => {
  const state = race(3);
  while (state.tick < 40) step(state);
  const view = viewFor(state, 0);
  const mind = state.corps[0].mind as Mind;
  const s = survey(view, mind)!;
  const home = view.map.zones[0];
  Object.assign(s.ship, { x: Math.round(home.x / 2), y: Math.round(home.y / 2), route: [{ kind: 'move', x: home.x, y: home.y }] });
  const since = view.tick - 300;
  const runs = (met: number) => {
    Object.assign(mind, { errand: { kind: 'home', target: 0, since }, met, fled: since });
    return travel(s);
  };
  expect(runs(view.tick - 20)).toEqual([]);
  expect(runs(since)).toMatchObject([{ ship: s.id }]);
  expect(mind.errand.kind).not.toBe('home');
  // With its command room nearly gone it goes on.
  for (const m of Object.values(s.ship.modules)) if (m.type === 'command') m.health = 20;
  expect(runs(since)).toEqual([]);
});

it('leaves armor and the like for later when only the last module of the project is missing', () => {
  const state = race(3);
  while (state.tick < 40) step(state);
  const mind = state.corps[0].mind as Mind;
  const view = viewFor(state, 0);
  const [key, ship] = Object.entries(view.ships).find(([, s]) => s.own) as [string, OwnShipView];
  const some = Object.values(ship.modules)[0];
  const project = GROWTH.filter((s) => ['warpGnc', 'manifold'].includes(s.name)).flatMap((s) => s.modules);
  const all = [...shipWith(4), ...project].map((m, i) => ({ ...some, ...m, health: 100, id: i + 1 }));
  // A raid took all of its armor, one of two drills and a storage room.
  const lost = all.filter((m) => m.type === 'plating' || m.id === all.find((o) => o.type === 'drill')!.id || m.id === all.find((o) => o.type === 'storage')!.id);
  ship.modules = Object.fromEntries(all.filter((m) => !lost.includes(m)).map((m) => [m.id, m]));
  ship.ghosts = Object.fromEntries(lost.map(({ id, type, x, y, rot }) => [id, { type, x, y, rot, delivered: {}, wanting: bomOf(type, view.project), incoming: {}, waits: 'materials' as const }]));
  Object.assign(ship, { still: true, shortfall: { steel: 40 }, route: [] });
  ship.cargo = { ...ship.cargo, stock: { steel: 400 }, held: {} };
  const orders = (modules: number) => {
    const { corps } = view;
    corps[0].project.warpGnc.installed = corps[0].project.warpGnc.needed;
    corps[0].project.manifold.installed = modules > 1 ? corps[0].project.manifold.needed : 0;
    const s = survey(view, mind)!;
    return { names: s.steps.map(({ step }) => step.name), refits: build(s) };
  };
  const after = orders(2);
  expect(after.names.slice(0, 2)).toEqual(['repairs', 'warpCore']);
  const [refit] = after.refits;
  expect(refit).toMatchObject({ type: 'refit', ship: Number(key) });
  const kept = (refit as { modules: DesignPart[] }).modules;
  expect(lost.filter((m) => kept.some((k) => k.id === m.id)).map(({ type }) => type)).toEqual(['storage']);
  // Its bots do not hear about it again: what it left out is not planned anew, although there is steel for it.
  ship.ghosts = Object.fromEntries(Object.entries(ship.ghosts).filter(([, g]) => g.type === 'storage'));
  expect(orders(2).refits).toEqual([]);
  // Before that everything lost is built again.
  ship.ghosts = Object.fromEntries(lost.map(({ id, type, x, y, rot }) => [id, { type, x, y, rot, delivered: {}, wanting: bomOf(type, view.project), incoming: {}, waits: 'materials' as const }]));
  expect(orders(1).refits).toEqual([]);
});
