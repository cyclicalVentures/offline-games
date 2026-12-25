import {
  CELL,
  MODULES,
  distance,
  isProtected,
  targetsOn,
  type Command,
  type ModuleId,
  type ModuleType,
  type RivalModuleView,
  type RivalShipView,
  type ShipId,
} from '../../shared';
import { STEEL } from '../bag';
import { hold, waits, type Mind } from './mind';
import { STYLES, type Style } from './styles';
import type { Survey } from './survey';
import { trace } from './trace';

/** What anyone can read off a ship in sight: damage a second, and how much it takes to break it. */
interface Might {
  fire: number;
  hull: number;
}
type Seen = Pick<RivalModuleView, 'type' | 'built' | 'health'>;
export function mightOf(modules: Iterable<Seen>): Might {
  const might = { fire: 0, hull: 0 };
  for (const { type, built, health } of modules) {
    if (!built || !health) continue;
    const { integrity, weapon, shield, energy } = MODULES[type];
    might.hull += (integrity * health) / 100;
    if (shield) might.hull += energy!.store / shield.energyPerDamage;
    if (weapon) might.fire += weapon.damage / weapon.reload;
  }
  return might;
}
/** How a fight should end. Above one the first side has the better of it. */
const odds = (a: Might, b: Might) => (b.fire ? (a.fire * a.hull) / (b.fire * b.hull) : a.fire ? Infinity : 1);

/** Ticks a company counts as hostile after it fired, and how long it takes to be sure that it stopped. */
const HOSTILE = 3000,
  CEASED = 150;
/** Cells within which it looks for ships to rob. */
const NEAR = 70;
/** Longest fight, and longest wait in a protected zone, in ticks. */
const FIGHT = 750,
  HIDE = 600;
/** No robbing before this tick, nor so soon after the last time. */
const PEACE = 6000,
  REST = 3000;
/** Seconds before the end when it stops wishing for more. */
const LAST = 300;
/** Lead in strength it wants before it starts a fight itself. */
const BULLY = 1.3;

type Rival = [id: ShipId, ship: RivalShipView];

/**
 * Handles other ships: runs from guns that are too strong, stands up to the
 * rest, and robs weaker ships if that is its style. Null when there is nothing
 * to fear or to gain, so that it goes on with its work.
 */
export function guard(s: Survey, mind: Mind): Command[] | null {
  const { view, ship, tick } = s;
  const { errand } = mind;
  const style = STYLES[mind.style];
  for (const { code, seat, tick } of Object.values(view.feed))
    if (code === 'attacked' && seat !== undefined) mind.foes[seat] = Math.max(mind.foes[seat] ?? 0, tick);
  const rivals = Object.entries(view.ships).flatMap(([id, other]): Rival[] =>
    other.own ? [] : [[Number(id), other]],
  );
  const own = mightOf(Object.values(ship.modules));
  const far = ([, other]: Rival) => distance(ship.x, ship.y, other.x, other.y) / CELL;
  const since = ([, { owner }]: Rival) => tick - (mind.foes[owner] ?? -Infinity);
  // Working next to someone who once fired is no reason to run. Being fired at is.
  const near = rivals.filter((r) => since(r) < CEASED && mightOf(Object.values(r[1].modules)).fire > 0);
  const them = mightOf(near.flatMap(([, other]) => Object.values(other.modules)));
  const chance = near.length ? odds(own, them) : Infinity;
  const sheltered = isProtected(view.map, ship);
  const calm = () => {
    mind.errand = { kind: 'idle', since: tick };
    return null;
  };

  if (errand.kind === 'flee') {
    if (!sheltered && ship.route.length && tick - errand.since < FIGHT) return [];
    // The works go on in there. It comes out when they have left, or tries another way.
    return sheltered && near.length && tick - errand.since < HIDE ? [] : calm();
  }
  if (near.length && !sheltered && chance < style.nerve) {
    const way = refuge(s);
    say(s, [{ name: 'flee', score: 1 / chance }], 'flee');
    mind.errand = { kind: 'flee', since: tick };
    return [{ type: 'move', moves: [{ ship: s.id, ...way, heading: null }], queue: false }];
  }

  if (errand.kind === 'fight') {
    const target = rivals.find(([id]) => id === errand.target);
    const over =
      !ship.route.length ||
      tick - errand.since > FIGHT ||
      own.hull < errand.hull * 0.75 ||
      !loaded(s) ||
      (target && far(target) > 90);
    if (!over) return [];
    hold(mind, 'raid', tick + REST);
    calm();
    return ship.route.length ? [{ type: 'stop', ship: s.id }] : null;
  }
  if (!own.fire || sheltered || !loaded(s)) return null;
  const attack = (target: ShipId, rob: boolean): Command[] | null => {
    const module = aimAt(s, target, rob);
    if (module === null) return null;
    mind.errand = { kind: 'fight', target, since: tick, hull: own.hull };
    return [{ type: 'attack', ships: [s.id], target, module }];
  };
  const open = ([, other]: Rival) => {
    const { truce } = view.corps[other.owner];
    return !isProtected(view.map, other) && (truce === null || truce <= tick);
  };
  const [attacker] = near.filter(open).sort((a, b) => far(a) - far(b));
  if (attacker) {
    say(s, [{ name: 'fight back', score: chance }], 'fight back');
    return attack(attacker[0], false);
  }

  if (!style.raids || tick < PEACE || waits(mind, 'raid', tick)) return null;
  // The closer someone is to winning, the more there is to take and to stop.
  const prey = rivals
    .filter((r) => open(r) && far(r) < NEAR)
    .map(([id, other]) => {
      const lead = Object.values(view.corps[other.owner].project).filter((p) => p.online).length;
      const might = mightOf(Object.values(other.modules));
      return { id, score: odds(own, might) >= BULLY ? 1 + lead + 20 / (20 + might.fire) : 0 };
    })
    .filter((p) => p.score)
    .sort((a, b) => b.score - a.score || a.id - b.id);
  if (!prey.length) return null;
  say(
    s,
    prey.map((p) => ({ name: 'rob ' + p.id, score: p.score })),
    'rob ' + prey[0].id,
  );
  return attack(prey[0].id, true);
}

/** The module it goes for: a gun that still works when it defends itself, cargo when it robs. */
function aimAt({ view }: Survey, target: ShipId, rob: boolean): ModuleId | null {
  const { modules } = view.ships[target] as RivalShipView;
  const rank = ({ type, health }: RivalModuleView) => {
    const { weapon, hold = 0, group, sight } = MODULES[type];
    if (rob && hold) return -hold;
    if (!rob && weapon && weapon.kind !== 'interceptor' && health >= 30) return 0;
    if (group === 'structure') return 4;
    return group === 'core' && sight ? 1 : group === 'movement' ? 2 : 3;
  };
  const [best] = targetsOn(view, target).sort(
    (a, b) => rank(modules[a]) - rank(modules[b]) || modules[a].health - modules[b].health || a - b,
  );
  return best ?? null;
}

const say = (s: Survey, options: { name: string; score: number }[], choice: string) =>
  trace.listen?.({ seat: s.view.seat, tick: s.tick, about: 'fight', options, choice });

/** True while at least one gun has what it needs to fire. */
const loaded = (s: Survey) =>
  s.parts.some(({ module, def }) => {
    if (!def.weapon || !module.built || !module.health || !module.on) return false;
    const { steel, energy } = def.weapon;
    return (module.energy?.stored ?? 0) >= energy && (!steel || (module.input?.steel ?? 0) >= steel);
  }) &&
  (s.aboard[STEEL] > 2 || !s.parts.some((p) => p.def.weapon?.steel));

/** The closest place where nobody may fire, a little inside its edge. */
function refuge({ view, ship }: Survey) {
  const { depot, zones } = view.map;
  const places = [{ x: depot.x, y: depot.y, radius: depot.safe }, ...Object.values(zones)];
  const [best] = places
    .map(({ x, y, radius }) => {
      const far = Math.max(1, distance(ship.x, ship.y, x, y));
      const inside = Math.min(1, (radius - 8 * CELL) / far);
      return {
        way: Math.max(0, far - radius),
        x: Math.round(x + (ship.x - x) * inside),
        y: Math.round(y + (ship.y - y) * inside),
      };
    })
    .sort((a, b) => a.way - b.way);
  return { x: best.x, y: best.y };
}

/** Modules it wants beside the project's, by its style and by what others did to it, less what it has. */
export function wishes(s: Survey, mind: Mind): Style['likes'] {
  // Close to the end nothing is worth a delay any more.
  if (mind.finish < LAST) return {};
  const likes = { ...STYLES[mind.style].likes };
  if (Object.values(mind.foes).some((at) => s.tick - at < 2 * HOSTILE)) {
    likes.lightShield ??= [1, 80];
    likes.lightCannon ??= [1, 60];
  }
  for (const [type, [count, seconds]] of Object.entries(likes) as [ModuleType, [number, number]][]) {
    const left = count - s.parts.filter((p) => p.module.type === type).length;
    if (left > 0) likes[type] = [left, seconds];
    else delete likes[type];
  }
  return likes;
}
