import { CARGO_MASS, MODULES, distance, flightTime, type OwnShipView, type View } from '../../shared';
import { clock, fmt } from '../icons';
import { provisionRate } from './planning';

/** From rest, current handling. For remote boarding, start at the selected
 * depot's edge. No estimate for detours, transfer time or refuelling. */
export function directSeconds(v: View, s: OwnShipView, to: number, from?: number, loading = 0) {
  const at = v.map.stations[to];
  const start = from === undefined || s.near.station === from ? s : v.map.stations[from];
  const gap = distance(start.x, start.y, at.x, at.y) - start.radius - at.radius;
  if (gap <= 0) return 0;
  // handlingOf scales mass and inertia by the same factor when adding
  // cargo. Keep the actual powered nozzles and wheels from the owner view.
  const h = s.handling;
  const scale = loading && h.mass > 0 ? h.mass / (h.mass + loading * CARGO_MASS) : 1;
  const seconds = flightTime({
    ahead: h.ahead * scale, astern: h.astern * scale, turn: h.turn * scale,
    left: h.left * scale, right: h.right * scale,
  }, gap);
  return seconds === null ? null : Math.ceil(seconds / 5) * 5;
}

/** As in minutesLeft, use the more efficient oxygen generators first.
 * Count whole, uncommitted stock and counter bins, never incoming loads. */
export function tripSupplies(s: OwnShipView, people: number, seconds: number) {
  const free = (g: 'food' | 'water') => Math.max(0, (s.cargo.stock[g] ?? 0) - (s.cargo.held[g] ?? 0));
  const supply = { food: free('food'), water: free('water') };
  const rate = provisionRate(people);
  const generators = [];
  for (const m of Object.values(s.modules)) {
    const { air, service } = MODULES[m.type];
    if ((!air && !service) || m.health < 30 || !m.on || m.leaving) continue;
    const stock = m.input?.stock;
    supply.food += stock?.food ?? 0;
    supply.water += stock?.water ?? 0;
    if (air && m.energy?.stored && (stock?.water || m.living?.opened)) generators.push(air);
  }
  let remaining = people;
  for (const air of generators.sort((a, b) => a.water - b.water)) {
    const used = Math.min(remaining, air.people);
    rate.water += used * air.water;
    remaining -= used;
  }
  const need = (n: number) => Math.ceil(n * seconds / 60);
  return { supply, rate, food: need(rate.food), water: need(rate.water),
    airShort: remaining > 0 || (s.life?.air.people ?? 0) < people };
}

export function boardingNeeds(v: View, s: OwnShipView, people: number, depot: number) {
  const seconds = directSeconds(v, s, v.colony!.station, depot);
  const { supply, rate, food, water, airShort } = tripSupplies(s, people, seconds ?? 0);
  const line = (label: string, have: number, need: number) =>
    `<b class="${have < need ? 'gold' : ''}">${label} ${fmt(have)}/${fmt(need)}</b>`;
  const air = airShort ? `<small class="coral">Air for ${s.life!.air.people} of ${people}. Check generator power and water.</small>` : '';
  if (!seconds || v.practice) return `<div class="boarding-needs">
    <small>No ETA · Stock / est. use per min for ${people}</small>
    <div>${line('Food', supply.food, rate.food)} · ${line('Water', supply.water, rate.water)}${airShort ? ' + oxygen' : ''}</div>${air}
  </div>`;
  return `<div class="boarding-needs">
    <small>To Colony ≈ ${clock(seconds)} direct · ${people} people</small>
    <div>Have / est. need · ${line('Food', supply.food, food)} · ${line('Water', supply.water, water)}${airShort ? ' + oxygen' : ''}</div>${air}
  </div>`;
}
