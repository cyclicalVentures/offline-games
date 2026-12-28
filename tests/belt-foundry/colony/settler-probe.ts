import { FULL } from '../../../src/games/belt-foundry/shared';
import type { ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import type { State } from '../../../src/games/belt-foundry/core/state';

/**
 * Watches what every company does about people and changes nothing: when it has beds, when it calls somebody aboard, when the first one
 * arrives and how they are, what it earned with that and with goods, and what a rival of the game thought of cabins as long as it had none.
 */
export function watchSettlers(state: State) {
  const { people, town } = state.colony!;
  const seats = state.corps.filter((c) => !c.raider).map((c) => c.seat);
  const cents = () => state.accounts.map((a) => a.cash);
  const start = cents();
  const each = seats.map(() => ({
    beds: 0,
    /** Minutes at which it first had a bed, first took somebody aboard and first brought somebody. */
    bedsAt: null as number | null,
    boardsAt: null as number | null,
    firstAt: null as number | null,
    trips: [] as { minute: number; n: number; fare: number; health: number; happiness: number }[],
    jobs: {} as Record<string, number>,
    chosen: {} as Record<string, number>,
    /** Ships it lost. */
    lost: 0,
  }));
  const before = seats.map((seat) => ({ delivered: people.tallies[seat].delivered, fares: 0, health: 0, happiness: 0 }));
  const thoughts: { minute: number; seat: number; cash: number; pace: number; yard: Record<string, number> }[] = [];
  const minute = () => +(state.tick / 600).toFixed(1);
  const cr = (n: number) => Math.round(n / 100);
  return {
    /** Call after every tick. */
    look() {
      if (state.tick % 10 === 0)
        for (const seat of seats) {
          const e = each[seat];
          e.beds = 0;
          for (const hull of state.hulls) if (hull.owner === seat) for (const part of hull.parts) if (part.type === 'cabin') e.beds += 2;
          if (e.beds) e.bedsAt ??= minute();
          if (people.tallies[seat].boarded) e.boardsAt ??= minute();
        }
      for (const seat of seats) {
        const t = people.tallies[seat],
          b = before[seat],
          e = each[seat];
        if (t.delivered === b.delivered) continue;
        e.firstAt ??= minute();
        const n = t.delivered - b.delivered,
          fare = town.fares[seat] - b.fares;
        const last = e.trips.at(-1);
        const health = t.health - b.health,
          happiness = t.happiness - b.happiness;
        if (last && minute() - last.minute < 2) Object.assign(last, { n: last.n + n, fare: last.fare + fare, health: last.health + health, happiness: last.happiness + happiness });
        else e.trips.push({ minute: minute(), n, fare, health, happiness });
        before[seat] = { delivered: t.delivered, fares: town.fares[seat], health: t.health, happiness: t.happiness };
      }
      if (state.tick % 600 === 0)
        for (const seat of seats) {
          const colony = (state.corps[seat].mind as ColonyMind | null)?.colony;
          if (!colony) continue;
          const act = colony.job?.act.do ?? 'none';
          each[seat].jobs[act] = (each[seat].jobs[act] ?? 0) + 1;
          for (const n of colony.chosen) each[seat].chosen[n] ??= minute();
          if (!each[seat].beds && state.tick % 1800 === 0) thoughts.push({ minute: minute(), seat, cash: cr(state.accounts[seat].cash), pace: cr(colony.pace * 60), yard: Object.fromEntries(Object.entries(colony.yard).map(([k, v]) => [k, cr(v)])) });
        }
    },
    result() {
      const now = cents();
      return {
        seats: seats.map((seat) => {
          const { trips, ...e } = each[seat],
            t = people.tallies[seat],
            d = town.dealings[seat],
            tally = state.corps[seat].tally!;
          return {
            seat,
            human: state.corps[seat].human,
            ...e,
            boarded: t.boarded,
            delivered: t.delivered,
            dead: t.dead,
            rescued: t.rescued,
            health: t.delivered ? Math.round(t.health / t.delivered) : null,
            happiness: t.delivered ? Math.round(t.happiness / t.delivered) : null,
            cash: cr(now[seat]),
            gain: cr(now[seat] - start[seat]),
            fares: cr(town.fares[seat]),
            toColony: cr(d.earned),
            fromColony: cr(d.paid),
            /** What everybody else paid for its goods. */
            market: cr(tally.earned.reduce((a, b) => a + b, 0)),
            trips: trips.map((x) => ({ ...x, fare: cr(x.fare), health: Math.round(x.health / x.n), happiness: Math.round(x.happiness / x.n) })),
          };
        }),
        /** People who wait at each exchange at the end, and how many ever came. */
        waiting: state.world.stations.slice(0, state.colony!.station).map((_, i) => people.list.filter((p) => p.at.on === 'exchange' && p.at.station === i).length),
        came: people.next - 1,
        thoughts,
        full: FULL,
      };
    },
  };
}
