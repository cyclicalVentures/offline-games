import { CELL, MODULES, PACKET, type ModuleType, type Sector } from '../../shared';
import { BATCHES, KINDS, STEEL, bag, type Bag } from '../bag';

/**
 * A coarse look ahead for one corporation, from what it knows about itself. It
 * moves in ten-second steps and treats goods as a flow, so one run costs a
 * fraction of a millisecond and a rival can compare many plans.
 */

export const SECTORS: readonly Sector[] = [
  'metalworks',
  'chemical',
  'electronics',
  'mechanical',
  'advancedElectronics',
  'systems',
];
const RAWS = 6;
/** The first basic factory of each sector. */
export const BASIC: Readonly<Record<Sector, ModuleType>> = {
  metalworks: 'metalworks',
  chemical: 'chemical',
  electronics: 'electronics',
  mechanical: 'mechanical',
  advancedElectronics: 'advancedElectronics',
  systems: 'systems',
};

/** What a corporation has to work with. */
export interface Means {
  hold: number;
  arms: number;
  robots: number;
  /** Energy a second from reactors. */
  output: number;
  /** Batches that run at once, by position in `SECTORS`. */
  lines: number[];
  thrust: number;
  mass: number;
  /** Cells its best sensor covers. */
  sight: number;
}
export interface Outlook {
  means: Means;
  /** Goods it can use, wherever they are on board. */
  stock: Bag;
  /** Parts its project modules still lack. */
  project: Bag;
  /** Modules being built: what they lack and the robot work left in seconds. */
  sites: { type: ModuleType; missing: Bag; work: number }[];
  /**
   * For each raw good: what lies around, nearest first, with the flight there in
   * seconds. The last entry stands for ore it still has to find.
   */
  ore: { units: number; travel: number }[][];
  /** Seconds one robot needs to fetch and deliver one load, as measured. */
  trip: number;
  /** Goods that arrive with the next visit to the depot. */
  supply: { in: number; goods: Bag } | null;
}
export interface Forecast {
  /** Seconds until the last project part is installed. */
  finish: number;
  /** True when it ran out of time first, and `finish` only ranks plans against each other. */
  late: boolean;
}

export const HORIZON = 5400;
/** Goods flow in fractions here, so this much too little still counts as enough. */
const ENOUGH = 1e-4;
/** Ore it digs beyond what it lacks, while it is there. */
const SPARE = 5;
/** Robots rarely have full hands. */
const LOAD = 3;
/** Seconds to install a project module once its parts are there. */
const INSTALL = 60;
const CORRIDOR = 2;

// Recipes as flat tables, deepest goods first, so one pass works a bill back to raw materials.
const CHAIN = BATCHES.flatMap((batch) => batch ?? []).reverse();
const COUNT = CHAIN.length;
const GOOD = Int32Array.from(CHAIN, (b) => b.good);
const OUTPUT = Float64Array.from(CHAIN, (b) => b.output);
const LINE = Int32Array.from(CHAIN, (b) => SECTORS.indexOf(b.sector as Sector));
const SECONDS = Float64Array.from(CHAIN, (b) => b.ticks / 10);
const ENERGY = Float64Array.from(
  CHAIN,
  (b, i) => SECONDS[i] * MODULES[BASIC[b.sector as Sector]].energy!.use,
);
const TRIPS = Float64Array.from(
  CHAIN,
  (b, i) => b.inputs.reduce((sum, n) => sum + n, b.output) / LOAD + ENERGY[i] / PACKET,
);
/** Inputs of recipe `i` sit at `FIRST[i]` up to `FIRST[i + 1]`. */
const FIRST = new Int32Array(COUNT + 1);
const USED: number[] = [];
const AMOUNT: number[] = [];
CHAIN.forEach((b, i) => {
  b.inputs.forEach((n, g) => {
    if (!n) return;
    USED.push(g);
    AMOUNT.push(n);
  });
  FIRST[i + 1] = USED.length;
});

const boms = new Map<ModuleType, Bag>();
/** Parts for a module and the walkway it usually needs. */
export function partsFor(type: ModuleType): Bag {
  let parts = boms.get(type);
  if (!parts) {
    parts = bag(MODULES[type].bom);
    parts[STEEL] += CORRIDOR;
    boms.set(type, parts);
  }
  return parts;
}

export function add(means: Means, type: ModuleType, times = 1) {
  const def = MODULES[type];
  means.hold += (def.hold ?? 0) * times;
  means.robots += (def.robots ?? 0) * times;
  means.output += (def.reactor?.output ?? 0) * times;
  means.thrust += (def.thrust ?? 0) * times;
  means.mass += (def.mass + CORRIDOR * 2) * times;
  if (def.sight) means.sight = Math.max(means.sight, def.sight / CELL);
  if (def.mining) means.arms += times;
  if (def.factory) means.lines[SECTORS.indexOf(def.factory.sector)] += def.factory.scale * times;
}

/** Cells a second, as `motionOf` works it out for a hull that pushes one way. */
const speedOf = (means: Means, load: number) =>
  Math.max(0.2, Math.min(12, (means.thrust / (means.mass + load)) * 8));

/**
 * The project's parts, and with them what the last batch of each good makes too
 * much. Goods flow in fractions below, but a factory only makes whole batches,
 * and near the end that decides what is worth buying.
 */
function inBatches({ project, stock, supply }: Outlook, parts: readonly Bag[]): Bag {
  const goal = [...project],
    want = [...project];
  for (const need of parts) for (let g = 0; g < KINDS; g++) want[g] += need[g];
  for (let i = 0; i < COUNT; i++) {
    const g = GOOD[i];
    const missing = want[g] - stock[g] - (supply?.goods[g] ?? 0);
    if (missing <= ENOUGH) continue;
    const batches = Math.ceil((missing - ENOUGH) / OUTPUT[i]);
    goal[g] += batches * OUTPUT[i] - missing;
    for (let k = FIRST[i]; k < FIRST[i + 1]; k++) want[USED[k]] += batches * AMOUNT[k];
  }
  return goal;
}

/**
 * How long the project takes if these modules are built first, in this order.
 * Gives up at `limit`, because a plan slower than the best one needs no exact number.
 */
export function forecast(outlook: Outlook, plan: readonly ModuleType[], limit = HORIZON): Forecast {
  const means: Means = { ...outlook.means, lines: [...outlook.means.lines] };
  const stock = Float64Array.from(outlook.stock);
  /** The site each good comes from now, and what is left there. */
  const site = outlook.ore.map(() => 0);
  const ore = Float64Array.from(outlook.ore, (sites) => sites[0]?.units ?? 0);
  /** Seconds of flight before it can dig there, and the units it can dig before it has to fly again. */
  const way = Float64Array.from(outlook.ore, (sites) => sites[0]?.travel ?? 0),
    haul = new Float64Array(RAWS);
  const types = [...outlook.sites.map((s) => s.type), ...plan];
  const parts = [...outlook.sites.map((s) => s.missing), ...plan.map(partsFor)];
  const goal = inBatches(outlook, parts);
  /** When each module is finished. -1 while it waits for parts, 0 once it works. */
  const due = types.map(() => -1);
  let waiting = types.length,
    building = 0;
  const usual = speedOf(outlook.means, 40);
  /** Robots walk farther on a bigger ship. */
  const stretch = (mass: number) => 1 + 0.5 * (Math.sqrt(mass / outlook.means.mass) - 1);
  let trip = outlook.trip;
  const want = new Float64Array(KINDS),
    asked = new Float64Array(KINDS),
    free = new Float64Array(KINDS),
    runs = new Float64Array(COUNT),
    busy = new Float64Array(SECTORS.length),
    dig = new Float64Array(RAWS),
    lack = new Float64Array(RAWS);
  let supply = outlook.supply;
  let left = 0,
    before = 0,
    pace = 0;

  for (let time = 0, step = 10; time < limit; time += step) {
    if (time >= 120) step = 20;
    // Seconds of work done in the last step, and what was left after it.
    pace = before - left;
    before = left;
    if (supply && time >= supply.in) {
      for (let g = 0; g < KINDS; g++) stock[g] += supply.goods[g];
      supply = null;
    }
    // Start whatever has all its parts. Later modules may overtake the first few that wait.
    want.set(goal);
    free.set(stock);
    if (waiting || building) {
      let passed = 0;
      for (let i = 0; i < types.length; i++) {
        if (due[i] > 0) {
          if (time < due[i]) continue;
          due[i] = 0;
          building--;
          add(means, types[i]);
          trip = outlook.trip * stretch(means.mass);
        }
        if (due[i] === 0) continue;
        const need = parts[i];
        let ready = passed < 3;
        for (let g = 0; g < KINDS && ready; g++) ready = free[g] >= need[g] - ENOUGH;
        if (ready) {
          for (let g = 0; g < KINDS; g++) {
            stock[g] -= need[g];
            free[g] -= need[g];
          }
          due[i] = time + MODULES[types[i]].work + 2 * trip;
          waiting--;
          building++;
          continue;
        }
        for (let g = 0; g < KINDS; g++) {
          want[g] += need[g];
          // Keep what the next module needs away from the factories.
          if (!passed) free[g] -= need[g];
        }
        passed++;
      }
    }

    // Everything still to be made, worked back to raw materials.
    let open = waiting + building > 0;
    left = 0;
    asked.fill(0);
    for (let i = 0; i < COUNT; i++) {
      const batches = (want[GOOD[i]] - stock[GOOD[i]]) / OUTPUT[i];
      runs[i] = batches > 1e-6 ? batches : 0;
      if (!runs[i]) continue;
      open = true;
      left += batches * SECONDS[i];
      for (let k = FIRST[i]; k < FIRST[i + 1]; k++) {
        want[USED[k]] += batches * AMOUNT[k];
        asked[USED[k]] += batches * AMOUNT[k];
      }
    }
    let held = 0,
      need = 0,
      kinds = 0;
    for (let g = 0; g < KINDS; g++) held += stock[g];
    for (let g = 0; g < RAWS; g++) {
      const short = want[g] - stock[g];
      dig[g] = 0;
      if (short <= 1e-6) continue;
      open = true;
      left += short * 3;
      // Dig for whatever runs out first.
      if (ore[g] <= 0) continue;
      lack[g] = short;
      need += dig[g] = short / (2 + stock[g]);
      kinds++;
    }
    // Shares of a crumb never quite reach zero, so the last half second of work counts as done.
    if (!open || (left < 0.5 && !waiting && !building)) {
      // It was done somewhere within the last step.
      const spare = pace > before ? step * (1 - before / pace) : 0;
      return { finish: time - spare + INSTALL, late: false };
    }

    // Factories that compete for a good or a machine share it by what is still needed.
    busy.fill(0);
    for (let i = 0; i < COUNT; i++) {
      if (!runs[i]) continue;
      let share = 1;
      for (let k = FIRST[i]; k < FIRST[i + 1]; k++)
        share = Math.min(share, Math.max(0, free[USED[k]]) / asked[USED[k]]);
      runs[i] = Math.min(runs[i] * share, (means.lines[LINE[i]] * step) / SECONDS[i]);
      busy[LINE[i]] += runs[i] * SECONDS[i];
    }
    let trips = 0,
      energy = 0;
    for (let i = 0; i < COUNT; i++) {
      if (!runs[i]) continue;
      runs[i] *= Math.min(1, (means.lines[LINE[i]] * step) / busy[LINE[i]]);
      trips += runs[i] * TRIPS[i];
      energy += runs[i] * ENERGY[i];
    }
    // What the arms could cut, with the flights between rocks.
    let mined = 0,
      flown = 0;
    if (need && means.arms) {
      const slower = usual / speedOf(means, held);
      const load = Math.max(8, (means.hold * 0.6) / kinds);
      for (let g = 0; g < RAWS; g++) {
        if (!dig[g]) continue;
        let time = (step * dig[g]) / need;
        dig[g] = 0;
        if (way[g] > 0) {
          // Better sensors shorten a search, not a flight.
          const search = site[g] === outlook.ore[g].length - 1 ? outlook.means.sight / means.sight : 1;
          const hop = Math.min(time, way[g] * slower * search);
          way[g] -= hop / (slower * search);
          time -= hop;
          flown += hop;
          if (way[g] > 1e-6) continue;
          way[g] = 0;
          haul[g] = load;
        }
        dig[g] = Math.min((time * means.arms) / 3, ore[g], haul[g], lack[g] + SPARE);
        mined += dig[g];
      }
    }
    const space = Math.max(0, means.hold - held);
    const fits = mined > space ? space / mined : 1;
    // At full power engines burn a third of what they push. Most of a flight is coasting.
    const burnt = (flown * means.thrust) / 8;
    trips += mined * fits * 0.5 + burnt / PACKET;
    energy += mined * fits * 60 + burnt;

    // Robots and reactors serve everyone, so a shortage slows everything alike.
    const crew = ((Math.max(0.5, means.robots - building) * step) / trip) * 0.9;
    const share = Math.min(1, crew / Math.max(1e-9, trips), (means.output * step) / Math.max(1e-9, energy));
    for (let i = 0; i < COUNT; i++) {
      const batches = runs[i] * share;
      if (!batches) continue;
      for (let k = FIRST[i]; k < FIRST[i + 1]; k++) stock[USED[k]] -= batches * AMOUNT[k];
      stock[GOOD[i]] += batches * OUTPUT[i];
    }
    if (mined)
      for (let g = 0; g < RAWS; g++) {
        const n = dig[g] * fits * share;
        stock[g] += n;
        ore[g] -= n;
        haul[g] -= n;
        if (ore[g] < 0.01 && site[g] + 1 < outlook.ore[g].length) {
          ore[g] = outlook.ore[g][++site[g]].units;
          haul[g] = 0;
        }
        if (n && haul[g] < 0.01) way[g] = outlook.ore[g][site[g]].travel;
      }
  }
  return { finish: HORIZON + left, late: true };
}
