import { CELL, GOODS, GOOD_INFO, TURN, cosine, distance, headingTo, sine, wrapHeading, type Cell, type Good } from '../shared';
import { bag, indexOf, pour } from './bag';
import { notify } from './notices';
import { blockedAt, shapeOf } from './physics';
import { below, between, shuffle, type Streams } from './random';
import { makeAsteroid, makeWreck, oreIn, spread } from './rocks';
import { ARRIVALS, DEPOT, MAP, RARE, WRECKS, type MapPlan } from './rules';
import { discover } from './sight';
import type { Arrival, Rock, State, World } from './state';

/** Cells left between two rocks of a field, so that a grown ship fits through. */
const GAP = 22;

interface Layout {
  /** The field centres the generator actually used, kept only for naming the winning layout. */
  centres: Cell[];
  homes: { angle: number; x: number; y: number }[];
  rocks: Rock[];
  stations: World['stations'];
}

/** Tries some layouts from the seed and keeps the one that treats every start most alike. */
export function makeWorld(streams: Streams, seats: number, people = 0, plan: MapPlan = MAP): Layout {
  let best: Layout | null = null, gap = Infinity;
  const { near, zone } = plan;
  // One start is even by itself. With two or three there are few regions to go round, so it takes more tries.
  const tries = !near ? 8 : seats === 1 ? 1 : seats < 4 ? 24 : 8;
  for (let attempt = 0; attempt < tries; attempt++) {
    const layout = draft(streams, seats, people, plan);
    const scores = layout.homes.map((home) => (near ? nearby(home, layout.rocks, zone, near) : opportunity(home, layout.rocks, zone)));
    const spreadOf = Math.max(...scores) / Math.max(1, Math.min(...scores));
    if (spreadOf >= gap) continue;
    if (plan.stations?.three) {
      const sites = exchangesFor(layout, plan);
      // Prefer the most balanced seeded field that still admits a safe triangle.
      if (!sites) continue;
      layout.stations = sites;
    }
    gap = spreadOf;
    best = layout;
  }
  // Reserve the triangle first on an exceptionally dense belt. Recheck
  // actual rock outlines, since a crowded field can exhaust its spot retries.
  if (!best) {
    const layout = draft(streams, seats, people, plan, true);
    const sites = exchangesFor(layout, plan);
    if (!sites) throw new Error('No safe exchange triangle on this map');
    layout.stations = sites;
    best = layout;
  }
  best.rocks.forEach((rock, i) => (rock.id = i + 1));
  return best;
}

/** Reference value of the shared ore within `near` of a start. What is next to it counts in full, what is that far off not at all. */
function nearby(home: { x: number; y: number }, rocks: readonly Rock[], zone: number, near: number): number {
  let sum = 0;
  for (const rock of rocks) {
    const far = distance(home.x, home.y, rock.x, rock.y);
    if (far <= zone || far >= near) continue;
    let value = 0;
    oreIn(rock).forEach((n, g) => (value += n * GOOD_INFO[GOODS[g]].reference));
    sum += value * (1 - far / near);
  }
  return sum;
}

/** Reference value of shared ore, worth less the farther it is from a start and the depot. */
export function opportunity(home: { x: number; y: number }, rocks: readonly Rock[], zone: number): number {
  let sum = 0;
  for (const rock of rocks) {
    const far = distance(home.x, home.y, rock.x, rock.y);
    if (far <= zone) continue;
    let value = 0;
    oreIn(rock).forEach((n, g) => (value += n * GOOD_INFO[GOODS[g]].reference));
    sum += value / (150 * CELL + far + distance(rock.x, rock.y, 0, 0) / 2);
  }
  return sum;
}

/** Reference value of one unit of a mixture. */
const worth = (ore: Partial<Record<string, number>>) => {
  const parts = Object.entries(ore) as [Good, number][];
  return parts.reduce((sum, [good, n]) => sum + n * GOOD_INFO[good].reference, 0) / parts.reduce((sum, [, n]) => sum + n, 0);
};

/**
 * Three or more people get places with the same distance between them, as far as that works out, and
 * rivals the ones in between. Otherwise two friends could be neighbours and the third far away.
 */
export function placed(order: readonly number[], people: number): number[] {
  if (people < 3) return [...order];
  const friends = order.filter((seat) => seat < people);
  const others = order.filter((seat) => seat >= people);
  const theirs = new Set(friends.map((_, i) => Math.floor((i * order.length) / people)));
  return order.map((_, i) => (theirs.has(i) ? friends : others).shift()!);
}

// Preserve fractional heading units until projection. TURN is
// not divisible by three. Only station coordinates need rounding.
function bearings(phase: number) {
  return [0, 1, 2].map(i => {
    const a = phase + i * TURN / 3;
    return { x: cosine(a), y: sine(a) };
  });
}

function triangle(directions: Cell[], radius: number, safe: number): Layout['stations'] {
  return directions.map(d => ({
    x: Math.round(d.x * radius), y: Math.round(d.y * radius), radius: DEPOT.radius, safe,
  }));
}

/** The seeded ore fields and starts stay put. Rotate and resize the entire
 * triangle together, preferring short, comparable trips for all companies. */
function exchangesFor({ homes, rocks, stations }: Layout, plan: MapPlan): Layout['stations'] | null {
  const { safe, ring } = plan.stations!;
  const phase = headingTo(stations[0].x, stations[0].y);
  const avoid = rocks.map(r => ({ x: r.x, y: r.y, d2: (shapeOf(r).radius + safe + (plan.off ?? 0)) ** 2 }));
  let best: Layout['stations'] | null = null, least = Infinity;
  // Leave 60 cells for a large hull between the bolts and a safe zone.
  const inner = (plan.quasar?.reach ?? 0) + safe + 60 * CELL;
  for (let i = 0; i < 120; i++) {
    const dirs = bearings(phase + i * TURN / 360);
    for (let r = Math.max(inner + CELL, ring - 50 * CELL); r <= ring + 50 * CELL; r += 5 * CELL) {
      if (r + safe >= plan.radius - 1 || r * Math.sqrt(3) <= 2 * safe + 2) continue;
      const sites = triangle(dirs, r, safe);
      const trips = homes.map(h => Math.min(...sites.map(p => distance(h.x, h.y, p.x, p.y))));
      const near = Math.min(...trips), far = Math.max(...trips);
      if (near <= plan.zone + safe + 140 * CELL || far >= 460 * CELL || far - near > 165 * CELL) continue;
      const cost = far + 2 * (far - near) + 3 * Math.abs(r - ring) / 4;
      if (cost >= least || sites.some(p => avoid.some(o => (o.x - p.x) ** 2 + (o.y - p.y) ** 2 <= o.d2))) continue;
      best = sites;
      least = cost;
    }
  }
  return best;
}

function draft(streams: Streams, seats: number, people: number, plan: MapPlan, reserveThree = false): Layout {
  const S = 'map';
  const start = below(streams, S, TURN);
  const order = shuffle(
    streams,
    S,
    Array.from({ length: seats }, (_, i) => i),
  );
  const homes: Layout['homes'] = [];
  const rocks: Rock[] = [];
  const round = placed(order, people);
  round.forEach((seat, i) => {
    const angle = wrapHeading(start + Math.round((i * TURN) / seats));
    homes[seat] = { angle, x: Math.round(cosine(angle) * plan.ring), y: Math.round(sine(angle) * plan.ring) };
  });
  const stations: World['stations'] = [];
  if (plan.stations) {
    const { ring, safe, turn } = plan.stations;
    // Keep the seeded clearings used for placing the fields in earlier
    // games. Only the final exchange sites become stations in a new match.
    // Fold evenly spaced starts onto one third-turn sector. Put a vertex
    // halfway between the two central bearings for an even number of bearings.
    const count = seats % 3 ? seats : seats / 3;
    if (reserveThree) {
      stations.push(...triangle(bearings(start + (count % 2 ? 0 : TURN / (6 * count))), ring, safe));
    } else {
      for (let i = 0; i < 2; i++) {
        const angle = wrapHeading(start + Math.round((turn[seats] + i / 2) * TURN));
        stations.push({ x: Math.round(cosine(angle) * ring), y: Math.round(sine(angle) * ring), radius: DEPOT.radius, safe });
      }
    }
  } else stations.push({ ...DEPOT });
  // The same rocks at the same places around every start, turned with it. The first one lies
  // straight ahead of the starting ship.
  const side = below(streams, S, 2) ? 1 : -1;
  plan.home.forEach(({ ore, radius, share, far, shell }, i) => {
    const model = makeAsteroid(streams, S, 0, 0, 0, radius, share, ore, shell);
    const turn = side * Math.round((i * TURN * 3) / (plan.home.length * 2 + 1));
    for (const home of homes) {
      const angle = wrapHeading(home.angle + TURN / 2 + turn);
      rocks.push({
        ...structuredClone(model),
        x: Math.round(home.x + cosine(angle) * far),
        y: Math.round(home.y + sine(angle) * far),
        heading: wrapHeading(model.heading + home.angle),
      });
    }
  });

  const { off = 0 } = plan;
  const clear = (x: number, y: number, room: number) =>
    stations.every((s) => distance(x, y, s.x, s.y) > s.safe + off + room) &&
    distance(x, y, 0, 0) < plan.radius - room &&
    homes.every((h) => distance(x, y, h.x, h.y) > plan.zone + off + room) &&
    rocks.every((r) => distance(x, y, r.x, r.y) > room + shapeOf(r).radius);
  const place = (angle: number, wide: number, [low, high]: readonly [number, number], room: number) => {
    let spot = { x: 0, y: 0 };
    for (let i = 0; i < 60; i++) {
      const a = wrapHeading(angle + Math.round(between(streams, S, -wide, wide) * (1 + i / 20)));
      const far = between(streams, S, low, high) * plan.radius;
      spot = { x: cosine(a) * far, y: sine(a) * far };
      if (clear(spot.x, spot.y, room)) break;
    }
    return spot;
  };

  if (plan.between) {
    const { rocks: groups, beside = 0, out = 0, wide, first, mixes } = plan.between;
    // Halfway to the next start, so that it is as far for both, unless that is off the way to the depot.
    const off = Math.min(Math.round(TURN / 2 / seats), Math.round((TURN * 5) / 36));
    const middle = Math.max(out, beside / sine(off));
    /** The middle of a group, with the first start straight along the x axis. */
    const spotOf = (turn: number): Cell => {
      if (!first || !plan.stations) return { x: cosine(turn) * middle, y: sine(turn) * middle };
      // Beside the way to a station on that side. Not every start has one there, but every start has the same rocks.
      const { ring } = plan.stations;
      const to = Math.sign(turn) * Math.min(Math.round(TURN / 2 / seats), Math.round(TURN / 6));
      const way = wrapHeading(headingTo(cosine(to) * ring - plan.ring, sine(to) * ring) - Math.sign(turn) * Math.round(TURN / 24));
      return { x: plan.ring + cosine(way) * first, y: sine(way) * first };
    };
    let nth = 0;
    groups.forEach((group, half) => {
      const centre = spotOf(half ? -side * off : side * off);
      for (const { ore, radius, share, shell = 0 } of group) {
        const before = streams[S];
        const model = makeAsteroid(streams, S, 0, 0, 0, radius, share, ore, shell);
        const after = streams[S];
        // The same outline with other ore in it. The rest of the belt does not change with it.
        const models = homes.map((_, seat) => {
          const other = mixes?.[round.indexOf(seat) % mixes.length][nth];
          if (!other) return model;
          streams[S] = before;
          return makeAsteroid(streams, S, 0, 0, 0, radius, (share * worth(ore)) / worth(other), other, shell);
        });
        streams[S] = after;
        nth++;
        const at = (home: { angle: number }, x: number, y: number) => {
          const c = cosine(home.angle),
            s = sine(home.angle);
          return { x: x * c - y * s, y: x * s + y * c };
        };
        let x = 0,
          y = 0;
        for (let i = 0; i < 60; i++) {
          const a = below(streams, S, TURN);
          const far = between(streams, S, 0, wide * (1 + i / 20));
          x = centre.x + cosine(a) * far;
          y = centre.y + sine(a) * far;
          const room = (radius * 1.3 + shell + GAP) * CELL;
          const spots = homes.map((home) => at(home, x, y));
          if (spots.every((spot) => clear(spot.x, spot.y, room))) break;
        }
        // The same for every start, turned with it.
        homes.forEach((home, seat) => {
          const spot = at(home, x, y);
          rocks.push({
            ...structuredClone(models[seat]),
            x: Math.round(spot.x),
            y: Math.round(spot.y),
            heading: wrapHeading(model.heading + home.angle),
          });
        });
      }
    });
  }

  const centres: Cell[] = [];
  if (plan.middle) {
    centres.push({ x: 0, y: 0 });
    const { reach, fields, rare } = plan.middle;
    // More rocks for a full table, but no more than there is room for.
    const more = (1 + Math.ceil(seats / 3)) / 2;
    const stellium = { ...RARE, ore: { stellium: 1 }, shell: plan.shells?.rare ?? 0 };
    const list = [
      ...Array.from({ length: Math.round(rare * Math.max(RARE.rocks, seats + 2)) }, () => stellium),
      ...fields.flatMap((f) => Array.from({ length: Math.round(f.rocks * more) }, () => f)),
    ];
    for (const { ore, radius, share, shell = 0 } of list) {
      const size = between(streams, S, ...radius);
      const room = (size * 1.2 + shell + GAP / 2) * CELL;
      for (let i = 0; i < 80; i++) {
        const a = below(streams, S, TURN);
        // Evenly over the ground, and nothing right in the middle.
        const far = Math.sqrt(between(streams, S, (40 * CELL) ** 2, (reach - room / 2) ** 2));
        const x = cosine(a) * far,
          y = sine(a) * far;
        if (!clear(x, y, room)) continue;
        rocks.push(makeAsteroid(streams, S, 0, x, y, size, share, ore, shell));
        break;
      }
    }
  }

  // Every region is rich in one or two materials, so what lies nearby differs from start to start.
  // There is one more of each region for every three companies, so that a full table finds enough.
  const copies = Math.ceil(seats / 3);
  const regions = shuffle(
    streams,
    S,
    Array.from({ length: copies }, () => plan.fields).flat(),
  );
  const turnTo = below(streams, S, TURN);
  regions.forEach(({ ore, rocks: count, radius, share, ring, shell = 0 }, r) => {
    const angle = turnTo + Math.round((r * TURN) / regions.length);
    const centre = place(angle, TURN / (regions.length * 3), ring, 45 * CELL);
    centres.push(centre);
    for (let i = 0; i < count; i++) {
      const size = between(streams, S, ...radius);
      let spot = centre;
      for (let t = 0; t < 40; t++) {
        const a = below(streams, S, TURN);
        const far = between(streams, S, 0, 35 + count * 9) * CELL;
        spot = { x: centre.x + cosine(a) * far, y: centre.y + sine(a) * far };
        if (clear(spot.x, spot.y, (size * 1.3 + shell + GAP) * CELL)) break;
      }
      if (clear(spot.x, spot.y, (size * 1.3 + shell + GAP / 2) * CELL))
        rocks.push(makeAsteroid(streams, S, 0, spot.x, spot.y, size, share, ore, shell));
    }
  });
  // Enough for every warp drive without a trip under the bolts. What lies in the middle comes on top.
  const rare = Math.max(RARE.rocks, seats + 2);
  const first = below(streams, S, TURN);
  for (let i = 0; i < rare; i++) {
    const spot = place(first + Math.round((i * TURN) / rare), TURN / (rare * 4), RARE.ring, 20 * CELL);
    const size = between(streams, S, ...RARE.radius);
    rocks.push(makeAsteroid(streams, S, 0, spot.x, spot.y, size, RARE.share, { stellium: 1 }, plan.shells?.rare));
  }
  WRECKS.forEach((stock, i) => {
    const spot = place(
      first + Math.round(((i + 0.5) * TURN) / WRECKS.length),
      TURN / 12,
      [0.3, 0.8],
      14 * CELL,
    );
    const cells = Array.from({ length: 24 }, (_, c) => ({ x: c % 6, y: Math.floor(c / 6) }));
    const wreck = makeWreck(
      0,
      spread(cells, bag(stock)).cells,
      { id: 0, x: spot.x, y: spot.y, heading: below(streams, S, TURN), vx: 0, vy: 0, spin: 0, moved: 0 },
      { x: 3 * CELL, y: 2 * CELL },
    );
    wreck.x = Math.round(wreck.x);
    wreck.y = Math.round(wreck.y);
    rocks.push(wreck);
  });
  if (off) for (const rock of rocks.slice(homes.length * plan.home.length)) rock.roams = true;
  return { homes, rocks, stations, centres };
}

/** Picks the next rich rock that will drift in. Only the host ever knows it in advance. */
export function nextArrival(streams: Streams, after: number): Arrival {
  const S = 'arrivals';
  const { kinds, wait } = ARRIVALS;
  return {
    tick: after + Math.round(between(streams, S, wait * 0.7, wait * 1.3)),
    good: indexOf[kinds[below(streams, S, kinds.length)]],
  };
}

/** Brings in new rocks from the edge of the belt. They slow down and stay. */
export function runWorld(state: State) {
  const due = state.arrivals.filter((a) => a.tick <= state.tick);
  if (!due.length) return;
  state.arrivals = state.arrivals.filter((a) => a.tick > state.tick);
  const S = 'arrivals';
  const { radius } = state.world;
  for (const { tick, good } of due) {
    const name = GOODS[good] as Good;
    const share = name === 'stellium' ? RARE.share * 1.6 : ARRIVALS.share;
    const shell = name === 'stellium' ? state.world.shell : 0;
    const rock = makeAsteroid(state.streams, S, state.nextBody, 0, 0, ARRIVALS.radius, share, { [name]: 1 }, shell);
    rock.roams = true;
    for (let i = 0; i < 20; i++) {
      const from = below(state.streams, S, TURN);
      rock.x = Math.round(cosine(from) * radius * 0.97);
      rock.y = Math.round(sine(from) * radius * 0.97);
      // Across the belt off centre, so that it comes to rest somewhere between the middle and the edge.
      // It slides off the depot's surroundings and every start, so it never stops there.
      const aim = wrapHeading(from + TURN / 2 + Math.round(between(state.streams, S, -TURN / 10, TURN / 10)));
      const speed = between(state.streams, S, ARRIVALS.fast * 0.7, ARRIVALS.fast);
      rock.vx = cosine(aim) * speed;
      rock.vy = sine(aim) * speed;
      if (!blockedAt(state, rock, shapeOf(rock))) break;
    }
    rock.spin = below(state.streams, S, 1200) - 600;
    state.nextBody++;
    state.rocks.push(rock);
    pour(state.ledger.arrived, oreIn(rock));
    // Everyone hears about it at the same moment.
    for (const corp of state.corps) {
      discover(state, corp, rock, false);
      notify(state, corp.seat, { code: 'rockSighted', urgent: false, rock: rock.id, good });
    }
    state.arrivals.push(nextArrival(state.streams, tick));
  }
}
