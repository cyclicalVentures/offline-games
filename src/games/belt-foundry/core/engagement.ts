import { headingTo, type CombatView, type Command, type RejectCode, type Tick, type WaypointView } from '../shared';
import { automationCommand } from './automation';
import { stopMovement } from './automation-movement';
import { canOrderDrills } from './drill-attack';
import { hullOf, partOf, planOf, working } from './hull';
import { notify } from './notices';
import { grounded, head, type Answer } from './orders';
import { MAX_ROUTE } from './rules';
import { inFight } from './staff';
import type { AutomationJob, Contact, Hull, State, Waypoint } from './state';

/**
 * A player's attack order, apart from where the ship flies. `hull.route` is always what the pilot does now: the chase,
 * a manual pose, or the plan. Everything that is not there on a ship without a fight behind it.
 */
export interface Combat {
  attack?: { target: number; aim: number; /** The player has the helm. */ manual?: true };
  paused?: {
    route: Waypoint[];
    /** Movement jobs that this fight paused. */
    jobs?: number[];
    /** What the ship was flying to a wreck for. */
    rescue?: number;
    claim?: number;
  };
  ended?: { why: 'destroyed' | 'lost'; target: number; aim: number; tick: Tick };
}

// Up to 71 an attack replaced the route, and the next flight order replaced the attack.
let legacy = false;
export function withRoutes71<T>(play: () => T): T {
  const previous = legacy;
  legacy = true;
  try { return play(); } finally { legacy = previous; }
}

const COMBAT = ['pursue', 'endAttack', 'resumeRoute'] as const;
type CombatOrder = Extract<Command, { type: (typeof COMBAT)[number] }>;
export const isCombatOrder = (command: Command): command is CombatOrder => (COMBAT as readonly string[]).includes(command.type);

const done: Answer = { ok: true, made: null };
const no = (code: RejectCode): Answer => ({ ok: false, code });

/** The module a ship has orders to attack, whoever has the helm. */
export function attackOrder({ route: [order], combat }: Hull): Pick<Waypoint, 'kind' | 'target' | 'aim'> | false | undefined {
  if (order?.kind === 'attack') return order;
  return !legacy && combat?.attack && { kind: 'attack', target: combat.attack.target, aim: combat.attack.aim };
}

const armed = (state: State, hull: Hull) => planOf(hull).guns.some(working) || canOrderDrills(state, hull);
const contactOf = (state: State, hull: Hull, target: number): Contact | undefined =>
  state.corps[hull.owner].contacts.find((c) => c.hull === target);

/** Leaves nothing behind once it says nothing any more. */
function tidy(hull: Hull) {
  const { combat } = hull;
  if (combat?.paused && !combat.paused.route.length && !combat.paused.jobs?.length) delete combat.paused;
  if (combat && !Object.keys(combat).length) delete hull.combat;
}

/** Only the plan. The pilot works out the way, the braking and what is in between again from where the ship is then. */
const planned = ({ kind, x, y, heading, target, opening, free, autoHeading }: Waypoint): Waypoint => ({
  kind, x, y, heading, target,
  ...(opening && { opening }),
  ...(free && { free }),
  ...(autoHeading && { autoHeading }),
});

/** What an attack that is about to begin takes the ship away from, with an older plan that still waits behind it. */
function interrupted(state: State, hull: Hull): Combat['paused'] {
  const older = hull.combat?.paused;
  const jobs = (hull.automation?.jobs ?? []).filter((j) => j.plan.kind !== 'industry');
  // The waypoint of an automatic leg belongs to its job, which picks its own way again. A pose from the last fight is no plan.
  const mine = hull.route.slice(jobs.some((j) => j.movement?.leg) ? 1 : 0).filter((w) => !w.maneuver && w.kind !== 'attack');
  // A rival that fired first has paused the jobs already.
  const fight = inFight(state, hull);
  const stopped = jobs.filter((j) => !j.paused || (fight && j.movement?.pause === 'threat')).map((j) => j.id);
  const rescue = hull.rescue ?? older?.rescue;
  const claim = mine.some((w) => w.kind === 'move' && w.target === hull.claim) ? hull.claim : older?.claim;
  return {
    route: [...mine.map(planned), ...(older?.route ?? [])].slice(0, MAX_ROUTE),
    jobs: [...new Set([...(older?.jobs ?? []), ...stopped])],
    ...(rescue !== undefined && { rescue }),
    ...(claim !== undefined && { claim }),
  };
}

/**
 * Carries out one order of a seat with what it means for a standing attack and for the plan that waits behind it.
 * Rivals plan their own way back and keep the plain orders.
 */
export function ordered(state: State, seat: number, command: Command, apply: (command: Command) => Answer): Answer {
  const hull = 'ship' in command && typeof command.ship === 'number' ? hullOf(state, command.ship) : undefined;
  if (legacy || !hull || hull.owner !== seat || !state.corps[seat].human) return apply(command);
  const attack = hull.combat?.attack;
  if (command.type === 'attack') {
    // Another target in the same fight interrupts nothing new.
    const paused = attack ? hull.combat!.paused : interrupted(state, hull);
    const answer = apply(command);
    if (!answer.ok) return answer;
    hull.combat = { attack: { target: command.target, aim: command.module }, ...(paused && { paused }) };
    tidy(hull);
    return answer;
  }
  if (!hull.combat) return apply(command);
  const { route } = hull;
  // A chase is no waypoint to take back.
  if (attack && !attack.manual && command.type === 'undoWaypoint') {
    hull.route = [];
    const answer = apply(command);
    hull.route = route;
    return answer;
  }
  // A stop for later goes to the end of the plan. The ship stays where the fight has it.
  if (attack && (command.type === 'mine' || command.type === 'visitDepot') && command.queue) {
    const paused = (hull.combat.paused ??= { route: [] });
    hull.route = paused.route;
    const answer = apply(command);
    paused.route = hull.route;
    hull.route = route;
    tidy(hull);
    return answer;
  }
  const [previous] = route;
  // The first pose takes over from the chase. More of them can follow it.
  const answer = apply(attack && !attack.manual && command.type === 'move' ? { ...command, queue: false } : command);
  if (!answer.ok) return answer;
  switch (command.type) {
    case 'stop':
      delete hull.combat;
      break;
    case 'setStance':
      if (attack && command.stance === 'hold') endAttack(hull);
      break;
    case 'move':
      if (attack) {
        attack.manual = true;
        hull.route.at(-1)!.maneuver = true;
      } else delete hull.combat.ended;
      break;
    case 'mine':
    case 'visitDepot':
    case 'claim':
    case 'rescue':
      // Any other order that sends the ship away breaks the attack off. Bots can take a wreck beside it during one.
      if (hull.route[0] === previous) break;
      delete hull.combat.attack;
      delete hull.combat.ended;
      if (attack) hull.target = null;
  }
  tidy(hull);
  return answer;
}

/** Drops the target. A chase ends there. A pose that the player chose is still flown to. */
function endAttack(hull: Hull) {
  if (!hull.combat!.attack!.manual) hull.route = [];
  delete hull.combat!.attack;
  hull.target = null;
}

export function combatOrder(state: State, seat: number, command: CombatOrder): Answer {
  const hull = hullOf(state, command.ship);
  if (hull?.owner !== seat) return no('noShip');
  const { combat } = hull;
  const attack = combat?.attack;
  switch (command.type) {
    case 'pursue': {
      if (!attack?.manual) return no('nothingToDo');
      const problem = grounded(hull);
      if (problem) return no(problem);
      if (!armed(state, hull)) return no('noWeapon');
      const contact = contactOf(state, hull, attack.target);
      if (!contact || (!contact.live && !contact.marked)) return no('noTarget');
      const { x, y } = contact;
      head(hull, { kind: 'attack', x, y, heading: headingTo(x - hull.x, y - hull.y), target: attack.target, aim: attack.aim }, false);
      delete attack.manual;
      return done;
    }
    case 'endAttack':
      if (!attack) return no('nothingToDo');
      endAttack(hull);
      tidy(hull);
      return done;
    case 'resumeRoute': {
      if (attack) return no('attackOn');
      const paused = combat?.paused;
      const jobs = waiting(hull);
      if (!paused || (!paused.route.length && !jobs.length)) return no('nothingToDo');
      if (paused.route.length) {
        const problem = grounded(hull);
        if (problem) return no(problem);
        // A job that was started by hand since then gives the helm back and waits, as for any route of the player.
        for (const job of hull.automation?.jobs ?? []) if (job.movement?.leg) stopMovement(state, hull, job);
        hull.route = paused.route;
        delete hull.rescue;
        if (paused.rescue !== undefined) hull.rescue = paused.rescue;
        if (paused.claim !== undefined) hull.claim ??= paused.claim;
      }
      for (const { id } of jobs) automationCommand(state, hull, { type: 'automationJob', ship: hull.id, job: id, action: 'resume' }, () => null);
      delete hull.combat;
      return done;
    }
  }
}
/** Those a player took away or started again by hand meanwhile do not wait any more. */
const waiting = (hull: Hull): AutomationJob[] =>
  (hull.combat?.paused?.jobs ?? []).flatMap((id) => hull.automation?.jobs.find((j) => j.id === id && j.paused) ?? []);

/** Ends an attack whose target is gone before the pilot or a gunner goes by it again. Nothing starts by itself after that. */
export function runEngagements(state: State) {
  if (legacy) return;
  for (const hull of state.hulls) {
    const attack = hull.combat?.attack;
    if (!attack) continue;
    const contact = contactOf(state, hull, attack.target);
    const target = hullOf(state, attack.target);
    // Whatever happens to it out of sight, all that its attacker learns is that it is not where it was.
    const why = contact?.live ? (target && partOf(target, attack.aim) ? null : 'destroyed') : contact?.marked ? null : 'lost';
    if (why) {
      const { target, aim } = attack;
      endAttack(hull);
      hull.combat!.ended = { why, target, aim, tick: state.tick };
      notify(state, hull.owner, { code: 'targetGone', urgent: false, ship: hull.id });
    }
    // The pilot gave up the chase because nothing aboard can harm the target now. Bots may repair that.
    else if (!attack.manual && hull.route[0]?.kind !== 'attack') attack.manual = true;
  }
}

/** Gives a player's attack from an older save the state it has now. What was queued behind it becomes the plan. */
export function adoptAttacks(state: State) {
  for (const hull of state.hulls) {
    // An older game that opened a newer save knew nothing of these, and went on without them.
    delete hull.combat?.attack;
    delete hull.combat?.ended;
    const [order, ...later] = hull.route;
    if (order?.kind === 'attack' && state.corps[hull.owner].human) {
      const { paused } = hull.combat ?? {};
      hull.combat = {
        attack: { target: order.target!, aim: order.aim! },
        paused: { ...paused, route: [...later.map(planned), ...(paused?.route ?? [])].slice(0, MAX_ROUTE) },
      };
      hull.route = [order];
    }
    tidy(hull);
  }
}

/** For its owner alone. `route` describes waypoints as it does for the running route. */
export function combatView(state: State, hull: Hull, route: (points: readonly Waypoint[]) => WaypointView[]): CombatView | undefined {
  const { attack, paused, ended } = hull.combat ?? {};
  const jobs = waiting(hull).map((j) => j.id);
  const view: CombatView = {
    ...(attack && {
      attack: {
        ship: attack.target,
        module: attack.aim,
        helm: attack.manual ? 'manual' : 'pursue',
        visible: !!contactOf(state, hull, attack.target)?.live,
        armed: armed(state, hull),
      },
    }),
    ...(paused && (paused.route.length || jobs.length) && { paused: { route: route(paused.route), jobs } }),
    ...(ended && { ended: { why: ended.why, ship: ended.target, module: ended.aim, at: ended.tick } }),
  };
  return Object.keys(view).length ? view : undefined;
}
