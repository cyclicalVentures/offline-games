import {
  BOT_RANGE, CELL, TICK_RATE, TURN, cosine, distance, exchanges, goodsIn, headingTo, isRaw, sine,
  type AutomationEndpoint, type AutomationPlan, type AutomationStatus, type Command, type RejectCode,
} from '../shared';
import { indexOf, type Bag } from './bag';
import { buildAllocations } from './build-order';
import { atStation, type Place } from './building';
import { construction } from './construction';
import { claimsFor, neighbours, stationBy, unloadStores, type Claims } from './claims';
import { availableCargo } from './delivery';
import { cargoOf, hullOf, hullsOf, planOf, working } from './hull';
import { freeSpace } from './market';
import { Materials } from './materials';
import { calm, lockGap } from './moves';
import { grounded, movementOrder } from './orders';
import { portsOf } from './ports';
import { stopTransfer } from './purchases';
import { replaying52 } from './transfer-history';
import { isStill } from './refit';
import { replaying59 } from './salvage';
import { oreIn, rockOf } from './rocks';
import { crewOf, inFight } from './staff';
import type { AutomationJob, Find, Hull, State } from './state';
import { accepts, opens, roomFor } from './store';
import { together } from './worksite';

type Plan = Exclude<AutomationPlan, { kind: 'industry' }>;
type Leg = 'mine' | 'from' | 'to';
type Order = Extract<Command, { type: 'move' | 'mine' | 'visitDepot' | 'transfer' | 'pickup' | 'unload' }>;

/** Only references to real flight orders and transfers. Cargo, reservation and
 * bot state stay on the existing hulls and company accounts. */
export interface MovementState {
  leg?: Leg;
  rock?: number;
  gathering?: true;
  /** Hold the drills as well as the helm during a pickup. */
  waitingPickup?: true;
  returning?: true;
  /** A route may not ship the operator's pre-existing hold to its destination. */
  keep?: number;
  transfer?: number;
  moved?: number;
  since?: number;
  retry?: number;
  blocked?: AutomationStatus;
  pause?: 'manualRoute' | 'threat';
  /** Rocks the pilot could not work, for a job that may pick any other. */
  avoid?: { rock: number; until: number }[];
}

function regionOf(state: State, hull: Hull, id: number) {
  if (id === 0) return state.world.zones[hull.owner];
  const mark = state.startingMap?.regions[id - 1];
  return mark && { x: mark.x, y: mark.y, radius: 150 * CELL };
}

function peer(state: State, hull: Hull, endpoint: AutomationEndpoint) {
  const other = 'ship' in endpoint && hullOf(state, endpoint.ship);
  return other && other !== hull && other.owner === hull.owner ? other : undefined;
}

export function validateMovement(state: State, hull: Hull, plan: Plan): RejectCode | null {
  const valid = (p: AutomationEndpoint) => 'station' in p
    ? Number.isInteger(p.station) && p.station >= 0 && p.station < exchanges(state.world)
    : !!peer(state, hull, p);
  if (plan.to == null ? plan.kind !== 'mine' : !valid(plan.to)) return 'noTarget';
  if (plan.kind === 'mine') {
    if (!isRaw(plan.ore) || (plan.region !== null && !regionOf(state, hull, plan.region))) return 'noTarget';
  } else {
    if (!valid(plan.from)) return 'noTarget';
    if ('station' in plan.from ? 'station' in plan.to && plan.from.station === plan.to.station
      : 'ship' in plan.to && plan.from.ship === plan.to.ship) return 'nothingToDo';
    if (!goodsIn(state.mode).includes(plan.good)) return 'notInMode';
    if (!Number.isInteger(plan.minStock) || !Number.isInteger(plan.minCargo) ||
        plan.minStock < 0 || plan.minCargo < 1 || plan.minStock > 100000 || plan.minCargo > 100000) return 'malformed';
  }
  return null;
}

/** Use the corporation's sensor record. A stale mark is never tested against
 * the current world, even if the real rock has drifted or been mined away. */
function deposit(state: State, hull: Hull, plan: Extract<Plan, { kind: 'mine' }>, m?: MovementState) {
  const area = plan.region === null ? null : regionOf(state, hull, plan.region);
  if (area === undefined) return;
  const g = indexOf[plan.ore];
  let best: Find | undefined, least = Infinity;
  for (const f of state.corps[hull.owner].finds) {
    if (f.kind === 'wreck' && (replaying59() || !f.live)) continue;
    if (!f.ores.includes(g) || (area && distance(area.x, area.y, f.x, f.y) > area.radius)) continue;
    if (m?.avoid?.some(a => a.rock === f.rock && state.tick < a.until)) continue;
    if (f.live) {
      const rock = rockOf(state, f.rock);
      if (!rock || rock.ship || !oreIn(rock)[g]) continue;
    }
    if (f.rock === m?.rock) return f;
    const far = distance(hull.x, hull.y, f.x, f.y);
    if (far < least || (far === least && best && f.rock < best.rock)) {
      least = far;
      best = f;
    }
  }
  return best;
}

/** Pick a berth beside a friendly ship using charted obstacles and the two
 * hulls' real ports. The ordinary pilot still has to get there. */
function berth(state: State, hull: Hull, other: Hull): Order | undefined {
  const corp = state.corps[hull.owner];
  const solid = [...state.world.stations, ...corp.finds, ...corp.contacts.filter(c => c.live),
    ...hullsOf(state, hull.owner).filter(h => h !== hull && h !== other).map(h => ({ x: h.x, y: h.y, radius: planOf(h).radius }))];
  const radius = planOf(hull).radius + 3 * CELL, out = planOf(other).radius + radius;
  const [door] = portsOf(hull, state);
  if (!door) return;
  const offset = headingTo(door.at.x - hull.x, door.at.y - hull.y) - hull.heading;
  const arm = distance(door.at.x, door.at.y, hull.x, hull.y);
  const start = headingTo(hull.x - other.x, hull.y - other.y);
  for (let i = 0; i < 16; i++) {
    const angle = start + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * TURN / 16;
    const dx = cosine(angle), dy = sine(angle);
    const x = Math.round(other.x + dx * out), y = Math.round(other.y + dy * out);
    if (distance(x, y, 0, 0) > (state.world.reach ?? state.world.radius) ||
        solid.some(s => distance(x, y, s.x, s.y) <= s.radius + radius) ||
        lockGap(other, { x: x - arm * dx, y: y - arm * dy }, state) > BOT_RANGE - CELL) continue;
    const heading = (angle + TURN / 2 - offset + 3 * TURN) % TURN;
    return { type: 'move', ship: hull.id, x, y, heading, queue: false };
  }
}

interface Decision {
  status: AutomationStatus;
  runnable: boolean;
  order?: Order;
  leg?: Leg;
  hold?: true;
}
const wait = (status: AutomationStatus): Decision => ({ status, runnable: false });
const keep = (status: AutomationStatus): Decision => ({ status, runnable: true });

function room(hull: Hull, claims: Claims, g: number) {
  return unloadStores(hull).reduce((n, p) => n + (opens(p) ? roomFor(p, g, claims.into.get(p.id)) : 0), 0);
}

function decide(state: State, hull: Hull, job: AutomationJob, held?: ReadonlyMap<Place, Bag>): Decision {
  const { plan, movement: m } = job;
  if (job.paused) return wait(m?.pause ?? 'paused');
  if (plan.kind === 'industry') return wait('queued');
  if (inFight(state, hull) || hull.combat?.attack) return wait('threat');
  const noRock = () => wait(m?.avoid?.some(a => state.tick < a.until) ? 'route'
    : m?.rock && plan.kind === 'mine' && plan.region !== null ? 'depleted' : 'noOre');
  if (hull.route.length && !m?.leg) {
    if (!hull.automation?.jobs.some(j => j.active && j.movement?.leg)) return wait('manualRoute');
    // Its turn would not help a job without a deposit.
    return plan.kind === 'mine' && !deposit(state, hull, plan, m) ? noRock() : wait('queued');
  }
  if (m?.retry && state.tick < m.retry) return wait(m.blocked ?? 'route');
  const corp = state.corps[hull.owner];
  const crew = crewOf(state, hull);
  if (!crew.length) return wait('crew');
  if (!portsOf(hull, state).length) return wait('route');
  const target = plan.to ? peer(state, hull, plan.to) : undefined;
  if (plan.to && 'ship' in plan.to && (!target || target.foundation || !portsOf(target, state).length)) return wait('noDestination');
  const live = m?.transfer === undefined ? undefined : corp.transfers.find(t => t.id === m.transfer);
  if (live) {
    const endpoint = live.from === hull.id ? target : plan.kind === 'freight' && peer(state, hull, plan.from);
    if (live.station === undefined) {
      if (!endpoint || !portsOf(endpoint, state).length) return wait('noSource');
      if (!together(hull, endpoint) || !neighbours(state, hull).includes(endpoint)) return wait('route');
    } else if (stationBy(state, hull) !== live.station) return wait('route');
    return keep(live.from === hull.id ? 'unloading' : 'loading');
  }
  // Never leave an explicit delivery or its bot behind to start a new leg.
  if (corp.transfers.some(t => t.from === hull.id || t.to === hull.id)) return wait('busy');
  if (target && corp.transfers.some(t => t.to === target.id && !t.pickup)) return wait('busy');
  const good = plan.kind === 'mine' ? plan.ore : plan.good;
  const g = indexOf[good];
  const claims = claimsFor(state, corp);
  // Reuse the build queue's actual division of shared stock. The pool
  // already excludes manual orders, assigned bots, repairs and launch cores.
  const materials = new Materials(state, corp, claims);
  const cargo = (h: Hull) => {
    const stores = unloadStores(h);
    const n = availableCargo(corp, h, claims, materials.saved, stores)[g];
    if (!n) return 0;
    const allocations = buildAllocations(materials);
    return Math.max(0, Math.min(n, construction(materials).pool(h, [h.id])[g],
      allocations ? stores.reduce((sum, p) => sum + allocations.remaining(p, g), 0) : n)
      - (held?.get(h.id)?.[g] ?? 0));
  };
  // A pickup-only miner has no outbound order or depot capacity requirement.
  const load = !plan.to || m?.keep === undefined ? 0 : Math.min(cargo(hull), Math.max(0, cargoOf(hull)[g] - m.keep));
  const space = room(hull, claims, g);
  const destination = !plan.to ? 0 : target ? room(target, claims, g) : freeSpace(state, hull.owner);
  // Let visiting carriers walk back out before an automated departure.
  const crossing = crew.some(b => b.at.on !== 'hull' || b.at.hull !== hull.id) ||
    (!replaying52() && corp.bots.some(b => b.home !== hull.id && b.at.on === 'hull' && b.at.hull === hull.id));
  const travel = (leg: Leg, order: Order): Decision => {
    if (grounded(hull)) return wait('route');
    // Nothing is left here of the ore it came for. The rest of the rock can wait.
    const onward = order.type === 'mine' && plan.kind === 'mine' && plan.region === null && m?.rock !== order.rock;
    if (m?.leg === leg && hull.route.length && !onward) return keep(leg === 'mine' && planOf(hull).drills.some(d => d.dig) ? 'mining' : 'moving');
    if (crossing) return { ...keep('hauling'), hold: true };
    return { ...keep('moving'), leg, order };
  };
  const visit = (leg: 'from' | 'to', end: AutomationEndpoint, qty: number): Decision => {
    const other = peer(state, hull, end);
    if (other && ((other.route.length && other.route[0].kind !== 'mine') || !calm(other))) return wait('busy');
    const here = 'station' in end ? stationBy(state, hull) === end.station
      : other && together(hull, other) && neighbours(state, hull).includes(other);
    const goal = hull.route[0];
    if (goal && m?.leg === leg) {
      if (grounded(hull)) return wait('route');
      // A loaded ship can miss the pilot's exact berth and drift away
      // while trying to turn. If the port is already within bot reach,
      // release only our waypoint and let the normal helm brake to rest.
      const dx = hull.x - goal.x, dy = hull.y - goal.y;
      if (here && calm(hull) && dx * hull.vx + dy * hull.vy > 0 &&
          dx * dx + dy * dy > (3 * CELL) ** 2) return { ...keep('moving'), hold: true };
      return keep('moving');
    }
    if (!here) {
      const move: Order | undefined = 'station' in end
        ? { type: 'visitDepot', ship: hull.id, station: end.station, queue: false }
        : other && berth(state, hull, other);
      return move ? travel(leg, move) : wait('route');
    }
    if (!isStill(hull)) return { ...keep('moving'), hold: true };
    const receiving = leg === 'from';
    const order: Order = 'ship' in end
      ? { type: 'transfer', from: receiving ? end.ship : hull.id, to: receiving ? hull.id : end.ship, goods: { [good]: qty } }
      : receiving ? { type: 'pickup', ship: hull.id, station: end.station, good, qty }
      : { type: 'unload', station: end.station, loads: [{ ship: hull.id, goods: { [good]: qty } }] };
    return { ...keep(receiving ? 'loading' : 'unloading'), leg, order };
  };
  const deliver = () => plan.to && destination > 0 ? visit('to', plan.to, Math.min(destination, load)) : wait('destinationFull');
  if (load && m?.returning) return deliver();

  if (plan.kind === 'freight') {
    if (load >= plan.minCargo) return deliver();
    const source = peer(state, hull, plan.from);
    if ('ship' in plan.from && (!source || source.foundation || !portsOf(source, state).length)) return wait('noSource');
    const free = 'station' in plan.from
      ? Math.max(0, construction(materials).pool(hull, [atStation(plan.from.station)])[g]
        - (held?.get(atStation(plan.from.station))?.[g] ?? 0))
      : cargo(source!);
    if (free <= plan.minStock) return wait('sourceLow');
    if (space + load < plan.minCargo) return wait('storage');
    // Lifting a unit from one of this company's depots frees one unit at all of them.
    const shared = 'station' in plan.from && 'station' in plan.to;
    if (!shared && destination < plan.minCargo) return wait('destinationFull');
    const qty = Math.min(space, free - plan.minStock, shared ? Infinity : destination - load);
    if (qty + load < plan.minCargo) return wait('minCargo');
    return visit('from', plan.from, qty);
  }

  const rock = deposit(state, hull, plan, m);
  const end = m?.gathering || !space || !rock || (m?.leg === 'mine' && (!hull.route.length || m.rock !== rock.rock));
  // Finish fetching loose ore after the last cell is cut. The normal crew
  // allocator, storage filters, locks and bot path checks apply throughout.
  if (end && (m?.leg === 'mine' || m?.gathering) && (crew.some(b => b.job?.task === 'collect' && b.job.good === g) ||
      (space && state.piles.some(p => p.good === g && p.n > (claims.piles.get(p.id) ?? 0) && lockGap(hull, p, state) <= BOT_RANGE))))
    return { ...keep('hauling'), hold: true };
  if (end && load) return deliver();
  if (!space) {
    const acceptsOre = unloadStores(hull).some(p => opens(p) && accepts(p, g));
    return wait(!plan.to && acceptsOre ? 'cargoFull' : 'storage');
  }
  if (!rock) return noRock();
  if (plan.to && !destination) return wait('destinationFull');
  if (!planOf(hull).drills.some(d => working(d) && !d.leaving)) return wait('noDrill');
  return travel('mine', { type: 'mine', ship: hull.id, rock: rock.rock, queue: false });
}

export function movementView(state: State, hull: Hull, job: AutomationJob, held?: ReadonlyMap<Place, Bag>) {
  const { plan } = job;
  const { status, runnable, order } = decide(state, hull, job, held);
  const progress = plan.kind === 'industry' ? 0 : cargoOf(hull)[indexOf[plan.kind === 'mine' ? plan.ore : plan.good]];
  const modules = plan.kind === 'mine' ? planOf(hull).drills.map(p => p.id) : [];
  return { status, runnable, progress, modules, nextRock: order?.type === 'mine' };
}

/** An automatic leg owns a single unqueued waypoint. Never clear a manual
 * route, weapon target, stance or another job's shipment. */
function park(hull: Hull, m: MovementState) {
  if (m.leg) hull.route.shift();
  delete m.leg;
}

export function stopMovement(state: State, hull: Hull, job: AutomationJob) {
  const m = job.movement;
  if (!m) return;
  if (inFight(state, hull) && job.active && !job.paused) {
    m.pause = 'threat';
    job.paused = true;
  }
  if (job.plan.kind === 'mine' && !job.plan.to && m.rock !== undefined && !job.paused &&
      !room(hull, claimsFor(state, state.corps[hull.owner]), indexOf[job.plan.ore])) m.waitingPickup = true;
  park(hull, m);
  if (m.transfer !== undefined) {
    const corp = state.corps[hull.owner];
    const t = corp.transfers.find(t => t.id === m.transfer);
    if (t) stopTransfer(state, corp, t);
    delete m.transfer;
  }
  if (m.returning && job.plan.kind !== 'industry') {
    const g = indexOf[job.plan.kind === 'mine' ? job.plan.ore : job.plan.good];
    if (cargoOf(hull)[g] <= (m.keep ?? 0)) {
      delete m.returning;
      delete m.keep;
    }
  }
  delete m.since;
  delete m.moved;
}

export function runMovement(state: State, hull: Hull, job: AutomationJob, held?: ReadonlyMap<Place, Bag>) {
  const d = decide(state, hull, job, held);
  if (!d.runnable) return;
  const m = job.movement ??= {};
  delete m.pause;
  delete m.waitingPickup;
  delete m.retry;
  delete m.blocked;
  const rest = (status: AutomationStatus) => {
    stopMovement(state, hull, job);
    m.retry = state.tick + 15 * TICK_RATE;
    m.blocked = status;
  };
  // A job for the nearest deposit tries the others for two minutes.
  const roams = job.plan.kind === 'mine' && job.plan.region === null;
  const avoid = () => {
    if (roams && m.rock !== undefined)
      m.avoid = [...(m.avoid ?? []).filter(a => state.tick < a.until), { rock: m.rock, until: state.tick + 120 * TICK_RATE }];
  };
  if (m.transfer !== undefined) {
    const t = state.corps[hull.owner].transfers.find(t => t.id === m.transfer);
    if (t) {
      if (m.moved !== t.moved) {
        m.moved = t.moved;
        m.since = state.tick;
      }
      // Drop only uncollected claims if a path or filter changed mid-transfer.
      // A carrying bot still completes its physical trip.
      if (state.tick - m.since! > 60 * TICK_RATE) rest('route');
      return;
    }
    delete m.transfer;
    delete m.moved;
    delete m.since;
  }
  if (d.hold) {
    if (m.leg === 'mine' && d.status === 'hauling') m.gathering = true;
    park(hull, m);
    // A pile within range can still be unreachable. Do not hold a slot
    // forever if a blocked entrance or a missing bot stops the last haul.
    if (m.gathering && job.plan.kind === 'mine') {
      const aboard = cargoOf(hull)[indexOf[job.plan.ore]];
      if (m.moved !== aboard) {
        m.moved = aboard;
        m.since = state.tick;
      } else if (state.tick - m.since! > 60 * TICK_RATE) {
        delete m.gathering;
        if (job.plan.to && aboard > (m.keep ?? 0)) m.returning = true;
        avoid();
        rest('route');
        return;
      }
    }
  }
  const { order, leg } = d;
  if (!order || !leg) return;
  // Going on to another rock is no failure.
  const onward = roams && order.type === 'mine' && order.rock !== m.rock;
  if (leg === m.leg && !hull.route.length && !onward &&
      (order.type === 'mine' || order.type === 'move' || order.type === 'visitDepot')) {
    // The pilot gave up or the other ship moved. Do not spam new orders.
    if (order.type === 'mine') avoid();
    rest('route');
    return;
  }
  const answer = movementOrder(state, hull.owner, order);
  if (!answer.ok) {
    rest(answer.code === 'noStorage' ? 'storage' : answer.code === 'depotFull' ? 'destinationFull' : 'route');
    return;
  }
  if (job.plan.kind !== 'industry' && job.plan.to && leg !== 'to') {
    if (m.returning) delete m.keep;
    if (order.type === 'mine' || order.type === 'pickup' || order.type === 'transfer') {
      const g = indexOf[job.plan.kind === 'mine' ? job.plan.ore : job.plan.good];
      m.keep = Math.min(cargoOf(hull)[g], m.keep ?? Infinity);
    }
  }
  delete m.gathering;
  delete m.moved;
  delete m.since;
  if (leg === 'to') m.returning = true;
  else delete m.returning;
  if (answer.made?.type === 'transfer') {
    park(hull, m);
    m.transfer = answer.made.transfer;
    m.moved = 0;
    m.since = state.tick;
  } else {
    m.leg = leg;
    if (order.type === 'mine') m.rock = order.rock;
  }
}

/** Only successful player orders take over. Appending a waypoint replaces
 * the automatic leg, retaining every explicitly ordered waypoint. */
export function manualMovement(state: State, seat: number, command: Command, previous?: Hull['route'][number]) {
  if (command.type === 'cancelTransfer') {
    for (const h of hullsOf(state, seat)) {
      const job = h.automation?.jobs.find(j => j.movement?.transfer === command.transfer);
      if (job) pause(h, job);
    }
    return;
  }
  switch (command.type) {
    case 'move': case 'visitDepot': case 'mine': case 'undoWaypoint': case 'stop':
    case 'attack': case 'claim': case 'rescue': {
      const hull = hullOf(state, command.ship);
      if (!hull?.automation || hull.owner !== seat) return;
      for (const job of hull.automation.jobs) {
        if (job.plan.kind === 'industry' || job.paused) continue;
        if (job.movement && previous !== hull.route[0]) {
          // An order put ahead of the flight of a job ends that flight too.
          if (job.movement.leg) hull.route = hull.route.filter(w => w !== previous);
          delete job.movement.leg;
        }
        pause(hull, job);
      }
    }
  }
  function pause(h: Hull, job: AutomationJob) {
    job.paused = true;
    const m = job.movement ??= {};
    m.pause = 'manualRoute';
    delete m.waitingPickup;
    // A manual detour can take the ship far from the former pile.
    if (m.gathering) {
      delete m.gathering;
      if (job.plan.kind === 'mine' && job.plan.to) m.returning = true;
    }
    stopMovement(state, h, job);
    delete job.active;
  }
}
