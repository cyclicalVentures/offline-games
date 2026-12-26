import { MODULES, isProtected, type Command, type ModuleDef, type OwnShipView, type RivalShipView } from '../../../src/games/belt-foundry/shared';
import { homeward, isSafe, newMind, survey } from '../../../src/games/belt-foundry/core/rivals/first/survey';
import { dangers, healthOf, war } from '../../../src/games/belt-foundry/core/rivals/first/war';
import * as survey2 from '../../../src/games/belt-foundry/core/rivals/survey';
import * as war2 from '../../../src/games/belt-foundry/core/rivals/war';
import { PACE } from '../../../src/games/belt-foundry/core/rivals/purse';
import type { Captain } from './duel';
import { TUNING, foresee, type Tuning } from '../../../src/games/belt-foundry/core/rivals/foresee';

/** Ways to lead one ship through a fight. All of them know only the view of their seat and answer with commands. */

const defOf = (type: keyof typeof MODULES): ModuleDef => MODULES[type];

/** The rival of 0.13.0, as if it had just decided to attack. After that it is on its own, break-off and way home included. */
export const today = (): Captain => {
  const mind = newMind();
  let strength = -1,
    fled = -1e9;
  return (view, me, them) => {
    const s = survey(view, mind);
    if (!s || !view.ships[me]) return [];
    if (strength < 0)
      mind.war = { ship: me, target: them, why: 'lead', since: view.tick, health: healthOf(s.ship), prize: null, mark: { health: 1e9, tick: view.tick } };
    const hit = strength >= 0 && healthOf(s.ship) < strength - 30;
    strength = healthOf(s.ship);
    const list = war(s);
    // From travel.ts: hurt, with somebody stronger about, it goes home.
    if (hit && !mind.war && !isSafe(s, s.ship) && view.tick - fled > 600 && dangers(s).length && !list.length) {
      fled = view.tick;
      return [homeward(s, me)];
    }
    return list;
  };
};

/** The present rival, as if it had just decided to attack: the game's own code, not a copy of it. */
export const present = (): Captain => {
  const mind = survey2.newMind();
  let strength = -1,
    fled = -1e9;
  return (view, me, them) => {
    const s = survey2.survey(view, mind);
    if (!s || !view.ships[me]) return [];
    if (strength < 0)
      mind.war = { ship: me, target: them, why: 'lead', since: view.tick, health: war2.healthOf(s.ship), prize: null, mark: { health: 1e9, tick: view.tick }, aimed: -1e9, looks: 0, bad: 0, foes: 0, rooms: 0 };
    const hit = strength >= 0 && war2.healthOf(s.ship) < strength - 30;
    strength = war2.healthOf(s.ship);
    const list = [...war2.war(s)];
    list.unshift(...war2.stations(s, !!mind.war));
    if (hit && !mind.war && !survey2.isSafe(s, s.ship) && view.tick - fled > 600 && war2.dangers(s).length && !list.some((c) => c.type === 'move')) {
      fled = view.tick;
      return [...list, survey2.homeward(s, me)];
    }
    return list;
  };
};

export interface Ways {
  /** Machines that do not help in a fight rest, and guns, shields and the cabin get their goods first. */
  ready: boolean;
  /** What it goes for: guns in the order of the list, the cabin, or whatever silences them soonest. */
  aim: 'list' | 'cabin' | 'soonest';
  /**
   * When it breaks off: never, when 40% of the ship is gone, or when the forecast says that it loses clearly. With `once`
   * the forecast has a say in the first 5 seconds only, and after that it stays until 40% of the ship is gone.
   */
  off: 'never' | 'today' | 'forecast' | 'once';
  /** Below this forecast it breaks off. */
  limit?: number;
  tuning?: Tuning;
}
const RESTING = new Set(['fab1', 'fab2', 'fab3', 'drill', 'radar']);

export const better =
  ({ ready, aim, off, limit = -0.35, tuning = TUNING }: Ways) =>
  (): Captain => {
    const memory = { prepared: false, aim: -1, since: -1, away: false, whole: 0, bad: 0, looks: 0 };
    return (view, me, them) => {
      const ship = view.ships[me] as OwnShipView | undefined;
      const foe = view.ships[them] as RivalShipView | undefined;
      if (!ship?.own) return [];
      const list: Command[] = [];
      memory.whole ||= healthOf(ship);
      if (ready && !memory.prepared) {
        memory.prepared = true;
        for (const [id, m] of Object.entries(ship.modules)) {
          const { weapon, shield } = defOf(m.type);
          if (weapon || shield || m.type === 'command') list.push({ type: 'setPriority', ship: me, module: Number(id), priority: 'high' });
          else if (RESTING.has(m.type) && m.on) list.push({ type: 'setActive', ship: me, module: Number(id), on: false });
        }
      }
      if (memory.away) return list;
      const home = view.map.zones[view.seat];
      const leave = (): Command[] => {
        memory.away = true;
        return [...list, { type: 'move', ship: me, x: Math.round(home.x), y: Math.round(home.y), heading: null, queue: false }];
      };
      if (!foe || foe.own) {
        const last = view.contacts[them];
        if (!last || isProtected(view.map, last) || ship.route.length) return list;
        return [...list, { type: 'move', ship: me, x: last.x, y: last.y, heading: null, queue: false }];
      }
      const guess = foresee([ship], [foe], tuning);
      if ((off === 'today' || off === 'once') && healthOf(ship) < memory.whole * 0.6) return leave();
      if (off === 'forecast' || (off === 'once' && memory.looks++ < 3)) {
        // Twice in a row, so that one bad look does not end a good fight.
        memory.bad = guess.score < limit ? memory.bad + 1 : 0;
        if (memory.bad >= 2) return leave();
      }
      const works = Object.entries(foe.modules).filter(([, m]) => m.health >= 30);
      const guns = works.filter(([, m]) => defOf(m.type).weapon?.damage);
      const cabin = works.find(([, m]) => m.type === 'command');
      const pick = aim === 'cabin' ? cabin : aim === 'list' ? (guns[0] ?? cabin) : (works.find(([id]) => Number(id) === guess.aim?.module) ?? guns[0] ?? cabin);
      if (!pick) return list;
      const [now] = ship.route;
      const old = now?.kind === 'attack' && now.target === them ? foe.modules[now.module!] : undefined;
      // It stays with what it has begun until that is silent, unless there is something clearly better for a while.
      const keep = old && old.health >= 30 && (aim !== 'soonest' || view.tick - memory.since < 60);
      if (keep || (old && now.module === Number(pick[0]))) return list;
      memory.since = view.tick;
      return [...list, { type: 'attack', ship: me, target: them, module: Number(pick[0]) }];
    };
  };
/**
 * The same with no more orders than a rival has in the game. Attacks and ways come first. What is left goes to the rooms, in
 * the order in which the game's own code names them, or room after room in the order they were built.
 */
export const limited =
  (ways: Ways, order: 'as named' | 'as built') =>
  (): Captain => {
    const lead = better({ ...ways, ready: false })();
    let have = PACE.each * PACE.room,
      tick = -1;
    return (view, me, them) => {
      if (tick >= 0) have = Math.min(PACE.each * PACE.room, have + view.tick - tick);
      tick = view.tick;
      const list = lead(view, me, them);
      const ship = view.ships[me];
      const rooms = ship?.own ? war2.stations({ id: me, ship }, true) : [];
      if (order === 'as built') rooms.sort((a, b) => (a as { module: number }).module - (b as { module: number }).module);
      const all = [...list, ...rooms.slice(0, Math.max(0, Math.floor(have / PACE.each) - list.length))];
      have -= all.length * PACE.each;
      return all;
    };
  };
export const idle = (): Captain => () => [];
