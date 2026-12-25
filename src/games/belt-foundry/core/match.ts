import {
  BLUEPRINTS,
  STARTER,
  TURN,
  bomOf,
  moduleId,
  pivotOf,
  wrapHeading,
  type Placed,
  type Skill,
} from '../shared';
import { bag, total, type Bag } from './bag';
import { newMind } from './bots/mind';
import { STYLE_NAMES, type StyleName } from './bots/styles';
import { finish, prepare } from './crew';
import { changed, defOf } from './hull';
import { newAccount, newBooks } from './market';
import { below, shuffle, streamSeed } from './random';
import { CONTRACTS, DEPOT, DEPOT_CAPACITY, HOME_RADIUS, MAP_RADIUS, START_CARGO, START_CASH } from './rules';
import { fogRows, runSight } from './sight';
import type { Corp, Hull, Ledger, Part, State } from './state';
import { contractFor, traderAccounts } from './traders';
import { makeWorld, nextArrival } from './world';

/** Bump when a saved match from an older build can no longer continue. */
export const SCHEMA = 5;

export interface Setup {
  match: string;
  seed: number;
  skill: Skill;
  /** By seat. */
  players: { name: string; human: boolean; style?: StyleName }[];
}

export const newPart = ({ type, x, y, rot }: Placed): Part => ({
  id: moduleId(x, y),
  type,
  x,
  y,
  rot,
  phase: 'planned',
  hp: 0,
  made: bag(),
  work: 0,
  on: true,
  priority: null,
  energy: 0,
  input: null,
  output: null,
  hold: null,
  factory: null,
  timer: 0,
});

export function newHull(corp: Corp, name: string, modules: readonly Placed[]): Hull {
  return {
    id: corp.seat * 1000 + corp.nextHull++,
    owner: corp.seat,
    name,
    x: 0,
    y: 0,
    heading: 0,
    vx: 0,
    vy: 0,
    pivot: pivotOf(modules),
    parts: modules.map(newPart),
    revision: 1,
    route: [],
    mining: null,
    stance: 'defend',
    target: null,
    provoked: null,
    preset: 'industrial',
    priorities: {},
    rules: [],
    transfers: [],
    leaving: null,
    touched: null,
    building: true,
    meter: { delivered: Array(10).fill(0), used: Array(10).fill(0) },
  };
}

export function newMatch({ match, seed, skill, players }: Setup): State {
  const streams = Object.fromEntries(
    ['map', 'arrivals', 'contracts', 'project', 'styles', ...players.map((_, i) => 'bot' + i)].map((name) => [
      name,
      streamSeed(seed, name),
    ]),
  );
  const world = { radius: MAP_RADIUS, depot: { ...DEPOT }, zones: [] as State['world']['zones'] };
  const { homes, deposits } = makeWorld(streams, players.length, world);
  world.zones = homes.map(({ x, y }) => ({ x, y, radius: HOME_RADIUS }));
  const variant = below(streams, 'project', BLUEPRINTS.length);
  const ledger: Ledger = {
    start: bag(),
    arrived: bag(),
    produced: bag(),
    consumed: bag(),
    exported: bag(),
    departed: bag(),
    fired: bag(),
    cashStart: 0,
    cashIn: 0,
    cashOut: 0,
    energyMade: 0,
    energyUsed: 0,
    energyLost: 0,
  };
  // Every table gets another mix of rivals, and no two alike while there are styles left.
  const styles = shuffle(streams, 'styles', [...STYLE_NAMES]);
  const state: State = {
    schema: SCHEMA,
    match,
    seed,
    tick: 0,
    skill,
    streams,
    project: { variant, bom: structuredClone(BLUEPRINTS[variant]) },
    world,
    corps: players.map(({ name, human, style }, seat) => ({
      seat,
      name,
      human,
      conceded: false,
      offersDraw: false,
      truce: 0,
      exposed: false,
      nextHull: 1,
      nextWorker: 1,
      nextTransfer: 1,
      workers: [],
      waits: {},
      fog: Array.from({ length: fogRows() }, () => '0'.repeat(fogRows())),
      finds: [],
      nextFind: 1,
      contacts: [],
      nextContact: 0,
      notices: [],
      nextNotice: 1,
      bot: human ? null : newMind(style ?? styles[seat % styles.length]),
    })),
    accounts: [...players.map(() => newAccount('corp', START_CASH, DEPOT_CAPACITY)), ...traderAccounts()],
    hulls: [],
    links: [],
    topology: 0,
    deposits,
    nextDeposit: deposits.length + 1,
    arrivals: [],
    books: newBooks(),
    sequence: 1,
    contracts: [],
    shots: [],
    nextShot: 1,
    ledger,
    result: null,
  };
  state.arrivals.push(nextArrival(streams, 0));
  for (const { good, n, over, opens } of CONTRACTS.opening)
    state.contracts.push(
      contractFor(state, good, n, over, opens - CONTRACTS.notice, opens, opens + CONTRACTS.open),
    );
  state.corps.forEach((corp, seat) => {
    const hull = newHull(corp, STARTER.name, STARTER.modules);
    const { x, y, angle } = homes[seat];
    Object.assign(hull, { x, y, heading: wrapHeading(angle + TURN / 2), building: false });
    state.hulls.push(hull);
    assemble(state, hull);
    let left = bag(START_CARGO);
    for (const part of hull.parts) if (part.hold) left = fill(part, left);
  });
  for (const hull of state.hulls)
    for (const part of hull.parts)
      for (const b of [part.made, part.hold]) if (b) b.forEach((n, g) => (ledger.start[g] += n));
  for (const account of state.accounts) {
    account.stock.forEach((n, g) => (ledger.start[g] += n));
    ledger.cashStart += account.cash;
  }
  for (const d of state.deposits) d.stock.forEach((n, g) => (ledger.start[g] += n));
  for (const corp of state.corps)
    for (const d of state.deposits) {
      const home = world.zones[corp.seat];
      if ((d.x - home.x) ** 2 + (d.y - home.y) ** 2 > home.radius ** 2) continue;
      corp.finds.push({
        id: corp.nextFind++,
        deposit: d.id,
        kind: d.kind,
        x: d.x,
        y: d.y,
        vx: 0,
        vy: 0,
        at: 0,
        radius: d.radius,
        stock: [...d.stock],
        seen: 0,
        live: true,
        leaves: null,
      });
    }
  runSight(state, true);
  return state;
}

/** Finishes every module at once, with its materials and full energy stores. For match setup only. */
export function assemble(state: State, hull: Hull) {
  for (const part of hull.parts) {
    part.made = bag(bomOf(part.type, state.project));
    part.phase = 'built';
    part.hp = defOf(part).integrity;
    prepare(part);
  }
  changed(state, hull);
  for (const part of hull.parts) {
    const { energy, reactor, robots } = defOf(part);
    part.energy = energy ? energy.store : reactor ? reactor.store / 2 : 0;
    state.ledger.energyMade += part.energy;
    if (robots) finish(state, hull, part);
  }
}
function fill(part: Part, stock: Bag): Bag {
  let space = (defOf(part).hold ?? 0) - total(part.hold!);
  return stock.map((n, g) => {
    const put = Math.min(n, space);
    part.hold![g] += put;
    space -= put;
    return n - put;
  });
}
