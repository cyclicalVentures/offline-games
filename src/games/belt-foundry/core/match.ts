import {
  BLUEPRINTS,
  CELL,
  PRACTICE_STARTER,
  STARTER,
  TURN,
  bomOf,
  cosine,
  distance,
  headingTo,
  pivotOf,
  sine,
  wrapHeading,
  type Placed,
  type Stock,
} from '../shared';
import { bag, pour } from './bag';
import { changed, defOf, steerable } from './hull';
import { newAccount, newBooks } from './market';
import { notify } from './notices';
import { blockedAt, shapeOf } from './physics';
import { below, streamSeed } from './random';
import { moveIn, newHull, newPart } from './refit';
import { newMind } from './rivals';
import { oreIn } from './rocks';
import {
  CONTRACTS,
  DEPOT,
  DEPOT_CAPACITY,
  HOME_RADIUS,
  MAP_RADIUS,
  PRACTICE_CARGO,
  RELIEF,
  START_CARGO,
  START_CASH,
} from './rules';
import { discover, fogRows, runSight } from './sight';
import type { Hull, Ledger, State } from './state';
import { put } from './store';
import { contractFor, traderAccounts } from './traders';
import { makeWorld, nextArrival } from './world';

/** Bump when a saved match from an older build can no longer continue. */
export const SCHEMA = 10;

export interface Setup {
  match: string;
  seed: number;
  /** By seat. */
  players: { name: string; human: boolean }[];
  practice?: boolean;
}

export function newMatch({ match, seed, players, practice = false }: Setup): State {
  const streams = Object.fromEntries(
    ['map', 'arrivals', 'contracts', 'project', 'loose', ...players.map((_, i) => 'rival' + i)].map((name) => [
      name,
      streamSeed(seed, name),
    ]),
  );
  const world = { radius: MAP_RADIUS, depot: { ...DEPOT }, zones: [] as State['world']['zones'] };
  const { homes, rocks } = makeWorld(streams, players.length, world, players.filter((p) => p.human).length);
  world.zones = homes.map(({ x, y }) => ({ x, y, radius: HOME_RADIUS }));
  const variant = below(streams, 'project', BLUEPRINTS.length);
  const ledger: Ledger = {
    start: bag(),
    arrived: bag(),
    produced: bag(),
    consumed: bag(),
    exported: bag(),
    fired: bag(),
    cashStart: 0,
    cashIn: 0,
    cashOut: 0,
    energyMade: 0,
    energyUsed: 0,
    energyLost: 0,
  };
  const state: State = {
    schema: SCHEMA,
    match,
    seed,
    tick: 0,
    practice,
    streams,
    project: { variant, bom: structuredClone(BLUEPRINTS[variant]) },
    world,
    corps: players.map(({ name, human }, seat) => ({
      seat,
      name,
      human,
      conceded: false,
      offersDraw: false,
      truce: 0,
      exposed: false,
      reliefs: 0,
      relief: null,
      nextTransfer: 1,
      transfers: [],
      bots: [],
      waits: {},
      fog: Array.from({ length: fogRows() }, () => '0'.repeat(fogRows())),
      finds: [],
      contacts: [],
      notices: [],
      nextNotice: 1,
      mind: human ? null : newMind(),
    })),
    accounts: [...players.map(() => newAccount('corp', START_CASH, DEPOT_CAPACITY)), ...traderAccounts()],
    hulls: [],
    rocks,
    piles: [],
    nextBody: rocks.length + 1,
    nextModule: 1,
    nextBot: 1,
    nextPile: 1,
    arrivals: [],
    books: newBooks(),
    sequence: 1,
    contracts: [],
    shots: [],
    nextShot: 1,
    events: { next: 1, list: [] },
    ledger,
    result: null,
  };
  if (!practice) state.arrivals.push(nextArrival(streams, 0));
  for (const { good, n, over, opens } of CONTRACTS.opening)
    state.contracts.push(
      contractFor(state, good, n, over, opens - CONTRACTS.notice, opens, opens + CONTRACTS.open),
    );
  state.corps.forEach((_, seat) => {
    const { x, y, angle } = homes[seat];
    const { name, modules } = practice ? PRACTICE_STARTER : STARTER;
    const hull = assemble(state, seat, name, modules, practice ? PRACTICE_CARGO : START_CARGO);
    // It faces the first rock, with its back to the edge of the belt.
    Object.assign(hull, { x, y, heading: wrapHeading(angle + TURN / 2) });
    if (practice) bringClose(state, hull);
  });
  for (const hull of state.hulls)
    for (const part of hull.parts) {
      pour(ledger.start, part.made);
      if (part.store) for (const stack of part.store) if (stack) ledger.start[stack[0]] += stack[1];
    }
  for (const account of state.accounts) {
    pour(ledger.start, account.stock);
    ledger.cashStart += account.cash;
  }
  for (const rock of state.rocks) pour(ledger.start, oreIn(rock));
  // Everyone knows the rocks around their own start.
  for (const corp of state.corps) {
    const home = world.zones[corp.seat];
    for (const rock of state.rocks)
      if (distance(rock.x, rock.y, home.x, home.y) <= home.radius) discover(state, corp, rock, false);
  }
  runSight(state, true);
  return state;
}
/**
 * Nobody is out of the race for having lost every ship. The new one is the same
 * that everybody started with, and arrives in the middle of the safe zone.
 */
export function runRelief(state: State) {
  if (state.tick % 10 || state.practice) return;
  for (const corp of state.corps) {
    const own = state.hulls.filter((h) => h.owner === corp.seat);
    // Whoever took the last command module apart still has everything it takes to build one.
    if (corp.conceded || own.some(steerable) || (corp.exposed && own.length)) {
      corp.relief = null;
      continue;
    }
    corp.relief ??= state.tick + RELIEF * (corp.reliefs + 1);
    if (state.tick < corp.relief) continue;
    const home = state.world.zones[corp.seat];
    const hull = assemble(state, corp.seat, STARTER.name, STARTER.modules, START_CARGO);
    const heading = headingTo(-home.x, -home.y);
    const shape = shapeOf(hull);
    // Outwards from the middle until nothing is in the way.
    for (let i = 0; i < 60; i++) {
      const angle = wrapHeading(i * 11_000);
      const far = i * 3 * CELL;
      Object.assign(hull, {
        x: Math.round(home.x + cosine(angle) * far),
        y: Math.round(home.y + sine(angle) * far),
        heading,
        moved: state.tick,
      });
      if (!blockedAt(state, hull, shape)) break;
    }
    for (const part of hull.parts) {
      pour(state.ledger.arrived, part.made);
      if (part.store) for (const stack of part.store) if (stack) state.ledger.arrived[stack[0]] += stack[1];
    }
    corp.reliefs++;
    corp.relief = null;
    notify(state, corp.seat, { code: 'relief', urgent: true, ship: hull.id });
  }
}
/** In the lesson the first rock lies right in front of the ship. */
function bringClose(state: State, hull: Hull) {
  const near = [...state.rocks].sort(
    (a, b) => distance(a.x, a.y, hull.x, hull.y) - distance(b.x, b.y, hull.x, hull.y),
  )[0];
  near.x = Math.round(hull.x + cosine(hull.heading) * 24 * CELL);
  near.y = Math.round(hull.y + sine(hull.heading) * 24 * CELL);
}

/** Puts a finished ship into the match, with full energy stores and its bots. For match setup only. */
export function assemble(
  state: State,
  owner: number,
  name: string,
  modules: readonly Placed[],
  cargo: Stock = {},
): Hull {
  const hull = newHull(state, owner, name, pivotOf(modules));
  hull.parts = modules.map((m) => {
    const part = newPart(state.nextModule++, m);
    part.made = bag(bomOf(part.type, state.project));
    const { energy, reactor } = defOf(part);
    part.energy = energy ? energy.store : reactor ? reactor.store / 2 : 0;
    state.ledger.energyMade += part.energy;
    return part;
  });
  changed(hull);
  state.hulls.push(hull);
  const left = bag(cargo);
  for (const part of hull.parts) {
    if (part.store) left.forEach((n, g) => n && (left[g] -= put(part, g, n)));
    if (defOf(part).bots) moveIn(state, hull, part);
  }
  return hull;
}
