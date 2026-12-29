import { DAY, MODULES, TICK_RATE, strangersIn, type GameMode, type ModuleType, type Placed } from '../../shared';
import { fmt } from '../icons';

export function incompatible(mode: GameMode | undefined, pieces: Placed[]) {
  if (!mode) return '';
  const missing = strangersIn(mode, pieces);
  return missing.length ? 'Unavailable in this match · ' + missing.map((type) => MODULES[type].name).join(', ') : '';
}

/** These are design ratings, independent of actual supply or damage in flight. */
export function accommodation(pieces: readonly { type: ModuleType }[]) {
  let beds = 0, air = 0, seats = 0, stalls = 0, play = 0;
  for (const { type } of pieces) {
    const def = MODULES[type];
    beds += def.berths ?? 0;
    air += def.air?.people ?? 0;
    if (def.service?.kind === 'meal') seats += def.service.places.length;
    if (def.service?.kind === 'wash') stalls += def.service.places.length;
    if (def.service?.kind === 'play') play += def.service.places.length;
  }
  if (!beds) return;
  return { beds, air, seats, stalls, play };
}

/** Typical use per minute before air generation, healing and farms. */
export function provisionRate(people: number) {
  const meal = MODULES.cafeteria.service!, wash = MODULES.bathroom.service!;
  const days = people * 60 * TICK_RATE / DAY;
  return { food: days * meal.uses.food!, water: days * (meal.uses.water! + wash.uses.water!) };
}

export function supplyPlan(pieces: readonly Placed[]) {
  const plan = accommodation(pieces);
  if (!plan) return '';
  const { beds, air, seats, stalls, play } = plan;
  const { food, water } = provisionRate(beds);
  return `<section class="stack">
    <h3>Passengers · ${beds} berths</h3>
    <b class="${air < beds ? 'coral' : 'mint'}">Oxygen for ${air}${air < beds ? ' · Short by ' + (beds - air) : ''}</b>
    <p>Keep a path from the airlock to every cabin. Oxygen needs both water and power.</p>
    <p>At full occupancy, plan for ${fmt(food)} food and ${fmt(water)} water per minute for meals and washing. Carry extra water for oxygen and crops.</p>
    <small>${seats ? seats + ' cafeteria seats · ' + Math.ceil(beds / seats) + ' meal rounds' : 'No cafeteria · Keep food and water in reach.'}</small>
    <small>${stalls ? stalls + ' bathroom stalls' : 'No bathroom · Hygiene will fall.'} · ${play ? play + ' recreation places' : 'No rec hall · Watch recreation on longer trips.'}</small>
  </section>`;
}
