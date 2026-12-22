import type { FleetGame } from './game';
import {
  ceasefire,
  crewAt,
  isOutpost,
  LENGTHS,
  ownVessels,
  SYSTEMS,
  type Order,
  type Path,
  type Target,
  type VesselOrder,
} from './model';
import { captureDelay, energyFor } from './planning';
import { distances, inRange, regions } from './map';
import { bill, FLEET, HULL_PATH, thrust, travelEnergy, weight } from './upgrades';
export type Style = 'mate' | 'builder' | 'fighter' | 'cautious';
export function firstMate(game: FleetGame, slot: number, style: Style = 'mate'): Order {
  const s = game.state,
    ship = s.ships[slot],
    fleet = ownVessels(s, slot),
    o = game.idle(slot);
  const apply = (edit: Partial<Order>) => {
    const trial = { ...o, ...edit };
    if (!game.preview(slot, trial).legal) return false;
    Object.assign(o, edit);
    return true;
  };
  const give = (i: number, edit: Partial<VesselOrder>) =>
    apply({ vessels: o.vessels.map((a, j) => (j === i ? { ...a, ...edit } : a)) });
  if (s.round === 1) {
    apply({ path: [ship.home + 2], crane: true });
    give(0, { path: [ship.home + 3], capture: true });
    apply({ builds: ['bot'] });
    return o;
  }
  const peace = ceasefire(s),
    card = game.card()?.id,
    next = game.card(1)?.id,
    center = s.places.length - 1;
  const light = (id: typeof card) => id === 'beacon' || id === 'lens' || id === 'last';
  const ripe = (id: typeof card) => light(id) && (id !== 'lens' || ship.rubies > 0);
  for (const sys of SYSTEMS) {
    const damage = ship.damage[sys];
    if (
      damage &&
      ship.titanium >= bill(damage.worth) &&
      ship.site !== ship.home &&
      (sys === 'crane' || (sys === 'guns' && !peace) || (sys === 'engine' && damage.due > s.round))
    )
      apply({ fixSystems: [...o.fixSystems, sys] });
  }
  for (const v of fleet)
    if (v.damage && (v.kind === 'sub' || v.kind === 'landing') && ship.titanium >= 60)
      apply({ fixVessels: [...o.fixVessels, v.id] });
  const origin = s.places[ship.site],
    aboard = crewAt(s, 'flagship', slot).length;
  if (origin.owner === slot) {
    if (aboard < 4 && crewAt(s, 'place', origin.id).length > 1)
      apply({
        crew: -Math.min(4 - aboard, crewAt(s, 'place', origin.id).length - (origin.kind === 'home' ? 0 : 1)),
      });
    if (origin.kind === 'home' && crewAt(s, 'place', origin.id).length)
      apply({ crew: -Math.min(5, crewAt(s, 'place', origin.id).length) });
    if (isOutpost(origin) && !crewAt(s, 'place', origin.id).length && aboard >= 4) apply({ crew: 1 });
  }
  const canClaim = (id: number, craft: boolean) => {
    const p = s.places[id];
    return (
      isOutpost(p) &&
      p.owner !== slot &&
      (!peace || p.owner === null) &&
      captureDelay(s, slot, id, craft) <= (craft ? (ship.levels.marines >= 2 ? 2 : 1) : 2)
    );
  };
  const claimed = new Set<number>(),
    depots = new Set<number>();
  const progress = regions(s, slot),
    race = ripe(card) || (s.cache > 0 && !ship.rubies && style !== 'builder');
  const seekCenter =
    race || ripe(next) || (peace && s.round === LENGTHS[s.length].ceasefire && style === 'fighter');
  const accessible = s.places.filter((p) => canClaim(p.id, false));
  const n = s.places.length,
    rotate = (id: number) => ((id - ship.home + n - 1) % (n - 1)) + ((s.seed + slot) % 3) * 0.01;
  function rankSite(id: number) {
    const p = s.places[id],
      r = progress.find((r) => r.id === p.region);
    return (
      Number(p.owner !== null) * ((card === 'raid' ? 27 : 0) + (style === 'fighter' ? 9 : 2)) +
      Number(p.kind === 'power') * (ship.energy < 70 ? 9 : 3) +
      Number(p.double) * 3 +
      (r?.owned ?? 0) * (card === 'region' ? 9 : 3) +
      crewAt(s, 'place', id).length * 2
    );
  }
  const potential = (id: number) =>
    Math.max(0, ...accessible.map((p) => 19 + rankSite(p.id) - distances(s, id, slot)[p.id] * 8));
  const opponents = s.ships
    .filter((x) => x.slot !== slot)
    .sort((a, b) => b.points - a.points || ((a.slot - slot + 4) % 4) - ((b.slot - slot + 4) % 4));
  let best = -Infinity,
    course: number[] = [],
    capture = false;
  for (const path of game.routes(slot)) {
    const id = path.at(-1) ?? ship.site,
      p = s.places[id],
      legs = path.length,
      d = distances(s, id, slot)[center];
    if (
      legs === 2 &&
      ((ship.damage.engine && !o.fixSystems.includes('engine')) || thrust(ship) < 2 * weight(ship))
    )
      continue;
    const take = canClaim(id, false) || (id === center && (race || (ripe(next) && s.cache > 0)));
    const cost = travelEnergy(weight(ship), legs) + 10 * Number(take);
    if (cost > ship.energy || (card === 'last' && id === center && ship.energy - cost < 10)) continue;
    let value =
      potential(id) * 0.62 +
      (take && id !== center ? 22 + rankSite(id) : 0) -
      cost * (ship.energy < 85 ? 0.23 : 0.08) -
      legs * 0.17;
    if (seekCenter) value -= d * (race ? 18 : 12);
    if (race && id === center) value += ripe(card) ? 88 : 45;
    if (id === center && ripe(next)) value += 19;
    if (p.owner === slot || (take && isOutpost(p))) value += card === 'refit' ? 40 : 5;
    if (
      style === 'fighter' &&
      !peace &&
      opponents.some((r) => inRange(s, id, r.site, Number(ship.levels.gunnery >= 2)))
    )
      value += 15;
    if (
      card === 'strike' &&
      !peace &&
      opponents.some((r) => inRange(s, id, r.site, Number(ship.levels.gunnery >= 2)))
    )
      value += 30;
    value -= rotate(id) * 0.0001;
    if (value > best) {
      best = value;
      course = path;
      capture = take;
    }
  }
  if (!apply({ path: course, crane: capture })) apply({ path: course });
  const dest = o.path.at(-1) ?? ship.site;
  claimed.add(dest);
  if (!peace) {
    const rival = opponents.find(
      (r) => s.places[r.site].kind !== 'home' && inRange(s, dest, r.site, Number(ship.levels.gunnery >= 2)),
    );
    let fire: Target | null = null;
    if (rival) {
      const reading = game.reading(slot, rival.slot);
      fire = {
        slot: rival.slot,
        system:
          ((card === 'beacon' || card === 'last') && !reading?.ship.damage.crane) || reading?.ship.damage.guns
            ? 'crane'
            : 'guns',
      };
    }
    const v = s.vessels.find(
      (v) =>
        v.slot !== slot &&
        !v.damage &&
        game.visible(slot, v) &&
        s.places[v.site].kind !== 'home' &&
        inRange(s, dest, v.site, Number(ship.levels.gunnery >= 2)),
    );
    if (v && (!fire || card === 'ambush')) fire = { vessel: v.id };
    if (fire) apply({ fire });
  }
  for (const [i, v] of fleet.entries()) {
    if (v.damage && !o.fixVessels.includes(v.id)) continue;
    if (!peace && (v.kind === 'patrol' || v.kind === 'sub')) give(i, { weapons: true });
    const place = s.places[v.site],
      cargo = crewAt(s, 'vessel', v.id).length;
    let carried = cargo;
    if (v.kind === 'landing' && place.owner === slot) {
      const bots = crewAt(s, 'place', v.site).length;
      if (
        isOutpost(place) &&
        cargo &&
        (bots === 0 ||
          (place.double &&
            bots === 1 &&
            s.vessels.some((r) => r.kind === 'landing' && r.slot !== slot && inRange(s, r.site, v.site, 1))))
      ) {
        const drop = Math.min(cargo, 2 - bots);
        if (give(i, { transfer: { with: 'place', count: -drop } })) carried -= drop;
      } else if (cargo < 2 && bots > (place.kind === 'home' ? 0 : 1)) {
        const load = Math.min(2 - cargo, bots - (place.kind === 'home' ? 0 : 1));
        if (give(i, { transfer: { with: 'place', count: load } })) carried += load;
      } else if (
        cargo < 2 &&
        ship.site === v.site &&
        aboard - o.crew > 4 &&
        give(i, { transfer: { with: 'flagship', count: 1 } })
      )
        carried++;
    }
    const dist = distances(s, v.site, slot);
    let targets = s.places
      .filter((p) => canClaim(p.id, true) && !claimed.has(p.id))
      .map((p) => ({ id: p.id, score: 30 - dist[p.id] * 13 + rankSite(p.id) * 0.24 }));
    if (v.kind === 'landing') {
      const posts = s.places.filter((p) => p.owner === slot && isOutpost(p) && !claimed.has(p.id));
      const rivalsNearby = (id: number) =>
        s.ships.some((r) => r.slot !== slot && inRange(s, r.site, id, 1)) ||
        s.vessels.some((r) => r.slot !== slot && r.kind === 'landing' && inRange(s, r.site, id, 1));
      const needsCrew = posts.filter((p) => {
        const here = crewAt(s, 'place', p.id).length;
        return here === 0 || (p.double && here === 1 && rivalsNearby(p.id));
      });
      if (carried)
        targets.push(
          ...needsCrew
            .filter((p) => !(p.id === v.site && carried < cargo))
            .map((p) => ({ id: p.id, score: 48 + Number(p.double) * 5 - dist[p.id] * 10 })),
        );
      else if (needsCrew.length) {
        const supply = s.places.filter(
          (p) =>
            p.owner === slot &&
            !depots.has(p.id) &&
            crewAt(s, 'place', p.id).length > (p.kind === 'home' ? 0 : 1),
        );
        const depot = supply.sort((a, b) => dist[a.id] - dist[b.id])[0];
        if (depot) {
          targets.push({ id: depot.id, score: (style === 'fighter' ? 34 : 53) - dist[depot.id] * 8 });
          depots.add(depot.id);
        }
      }
      if (!targets.length) targets = [{ id: ship.home, score: 1 }];
    } else if (v.kind === 'rov')
      targets = s.places.filter((p) => p.kind === 'reef').map((p) => ({ id: p.id, score: -dist[p.id] }));
    else {
      const rivals =
        v.kind === 'sub'
          ? opponents.map((sh) => sh.site)
          : s.vessels.filter((x) => x.slot !== slot && !x.damage && game.visible(slot, x)).map((x) => x.site);
      targets = rivals
        .filter((id) => s.places[id].kind !== 'home')
        .map((id) => ({ id, score: 20 - dist[id] * 4 }));
      targets.push({ id: center, score: 12 - dist[center] * 4 });
    }
    targets.sort((a, b) => b.score - a.score || rotate(a.id) - rotate(b.id));
    const goal = targets[0]?.id;
    if (goal === undefined) continue;
    if (v.kind === 'landing') claimed.add(goal);
    const remaining = ship.energy - energyFor(s, slot, o) - (card === 'last' && dest === center ? 10 : 0);
    const path =
      game
        .routes(slot, v.id)
        .filter((p) => travelEnergy(FLEET[v.kind].weight, p.length) <= remaining)
        .sort(
          (a, b) =>
            distances(s, goal, slot)[a.at(-1) ?? v.site] - distances(s, goal, slot)[b.at(-1) ?? v.site] ||
            a.length - b.length,
        )[0] ?? [];
    const end = path.at(-1) ?? v.site;
    give(i, { path, capture: v.kind === 'landing' && canClaim(end, true) });
  }
  const preferred: Path =
    style === 'builder'
      ? 'industry'
      : style === 'fighter'
        ? 'gunnery'
        : style === 'cautious'
          ? 'engineering'
          : HULL_PATH[ship.hull];
  const priorities: Path[] = [
    preferred,
    'engineering',
    'gunnery',
    'marines',
    'sonar',
    'industry',
    'armor',
    'submarines',
  ];
  if (card === 'refit' || s.round > 2)
    for (const path of priorities) {
      if (ship.levels[path] < 3 && apply({ upgrade: path })) break;
    }
  const kinds = fleet.map((v) => v.kind);
  const buys = (
    !kinds.includes('rov')
      ? ['rov', 'landing', 'bot']
      : kinds.filter((k) => k === 'landing').length < (style === 'fighter' || style === 'cautious' ? 1 : 2)
        ? ['landing', 'patrol', 'bot']
        : !kinds.includes('patrol')
          ? ['patrol', 'bot']
          : ship.rubies && !kinds.includes('sub')
            ? ['sub', 'patrol', 'bot']
            : ['patrol', 'bot']
  ) as Order['builds'];
  for (let i = 0; i < (ship.levels.industry === 3 ? 2 : 1); i++) {
    let bought = false;
    for (const item of buys) {
      if (item === 'bot' && crewAt(s, 'place', ship.home).length >= 3) continue;
      if (apply({ builds: [...o.builds, item] })) {
        bought = true;
        break;
      }
    }
    if (!bought) break;
  }
  return o;
}
