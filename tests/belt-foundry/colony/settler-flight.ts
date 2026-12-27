/**
 * node --import tsx tests/belt-foundry/colony/settler-flight.ts ships=start,berths,berths+an_engine far=3000,6000 seed=11 set=...
 *
 * Seconds from an exchange to the colony and back in the real game, out with people in every bed and back without, next to what a
 * rival reckons with. The ships are the ones that rivals build. Names of rooms are those in `rivals/colony/design.ts`.
 */
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { planOf } from '../../../src/games/belt-foundry/core/hull';
import { step } from '../../../src/games/belt-foundry/core/step';
import { bundle, shipOf } from '../../../src/games/belt-foundry/core/rivals/colony/design';
import { craftOf } from '../../../src/games/belt-foundry/core/rivals/colony/read';
import { CELL, distance, flightTime, type Command, type Handling } from '../../../src/games/belt-foundry/shared';
import { colonyMatch } from './fixture';
import { apply } from './reserve-knobs';
import { liner, shipAt } from './people-ships';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split(/=(.*)/s)));
const { ships = 'start,berths,a_counter+an_engine', far = '3000', seed = '11', set = '' } = args;
apply(set);
for (const cells of (far as string).split(',')) {
  apply('far:' + cells);
  for (const name of (ships as string).split(',')) {
    const names = name === 'start' || name === 'liner20' ? [] : bundle(name.replaceAll('_', ' ').split('+'), new Set(['the first ship']));
    const modules = name === 'liner20' ? liner(10) : shipOf(names);
    const state = colonyMatch({ seed: Number(seed), seats: 1, minutes: 50 });
    const { people, station } = state.colony!;
    const beds = 2 * modules.filter((m) => m.type === 'cabin').length;
    while (state.tick < 7800 || people.list.filter((p) => p.at.on === 'exchange' && p.at.station === 0).length < beds) step(state);
    const cargo = { water: Math.max(4, beds * 4), food: beds * 3 };
    const hull = shipAt(state, 0, modules, cargo);
    const order = (c: Command) => perform(state, 0, c).ok || console.log('refused', c.type);
    const until = (ready: () => boolean, most: number) => {
      const from = state.tick;
      while (!ready() && state.tick - from < most * 10 && !state.result) step(state);
      return (state.tick - from) / 10;
    };
    until(() => false, 90);
    if (beds) {
      order({ type: 'board', ship: hull.id, count: beds });
      until(() => people.tallies[0].boarded >= beds && !people.list.some((p) => p.owner === 0 && p.errand?.do === 'board'), 120);
    }
    const fly = (to: number) => {
      order({ type: 'visitDepot', ship: hull.id, station: to, queue: false });
      return until(() => !hull.route.length, 1500);
    };
    const a = state.world.stations[0],
      b = state.world.stations[station];
    const out = fly(station);
    const arrived = people.list.filter((p) => p.owner === 0);
    const mean = (of: 'health' | 'happiness') => (arrived.length ? Math.round(arrived.reduce((n, p) => n + p[of], 0) / arrived.length / 60000) : null);
    const [health, happiness] = [mean('health'), mean('happiness')];
    if (beds) {
      order({ type: 'disembark', ship: hull.id, people: null, least: null });
      until(() => people.tallies[0].delivered + people.tallies[0].dead >= beds, 200);
    }
    const back = fly(0);
    const craft = craftOf(modules, 0, 0, { x: 0, y: 0 }) as { handling: Handling; laden?: Handling };
    const way = distance(a.x, a.y, b.x, b.y) - 80 * CELL;
    const guess = (h: Handling) => Math.round(flightTime(h, way) ?? -1);
    console.log(`${name.padEnd(40)} ${(distance(a.x, a.y, b.x, b.y) / CELL).toFixed(0)} cells, ${beds} beds, mass ${Math.round(craft.handling.mass)}: out ${out} s, back empty ${back} s | reckoned ${guess(craft.laden ?? craft.handling)} and ${guess(craft.handling)} | delivered ${people.tallies[0].delivered}, health ${health}, happiness ${happiness}, engines ${planOf(hull).thrusters.length}`);
  }
}
