import { inventory } from '../../../src/games/belt-foundry/core/audit';
import { bag, indexOf, pour } from '../../../src/games/belt-foundry/core/bag';
import { assemble } from '../../../src/games/belt-foundry/core/match';
import { planOf } from '../../../src/games/belt-foundry/core/hull';
import type { Person } from '../../../src/games/belt-foundry/core/colony/state';
import type { Hull, State } from '../../../src/games/belt-foundry/core/state';
import { countGift } from '../../../src/games/belt-foundry/core/tally';
import { CELL, LIFE, MODULES, NEEDS, POINT, type ModuleDef, type ModuleType, type Placed, type Stock } from '../../../src/games/belt-foundry/shared';

const put = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
/** Rooms along both sides of one corridor, engines behind, an airlock in front. */
export function along(rooms: readonly ModuleType[], engines = 1): Placed[] {
  const out: Placed[] = [];
  let up = 0,
    down = 0;
  for (const type of rooms) {
    const { w, h } = MODULES[type] as ModuleDef;
    if (up <= down) {
      out.push(put(type, up, -h));
      up += w;
    } else {
      out.push(put(type, down, 1));
      down += w;
    }
  }
  const end = Math.max(up, down);
  const spine = Array.from({ length: end + 1 }, (_, i) => put('corridor', i - 1, 0));
  return [...Array.from({ length: engines }, (_, i) => put('thruster', -3, i, 2)), ...Array.from({ length: engines - 1 }, (_, i) => put('corridor', -1, i + 1)), ...spine, ...out, put('airlock', end, 0)];
}
/** Two cabins, air for four, a store. Nobody eats at a table. */
export const EXPRESS = along(['command', 'quarters', 'reactor', 'reactor', 'oxygen', 'oxygen', 'cabin', 'cabin', 'smallStorage']);
/** Rooms along two corridors, one below the other, for ships that would get too long. */
export function decks(rooms: readonly ModuleType[], engines = 2): Placed[] {
  const ends = [0, 0, 0, 0];
  const out = rooms.map((type) => {
    const { w, h } = MODULES[type] as ModuleDef;
    // Between the corridors there is only space for rooms of two cells.
    const lines = h > 2 ? [0, 3] : [0, 1, 2, 3];
    const line = lines.reduce((a, b) => (ends[b] < ends[a] ? b : a));
    ends[line] += w;
    return put(type, ends[line] - w, [-h, 1, 5 - h, 6][line]);
  });
  const end = Math.max(...ends);
  const spine = Array.from({ length: end + 1 }, (_, i) => put('corridor', i - 1, 0));
  return [
    ...Array.from({ length: engines }, (_, i) => put('thruster', -3, i + 1, 2)),
    ...Array.from({ length: 4 }, (_, i) => put('corridor', -1, i + 1)),
    ...spine,
    ...spine.map((c) => ({ ...c, y: 5 })),
    ...out,
    put('airlock', end, 0),
  ];
}
/** Everything that people want, with so many cabins. */
export const liner = (cabins: number): Placed[] =>
  decks(['command', 'quarters', 'reactor', 'reactor', 'quarters', 'bigOxygen', ...(cabins > 8 ? (['bigOxygen'] as const) : []), 'cafeteria', 'bathroom', 'bathroom', ...Array.from({ length: cabins }, () => 'cabin' as const), 'smallStorage', 'smallStorage', 'recHall']);

/** A ship of a company with goods aboard, lying still at a station. Everything it is made of is counted as brought in. */
export function shipAt(state: State, station: number, modules: readonly Placed[], cargo: Stock = {}, seat = 0): Hull {
  const before = inventory(state);
  const hull = assemble(state, seat, 'Test ship', modules, cargo);
  const came = inventory(state).map((n, g) => n - before[g]);
  pour(state.ledger.arrived, came);
  countGift(state.corps[seat], came);
  park(state, hull, station);
  return hull;
}
/** Puts a ship beside a station, with its airlock in reach. */
export function park(state: State, hull: Hull, station: number) {
  const at = state.world.stations[station];
  Object.assign(hull, { x: at.x + at.radius + planOf(hull).radius + 12 * CELL, y: at.y, heading: 32768, vx: 0, vy: 0, spin: 0, route: [], moved: state.tick });
}
/** Fills the bins of rooms for people, as bots would. */
export function serve(state: State, hull: Hull) {
  for (const part of hull.parts) {
    const { bins } = MODULES[part.type] as ModuleDef;
    if (!bins || !part.input) continue;
    bag(bins).forEach((most, g) => {
      const n = most - part.input![g];
      if (n <= 0) return;
      part.input![g] += n;
      state.ledger.arrived[g] += n;
      const gift = bag();
      gift[g] = n;
      countGift(state.corps[hull.owner], gift);
    });
  }
}
/** People who wait at an exchange, beside those that came by themselves. */
export function waiting(state: State, n: number, station = 0): Person[] {
  const { people } = state.colony!;
  const { needs, health, happiness } = LIFE.start;
  const more = Array.from({ length: n }, (): Person => ({
    id: people.next++,
    looks: people.next * 31,
    owner: null,
    at: { on: 'exchange', station },
    due: state.tick,
    berth: null,
    errand: null,
    doing: { what: 'idle', since: state.tick, until: null },
    needs: Object.fromEntries(NEEDS.map((k) => [k, needs[k] * POINT])) as Person['needs'],
    health: health * POINT,
    happiness: happiness * POINT,
    suit: null,
    tank: LIFE.suit * 10,
    mend: 0,
    day: { number: -1, meals: 0, washes: 0, plays: 0 },
  }));
  people.list.push(...more);
  return more;
}
export const FOOD = indexOf.food;
export const WATER = indexOf.water;
