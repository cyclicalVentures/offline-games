import {
  BARREL,
  CELL,
  LIFE,
  NEEDS,
  POINT,
  SHOWN_WAITING,
  TICK_RATE,
  wantedBy,
  type ColonyReport,
  type ColonyView,
  type Complaint,
  type LifeView,
  type LivingView,
  type PersonPlace,
  type PersonView,
  type StrangerView,
} from '../../shared';
import { toStock } from '../bag';
import { defOf, planOf } from '../hull';
import { rockOf } from '../rocks';
import { stored } from '../store';
import type { Hull, Part, State } from '../state';
import { madeFor, makesAir, roomForAir } from './air';
import { freeBeds } from './boarding';
import { FOOD, WATER, isOut, peopleOn } from './folk';
import { waitAt } from './rooms';
import type { ColonyState, Person } from './state';
import { dealingsOf, townView } from './town';

const whole = (n: number) => Math.ceil(n / POINT);

function placeOf(state: State, { at }: Person): PersonPlace {
  switch (at.on) {
    case 'hull':
      return { ship: at.hull, path: at.path, start: at.start };
    case 'space':
      return { from: at.from, to: at.to, start: at.start, end: at.end };
    case 'wreck': {
      // World units in the frame of the wreck, like its pivot.
      const { dx = 0, dy = 0 } = rockOf(state, at.rock)?.ship ?? {};
      return { rock: at.rock, at: { x: (at.x - dx + 0.5) * CELL, y: (at.y - dy + 0.5) * CELL } };
    }
    default:
      return 'depot';
  }
}
const stateOf = ({ at, errand }: Person): PersonView['state'] =>
  errand?.do === 'leave' || errand?.do === 'back' ? 'leaving' : at.on === 'hull' ? 'aboard' : errand?.do === 'board' && at.on !== 'wreck' ? 'boarding' : at.on === 'depot' ? 'leaving' : 'stranded';
const roomOf = ({ errand }: Person) =>
  errand?.do === 'visit' && errand.step !== 'way' ? { module: errand.part, spot: errand.spot } : errand?.do === 'snack' && errand.got ? { module: errand.part, spot: 0 } : undefined;

/** The worst that somebody would say right now. */
function complaint({ needs, health }: Person): Complaint | undefined {
  const [oxygen, hunger, thirst, hygiene, recreation] = NEEDS.map((n) => needs[n] / POINT);
  if (oxygen < 80) return 'choking';
  if (hunger < 5) return 'starving';
  if (thirst < 5) return 'parched';
  if (hygiene < 5) return 'filthy';
  if (recreation < 5) return 'bored';
  const { low } = LIFE.mood;
  if (hunger < low) return 'hungry';
  if (thirst < low) return 'thirsty';
  if (hygiene < low) return 'dirty';
  return health < 50 * POINT ? 'hurt' : undefined;
}
function personView(state: State, p: Person): PersonView {
  const at = roomOf(p);
  const says = complaint(p);
  const [oxygen, hunger, thirst, hygiene, recreation] = NEEDS.map((n) => whole(p.needs[n]));
  return {
    looks: p.looks,
    ship: p.at.on === 'hull' ? p.at.hull : (p.berth?.hull ?? null),
    berth: p.berth && p.at.on !== 'wreck' ? { ship: p.berth.hull, module: p.berth.part, bed: p.berth.bed } : null,
    place: placeOf(state, p),
    state: stateOf(p),
    doing: p.doing.what,
    ...(at && { at }),
    since: p.doing.since,
    until: p.doing.until,
    needs: [oxygen, hunger, thirst, hygiene, recreation],
    health: whole(p.health),
    happiness: whole(p.happiness),
    ...(p.suit !== null && { suit: state.tick + p.suit }),
    ...(says && { says }),
  };
}
/** Whether a seat sees what is going on at a place, or on a ship. */
export interface Sight {
  sees: (x: number, y: number) => boolean;
  ships: ReadonlySet<number>;
  rocks: ReadonlySet<number>;
}

/** What one seat may know of the colony and of everybody who is no bot. */
export function colonyView(state: State, seat: number, { clock, people, station, town }: ColonyState, sight: Sight): ColonyView {
  const colony = { clock, people, station, town };
  const now = townView(state, colony);
  const own: ColonyView['people'] = {};
  const strangers: ColonyView['strangers'] = {};
  for (const p of people.list) {
    if (!isOut(p)) continue;
    if (p.owner === seat) {
      own[p.id] = personView(state, p);
      continue;
    }
    const { at } = p;
    if (at.on === 'depot' || (at.on === 'hull' ? !sight.ships.has(at.hull) : at.on === 'wreck' ? !sight.rocks.has(at.rock) : at.on !== 'space' || !sight.sees(at.x, at.y))) continue;
    const spot = roomOf(p);
    const view: StrangerView = { looks: p.looks, owner: p.owner, place: placeOf(state, p), doing: p.doing.what };
    if (spot) view.at = spot;
    if (p.suit !== null) view.suit = true;
    strangers[p.id] = view;
  }
  return {
    clock: { ends: clock.ends, minutes: clock.minutes, extended: clock.extended.length },
    station,
    town: { ...now, brought: Object.fromEntries(Object.entries(now.brought).filter(([one]) => !state.corps[Number(one)].raider)) },
    waiting: state.world.stations.map((_, i) => {
      const there = people.list.filter((p) => p.at.on === 'exchange' && p.at.station === i);
      return { count: there.length, looks: there.slice(0, SHOWN_WAITING).map((p) => p.looks) };
    }),
    people: own,
    strangers,
  };
}

/** Units of a good that people of a ship can use: in the storage rooms and at the counters. */
function having(hull: Hull, good: number): number {
  let n = 0;
  const { stores, services, airs } = planOf(hull);
  for (const part of stores) n += stored(part, good);
  for (const part of [...services, ...airs]) n += part.input?.[good] ?? 0;
  return n;
}
/** What a person uses in a minute, with a meal, a drink and a wash each day of two minutes. */
const FOOD_EACH = 1;
const DRINK_EACH = 0.75;
/** Only for a ship with a cabin, or with somebody on board. */
export function lifeOf(state: State, hull: Hull): LifeView | null {
  if (!state.colony) return null;
  const { cabins, airs } = planOf(hull);
  const here = peopleOn(state, hull);
  if (!cabins.length && !here.length) return null;
  const berths = cabins.reduce((n, part) => n + defOf(part).berths!, 0);
  const mean = (key: 'health' | 'happiness') => (here.length ? Math.round(here.reduce((n, p) => n + p[key], 0) / here.length / POINT) : null);
  const air = airs.reduce((n, part) => n + (makesAir(part) ? defOf(part).air!.people : 0), 0);
  // The better generators run first, so that is how the water is reckoned.
  let left = here.length;
  let breath = 0;
  for (const part of [...airs].sort((a, b) => defOf(a).air!.water - defOf(b).air!.water)) {
    const n = makesAir(part) ? Math.min(left, defOf(part).air!.people) : 0;
    left -= n;
    breath += n * defOf(part).air!.water;
  }
  const lasts = (good: number, each: number) => (each > 0 ? Math.floor(having(hull, good) / each) : null);
  return {
    berths,
    taken: state.colony.people.list.reduce((n, p) => n + (p.berth?.hull === hull.id && p.at.on !== 'wreck' ? 1 : 0), 0),
    people: here.length,
    health: mean('health'),
    happiness: mean('happiness'),
    air: { people: air, reserve: here.length ? Math.floor((hull.air ?? 0) / here.length / TICK_RATE) : Math.floor((hull.air ?? 0) / Math.max(1, madeFor(hull)) / TICK_RATE), capacity: Math.floor(roomForAir(hull) / Math.max(1, here.length || madeFor(hull)) / TICK_RATE) },
    food: lasts(FOOD, here.length * FOOD_EACH),
    water: lasts(WATER, here.length * DRINK_EACH + breath),
    free: freeBeds(state, hull).length,
  };
}
/** What goes on in a room for people. */
export function livingOf(state: State, hull: Hull, part: Part): LivingView | null {
  if (!state.colony) return null;
  const { service, air, farm, berths, bins } = defOf(part);
  if (berths) {
    const beds: (number | null)[] = Array(berths).fill(null);
    for (const { id, berth, at } of state.colony.people.list) if (berth?.hull === hull.id && berth.part === part.id && at.on !== 'wreck') beds[berth.bed] = id;
    return { beds };
  }
  if (!part.room || !(service || air || farm)) return null;
  const view: LivingView = {};
  if (service) {
    view.users = [...part.room.users];
    view.queue = [...part.room.queue];
    view.wait = Math.ceil(waitAt(state, part, peopleOn(state, hull)) / TICK_RATE);
  }
  // Steps of a tenth, so that it does not change with every tick.
  if (bins?.water) view.opened = Math.ceil((part.room.opened * 10) / BARREL) / 10;
  if (air) view.making = part.room.making ?? 0;
  return view;
}

/** For everybody, once the time is up. */
export function colonyReport(state: State, colony: ColonyState): ColonyReport {
  const { clock, people } = colony;
  const town = townView(state, colony);
  return {
    minutes: clock.minutes,
    extended: clock.extended.length,
    population: town.population,
    wanted: Math.floor(wantedBy(state.tick)),
    dead: people.tallies.reduce((n, t) => n + t.dead, 0),
    cash: town.cash,
    companies: Object.fromEntries(
      people.tallies.flatMap((tally, seat) => {
        if (state.corps[seat].raider) return [];
        const { sold, earned, bought, paid } = dealingsOf(state, colony, seat);
        return [[seat, { ...tally, sold: toStock(sold), earned, bought: toStock(bought), paid }]];
      }),
    ),
  };
}
