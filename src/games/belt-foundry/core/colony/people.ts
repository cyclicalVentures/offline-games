import { DAY, FULL, LIFE, NEEDS, POINT, RECRUITS, arrivalsPerExchange, fareOf, ticks, type PersonNeed } from '../../shared';
import { stationBy } from '../claims';
import { hullOf, partOf, planOf } from '../hull';
import { BOT_RANGE } from '../../shared';
import { calm, carriedIn, goTo, lockGap } from '../moves';
import { announceDelivery, notify } from '../notices';
import { below, between, roll } from '../random';
import { rockOf } from '../rocks';
import { locksOf } from '../relics';
import type { Hull, State } from '../state';
import { BED_SPOTS, BARREL, spotIn } from '../../shared';
import { breathe, share } from './air';
import { berthedAt, freeBeds, runRescues, waitAgain } from './boarding';
import { isMoving, isOut, now, peopleOn, type Walker } from './folk';
import { TANK, act, alarmed, cabinOf, drop, live, refill, suitOff, suitUp } from './living';
import { runRooms, serviceOf } from './rooms';
import { warn } from './supplies';
import { getOut, suitUpThere } from './survivors';
import type { Arrival, ColonyState, News, People, Person } from './state';

/** Everybody who is no bot. This file belongs to the human lane. */
export const newPeople = (state: Pick<State, 'corps' | 'streams'>, exchanges: number): People => ({
  next: 1,
  list: [],
  groups: Array.from({ length: Math.min(RECRUITS.streams, exchanges) }, () => nextGroup(state)),
  ...(exchanges > RECRUITS.streams && { nextExchange: state.streams.people % exchanges }),
  tallies: state.corps.map(() => ({ boarded: 0, delivered: 0, dead: 0, rescued: 0, fares: 0, health: 0, happiness: 0 })),
  quarrels: {},
  news: {},
});
/** Any time from a third of the average to a good deal more, all alike. */
const nextGroup = ({ streams }: Pick<State, 'streams'>) => Math.round(ticks(between(streams, 'people', 20, 2 * RECRUITS.every - 20)));

export interface Arriving {
  arrival: Arrival;
  /** Called once with the base fare, or null when the colony does not take them. */
  done: (fare: number | null) => void;
}

/** Moves everybody on by one tick. Returns those who stand in the colony now, with what is to happen once their fare is known. */
export function runPeople(state: State, colony: ColonyState): Arriving[] {
  const { people } = colony;
  recruit(state, people);
  if (state.tick % 5 === 0) runRescues(state);
  const out = people.list.filter(isOut);
  const arrivals: Arriving[] = [];
  const aboard = new Map<number, Walker[]>();
  const inWreck = new Map<number, Person[]>();
  for (const p of out) {
    if (p.at.on === 'hull') add(aboard, p.at.hull, p as Walker);
    else if (p.at.on === 'wreck') add(inWreck, p.at.rock, p);
  }
  for (const hull of state.hulls) {
    const here = aboard.get(hull.id) ?? [];
    const { airs, services } = planOf(hull);
    if (!here.length && !airs.length && !hull.air) continue;
    const air = breathe(state, hull, here);
    const alive = here.filter((p) => endure(state, people, p, air.has(p)));
    if (services.length) runRooms(state, hull, alive);
    quarrel(state, people, hull, alive);
    for (const p of alive) {
      if (p.due > state.tick && !(!air.has(p) && alarmed(state, hull, p))) continue;
      if (p.due > state.tick) drop(state, p);
      if (p.due <= state.tick) aboardOf(state, colony, hull, p, alive, air.has(p), arrivals);
    }
    if (here.length && state.tick % 20 === 0) warn(state, hull, here);
  }
  for (const [id, here] of inWreck) {
    const rock = rockOf(state, id);
    const relic = rock?.ship;
    if (!rock || !relic) continue;
    const air = share(here, relic.air ?? 0);
    if (relic.air) relic.air -= air.size;
    for (const p of here) {
      if (!endure(state, people, p, air.has(p)) || p.due > state.tick || !p.errand) continue;
      if (p.errand.do === 'suit') {
        suitUpThere(rock, p);
        p.errand = null;
      } else if (p.errand.do === 'board') {
        const door = locksOf(rock)[0];
        if (door) getOut(state, rock, relic, p, door.at);
        else p.errand = null;
      }
    }
  }
  for (const p of out) {
    if (!isMoving(p) || p.at.on === 'hull') continue;
    // Inside a station there is air for everybody.
    if (p.at.on === 'space' && !endure(state, people, p, false)) continue;
    if (p.due <= state.tick) outside(state, colony, p, arrivals);
  }
  return arrivals;
}
function add<T>(map: Map<number, T[]>, key: number, item: T) {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}

/** New people come to the exchanges in groups. With too many waiting there, the next group waits until some have left. */
function recruit(state: State, people: People) {
  // Keep the same two group clocks and aggregate waiting room. A group
  // originates at just one exchange. Never move anyone already waiting.
  const count = state.colony!.station;
  people.groups.forEach((tick, line) => {
    if (state.tick < tick) return;
    const station = people.nextExchange ?? line;
    if (people.nextExchange !== undefined) people.nextExchange = (station + 1) % count;
    people.groups[line] = state.tick + nextGroup(state);
    let waiting = 0;
    for (const { at } of people.list) if (at.on === 'exchange' && at.station === station) waiting++;
    const [least, most] = RECRUITS.size;
    const n = Math.min(least + below(state.streams, 'people', most - least + 1), Math.floor(RECRUITS.most * arrivalsPerExchange(count)) - waiting);
    for (let i = 0; i < n; i++) people.list.push(newPerson(state, people.next++, station));
  });
}
function newPerson(state: State, id: number, station: number): Person {
  const { health, happiness, needs } = LIFE.start;
  return {
    id,
    looks: below(state.streams, 'people', 1_000_000),
    owner: null,
    at: { on: 'exchange', station },
    due: state.tick,
    berth: null,
    errand: null,
    doing: { what: 'idle', since: state.tick, until: null },
    needs: Object.fromEntries(NEEDS.map((n) => [n, needs[n] * POINT])) as Record<PersonNeed, number>,
    health: health * POINT,
    happiness: happiness * POINT,
    suit: null,
    tank: TANK,
    mend: 0,
    day: { number: -1, meals: 0, washes: 0, plays: 0 },
  };
}

/** A tick of life. False for somebody who did not live through it. */
function endure(state: State, people: People, p: Person, air: boolean): boolean {
  if (live(p, air)) {
    if (air) refill(p);
    return true;
  }
  const hull = p.at.on === 'hull' ? p.at.hull : (p.berth?.hull ?? null);
  if (p.owner !== null) {
    people.tallies[p.owner].dead++;
    report(state, people, 'personDied', p.owner, hull);
  }
  Object.assign(p, { at: { on: 'dead', tick: state.tick }, owner: null, berth: null, errand: null, suit: null, tank: 0, mend: 0 });
  now(state, p, 'idle');
  return false;
}

/** The next step of somebody on board: through the ship, or out of it. */
function aboardOf(state: State, colony: ColonyState, hull: Hull, p: Walker, people: readonly Walker[], air: boolean, arrivals: Arriving[]) {
  const { errand } = p;
  // The cabin is gone, or it was never on this ship.
  if (p.berth && (p.berth.hull !== hull.id || !partOf(hull, p.berth.part)) && errand?.do !== 'board') {
    p.berth = null;
    if (p.suit === null) p.tank = 0;
  }
  if (!p.berth && errand?.do !== 'leave') {
    const [bed] = freeBeds(state, hull);
    if (bed) p.berth = { hull: hull.id, ...bed };
  }
  if (errand?.do === 'board') return goHome(state, colony, p);
  if (errand?.do === 'back') p.errand = null;
  if (errand?.do === 'leave') {
    if (stationBy(state, hull, 'passenger') !== colony.station) {
      drop(state, p);
      return;
    }
    // Everybody puts on the suit from the own locker first, if they get to it.
    if (p.suit === null && p.tank > 0 && cabinOf(state, hull, p)) {
      const { least } = errand;
      suitUp(state, hull, p);
      p.errand = { do: 'leave', least };
      return;
    }
    // The ship still moves past the lock of the colony.
    if (!calm(hull)) {
      p.due = state.tick + 1;
      return;
    }
    return goOut(state, colony, p, arrivals);
  }
  act(state, hull, p, people, air);
}
/** Outside of a ship, or in the lock of a station. */
function outside(state: State, colony: ColonyState, p: Walker, arrivals: Arriving[]) {
  const { errand } = p;
  switch (errand?.do) {
    case 'board':
      return goHome(state, colony, p);
    case 'leave':
      return goOut(state, colony, p, arrivals);
    case 'back': {
      if (goTo(state, p, { station: errand.station }) === 'there') waitAgain(p, errand.station);
      now(state, p, p.at.on === 'space' ? 'cross' : 'idle');
      return;
    }
  }
  p.errand = null;
  p.due = state.tick + 10;
  now(state, p, 'cross');
  // Their own ship, or another one of its company, takes them back in when it is close and has a bed.
  if (p.owner === null || p.at.on !== 'space') return;
  for (const hull of state.hulls) {
    if (hull.owner !== p.owner || !planOf(hull).cabins.length || !calm(hull) || lockGap(hull, p.at, state, 'passenger') > BOT_RANGE) continue;
    const mine = p.berth?.hull === hull.id && !!partOf(hull, p.berth.part) && carriedIn(hull, undefined, 'passenger')(partOf(hull, p.berth.part)!);
    const [bed] = mine ? [] : freeBeds(state, hull);
    if (!mine && !bed) continue;
    if (bed) p.berth = { hull: hull.id, ...bed };
    p.errand = { do: 'board', from: 'colony', station: 0 };
    return goHome(state, colony, p);
  }
}

/** On the way to the own bed, from outside. */
function goHome(state: State, colony: ColonyState, p: Walker) {
  const { people } = colony;
  const errand = p.errand as Extract<Person['errand'], { do: 'board' }>;
  const hull = p.berth && hullOf(state, p.berth.hull);
  const cabin = hull && partOf(hull, p.berth!.part);
  const inside = p.at.on === 'hull';
  if (hull && cabin && p.at.on === 'depot' && errand.from === 'exchange' && !calm(hull) && stationBy(state, hull, 'passenger') === errand.station) {
    // It is still coming to rest there.
    p.due = state.tick + 1;
    return;
  }
  // Nobody runs after a ship that is leaving.
  const went = hull && cabin && (inside || calm(hull)) ? goTo(state, p, { hull: hull.id, part: cabin.id }, spotIn(cabin, BED_SPOTS[p.berth!.bed])) : 'stuck';
  if (went === 'stuck') {
    if (!inside) p.berth = null;
    p.errand = !inside && errand.from === 'exchange' ? { do: 'back', station: errand.station } : !inside && errand.from === 'colony' && p.at.on === 'depot' ? { do: 'leave', least: null } : null;
    p.due = state.tick + (inside ? 1 : 5);
    now(state, p, inside ? 'idle' : 'cross');
    return;
  }
  now(state, p, p.at.on === 'hull' ? 'walk' : 'cross', p.due);
  if (!inside && p.at.on === 'hull') {
    // The first step aboard is what makes somebody a passenger.
    const { owner } = hull!;
    if (errand.from === 'exchange') {
      people.tallies[owner].boarded++;
      report(state, people, 'boarded', owner, hull!.id);
    } else if (errand.from === 'rescue') {
      people.tallies[owner].rescued++;
      report(state, people, 'rescued', owner, hull!.id);
    }
    p.owner = owner;
  }
  if (went !== 'there') return;
  suitOff(p);
  p.errand = null;
  p.due = state.tick;
  now(state, p, 'rest');
}
/** Out of the ship and into the colony. Whoever stands there has arrived. */
function goOut(state: State, colony: ColonyState, p: Walker, arrivals: Arriving[]) {
  const errand = p.errand as Extract<Person['errand'], { do: 'leave' }>;
  const went = goTo(state, p, { station: colony.station });
  now(state, p, p.at.on === 'hull' ? 'walk' : 'cross', p.due);
  if (went === 'going') return;
  if (went === 'stuck') {
    p.due = state.tick + 10;
    if (p.at.on === 'hull') p.errand = null;
    return;
  }
  now(state, p, 'idle');
  const { people } = colony;
  const seat = p.owner!;
  arrivals.push({
    arrival: { person: p.id, seat, health: p.health, happiness: p.happiness, least: errand.least },
    done: (fare) => {
      const ship = p.berth?.hull ?? null;
      if (fare !== null) {
        const tally = people.tallies[seat];
        const cash = fareOf(fare, p.health, p.happiness);
        tally.delivered++;
        tally.fares += cash;
        tally.health += Math.floor(p.health / POINT);
        tally.happiness += Math.floor(p.happiness / POINT);
        report(state, people, 'delivered', seat, ship, cash);
        Object.assign(p, { at: { on: 'colony' }, owner: null, berth: null, errand: null, suit: null, tank: 0, mend: 0 });
        return;
      }
      const hull = ship === null ? undefined : hullOf(state, ship);
      if (hull && berthedAt(state, hull) === colony.station) {
        report(state, people, 'turnedBack', seat, ship);
        p.errand = { do: 'board', from: 'colony', station: colony.station };
        p.due = state.tick + 5;
        return;
      }
      // Their ship has left. They stay and take what they are offered.
      p.errand = { do: 'leave', least: null };
      p.due = state.tick + ticks(3);
    },
  });
}

/** Two who have nothing to do and nothing to look forward to. Now and then one of them gets hurt. */
function quarrel(state: State, people: People, hull: Hull, aboard: readonly Walker[]) {
  if (state.tick % 10 || aboard.length < 2) return;
  if (state.tick - (people.quarrels[hull.id] ?? -Infinity) < ticks(LIFE.quarrel.wait)) return;
  const idle = aboard.filter((p) => !p.errand && (p.doing.what === 'rest' || p.doing.what === 'chat' || p.doing.what === 'idle'));
  const first = idle.find((p) => !p.needs.recreation);
  if (!first) return;
  const others = idle.filter((p) => p !== first);
  if (!others.length) return;
  const other = others[below(state.streams, 'moods', others.length)];
  people.quarrels[hull.id] = state.tick;
  for (const p of [first, other]) {
    p.due = state.tick + 40;
    p.doing = { what: 'argue', since: state.tick, until: p.due };
  }
  if (roll(state.streams, 'moods') >= LIFE.quarrel.hurts) return;
  other.health = Math.max(POINT, other.health - LIFE.quarrel.harm * POINT);
  notify(state, hull.owner, { code: 'quarrel', urgent: false, ship: hull.id });
}

// --- One line for a whole group ---

function report(state: State, people: People, code: News['code'], seat: number, hull: number | null, cash = 0) {
  const line = (people.news[`${code}.${seat}.${hull}`] ??= { code, seat, hull, n: 0, cash: 0, last: state.tick });
  line.n++;
  line.cash += cash;
  line.last = state.tick;
}
/** Run after settlement so even a last-tick passenger is included before the clock stops. */
export function tellPassengers(state: State, { people, clock }: ColonyState) {
  const deadline = !state.practice && state.tick === clock.ends;
  if (state.tick % 5 && !deadline) return;
  for (const [key, { code, seat, hull, n, cash, last }] of Object.entries(people.news)) {
    if (state.tick - last < ticks(3) && !(deadline && code === 'delivered')) continue;
    delete people.news[key];
    const ship = hull !== null && hullOf(state, hull) ? hull : undefined;
    if (code === 'delivered' && !state.practice) announceDelivery(state, seat, ship, n, cash, last);
    else notify(state, seat, { code, urgent: code === 'personDied', n, ship, ...(code === 'delivered' ? { price: cash } : {}) });
  }
}

/** What is wrong with the people of a match. An empty list means all is well. */
export function personProblems(state: State): string[] {
  const { people, station } = state.colony!;
  const list: string[] = [];
  const beds = new Set<string>();
  let last = 0;
  for (const p of people.list) {
    const say = (what: string) => list.push(`person ${p.id} ${what}`);
    if (p.id <= last || p.id >= people.next) say('has a wrong number');
    last = p.id;
    const { at, berth, owner } = p;
    if (at.on === 'hull' && !hullOf(state, at.hull)) say('is on a hull that is gone');
    if (at.on === 'wreck' && !rockOf(state, at.rock)?.ship) say('is in a wreck that is gone');
    if (at.on === 'exchange' && at.station >= station) say('waits at no exchange');
    if (!isOut(p) && (owner !== null || berth || p.errand || p.suit !== null)) say('belongs to nobody and still has something');
    if (isOut(p) && owner === null) say('is somewhere and belongs to nobody');
    if (berth && at.on !== 'wreck') {
      const key = `${berth.hull}.${berth.part}.${berth.bed}`;
      if (beds.has(key)) say(`shares bed ${key}`);
      beds.add(key);
      // A room can go in the same tick. By the next one they have noticed.
      if (!hullOf(state, berth.hull)) say('lives on a hull that is gone');
    }
    for (const n of [...Object.values(p.needs), p.health, p.happiness]) if (n < 0 || n > FULL || !Number.isInteger(n)) say(`has a need of ${n}`);
    if ((p.suit ?? 0) + p.tank > TANK || p.tank < 0 || (p.suit ?? 0) < 0) say('has too much air in the suit');
  }
  for (const hull of state.hulls) {
    if (hull.air !== undefined && (hull.air < 0 || !Number.isInteger(hull.air))) list.push(`hull ${hull.id} has ${hull.air} air`);
    for (const part of planOf(hull).services) {
      const { users, queue, opened } = part.room!;
      if (users.length !== serviceOf(part).places.length || queue.length > serviceOf(part).queue.length) list.push(`room ${part.id} has too many people`);
      const all = [...users.filter((id) => id !== null), ...queue];
      if (new Set(all).size !== all.length) list.push(`room ${part.id} has somebody twice`);
      if (opened < 0 || opened >= BARREL * 2) list.push(`room ${part.id} has ${opened} of a barrel open`);
    }
  }
  return list;
}
export { DAY, peopleOn };
