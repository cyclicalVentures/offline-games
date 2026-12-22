import { allViewers, crewAt, isOutpost, type Frame, type State, type Vessel } from './model';
import { inRange } from './map';
export function canSee(s: State, slot: number, v: Vessel, revealed?: ReadonlyMap<number, number>) {
  if (
    slot === v.slot ||
    v.kind === 'landing' ||
    v.kind === 'patrol' ||
    (revealed?.get(v.id) ?? 0) & (1 << slot)
  )
    return true;
  const ship = s.ships[slot],
    level = ship.levels.sonar;
  if (!level) return false;
  const range = level >= 2 ? 2 : 1;
  return (
    (!ship.damage.sonar && inRange(s, ship.site, v.site, range)) ||
    s.vessels.some(
      (p) => p.slot === slot && p.kind === 'patrol' && !p.damage && inRange(s, p.site, v.site, range),
    ) ||
    (level >= 3 && s.places.some((p) => isOutpost(p) && p.owner === slot && inRange(s, p.id, v.site, 1)))
  );
}
export function viewers(s: State, v: Vessel, revealed?: ReadonlyMap<number, number>) {
  return s.ships.reduce((mask, sh) => mask | (canSee(s, sh.slot, v, revealed) ? 1 << sh.slot : 0), 0);
}
export function frame(s: State, revealed?: ReadonlyMap<number, number>): Frame {
  return {
    ships: s.ships.map((sh) => ({
      slot: sh.slot,
      site: sh.site,
      rubies: sh.rubies,
      vault: sh.vault,
      damage: structuredClone(sh.damage),
    })),
    vessels: s.vessels.map((v) => ({
      ...v,
      damage: v.damage ? { ...v.damage } : null,
      viewers: viewers(s, v, revealed),
    })),
    owners: s.places.map((p) => p.owner),
    piles: s.places.map((p) => p.pile),
    keeper: s.keeper,
  };
}
export function observe(s: State) {
  for (const viewer of s.ships)
    for (const target of s.ships)
      if (inRange(s, viewer.site, target.site, 1))
        s.readings[viewer.slot][target.slot] = {
          round: s.round,
          ship: structuredClone(target),
          aboard: crewAt(s, 'flagship', target.slot).length,
        };
}
export function present(s: State, site: number) {
  return (
    s.ships.reduce(
      (mask, sh) =>
        mask |
        (sh.site === site || s.vessels.some((v) => v.slot === sh.slot && v.site === site && !v.damage)
          ? 1 << sh.slot
          : 0),
      0,
    ) & allViewers(s)
  );
}
