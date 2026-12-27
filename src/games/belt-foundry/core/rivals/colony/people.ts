import type { Care, Party } from './facts';

/**
 * How people fare on a trip, as far as a rival can reckon that in advance. The real thing is simulated person by person.
 * This is the average of it, for choosing how many to take, what to load for them and which rooms are worth their price.
 */
export const LIVING = {
  /** A day of theirs in seconds: one meal, one drink, one visit to the bathroom and one to a hall. */
  day: 120,
  food: 2,
  water: 1,
  wash: 0.5,
  /** Seconds a visit takes with the way there: a seat, a stall, a place in a hall. */
  meal: 32,
  bath: 18,
  play: 34,
  /** Health a minute that nobody gets back once a need has run out, and the seconds before that happens. */
  hungry: { harm: 5, after: 150 },
  thirsty: { harm: 10, after: 120 },
  dirty: { harm: 2, after: 240 },
  /** Without air, after their suits are empty. */
  choking: { harm: 300, after: 60 },
  /** Happiness a day when nothing is missing, and what each missing thing takes from that. */
  joy: 10,
  gloom: 12,
  /** How they arrive at a station. */
  start: { health: 100, happiness: 70 },
};

/** What a trip takes for one person, in units. Air is counted where the generator is known. */
export const rations = (seconds: number, care: Care) => {
  const days = seconds / LIVING.day;
  return { food: days * LIVING.food, water: days * (LIVING.water + (care.stalls ? LIVING.wash : 0)) + (seconds / 60) * care.airWater };
};
const served = (places: number, visit: number, n: number) => (n ? Math.min(1, (places * LIVING.day) / visit / n) : 1);
const lost = ({ harm, after }: { harm: number; after: number }, short: number, seconds: number) => (harm * short * Math.max(0, seconds - after)) / 60;

/** The same people after some time aboard. `fed` and `watered` say what share of their rations is there. */
export function after(party: Party, care: Care, seconds: number, fed = 1, watered = 1): Party {
  const { n } = party;
  if (!n) return party;
  const eats = Math.min(fed, care.seats ? served(care.seats, LIVING.meal, n) : 0);
  const drinks = Math.min(watered, care.seats ? 1 : 0.5);
  const washes = served(care.stalls, LIVING.bath, n) * watered;
  const plays = served(care.halls, LIVING.play, n);
  const breathes = Math.min(1, care.air / n) * watered;
  const harm = lost(LIVING.hungry, 1 - eats, seconds) + lost(LIVING.thirsty, 1 - drinks, seconds) + lost(LIVING.dirty, 1 - washes, seconds) + lost(LIVING.choking, 1 - breathes, seconds);
  const days = seconds / LIVING.day;
  const missing = 4 - eats - drinks - washes - plays;
  return {
    n,
    health: Math.max(0, party.health - harm),
    happiness: Math.max(0, Math.min(100, party.happiness + days * (LIVING.joy - LIVING.gloom * missing))),
  };
}
/** What a colony pays for them, as a multiple of its fare. Nobody pays for the dead. */
export const quality = ({ health, happiness }: Party) => (health > 0 ? health / 100 + happiness / 200 : 0);
/** Two groups as one. */
export const joined = (a: Party, b: Party): Party => {
  const n = a.n + b.n;
  return n ? { n, health: (a.health * a.n + b.health * b.n) / n, happiness: (a.happiness * a.n + b.happiness * b.n) / n } : a;
};
