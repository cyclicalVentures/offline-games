import { BED_SPOTS, BOT_RANGE, headingTo, type Command } from '../../shared';
import { stationBy } from '../claims';
import { besideOf, inReach } from '../claiming';
import { hullOf, planOf, sound } from '../hull';
import { calm, carriedIn, lockGap } from '../moves';
import { grounded, head, type Answer } from '../orders';
import { locksOf } from '../relics';
import { rockOf } from '../rocks';
import type { Hull, State } from '../state';
import { now, peopleIn, peopleOn } from './folk';
import { TANK, drop } from './living';
import type { Person } from './state';
import { stepsIn } from './survivors';

/** How people come aboard and get off again. This file belongs to the human lane. */

const no = (code: Extract<Answer, { ok: false }>['code']): Answer => ({ ok: false, code });
const done: Answer = { ok: true, made: null };
/** Ticks between two who go through the same door. */
const APART = 6;

/** Beds that nobody has, in cabins that people get to from an airlock and that nobody wants to take apart. */
export function freeBeds(state: State, hull: Hull): { part: number; bed: number }[] {
  const { cabins } = planOf(hull);
  if (!cabins.length) return [];
  const taken = new Set<string>();
  for (const { berth } of state.colony!.people.list) if (berth?.hull === hull.id) taken.add(`${berth.part}.${berth.bed}`);
  const reach = carriedIn(hull, undefined, 'passenger');
  return cabins.flatMap((part) =>
    sound(part) && !part.leaving && reach(part) ? BED_SPOTS.flatMap((_, bed) => (taken.has(`${part.id}.${bed}`) ? [] : [{ part: part.id, bed }])) : [],
  );
}
/** The station that people of a ship can cross to right now. Whoever is told to while it still moves waits at the door for that. */
export const berthedAt = (state: State, hull: Hull) => (calm(hull) ? stationBy(state, hull, 'passenger') : null);

/** Those who have been called aboard and stand in the station still. */
const called = (state: State, hull: Hull) =>
  state.colony!.people.list.filter((p) => p.at.on === 'depot' && p.berth?.hull === hull.id && p.errand?.do === 'board' && p.errand.from === 'exchange' && p.due > state.tick);
/** Back among those who wait. Nobody has them any more. */
export function waitAgain(p: Person, station: number) {
  Object.assign(p, { at: { on: 'exchange', station }, owner: null, berth: null, errand: null, suit: null, tank: TANK });
  delete p.shun;
}

export function board(state: State, seat: number, { ship, count }: Extract<Command, { type: 'board' }>): Answer {
  const hull = hullOf(state, ship);
  if (hull?.owner !== seat) return no('noShip');
  // A new number takes the place of the last one, for those who have not left yet.
  const back = called(state, hull);
  if (!count) {
    if (!back.length) return no('nobodyThere');
    for (const p of back) recall(state, p);
    return done;
  }
  const station = stationBy(state, hull, 'passenger');
  if (station === null || state.world.stations[station].colony) return no('outOfRange');
  for (const p of back) recall(state, p);
  const beds = freeBeds(state, hull);
  if (!beds.length) return no('noBerth');
  const waiting = state.colony!.people.list.filter((p) => p.at.on === 'exchange' && p.at.station === station);
  if (!waiting.length) return no('nobodyThere');
  waiting.slice(0, Math.min(count, beds.length)).forEach((p, i) => {
    Object.assign(p, {
      at: { on: 'depot', station },
      owner: seat,
      berth: { hull: hull.id, ...beds[i] },
      errand: { do: 'board', from: 'exchange', station },
      due: state.tick + (i + 1) * APART,
      // They bring the suit for their locker, and have it on for the way over.
      suit: TANK,
      tank: 0,
    });
    now(state, p, 'idle');
  });
  return done;
}
function recall(state: State, p: Person) {
  waitAgain(p, p.at.on === 'depot' ? p.at.station : 0);
  now(state, p, 'idle');
}

export function disembark(state: State, seat: number, { ship, people, least }: Extract<Command, { type: 'disembark' }>): Answer {
  const hull = hullOf(state, ship);
  if (hull?.owner !== seat) return no('noShip');
  const aboard = peopleOn(state, hull);
  if (people && !people.length) {
    const going = aboard.filter((p) => p.errand?.do === 'leave');
    if (!going.length) return no('nobodyThere');
    for (const p of going) drop(state, p);
    return done;
  }
  if (stationBy(state, hull, 'passenger') !== state.colony!.station) return no('notAtColony');
  const chosen = aboard.filter((p) => p.errand?.do !== 'board' && (!people || people.includes(p.id)));
  if (!chosen.length) return no('nobodyThere');
  // Those who are on their way already only hear of the new price.
  let i = 0;
  for (const p of chosen) {
    if (p.errand?.do === 'leave') p.errand.least = least;
    else {
      drop(state, p);
      p.errand = { do: 'leave', least };
      p.due = Math.max(p.due, state.tick + i++ * 2);
    }
  }
  return done;
}

/** People near a ship whom nobody looks after: outside, without a ship to go home to. */
const stranded = (p: Person) => p.at.on === 'space' && !p.errand;

export function rescue(state: State, seat: number, { ship, rock }: Extract<Command, { type: 'rescue' }>): Answer {
  const hull = hullOf(state, ship);
  if (hull?.owner !== seat) return no('noShip');
  if (rock === null && !calm(hull)) return no('moving');
  const wreck = rock === null ? null : rockOf(state, rock);
  if (rock !== null && !state.corps[seat].finds.some((f) => f.live && f.rock === rock)) return no('noTarget');
  if (rock !== null && !wreck?.ship) return no('nobodyThere');
  const found: { p: Person; wait: number }[] = [];
  if (wreck) {
    if (!locksOf(wreck).length) return no('noLock');
    for (const p of peopleIn(state, wreck.id)) {
      // A second ship reaching the same wreck cannot take a reserved passenger.
      if (p.errand?.do === 'board') continue;
      const wait = stepsIn(wreck, p);
      if (wait !== null) found.push({ p, wait });
    }
  } else
    for (const p of state.colony!.people.list) if (stranded(p) && p.at.on === 'space' && lockGap(hull, p.at, state, 'passenger') <= BOT_RANGE) found.push({ p, wait: 0 });
  if (!found.length) return no('nobodyThere');
  const beds = freeBeds(state, hull);
  if (!beds.length) return no('noBerth');
  if (wreck && !(calm(hull) && inReach(hull, wreck, 'passenger', state))) {
    // It flies there first. `runRescues` does the rest.
    const problem = grounded(hull);
    if (problem) return no(problem);
    const { x, y } = besideOf(state, hull, wreck);
    head(hull, { kind: 'move', x, y, heading: headingTo(x - hull.x, y - hull.y), target: wreck.id }, false);
    hull.rescue = wreck.id;
    return done;
  }
  delete hull.rescue;
  // Those who are worst off come first.
  found.sort((a, b) => a.p.needs.oxygen + a.p.health - b.p.needs.oxygen - b.p.health || a.p.id - b.p.id);
  found.slice(0, beds.length).forEach(({ p, wait }, i) => {
    p.berth = { hull: hull.id, ...beds[i] };
    if (p.suit === null) p.tank = 0;
    p.errand = { do: 'board', from: 'rescue', station: 0 };
    p.due = state.tick + wait + i * APART;
  });
  return done;
}
/** Ships that fly to a wreck for the people in it take them aboard once they lie beside it. Whoever sends one somewhere else has called it off. */
export function runRescues(state: State) {
  for (const hull of state.hulls) {
    if (hull.rescue === undefined) continue;
    const wreck = rockOf(state, hull.rescue);
    const under = hull.route.some((w) => w.kind === 'move' && w.target === hull.rescue);
    const near = !!wreck?.ship && inReach(hull, wreck, 'passenger', state);
    if (near && (under || !hull.route.length)) {
      if (!calm(hull)) continue;
      rescue(state, hull.owner, { type: 'rescue', ship: hull.id, rock: hull.rescue });
    } else if (wreck?.ship && under) continue;
    delete hull.rescue;
  }
}
