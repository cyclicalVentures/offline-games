import {
  CELL,
  GOOD_INFO,
  GOODS,
  TURN,
  cosine,
  distance,
  sine,
  wrapHeading,
  type Good,
  type Stock,
} from '../shared';
import { bag, indexOf, total, type Bag } from './bag';
import { notify } from './notices';
import { between, below, shuffle, type Streams } from './random';
import { ARRIVALS, FIELDS, HOME, HOME_RADIUS, HOME_RING, MAP_RADIUS, WRECKS } from './rules';
import { discover } from './sight';
import type { Arrival, Deposit, State, World } from './state';

export const rockRadius = (units: number) => Math.round((1.2 + Math.sqrt(units) * 0.35) * CELL);

export function deposit(id: number, kind: Deposit['kind'], x: number, y: number, stock: Bag): Deposit {
  return {
    id,
    kind,
    x: Math.round(x),
    y: Math.round(y),
    vx: 0,
    vy: 0,
    radius: rockRadius(total(stock)),
    stock,
    leaves: null,
  };
}

interface Layout {
  homes: { angle: number; x: number; y: number }[];
  deposits: Deposit[];
}

/** Tries a few layouts from the seed and keeps the one that treats every start most alike. */
export function makeWorld(streams: Streams, seats: number, world: World): Layout {
  let best: Layout | null = null,
    gap = Infinity;
  for (let attempt = 0; attempt < 12; attempt++) {
    const layout = draft(streams, seats, world);
    const scores = layout.homes.map((home) => opportunity(home, layout.deposits));
    const spread = Math.max(...scores) / Math.min(...scores);
    if (spread < gap) {
      gap = spread;
      best = layout;
    }
  }
  return best!;
}

/** Reference value of shared ore, worth less the farther it is from a start and the depot. */
export function opportunity(home: { x: number; y: number }, deposits: readonly Deposit[]): number {
  let sum = 0;
  for (const d of deposits) {
    if (distance(home.x, home.y, d.x, d.y) <= HOME_RADIUS) continue;
    const trip = distance(home.x, home.y, d.x, d.y) + distance(d.x, d.y, 0, 0);
    let value = 0;
    d.stock.forEach((n, g) => (value += n * GOOD_INFO[GOODS[g]].reference));
    sum += value / (60 * CELL + trip);
  }
  return sum;
}

function draft(streams: Streams, seats: number, world: World): Layout {
  const S = 'map';
  const start = below(streams, S, TURN);
  const order = shuffle(
    streams,
    S,
    Array.from({ length: seats }, (_, i) => i),
  );
  const homes: Layout['homes'] = [];
  const deposits: Deposit[] = [];
  let id = 1;
  const put = (kind: Deposit['kind'], x: number, y: number, stock: Bag) =>
    deposits.push(deposit(id++, kind, x, y, stock));
  order.forEach((seat, i) => {
    const angle = wrapHeading(start + Math.round((i * TURN) / seats));
    homes[seat] = { angle, x: Math.round(cosine(angle) * HOME_RING), y: Math.round(sine(angle) * HOME_RING) };
  });
  // The same rocks at the same distances from every start.
  const turn = below(streams, S, TURN);
  for (const home of homes)
    HOME.forEach(({ good, n, far }, i) => {
      const angle = wrapHeading(home.angle + turn + Math.round((i * TURN) / HOME.length));
      put('asteroid', home.x + cosine(angle) * far, home.y + sine(angle) * far, one(good, n));
    });

  const clear = (x: number, y: number, room: number) =>
    distance(x, y, 0, 0) > world.depot.safe + room &&
    distance(x, y, 0, 0) < MAP_RADIUS - room &&
    homes.every((h) => distance(x, y, h.x, h.y) > HOME_RADIUS + room) &&
    deposits.every((d) => distance(x, y, d.x, d.y) > d.radius + room);
  const place = (angle: number, wide: number, low: number, high: number, room: number) => {
    for (let i = 0; ; i++) {
      const a = wrapHeading(angle + Math.round(between(streams, S, -wide, wide)));
      const far = between(streams, S, low, high);
      const x = cosine(a) * far,
        y = sine(a) * far;
      if (clear(x, y, room) || i > 60) return { x, y };
    }
  };

  const share = Math.max(3, seats) / 5;
  // Each region is rich in two or three materials, with two poorer copies elsewhere.
  const regions = shuffle(streams, S, [...FIELDS]);
  const turnTo = below(streams, S, TURN);
  regions.forEach(({ goods }, r) => {
    const main = turnTo + Math.round((r * TURN) / regions.length);
    [0.7, 0.15, 0.15].forEach((part, copy) => {
      const angle = main + Math.round((copy * TURN) / 3);
      const centre = copy
        ? place(angle, TURN / 14, HOME_RING * 0.55, HOME_RING * 1.5, 12 * CELL)
        : place(angle, TURN / 14, HOME_RING * 1.35, MAP_RADIUS * 0.85, 20 * CELL);
      for (const [good, n] of Object.entries(goods) as [Good, number][]) {
        let left = Math.round(n * part * share);
        const rocks = Math.max(1, Math.round(left / 45));
        for (let i = rocks; i > 0; i--) {
          const amount = i === 1 ? left : Math.round((left / i) * between(streams, S, 0.75, 1.25));
          left -= amount;
          if (amount <= 0) continue;
          let spot = centre;
          for (let t = 0; t < 40; t++) {
            const a = below(streams, S, TURN);
            const far = between(streams, S, 0, copy ? 14 : 24) * CELL;
            spot = { x: centre.x + cosine(a) * far, y: centre.y + sine(a) * far };
            if (clear(spot.x, spot.y, 3 * CELL)) break;
          }
          put('asteroid', spot.x, spot.y, one(good, amount));
        }
      }
    });
  });
  // Stellium sits far out, each deposit on its own route.
  const rare = Math.max(4, seats);
  const first = below(streams, S, TURN);
  for (let i = 0; i < rare; i++) {
    const spot = place(
      first + Math.round((i * TURN) / rare),
      TURN / (rare * 4),
      MAP_RADIUS * 0.6,
      MAP_RADIUS * 0.9,
      10 * CELL,
    );
    put('asteroid', spot.x, spot.y, one('stellium', 6 + below(streams, S, 3)));
  }
  WRECKS.forEach((stock, i) => {
    const spot = place(
      first + Math.round(((i + 0.5) * TURN) / WRECKS.length),
      TURN / 12,
      HOME_RING * 0.7,
      MAP_RADIUS * 0.8,
      8 * CELL,
    );
    put('wreck', spot.x, spot.y, bag(stock));
  });
  return { homes, deposits };
}
const one = (good: Good, n: number): Bag => bag({ [good]: n } as Stock);

/** Picks the next rock that will drift through. Only the host ever knows it in advance. */
export function nextArrival(streams: Streams, after: number): Arrival {
  const S = 'arrivals';
  const pick = ARRIVALS.kinds[below(streams, S, ARRIVALS.kinds.length)];
  const tick = after + Math.round(between(streams, S, ARRIVALS.wait * 0.7, ARRIVALS.wait * 1.3));
  const from = below(streams, S, TURN);
  // Cross the belt off centre, so it never runs into the depot.
  const side = below(streams, S, 2) ? 1 : -1;
  const aim = wrapHeading(from + TURN / 2 + side * Math.round(between(streams, S, TURN / 24, TURN / 9)));
  const speed = between(streams, S, ARRIVALS.slow, ARRIVALS.fast);
  const edge = MAP_RADIUS * 0.98;
  // Whole tens a second, so it stays on whole positions every tick.
  const vx = Math.round((cosine(aim) * speed) / 10) * 10,
    vy = Math.round((sine(aim) * speed) / 10) * 10;
  return {
    tick,
    good: indexOf[pick.good],
    n: pick.n,
    x: Math.round(cosine(from) * edge),
    y: Math.round(sine(from) * edge),
    vx,
    vy,
    leaves: tick + ARRIVALS.stay,
  };
}

/** Moves drifting rocks, lets old ones go and brings in new ones. */
export function runWorld(state: State) {
  for (const d of state.deposits)
    if (d.vx || d.vy) {
      d.x += d.vx / 10;
      d.y += d.vy / 10;
    }
  for (const d of state.deposits) {
    if (d.leaves === null || state.tick < d.leaves) continue;
    d.stock.forEach((n, g) => (state.ledger.departed[g] += n));
    d.stock = bag();
  }
  if (state.deposits.some((d) => d.leaves !== null && state.tick >= d.leaves)) {
    const gone = new Set(
      state.deposits.filter((d) => d.leaves !== null && state.tick >= d.leaves).map((d) => d.id),
    );
    state.deposits = state.deposits.filter((d) => !gone.has(d.id));
    for (const hull of state.hulls) if (hull.mining !== null && gone.has(hull.mining)) hull.mining = null;
  }
  const due = state.arrivals.filter((a) => a.tick <= state.tick);
  if (!due.length) return;
  state.arrivals = state.arrivals.filter((a) => a.tick > state.tick);
  for (const a of due) {
    const rock = deposit(state.nextDeposit++, 'asteroid', a.x, a.y, one(GOODS[a.good], a.n));
    rock.vx = a.vx;
    rock.vy = a.vy;
    rock.leaves = a.leaves;
    state.deposits.push(rock);
    state.ledger.arrived[a.good] += a.n;
    // Everyone hears about it at the same moment.
    for (const corp of state.corps) {
      const find = discover(state, corp, rock, false);
      notify(state, corp.seat, {
        code: 'rockSighted',
        urgent: false,
        deposit: find.id,
        good: a.good,
        n: a.n,
      });
    }
    state.arrivals.push(nextArrival(state.streams, a.tick));
  }
}
