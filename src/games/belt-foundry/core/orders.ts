import {
  GOODS,
  distance,
  headingTo,
  inspect,
  isProtected,
  type Command,
  type Outcome,
  type Placed,
  type RejectCode,
} from '../shared';
import { BATCHES, KINDS, bag, indexOf, total, type Bag } from './bag';
import {
  asPlaced,
  cargoOf,
  changed,
  defOf,
  hasCommand,
  hullOf,
  hullsOf,
  linksOf,
  numberOf,
  partOf,
  planOf,
  steerable,
  working,
  HULLS_EACH,
} from './hull';
import { inRange } from './industry';
import { cancelOrder, freeGoods, placeOrder } from './market';
import { newHull, newPart } from './match';
import { notify } from './notices';
import {
  berth,
  besideDeposit,
  dockPose,
  fitsBeside,
  freeAirlocks,
  pairing,
  roomFor,
  whereabouts,
} from './places';
import { EXPANSIONS, MAX_ROUTE, MAX_SHIPS, MAX_TRANSFERS } from './rules';
import type { Hull, Part, State, Waypoint } from './state';
import { newFactory, scrap } from './crew';
import { jettison } from './debris';

export type Answer = { ok: true; made: Outcome | null } | { ok: false; code: RejectCode; module?: number };
const done: Answer = { ok: true, made: null };
const no = (code: RejectCode, module?: number): Answer =>
  module === undefined ? { ok: false, code } : { ok: false, code, module };

/**
 * Applies one command for one seat, completely or not at all. Every number in it
 * is that seat's own, so nobody can name something they have not seen.
 */
export function perform(state: State, seat: number, command: Command): Answer {
  const corp = state.corps[seat];
  if (state.result) return no('over');
  if (corp.conceded) return no('conceded');
  const own = (n: number) => (n < HULLS_EACH ? hullOf(state, seat * HULLS_EACH + n) : undefined);
  const module = (n: number, id: number) => {
    const hull = own(n);
    const part = hull && partOf(hull, id);
    return hull && part ? { hull, part } : null;
  };
  switch (command.type) {
    case 'move': {
      const { moves, queue } = command;
      for (const move of moves) {
        const problem = grounded(own(move.ship)) ?? full(own(move.ship)!, queue);
        if (problem) return no(problem);
        if (distance(0, 0, move.x, move.y) > state.world.radius) return no('offMap');
      }
      for (const { ship, x, y, heading } of moves) {
        const hull = own(ship)!;
        const last = queue ? hull.route.at(-1) : undefined;
        // Without a chosen heading the ship keeps facing the way it travels.
        const from = last ?? hull;
        head(
          hull,
          { kind: 'move', x, y, heading: heading ?? travel(from, x, y, hull.heading), target: null },
          queue,
        );
      }
      return done;
    }
    case 'mine': {
      const hull = own(command.ship);
      const problem = grounded(hull) ?? full(hull!, command.queue);
      const find = corp.finds.find((f) => f.id === command.deposit);
      if (problem) {
        // Arms need no pilot and no engine for what already lies in their reach.
        const idle = !command.queue && (problem === 'noCommand' || problem === 'noThrust');
        if (!idle || !find || !reaches(state, hull!, find.deposit)) return no(problem);
        hull!.route = [];
        hull!.leaving = null;
        hull!.mining = find.deposit;
        return done;
      }
      if (!planOf(hull!).miners.length) return no('noMiner');
      if (!find) return no('noTarget');
      const from = (command.queue ? hull!.route.at(-1) : undefined) ?? hull!;
      const spot = besideDeposit(hull!, whereabouts(find, state.tick), from, roomFor(state, hull!));
      head(hull!, { kind: 'mine', ...spot, target: find.deposit }, command.queue);
      return done;
    }
    case 'visitDepot': {
      const hull = own(command.ship);
      const problem = grounded(hull) ?? full(hull!, command.queue);
      if (problem) return no(problem);
      const from = (command.queue ? hull!.route.at(-1) : undefined) ?? hull!;
      head(hull!, { kind: 'depot', ...berth(state, hull!, from), target: null }, command.queue);
      return done;
    }
    case 'dock': {
      const hull = own(command.ship),
        target = own(command.target);
      const problem = grounded(hull) ?? full(hull!, command.queue);
      if (problem) return no(problem);
      if (!target) return no('noTarget');
      if (target === hull) return no('cannotFollow');
      const pair = pairing(state, hull!, target);
      if (!pair) return no('noAirlock');
      head(hull!, { kind: 'dock', ...pair.pose, target: target.id, airlocks: pair.airlocks }, command.queue);
      return done;
    }
    case 'undock': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      if (!linksOf(state, hull).length) return no('notDocked');
      hull.route = [];
      hull.leaving = state.tick;
      return done;
    }
    case 'follow': {
      const hull = own(command.ship),
        target = own(command.target);
      const problem = grounded(hull);
      if (problem) return no(problem);
      if (!target) return no('noTarget');
      if (target === hull) return no('cannotFollow');
      head(
        hull!,
        { kind: 'follow', x: target.x, y: target.y, heading: target.heading, target: target.id },
        false,
      );
      return done;
    }
    case 'undoWaypoint': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      if (!hull.route.length) return no('emptyRoute');
      const last = hull.route.pop()!;
      if (!hull.route.length) {
        hull.leaving = null;
        if (last.kind === 'mine') hull.mining = null;
      }
      return done;
    }
    case 'stop': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      hull.route = [];
      hull.mining = null;
      hull.leaving = null;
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
      const place = module(command.ship, command.module);
      if (!place) return no('noModule');
      place.part.priority = command.priority;
      return done;
    }
    case 'setPreset': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      hull.preset = command.preset;
      hull.priorities = {};
      return done;
    }
    case 'setTaskPriority': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      if (command.priority === null) delete hull.priorities[command.task];
      else hull.priorities[command.task] = command.priority;
      return done;
    }
    case 'setActive': {
      const place = module(command.ship, command.module);
      if (!place) return no('noModule');
      if (defOf(place.part).group === 'structure') return no('wrongModule');
      place.part.on = command.on;
      return done;
    }
    case 'setRecipe': {
      const place = module(command.ship, command.module);
      if (!place) return no('noModule');
      const { part } = place;
      const { factory } = defOf(part);
      if (!factory) return no('wrongModule');
      const good = command.good === null ? null : indexOf[command.good];
      if (good !== null && BATCHES[good]!.sector !== factory.sector) return no('wrongFactory');
      // A recipe picked before the factory is finished waits for it.
      part.factory ??= newFactory();
      part.factory.limit = command.limit;
      if (
        part.phase === 'planned' ||
        (part.factory.good === null && !part.factory.left && !part.factory.retool)
      ) {
        part.factory.good = good;
        part.factory.next = null;
      } else part.factory.next = good === part.factory.good ? null : { good };
      return done;
    }
    case 'setStockRule': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      const good = indexOf[command.good];
      hull.rules = hull.rules.filter((r) => r.good !== good);
      if (command.min !== null || command.max !== null) {
        hull.rules.push({ good, min: command.min, max: command.max });
        hull.rules.sort((a, b) => a.good - b.good);
      }
      return done;
    }
    case 'transfer': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      const load = bag(command.load),
        unload = bag(command.unload);
      const other = command.with === 'depot' ? null : own(command.with);
      if (command.with !== 'depot') {
        if (!other) return no('noTarget');
        if (!linksOf(state, hull).some((l) => l.a.hull === other.id || l.b.hull === other.id))
          return no('notDocked');
      }
      if (hull.transfers.length >= MAX_TRANSFERS) return no('tooManyTransfers');
      const aboard = available(hull);
      for (const t of hull.transfers) for (let g = 0; g < KINDS; g++) aboard[g] -= t.unload[g];
      const there = other ? available(other) : GOODS.map((_, g) => freeGoods(state, seat, g));
      for (const t of hull.transfers)
        if (t.with === (other ? other.id : 'depot')) for (let g = 0; g < KINDS; g++) there[g] -= t.load[g];
      for (let g = 0; g < KINDS; g++) {
        if (unload[g] > Math.max(0, aboard[g])) return no('noCargo');
        if (load[g] > Math.max(0, there[g])) return no(other ? 'noCargo' : 'noGoods');
      }
      const id = corp.nextTransfer++;
      hull.transfers.push({ id, with: other ? other.id : 'depot', load, unload, moved: 0 });
      return { ok: true, made: { type: 'transfer', transfer: id } };
    }
    case 'cancelTransfer': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      if (!hull.transfers.some((t) => t.id === command.transfer)) return no('noTransfer');
      hull.transfers = hull.transfers.filter((t) => t.id !== command.transfer);
      for (const worker of corp.workers) {
        if (worker.job?.transfer?.id !== command.transfer) continue;
        // Cargo already in a robot's hands is delivered. Everything else stops here.
        if (worker.n) worker.job.transfer = null;
        else worker.job = null;
      }
      return done;
    }
    case 'jettison': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      const want = bag(command.stock);
      if (!total(want)) return no('noCargo');
      const cargo = cargoOf(hull);
      if (want.some((n, g) => n > cargo[g])) return no('noCargo');
      const loose = bag();
      for (const part of planOf(hull).holds)
        for (let g = 0; g < KINDS; g++) {
          const n = Math.min(want[g], part.hold![g]);
          part.hold![g] -= n;
          want[g] -= n;
          loose[g] += n;
        }
      jettison(state, hull, loose);
      return done;
    }
    case 'build': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      const layout = inspect([...hull.parts.map(asPlaced), ...command.modules], state.project);
      if (!layout.buildable)
        return no('badLayout', layout.issues.find((i) => i.module !== undefined)?.module);
      const added = command.modules.map(newPart);
      if (blocked(state, hull, [...hull.parts, ...added])) return no('obstructed');
      hull.parts.push(...added);
      changed(state, hull);
      return { ok: true, made: { type: 'modules', modules: added.map((p) => p.id) } };
    }
    case 'remove': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      const parts = command.modules.map((id) => partOf(hull, id));
      if (parts.some((p) => !p)) return no('noModule');
      const going = new Set(parts as Part[]);
      const rest = hull.parts.filter((p) => !going.has(p) && p.phase !== 'removing');
      const linked = linksOf(state, hull).map((l) => (l.a.hull === hull.id ? [l.a, l.b] : [l.b, l.a]));
      const stays = ({ hull, part }: { hull: number; part: number }) =>
        partOf(hullOf(state, hull)!, part)?.phase === 'built';
      // A docked ship may be taken apart altogether, by robots from the one beside it.
      if (rest.length || !linked.some(([, other]) => stays(other))) {
        if (!rest.some((p) => p.phase === 'built')) return no('keepsHull');
        if (inspect(rest.map(asPlaced), state.project).issues.some((i) => i.code === 'detached'))
          return no('keepsHull');
        if (parts.some((p) => linked.some(([own]) => own.part === p!.id))) return no('docked');
      }
      const beds = (h: Hull) =>
        h.parts.some((p) => p.phase === 'built' && !!defOf(p).robots && !going.has(p));
      if (parts.some((p) => defOf(p!).robots) && !hullsOf(state, seat).some(beds)) return no('lastQuarters');
      const able = hullsOf(state, seat).some(steerable);
      for (const part of going) drop(hull, part);
      if (able && !hullsOf(state, seat).some(steerable)) corp.exposed = true;
      changed(state, hull);
      return done;
    }
    case 'cancelBuild': {
      const hull = own(command.ship);
      if (!hull) return no('noShip');
      const parts = command.modules.map((id) => partOf(hull, id));
      if (parts.some((p) => !p)) return no('noModule');
      if (parts.some((p) => p!.phase !== 'planned')) return no('notPlanned');
      // A foundation hangs on the airlock it started from, so that one goes last or with all the rest.
      const stays = hull.parts.some((p) => !parts.includes(p) && p.phase !== 'removing');
      const linked = linksOf(state, hull).map((l) => (l.a.hull === hull.id ? l.a.part : l.b.part));
      if (stays && parts.some((p) => linked.includes(p!.id))) return no('docked');
      for (const part of parts) drop(hull, part!);
      changed(state, hull);
      if (!hull.parts.length) scrap(state, hull);
      return done;
    }
    case 'buildShip': {
      const parent = own(command.parent);
      if (!parent) return no('noShip');
      if (hullsOf(state, seat).length >= MAX_SHIPS) return no('tooManyShips');
      const { modules, name } = command.blueprint;
      const layout = inspect(modules, state.project);
      if (!layout.buildable)
        return no('badLayout', layout.issues.find((i) => i.module !== undefined)?.module);
      const lock = modules[command.connect] as Placed | undefined;
      const door = freeAirlocks(state, parent).find((p) => p.id === command.airlock);
      if (!door || lock?.type !== 'airlock') return no('noAirlock');
      const hull = newHull(corp, name, modules);
      const lockPart = hull.parts[command.connect];
      if (!fitsBeside(state, parent, door, hull, lockPart)) {
        corp.nextHull--;
        return no('obstructed');
      }
      // The first airlock is built before anything else, from the parent's side.
      hull.parts = [lockPart, ...hull.parts.filter((p) => p !== lockPart)];
      Object.assign(hull, dockPose(parent, door, hull, lockPart));
      parent.route = [];
      parent.leaving = null;
      state.hulls.push(hull);
      state.links.push({ a: { hull: parent.id, part: door.id }, b: { hull: hull.id, part: lockPart.id } });
      state.topology++;
      return { ok: true, made: { type: 'ship', ship: numberOf(hull) } };
    }
    case 'expandDepot': {
      const account = state.accounts[seat];
      const next = EXPANSIONS[account.level];
      if (!next) return no('depotMax');
      const cost = bag(next.cost);
      if (cost.some((n, g) => n > freeGoods(state, seat, g))) return no('noGoods');
      cost.forEach((n, g) => {
        account.stock[g] -= n;
        state.ledger.consumed[g] += n;
      });
      account.capacity += next.adds;
      account.level++;
      return done;
    }
    case 'placeOrder': {
      const { kind, side, qty, limit, stop, maxSpend } = command;
      const placed = placeOrder(state, seat, {
        kind,
        side,
        good: indexOf[command.good],
        qty,
        limit,
        stop,
        maxSpend,
      });
      if (!placed.ok) return no(placed.code);
      const { order } = placed;
      const open = order.state === 'open' || order.state === 'waiting' ? order.qty - order.filled : 0;
      return {
        ok: true,
        made: { type: 'order', order: open ? order.id : null, filled: order.filled, cash: order.cash, open },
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
      const ships = command.ships.map(own);
      if (ships.some((h) => !h)) return no('noShip');
      for (const hull of ships as Hull[]) {
        hull.stance = command.stance;
        if (command.stance !== 'hold') continue;
        hull.route = hull.route.filter((w) => w.kind !== 'attack');
        hull.target = null;
      }
      return done;
    }
    case 'attack': {
      for (const n of command.ships) {
        const problem = grounded(own(n));
        // A station has no thrusters, but its guns still take a target.
        if (problem && problem !== 'noThrust') return no(problem);
        if (!planOf(own(n)!).guns.length) return no('noWeapon');
      }
      if (own(command.target)) return no('ownShip');
      // Only what the player can see right now can be picked.
      const contact = corp.contacts.find((c) => c.id === command.target && c.live);
      const target = contact && hullOf(state, contact.hull);
      if (!contact || !target) return no('noTarget');
      if (isProtected(state.world, contact)) return no('protected');
      if (state.tick < state.corps[contact.owner].truce) return no('truce');
      const part = partOf(target, command.module);
      if (!part || part.phase === 'planned') return no('noModule');
      for (const n of command.ships) {
        const hull = own(n)!;
        // Someone who orders an attack wants the guns to fire.
        if (hull.stance === 'hold') hull.stance = 'defend';
        const point: Waypoint = {
          kind: 'attack',
          x: contact.x,
          y: contact.y,
          heading: headingTo(contact.x - hull.x, contact.y - hull.y),
          target: contact.hull,
          aim: part.id,
        };
        head(hull, point, false);
      }
      return done;
    }
  }
}

const reaches = (state: State, hull: Hull, id: number) => {
  const deposit = state.deposits.find((d) => d.id === id);
  return !!deposit && planOf(hull).miners.some((arm) => working(arm) && inRange(hull, arm, deposit));
};
/** Why a ship cannot take flight orders, or null. */
function grounded(hull: Hull | undefined): RejectCode | null {
  if (!hull) return 'noShip';
  if (hull.building) return 'unfinished';
  if (!hasCommand(hull)) return 'noCommand';
  return planOf(hull).thrusters.some((p) => p.on) ? null : 'noThrust';
}
const full = (hull: Hull, queue: boolean) => (queue && hull.route.length >= MAX_ROUTE ? 'routeFull' : null);

function head(hull: Hull, point: Waypoint, queue: boolean) {
  if (!queue) {
    hull.route = [];
    hull.leaving = null;
    if (hull.mining !== null && (point.kind !== 'mine' || point.target !== hull.mining)) hull.mining = null;
  }
  hull.route.push(point);
}
function travel(from: { x: number; y: number }, x: number, y: number, still: number) {
  return from.x === x && from.y === y ? still : headingTo(x - from.x, y - from.y);
}

/** What robots could carry off a ship: holds and finished goods in its bins. */
function available(hull: Hull): Bag {
  const sum = cargoOf(hull);
  for (const part of hull.parts)
    if (part.phase === 'built' && part.output) for (let g = 0; g < KINDS; g++) sum[g] += part.output[g];
  return sum;
}

/** True when a new outline would reach into a docked ship. */
function blocked(state: State, hull: Hull, parts: Part[]): boolean {
  const grown = { ...hull, parts, revision: -1 };
  return linksOf(state, hull).some((l) => {
    const [here, there] = l.a.hull === hull.id ? [l.a, l.b] : [l.b, l.a];
    const other = hullOf(state, there.hull);
    const door = partOf(hull, here.part),
      lock = other && partOf(other, there.part);
    if (!other || !door || !lock) return false;
    const alone = { ...state, links: [] };
    return !fitsBeside(alone, grown, door, other, lock);
  });
}

/** Starts taking a part away. One that never received anything just disappears. */
function drop(hull: Hull, part: Part) {
  if (part.phase === 'planned' && !total(part.made)) {
    hull.parts = hull.parts.filter((p) => p !== part);
    return;
  }
  const half = part.phase === 'planned';
  part.phase = 'removing';
  // Nothing to take apart yet, only materials to carry back.
  part.work = half ? defOf(part).work * 5 : 0;
  if (part.factory?.left) {
    // A running batch falls back into its ingredients.
    const batch = BATCHES[part.factory.good!]!;
    batch.inputs.forEach((n, g) => (part.input![g] += n * part.factory!.runs));
    part.factory.left = 0;
  }
}
