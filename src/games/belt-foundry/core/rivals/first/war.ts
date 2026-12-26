import {
  CELL,
  MODULES,
  PROJECT,
  aimProblem,
  isProject,
  isProtected,
  type Command,
  type CorpView,
  type ModuleDef,
  type ModuleId,
  type RivalShipView,
  type ShipView,
  type View,
} from '../../../shared';
import { far, homeward, type Survey } from './survey';

/** The fight a rival picked. */
export interface War {
  /** Its ship that fights, and the one it goes for. */
  ship: number;
  target: number;
  /** They drill at the same rock, they are about to win, or they shot first. */
  why: 'ore' | 'lead' | 'answer';
  since: number;
  /** Strength of the fighting ship when it began. */
  health: number;
  /** The project module it is shooting at. */
  prize: ModuleId | null;
  /** The least strength it has seen the target with, and when that was. */
  mark: { health: number; tick: number };
}

/** Only worth it from these odds on. Whoever is about to lose the race takes more of a risk. */
const ODDS = { ore: 1.3, scarce: 1.1, lead: 1.1, late: 0.8, answer: 0.9 };
/** Odds at which it breaks a fight off, and how much of its ship it risks. */
const ENOUGH = { odds: 0.55, health: 0.6 };
/** Ticks one fight lasts at most, and the peace after one that went well and one that did not. */
const LASTS = 1800;
const PEACE = { won: 3600, over: 2400 };
/** Steel it wants in its storage rooms before it starts anything, on top of what the guns have loaded. */
export const AMMO = 40;
/** Ships this close to each other fight as one. */
const TOGETHER = 90 * CELL;
/** How long it holds a grudge and keeps clear of a stronger ship. */
export const FEUD = 1800;

/** On its way round a rock or its own other ship no harm gets done, and that is no reason to give up yet. */
const comingRound = ({ modules }: Survey['ship']) =>
  Object.values(modules).some((m) => m.status.blockers.some((b) => b.code === 'rockInWay' || b.code === 'shipInWay'));

/** Damage a second that one shield keeps up with. */
const SHIELD = 20;
/** Without any harm done for this long an attack is no use. */
const VAIN = 400;

const defOf = (type: keyof typeof MODULES): ModuleDef => MODULES[type];
/** Below this a module does not work. */
const WORKS = 30;

export const healthOf = (ship: ShipView) =>
  Object.values(ship.modules).reduce((n, m) => n + (m.health * defOf(m.type).integrity) / 100, 0);
/** What these ships can do together: damage a second, damage they can take, and shields. Anybody can see that much. */
export function force(ships: readonly ShipView[]) {
  let hits = 0,
    takes = 0,
    shields = 0;
  for (const ship of ships) {
    const steel = !ship.own || (ship.cargo.stock.steel ?? 0) > 0;
    for (const m of Object.values(ship.modules)) {
      const { integrity, weapon, shield } = defOf(m.type);
      takes += (m.health * integrity) / 100;
      if (m.health < WORKS) continue;
      if (weapon?.damage && (steel || !weapon.steel)) hits += weapon.damage / weapon.reload;
      if (shield) shields++;
    }
  }
  return { hits, takes, shields };
}
export const armed = (ship: ShipView) => force([ship]).hits > 0;
/** One gun gets little through one shield, two get most of it through. */
const through = (hits: number, shields: number) => (hits * hits) / Math.max(1, hits + SHIELD * shields);
const others = ({ view }: Survey) =>
  Object.entries(view.ships).flatMap(([id, ship]) => (ship.own || ship.derelict ? [] : [{ id: Number(id), ship }]));
export const inTheOpen = (view: View, id: number) => {
  const ship = view.ships[id];
  const [first] = Object.keys(ship?.modules ?? {});
  return first !== undefined && aimProblem(view, id, Number(first)) === null;
};
/** How a fight around a place would go. 1 is even, more is better for this company. */
function oddsAt(s: Survey, target: RivalShipView, fighter: ShipView): number {
  const with_ = [s.ship, ...(s.guard ? [s.guard.ship] : [])].filter((o) => o === fighter || far(o, target) < TOGETHER);
  const against = others(s).filter(({ ship }) => ship.owner === target.owner && far(ship, target) < TOGETHER);
  const we = force(with_),
    they = force(against.map(({ ship }) => ship));
  return (through(we.hits, they.shields) * we.takes) / Math.max(1, through(they.hits, we.shields) * they.takes);
}
/** How much of the project a company has, from 0 to 3. Everybody knows that of everybody. */
export const progress = ({ project }: CorpView) =>
  PROJECT.reduce((n, type) => n + project[type].installed / Math.max(1, project[type].needed), 0);

/** The module to go for: whatever shoots back first, then what the fight is about. Null when that is done. */
function aim({ why }: War, { modules }: RivalShipView, project: boolean): ModuleId | null {
  const list = Object.entries(modules).map(([id, m]) => ({ id: Number(id), ...m }));
  const working = (test: (def: ModuleDef) => unknown) => list.find((m) => m.health >= WORKS && test(defOf(m.type)));
  const gun = working((d) => d.weapon?.damage);
  if (gun) return gun.id;
  if (why === 'ore') return working((d) => d.drill)?.id ?? null;
  if (why === 'lead' && !project) {
    const [best] = list.filter((m) => isProject(m.type)).sort((a, b) => a.health - b.health || a.id - b.id);
    return best?.id ?? null;
  }
  return null;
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

/** Armed ships in sight that shot at this company lately and are too strong to stay near. */
export const dangers = (s: Survey): RivalShipView[] =>
  others(s).flatMap(({ id, ship }) =>
    inFeud(s, ship.owner) && inTheOpen(s.view, id) && armed(ship) && oddsAt(s, ship, s.ship) < ODDS.answer ? [ship] : [],
  );

/**
 * Whether to fight, whom and how long. It fights with its second ship if it has
 * one, and else with the main ship. Returns the orders for that ship.
 */
export function war(s: Survey): Command[] {
  const { view, mind, id, ship } = s;
  listen(s);
  const fighter = s.guard ?? { id, ship };
  if (mind.war) {
    const { war } = mind;
    const own = war.ship === fighter.id ? fighter : null;
    const target = view.ships[war.target];
    const end = (peace: number): Command[] => {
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
    // Empty guns end it as well, but nobody has to run from somebody without any.
    if (!armed(own.ship) && !armed(target)) return end(PEACE.over);
    if (oddsAt(s, target, own.ship) < ENOUGH.odds || healthOf(own.ship) < war.health * ENOUGH.health) {
      end(PEACE.over);
      if (own.id === id) mind.errand = { kind: 'home', target: 0, since: view.tick };
      return [homeward(s, own.id)];
    }
    const left = healthOf(target);
    if (left < war.mark.health - 20) war.mark = { health: left, tick: view.tick };
    else if (view.tick - war.mark.tick > (comingRound(own.ship) ? 2 * VAIN : VAIN)) return end(PEACE.over);
    // One project module at a time. Taking one out is enough to stay in the race.
    const module = aim(war, target, war.prize !== null && !target.modules[war.prize]);
    if (module === null) return end(PEACE.won);
    if (isProject(target.modules[module].type)) war.prize = module;
    const [now] = own.ship.route;
    if (now?.kind === 'attack' && now.target === war.target && now.module === module) return [];
    return [{ type: 'attack', ship: own.id, target: war.target, module }];
  }
  return start(s, fighter);
}

function start(s: Survey, fighter: { id: number; ship: Survey['ship'] }): Command[] {
  const { view, mind, id, ship } = s;
  const { tick, corps, seat } = view;
  const begin = (target: number, why: War['why']) => {
    mind.war = { ship: fighter.id, target, why, since: tick, health: healthOf(fighter.ship), prize: null, mark: { health: 1e9, tick } };
    // The rock it was at is still good afterwards.
    if (fighter.id === id) mind.errand = { kind: 'idle', target: 0, since: tick };
    return war(s);
  };
  // Not with a ship that is hurt, unarmed or out of steel, nor from where nobody can shoot.
  const ready =
    armed(fighter.ship) &&
    corps[seat].truce === null &&
    (fighter.ship.cargo.stock.steel ?? 0) >= AMMO &&
    Object.values(fighter.ship.modules).every((m) => m.health >= 60);
  if (!ready || isProtected(view.map, fighter.ship)) return [];
  const mine = progress(corps[seat]);
  const rock = mind.errand.kind === 'mine' ? view.rocks[mind.errand.target] : undefined;
  const scarce = !!rock?.ores.some((g) => s.soon[g] && Object.values(view.rocks).filter((r) => r.ores.includes(g)).length < 2);
  const best: { target: number; why: War['why']; worth: number } = { target: 0, why: 'ore', worth: 0 };
  const offer = (target: number, why: War['why'], odds: number, least: number) => {
    if (odds < least) return;
    const worth = (why === 'answer' ? 3 : why === 'lead' ? 2 : 1) + Math.min(odds, 4) / 5;
    if (worth > best.worth) Object.assign(best, { target, why, worth });
  };
  for (const { id: other, ship: them } of others(s)) {
    if (!inTheOpen(view, other) || far(them, fighter.ship) > 220 * CELL) continue;
    const odds = oddsAt(s, them, fighter.ship);
    if (inFeud(s, them.owner, 150) && far(them, ship) < TOGETHER && armed(them)) offer(other, 'answer', odds, ODDS.answer);
    if (tick < mind.peace) continue;
    const drills = Object.values(them.modules).some((m) => m.running && defOf(m.type).drill);
    if (rock && drills && far(them, rock) < rock.radius + 45 * CELL) offer(other, 'ore', odds, scarce ? ODDS.scarce : ODDS.ore);
    const lead = progress(corps[them.owner]);
    if (lead - mine >= 0.9 && Object.values(them.modules).some((m) => isProject(m.type)))
      offer(other, 'lead', odds, lead >= 2 ? ODDS.late : ODDS.lead);
  }
  if (best.worth) return begin(best.target, best.why);
  // Somebody is well ahead, and it knows where they were a moment ago.
  if (tick < mind.peace) return [];
  for (const [other, c] of Object.entries(view.contacts)) {
    const lead = progress(corps[c.owner]);
    if (lead < 1 || lead - mine < 0.9 || corps[c.owner].truce !== null) continue;
    if (tick - c.seen > 2400 || isProtected(view.map, c) || far(c, fighter.ship) > 450 * CELL) continue;
    if (fighter.id === id && force([ship]).hits < 30) continue;
    return begin(Number(other), 'lead');
  }
  return [];
}
