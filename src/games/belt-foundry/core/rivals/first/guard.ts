import {
  CELL,
  GOODS,
  MODULES,
  replayingFlight39,
  TURN,
  cosine,
  distance,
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
} from '../../../shared';
import { far, homeward, isSafe, type Mind, type Survey } from './survey';
import { unseen } from './travel';
import { across, down, put } from './growth';
import { AMMO, FEUD, healthOf, progress } from './war';

/**
 * A rival's second ship: the one everybody started with up to 0.21.0, plus a gun and a shield.
 * It keeps the drill, so that it can go on as the main ship if that is lost. Nothing is in the
 * way of what the main ship builds later.
 */
const formerGuard: Blueprint = {
  name: 'Warden',
  modules: [
    ...across(0, -5, 1), ...down(-5, -2, -1), ...down(-5, 1, 4), put('corridor', 1, -1),
    put('thruster', -7, -2, 2), put('thruster', -7, 2, 2),
    put('quarters', -4, -2), put('command', -1, -2), put('reactor', -4, 1), put('smallStorage', -2, 1),
    put('airlock', 1, 1, 1), put('drill', 2, -1), put('beam', 1, -2), put('cannon', -7, 4, 2), put('shield', -6, 0),
    put('wedge', 2, 1), put('wedge', -6, -1, 2), put('wedge', -6, 1, 2),
  ],
};
const newGuard: Blueprint = {
  name: 'Warden',
  modules: [
    ...across(0, -5, 1), ...down(-5, -2, -1), ...down(-5, 1, 4), put('corridor', 1, -1),
    put('thruster', -7, -2, 2), put('thruster', -7, 2, 2),
    put('quarters', -4, -2), put('command', -1, -2), put('reactor', -4, 1), put('smallStorage', -2, 1),
    put('corridor', 1, 1), put('airlock', 1, 2, 1), put('reactionWheel', 2, 1),
    put('drill', 2, -1), put('beam', 1, -2), put('cannon', -7, 4, 2), put('shield', -6, 0),
    put('wedge', -6, -1, 2), put('wedge', -6, 1, 2),
  ],
};
export const GUARD: Blueprint = {
  name: newGuard.name,
  get modules() { return replayingFlight39() ? formerGuard.modules : newGuard.modules; },
};
/** Strength of all its modules together when it is new. */
const strength = () => GUARD.modules.reduce((n, m) => n + MODULES[m.type].integrity, 0);
/** It builds no more than this many in a match, and waits this long after the last one. */
const MOST = 2;
const AGAIN = 6000;
/** A half built one is given up after this long. */
const PATIENCE = 2400;
/** Steel its bots bring the second ship, whenever that has less than it needs for a fight. */
export const STEEL = 60;
/** How far it lets the main ship get away, and how close it goes. */
const LEASH = 75 * CELL;

/**
 * Whether a second ship is worth its price now: somebody shot at it, somebody armed
 * and as far as itself is about, or it needs ore that is nowhere to be seen, and two
 * ships search better than one.
 */
export function wantsGuard(view: View, mind: Mind, ship: OwnShipView, left: number, wary: boolean, search: boolean): boolean {
  const { tick, corps, seat } = view;
  if (mind.guards >= MOST || tick - mind.laid < AGAIN) return false;
  // First a ship that can make everything itself, and not any more when the project is nearly done.
  if (!Object.values(ship.modules).some((m) => MODULES[m.type].fab?.tier === 3) || left <= 2) return false;
  if (ship.cargo.slots - ship.cargo.used < 6) return false;
  if (Object.values(mind.feuds).some((t) => tick - t < FEUD * 3)) return true;
  if (search) return true;
  const mine = progress(corps[seat]);
  return wary && Object.values(corps).some((c, i) => i !== seat && !c.conceded && progress(c) >= mine);
}

/** Free places around a ship, `out` world units from its middle, the first one away from what is nearest. */
function* around({ view }: Survey, ship: OwnShipView, out: number, room: number): Generator<Cell> {
  const solid = [...Object.values(view.rocks), ...Object.values(view.ships).filter((o) => o !== ship)];
  const [near] = [...solid].sort((a, b) => far(ship, a) - a.radius - far(ship, b) + b.radius);
  const away = near ? headingTo(ship.x - near.x, ship.y - near.y) : 0;
  for (let i = 0; i < 12; i++) {
    const angle = away + (((i % 2 ? 1 : -1) * Math.ceil(i / 2) * TURN) / 12);
    const spot = { x: Math.round(ship.x + cosine(angle) * out), y: Math.round(ship.y + sine(angle) * out) };
    if (solid.every((o) => distance(o.x, o.y, spot.x, spot.y) > o.radius + room)) yield spot;
  }
}

/** Lays the second ship out as soon as everything for it is aboard, and gives up on one that gets nowhere. */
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
  const has = (Object.entries(next.bill) as [Good, number][]).every(
    ([g, n]) => (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0) >= n,
  );
  if (!has) return [];
  const spots = [...around(s, ship, ship.radius + 14 * CELL, 13 * CELL)];
  if (!spots.length) return [];
  const { x, y } = spots[mind.tries % spots.length];
  return [{ type: 'buildShip', near: id, x, y, heading: ship.heading, blueprint: GUARD }];
}

/** What the second ship does while it is not fighting. */
export function escort(s: Survey): Command[] {
  const { view, mind, guard, ship, id } = s;
  if (!guard) return [];
  const { ship: own, id: me } = guard;
  const list: Command[] = [];
  if (own.collect) list.push({ type: 'setCollect', ship: me, on: false });
  if (mind.war?.ship === me) return list;
  const go = (at: Cell): Command[] => [
    ...list,
    { type: 'move', ship: me, x: Math.round(at.x), y: Math.round(at.y), heading: null, queue: false },
  ];
  const beside = own.near.ships.includes(id);
  // Steel for its gun and for repairs, whenever the main ship can spare some.
  const steel = own.cargo.stock.steel ?? 0;
  const flows = Object.entries(view.me.transfers).filter(([, t]) => t.from === id && t.to === me);
  for (const [key, t] of flows)
    if (t.state !== 'moving' && t.state !== 'outOfRange') list.push({ type: 'cancelTransfer', transfer: Number(key) });
  // Towards the end it is worth more in goods than as a ship: what the main ship is short of goes over.
  if (beside && s.scarce.length && s.slots > 1 && !Object.values(view.me.transfers).some((t) => t.from === me)) {
    const goods: Stock = {};
    for (const good of GOODS) {
      const n = Math.min((own.cargo.stock[good] ?? 0) - (own.cargo.held[good] ?? 0), s.use[good] ?? 0);
      if (n > 0) goods[good] = n;
    }
    if (units(goods)) return [...list, { type: 'transfer', from: me, to: id, goods }];
  }
  const free = (ship.cargo.stock.steel ?? 0) - (ship.cargo.held.steel ?? 0);
  if (beside && !flows.length && steel < AMMO && free >= 10 && !s.scarce.length)
    list.push({ type: 'transfer', from: id, to: me, goods: { steel: Math.min(free, STEEL - steel) } });

  const hurt = Object.keys(own.modules).length < GUARD.modules.length || Object.values(own.modules).some((m) => m.health < 80);
  // Badly hurt and hunted it goes where nobody can shoot.
  const weak = healthOf(own) < strength() * 0.6;
  if (weak && !isSafe(s, own) && Object.values(mind.feuds).some((t) => view.tick - t < 600))
    return own.route.length ? list : [...list, homeward(s, me)];
  // Ore that nobody knows a place for: it looks for some, as long as nobody is after them.
  if (s.scarce.length && !hurt && steel >= 20 && !Object.values(mind.feuds).some((t) => view.tick - t < FEUD)) {
    if (own.route.length) return list;
    const spot = unseen(view, own);
    if (spot) return go(spot);
  }
  const stop = ship.route.at(-1);
  const anchor = stop ? { x: stop.x, y: stop.y } : ship;
  const goal = own.route.at(-1) ?? own;
  if (distance(goal.x, goal.y, anchor.x, anchor.y) < LEASH) return list;
  const [spot] = around(s, { ...ship, ...anchor }, ship.radius + 26 * CELL, own.radius + 5 * CELL);
  return go(spot ?? { x: anchor.x + 40 * CELL, y: anchor.y });
}
