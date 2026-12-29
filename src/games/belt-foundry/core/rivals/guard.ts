import {
  CELL,
  GOODS,
  MODULES,
  TURN,
  coreBill,
  cosine,
  distance,
  isProject,
  headingTo,
  sine,
  units,
  type Blueprint,
  type Cell,
  type Command,
  type Good,
  type OwnShipView,
  type Stock,
  type View,
} from '../../shared';
import { FRONTS } from './design';
import { frontOf } from './goals';
import { GROWTH, shipAfter, type Step } from './growth';
import { helm, type Branches } from './helm';
import { far, homeward, isSafe, type Mind, type Survey } from './survey';
import { unseen } from './travel';
import { AMMO, FEUD, healthOf, stations } from './war';

/**
 * A rival's second ship: the first one with a gun and a shield, and everything where the main ship has it too, so
 * that it can go on as the main ship if that is lost.
 */
const ARMED: readonly Step[] = [
  GROWTH[0],
  { name: 'way to the gun', modules: [{ type: 'corridor', x: 2, y: -2, rot: 0 }] },
  ...GROWTH.filter((s) => s.name === 'a gun' || s.name === 'a shield'),
];
export const GUARD: Blueprint = { name: 'Warden', modules: shipAfter(ARMED) };
/** Strength of all its modules together when it is new. */
const strength = () => GUARD.modules.reduce((n, m) => n + MODULES[m.type].integrity, 0);
/** It builds no more than this many in a match, and waits this long after the last one. */
const MOST = 2;
const AGAIN = 6000;
/** A half built one is given up after this long. */
const PATIENCE = 2400;
/** Steel its bots bring the second ship, whenever that has less than it needs for a fight. */
export const STEEL = 60;
/** How far it lets the main ship get away. As long as it is not finished, bots have to get across. */
const LEASH = 75 * CELL;
const SHORT = 45 * CELL;

/**
 * Whether a second ship is worth its price now: somebody shoots at it, and its own ship has every gun, shield and plate
 * there is a place for. As long as there is one left, that does more for less. And not any more once it builds the project.
 */
export function wantsGuard(view: View, mind: Mind, ship: OwnShipView): boolean {
  const { tick } = view;
  if (mind.guards >= MOST || tick - mind.laid < AGAIN) return false;
  if (ship.cargo.slots - ship.cargo.used < 6 || Object.values(ship.modules).some((m) => isProject(m.type))) return false;
  return frontOf(ship) === FRONTS.length - 1 && Object.values(mind.feuds).some((t) => tick - t < FEUD * 3);
}

/** Free places around a ship, `out` world units from its middle, the first one away from what is nearest. */
export function* around({ view }: Survey, ship: OwnShipView, out: number, room: number): Generator<Cell> {
  const solid = [...Object.values(view.rocks), ...Object.values(view.ships).filter((o) => o !== ship)];
  const [near] = [...solid].sort((a, b) => far(ship, a) - a.radius - far(ship, b) + b.radius);
  const away = near ? headingTo(ship.x - near.x, ship.y - near.y) : 0;
  for (let i = 0; i < 12; i++) {
    const angle = away + (((i % 2 ? 1 : -1) * Math.ceil(i / 2) * TURN) / 12);
    const spot = { x: Math.round(ship.x + cosine(angle) * out), y: Math.round(ship.y + sine(angle) * out) };
    if (solid.every((o) => distance(o.x, o.y, spot.x, spot.y) > o.radius + room)) yield spot;
  }
}

/** What has to be in reach before anybody may lay this ship out: its cabin, an airlock, quarters, a reactor, a thruster and the ways between them. */
export const coreOfGuard = (project: View['project']): Stock => coreBill(GUARD.modules, project);

/** Lays the second ship out as soon as its core is aboard. The rest comes while it is built. Gives up on one that gets nowhere. */
export function layOut(s: Survey): Command[] {
  const { view, mind, id, ship, site, guard, steps, stock } = s;
  if (site) {
    // The main ship has to have the rest, or be about to.
    const bill = steps[0]?.step.name === 'second ship' ? steps[0].bill : {};
    const short = (Object.entries(bill) as [Good, number][]).some(([g, n]) => stock[g] < n);
    if (view.tick - mind.laid < (short ? 600 : PATIENCE)) return [];
    return [{ type: 'cancelRefit', ship: site.id }];
  }
  const [next] = steps;
  if (guard || next?.step.name !== 'second ship' || ship.route.some((w) => w.kind !== 'mine')) return [];
  // Bots cannot build while the ship flies off.
  if (!ship.still) return [];
  // What is still in the machines or in hands does not count, so it would be turned down and asked for again.
  const has = (Object.entries(next.bill) as [Good, number][]).every(
    ([g, n]) => (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0) >= n,
  );
  if (!has) return [];
  const spots = [...around(s, ship, ship.radius + 14 * CELL, 13 * CELL)];
  if (!spots.length) return [];
  const { x, y } = spots[mind.tries % spots.length];
  return [{ type: 'buildShip', near: id, x, y, heading: ship.heading, blueprint: GUARD }];
}

/** Somebody shot at this company within so many ticks. */
const hunted = ({ mind, view }: Survey, within: number) => Object.values(mind.feuds).some((t) => view.tick - t < within);
interface Escort extends Survey {
  me: number;
  own: OwnShipView;
  /** Beside the main ship, where bots cross. */
  beside: boolean;
}
const underWay = (s: Escort) => s.own.route.length > 0;
const flyTo = ({ me }: Escort, at: Cell): Command[] => [{ type: 'move', ship: me, x: Math.round(at.x), y: Math.round(at.y), heading: null, queue: false }];

/** What the second ship does while it is not fighting. */
const DUTY: Branches<Escort> = {
  /** Towards the end it is worth more in goods than as a ship: what the main ship is short of goes over. */
  'hand over goods': ({ view, own, me, id, beside, scarce, slots, use }) => {
    if (!beside || !scarce.length || slots <= 1 || Object.values(view.me.transfers).some((t) => t.from === me)) return null;
    const goods: Stock = {};
    for (const good of GOODS) {
      const n = Math.min((own.cargo.stock[good] ?? 0) - (own.cargo.held[good] ?? 0), use[good] ?? 0);
      if (n > 0) goods[good] = n;
    }
    return units(goods) ? [{ type: 'transfer', from: me, to: id, goods }] : null;
  },
  /** Badly hurt and hunted it goes where nobody can shoot. */
  flee: (s) => {
    if (healthOf(s.own) >= strength() * 0.6 || isSafe(s, s.own) || !hunted(s, 600)) return null;
    return underWay(s) ? [] : [homeward(s, s.me)];
  },
  /** Ore that nobody knows a place for: it looks for some, as long as nobody is after them. */
  'look around': (s) => {
    const { own } = s;
    const parts = Object.values(own.modules);
    // The old Warden with a single long hold had three fewer parts.
    const whole = GUARD.modules.length - (parts.some((m) => m.type === 'storage') ? 3 : 0);
    const hurt = parts.length < whole || parts.some((m) => m.health < 80);
    if (!s.scarce.length || hurt || (own.cargo.stock.steel ?? 0) < 20 || hunted(s, FEUD)) return null;
    if (underWay(s)) return [];
    const spot = unseen(s.view, own);
    return spot && flyTo(s, spot);
  },
  follow: (s) => {
    const { ship, own } = s;
    const stop = ship.route.at(-1);
    const anchor = stop ? { x: stop.x, y: stop.y } : ship;
    const goal = own.route.at(-1) ?? own;
    if (distance(goal.x, goal.y, anchor.x, anchor.y) < (Object.keys(own.ghosts).length ? SHORT : LEASH)) return [];
    const [spot] = around(s, { ...ship, ...anchor }, ship.radius + 26 * CELL, own.radius + 5 * CELL);
    return flyTo(s, spot ?? { x: anchor.x + 40 * CELL, y: anchor.y });
  },
};

export function escort(s: Survey): Command[] {
  const { view, mind, guard, ship, id } = s;
  if (!guard) return [];
  const { ship: own, id: me } = guard;
  const list: Command[] = [];
  if (own.collect) list.push({ type: 'setCollect', ship: me, on: false });
  list.push(...stations(guard, mind.war?.ship === me));
  if (mind.war?.ship === me) {
    mind.duty.second = 'fight';
    return list;
  }
  const beside = own.near.ships.includes(id);
  // Steel for its gun and for repairs, whenever the main ship can spare some.
  const flows = Object.entries(view.me.transfers).filter(([, t]) => t.from === id && t.to === me);
  for (const [key, t] of flows)
    if (t.state !== 'moving' && t.state !== 'outOfRange') list.push({ type: 'cancelTransfer', transfer: Number(key) });
  const steel = own.cargo.stock.steel ?? 0;
  const free = (ship.cargo.stock.steel ?? 0) - (ship.cargo.held.steel ?? 0);
  const supply: Command[] =
    beside && !flows.length && steel < AMMO && free >= 10 && !s.scarce.length
      ? [{ type: 'transfer', from: id, to: me, goods: { steel: Math.min(free, STEEL - steel) } }]
      : [];
  return [...list, ...supply, ...helm({ ...s, me, own, beside }, 'second', DUTY)];
}
