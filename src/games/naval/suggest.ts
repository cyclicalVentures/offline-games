import type { NavalGame } from './game';
import type { Build, Order, Room } from './model';
import { isPort, isStrait } from './chart';
import { finishBeat, gunAndWinchBeats, hasCargo, inGunRange, lightCard } from './combat';
import { SLOTS } from './model';
import { buildCost } from './systems';

/** Evaluate public positions and the current captain's readings. Equal choices
 * are sorted clockwise from this captain's Home, including target ships. */
export function suggestOrder(g: NavalGame, slot: number): Order {
  const ship = g.ships[slot],
    idle = g.idle(slot),
    n = g.ships.length,
    center = g.sites.length - 1;
  const home = g.sites.find((s) => s.kind === 'home' && s.owner === slot)!.id;
  if (g.round === 1) return { ...idle, path: [home + 2], lift: true };
  const relative = (id: number) => (id === center ? center : (id - home + center) % center);
  const routes = g
    .routes(slot)
    .sort(
      (a, b) =>
        a.length - b.length ||
        relative(a.at(-1) ?? ship.site) - relative(b.at(-1) ?? ship.site) ||
        relative(a[0] ?? ship.site) - relative(b[0] ?? ship.site),
    );
  const seen = new Set<number>(),
    card = g.objective(),
    next = g.objective(1),
    aboard = g.fleet(slot).length;
  const rivals = g.ships
    .filter((s) => s.slot !== slot)
    .sort((a, b) => b.vp - a.vp || ((a.slot - slot + n) % n) - ((b.slot - slot + n) % n));
  let best = idle,
    top = -Infinity;
  for (const path of routes) {
    const id = path.at(-1) ?? ship.site;
    if (seen.has(id)) continue;
    seen.add(id);
    if (path.length === 2 && (ship.energy < 1 || ship.broken.includes('engine'))) continue;
    const site = g.sites[id],
      move = Number(path.length === 2),
      time = gunAndWinchBeats(ship, aboard, path.length);
    const order: Order = { ...idle, path };
    let value = -path.length * 0.6,
      energy = ship.energy - move;
    const canLift = energy > 0 && !ship.broken.includes('winch');
    const capture =
      canLift && isPort(site) && site.owner !== slot && finishBeat(g, ship, site, time.winchBeat) <= 4;
    const delivery =
      id === center &&
      lightCard(card) &&
      time.winchBeat <= 4 &&
      canLift &&
      hasCargo({ ...ship, energy: energy - 1 }, card);
    if (delivery || capture) {
      order.lift = true;
      energy--;
      if (delivery) value += 60 - time.winchBeat * 3;
      else {
        value +=
          10 -
          finishBeat(g, ship, site, time.winchBeat) +
          (site.kind === 'station' && ship.energy < 3 ? 4 : 0);
        if (card?.id === 'raid' && site.owner !== null) value += 35;
        if (
          card?.id === 'strait' &&
          g.edges.some(
            ([a, b]) =>
              isStrait(g.sites, a, b) &&
              ((a === id && g.sites[b].owner === slot) || (b === id && g.sites[a].owner === slot)),
          )
        )
          value += 32;
      }
    }
    const target = rivals.find((r) => inGunRange(g, ship, id, r.site));
    if (
      target &&
      energy > 0 &&
      !ship.broken.includes('guns') &&
      time.gunBeat <= 4 &&
      !(delivery && card?.id === 'last' && energy < 2)
    ) {
      const reading = g.reading(slot, target.slot);
      let room: Room = lightCard(card) || isPort(site) ? 'winch' : 'guns';
      if (card?.id === 'broadside') room = reading?.deck[2] === 'armor' ? 'engine' : 'guns';
      if (reading?.current && reading.broken.includes(room))
        room = (['guns', 'winch', 'engine'] as const).find((r) => !reading.broken.includes(r)) ?? room;
      order.fire = { target: target.slot, room };
      value += card?.id === 'broadside' ? 38 - time.gunBeat * 2 : 3;
    }
    if (lightCard(next) && id === center) value += 12;
    if (site.owner === slot || capture) {
      const plan: Build[] = [
        { slot: 'fore', module: 'bunks' },
        { slot: 'mid', module: 'capacitor' },
        { slot: 'aft', module: 'turbine' },
      ];
      const build = plan.find((b) => typeof b === 'object' && ship.deck[SLOTS.indexOf(b.slot)] !== b.module);
      if (build && ship.titanium >= buildCost(build)) {
        order.build = build;
        value += card?.id === 'shipyard' ? 42 : 5;
      } else if (card?.id === 'shipyard' && ship.titanium >= 2) {
        order.build = { slot: 'fore', module: 'armor' };
        value += 42;
      }
    }
    if (id === home && ship.broken.length) value += ship.broken.length * 4;
    if (value > top) {
      best = order;
      top = value;
    }
  }
  return best;
}
