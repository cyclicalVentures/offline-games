import {
  CELL,
  MODULES,
  PROJECT,
  aimProblem,
  flightTime,
  isProject,
  isProtected,
  type Command,
  type CorpView,
  type Good,
  type ModuleDef,
  type ModuleId,
  type OwnShipView,
  type RivalShipView,
  type ShipView,
  type View,
} from '../../shared';
import { foresee, type Forecast, type Look } from './foresee';
import { far, homeward, type Survey } from './survey';
import { LOOT, RISKS, aboard, holds, oreOfGood, raid } from './worth';

/** The fight a rival picked. */
export interface War {
  /** Its ship that fights, and the one it goes for. */
  ship: number;
  target: number;
  /** They dig where it wants to, they are ahead in the race, they carry goods and are weaker, or they shot first. */
  why: 'ore' | 'lead' | 'raid' | 'answer';
  since: number;
  /** Strength of the fighting ship when it began. */
  health: number;
  /** The project module it is shooting at. */
  prize: ModuleId | null;
  /** The least strength it has seen the target with, and when that was. */
  mark: { health: number; tick: number };
  /** Since when it has been aiming at the module it aims at. */
  aimed: number;
  /** Looks it took at the odds, how many of them in a row were hopeless, and the most ships it was up against. */
  looks: number;
  bad: number;
  foes: number;
  /** Storage rooms the target had when it began, and the ore it took to be in them. */
  rooms: number;
  hold?: number;
}

/**
 * What the forecast has to say before it starts a fight, from -1, lost without doing any harm, to 1, won without a
 * scratch. Whoever is about to lose the race takes more of a risk, and so does whoever is shot at.
 */
const LEAST = { ore: 0.2, scarce: 0, lead: 0.1, late: -0.5, answer: -0.2 };
/** Whoever runs does not turn round for this long. The odds may look good again, but it has just lost too much. */
const RUNS = 600;
/** Below this a fight is hopeless. It asks that in its first looks only: whoever doubts every even fight loses it. */
const HOPELESS = -0.8;
const FIRST = 3;
/** Ticks one fight lasts at most, and the peace after one that went well and one that did not. */
const LASTS = 1800;
const PEACE = { won: 3600, over: 2400 };
/** Steel it wants in its storage rooms before it starts anything, on top of what the guns have loaded. */
export const AMMO = 40;
/** Damage a second of its own guns from which it thinks of raids: two guns and the beam it began with. */
export const STRONG = 40;
/** Seconds of flight to somebody it goes for that it sees, and to where it last saw somebody who has to be stopped. */
const REACH = 30;
const HUNT = 60;
/** Ore in so few rocks that it knows of is worth a fight between equals. */
const FEW = 2;
/** Somebody this far ahead has to be stopped, in project modules, and with two of them done much less is enough. */
export const AHEAD = 0.9;
const NEARLY = 0.2;
/** Ships this close to each other fight as one. */
const TOGETHER = 90 * CELL;
/** How long it holds a grudge and keeps clear of a stronger ship. */
export const FEUD = 1800;
/** A module it aims at stays its aim for this long, unless that falls silent. */
const STEADY = 60;
/** It looks this many ships over in one go, nearest first. */
const MOST = 4;

/** On its way round a rock or its own other ship no harm gets done, and that is no reason to give up yet. */
const comingRound = ({ modules }: Survey['ship']) =>
  Object.values(modules).some((m) => m.status.blockers.some((b) => b.code === 'rockInWay' || b.code === 'shipInWay'));

/** What falls out of a ship drifts about as far as this. */
const SPREAD = 60 * CELL;
/** Without any harm done for this long an attack is no use. */
const VAIN = 400;

const defOf = (type: keyof typeof MODULES): ModuleDef => MODULES[type];
/** Below this a module does not work. */
const WORKS = 30;

export const healthOf = (ship: Pick<ShipView, 'modules'>) =>
  Object.values(ship.modules).reduce((n, m) => n + (m.health * defOf(m.type).integrity) / 100, 0);
/** Damage a second that a ship can do. Its own guns need steel aboard, and nobody can tell that of others. */
export function firepower(ship: ShipView): number {
  const steel = !ship.own || (ship.cargo.stock.steel ?? 0) > 0;
  return Object.values(ship.modules).reduce((n, m) => {
    const { weapon } = defOf(m.type);
    return m.health >= WORKS && weapon?.damage && (steel || !weapon.steel || loaded(m)) ? n + weapon.damage / weapon.reload : n;
  }, 0);
}
const loaded = (m: ShipView['modules'][number]) => 'input' in m && (m.input?.stock.steel ?? 0) > 0;
export const armed = (ship: ShipView) => firepower(ship) > 0;

interface Foe {
  id: number;
  ship: RivalShipView;
}
const others = ({ view }: Survey): Foe[] =>
  Object.entries(view.ships).flatMap(([id, ship]) => (ship.own || ship.derelict ? [] : [{ id: Number(id), ship }]));
export const inTheOpen = (view: View, id: number) => {
  const ship = view.ships[id];
  const [first] = Object.keys(ship?.modules ?? {});
  return first !== undefined && aimProblem(view, id, Number(first)) === null;
};

/** How it would go if it fought around a ship with everything that is near, and against whom. */
export interface Outlook extends Forecast {
  foes: Foe[];
}
/** What its own guns look like when some of them have nothing to shoot with. */
function asSeen(ship: OwnShipView): Look {
  if ((ship.cargo.stock.steel ?? 0) > 0) return ship;
  const modules = Object.fromEntries(
    Object.entries(ship.modules).map(([id, m]) => [id, defOf(m.type).weapon?.steel && !loaded(m) ? { ...m, health: 1 } : m]),
  );
  return { ...ship, modules };
}
export function outlook(s: Survey, target: RivalShipView, fighter: OwnShipView): Outlook {
  const with_ = [s.ship, ...(s.guard ? [s.guard.ship] : [])].filter((o) => o === fighter || far(o, target) < TOGETHER);
  const foes = others(s).filter(({ ship }) => ship === target || (ship.owner === target.owner && far(ship, target) < TOGETHER));
  return { ...foresee(with_.map(asSeen), foes.map((f) => f.ship)), foes };
}
/** How much of the project a company has, from 0 to 3. Everybody knows that of everybody. */
export const progress = ({ project }: CorpView) =>
  PROJECT.reduce((n, type) => n + project[type].installed / Math.max(1, project[type].needed), 0);

/**
 * Once nobody shoots back: the module the fight is about. Null when that is done. Its bots mend a silent gun within
 * a minute, so whoever shot first loses the cabin as well, and with it the way back into the fight.
 */
function spoils({ why, rooms }: War, { modules }: RivalShipView, project: boolean): ModuleId | null {
  const list = Object.entries(modules).map(([id, m]) => ({ id: Number(id), ...m }));
  const working = (test: (m: (typeof list)[0]) => unknown) => list.find((m) => m.health >= WORKS && test(m))?.id ?? null;
  if (why === 'ore') return working((m) => defOf(m.type).drill);
  if (why === 'raid') {
    const left = list.filter(holds);
    const most = Math.max(...left.filter((m) => m.health >= WORKS).map(holds));
    return rooms - left.length < LOOT ? working((m) => holds(m) === most) : null;
  }
  const parts = list.filter((m) => isProject(m.type)).sort((a, b) => a.health - b.health || a.id - b.id);
  if (why === 'lead' && project) return null;
  return (why === 'lead' ? parts[0]?.id : undefined) ?? working((m) => m.type === 'command');
}

/** Reads the news for who shot at it. */
function listen({ view, mind }: Survey) {
  for (const n of Object.values(view.feed)) {
    if (n.code !== 'attacked' || n.seat === undefined || n.tick <= mind.heard) continue;
    mind.feuds[n.seat] = n.tick;
  }
  mind.heard = view.tick;
}
export const inFeud = ({ view, mind }: Survey, owner: number, within = FEUD) =>
  view.tick - (mind.feuds[owner] ?? -1e9) < within;

/** Whether a company has to be stopped, or it wins. Everybody sees how far everybody's project is. */
export const ahead = ({ corps, seat }: View, owner: number): boolean => {
  // A pirate contact has no project and cannot win the race.
  if (!corps[owner]) return false;
  const theirs = progress(corps[owner]),
    lead = theirs - progress(corps[seat]);
  return owner !== seat && !corps[owner].conceded && (lead >= AHEAD || (theirs >= 2 && lead >= NEARLY));
};
const daring = ({ corps }: View, owner: number) => (progress(corps[owner]) >= 2 ? LEAST.late : LEAST.lead);
/** Ready to begin a fight: steel aboard, nothing broken, and out of the peace after the last one. */
export const ready = ({ view, mind }: Survey, ship: OwnShipView) =>
  view.tick >= mind.peace && armed(ship) && (ship.cargo.stock.steel ?? 0) >= AMMO && Object.values(ship.modules).every((m) => m.health >= 60);

/** Armed ships in sight that shot at this company lately and are too strong to stay near. */
export const dangers = (s: Survey): RivalShipView[] =>
  others(s)
    .filter(({ id, ship }) => inFeud(s, ship.owner) && inTheOpen(s.view, id) && armed(ship))
    .sort((a, b) => far(a.ship, s.ship) - far(b.ship, s.ship) || a.id - b.id)
    .slice(0, MOST)
    .flatMap(({ ship }) => (outlook(s, ship, s.ship).score < LEAST.answer ? [ship] : []));

/** In a fight these only take bots and energy away from guns and shields. */
const RESTING = new Set<string>(['fab1', 'fab2', 'fab3', 'drill', 'radar']);
/**
 * Gets a ship ready for a fight, and back to work after it. The first ones matter most, for there may not be orders left
 * for all at once: shields and guns before a fight, and the machines after it.
 */
export function stations({ id, ship }: { id: number; ship: OwnShipView }, fights: boolean): Command[] {
  const first: Command[] = [],
    rest: Command[] = [],
    switches: Command[] = [];
  for (const [key, m] of Object.entries(ship.modules)) {
    const module = Number(key);
    const on = !(fights && RESTING.has(m.type));
    if (m.on !== on) switches.push({ type: 'setActive', ship: id, module, on });
    const { weapon, shield } = defOf(m.type);
    if (!weapon && !shield && m.type !== 'command') continue;
    const priority = fights ? 'high' : 'medium';
    if (m.priority !== priority) (weapon || shield ? first : rest).push({ type: 'setPriority', ship: id, module, priority });
  }
  return fights ? [...first, ...switches, ...rest] : [...switches, ...first, ...rest];
}

/**
 * Whether to fight, whom and how long. It fights with its second ship if it has
 * one, and else with the main ship. Returns the orders for that ship.
 */
export function war(s: Survey): Command[] {
  listen(s);
  const fighter = s.guard ?? { id: s.id, ship: s.ship };
  return s.mind.war ? lead(s, s.mind.war, fighter) : start(s, fighter);
}

type Fighter = NonNullable<Survey['guard']>;
/** After a raid: what there may be left in the rooms that still stand, by what fell out of the others. */
function count({ view, mind }: Survey, { rooms, hold = 0 }: War, target: RivalShipView) {
  const now = Object.values(target.modules).filter(holds).length;
  if (now >= rooms) return;
  const out = Object.values(view.piles).reduce((n, p) => (far(p, target) < SPREAD ? n + p.n * oreOfGood(p.good) : n), 0);
  // Some of that may be aboard already, so it takes no less than half of what it thought at first.
  mind.hauls[target.owner] = { tick: view.tick, left: Math.round(now * Math.max(out / (rooms - now), hold / rooms / 2)) };
}
function lead(s: Survey, war: War, fighter: Fighter): Command[] {
  const { view, mind, id } = s;
  const own = war.ship === fighter.id ? fighter : null;
  const target = view.ships[war.target];
  const end = (peace: number): Command[] => {
    if (target && !target.own) count(s, war, target);
    mind.war = null;
    mind.peace = view.tick + peace;
    return own && own.ship.route[0]?.kind === 'attack' ? [{ type: 'stop', ship: own.id }] : [];
  };
  if (!own || view.tick - war.since > LASTS) return end(PEACE.over);
  if (!target || target.own) {
    // Out of sight it follows to where they were last seen, while they are ahead.
    const last = view.contacts[war.target];
    if (war.why !== 'lead' || !last || isProtected(view.map, last)) return end(PEACE.over);
    if (own.ship.route.length) return [];
    return [{ type: 'move', ship: own.id, x: last.x, y: last.y, heading: null, queue: false }];
  }
  if (target.derelict || !inTheOpen(view, war.target)) return end(PEACE.over);
  const guess = outlook(s, target, own.ship);
  const theirs = guess.foes.filter(({ ship }) => armed(ship));
  // Empty guns end it as well, but nobody has to run from somebody without any.
  if (!armed(own.ship) && !theirs.length) return end(PEACE.over);
  // One more of them is a new fight to think about.
  if (theirs.length > war.foes) Object.assign(war, { looks: 0, bad: 0, foes: theirs.length });
  if (war.looks < FIRST) {
    war.looks++;
    war.bad = guess.score < HOPELESS ? war.bad + 1 : 0;
  }
  if (war.bad >= 2 || healthOf(own.ship) < war.health * (1 - RISKS)) {
    end(PEACE.over);
    if (own.id === id) Object.assign(mind, { errand: { kind: 'home', target: 0, since: view.tick }, fled: view.tick });
    return [homeward(s, own.id)];
  }
  const left = guess.foes.reduce((n, { ship }) => n + healthOf(ship), 0);
  if (left < war.mark.health - 20) war.mark = { health: left, tick: view.tick };
  else if (view.tick - war.mark.tick > (comingRound(own.ship) ? 2 * VAIN : VAIN)) return end(PEACE.over);

  const attack = (at: number, module: number): Command[] => {
    const [now] = own.ship.route;
    if (now?.kind === 'attack' && now.target === at && now.module === module) return [];
    war.aimed = view.tick;
    return [{ type: 'attack', ship: own.id, target: at, module }];
  };
  // First whatever makes them fall silent soonest. It stays with one module until that is done or it knows clearly better.
  if (theirs.length && guess.aim) {
    const [now] = own.ship.route;
    const old = now?.kind === 'attack' ? guess.foes.find((f) => f.id === now.target)?.ship.modules[now.module!] : undefined;
    if (old && old.health >= WORKS && view.tick - war.aimed < STEADY) return [];
    return attack(guess.foes[guess.aim.ship].id, guess.aim.module);
  }
  // One project module at a time. Taking one out is enough to stay in the race.
  const module = spoils(war, target, war.prize !== null && !target.modules[war.prize]);
  if (module === null) return end(PEACE.won);
  if (isProject(target.modules[module].type)) war.prize = module;
  return attack(war.target, module);
}

/** How far that is depends on the ship: a big one takes twice as long as a new one. */
const within = (ship: OwnShipView, to: { x: number; y: number }, seconds: number) => (flightTime(ship.handling, far(ship, to)) ?? Infinity) <= seconds;

function start(s: Survey, fighter: Fighter): Command[] {
  const { view, mind, id, ship } = s;
  const { tick, corps, seat, rocks } = view;
  const begin = (target: number, why: War['why']) => {
    const aim = view.ships[target];
    mind.war = {
      ship: fighter.id,
      target,
      why,
      since: tick,
      health: healthOf(fighter.ship),
      prize: null,
      mark: { health: 1e9, tick },
      aimed: tick - STEADY,
      looks: 0,
      bad: 0,
      foes: 0,
      rooms: Object.values(view.ships[target]?.modules ?? {}).filter(holds).length,
      hold: aim && !aim.own ? Math.round(aboard(s, target, aim)) : 0,
    };
    // The rock it was at is still good afterwards.
    if (fighter.id === id) mind.errand = { kind: 'idle', target: 0, since: tick };
    return lead(s, mind.war, fighter);
  };
  if (!armed(fighter.ship) || corps[seat].truce !== null || isProtected(view.map, fighter.ship)) return [];
  // It starts nothing with a ship that is hurt or out of steel. Whoever is shot at cannot choose.
  const can = s.difficulty !== 'relaxed' && ready(s, fighter.ship);
  const runs = fighter.id === id && tick - mind.fled < RUNS;
  const strong = firepower(fighter.ship) >= STRONG && Object.values(fighter.ship.modules).some((m) => defOf(m.type).shield);
  const goal = mind.errand.kind === 'mine' ? rocks[mind.errand.target] : undefined;
  const few = (g: Good) => s.wants[g] && Object.values(rocks).filter((r) => r.ores.includes(g)).length <= FEW;
  /** They dig where it is going to dig itself, or at ore that is hardly anywhere. */
  const digs = (them: RivalShipView): 'here' | 'scarce' | null => {
    if (!Object.values(them.modules).some((m) => m.running && defOf(m.type).drill)) return null;
    const at = Object.values(rocks).filter((r) => far(them, r) < r.radius + 45 * CELL);
    if (at.some((r) => r.ores.some(few))) return 'scarce';
    return goal && at.some((r) => far(r, goal) < 60 * CELL) ? 'here' : null;
  };
  const best: { target: number; why: War['why']; worth: number } = { target: 0, why: 'ore', worth: 0 };
  const near = others(s)
    .filter((o) => within(fighter.ship, o.ship, REACH) && inTheOpen(view, o.id))
    .sort((a, b) => far(a.ship, fighter.ship) - far(b.ship, fighter.ship) || a.id - b.id)
    .slice(0, MOST);
  for (const { id: other, ship: them } of near) {
    const reasons: { why: War['why']; least: number; worth: number }[] = [];
    if (!runs && inFeud(s, them.owner, 150) && far(them, ship) < TOGETHER && armed(them)) reasons.push({ why: 'answer', least: LEAST.answer, worth: 3 });
    if (can) {
      if (ahead(view, them.owner) && Object.values(them.modules).some((m) => isProject(m.type)))
        reasons.push({ why: 'lead', least: daring(view, them.owner), worth: 2 });
      const dug = digs(them);
      if (dug) reasons.push({ why: 'ore', least: dug === 'scarce' ? LEAST.scarce : LEAST.ore, worth: 1 });
    }
    const robs = can && strong && Object.values(them.modules).some(holds);
    if (!reasons.length && !robs) continue;
    const guess = outlook(s, them, fighter.ship);
    const { score } = guess;
    // Goods are worth a fight as long as its own work would not bring more in the same time.
    const net = robs ? raid(s, other, them, fighter.ship, guess, fighter.id === id).net : 0;
    if (net > 0) reasons.push({ why: 'raid', least: -1, worth: Math.min(0.9, 0.4 + net / 2000) });
    for (const { why, least, worth } of reasons)
      if (score >= least && worth + score / 2 > best.worth) Object.assign(best, { target: other, why, worth: worth + score / 2 });
  }
  if (best.worth) return begin(best.target, best.why);
  // Somebody has to be stopped, and it knows where they were a moment ago.
  if (!can || mind.goal.kind !== 'raid') return [];
  for (const [other, c] of Object.entries(view.contacts)) {
    if (!ahead(view, c.owner) || corps[c.owner].truce !== null) continue;
    if (tick - c.seen > 2400 || isProtected(view.map, c) || !within(fighter.ship, c, HUNT)) continue;
    return begin(Number(other), 'lead');
  }
  return [];
}
