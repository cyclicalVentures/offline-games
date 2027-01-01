import {
  GOODS,
  canFabricate,
  replayingEngines40,
  distance,
  exchanges,
  headingTo,
  isBuildableIn,
  isOld,
  isProtected,
  type Command,
  type LayoutCode,
  type Outcome,
  type Placed,
  type RejectCode,
} from '../shared';
import { complete } from './adrift';
import { oldQueueFull, rememberLoad } from './transfer-history';
import { manualMovement } from './automation-movement';
import { choose } from './changeover';
import { BATCHES, KINDS, bag, goBy, indexOf, tradable, pour, total, type Bag } from './bag';
import { atStation, reservedFor } from './building';
import { trades } from './colony/deals';
import { colonyOrder, extend, isColonyOrder } from './colony/orders';
import { besideOf, inReach } from './claiming';
import { claimsFor, freeAboard, freeIn, neighbours, queued, sources, stationBy } from './claims';
import { pickup, releaseSale, unload } from './delivery';
import { collectPurchases, pickupFlightProblem, routePurchase, stopTransfer } from './purchases';
import { takeFrom } from './crew';
import { queueParts, setProduct } from './production';
import { building, buildCommand, cancelBuild, keepOut } from './build-jobs';
import { replaying68 } from './worksite';
import { automationCommand, limitJobs } from './automation';
import { productionCommand } from './ship-production';
import { digging } from './industry';
import { canOrderDrills } from './drill-attack';
import { combatOrder, isCombatOrder, ordered } from './engagement';
import { depotSpot, mineSpot } from './flight';
import { defOf, hullOf, hullsOf, partCentre, partOf, planOf, sound, steerable } from './hull';
import { cancelOrder, freeGoods, placeOrder } from './market';
import { calm, halt } from './moves';
import { notify } from './notices';
import { beside, buildShip, cancelRefit, refit } from './refit';
import { locksOf } from './relics';
import { rockOf, spill } from './rocks';
import { setFirst } from './storing';
import { scrapShip } from './scrap';
import { knownRock } from './sight';
import { MAX_ROUTE, MAX_SHIPS, SLIDE } from './rules';
import { crewOf } from './staff';
import type { Corp, Hull, State, Transfer, Waypoint } from './state';

export type Answer =
  | { ok: true; made: Outcome | null }
  | { ok: false; code: RejectCode; module?: number; at?: number; layout?: LayoutCode };
const done: Answer = { ok: true, made: null };
const no = (code: RejectCode): Answer => ({ ok: false, code });

// Optional host diagnostics live outside the save, RNG and decision functions.
type Watch = (seat: number, command: Command, answer: Answer) => void;
const observers = new WeakMap<State, Watch>();
export function observeRivals(state: State, watch?: Watch) {
  if (watch) observers.set(state, watch);
  else observers.delete(state);
}

/** Applies one command for one seat, completely or not at all. */
export function perform(state: State, seat: number, command: Command): Answer {
  const previous = 'ship' in command && typeof command.ship === 'number' ? hullOf(state, command.ship)?.route[0] : undefined;
  const answer = ordered(state, seat, command, (c) => apply(state, seat, c));
  if (answer.ok) {
    manualMovement(state, seat, command, previous);
    if (answer.made?.type === 'transfer' &&
        (command.type === 'transfer' || command.type === 'pickup' || command.type === 'unload'))
      rememberLoad(state.corps[seat], answer.made.transfer);
  }
  if (!state.corps[seat]?.human) observers.get(state)?.(seat, command, answer);
  return answer;
}

/** Same authoritative checks as an issued command. A deterministic simulation
 * action is neither a manual override nor another entry in the input journal. */
export function movementOrder(state: State, seat: number, command: Extract<Command, {
  type: 'move' | 'mine' | 'visitDepot' | 'transfer' | 'pickup' | 'unload'
}>): Answer {
  return apply(state, seat, command);
}

function apply(state: State, seat: number, command: Command): Answer {
  goBy(state);
  const corp = state.corps[seat];
  if (isColonyOrder(command) && !state.colony) return no('notInMode');
  // The host can let a colony match go on once its time is up. Nothing else happens after the end.
  if (command.type === 'extend') return extend(state, seat);
  if (state.result) return no('over');
  // The pirates were never in the race, but their ships fly by the same orders.
  if (corp.conceded && !corp.raider) return no('conceded');
  const own = (id: number) => {
    const hull = hullOf(state, id);
    return hull?.owner === seat ? hull : undefined;
  };
  const module = (ship: number, id: number) => {
    const hull = own(ship);
    const part = hull && partOf(hull, id);
    return hull && part ? { hull, part } : null;
  };
  /** A module that is still planned takes its settings in advance. */
  const plan = (ship: number, id: number) => own(ship)?.ghosts.find((g) => g.id === id);
  if (isColonyOrder(command)) return colonyOrder(state, seat, command);
  if (isCombatOrder(command)) return combatOrder(state, seat, command);
  switch (command.type) {
    case 'move': {
      const { x, y, heading, queue } = command;
      const hull = own(command.ship);
      const problem = grounded(hull) ?? full(hull!, queue);
      if (problem) return no(problem);
      if (distance(0, 0, x, y) > (state.world.reach ?? state.world.radius)) return no('offMap');
      const from = (queue ? hull!.route.at(-1) : undefined) ?? hull!;
      // After a short hop it lies as it did before. After a longer one that nobody gave a heading for, it lies as it comes to rest.
      const hop = distance(from.x, from.y, x, y) < SLIDE;
      const way = hop ? (from.heading ?? hull!.heading) : headingTo(x - from.x, y - from.y);
      head(hull!, { kind: 'move', x, y, heading: heading ?? way, target: null, ...(heading === null && !hop && { free: true as const }) }, queue);
      return done;
    }
    case 'mine': {
      const hull = own(command.ship);
      const problem = grounded(hull) ?? full(hull!, command.queue);
      if (hull && !planOf(hull).drills.length) return no('noDrill');
      if (problem) {
        // Drills need no pilot and no engine for what already lies in their reach.
        const idle = !command.queue && (problem === 'noCommand' || problem === 'noThrust');
        return idle && hull && digging(hull) ? done : no(problem);
      }
      const rock = knownRock(state, seat, command.rock);
      if (!rock) return no('noTarget');
      head(hull!, { kind: 'mine', ...mineSpot(state, hull!, rock), target: rock.id }, command.queue);
      return done;
    }
    case 'visitDepot': {
      const hull = own(command.ship);
      const problem = grounded(hull) ?? full(hull!, command.queue);
      if (problem) return no(problem);
      if (command.station !== null && !state.world.stations[command.station]) return no('noTarget');
      if (command.purchase !== undefined) {
        if (command.queue || command.station === null) return no('malformed');
        const changed = pickupFlightProblem(state, corp, hull!, command.purchase, command.station);
        if (changed) return no(changed);
      }
      const from = (command.queue ? hull!.route.at(-1) : undefined) ?? hull!;
      head(hull!, { kind: 'depot', ...depotSpot(state, hull!, from, command.station), target: null }, command.queue);
      return done;
    }
    case 'undoWaypoint': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      if (!hull.route.length) return no('emptyRoute');
      const last = hull.route.pop()!;
      if (last.kind === 'move' && last.target === hull.rescue) delete hull.rescue;
      return done;
    }
    case 'stop': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      hull.route = [];
      delete hull.rescue;
      hull.target = null;
      return done;
    }
    case 'rename': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      hull.name = command.name;
      return done;
    }
    case 'setPriority': {
      const place = module(command.ship, command.module)?.part ?? plan(command.ship, command.module);
      if (!place) return no('noModule');
      place.priority = command.priority;
      return done;
    }
    case 'setActive': {
      const place = module(command.ship, command.module);
      if (!place) return no('noModule');
      const def = defOf(place.part);
      if (!def.energy && !def.reactor && !def.battery) return no('wrongModule');
      place.part.on = command.on;
      if (place.part.type === 'automationCore') limitJobs(state, place.hull);
      if (!command.on && !replayingEngines40()) place.part.push = place.part.swing = 0;
      return done;
    }
    case 'setRecipe': {
      const part = module(command.ship, command.module)?.part;
      const ghost = plan(command.ship, command.module);
      const place = part ?? ghost;
      if (!place) return no('noModule');
      const { fab } = defOf(place);
      if (!fab) return no('wrongModule');
      const good = command.good === null ? null : indexOf[command.good];
      if (command.good !== null && !canFabricate(state.mode, command.good)) return no('notInMode');
      if (good !== null && BATCHES[good]!.tier > fab.tier) return no('wrongFab');
      if (ghost) {
        const locked = ghost.fab?.auto === false;
        // Nothing is set up before it is built, but one that was shot away stays as it was.
        if ((ghost.fab?.set ?? null) === null) ghost.fab = { good, limit: command.limit };
        else {
          choose(state, fab.tier, ghost.fab!, good);
          ghost.fab!.limit = command.limit;
        }
        if (locked) ghost.fab!.auto = false;
        else delete ghost.fab!.auto;
      }
      if (part?.fab) {
        // A manual change always wins, including a limit on the active recipe.
        // It also keeps the machine from the construction jobs that are under way.
        delete part.fab.queue;
        const built = building(part);
        if (built || good !== null) keepOut(state, corp, part, true);
        if (part.fab.work && !built && good === null) part.fab.auto = false;
        else if (part.fab.auto) delete part.fab.auto;
        delete part.fab.work;
        setProduct(state, corp, part, good, command.limit);
      }
      return done;
    }
    case 'automate':
    case 'automationJob': {
      const ship = own(command.ship);
      if (!ship) return no('noShip');
      const problem = automationCommand(state, ship, command, c => productionCommand(state, corp, ship, c));
      return problem ? no(problem) : done;
    }
    case 'produce':
    case 'productionOrder':
    case 'setFabAuto': {
      const ship = own(command.ship);
      if (!ship) return no('noShip');
      // Linked orders have one lifecycle, even for older Resources controls.
      const job = command.type === 'productionOrder' ?
        ship.production?.orders.find(o => o.id === command.order)?.job : undefined;
      const problem = command.type === 'productionOrder' && job !== undefined ?
        automationCommand(state, ship, { type: 'automationJob', ship: ship.id, job, action: command.action },
          c => productionCommand(state, corp, ship, c)) : productionCommand(state, corp, ship, command);
      return problem ? no(problem) : done;
    }
    case 'queueParts': {
      const site = own(command.ship);
      if (!site) return no('noShip');
      const problem = replaying68() ? queueParts(state, site, command) : buildCommand(state, site, command);
      return problem ? no(problem) : done;
    }
    case 'setStorage': {
      const place = module(command.ship, command.module)?.part ?? plan(command.ship, command.module);
      if (!place) return no('noModule');
      if (!defOf(place).storage) return no('wrongModule');
      if (command.allow?.some((g) => !tradable(state, indexOf[g]))) return no('notInMode');
      place.allow = command.allow && command.allow.map((g) => indexOf[g]).sort((a, b) => a - b);
      return done;
    }
    case 'setFirst':
      return setFirst(state, seat, command);
    case 'setSharing': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      if (command.on) delete hull.privateStock;
      else hull.privateStock = true;
      return done;
    }
    case 'setCollect': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      hull.collect = command.on;
      if (!command.on)
        for (const bot of corp.bots)
          if (bot.home === hull.id && bot.job?.task === 'collect' && !bot.n) {
            bot.job = null;
            halt(state, bot);
          }
      return done;
    }
    case 'claim': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      if (command.rock === null) {
        const { claim } = hull;
        delete hull.claim;
        for (const bot of corp.bots) {
          if (claim === undefined || bot.home !== hull.id || bot.job?.task !== 'claim') continue;
          bot.job = null;
          halt(state, bot);
        }
        return done;
      }
      const rock = rockOf(state, command.rock);
      if (!rock || !corp.finds.some((f) => f.live && f.rock === rock.id)) return no('noTarget');
      if (!locksOf(rock).length) return no('noLock');
      if (!crewOf(state, hull).length) return no('noBots');
      if (hullsOf(state, seat).length >= MAX_SHIPS) return no('tooManyShips');
      // Bots leave a ship that stands still. It flies there first, or stops there on its way past.
      if (!inReach(hull, rock, 'bot', state) || (hull.route.length && !calm(hull))) {
        const problem = grounded(hull);
        if (problem) return no(problem);
        const { x, y } = besideOf(state, hull, rock);
        head(hull, { kind: 'move', x, y, heading: headingTo(x - hull.x, y - hull.y), target: rock.id }, false);
      }
      hull.claim = rock.id;
      return done;
    }
    case 'transfer':
      return transfer(state, seat, command, own);
    case 'pickup':
      return pickup(state, corp, command);
    case 'routePurchase':
      return routePurchase(state, corp, command.order, command.ship);
    case 'collectPurchases':
      return collectPurchases(state, corp, command);
    case 'unload':
    case 'sellHold':
    case 'sellCargo':
      return unload(state, corp, command);
    case 'cancelTransfer': {
      const t = corp.transfers.find((t) => t.id === command.transfer);
      if (!t) return no('noTransfer');
      if (t.automatic !== undefined) return routePurchase(state, corp, t.automatic, null);
      releaseSale(state, corp, t);
      stopTransfer(state, corp, t);
      return done;
    }
    case 'jettison': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      const want = bag(command.goods);
      const claims = claimsFor(state, corp);
      const free = freeAboard(hull, claims);
      if (want.some((n, g) => n > free[g])) return no('noCargo');
      const held = reservedFor(state, corp, claims).get(hull.id);
      if (held && want.some((n, g) => n > free[g] - held[g])) return no('reserved');
      const loose = bag();
      for (const part of sources(hull))
        for (let g = 0; g < KINDS; g++) {
          if (want[g] <= loose[g]) continue;
          loose[g] += takeFrom(part, g, Math.min(want[g] - loose[g], freeIn(claims, part, g)));
        }
      const lock = planOf(hull).airlocks.find(sound);
      const from = lock ? partCentre(hull, lock) : hull;
      spill(state, from, loose, beside(hull, from), 5000);
      // Otherwise its own bots would bring it straight back in.
      hull.collect = false;
      return done;
    }
    case 'scrapShip': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      const problem = scrapShip(state, hull);
      return problem ? no(problem) : done;
    }
    case 'refit': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      if (foreign(state, command.modules)) return no('notInMode');
      const able = state.hulls.some((h) => h.owner === seat && steerable(h));
      const whole = state.hulls.some((h) => h.owner === seat && complete(h));
      const answer = refit(state, hull, command.modules);
      if (!answer.ok) return answer;
      cancelBuild(state, hull);
      if (able && !state.hulls.some((h) => h.owner === seat && steerable(h))) corp.exposed = true;
      if (whole && !state.hulls.some((h) => h.owner === seat && complete(h))) corp.stripped = true;
      return { ok: true, made: { type: 'refit', built: answer.built, ghosts: answer.ghosts } };
    }
    case 'cancelRefit': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      if (!cancelRefit(state, hull)) return no('nothingToDo');
      cancelBuild(state, hull);
      return done;
    }
    case 'buildShip': {
      const near = own(command.near);
      if (!near?.parts.length) return no('noShip');
      if (foreign(state, command.blueprint.modules)) return no('notInMode');
      const built = buildShip(state, corp, near, command, command.blueprint);
      return built.ok ? { ok: true, made: { type: 'ship', ship: built.hull.id } } : built;
    }
    // Already at the full allowance. Reject an old expansion request without charging anything.
    case 'expandDepot':
      return no(command.station >= exchanges(state.world) ? 'noTarget' : 'depotMax');
    case 'placeOrder': {
      const { kind, side, station, qty, limit, stop, maxSpend } = command;
      if (station >= exchanges(state.world)) return no('noTarget');
      const good = indexOf[command.good];
      if (!tradable(state, good)) return no('notInMode');
      const kept = side === 'sell' ? heldAtDepot(state, corp, station, good) : 0;
      const free = freeGoods(state, seat, station, good);
      if (kept && qty <= free && qty > free - kept) return no('reserved');
      const placed = placeOrder(state, seat, {
        destination: command.destination,
        kind,
        side,
        good,
        station,
        qty,
        limit,
        stop,
        maxSpend,
      });
      if (!placed.ok) return no(placed.code);
      const { order } = placed;
      const rest = order.qty - order.filled;
      const open = order.state === 'open' || order.state === 'waiting' ? rest : 0;
      return {
        ok: true,
        made: {
          type: 'order',
          order: open ? order.id : null,
          ...(!open && command.destination !== undefined && order.filled > 0 && { purchase: order.id }),
          filled: order.filled,
          cash: order.cash,
          open,
          cut: rest - open,
          why: open ? null : order.why,
        },
      };
    }
    case 'cancelOrder':
      return cancelOrder(state, seat, command.order) ? done : no('noOrder');
    case 'concede': {
      corp.conceded = true;
      for (const other of state.corps)
        if (other !== corp) notify(state, other.seat, { code: 'conceded', urgent: false, seat });
      const racing = state.corps.filter((c) => !c.conceded);
      if (!racing.some((c) => c.human)) state.result = { tick: state.tick, winners: [], reason: 'conceded' };
      return done;
    }
    case 'offerDraw': {
      corp.offersDraw = command.on;
      if (command.on)
        for (const other of state.corps)
          if (other !== corp) notify(state, other.seat, { code: 'drawOffered', urgent: false, seat });
      if (state.corps.every((c) => c.conceded || c.offersDraw))
        state.result = { tick: state.tick, winners: [], reason: 'draw' };
      return done;
    }
    case 'setStance': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      hull.stance = command.stance;
      if (command.stance === 'hold') {
        hull.route = hull.route.filter((w) => w.kind !== 'attack');
        hull.target = null;
      }
      return done;
    }
    case 'attack': {
      const hull = own(command.ship);
      const problem = grounded(hull);
      // A station has no thrusters, but its guns still take a target.
      if (problem && problem !== 'noThrust') return no(problem);
      if (!planOf(hull!).guns.length) {
        if (!canOrderDrills(state, hull!)) return no('noWeapon');
        if (isProtected(state.world, hull!)) return no('protected');
        if (state.tick < corp.truce) return no('truce');
      }
      if (own(command.target)) return no('ownShip');
      // Only what the player can see right now can be picked.
      const contact = corp.contacts.find((c) => c.hull === command.target && c.live);
      const target = contact && hullOf(state, contact.hull);
      if (!contact || !target) return no('noTarget');
      if (isProtected(state.world, contact)) return no('protected');
      if (state.tick < state.corps[contact.owner].truce) return no('truce');
      if (!partOf(target, command.module)) return no('noModule');
      // Someone who orders an attack wants the guns to fire.
      if (hull!.stance === 'hold') hull!.stance = 'defend';
      const heading = headingTo(contact.x - hull!.x, contact.y - hull!.y);
      const { x, y } = contact;
      head(hull!, { kind: 'attack', x, y, heading, target: contact.hull, aim: command.module }, false);
      return done;
    }
  }
}

/** Whether a design has a new room that nobody can build in this match. What stands already can stay. */
const foreign = ({ mode }: State, modules: readonly (Placed & { id?: number | null })[]) =>
  modules.some((m) => (m.id ?? null) === null && !isOld(m.type) && !isBuildableIn(mode, m.type));
/** Why a ship cannot take flight orders, or null. */
export function grounded(hull: Hull | undefined): RejectCode | null {
  if (!hull) return 'noShip';
  if (hull.foundation) return 'unfinished';
  if (!steerable(hull)) return 'noCommand';
  return planOf(hull).thrusters.some((p) => p.on && sound(p)) ? null : 'noThrust';
}
const full = (hull: Hull, queue: boolean | 'first') => (queue && hull.route.length >= MAX_ROUTE ? 'routeFull' : null);
export function head(hull: Hull, point: Waypoint, queue: boolean | 'first') {
  if (queue === 'first') {
    // What the pilot had in mind for the stop it now leaves does not hold when it comes back to it.
    const [left] = hull.route;
    if (left) for (const key of ['prediction', 'held', 'course', 'dry', 'slide', 'way', 'tight', 'off', 'spot'] as const) delete left[key];
    hull.route.unshift(point);
    return;
  }
  if (!queue) {
    hull.route = [];
    delete hull.rescue;
  }
  hull.route.push(point);
}

const heldAtDepot = (state: State, corp: Corp, station: number, good: number) =>
  reservedFor(state, corp, claimsFor(state, corp)).get(atStation(station))?.[good] ?? 0;
export function transfer(
  state: State,
  seat: number,
  { from, to, goods }: Extract<Command, { type: 'transfer' }>,
  own: (id: number) => Hull | undefined,
  deal?: Transfer['deal'],
): Answer {
  const corp = state.corps[seat];
  const source = from === 'depot' ? null : own(from),
    target = to === 'depot' ? null : own(to);
  if ((from !== 'depot' && !source) || (to !== 'depot' && !target)) return no('noShip');
  if (oldQueueFull(corp)) return no('tooManyTransfers');
  const ship = (source ?? target)!;
  // A ship carries to and from the station that it is at.
  const station = source && target ? null : stationBy(state, ship);
  if (source && target ? !neighbours(state, source).includes(target) : station === null) return no(deal ? 'notAtColony' : 'outOfRange');
  // The colony keeps nothing for others. It buys and sells, see `deal`.
  if (!!deal !== (station !== null && !!state.world.stations[station].colony)) return no(deal ? 'notAtColony' : 'noTarget');
  const want = bag(goods);
  if (deal && want.some((n, g) => n && !trades(deal.side, g))) return no('noTarget');
  const claims = claimsFor(state, corp);
  const free: Bag = source ? freeAboard(source, claims) : GOODS.map((_, g) => freeGoods(state, seat, station!, g));
  // What other transfers from there still have to pick up is spoken for.
  pour(free, queued(corp, claims, from, station ?? undefined), -1);
  // What a company buys at the colony is fetched as it is made and as the price allows, for as long as the order stands.
  const waits = deal?.side === 'buy';
  if (!waits && want.some((n, g) => n > Math.max(0, free[g]))) return no(source ? 'noCargo' : 'noGoods');
  if (!total(want)) return no('nothingToDo');
  const held = reservedFor(state, corp, claims).get(from === 'depot' ? atStation(station!) : from);
  if (held && !waits && want.some((n, g) => n && n > free[g] - held[g])) return no('reserved');
  const made: Transfer = { id: corp.nextTransfer++, ...(station === null ? {} : { station }), from, to, left: want, moved: 0, ...(deal && { deal }) };
  corp.transfers.push(made);
  return { ok: true, made: { type: 'transfer', transfer: made.id } };
}
