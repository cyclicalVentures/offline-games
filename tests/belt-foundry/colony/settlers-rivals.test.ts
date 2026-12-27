import { describe, expect, it, vi } from 'vitest';
import { problems } from '../../../src/games/belt-foundry/core/audit';
import { indexOf, pour } from '../../../src/games/belt-foundry/core/bag';
import { changed } from '../../../src/games/belt-foundry/core/hull';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { decideColony, newColonyMind, type ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony';
import { CHOICES, bundle, optionBy, planOf } from '../../../src/games/belt-foundry/core/rivals/colony/design';
import { FRESH, after } from '../../../src/games/belt-foundry/core/rivals/colony/people';
import { callsNow, model, plan, provisions, root, trip } from '../../../src/games/belt-foundry/core/rivals/colony/plan';
import { colonySurvey } from '../../../src/games/belt-foundry/core/rivals/colony/survey';
import { inputs, isReady } from '../../../src/games/belt-foundry/core/rivals/colony/yard';
import { shipAfter } from '../../../src/games/belt-foundry/core/rivals/growth';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { CELL, GOODS, handlingOf, inspect, type Good } from '../../../src/games/belt-foundry/shared';
import { colonyMatch } from './fixture';
import { serve, shipAt, waiting } from './people-ships';
import { CARE, COLONY, facts } from './rivals-facts';

vi.setConfig({ testTimeout: 60_000 });

const bare = { ...CARE, seats: 0, stalls: 0 };
const base = facts();
/** Four beds and air, no counter, beside a station where people wait, and a colony half as far away as it used to be. */
const berths = (over: Parameters<typeof facts>[0] = {}) =>
  facts({ left: 1200, ship: { ...base.ship, x: 270 * CELL, y: 0, care: bare }, stations: base.stations.map((s) => ({ ...s, waiting: 9 })), colony: { ...COLONY, y: 1000 * CELL }, lodes: [], ...over });

describe('what a rival knows of a trip with people', () => {
  it('that they eat out of the stores when there is no counter', () => {
    // A real flight of three minutes ended with health 98 and happiness 68.
    const { party, used } = after({ n: 4, ...FRESH }, bare, 180);
    expect(party.health).toBeGreaterThan(95);
    expect(party.happiness).toBeGreaterThan(62);
    expect(party.happiness).toBeLessThan(76);
    expect(used.food).toBeGreaterThan(0);
  });
  it('that a ship with everybody aboard is slower than an empty one', () => {
    const [from] = [root(model(berths()))];
    const heavy = handlingOf(shipAfter(planOf(bundle(['berths', 'a counter'], new Set()))), 40);
    const m = model(berths({ ship: { ...berths().ship, laden: heavy } }));
    const empty = trip(m, { ...from, party: undefined }, m.facts.colony!);
    expect(trip(m, { ...from, party: { n: 4 } }, m.facts.colony!)).toBeGreaterThan(empty * 1.05);
  });
  it('that it can also leave with less food than would be best, but never without water to breathe', () => {
    const at = (cash: number, water = 150) => {
      const f = berths({ cash });
      const m = model({ ...f, asks: { ...f.asks, water: water ? f.asks.water : [] } });
      return provisions(m, root(m), { n: 4, ...FRESH }, 240, true, {});
    };
    const rich = at(100_000)!,
      poor = at(4_000);
    expect(poor).not.toBeNull();
    expect(poor!.food + poor!.water).toBeLessThan(rich.food + rich.water);
    expect(poor!.water).toBeGreaterThan(0);
    expect(at(100_000, 0)).toBeNull();
  });
});

describe('when a rival goes', () => {
  const rock = { id: 1, x: 480 * CELL, y: 40 * CELL, reach: 15 * CELL, ores: { iron: 160, carbon: 80 }, rich: 0.8, calm: 1 };
  const dig = { acts: [{ do: 'dig' as const, lode: 1 }], gain: 60_000, seconds: 300, score: 1000 };
  it('goes now if another load of ore would cost it one of the trips that still fit in', () => {
    const calls = (left: number, earned: number) => callsNow(model(berths({ left, lodes: [rock], ship: { ...berths().ship, slots: 12 } })), dig, earned);
    // Somewhere there is a moment from which on it has to go, and it is not only the very last one.
    const goes = Array.from({ length: 60 }, (_, i) => 300 + i * 20).filter((left) => calls(left, 100)?.acts[0].do === 'board');
    expect(goes.length).toBeGreaterThan(5);
    expect(Math.max(...goes) - Math.min(...goes)).toBeGreaterThan(200);
    // Not if its drills really bring more than that, and not without a fare.
    expect(goes.every((left) => calls(left, 1e6) === null)).toBe(true);
    const none = berths({ left: goes[0], lodes: [rock] });
    expect(callsNow(model({ ...none, colony: { ...none.colony!, fares: [] } }), dig, 100)).toBeNull();
  });
  it('does something also when it thinks that a second is worth more than anything brings', () => {
    const m = model(berths({ left: 1200 }));
    const sane = plan(m, 0)!;
    const spoilt = plan(m, 1e6);
    expect(sane.acts[0].do).toBe('board');
    expect(spoilt?.acts[0].do).toBe('board');
  });
});

describe('what a rival builds for people', () => {
  const { project } = colonyMatch();
  it('has a ship for each of its choices that can be built and flies', () => {
    for (const names of CHOICES) {
      const all = bundle(names, new Set());
      expect(all.every((n) => optionBy(n))).toBe(true);
      const ship = inspect(shipAfter(planOf(all)), project);
      expect([names.join('+'), ship.buildable, ship.operational]).toEqual([names.join('+'), true, true]);
    }
  });
});

/** A company whose ship has a fabricator, chose cabins, and gets the parts for them from its machine. */
function yard() {
  const state = colonyMatch({ seats: 2, humans: 2 });
  state.tick = 7200;
  const has = bundle(['first fabricator'], new Set());
  const ship = shipAt(state, 0, shipAfter(planOf(has)), {});
  Object.assign(state.hulls.find((h) => h.owner === 0 && h !== ship)!, { x: 0, y: 900_000 });
  const mind = newColonyMind();
  mind.colony.chosen = [...has, ...bundle(['berths'], new Set(has))];
  mind.ship = ship.id;
  const look = () => colonySurvey(viewFor(state, 0), mind)!;
  /** Puts goods into its place at the first exchange. */
  const lay = (good: Good, n: number) => {
    const g = indexOf[good];
    state.accounts[0].stock[0][g] += n;
    state.ledger.arrived[g] += n;
  };
  return { state, ship, mind, look, lay };
}
describe('a rival on the way to its next rooms', () => {
  it('turns back for ingredients only when all of them are there', () => {
    const { state, ship, look, lay } = yard();
    Object.assign(ship, { x: ship.x + 300 * CELL });
    const raw = inputs(look());
    const wants = GOODS.filter((g) => raw[g]);
    expect(wants.length).toBeGreaterThan(0);
    expect(isReady(look())).toBe(false);
    lay(wants[0], 1);
    // One unit is no reason to give up a rock.
    expect(isReady(look())).toBe(false);
    for (const g of wants) lay(g, raw[g]!);
    const s = look();
    const fits = GOODS.reduce((n, g) => n + Math.ceil((raw[g] ?? 0) / s.ship.cargo.size), 0) < s.slots;
    expect(isReady(s)).toBe(fits);
    expect(state.accounts[0].stock[0].some((n) => n > 0)).toBe(true);
  });
  it('goes all the way in and does not turn round in front of the station', () => {
    const { ship, mind, look, lay } = yard();
    const raw = inputs(look());
    for (const g of GOODS) if (raw[g]) lay(g, raw[g]!);
    // It comes from far away, gets near enough to count as there, and only then lies still.
    const berth = ship.x;
    Object.assign(ship, { x: berth + 60 * CELL, vx: -CELL });
    expect(isReady(look())).toBe(true);
    let near = 0;
    for (let i = 0; ship.x > berth; i++) {
      if (i % 20 === 0) {
        const s = look();
        // The same question as in the game, at every place on the way. Nothing of what lies there is touched meanwhile.
        if (s.ship.near.station === 0 && !s.ship.still) {
          near++;
          expect(isReady(s)).toBe(true);
        }
      }
      ship.x -= 0.1 * CELL;
    }
    expect(near).toBeGreaterThan(3);
    ship.vx = 0;
    mind.colony.job = null;
    // Now its bots fetch them, so nothing calls it back any more.
    expect(look().ship.still).toBe(true);
    expect(isReady(look())).toBe(false);
  });
  it('does not wait at the exchange for parts that nobody has', () => {
    const { state, ship, mind } = yard();
    const now = viewFor(state, 0).ships[ship.id];
    const modules = shipAfter(planOf(mind.colony.chosen));
    expect(now.own).toBe(true);
    // Its rooms are laid out, but there is no steel anywhere and no money.
    expect(perform(state, 0, { type: 'refit', ship: ship.id, modules: modules.map((m) => ({ ...m, id: ship.parts.find((p) => p.type === m.type && p.x === m.x && p.y === m.y)?.id ?? null })) })).toMatchObject({ ok: true });
    expect(ship.ghosts.length).toBeGreaterThan(0);
    for (const account of state.accounts.slice(2)) empty(state, account);
    state.accounts[0].cash = 0;
    let left = 0;
    for (let i = 0; i < 1500 && !left; i++) {
      step(state);
      if (state.tick % 20) continue;
      for (const order of decideColony(viewFor(state, 0), mind, 24_000)) {
        perform(state, 0, order);
        if (order.type === 'mine' || order.type === 'move' || order.type === 'visitDepot') left ||= i;
      }
    }
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(900);
  });
});
it('a rival takes a small room apart to mend its airlock when nothing can come aboard any more', () => {
  const { state, ship, mind } = yard();
  const lock = () => ship.parts.find((p) => p.type === 'airlock')!;
  const rooms = ship.parts.length;
  // Shot to pieces: below its working strength, and most of its steel is gone. There is none aboard, but plenty at the exchange.
  const { made } = lock();
  lock().hp = 10;
  made.forEach((n, g) => {
    state.ledger.consumed[g] += n;
    made[g] = 0;
  });
  changed(ship);
  state.accounts[0].stock[0][indexOf.steel] += 60;
  state.ledger.arrived[indexOf.steel] += 60;
  expect(viewFor(state, 0).ships[ship.id]).toMatchObject({ near: { station: null } });
  for (let i = 0; i < 1500 && lock().hp < 100; i++) {
    step(state);
    if (state.tick % 20) continue;
    for (const order of decideColony(viewFor(state, 0), mind, 24_000)) perform(state, 0, order);
  }
  expect(lock().hp).toBeGreaterThanOrEqual(100);
  expect(ship.parts.length).toBeGreaterThanOrEqual(rooms - 2);
  expect(ship.parts.some((p) => p.type === 'drill')).toBe(true);
  expect(viewFor(state, 0).ships[ship.id]).toMatchObject({ near: { station: 0 } });
});
function empty(state: State, account: State['accounts'][number]) {
  account.stock.forEach((here, at) => {
    pour(state.ledger.consumed, here);
    pour(state.ledger.stations[at].taken, here);
    here.fill(0);
  });
}

describe('a rival with people aboard', () => {
  /** On its way to the colony with four people, and somebody shoots at it. */
  function underway() {
    const state = colonyMatch({ seats: 2, humans: 2 });
    state.tick = 7200;
    const names = bundle(['berths'], new Set());
    const ship = shipAt(state, 0, shipAfter(planOf(names)), { food: 20, water: 30 });
    Object.assign(state.hulls.find((h) => h.owner === 0 && h !== ship)!, { x: 0, y: 900_000 });
    serve(state, ship);
    const mind = newColonyMind();
    mind.colony.chosen = names;
    mind.ship = ship.id;
    waiting(state, 6);
    mind.colony.job = { act: { do: 'board', station: 0, people: 4 }, since: state.tick, stage: 'way' };
    for (let i = 0; i < 1500 && mind.colony.job?.act.do !== 'land'; i++) decide(state, mind);
    return { state, ship, mind };
  }
  const decide = (state: State, mind: ColonyMind) => {
    step(state);
    if (state.tick % 20) return [];
    const orders = decideColony(viewFor(state, 0), mind, 24_000);
    for (const order of orders) perform(state, 0, order);
    return orders;
  };
  it('keeps its course when it is hit, and lands them for a real fare', () => {
    const { state, ship, mind } = underway();
    expect(mind.colony.job?.act.do).toBe('land');
    expect(state.colony!.people.tallies[0].boarded).toBe(4);
    for (let i = 0; i < 100; i++) decide(state, mind);
    // Somebody has shot at it, and it does not turn round.
    mind.feuds[1] = state.tick;
    ship.parts.find((p) => p.type === 'corridor')!.hp -= 1;
    changed(ship);
    for (let i = 0; i < 100; i++) decide(state, mind);
    expect(mind.colony.job?.act.do).toBe('land');
    expect(mind.errand.kind).not.toBe('home');
    const cash = state.accounts[0].cash;
    for (let i = 0; i < 3000 && state.colony!.people.tallies[0].delivered < 4; i++) decide(state, mind);
    const tally = state.colony!.people.tallies[0];
    expect(tally).toMatchObject({ delivered: 4, dead: 0 });
    expect(tally.fares).toBeGreaterThan(30_000);
    expect(state.accounts[0].cash).toBeGreaterThan(cash);
    expect(state.colony!.town.people).toBe(5);
    expect(problems(state)).toEqual([]);
  });
  it('goes on from a save of an older version, which knows neither what it earned nor when it was away', () => {
    const { state, mind } = underway();
    const old = JSON.parse(JSON.stringify(mind)) as ColonyMind;
    delete old.colony.earned;
    if (old.colony.sold) delete old.colony.sold.away;
    const view = viewFor(state, 0);
    expect(() => decideColony(view, old, 24_000)).not.toThrow();
    expect(old.colony.job?.act.do).toBe('land');
  });
});
