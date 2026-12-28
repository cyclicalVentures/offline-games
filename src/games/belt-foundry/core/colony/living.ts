import { BED_SPOTS, DAY, FULL, LIFE, LOCKER_SPOTS, NEEDS, PER_MINUTE, POINT, VITAL, spotIn, ticks, type PersonNeed } from '../../shared';
import { claimsFor, freeIn } from '../claims';
import { hullOf, partOf, planOf, sound, working } from '../hull';
import { ACROSS, goTo, halt, timeTo } from '../moves';
import { take } from '../store';
import { recordGoods } from '../throughput';
import type { Hull, Part, Spot, State } from '../state';
import { FOOD, WATER, now, type Walker } from './folk';
import { ACTS, GIVES, REMEDY, choose, comeIn, leave, serviceOf, stocked, useUp, waitAt, type Visit } from './rooms';
import type { Errand, Person } from './state';

/** What one tick of life takes and gives. Returns false when that was the end of it. */
export function live(p: Person, air: boolean): boolean {
  const { needs } = p;
  if (air) needs.oxygen = Math.min(FULL, needs.oxygen + LIFE.breath * PER_MINUTE);
  else if (p.suit) p.suit--;
  else needs.oxygen = Math.max(0, needs.oxygen - LIFE.drain.oxygen * PER_MINUTE);
  for (const need of SLOW) needs[need] = Math.max(0, needs[need] - LIFE.drain[need] * PER_MINUTE);
  let harm = 0;
  for (const need of VITAL) if (!needs[need]) harm += LIFE.harm[need];
  if (harm) p.health = Math.max(0, p.health - harm * PER_MINUTE);
  else if (p.mend > 0 && p.health < FULL) {
    const n = Math.min(p.mend, LIFE.heal.rate * PER_MINUTE, FULL - p.health);
    p.mend -= n;
    p.health += n;
  }
  let low = 0;
  for (const need of NEEDS) if (needs[need] < LIFE.mood.low * POINT) low++;
  const mood = low ? -LIFE.mood.lacking * low : LIFE.mood.content;
  p.happiness = Math.max(0, Math.min(FULL, p.happiness + mood * PER_MINUTE));
  return p.health > 0;
}
const SLOW: readonly PersonNeed[] = NEEDS.filter((n) => n !== 'oxygen');
/** Ticks of air that a full suit has, and how much a tick beside a working air supply puts back. */
export const TANK = ticks(LIFE.suit);
const REFILL = 3;
const SUIT_UP = ticks(1.5);

const here = (hull: Hull, part: Part): Spot => ({ hull: hull.id, part: part.id });
/** The cabin where somebody lives, if it is on this hull and there is a way to it inside. */
export function cabinOf(state: State, hull: Hull, p: Walker): Part | null {
  if (p.berth?.hull !== hull.id) return null;
  const part = partOf(hull, p.berth.part);
  return part && timeTo(state, p.at, here(hull, part), 'passenger') < ACROSS ? part : null;
}
const points = (n: number) => n * POINT;
const wants = (p: Person, need: Exclude<PersonNeed, 'oxygen'>) => p.needs[need] < points(LIFE.seek[need]);

/**
 * What somebody aboard does next. `air` says whether there is some to breathe. Called whenever a step is over, and at once
 * when the air fails.
 */
export function act(state: State, hull: Hull, p: Walker, people: readonly Walker[], air: boolean) {
  const { errand } = p;
  if (!errand) return decide(state, hull, p, people, air);
  switch (errand.do) {
    case 'visit':
      return visit(state, hull, p, errand, people);
    case 'snack':
      return snack(state, hull, p, errand);
    case 'suit':
      return suitUp(state, hull, p);
    case 'rest':
      return rest(state, hull, p, people, air);
  }
}
/** They drop everything when the air fails, but only if they can do something about it. */
export const alarmed = (state: State, hull: Hull, p: Walker) =>
  p.suit === null && p.tank > 0 && p.errand?.do !== 'suit' && p.errand?.do !== 'leave' && p.errand?.do !== 'board' && !!cabinOf(state, hull, p);

/** What they did today. A new day begins for everybody at once, and what is finished in it counts for it. */
function today(state: State, p: Person): Person['day'] {
  const number = Math.floor(state.tick / DAY);
  if (p.day.number !== number) p.day = { number, meals: 0, washes: 0, plays: 0 };
  return p.day;
}
function decide(state: State, hull: Hull, p: Walker, people: readonly Walker[], air: boolean) {
  if (!air && alarmed(state, hull, p)) return begin(state, hull, p, people, air, { do: 'suit' });
  // Nobody eats or plays with a suit on. It goes back to its locker once the air is good again.
  if (air && p.suit === null) {
    const mealtime = state.tick % DAY < ticks(LIFE.wave) && !today(state, p).meals && p.needs.hunger < points(92);
    if (mealtime || wants(p, 'hunger') || wants(p, 'thirst')) {
      const room = choose(state, hull, p, 'meal', people);
      if (room) return go(state, hull, p, people, room.part);
      // With a cafeteria aboard they wait for a turn there, unless they are really hungry.
      const urgent = wants(p, 'hunger') || wants(p, 'thirst');
      const table = !urgent && planOf(hull).services.some((part) => serviceOf(part).kind === 'meal' && working(part) && timeTo(state, p.at, here(hull, part), 'passenger') < ACROSS);
      const food = p.needs.hunger <= p.needs.thirst || mealtime;
      // Water alone still helps who is thirsty, and food who is hungry.
      const from = table
        ? null
        : larder(state, hull, p, food ? FOOD : WATER) ?? (wants(p, food ? 'thirst' : 'hunger') ? larder(state, hull, p, food ? WATER : FOOD) : null);
      if (from) return begin(state, hull, p, people, air, { do: 'snack', ...from, got: null });
    }
    if (wants(p, 'hygiene')) {
      const room = choose(state, hull, p, 'wash', people);
      if (room) return go(state, hull, p, people, room.part);
    }
    if (wants(p, 'recreation') && today(state, p).plays < LIFE.plays) {
      const room = choose(state, hull, p, 'play', people);
      if (room) return go(state, hull, p, people, room.part);
    }
  }
  begin(state, hull, p, people, air, { do: 'rest' });
}
function begin(state: State, hull: Hull, p: Walker, people: readonly Walker[], air: boolean, errand: Errand) {
  p.errand = errand;
  act(state, hull, p, people, air);
}
const go = (state: State, hull: Hull, p: Walker, people: readonly Walker[], part: Part) =>
  begin(state, hull, p, people, true, { do: 'visit', part: part.id, step: 'way', spot: 0, since: state.tick });

/** Walks towards a spot. True once somebody stands there. Gives up when there is no way. */
function walkTo(state: State, hull: Hull, p: Walker, part: Part, spot: { x: number; y: number }): boolean {
  const went = goTo(state, p, here(hull, part), spotIn(part, spot));
  if (went === 'going') now(state, p, p.at.on === 'hull' ? 'walk' : 'cross', p.due);
  if (went === 'stuck') {
    p.errand = null;
    now(state, p, 'idle');
    p.due = state.tick + 10;
  }
  return went === 'there';
}

/** In or near a room: into the queue, to a place, and through with it. */
function visit(state: State, hull: Hull, p: Walker, errand: Visit, people: readonly Walker[]) {
  const part = partOf(hull, errand.part);
  if (!part?.room || !part.on || !sound(part)) return again(state, p);
  const service = serviceOf(part);
  const { room } = part;
  if (errand.step === 'way') {
    const free = room.queue.length ? -1 : room.users.indexOf(null);
    const spot = free >= 0 ? service.places[free] : service.queue[Math.min(room.queue.length, service.queue.length - 1)];
    if (!walkTo(state, hull, p, part, spot)) return;
    // Everything is taken by now.
    if (!comeIn(state, part, p, errand)) return again(state, p, 20);
  }
  if (errand.step === 'queue') {
    if (!walkTo(state, hull, p, part, service.queue[errand.spot])) return;
    now(state, p, 'queue');
    p.due = state.tick + 10;
    // Now and then they look around whether waiting here still makes sense.
    if ((state.tick - errand.since) % 30 >= 10) return;
    if (service.kind !== 'meal' && (wants(p, 'hunger') || wants(p, 'thirst')) && (choose(state, hull, p, 'meal', people) || larder(state, hull, p, FOOD) || larder(state, hull, p, WATER)))
      return again(state, p);
    const other = choose(state, hull, p, service.kind, people, part);
    if (other && other.time + ticks(LIFE.switch) < waitAt(state, part, people, errand.spot)) go(state, hull, p, people, other.part);
    return;
  }
  const act = ACTS[service.kind];
  if (p.doing.what === act && p.doing.until !== null) {
    if (state.tick < p.doing.until) {
      p.due = p.doing.until;
      return;
    }
    for (const need of GIVES[service.kind]) p.needs[need] = Math.min(FULL, p.needs[need] + points(LIFE.visit[need]));
    today(state, p)[service.kind === 'meal' ? 'meals' : service.kind === 'wash' ? 'washes' : 'plays']++;
    room.users[errand.spot] = null;
    return again(state, p);
  }
  if (!walkTo(state, hull, p, part, service.places[errand.spot])) return;
  if (!stocked(part, service.uses)) {
    // Bots may bring some any moment.
    now(state, p, 'queue');
    p.due = state.tick + 5;
    if (state.tick - p.doing.since < ticks(LIFE.patience)) return;
    p.shun = { part: part.id, until: state.tick + ticks(LIFE.patience) };
    room.users[errand.spot] = null;
    return again(state, p);
  }
  useUp(state, hull, part, service.uses);
  if (service.kind === 'meal' && p.health < FULL && p.mend <= 0 && stocked(part, LIFE.heal.extra)) {
    useUp(state, hull, part, LIFE.heal.extra);
    p.mend = points(REMEDY);
  }
  p.due = state.tick + ticks(service.seconds);
  p.doing = { what: act, since: state.tick, until: p.due };
}
function again(state: State, p: Walker, wait = 0) {
  p.errand = null;
  now(state, p, 'idle');
  p.due = state.tick + wait;
}

/** A storage room with some of a good that no bot has been promised, and a way to it inside. */
function larder(state: State, hull: Hull, p: Walker, good: number): { part: number; good: number } | null {
  const claims = claimsFor(state, state.corps[hull.owner]);
  let best: Part | null = null,
    least: number = ACROSS;
  for (const part of planOf(hull).stores) {
    if (!sound(part) || freeIn(claims, part, good) <= 0) continue;
    const time = timeTo(state, p.at, here(hull, part), 'passenger');
    if (time < least) {
      least = time;
      best = part;
    }
  }
  return best && { part: best.id, good };
}
function snack(state: State, hull: Hull, p: Walker, errand: Extract<Errand, { do: 'snack' }>) {
  const part = partOf(hull, errand.part);
  const { got } = errand;
  if (got) {
    if (p.doing.until !== null && state.tick < p.doing.until) {
      p.due = p.doing.until;
      return;
    }
    const { food, water } = SERVING;
    p.needs.hunger = Math.min(FULL, p.needs.hunger + Math.floor((points(LIFE.visit.hunger) * got.food) / food));
    p.needs.thirst = Math.min(FULL, p.needs.thirst + Math.floor((points(LIFE.visit.thirst) * got.water) / water));
    if (got.food) today(state, p).meals++;
    return again(state, p);
  }
  if (!part?.store) return again(state, p);
  const { w, h } = { w: 0.5, h: 0.5 };
  if (!walkTo(state, hull, p, part, { x: w, y: h })) return;
  const claims = claimsFor(state, state.corps[hull.owner]);
  const some = (good: number, n: number) => {
    const taken = take(part, good, Math.min(n, freeIn(claims, part, good)));
    state.ledger.consumed[good] += taken;
    recordGoods(state, hull, 'used', good, taken);
    return taken;
  };
  // Who only came for a drink leaves the food where it is.
  const has = { food: errand.good === FOOD ? some(FOOD, SERVING.food) : 0, water: some(WATER, SERVING.water) };
  if (!has.food && !has.water) return again(state, p, 10);
  errand.got = has;
  p.due = state.tick + ticks(errand.good === FOOD ? 20 : 8);
  p.doing = { what: 'eat', since: state.tick, until: p.due };
}
/** The same as at the counter of a cafeteria. */
const SERVING = { food: 2, water: 1 };

/** To the locker at the own bed, and into the suit. */
export function suitUp(state: State, hull: Hull, p: Walker) {
  const cabin = cabinOf(state, hull, p);
  if (!cabin || p.suit !== null) return again(state, p);
  if (p.doing.what === 'suitUp' && p.doing.until !== null) {
    if (state.tick < p.doing.until) {
      p.due = p.doing.until;
      return;
    }
    p.suit = p.tank;
    p.tank = 0;
    return again(state, p);
  }
  if (!walkTo(state, hull, p, cabin, LOCKER_SPOTS[p.berth!.bed])) return;
  p.due = state.tick + SUIT_UP;
  p.doing = { what: 'suitUp', since: state.tick, until: p.due };
}
/** The suit goes back into the locker with the air that is left in it. */
export function suitOff(p: Person) {
  if (p.suit === null) return;
  p.tank = p.suit;
  p.suit = null;
}
export function refill(p: Person) {
  if (p.berth && p.suit === null && p.tank < TANK) p.tank = Math.min(TANK, p.tank + REFILL);
}

/** Home to the own bed. Without one they stay where they are. Two who are there together talk. */
function rest(state: State, hull: Hull, p: Walker, people: readonly Walker[], air: boolean) {
  const cabin = cabinOf(state, hull, p);
  if (cabin && !walkTo(state, hull, p, cabin, BED_SPOTS[p.berth!.bed])) return;
  p.errand = null;
  if (cabin && air) suitOff(p);
  // Two tenths apart, so that not everybody looks for a room in the same tick.
  p.due = state.tick + 16 + (p.id % 5) * 2;
  if (p.doing.what === 'argue' && p.doing.until !== null && p.doing.until > state.tick) return;
  const mate = cabin && people.some((o) => o !== p && o.berth?.hull === hull.id && o.berth.part === cabin.id && (o.doing.what === 'rest' || o.doing.what === 'chat'));
  now(state, p, mate ? 'chat' : cabin ? 'rest' : 'idle');
}
/** Stops at once, to do something more important. */
export function drop(state: State, p: Walker) {
  leave(state, p);
  now(state, p, 'idle');
}
export const hullUnder = (state: State, p: Person) => (p.at.on === 'hull' ? hullOf(state, p.at.hull) : undefined);
export { halt };
