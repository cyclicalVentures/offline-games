import { CELL, GOODS, GOOD_INFO, TURN, cosine, distance, sine, wrapHeading, type Good } from '../shared';
import { bag, indexOf, pour } from './bag';
import { notify } from './notices';
import { blockedAt, shapeOf } from './physics';
import { below, between, shuffle, type Streams } from './random';
import { makeAsteroid, makeWreck, oreIn, spread } from './rocks';
import { ARRIVALS, MAP, RARE, WRECKS, type MapPlan } from './rules';
import { discover } from './sight';
import type { Arrival, Rock, State, World } from './state';

/** Cells left between two rocks of a field, so that a grown ship fits through. */
const GAP = 22;

interface Layout {
  homes: { angle: number; x: number; y: number }[];
  rocks: Rock[];
}

/** Tries some layouts from the seed and keeps the one that treats every start most alike. */
export function makeWorld(streams: Streams, seats: number, world: World, people = 0, plan: MapPlan = MAP): Layout {
  let best: Layout | null = null,
    gap = Infinity;
  const { near, zone } = plan;
  // One start is even by itself. With two or three there are few regions to go round, so it takes more tries.
  const tries = !near ? 8 : seats === 1 ? 1 : seats < 4 ? 24 : 8;
  for (let attempt = 0; attempt < tries; attempt++) {
    const layout = draft(streams, seats, world, people, plan);
    const scores = layout.homes.map((home) => (near ? nearby(home, layout.rocks, zone, near) : opportunity(home, layout.rocks, zone)));
    const spreadOf = Math.max(...scores) / Math.max(1, Math.min(...scores));
    if (spreadOf < gap) {
      gap = spreadOf;
      best = layout;
    }
  }
  best!.rocks.forEach((rock, i) => (rock.id = i + 1));
  return best!;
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

function draft(streams: Streams, seats: number, world: World, people: number, plan: MapPlan): Layout {
  const S = 'map';
  const start = below(streams, S, TURN);
  const order = shuffle(
    streams,
    S,
    Array.from({ length: seats }, (_, i) => i),
  );
  const homes: Layout['homes'] = [];
  const rocks: Rock[] = [];
  placed(order, people).forEach((seat, i) => {
    const angle = wrapHeading(start + Math.round((i * TURN) / seats));
    homes[seat] = { angle, x: Math.round(cosine(angle) * plan.ring), y: Math.round(sine(angle) * plan.ring) };
  });
  // The same rocks at the same places around every start, turned with it. The first one lies
  // straight ahead of the starting ship.
  const side = below(streams, S, 2) ? 1 : -1;
  plan.home.forEach(({ ore, radius, share, far }, i) => {
    const model = makeAsteroid(streams, S, 0, 0, 0, radius, share, ore);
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
    distance(x, y, 0, 0) > world.depot.safe + off + room &&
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
    const { rocks: groups, beside, out, wide } = plan.between;
    // Halfway to the next start, so that it is as far for both, unless that is off the way to the depot.
    const off = Math.min(Math.round(TURN / 2 / seats), Math.round((TURN * 5) / 36));
    const middle = Math.max(out, beside / sine(off));
    groups.forEach((group, half) => {
      const turn = half ? -side * off : side * off;
      for (const { ore, radius, share } of group) {
        const model = makeAsteroid(streams, S, 0, 0, 0, radius, share, ore);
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
          x = cosine(turn) * middle + cosine(a) * far;
          y = sine(turn) * middle + sine(a) * far;
          const spot = at(homes[0], x, y);
          if (clear(spot.x, spot.y, (radius * 1.3 + GAP) * CELL)) break;
        }
        // The same for every start, turned with it.
        for (const home of homes) {
          const spot = at(home, x, y);
          rocks.push({
            ...structuredClone(model),
            x: Math.round(spot.x),
            y: Math.round(spot.y),
            heading: wrapHeading(model.heading + home.angle),
          });
        }
      }
    });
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
  regions.forEach(({ ore, rocks: count, radius, share, ring }, r) => {
    const angle = turnTo + Math.round((r * TURN) / regions.length);
    const centre = place(angle, TURN / (regions.length * 3), ring, 45 * CELL);
    for (let i = 0; i < count; i++) {
      const size = between(streams, S, ...radius);
      let spot = centre;
      for (let t = 0; t < 40; t++) {
        const a = below(streams, S, TURN);
        const far = between(streams, S, 0, 35 + count * 9) * CELL;
        spot = { x: centre.x + cosine(a) * far, y: centre.y + sine(a) * far };
        if (clear(spot.x, spot.y, (size * 1.3 + GAP) * CELL)) break;
      }
      if (clear(spot.x, spot.y, (size * 1.3 + GAP / 2) * CELL))
        rocks.push(makeAsteroid(streams, S, 0, spot.x, spot.y, size, share, ore));
    }
  });
  const rare = Math.max(RARE.rocks, seats + 2);
  const first = below(streams, S, TURN);
  for (let i = 0; i < rare; i++) {
    const spot = place(first + Math.round((i * TURN) / rare), TURN / (rare * 4), RARE.ring, 20 * CELL);
    const size = between(streams, S, ...RARE.radius);
    rocks.push(makeAsteroid(streams, S, 0, spot.x, spot.y, size, RARE.share, { stellium: 1 }));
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
  return { homes, rocks };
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
    const rock = makeAsteroid(state.streams, S, state.nextBody, 0, 0, ARRIVALS.radius, share, { [name]: 1 });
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
