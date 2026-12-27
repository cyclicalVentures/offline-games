import { GOODS, type Good } from '../../../src/games/belt-foundry/shared';
import { farmsRun } from '../../../src/games/belt-foundry/core/colony/economy/growth';
import { EXPORTS } from '../../../src/games/belt-foundry/core/colony/economy/numbers';
import { fareAfter, tiersNow } from '../../../src/games/belt-foundry/core/colony/economy/offers';
import type { State } from '../../../src/games/belt-foundry/core/state';

/**
 * Watches food and water of a colony tick by tick and changes nothing: what came, from whom and for how much, what went where, and when there
 * was none. Shortages are counted when they happen. A store that is full in the end says nothing about the minutes before.
 */
export const at = (good: Good) => GOODS.indexOf(good);
const ESSENTIAL = ['water', 'food'] as const;
type Essential = (typeof ESSENTIAL)[number];
interface Delivery { minute: number; seat: number; n: number; credits: number; stock: number }

export function watchSupply(state: State) {
  const colony = state.colony!;
  const { town, station } = colony;
  const here = { state, town, station };
  const account = state.accounts[town.account];
  const units = (g: Essential) => account.stock[station][at(g)];
  const top = (g: Essential) => tiersNow(here, at(g), 'buy')[0]?.[0] ?? 0;
  const deliveries: Record<Essential, Delivery[]> = { water: [], food: [] };
  const dry: Record<Essential, { seconds: number; first: number | null }> = { water: { seconds: 0, first: null }, food: { seconds: 0, first: null } };
  const highest: Record<Essential, number> = { water: 0, food: 0 };
  const used = { drink: 0, farms: 0, cultures: 0 };
  const begins = { water: units('water'), food: units('food') };
  const series: number[][] = [];
  let sold = town.dealings.map((d) => ({ water: d.sold[at('water')], food: d.sold[at('food')], earned: d.earned }));
  let farmWater = town.owed.farmWater;
  let made = town.made[0];
  let weakest = 100;
  const each = EXPORTS[0].inputs.find(([g]) => g === at('water'))![1];
  const opening = account.cash;
  /**
   * The colony's own books so far, in credits, from what the game itself writes down. Money only moves when goods change hands with a company
   * and when people arrive, so `other` has to be nothing. `trade` is what goods brought less what they cost, without the fares.
   */
  const books = () => {
    const exports = town.dealings.reduce((sum, d) => sum + d.paid, 0),
      imports = town.dealings.reduce((sum, d) => sum + d.earned, 0),
      fares = town.fares.reduce((sum, f) => sum + f, 0);
    const cents = { opening, exports, imports, trade: exports - imports, fares, other: account.cash - (opening + exports - imports - fares), closing: account.cash };
    const units = (what: 'sold' | 'bought') => Object.fromEntries(GOODS.flatMap((good, i) => { const n = town.dealings.reduce((sum, d) => sum + d[what][i], 0); return n ? [[good, n]] : []; }));
    return { ...Object.fromEntries(Object.entries(cents).map(([k, c]) => [k, Math.round(c / 100)])), otherCents: cents.other, bought: units('sold'), sold: units('bought') };
  };
  const horizons: Record<number, ReturnType<typeof books>> = {};
  return {
    /** Call after every tick. */
    look() {
      if (state.tick % 6000 === 0 && state.tick >= 18_000) horizons[state.tick / 600] = books();
      if (town.people) {
        for (const g of ESSENTIAL)
          if (!units(g)) {
            dry[g].seconds += 0.1;
            dry[g].first ??= +(state.tick / 600).toFixed(1);
          }
        weakest = Math.min(weakest, Math.round(town.strength / 100));
      }
      town.dealings.forEach((d, seat) => {
        const old = sold[seat];
        for (const g of ESSENTIAL) {
          const n = d.sold[at(g)] - old[g];
          if (!n) continue;
          const last = deliveries[g].at(-1);
          const credits = (d.earned - old.earned) / 100;
          // Bots carry a load in many walks. What follows within a minute is one delivery.
          if (last && last.seat === seat && state.tick / 600 - last.minute < 1.5) (last.n += n), (last.credits = +(last.credits + credits).toFixed(1));
          else deliveries[g].push({ minute: +(state.tick / 600).toFixed(1), seat, n, credits: +credits.toFixed(1), stock: units(g) - n });
        }
        if (d.earned !== old.earned) sold[seat] = { water: d.sold[at('water')], food: d.sold[at('food')], earned: d.earned };
      });
      if (town.owed.farmWater < farmWater) used.farms++;
      farmWater = town.owed.farmWater;
      if (town.made[0] !== made) used.cultures += (town.made[0] - made) * each;
      made = town.made[0];
      if (state.tick % 50 === 0) for (const g of ESSENTIAL) highest[g] = Math.max(highest[g], top(g) / 100);
      if (state.tick % 600 === 0) series.push([state.tick / 600, town.people, farmsRun(here) ? town.farms : 0, units('water'), units('food'), top('water') / 100, top('food') / 100, (state.books[at('water')].asks[0]?.limit ?? 0) / 100, state.books[at('water')].asks.reduce((n, o) => n + o.qty - o.filled, 0), Math.round(town.strength / 100), Math.round(fareAfter(here, 0) / 100), Math.round(account.cash / 100)]);
    },
    now: () => ({ people: town.people, strength: Math.round(town.strength / 100), water: units('water'), food: units('food'), bid: top('water') / 100, treasury: Math.round(account.cash / 100), dry: +dry.water.seconds.toFixed(0) }),
    result() {
      const came = deliveries.water.reduce((n, d) => n + d.n, 0);
      const sum = (g: Essential, own: boolean) => deliveries[g].filter((d) => (d.seat === 0) === own).reduce((s, d) => ({ n: s.n + d.n, credits: Math.round(s.credits + d.credits) }), { n: 0, credits: 0 });
      return {
        begins,
        books: books(),
        /** The same at minute 30, 40, 50 and so on. */
        horizons,
        dry: Object.fromEntries(ESSENTIAL.map((g) => [g, { seconds: Math.round(dry[g].seconds), first: dry[g].first }])),
        highest,
        weakest,
        people: town.people,
        strength: Math.round(town.strength / 100),
        // Whatever is not farms or cultures was drunk.
        used: { ...used, drink: begins.water + came - units('water') - used.farms - used.cultures },
        water: { own: sum('water', true), rivals: sum('water', false) },
        food: { own: sum('food', true), rivals: sum('food', false) },
        deliveries,
        treasury: Math.round(account.cash / 100),
        fares: town.fares.map((f) => Math.round(f / 100)),
        /** Minute, people, farms at work, water, food, best bid for both, best offer of water at the exchange and units on offer, strength, fare, treasury. */
        series,
      };
    },
  };
}
