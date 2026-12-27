import { expect, it, vi } from 'vitest';
import { problems } from '../../../src/games/belt-foundry/core/audit';
import { dealingsOf } from '../../../src/games/belt-foundry/core/colony/town';
import { changed } from '../../../src/games/belt-foundry/core/hull';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { decideColony, newColonyMind, type ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony';
import { bundle, planOf } from '../../../src/games/belt-foundry/core/rivals/colony/design';
import type { Act } from '../../../src/games/belt-foundry/core/rivals/colony/plan';
import { shipAfter } from '../../../src/games/belt-foundry/core/rivals/growth';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { colonyMatch, pass } from './fixture';
import { WATER, park, serve, shipAt, waiting } from './people-ships';

vi.setConfig({ testTimeout: 240_000 });

/** A company with the ship that a rival builds when it goes for passengers, at an exchange where people wait. */
function carrier() {
  const state = colonyMatch({ seats: 2, humans: 2 });
  state.tick = 7200;
  const names = bundle(['more cabins', 'second engine'], new Set());
  const ship = shipAt(state, 0, shipAfter(planOf(names)), { food: 20, water: 40, steel: 40 });
  // Nobody else of the company is in the way.
  Object.assign(state.hulls.find((h) => h.owner === 0 && h !== ship)!, { x: 0, y: 900_000 });
  // Bots do not fill the rooms for people yet, so that is done here and below.
  serve(state, ship);
  const mind = newColonyMind();
  mind.colony.chosen = names;
  mind.ship = ship.id;
  return { state, ship, mind };
}
/** Lets it do one thing, and nothing after that. Returns what was refused. */
function carryOut(state: State, mind: ColonyMind, act: Act, most: number): string[] {
  const refused: string[] = [];
  mind.colony.job = { act, since: state.tick, stage: 'way' };
  for (let i = 0; i < most && mind.colony.job?.act.do === act.do; i++) {
    step(state);
    if (state.tick % 20) continue;
    for (const order of decideColony(viewFor(state, 0), mind, 24_000)) {
      // Once it is done with this it thinks of something else to do, which is not what this is about.
      if (mind.colony.job?.act.do !== act.do && ['mine', 'visitDepot', 'move'].includes(order.type)) continue;
      const answer = perform(state, 0, order);
      if (!answer.ok) refused.push(`${order.type} ${answer.code}`);
    }
  }
  return refused;
}

it('takes real people aboard, brings them over, lets all of them off, and is paid for them', () => {
  const { state, ship, mind } = carrier();
  waiting(state, 12);
  const life = () => viewFor(state, 0).ships[ship.id];
  const before = life();
  expect(before.own && before.life).toMatchObject({ berths: 8, free: 8 });
  expect(carryOut(state, mind, { do: 'board', station: 0, people: 8 }, 1200)).toEqual([]);
  const tally = state.colony!.people.tallies[0];
  const now = life();
  expect(now.own && now.life).toMatchObject({ people: 8, free: 0 });
  expect(tally.boarded).toBe(8);
  // Instead of the flight.
  serve(state, ship);
  park(state, ship, state.colony!.station);
  expect(carryOut(state, mind, { do: 'land' }, 1800)).toEqual([]);
  expect(tally).toMatchObject({ delivered: 8, dead: 0 });
  expect(tally.fares).toBeGreaterThan(0);
  expect(problems(state)).toEqual([]);
});
it('asks for no more people than there are beds that somebody can get to', () => {
  const { state, ship, mind } = carrier();
  waiting(state, 12);
  // One cabin is off its hinges.
  ship.parts.find((p) => p.type === 'cabin')!.hp = 1;
  expect(carryOut(state, mind, { do: 'board', station: 0, people: 8 }, 1200)).toEqual([]);
  const own = viewFor(state, 0).ships[ship.id];
  expect(own.own && own.life!.people).toBeLessThanOrEqual(6);
  expect(own.own && own.life!.people).toBeGreaterThan(0);
});
it('drops a boarding job if the fare disappears or it can no longer arrive before the deadline', () => {
  for (const expired of [false, true]) {
    const { state, ship, mind } = carrier();
    waiting(state, 8);
    const view = viewFor(state, 0);
    const { clock, town } = view.colony!;
    mind.colony.job = { act: { do: 'board', station: 0, people: 4 }, stage: 'work', since: state.tick };
    if (expired) clock.ends = view.tick + 600;
    else town.quotes = { ...town.quotes, fares: [] };
    const orders = decideColony(view, mind, clock.ends);
    expect(orders.some((order) => order.type === 'board')).toBe(false);
    expect(mind.colony.job?.act.do).not.toBe('board');
    expect(state.colony!.people.tallies[ship.owner].boarded).toBe(0);
  }
});
it('calls nobody aboard as long as there is no air for them', () => {
  const { state, ship, mind } = carrier();
  waiting(state, 12);
  // Its generators are gone. Bots would mend broken ones and fill empty ones.
  ship.parts = ship.parts.filter((p) => p.type !== 'oxygen');
  changed(ship);
  expect(carryOut(state, mind, { do: 'board', station: 0, people: 8 }, 1200)).toEqual([]);
  expect(state.colony!.people.tallies[0].boarded).toBe(0);
  // It does something else for a while.
  expect(mind.colony.shy).toBeGreaterThan(state.tick);
});
it('sells to the colony what that buys, and does not wait for ever', () => {
  const { state, ship, mind } = carrier();
  park(state, ship, state.colony!.station);
  // The colony makes a new list of prices every half minute.
  pass(state, 320);
  const { bids } = viewFor(state, 0).colony!.town.quotes;
  expect(Object.keys(bids).filter((g) => ['steel', 'food', 'water'].includes(g))).not.toEqual([]);
  expect(carryOut(state, mind, { do: 'land' }, 2400)).toEqual([]);
  expect(dealingsOf(state, state.colony!, 0).earned).toBeGreaterThan(0);
  expect(mind.colony.job?.act.do).not.toBe('land');
  expect(problems(state)).toEqual([]);
});
it('takes nobody on a trip for which there is not enough water', () => {
  const { state, ship, mind } = carrier();
  waiting(state, 12);
  // The generators are full, but there is no more water aboard and none for sale.
  for (const part of ship.parts) if (part.store) part.store.forEach((stack, i) => stack && stack[0] === WATER && ((state.ledger.consumed[WATER] += stack[1]), (part.store![i] = null)));
  for (const account of state.accounts) account.stock.forEach((here, at) => ((state.ledger.consumed[WATER] += here[WATER]), (state.ledger.stations[at].taken[WATER] += here[WATER]), (here[WATER] = 0)));
  state.accounts[0].cash = 0;
  carryOut(state, mind, { do: 'board', station: 0, people: 8 }, 1200);
  expect(state.colony!.people.tallies[0].boarded).toBe(0);
});
