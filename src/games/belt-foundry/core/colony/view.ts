import { SHOWN_WAITING, wantedBy, type ColonyReport, type ColonyView } from '../../shared';
import { toStock } from '../bag';
import type { State } from '../state';
import type { ColonyState } from './state';
import { dealingsOf, townView } from './town';

/** What one seat may know of the colony and of everybody who is no bot. */
export function colonyView(state: State, seat: number, { clock, people, station, town }: ColonyState): ColonyView {
  void seat;
  const colony = { clock, people, station, town };
  const now = townView(state, colony);
  return {
    clock: { ends: clock.ends, minutes: clock.minutes, extended: clock.extended.length },
    station,
    town: { ...now, brought: Object.fromEntries(Object.entries(now.brought).filter(([one]) => !state.corps[Number(one)].raider)) },
    waiting: state.world.stations.map((_, i) => {
      const there = people.list.filter((p) => p.at.on === 'exchange' && p.at.station === i);
      return { count: there.length, looks: there.slice(0, SHOWN_WAITING).map((p) => p.looks) };
    }),
    people: {},
    strangers: {},
  };
}

/** For everybody, once the time is up. */
export function colonyReport(state: State, colony: ColonyState): ColonyReport {
  const { clock, people } = colony;
  const town = townView(state, colony);
  return {
    minutes: clock.minutes,
    extended: clock.extended.length,
    population: town.population,
    wanted: Math.floor(wantedBy(state.tick)),
    dead: people.tallies.reduce((n, t) => n + t.dead, 0),
    cash: town.cash,
    companies: Object.fromEntries(
      people.tallies.flatMap((tally, seat) => {
        if (state.corps[seat].raider) return [];
        const { sold, earned, bought, paid } = dealingsOf(state, colony, seat);
        return [[seat, { ...tally, sold: toStock(sold), earned, bought: toStock(bought), paid }]];
      }),
    ),
  };
}
