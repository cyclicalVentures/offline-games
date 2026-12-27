import { LIFE, MODULES, NEEDS, type ModuleDef, type PersonNeed } from '../../../shared';
import type { Care, Party } from './facts';

/**
 * How people fare on a trip, as far as a rival can reckon that in advance. The real thing goes on person by person. This is
 * one average person of a group, in steps of some seconds, by the same numbers that everybody can read in `LIFE`. It is for
 * choosing how many to take, what to load for them, and which rooms are worth their price.
 */

/** Seconds of a step, unless a trip is so long that this would be too many of them. */
const STEP = 10;
const STEPS = 45;
/** Seconds that somebody is on the way to a room and back. Nobody else has the place meanwhile. */
const WALK = 6;
/** Of what they use up, so much more comes along. */
const SPARE = 1.2;

const uses = (type: 'cafeteria' | 'bathroom' | 'recHall') => (MODULES[type] as ModuleDef).service!;
const MEAL = uses('cafeteria'),
  WASH = uses('bathroom'),
  PLAY = uses('recHall');

/** How they come aboard for the first time. */
export const FRESH = {
  health: LIFE.start.health,
  happiness: LIFE.start.happiness,
  needs: NEEDS.map((n) => LIFE.start.needs[n]),
};
export const NOBODY: Party = { n: 0, health: 0, happiness: 0, needs: NEEDS.map(() => 0) };

export interface Supplies {
  food: number;
  water: number;
}
const PLENTY: Supplies = { food: 1e9, water: 1e9 };
const at = Object.fromEntries(NEEDS.map((n, i) => [n, i])) as Record<PersonNeed, number>;

/** The same people after some time aboard, and what they used up of what is there. */
export function after(party: Party, care: Care, seconds: number, there: Supplies = PLENTY): { party: Party; used: Supplies } {
  const { n } = party;
  const used = { food: 0, water: 0 };
  if (!n || seconds <= 0) return { party, used };
  const needs = [...party.needs];
  let { health, happiness } = party;
  const steps = Math.min(STEPS, Math.max(1, Math.ceil(seconds / STEP)));
  const dt = seconds / steps;
  const share = dt / 60;
  /** Share of them that has a turn at a room in one step. */
  const turns = (places: number, each: number) => Math.min(1, (places * dt) / (each + WALK) / n);
  const meals = turns(care.seats, MEAL.seconds),
    baths = turns(care.stalls, WASH.seconds),
    games = turns(care.halls, PLAY.seconds);
  /** Seconds without air for those that no generator has any for: first the reserve of the ship, then their suits. */
  let held = care.air ? LIFE.reserve + LIFE.suit : LIFE.suit;
  const visit = (need: PersonNeed, most: number, food: number, water: number, gives: readonly PersonNeed[]) => {
    if (!most || needs[at[need]] >= LIFE.seek[need as Exclude<PersonNeed, 'oxygen'>]) return;
    let k = most * n;
    if (food) k = Math.min(k, (there.food - used.food) / food);
    if (water) k = Math.min(k, (there.water - used.water) / water);
    if (k <= 0) return;
    used.food += k * food;
    used.water += k * water;
    for (const g of gives) needs[at[g]] = Math.min(100, needs[at[g]] + (LIFE.visit[g] * k) / n);
  };
  for (let i = 0; i < steps; i++) {
    for (const need of NEEDS) if (need !== 'oxygen') needs[at[need]] = Math.max(0, needs[at[need]] - LIFE.drain[need] * share);
    // Air first, for it needs water as well.
    const air = Math.min(n, care.air);
    const water = Math.min(air * care.airWater * share, there.water - used.water);
    used.water += water;
    const breathes = care.airWater && air ? (air / n) * (water / (air * care.airWater * share)) : air / n;
    if (breathes < 0.999) held -= dt;
    needs[at.oxygen] = held > 0 ? 100 : 100 * breathes;
    visit(needs[at.hunger] < needs[at.thirst] ? 'hunger' : 'thirst', meals, MEAL.uses.food ?? 0, MEAL.uses.water ?? 0, ['hunger', 'thirst']);
    visit('hygiene', baths, 0, WASH.uses.water ?? 0, ['hygiene']);
    visit('recreation', games, 0, 0, ['recreation']);
    let harm = held > 0 ? 0 : LIFE.harm.oxygen * (1 - breathes),
      lacking = 0;
    for (const need of NEEDS) {
      if (need !== 'oxygen' && needs[at[need]] <= 0) harm += LIFE.harm[need];
      if (needs[at[need]] < LIFE.mood.low) lacking++;
    }
    health = Math.max(0, Math.min(100, health + (harm ? -harm : lacking ? 0 : LIFE.heal.rate) * share));
    happiness = Math.max(0, Math.min(100, happiness + (lacking ? -lacking * LIFE.mood.lacking : LIFE.mood.content) * share));
  }
  return { party: { n, health, happiness, needs }, used };
}
/** What to have aboard for so long a trip, in whole units. */
export function rations(party: Party, care: Care, seconds: number): Supplies {
  const { used } = after(party, care, seconds);
  // Rooms keep some of it on their counters.
  return { food: Math.ceil(used.food * SPARE), water: Math.ceil(used.water * SPARE) + (party.n && care.air ? 1 : 0) };
}
/** What a colony pays for them, as a multiple of its fare. Nobody pays for the dead. */
export const quality = ({ health, happiness }: Pick<Party, 'health' | 'happiness'>) => (health > 0 ? health / 100 + happiness / 200 : 0);
/** Two groups as one. */
export const joined = (a: Party, b: Party): Party => {
  const n = a.n + b.n;
  const mean = (x: number, y: number) => (x * a.n + y * b.n) / n;
  return n ? { n, health: mean(a.health, b.health), happiness: mean(a.happiness, b.happiness), needs: a.needs.map((k, i) => mean(k, b.needs[i])) } : a;
};
