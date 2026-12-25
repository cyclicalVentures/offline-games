import {
  CELL,
  MODULES,
  PROJECT,
  RAW,
  bomOf,
  distance,
  flightTime,
  type DepositView,
  type ModuleDef,
  type ModuleId,
  type Motion,
  type OwnModuleView,
  type OwnShipView,
  type Sector,
  type ShipId,
  type View,
} from '../../shared';
import { BATCHES, STEEL, bag, indexOf, pour, total, type Bag } from '../bag';
import { BARE_SIGHT } from '../rules';
import { owing, withDeal } from './deals';
import { searchTimes } from './fog';
import { BASIC, SECTORS, add, partsFor, type Means, type Outlook } from './forecast';
import type { Mind } from './mind';
import { expected } from './rocks';

export interface Fitted {
  id: ModuleId;
  module: OwnModuleView;
  def: ModuleDef;
}
/** One look at the match, worked into the terms a rival plans with. All of it comes from its own view. */
export interface Survey {
  view: View;
  tick: number;
  id: ShipId;
  ship: OwnShipView;
  parts: Fitted[];
  /** Everything on board that can be used, wherever it is. */
  aboard: Bag;
  /** In holds and not promised to a robot. */
  loose: Bag;
  /** Free room in the holds. */
  space: number;
  /** Own goods at the depot that no order or robot has claimed. */
  depot: Bag;
  /** Own goods at the depot in open sell orders. */
  offered: Bag;
  /** Parts that modules on the way still lack. */
  sites: { id: ModuleId; type: OwnModuleView['type']; missing: Bag; work: number }[];
  /** Parts for project modules that have not been started. */
  project: Bag;
  means: Means;
  /** Cells it can see right now. `means.sight` is what it sees once every sensor has energy. */
  sight: number;
  /** Sectors it can work in, by position in `SECTORS`: it has a factory, or all it takes to get one. */
  able: boolean[];
  /** How the ship handles with its present load. */
  motion: Motion;
}

export const reach = (from: { x: number; y: number }, to: { x: number; y: number }) =>
  distance(from.x, from.y, to.x, to.y) / 1000;
/** Where a deposit is now, going by when it was last seen. */
export const placeOf = (deposit: DepositView, tick: number) => ({
  x: deposit.x + (deposit.vx * (tick - deposit.at)) / 10,
  y: deposit.y + (deposit.vy * (tick - deposit.at)) / 10,
});

export function survey(view: View, mind: Mind): Survey | null {
  const own = Object.entries(view.ships).flatMap(([id, ship]): [number, OwnShipView][] =>
    ship.own ? [[Number(id), ship]] : [],
  );
  if (!own.length) return null;
  const size = (ship: OwnShipView) => ship.robots.total * 100 + Object.keys(ship.modules).length;
  const [id, ship] =
    own.find(([id, s]) => id === mind.ship && s.robots.total) ??
    own.reduce((best, next) => (size(next[1]) > size(best[1]) ? next : best));
  const parts = Object.entries(ship.modules).map(([id, module]): Fitted => ({
    id: Number(id),
    module,
    def: MODULES[module.type],
  }));

  const aboard = bag(ship.cargo.stock);
  const project = bag();
  const sites: Survey['sites'] = [];
  const means: Means = {
    hold: 0,
    arms: 0,
    robots: 0,
    output: 0,
    lines: SECTORS.map(() => 0),
    thrust: 0,
    mass: 0,
    sight: BARE_SIGHT / CELL,
  };
  let { sight } = means;
  for (const { id, module, def } of parts) {
    // What a gun has loaded stays there.
    if (module.input && !def.weapon) pour(aboard, bag(module.input));
    if (module.output && !def.hold) pour(aboard, bag(module.output));
    if (!module.built) {
      if (module.status !== 'removing')
        sites.push({
          id,
          type: module.type,
          missing: bag(module.site?.missing),
          work: def.work * (1 - (module.site?.progress ?? 0) / 100),
        });
      continue;
    }
    means.mass += def.mass;
    if (module.status === 'broken') continue;
    if (def.sight && module.on && module.energy?.stored) sight = Math.max(sight, def.sight / CELL);
    const { factory } = module;
    if (factory?.good && factory.progress && (module.status === 'working' || module.status === 'noEnergy'))
      aboard[indexOf[factory.good]] += BATCHES[indexOf[factory.good]]!.output * def.factory!.scale;
    add(means, module.type);
    means.mass -= def.mass + 4;
  }
  means.robots = ship.robots.total;
  for (const worker of Object.values(ship.workers))
    if (worker.carrying && 'good' in worker.carrying)
      aboard[indexOf[worker.carrying.good]] += worker.carrying.n;
  for (const type of PROJECT)
    if (!parts.some((p) => p.module.type === type)) pour(project, bag(bomOf(type, view.project)));

  const loose = bag(ship.cargo.stock);
  pour(loose, bag(ship.cargo.held), -1);
  const depot = bag(view.me.depot.stock);
  pour(depot, bag(view.me.depot.held), -1);
  const offered = bag();
  for (const { side, state, good, qty, filled } of Object.values(view.me.orders))
    if (side === 'sell' && (state === 'open' || state === 'waiting')) offered[indexOf[good]] += qty - filled;
  return {
    view,
    tick: view.tick,
    id,
    ship,
    parts,
    aboard,
    loose,
    space: ship.cargo.capacity - total(bag(ship.cargo.stock)) - ship.cargo.incoming,
    depot,
    offered,
    sites,
    project,
    means,
    sight,
    able: sectorsFor(
      means,
      sites,
      aboard.map((n, g) => n + depot[g]),
    ),
    motion: ship.motion.speed ? ship.motion : CREEP,
  };
}

/** Steel for the walkway that project modules usually need. */
const WALKWAY = 3;
/** Parts for everything the project still lacks. */
export function billOf({ project }: Pick<Survey, 'project'>): Bag {
  const bill = [...project];
  if (total(project)) bill[STEEL] += WALKWAY;
  return bill;
}

const sectorOf = (good: number) => SECTORS.indexOf(BATCHES[good]!.sector as Sector);
/** Sectors with a factory, and those that will have one as soon as robots get round to it. */
function sectorsFor(means: Means, sites: Survey['sites'], have: Bag): boolean[] {
  const able = SECTORS.map(
    (sector, i) =>
      means.lines[i] > 0 ||
      sites.some(({ type, missing }) => MODULES[type].factory?.sector === sector && !total(missing)),
  );
  const left = [...have];
  for (let i = 0; i < SECTORS.length; i++) {
    if (able[i]) continue;
    const parts = partsFor(BASIC[SECTORS[i]]);
    if (!parts.every((n, g) => n <= Math.max(0, left[g]) || (BATCHES[g] && able[sectorOf(g)]))) continue;
    pour(left, parts, -1);
    able[i] = true;
    // This one may make what an earlier one lacks.
    i = -1;
  }
  return able;
}
/** True for ore and for goods from a sector it can work in. */
export const canMake = (s: Pick<Survey, 'able'>, good: number) => !BATCHES[good] || s.able[sectorOf(good)];

/** What it counts on while its thrusters are out of energy. */
const CREEP: Motion = { speed: 300, accel: 60, brake: 40, turn: 1000 };
/** Seconds to fly this many cells and stop there. */
export const flight = (s: Survey, cells: number) => (cells < 3 ? 0 : flightTime(s.motion, cells * CELL, 0)!);
/** Seconds until its arms could reach a deposit. Infinity when that drifts away too fast. */
export function toRock(s: Survey, deposit: DepositView): number {
  const { x, y } = placeOf(deposit, s.tick);
  const far = distance(s.ship.x, s.ship.y, x, y);
  // It stops beside the rock, not on top of it.
  const way = Math.max(0, far - s.ship.radius - deposit.radius) / Math.max(1, far);
  return flightTime(s.motion, (x - s.ship.x) * way, (y - s.ship.y) * way, deposit.vx, deposit.vy) ?? Infinity;
}

/** The forecast's view of the match: own means, own goods and the ore it knows about. */
export function outlookOf(s: Survey, mind: Mind): Outlook {
  const { view } = s;
  const ore: Outlook['ore'] = RAW.map(() => []);
  for (const deposit of Object.values(view.deposits)) {
    const travel = toRock(s, deposit);
    // A drifting rock counts only while there is time to work it.
    if (deposit.leaves !== null && s.tick + (travel + 20) * 10 > deposit.leaves) continue;
    const lies = expected(view, mind, deposit, travel);
    ore.forEach((sites, g) => {
      if (lies[g]) sites.push({ units: lies[g], travel: Math.max(6, travel) });
    });
  }
  // What it has not found yet should turn up after a search.
  const search = searchTimes(view, s.means.sight, s.motion.speed / CELL);
  ore.forEach((sites, g) => {
    sites.sort((a, b) => a.travel - b.travel);
    sites.splice(6);
    sites.push({ units: g === RAW.length - 1 ? 16 : 400, travel: search[g] });
  });
  return {
    means: s.means,
    stock: s.aboard,
    project: withDeal(billOf(s), owing(s, mind.deal)),
    sites: s.sites,
    ore,
    trip: tripOf(mind),
    supply: total(s.depot) ? { in: flight(s, reach(s.ship, view.map.depot)) + 40, goods: s.depot } : null,
  };
}

/** Watches its robots, to learn how long a load takes on this ship. */
export function watchCrew(s: Survey, mind: Mind) {
  const { crew } = mind;
  const hands: number[] = [];
  for (const [id, worker] of Object.entries(s.ship.workers)) {
    const full = !!worker.carrying;
    if (worker.task && worker.step !== 'working') crew.seconds++;
    if (full) hands.push(Number(id));
    else if (crew.hands.includes(Number(id))) crew.loads++;
  }
  crew.hands = hands;
  if (crew.seconds > 600) {
    crew.seconds = Math.round(crew.seconds / 2);
    crew.loads = Math.round(crew.loads / 2);
  }
}
/** Measured robot seconds for one load. */
export const tripOf = ({ crew }: Mind) => Math.max(2.5, Math.min(12, crew.seconds / Math.max(1, crew.loads)));
