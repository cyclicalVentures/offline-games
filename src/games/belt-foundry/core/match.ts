import { depotCrews } from './depot-crew';
import {
  BLUEPRINTS,
  CELL,
  COLONY_PRICES,
  COLONY_STARTER,
  COURIER,
  MINER,
  PROSPECTOR,
  DEFAULT_OPTIONS,
  PRACTICE_STARTER,
  PRACTICE_TARGET,
  PRICES,
  STARTER,
  TURN,
  bomOf,
  clamp,
  cosine,
  distance,
  difficultyOf,
  type RivalDifficulty,
  type PirateDifficulty,
  isPirateLevel,
  headingTo,
  pivotOf,
  sine,
  ticks,
  wrapHeading,
  type GameMode,
  type MatchMinutes,
  type Placed,
  type Stock,
  RECIPE_LIST,
} from '../shared';
import { COLONY_LESSON_SEED, GENERATOR, PROVISIONS, SHUTTLE } from '../shared/colony-practice';
import { complete, goesOn } from './adrift';
import { bag, goBy, indexOf, pour, toStock, type Bag } from './bag';
import { COLONY_STREAMS, OUT, colonyPlace, startColony, withColony } from './colony/setup';
import { MARKET } from './colony/market';
import { addFirms, belongings } from './firms';
import { changed, defOf, steerable } from './hull';
import { mineSpot } from './flight';
import { insideOf } from './industry';
import { joinBooks, newAccount, newBooks } from './market';
import { notify } from './notices';
import { blockedAt, shapeOf } from './physics';
import { below, streamSeed } from './random';
import { moveIn, newHull, newPart } from './refit';
import { newMind } from './rivals';
import { oreIn, rockOf } from './rocks';
import {
  CONTRACTS,
  COURIER_CARGO,
  PRACTICE_CASH,
  DEPOT,
  DEPOT_CAPACITY,
  FIRST_MAP,
  MAP,
  PRACTICE_CARGO,
  PRACTICE_RANGE,
  PRACTICE_ZONE,
  RELIEF,
  START_CARGO,
  START_CASH,
} from './rules';
import { discover, fogRows, runSight } from './sight';
import { freezeMap, startingMap } from './starting-map';
import type { Hull, Ledger, Spot, State, World } from './state';
import { put } from './store';
import { countGift, noLots, startTallies } from './tally';
import { contractFor, traderAccounts } from './traders';
import { newVolumes } from './volume';
import { makeWorld, nextArrival } from './world';

/** Bump when a saved match from an older build can no longer continue. */
// Hosts without paid pickups cannot safely release their depot holds.
// Schema 17 belongs to a separate flight build with different physics.
// Older hosts cannot advance saved production windows without losing samples.
// A host using the previous catalog would reprice rooms and recipes from this match.
// Schema 21 hosts would misprice dense storage and lose the Colony additions on list 9.
// Older hosts do not know the Small Bot Bay, including in fallen ship reports.
// Earlier hosts cannot advance ship-wide production orders.
// Older hosts would route a three-exchange game's two arrival streams to only the first two depots.
// Older hosts cannot debit NIUs or enforce job slots.
// Older hosts cannot pilot a Warp pirate seat or continue physical raid cargo.
// Earlier hosts would apply the old weapon strength and misread the new Colony bills.
// Older hosts must never settle a protected cargo sale as an unrestricted market order.
// Old hosts cannot return a borrowed worker or its load to the depot.
// Earlier hosts would skip the drill journal and lose work after a checkpoint.
// A .42 host would silently drop the journal under unfamiliar dispatch rules.
// A host that cannot replay scrapShip must not roll back to a checkpoint with the ship still present.
// A .44 host would discard post-checkpoint work under the new dispatch timing.
// Earlier hosts cannot interpret recipe list 3 without Automation Cores.
// A .57 host would let the machines of a construction job go and forget the job.
export const SCHEMA = 36;
/**
 * Saved matches of these shapes are brought into the shape of today by `upgrade`: with one depot, with a book for each
 * station, without factories, and from when there was only the warp race. Those without factories go on without any.
 */
export const OLDER: readonly number[] = [10, 11, 12, 13, 14, 15, 16, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35];

export interface Setup {
  match: string;
  seed: number;
  /** By seat. */
  players: { name: string; human: boolean; difficulty?: RivalDifficulty }[];
  /** Fresh host setups always pass a level. Omit it to reproduce a pre-27 setup. */
  pirates?: PirateDifficulty;
  practice?: boolean;
  /** Fresh setups omit it. List 2 reproduces a match with Automation Cores and NIUs. */
  recipes?: number;
  /** A warp race without this. Each mode has its own solo lesson. */
  mode?: GameMode;
  /** Only for a colony match. */
  minutes?: MatchMinutes;
}

/** Brings a match that was saved by an earlier version into the shape of today. Its places stay, and everything that lies there. */
export function upgrade(state: State) {
  if (state.schema < 11) nameStations(state);
  if (state.schema < 12) {
    state.freight = { next: 1, trips: [] };
    for (const { tally } of state.corps) if (tally) tally.way = state.world.stations.map(noLots);
    for (const contract of state.contracts) delete (contract as { station?: number }).station;
    if (state.world.stations.length > 1) joinBooks(state);
  }
  if (state.schema < 14) state.mode = 'warp';
  // Older hosts must not resume a save with staged sales as ordinary transfers.
  // Preserve stock, holds, freight and past upgrades. Each player has one shared account.
  if (state.schema < 15) {
    for (const account of state.accounts)
      if (account.kind === 'corp') account.capacity = Math.max(account.capacity, DEPOT_CAPACITY);
  }
  // Schema 16 protects sharing choices, queued recipes and shared loads from
  // older hosts. Absent fields mean sharing on, manual recipes and existing
  // jobs unchanged. Never recreate a pickup or reassign a carried load here.
  if (state.startingMap) freezeMap(state.startingMap);
  // The last 20 prints and minute candles cannot recover a partial minute.
  // Also restart coverage after playing on a version that did not track it.
  if (state.volumes?.through !== state.tick) state.volumes = newVolumes(state.tick);
  state.schema = SCHEMA;
}
/** It had one depot, which is its only station now. */
function nameStations(state: State) {
  const world = state.world as State['world'] & { depot?: State['world']['stations'][number] };
  world.stations = [world.depot!];
  delete world.depot;
  const all = bag();
  for (const account of state.accounts) {
    const { stock, held } = account as unknown as { stock: Bag; held: Bag };
    account.stock = [stock];
    account.held = [held];
    pour(all, stock);
    for (const entry of [...account.closed, ...account.fills]) entry.station = 0;
  }
  state.ledger.stations = [{ start: all, brought: bag(), taken: bag() }];
  for (const book of state.books) {
    for (const order of [...book.bids, ...book.asks, ...book.stops]) order.station = 0;
    book.trades = book.trades.map(([tick, price, qty, side]) => [tick, price, qty, side, 0]);
  }
  const spot = (at: Spot | null) => ((at as unknown) === 'depot' ? { station: 0 } : at);
  for (const corp of state.corps) {
    for (const transfer of corp.transfers) if (transfer.from === 'depot' || transfer.to === 'depot') transfer.station = 0;
    for (const bot of corp.bots) {
      if (bot.at.on === 'depot') bot.at.station = 0;
      if (bot.job) {
        bot.job.from = spot(bot.job.from);
        bot.job.to = spot(bot.job.to)!;
      }
      if (bot.act) bot.act.at = spot(bot.act.at)!;
    }
  }
}

/** A clear flight from the first exchange. Keep the regular exchange numbering. */
function shuttleCourse(): ReturnType<typeof makeWorld> {
  const stations = [{ ...DEPOT, x: 900 * CELL }, { ...DEPOT, y: 580 * CELL }];
  return { centres: [], stations, homes: [{ x: stations[0].x, y: 0, angle: TURN / 2 }], rocks: [] };
}

export function newMatch({ match, seed, players, practice = false, mode = 'warp', pirates, recipes = RECIPE_LIST, minutes = DEFAULT_OPTIONS.minutes }: Setup, plan = practice ? FIRST_MAP : MAP): State {
  const colony = mode === 'colony';
  const lesson = practice && colony;
  const raids = !practice && isPirateLevel(pirates);
  // Setups that reproduce an earlier map or recipe list keep the ship and the idle start of that time.
  const current = !practice && plan === MAP && recipes === RECIPE_LIST;
  const raiderSeat = !practice && (colony || raids);
  const prices = colony ? COLONY_PRICES : PRICES;
  goBy({ mode, project: { recipes, prices } });
  if (lesson) {
    seed = COLONY_LESSON_SEED;
    players = players.filter((p) => p.human).slice(0, 1);
    plan = FIRST_MAP;
  }
  const streams = Object.fromEntries(
    ['map', 'arrivals', 'contracts', 'project', 'loose', ...(plan.quasar ? ['quasar'] : []), ...(colony ? COLONY_STREAMS : raids ? ['raiders'] : []), ...players.map((_, i) => 'rival' + i)].map((name) => [
      name,
      streamSeed(seed, name),
    ]),
  );
  const { homes, rocks, stations, centres } = lesson ? shuttleCourse() : makeWorld(streams, players.length, players.filter((p) => p.human).length, plan);
  const zones = homes.map(({ x, y }) => ({ x, y, radius: practice ? PRACTICE_ZONE : plan.zone }));
  const markets = stations.length;
  if (lesson) stations.push({ ...DEPOT, x: -900 * CELL, colony: true });
  else if (colony) stations.push(colonyPlace(stations, streams));
  const world: World = {
    radius: plan.radius,
    ...(colony && !lesson && { reach: OUT.reach }),
    stations,
    ...(plan.quasar && { quasar: { x: 0, y: 0, ...plan.quasar } }),
    ...(plan.shells && { shell: plan.shells.rare }),
    zones,
  };
  // Non-racing seats go last, so no player or account changes places.
  const sides = [...players];
  if (practice && !colony) sides.push({ name: PRACTICE_TARGET.name, human: false });
  if (raiderSeat) sides.push({ name: 'Pirates', human: false });
  const isRaider = (seat: number) => raiderSeat && seat >= players.length;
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
    stations: stations.map(() => ({ start: bag(), brought: bag(), taken: bag() })),
  };
  const state: State = {
    schema: SCHEMA,
    match,
    seed,
    // Start after fares open, using the regular prices and settlement rules.
    tick: lesson ? ticks(12 * 60) : 0,
    practice,
    mode: colony ? 'colony' : 'warp',
    ...(raids && { pirates }),
    streams,
    project: { variant, bom: structuredClone(BLUEPRINTS[variant]), prices, recipes },
    world,
    corps: sides.map(({ name, human }, seat) => ({
      seat,
      name,
      human,
      ...(!human && !practice && difficultyOf(players[seat]?.difficulty) !== 'standard' && { difficulty: players[seat].difficulty }),
      conceded: seat >= players.length,
      ...(isRaider(seat) && { raider: true as const }),
      offersDraw: false,
      truce: 0,
      exposed: false,
      reliefs: 0,
      relief: null,
      nextTransfer: 1,
      transfers: [],
      bots: [],
      waits: {},
      fog: Array.from({ length: fogRows(plan.radius) }, () => '0'.repeat(fogRows(plan.radius))),
      finds: [],
      contacts: [],
      notices: [],
      nextNotice: 1,
      mind: human || practice || colony || isRaider(seat) ? null : newMind(),
    })),
    accounts: [...sides.map((_, seat) => newAccount('corp', isRaider(seat) ? 0 : practice ? PRACTICE_CASH : START_CASH, DEPOT_CAPACITY, stations.map(() => bag()))), ...(colony ? withColony(traderAccounts(markets, MARKET.stock, MARKET.outside, MARKET.steep)) : traderAccounts(markets))],
    hulls: [],
    rocks,
    piles: [],
    nextBody: rocks.length + 1,
    nextModule: 1,
    nextBot: 1,
    nextPile: 1,
    arrivals: [],
    books: newBooks(!!colony),
    volumes: newVolumes(),
    sequence: 1,
    contracts: [],
    freight: { next: 1, trips: [] },
    shots: [],
    nextShot: 1,
    events: { next: 1, list: [] },
    ledger,
    result: null,
  };
  if (!practice) state.arrivals.push(nextArrival(streams, 0));
  for (const { good, n, over, opens } of lesson ? [] : CONTRACTS.opening)
    state.contracts.push(
      contractFor(state, good, n, over, opens - CONTRACTS.notice, opens, opens + CONTRACTS.open),
    );
  const minerCargo = toStock(pour(bag(START_CARGO), bag(COURIER_CARGO), -1));
  players.forEach(({ human }, seat) => {
    if (lesson) {
      const shuttle = assemble(state, seat, SHUTTLE.name, SHUTTLE.modules, bomOf(GENERATOR.type, state.project));
      shuttle.x = stations[0].x - DEPOT.radius - shapeOf(shuttle).radius - 12 * CELL;
      // One fare-paying trip and no trading. The account balance is exactly what the passengers paid.
      state.accounts[seat].cash = 0;
      state.accounts[seat].stock[0] = bag(PROVISIONS);
      return;
    }
    const { x, y, angle } = homes[seat];
    const { name, modules } = practice ? PRACTICE_STARTER : current && human ? MINER : PROSPECTOR;
    const hull = assemble(state, seat, name, modules, practice ? PRACTICE_CARGO : minerCargo);
    // It faces the first rock, with its back to the edge of the belt.
    Object.assign(hull, { x, y, heading: wrapHeading(angle + TURN / 2) });
    if (practice) bringClose(state, hull);
  });
  // Issue all miners first. A seat's first ship, home and initial selection
  // still agree. Neither the map stream nor the approach to the first rock changes.
  if (!practice) homes.forEach(({ x, y, angle }, seat) => {
    const ship = assemble(state, seat, COURIER.name, COURIER.modules, COURIER_CARGO);
    const side = wrapHeading(angle + TURN / 4);
    ship.x = x + Math.round(22 * CELL * cosine(side));
    ship.y = y + Math.round(22 * CELL * sine(side));
    ship.heading = wrapHeading(angle + TURN / 2);
    ship.courier = true;
    // Leave loose ore for the miner unless its owner asks for help.
    ship.collect = false;
  });
  if (practice && !colony) placeTarget(state, state.hulls[0], players.length);
  if (plan.firms) addFirms(state, plan.firms, players.length);
  if (colony) startColony(state, minutes);
  depotCrews(state);
  pour(ledger.start, belongings(state));
  for (const hull of state.hulls)
    for (const part of hull.parts) {
      pour(ledger.start, part.made);
      if (part.store) for (const stack of part.store) if (stack) ledger.start[stack[0]] += stack[1];
    }
  for (const account of state.accounts) {
    account.stock.forEach((here, station) => {
      pour(ledger.start, here);
      pour(ledger.stations[station].start, here);
    });
    ledger.cashStart += account.cash;
  }
  for (const rock of state.rocks) pour(ledger.start, oreIn(rock));
  // Everyone knows the rocks around their own start.
  for (const corp of state.corps.slice(0, players.length)) {
    const home = world.zones[corp.seat];
    for (const rock of state.rocks)
      if (distance(rock.x, rock.y, home.x, home.y) <= plan.zone) discover(state, corp, rock, false);
  }
  if (!practice) state.startingMap = startingMap(state, centres);
  startTallies(state);
  runSight(state, true);
  if (current) for (const corp of state.corps) if (corp.human) openingOrder(state, corp);
  return state;
}
/**
 * The first miner sets off for the nearest rock in sight with both iron and carbon, which make steel, or else with either.
 * It is an ordinary Mine waypoint. Any order replaces it, and it is given only once.
 */
export function openingOrder(state: State, corp: State['corps'][number]) {
  const hull = state.hulls.find((h) => h.owner === corp.seat && !h.courier);
  if (!hull) return;
  const options = corp.finds.flatMap((find) => {
    const rock = find.live && find.kind !== 'wreck' ? rockOf(state, find.rock) : undefined;
    if (!rock) return [];
    const ore = oreIn(rock);
    const kinds = [indexOf.iron, indexOf.carbon].filter((g) => ore[g]).length;
    return kinds ? [{ rock, kinds, far: distance(hull.x, hull.y, rock.x, rock.y) }] : [];
  });
  options.sort((a, b) => b.kinds - a.kinds || a.far - b.far || a.rock.id - b.rock.id);
  for (const { rock } of options) {
    const spot = mineSpot(state, hull, rock);
    if (distance(0, 0, spot.x, spot.y) > state.world.radius || blockedAt(state, { ...hull, ...spot }, shapeOf(hull), hull)) continue;
    hull.route = [{ kind: 'mine', ...spot, target: rock.id, opening: true }];
    return;
  }
}
/** Relief is still the original single miner, including in earlier saves. */
const starterOf = ({ mode }: State) => (mode === 'colony' ? COLONY_STARTER : STARTER);
/**
 * Nobody is out of the race for having lost every ship. The replacement miner
 * arrives in the middle of the safe zone. A ship that
 * will never fly again counts as lost, unless its company made it so. It stays where it is.
 */
export function runRelief(state: State) {
  if (state.tick % 10 || state.practice) return;
  for (const corp of state.corps) {
    const own = state.hulls.filter((h) => h.owner === corp.seat);
    // Whoever took the last command module apart still has everything it takes to build one.
    if (corp.stripped && own.some(complete)) delete corp.stripped;
    const flies = own.some((h) => steerable(h) && (corp.stripped || goesOn(state, h)));
    if (corp.conceded || flies || (corp.exposed && own.length)) {
      corp.relief = null;
      continue;
    }
    corp.relief ??= state.tick + RELIEF * (corp.reliefs + 1);
    if (state.tick < corp.relief) continue;
    const home = state.world.zones[corp.seat];
    const { name, modules } = starterOf(state);
    const hull = assemble(state, corp.seat, name, modules, START_CARGO);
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
      countGift(corp, insideOf(part));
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

/** Outside the safe zone, with nothing in between that would stop a shot. The player knows about it from the start. */
function placeTarget(state: State, ship: Hull, seat: number) {
  const hull = assemble(state, seat, PRACTICE_TARGET.name, PRACTICE_TARGET.modules);
  const { radius } = shapeOf(hull);
  // To the side of the first rock, and on around from there.
  const clear = (angle: number) =>
    state.rocks.every((rock) => {
      const dx = rock.x - ship.x,
        dy = rock.y - ship.y;
      const along = clamp(dx * cosine(angle) + dy * sine(angle), 0, PRACTICE_RANGE);
      return distance(rock.x, rock.y, ship.x + cosine(angle) * along, ship.y + sine(angle) * along) > shapeOf(rock).radius + radius;
    });
  const turns = Array.from({ length: 24 }, (_, i) => wrapHeading(ship.heading + Math.round((TURN * (6 + (i % 2 ? i + 1 : -i) / 2)) / 24)));
  const angle = turns.find(clear) ?? turns[0];
  Object.assign(hull, {
    x: Math.round(ship.x + cosine(angle) * PRACTICE_RANGE),
    y: Math.round(ship.y + sine(angle) * PRACTICE_RANGE),
    heading: wrapHeading(angle + TURN / 2),
    stance: 'hold',
    collect: false,
  });
  state.corps[ship.owner].contacts.push({
    hull: hull.id,
    sighting: 0,
    live: false,
    marked: true,
    owner: seat,
    name: hull.name,
    x: hull.x,
    y: hull.y,
    heading: hull.heading,
    radius,
    seen: 0,
  });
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
