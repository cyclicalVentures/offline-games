import type { FleetGame } from './game';
import {
  ceasefire,
  craneAt,
  crewAt,
  isIsland,
  hasMiner,
  FLAGSHIP_BERTHS,
  isOutpost,
  LENGTHS,
  ownVessels,
  SYSTEMS,
  type Order,
  type Path,
  type Vessel,
  type VesselOrder,
} from './model';
import { captureDelay, energyFor } from './planning';
import { distances, inRange } from './map';
import { bill, FLEET, HULL_PATH, thrust, travelEnergy, weight } from './upgrades';

export type Style = 'mate' | 'builder' | 'fighter' | 'cautious';

function plot(game: FleetGame, slot: number, goal: number, energy: number, v?: Vessel, repaired = false) {
  const s = game.state,
    ship = s.ships[slot],
    start = v?.site ?? ship.site;
  const cost = v ? FLEET[v.kind].weight : weight(ship);
  const dist = distances(s, goal, slot);
  // A rival home is a legal flagship destination but can never be a shortcut.
  const distance = (end: number) => (end === goal ? 0 : dist[end]);
  return (
    game
      .routes(slot, v?.id)
      .filter(
        (p) =>
          travelEnergy(cost, p.length) <= energy &&
          (v || p.length < 2 || ((!ship.damage.engine || repaired) && thrust(ship) >= cost * 2)),
      )
      .sort((a, b) => distance(a.at(-1) ?? start) - distance(b.at(-1) ?? start) || a.length - b.length)[0] ??
    []
  );
}

export function defaultOrders(game: FleetGame, slot: number) {
  const o = game.idle(slot),
    s = game.state,
    ship = s.ships[slot];
  for (const [i, v] of ownVessels(s, slot).entries())
    if (v.kind === 'landing' && !v.damage && v.rubies)
      o.vessels[i].path = plot(game, slot, ship.home, ship.energy - energyFor(s, slot, o), v);
  return o;
}

export function firstMate(game: FleetGame, slot: number, style: Style = 'mate'): Order {
  const s = game.state,
    ship = s.ships[slot],
    fleet = ownVessels(s, slot),
    o = game.idle(slot);
  const apply = (edit: Partial<Order>) => {
    if (!game.preview(slot, { ...o, ...edit }).legal) return false;
    Object.assign(o, edit);
    return true;
  };
  const give = (i: number, edit: Partial<VesselOrder>) =>
    apply({ vessels: o.vessels.map((a, j) => (i === j ? { ...a, ...edit } : a)) });
  if (s.round === 1) {
    apply({ path: [ship.home + 2], crane: 'capture', builds: ['bot'] });
    give(0, { path: [ship.home + 3], capture: true, transfer: { with: 'flagship', count: 1 } });
    return o;
  }
  const peace = ceasefire(s),
    target = LENGTHS[s.length].target;
  const enoughAfloat = ship.vault + fleet.reduce((n, v) => n + v.rubies, ship.rubies) >= target;
  const fuel = () => ship.energy - energyFor(s, slot, o);
  for (const sys of SYSTEMS) {
    const d = ship.damage[sys];
    if (
      d &&
      ship.site !== ship.home &&
      ship.titanium >= bill(d.worth) &&
      (sys === 'crane' || sys === 'guns' || (sys === 'engine' && ship.rubies))
    )
      apply({ fixSystems: [...o.fixSystems, sys] });
  }
  for (const v of fleet) if (v.damage && ship.titanium >= 40) apply({ fixVessels: [...o.fixVessels, v.id] });
  const usable = (v: Vessel) => !v.damage || o.fixVessels.includes(v.id);
  const crew = crewAt(s, 'flagship', slot).length,
    ashore = crewAt(s, 'place', ship.site).length;
  if (s.places[ship.site].owner === slot) {
    if (ashore && ship.site === ship.home) apply({ crew: -Math.min(ashore, FLAGSHIP_BERTHS - crew) });
    else if (crew > 4 && s.places[ship.site].kind === 'power' && ashore < 3) apply({ crew: 1 });
    else if (crew < 4 && !isIsland(s.places[ship.site]) && ashore >= 2) apply({ crew: -1 });
  }
  const returnHome = (v: Vessel) =>
    v.rubies > 0 && (enoughAfloat || v.kind === 'landing' || v.rubies >= 2 || v.site === ship.home);
  // Give outbound flagships no claim on the fuel needed for loaded couriers.
  for (const [i, v] of fleet.entries()) {
    if (usable(v) && returnHome(v)) give(i, { path: plot(game, slot, ship.home, fuel(), v) });
  }
  const reserved = new Set<number>();
  const tie = (id: number) =>
    (Math.imul(id + 19, 2654435761) ^ s.seed ^ Math.imul(slot + 1, 1597334677)) >>> 0;
  const goals = (start: number, craft: boolean, miner = true) => {
    const dist = distances(s, start, slot);
    return s.places
      .filter((p) => isIsland(p) || p.kind === 'lighthouse')
      .flatMap((p) => {
        const lamp = p.kind === 'lighthouse',
          owner = lamp ? s.keeper : p.owner;
        if (
          (lamp && owner !== slot && (craft || peace)) ||
          (owner !== null && owner !== slot && peace) ||
          (!lamp && owner !== slot && captureDelay(s, slot, p.id, craft) > (craft ? 1 : 2))
        )
          return [];
        const operating = owner === slot && hasMiner(s, p.id);
        const score =
          Math.min(p.pile!, 9) * 3 + (operating ? 12 : 0) +
          (miner && !operating ? 7 : !miner && !operating && !p.pile ? -26 : 0) +
          (lamp ? (style === 'fighter' ? 13 : 5) : 5) +
          (owner === slot ? 5 : 0) -
          dist[p.id] * 8 -
          (reserved.has(p.id) ? 16 : 0);
        return [{ id: p.id, score }];
      })
      .sort((a, b) => b.score - a.score || tie(a.id) - tie(b.id));
  };
  const goHome = ship.rubies >= 2 || (ship.rubies > 0 && enoughAfloat);
  const rivals = s.ships
    .filter((r) => r.slot !== slot)
    .sort((a, b) => b.rubies - a.rubies || b.vault - a.vault);
  const raid =
    !goHome &&
    !peace &&
    style === 'fighter' &&
    ship.levels.armor >= 2 &&
    rivals
      .filter((r) => r.vault >= 2 || (r.rubies >= 2 && inRange(s, r.site, r.home, 2)))
      .sort((a, b) => distances(s, a.home, slot)[ship.site] - distances(s, b.home, slot)[ship.site])[0];
  const goal = goHome
    ? ship.home
    : raid && distances(s, raid.home, slot)[ship.site] <= 5
      ? raid.home
      : (goals(ship.site, false)[0]?.id ?? ship.home);
  reserved.add(goal);
  const route = plot(game, slot, goal, fuel(), undefined, o.fixSystems.includes('engine'));
  apply({ path: route });
  const dest = o.path.at(-1) ?? ship.site,
    place = s.places[dest];
  if (
    !goHome &&
    (isOutpost(place) || (dest === goal && (place.kind !== 'lighthouse' || s.keeper !== slot)))
  ) {
    apply({ crane: craneAt(place, slot) });
  }
  if ((isIsland(place) || place.kind === 'lighthouse') && (!hasMiner(s, dest) || o.crane !== 'off')) {
    apply({ mine: true });
  }
  if (!peace) {
    const range = Number(ship.levels.gunnery >= 2);
    const vessel = s.vessels
      .filter(
        (v) =>
          v.slot !== slot &&
          !v.damage &&
          v.site !== s.ships[v.slot].home &&
          game.visible(slot, v) &&
          inRange(s, dest, v.site, range),
      )
      .sort((a, b) => b.rubies - a.rubies)[0];
    const rival = rivals.find((r) => r.site !== r.home && inRange(s, dest, r.site, range));
    if (vessel && (!rival || vessel.rubies > 0)) apply({ fire: { vessel: vessel.id } });
    else if (rival)
      apply({
        fire: {
          slot: rival.slot,
          system: game.reading(slot, rival.slot)?.ship.damage.guns ? 'crane' : 'guns',
        },
      });
  }
  // Plot landing craft before escorts so a patrol boat can follow the actual return course.
  const ordered = [...fleet].sort((a, b) => Number(b.kind === 'landing') - Number(a.kind === 'landing'));
  for (const v of ordered) {
    const i = fleet.indexOf(v);
    if (!usable(v)) continue;
    if (!peace && (v.kind === 'patrol' || v.kind === 'sub')) give(i, { weapons: true });
    if (returnHome(v)) continue;
    const dist = distances(s, v.site, slot);
    let goal: number | undefined;
    if (v.kind === 'landing') {
      const location = s.places[v.site],
        workers = crewAt(s, 'place', v.site).length,
        carried = crewAt(s, 'vessel', v.id).length;
      if (location.owner === slot) {
        if (isOutpost(location) && !isIsland(location) && carried > 1 && workers === 0)
          give(i, { transfer: { with: 'place', count: -1 } });
        else if (location.kind === 'home' && workers && carried < 2)
          give(i, { transfer: { with: 'place', count: Math.min(2 - carried, workers) } });
      }
      const miningBot = carried + (o.vessels[i].transfer?.count ?? 0) > 0;
      goal = goals(v.site, true, miningBot)[0]?.id;
      if (goal !== undefined) reserved.add(goal);
    } else {
      const escort =
        v.kind === 'patrol' &&
        fleet
          .filter((b) => b.kind === 'landing' && b.rubies && usable(b))
          .sort((a, b) => b.rubies - a.rubies || dist[a.site] - dist[b.site])[0];
      if (escort) goal = o.vessels[fleet.indexOf(escort)].path.at(-1) ?? escort.site;
      else {
        const prizes = s.vessels
          .filter(
            (b) => b.slot !== slot && b.site !== s.ships[b.slot].home && !b.damage && game.visible(slot, b),
          )
          .map((b) => ({ id: b.site, value: b.rubies * 4 - dist[b.site] * 3 }));
        if (v.kind === 'sub')
          for (const r of rivals.filter((r) => r.site !== r.home))
            prizes.push({ id: r.site, value: r.rubies * 4 - dist[r.site] * 3 });
        goal = prizes.sort((a, b) => b.value - a.value)[0]?.id ?? dest;
      }
    }
    if (goal === undefined) continue;
    const path = plot(game, slot, goal, fuel(), v),
      end = s.places[path.at(-1) ?? v.site];
    give(i, {
      path,
      capture:
        v.kind === 'landing' &&
        isOutpost(end) &&
        end.owner !== slot &&
        (!peace || end.owner === null) &&
        captureDelay(s, slot, end.id, true) <= 1,
    });
    if (v.kind === 'landing' && (isIsland(end) || end.kind === 'lighthouse')) give(i, { mine: true });
  }
  const preferred: Path =
    style === 'builder'
      ? 'industry'
      : style === 'fighter'
        ? 'armor'
        : style === 'cautious'
          ? 'engineering'
          : HULL_PATH[ship.hull];
  for (const path of [preferred, 'engineering', 'sonar', 'gunnery'] as Path[]) {
    if (ship.levels[path] === 2 && (ship.vault === 0 || enoughAfloat)) continue;
    if (ship.levels[path] < 3 && apply({ upgrade: path })) break;
  }
  const kinds = fleet.map((v) => v.kind);
  const needBot = !crewAt(s, 'place', ship.home).length && crew <= 3;
  if (!needBot && fleet.length < 3) apply({ builds: ['landing'] });
  const buy = needBot ? 'bot'
    : !kinds.includes('patrol') ? 'patrol'
    : style === 'builder' && kinds.filter(k => k === 'landing').length < 3 ? 'landing'
    : !enoughAfloat && ship.vault && !kinds.includes('sub') ? 'sub' : 'landing';
  if (!o.builds.length && (needBot || fleet.length < 6)) apply({ builds: [buy] });
  return o;
}
