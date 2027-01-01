import {
  CONTRACT,
  GOODS,
  PACKET,
  PROJECT,
  RATE_TICKS,
  TICK_RATE,
  boltAt,
  distance,
  exchanges,
  flightTime,
  handlingOf,
  isBeam,
  headingTo,
  ghostBill,
  repairBill,
  remaining,
  wrapHeading,
  type ActView,
  type BookView,
  type BotPlace,
  type BotView,
  type CorpView,
  type EventView,
  type Good,
  type GhostView,
  type FabGood,
  type MaterialFlow,
  type ModuleId,
  type OwnModuleView,
  type OwnShipView,
  type Place,
  type PoseFrame,
  type Progress,
  type ProjectModule,
  type RivalShipView,
  type RockView,
  type ShipActivity,
  type ShipView,
  type WreckView,
  type Stock,
  type TransferView,
  type View,
  type WaypointView,
} from '../shared';
import { BATCHES, BINS, KINDS, bag, batchTicks, cycleTicks, goBy, pour, toStock, total, type Bag } from './bag';
import {
  bestStore,
  claimsFor,
  forJob,
  freeAboard,
  freeIn,
  lacks,
  neighbours,
  queued,
  sources,
  stationBy,
  wanting,
  wantsInput,
  type Claims,
} from './claims';
import { availableCargo } from './delivery';
import { handlingNow, running } from './flight';
import { freightersOf, loadsOf } from './freight';
import { defOf, energyRoom, hullOf, hullsOf, partCentre, partOf, planOf, sound, steerable } from './hull';
import { digging, haveOf, insideOf } from './industry';
import { carriedIn, cellUnder } from './moves';
import { portsOf, replaying44 } from './ports';
import { factoriesOf } from './firms';
import { depth, depthOf, MAX_OPEN, ordersOf } from './market';
import { holdings } from './tally';
import { atStation, reservedFor, type Reserved } from './building';
import { colonyView, lifeOf, livingOf } from './colony';
import { lineAt } from './storing';
import { opens } from './store';
import { colonyAt, dealLeft } from './colony/deals';
import { combatView } from './engagement';
import { launchSlow, replaying46 } from './worksite';
import { isStill } from './refit';
import { Materials, transferPath } from './materials';
import { replaying52, staffedDepot } from './transfer-history';
import { building } from './build-jobs';
import { automationView, corePowered } from './automation';
import { rotorOf } from './rotor';
import { opted, orderViews } from './ship-production';
import { purchasesView } from './purchases';
import { inReach } from './claiming';
import { constructionView, waitsFor } from './construction';
import { ENGAGED } from './rules';
import { locksOf } from './relics';
import { goodIn, oreIn } from './rocks';
import { BATCHES_KEPT, FOG_TILE } from './rules';
import { eyesOf } from './sight';
import { countPosts, crewOf, operating, piloted, staffScore, staffed } from './staff';
import { health, looksBusy, reachable, statusOf } from './status';
import { readMeter } from './throughput';
import { publicVolume } from './volume';
import { reportOf } from './tally';
import type { Bot, Corp, Find, Hull, Order, Part, Position, Rock, Spot, State, Waypoint } from './state';

const LEVELS = 10;

/**
 * Everything one seat may know, copied out field by field. Nothing reaches a
 * player, a guest's phone or a rival except through here.
 */
export function viewFor(state: State, seat: number): View {
  goBy(state);
  countPosts(state);
  const corp = state.corps[seat];
  const { world } = state;
  // Public geography. Keep the original survey and every live contact out of this list.
  const regions = state.startingMap?.regions.map(({ name, x, y }) => ({ name, x, y }));
  const volumes = publicVolume(state);
  const claims = claimsFor(state, corp);
  const saved = reservedFor(state, corp, claims);
  const materials = new Materials(state, corp, claims, saved);
  const eyes = eyesOf(state, corp);
  const ships: Record<number, ShipView> = {};
  const orders = orderViews(materials);
  for (const hull of hullsOf(state, seat)) {
    const ship = ownShip(state, hull, claims, saved);
    const work = orders?.views.get(hull);
    if (work) ship.production = work.rows;
    const automation = automationView(state, hull, work?.rows, orders?.held, work?.remaining);
    if (automation) ship.automation = automation;
    Object.assign(ship, orders?.builds.get(hull));
    ships[hull.id] = ship;
  }
  const me = account(state, corp, claims, saved);
  if (corp.human) constructionView(materials, ships, me);
  const contacts: View['contacts'] = {};
  for (const c of corp.contacts) {
    if (c.live) {
      const hull = hullOf(state, c.hull);
      if (hull) ships[c.hull] = rivalShip(state, hull, c.sighting);
    } else if (c.marked)
      contacts[c.hull] = {
        owner: c.owner,
        name: c.name,
        x: Math.round(c.x),
        y: Math.round(c.y),
        heading: Math.round(c.heading),
        radius: c.radius,
        seen: c.seen,
      };
  }
  const rocks: View['rocks'] = {};
  const solid = new Map(state.rocks.map((r) => [r.id, r]));
  for (const find of corp.finds) rocks[find.rock] = rockView(state, find, solid.get(find.rock));
  const sees = (x: number, y: number) => eyes.some((e) => distance(e.x, e.y, x, y) <= e.range);
  const piles: View['piles'] = {};
  for (const p of state.piles)
    if (sees(p.x, p.y))
      piles[p.id] = { good: GOODS[p.good], n: p.n, from: p.from, x: p.x, y: p.y, start: p.start, end: p.end };
  const news: View['news'] = {};
  for (const c of state.contracts)
    if (c.state !== 'hidden')
      news[c.id] = {
        good: GOODS[c.good],
        qty: c.qty,
        filled: c.filled,
        price: c.price,
        opens: c.opens,
        closes: c.closes,
        state: c.state,
      };
  const freighters = freightersOf(state);
  const feed: View['feed'] = {};
  for (const { id, good, ...line } of corp.notices)
    feed[id] = good === undefined ? line : { ...line, good: GOODS[good] };
  return {
    contract: CONTRACT,
    match: state.match,
    seat,
    tick: state.tick,
    practice: state.practice,
    mode: state.mode,
    ...(state.pirates && { pirateSeat: state.corps.length - 1 }),
    ...(state.colony && {
      colony: colonyView(state, seat, state.colony, {
        sees,
        ships: new Set(corp.contacts.filter((c) => c.live).map((c) => c.hull)),
        rocks: new Set(corp.finds.filter((f) => f.live).map((f) => f.rock)),
      }),
    }),
    map: {
      radius: world.radius,
      ...(regions?.length && { regions }),
      ...(world.reach && { reach: world.reach }),
      stations: world.stations.map((s) => ({ ...s })),
      ...(world.quasar && { quasar: { ...world.quasar } }),
      zones: Object.fromEntries(world.zones.map((z, i) => [i, { ...z }])),
      fog: { tile: FOG_TILE, seen: [...corp.fog] },
    },
    project: { ...state.project },
    // Pirates are no company. A ship whose owner is not in this list is one of theirs.
    corps: Object.fromEntries(state.corps.filter((c) => !c.raider).map((c) => [c.seat, corpView(state, c, c === corp ? ships : undefined)])),
    ...(state.firms && { factories: factoriesOf(state) }),
    me,
    ships,
    contacts,
    rocks,
    piles,
    bots: Object.fromEntries(corp.bots.map((b) => [b.id, botView(state, b)])),
    others: others(state, corp, sees),
    ...(volumes && { volumes }),
    market: Object.fromEntries(GOODS.map((good, g) => [good, book(state, g)])) as Record<Good, BookView>,
    news,
    ...(freighters.length && { freighters: Object.fromEntries(freighters) }),
    shots: shots(state, corp),
    ...(state.bolts && { bolts: bolts(state, corp) }),
    events: events(state, corp, sees),
    feed,
    result: state.result && { ...state.result, winners: [...state.result.winners] },
    ...(state.result && { report: reportOf(state) }),
  };
}

/** Public progress: what is installed on the hull that is furthest along. */
function corpView(state: State, corp: Corp, mine?: View['ships']): CorpView {
  let best = -1;
  let project = Object.fromEntries(
    PROJECT.map((type) => [
      type,
      { installed: 0, needed: total(bag(state.project.bom[type])), built: false, running: false },
    ]),
  ) as CorpView['project'];
  for (const hull of hullsOf(state, corp.seat)) {
    let score = 0;
    const found = {} as Record<ProjectModule, CorpView['project'][ProjectModule]>;
    for (const type of PROJECT) {
      const part = hull.parts.find((p) => p.type === type);
      const ghost = part ? undefined : hull.ghosts.find((g) => g.type === type);
      const runs = !!part && operating(state, part);
      const installed = total(part?.made ?? ghost?.made ?? bag());
      found[type] = {
        installed,
        needed: total(bag(state.project.bom[type])),
        built: !!part,
        running: runs,
      };
      const own = mine?.[hull.id];
      if (own?.own && (part || ghost)) {
        const room = part && own.modules[part.id];
        const plan = ghost && own.ghosts[ghost.id];
        const work = found[type];
        work.left = plan ? remaining(ghostBill(plan), plan.supply?.available ?? {}) :
          room ? remaining(repairBill(room), room.repairSupply?.available ?? {}) : {};
        const incoming = plan?.incoming ?? room?.repairing;
        if (incoming) work.incoming = incoming;
      }
      score += installed + (part ? 1000 : 0) + (runs ? 1000 : 0);
    }
    if (score > best) {
      best = score;
      project = found;
    }
  }
  return {
    name: corp.name,
    human: corp.human,
    project,
    conceded: corp.conceded,
    offersDraw: corp.offersDraw,
    truce: state.tick < corp.truce ? corp.truce : null,
  };
}

/** Bots with one of these jobs keep the goods in the company's free stock. */
const KEEPS = ['store', 'collect', 'sort', 'transfer'];
/** Every free unit a corporation has, each counted once. */
export function ownedBy(state: State, corp: Corp, claims: Claims): Bag {
  const sum = bag();
  const { stock, held } = state.accounts[corp.seat];
  stock.forEach((here, station) => {
    const out = claims.depotOut.get(station);
    for (let g = 0; g < KINDS; g++) sum[g] += Math.max(0, here[g] - held[station][g] - (out?.[g] ?? 0));
  });
  for (const hull of state.hulls)
    if (hull.owner === corp.seat)
      for (const part of sources(hull)) for (let g = 0; g < KINDS; g++) sum[g] += freeIn(claims, part, g);
  for (const { job, good, n } of corp.bots) {
    if (!job) {
      if (good !== null) sum[good] += n;
      continue;
    }
    if (!KEEPS.includes(job.task) || job.good === null || (job.transfer !== undefined && claims.loads?.has(job.transfer))) continue;
    if (n) sum[job.good] += n;
    // Still where it was, but promised to this bot. Loose goods are nobody's until picked up.
    else if (job.step !== 'toTarget' && job.step !== 'working' && job.from && ('station' in job.from || 'part' in job.from))
      sum[job.good] += job.n;
  }
  return sum;
}

/** Walk price/time order before collapsing equal prices. A sell stops at our own bid, including
 * halfway through a price level. Only expose anonymous extra depth up to this seat's holdings. */
function liquidation(state: State, corp: Corp, orderLimit: boolean) {
  const total = holdings(state, corp);
  const bids: NonNullable<View['me']['liquidation']>['bids'] = {};
  const asks: NonNullable<View['me']['liquidation']>['asks'] = {};
  for (let g = 0; g < total.length; g++) {
    // Only extend public depth when a ticket could cross it, or our own ask stops a purchase.
    const offers = state.books[g].asks;
    const own = offers.some((o) => o.owner === corp.seat);
    if (own || (offers.length > LEVELS && new Set(offers.map((o) => o.limit)).size > LEVELS)) {
      const byStation = Array.from({ length: own ? exchanges(state.world) : 1 }, (_, station) => {
        const ordered = own ? [...offers].sort((a, b) =>
          a.limit! - b.limit! || +(b.station === station) - +(a.station === station)) : offers;
        const index = own ? ordered.findIndex((o) => o.owner === corp.seat) : -1;
        return {
          levels: depth(index < 0 ? ordered : ordered.slice(0, index), ordered.length),
          ownAsk: index < 0 ? null : ordered[index].limit,
        };
      });
      asks[GOODS[g]] = byStation;
    }
    let left = total[g];
    if (!left) continue;
    const orders = state.books[g].bids;
    if (orders.length <= LEVELS && !orders.some((o) => o.owner === corp.seat)) continue;
    const levels: [number, number][] = [];
    let ownBid: number | null = null;
    for (const bid of orders) {
      if (bid.owner === corp.seat) {
        ownBid = bid.limit;
        break;
      }
      const n = Math.min(left, bid.qty - bid.filled);
      const last = levels.at(-1);
      if (last && last[0] === bid.limit) last[1] += n;
      else levels.push([bid.limit!, n]);
      left -= n;
      if (!left) break;
    }
    if (ownBid !== null || levels.length > LEVELS) bids[GOODS[g]] = { levels, ownBid };
  }
  return { total: toStock(total), bids, asks, orderLimit };
}

function account(state: State, corp: Corp, claims: Claims, saved: Reserved): View['me'] {
  const mine = state.accounts[corp.seat];
  const { depotOut: out, depotIn: space } = claims;
  const orders: View['me']['orders'] = {};
  const open = [...ordersOf(state, corp.seat)];
  for (const order of [...mine.closed, ...open]) orders[order.id] = orderView(order);
  const loads = loadsOf(state, corp.seat).map(({ id, good, n, to, due, landed }) => [id, { good: GOODS[good], qty: n, to, due, ...(landed && { ready: landed }) }]);
  return {
    cash: mine.cash,
    cashHeld: mine.cashHeld,
    ...(!state.practice && corp.human && { liquidation: liquidation(state, corp, open.length >= MAX_OPEN) }),
    relief: corp.relief,
    // What is set aside for the core of a new ship is spent already.
    owned: toStock([...saved.values()].reduce((sum, held) => sum.map((n, g) => Math.max(0, n - held[g])), ownedBy(state, corp, claims))),
    depot: {
      stations: mine.stock.map((here, station) => {
        const held = pour(pour([...mine.held[station]], out.get(station) ?? none), saved.get(atStation(station)) ?? none);
        if (corp.human && corp.transfers.length) pour(held, queued(corp, claims, 'depot', station));
        return { stock: toStock(here), held: toStock(held.map((n, g) => Math.min(n, here[g]))) };
      }),
      incoming: mine.incoming + space,
      capacity: mine.capacity,
      expansion: null,
    },
    orders,
    ...(corp.purchases?.length && { purchases: purchasesView(state, corp, claims) }),
    ...(loads.length && { freight: Object.fromEntries(loads) }),
    fills: Object.fromEntries(
      mine.fills.map((f) => [
        f.id,
        { tick: f.tick, order: f.order, side: f.side, good: GOODS[f.good], station: f.station, qty: f.qty, price: f.price },
      ]),
    ),
    transfers: transfers(state, corp, claims),
    ...(corp.completedTransfers && {
      completedTransfers: corp.completedTransfers.map(t => ({
        id: t.id, from: { ...t.from }, to: { ...t.to }, goods: { ...t.goods },
      })),
    }),
  };
}
const orderView = (o: Order) => ({
  ...(o.soldFrom !== undefined && { soldFrom: o.soldFrom }),
  kind: o.kind,
  side: o.side,
  good: GOODS[o.good],
  station: o.station,
  qty: o.qty,
  filled: o.filled,
  limit: o.limit,
  stop: o.stop,
  maxSpend: o.maxSpend,
  cash: o.cash,
  placed: o.placed,
  state: o.state,
  why: o.why,
});
function transfers(state: State, corp: Corp, claims: Claims): View['me']['transfers'] {
  const list: Record<number, TransferView> = {};
  const workers = new Map<number, number>(), returning = new Map<number, number>();
  for (const { depot, job } of corp.bots) if (depot !== undefined && job?.transfer !== undefined) {
    const id = job.transfer;
    workers.set(id, (workers.get(id) ?? 0) + 1);
    if (job.returning) returning.set(id, (returning.get(id) ?? 0) + 1);
  }
  for (const transfer of corp.transfers) {
    const { id, station, from, to, left, moved, deal } = transfer;
    const colony = deal ? colonyAt(state, station) : null;
    const source = from === 'depot' ? null : hullOf(state, from),
      target = to === 'depot' ? null : hullOf(state, to);
    const ship = source ?? target;
    const staffed = staffedDepot(state, corp, station);
    let how: TransferView['state'] = 'moving';
    if (ship && !claims.fetching.has(id) && !claims.carried.has(id)) {
      const pair = source && target && !replaying52();
      const reach = source && target
        ? pair ? transferPath(source, target, undefined, undefined, state) : neighbours(state, source).includes(target)
        : stationBy(state, ship) === station;
      const goods = left.flatMap((n, g) => (n ? [g] : []));
      const has = (g: number) =>
        source
          ? sources(source).some((p) => forJob(claims, p, g, id) > 0)
          : !!colony || state.accounts[corp.seat].stock[station!][g] > state.accounts[corp.seat].held[station!][g];
      const fits = (g: number) => transfer.pickup ? !!claims.loads?.get(id)?.size :
        (target ? !!bestStore(target, claims, g, carriedIn(target, undefined, 'bot', state)) : true);
      const access = (h: Hull | undefined | null) => h && portsOf(h, state).length;
      if (!(pair ? [source, target].every(access) : [source, target].some(access))) how = 'noAirlock';
      else if (!reach) how = 'outOfRange';
      else if (!staffed && ![source, target].some((h) => h && crewOf(state, h).length)) how = 'noBots';
      else if (!goods.some(has)) how = 'noStock';
      else if (colony && !goods.some((g) => dealLeft(state, colony, corp, claims, transfer, g) > 0)) how = 'noDeal';
      else if (!goods.some(fits)) how = 'noRoom';
    }
    list[id] = {
      ...(staffed && { depotBots: workers.get(id) ?? 0 }),
      ...(returning.has(id) && { returningBots: returning.get(id) }),
      ...(transfer.manifest && { manifest: { ...transfer.manifest } }),
      ...(transfer.automatic !== undefined && { automatic: transfer.automatic }),
      ...(station === undefined ? {} : { station }),
      from,
      to,
      left: toStock(left),
      carried: toStock(claims.carried.get(id) ?? none),
      moved,
      ...(transfer.sale && { sale: { ...transfer.sale, good: GOODS[transfer.sale.good], fetching: claims.fetching.has(id) } }),
      ...(deal && { deal: { ...deal } }),
      state: how,
    };
  }
  return list;
}
const none = bag();

function book(state: State, good: number): BookView {
  const stations = state.world.stations.length;
  const { bids, asks, last, volume, trades, candles, earlier } = state.books[good];
  return {
    bids: depth(bids, LEVELS),
    asks: depth(asks, LEVELS),
    depth: { bids: depthOf(bids, stations), asks: depthOf(asks, stations) },
    last: last && { ...last },
    volume,
    trades: trades.map((t) => [...t]),
    candles: candles.map((c) => [...c]),
    ...(state.result && earlier && { earlier: structuredClone(earlier) }),
  };
}

// --- Rocks ---

const ores = new WeakMap<Rock, { revision: number; stock: Stock; ores: Good[]; ship?: WreckView }>();
function contentsOf(rock: Rock) {
  const known = ores.get(rock);
  if (known?.revision === rock.revision) return known;
  const stock = toStock(oreIn(rock));
  const ship = wreckView(rock);
  const found = { revision: rock.revision, stock, ores: Object.keys(stock) as Good[], ...(ship ? { ship } : {}) };
  ores.set(rock, found);
  return found;
}
/** The rooms of a wreck that somebody can take over, and what lies in them. */
function wreckView(rock: Rock): WreckView | undefined {
  const { ship } = rock;
  if (!ship || !locksOf(rock).length) return undefined;
  const cargo = bag();
  for (const part of ship.parts) insideOf(part, cargo);
  const rooms = ship.parts.map((part) => ({ type: part.type, x: part.x - ship.dx, y: part.y - ship.dy, rot: part.rot, health: health(part) }));
  return { name: ship.name, owner: ship.owner, rooms, cargo: toStock(cargo) };
}
function rockView(state: State, find: Find, rock: Rock | undefined): RockView {
  const live = find.live && !!rock;
  const now = live ? rock : null;
  const inside = now && contentsOf(now);
  return {
    kind: find.kind,
    x: Math.round(now?.x ?? find.x),
    y: Math.round(now?.y ?? find.y),
    heading: wrapHeading(Math.round(now?.heading ?? find.heading)),
    sighting: find.sighting,
    at: now?.moved ?? find.seen,
    pivot: find.pivot,
    radius: find.radius,
    cells: now?.rows ?? find.shape ?? [],
    ores: inside?.ores ?? find.ores.map((g) => GOODS[g]),
    stock: inside?.stock ?? null,
    // Good to ten seconds while it is in sight, so that it does not change all the time.
    seen: live ? state.tick - (state.tick % 100) : find.seen,
    live,
    ...(inside?.ship ? { ship: inside.ship } : {}),
    ...(!live && find.due !== undefined && { due: find.due }),
  };
}

// --- Ships ---

function base(hull: Hull, sighting: number) {
  return {
    owner: hull.owner,
    name: hull.name,
    sighting,
    x: Math.round(hull.x),
    y: Math.round(hull.y),
    heading: wrapHeading(Math.round(hull.heading)),
    at: hull.moved,
    pivot: hull.pivot,
    radius: planOf(hull).radius,
    derelict: hull.parts.length > 0 && !steerable(hull),
  };
}
function rivalShip(state: State, hull: Hull, sighting: number): RivalShipView {
  const modules: RivalShipView['modules'] = {};
  for (const part of hull.parts) {
    const { type, x, y, rot } = part;
    modules[part.id] = { type, x, y, rot, health: health(part), running: looksBusy(state, hull, part) };
    if (defOf(part).thrust) modules[part.id].burn = burn(part);
    const rotor = rotorOf(part);
    if (rotor) modules[part.id].rotor = rotor;
    if (defOf(part).weapon) {
      const aim = aimOf(state, hull, part);
      if (aim !== undefined) modules[part.id].aim = aim;
    }
  }
  return { own: false, ...base(hull, sighting), modules };
}
const burn = ({ push, swing }: Part): [number, number] => [
  push,
  push > 0 ? swing : 0,
];
/** The heading a gun points at, on the hull. */
function aimOf(state: State, hull: Hull, gun: Part): number | undefined {
  const target = hull.target && hullOf(state, hull.target.hull);
  if (!target) return undefined;
  const part = hull.target!.part === null ? undefined : partOf(target, hull.target!.part!);
  const at = part ? partCentre(target, part) : target;
  const from = partCentre(hull, gun);
  // Steps of a few degrees, so that it does not change with every tick.
  return wrapHeading(Math.round(headingTo(at.x - from.x, at.y - from.y) - hull.heading) & ~511);
}

function ownShip(state: State, hull: Hull, claims: Claims, saved: Reserved): OwnShipView {
  const plan = planOf(hull);
  const stock = bag(),
    held = bag(),
    incoming = bag();
  let used = 0,
    slots = 0;
  for (const part of plan.stores) {
    slots += part.store!.length;
    for (const stack of part.store!) if (stack) used++;
    for (const stack of part.store!) if (stack) stock[stack[0]] += stack[1];
    pour(held, claims.out.get(part.id) ?? none);
    pour(incoming, claims.into.get(part.id) ?? none);
  }
  const { flow, machines, generated, consumed } = readMeter(hull, state.tick);
  let rated = 0,
    stored = 0,
    capacity = 0;
  for (const part of plan.reactors) {
    rated += defOf(part).reactor!.output;
    stored += part.energy;
    capacity += defOf(part).reactor!.store;
  }
  const kept = { stored: 0, capacity: 0 };
  for (const part of plan.batteries) {
    kept.stored += part.energy;
    kept.capacity += energyRoom(part);
  }
  const crew = crewOf(state, hull);
  let posts = 0,
    manned = 0;
  for (const part of plan.posts) {
    if (staffScore(state, hull, part) === null) continue;
    posts += defOf(part).posts!.length;
    manned += Math.min(defOf(part).posts!.length, staffed(state, part));
  }
  const modules: Record<ModuleId, OwnModuleView> = {};
  const buffer = { stored: 0, capacity: 0, carried: crew.reduce((n, bot) => n + bot.packet, 0) };
  const delivery = { rooms: 0, needed: 0, assigned: 0 };
  for (const part of hull.parts) {
    const room = ownModule(state, hull, part, claims, machines.get(part.id));
    modules[part.id] = room;
    buffer.stored += part.energy;
    buffer.capacity += energyRoom(part);
    // A top-up request alone doesn't mean a room is short of power.
    const block = room.status.blockers.find((b) => b.code === 'noEnergy');
    if (!block || !part.on || !sound(part)) continue;
    const needed = PACKET * Math.ceil((block.need - block.stored) / PACKET);
    delivery.rooms++;
    delivery.needed += needed;
    delivery.assigned += Math.min(needed, room.energy!.incoming);
  }
  const set = saved.get(hull.id);
  if (set) set.forEach((n, g) => (held[g] = Math.min(stock[g], held[g] + n)));
  const corp = state.corps[hull.owner];
  if (corp.human && (corp.transfers.length || plan.stores.some((p) => p.leaving || !sound(p) || modules[p.id].storage?.blocked))) {
    // The crew can still use local stock for repairs on a sealed ship.
    const local = !replaying44() && !portsOf(hull, state).length
      ? plan.stores.filter(p => !p.leaving && sound(p) && reachable(hull, p)) : undefined;
    availableCargo(corp, hull, claims, saved, local).forEach((n, g) => { held[g] = stock[g] - n; });
  }
  const pool = freeAboard(hull, claims).map((n, g) => (hull.foundation ? n : Math.max(0, n - (set?.[g] ?? 0))));
  const ghosts = ghostViews(state, hull, claims, saved);
  const near = hull.parts.length ? neighbours(state, hull).map((h) => h.id) : [];
  const life = lifeOf(state, hull);
  const combat = combatView(state, hull, (points) => route(hull, points));
  const hatch = portsOf(hull, state).find(p => p.part.type === 'command');
  const wrecks = state.rocks.flatMap((r) => (r.ship && inReach(hull, r, 'bot', state) ? [r.id] : []));
  return {
    own: true,
    ...(hatch && { emergency: { module: hatch.part.id, ready: hull.commandReady ?? 0 } }),
    ...(hull.courier && { courier: true as const }),
    ...base(hull, 1),
    route: route(hull),
    ...(combat && { combat }),
    activity: activity(state, hull),
    ...(hull.provoked && state.tick - hull.provoked.tick < ENGAGED && { attackedAt: hull.provoked.tick }),
    handling: handlingNow(hull),
    still: isStill(hull),
    ...(!replaying46() && !launchSlow(hull) && { launchBlocked: true as const }),
    stance: hull.stance,
    target: hull.target?.hull ?? null,
    collect: hull.collect,
    ...(hull.privateStock && { privateStock: true as const }),
    near: { ships: near, station: hull.parts.length ? stationBy(state, hull) : null, ...(wrecks.length ? { wrecks } : {}) },
    ...(hull.claim === undefined ? {} : { claim: hull.claim }),
    modules,
    ghosts,
    cargo: { stock: toStock(stock), held: toStock(held), incoming: toStock(incoming), used, slots, size: 20 },
    flow,
    energy: {
      output: generated,
      used: consumed,
      rated, buffer, delivery,
      stored: steps(stored, capacity),
      capacity,
      ...(kept.capacity ? { kept } : {}),
    },
    crew: { bots: crew.length, resting: crew.filter((b) => !b.job).length, staffed: manned, posts },
    shortfall: shortfall(state, hull, pool),
    ...(life && { life }),
  };
}
/** Rounded up to a twentieth, so that a store running down does not change the view every tick. */
const steps = (n: number, all: number) => (all ? Math.min(all, Math.ceil((n * 20) / all) * (all / 20)) : 0);

function shortfall(state: State, hull: Hull, pool: Bag): Stock {
  const need = bag();
  for (const ghost of hull.ghosts) pour(need, wanting(state, ghost));
  for (const part of hull.parts) if (!part.leaving) pour(need, lacks(state, part));
  return toStock(need.map((n, g) => Math.max(0, n - pool[g])));
}
function ghostViews(state: State, hull: Hull, claims: Claims, saved: Reserved): OwnShipView['ghosts'] {
  const list: Record<ModuleId, GhostView> = {};
  for (const ghost of hull.ghosts) {
    const { type, x, y, rot } = ghost;
    const need = wanting(state, ghost);
    list[ghost.id] = {
      type,
      x,
      y,
      rot,
      delivered: toStock(ghost.made),
      wanting: toStock(need),
      incoming: toStock(claims.into.get(ghost.id) ?? none),
      ...(saved.rooms.has(ghost.id) ? { core: toStock(saved.rooms.get(ghost.id)!) } : {}),
      waits: waitsFor(hull, ghost, state),
    };
  }
  return list;
}
function activity(state: State, hull: Hull): ShipActivity {
  if (hull.foundation) return 'foundation';
  if (!steerable(hull)) return 'noCommand';
  if (hull.target) return 'fighting';
  const [next] = hull.route;
  const { commands, thrusters } = planOf(hull);
  if (next || !isStill(hull)) {
    if (next && !thrusters.some((t) => sound(t) && t.on)) return 'noThrust';
    if (!piloted(state, hull)) return commands.some((c) => sound(c) && c.energy > 0) ? 'noPilot' : 'noEnergy';
    if (next && !thrusters.some(running)) return 'noEnergy';
    if (next && !handlingNow(hull).turn) {
      const possible = handlingOf(hull.parts, 0, i => sound(hull.parts[i]) && hull.parts[i].on);
      return possible.turn ? 'noEnergy' : 'noSteering';
    }
    if (next?.kind === 'mine' && digging(hull)) return 'mining';
    if (next || !isStill(hull)) return 'moving';
  }
  return digging(hull) && planOf(hull).drills.some((d) => operating(state, d)) ? 'mining' : 'holding';
}

function route(hull: Hull, points: readonly Waypoint[] = hull.route): WaypointView[] {
  const handling = handlingNow(hull);
  let { x, y } = hull;
  return points.map((point) => {
    const time = flightTime(handling, distance(x, y, point.x, point.y)) ?? 0;
    ({ x, y } = point);
    const view: WaypointView = {
      kind: point.kind,
      x: Math.round(point.x),
      y: Math.round(point.y),
      heading: wrapHeading(Math.round(point.heading ?? 0)),
      target: point.target,
      // Whole five seconds are enough and change rarely.
      eta: Math.ceil(time / 5) * 5 * TICK_RATE,
    };
    if (point.aim !== undefined) view.module = point.aim;
    return view;
  });
}

/** Work that has gone on since `done` ticks without a break looks the same in every view. */
const progress = (state: State, done: number, all: number, pace: number): Progress =>
  pace
    ? { done: 0, at: Math.round((state.tick - done / pace) * 100) / 100, pace: pace / all }
    : { done: Math.round((done / all) * 1000) / 1000, at: 0, pace: 0 };

function ownModule(state: State, hull: Hull, part: Part, claims: Claims, flow?: MaterialFlow): OwnModuleView {
  const def = defOf(part);
  const view: OwnModuleView = {
    type: part.type,
    x: part.x,
    y: part.y,
    rot: part.rot,
    health: health(part),
    on: part.on,
    priority: part.priority,
    status: statusOf(state, hull, part, claims),
    ...(part.type === 'automationCore' && { automationPowered: corePowered(part) }),
  };
  const into = claims.into.get(part.id) ?? none;
  if (def.posts) {
    const have = staffed(state, part);
    const known = claims.posts.get(part.id)?.length ?? 0;
    view.staff = { have, need: def.posts.length, coming: Math.max(0, known - have) };
  }
  const store = energyRoom(part);
  if (store)
    view.energy = {
      stored: def.battery ? part.energy : steps(part.energy, store),
      capacity: store,
      incoming: claims.packetsIn.get(part.id) ?? 0,
    };
  if (part.input) {
    const batch = part.fab ? BATCHES[part.fab.good ?? -1] : null;
    const want: Stock = def.weapon
      ? { steel: def.weapon.bin! }
      : batch
        ? toStock(batch.inputs.map((n) => n * BATCHES_KEPT))
        : toStock(BINS[part.type] ?? none);
    view.input = { stock: toStock(part.input), want, incoming: toStock(into) };
  }
  if (part.output) {
    const out = [...part.output];
    // Leftovers of another recipe wait to be fetched as well.
    part.input!.forEach((n, g) => {
      if (n && !wantsInput(part, g)) out[g] += n;
    });
    view.output = toStock(out);
  }
  if (part.fab) {
    const { good, limit, left, set, until, work } = part.fab;
    const job = work && hull.production?.orders.find(o => o.id === work.order)?.job;
    // Screens show what a construction job borrows as they always did.
    const queue = part.fab.queue ?? (work && building(part) ? { ...work, site: work.ship } : undefined);
    const batch = BATCHES[good ?? -1] ?? null;
    const duration = batch ? batchTicks(batch, def.fab!.tier) : 0;
    const cycle = cycleTicks(duration, part.fab.half);
    view.fab = {
      auto: opted(part),
      ...(work && !building(part) && { work: {
        order: work.order, limit: work.limit, ...(job !== undefined && { job }),
        manual: work.manual === null ? null : GOODS[work.manual] as FabGood,
      } }),
      ...(queue && { queue: {
        site: queue.site, paused: !!queue.paused, limit: queue.limit,
        manual: queue.manual === null ? null : GOODS[queue.manual] as FabGood,
      } }),
      good: good === null ? null : (GOODS[good] as FabGood),
      set: set === null ? null : (GOODS[set] as FabGood),
      tier: def.fab!.tier,
      changing: until && until > state.tick ? { until } : null,
      limit,
      have: good === null ? 0 : haveOf(state, hull, good),
      batch: batch && left ? progress(state, Math.max(0, cycle - left), cycle, +operating(state, part)) : null,
      flow,
      rate: good !== null && flow?.ticks ? ((flow.made[GOODS[good]] ?? 0) * RATE_TICKS) / flow.ticks : 0,
      bestRate: batch ? (batch.output * 60 * TICK_RATE) / duration : 0,
    };
  }
  if (part.store) {
    const lift = lineAt(state, state.corps[hull.owner], part);
    view.storage = {
      ...((!opens(part) || !carriedIn(hull, undefined, 'bot', state)(part)) && { blocked: true }),
      stacks: part.store.map((s) => (s ? [GOODS[s[0]], s[1]] : null)),
      size: def.storage!.size,
      ...(part.first && { first: true }),
      ...(lift && { lift }),
      allow: part.allow && part.allow.map((g) => GOODS[g]),
      held: toStock(claims.out.get(part.id) ?? none),
      incoming: toStock(into),
    };
  }
  const living = state.colony && livingOf(state, hull, part);
  if (living) view.living = living;
  if (def.drill) {
    const rock = part.dig && state.rocks.find((r) => r.id === part.dig!.rock);
    if (rock && part.dig) {
      const { cell, done } = part.dig;
      const x = cell % 64,
        y = Math.floor(cell / 64);
      const ore = goodIn(rock.rows[y]?.charCodeAt(x) ?? 0) >= 0;
      const crew = def.posts!.length;
      const all = (ore ? def.drill.ore : def.drill.rock) * crew;
      const pace = operating(state, part) && !part.timer ? staffed(state, part) : 0;
      view.drill = { rock: rock.id, x, y, cut: progress(state, done, all, pace) };
    } else view.drill = null;
  }
  if (def.thrust) view.burn = burn(part);
  const rotor = rotorOf(part);
  if (rotor) view.rotor = rotor;
  if (def.weapon) {
    const aim = aimOf(state, hull, part);
    if (aim !== undefined) view.aim = aim;
    if (part.timer && !isBeam(part.type)) view.ready = state.tick + part.timer;
  }
  if (part.hp < def.integrity) {
    const gone = lacks(state, part);
    if (total(gone)) {
      view.lacks = toStock(gone);
      const incoming = claims.repairs.get(part.id);
      if (incoming) view.repairing = toStock(incoming);
    }
  }
  if (part.move) view.moveTo = { ...part.move };
  if (part.leaving) view.leaving = true;
  return view;
}

// --- Bots ---

const placeOf = (at: Position): BotPlace =>
  at.on === 'depot'
    ? 'depot'
    : at.on === 'hull'
      ? { ship: at.hull, path: at.path, start: at.start }
      : { from: at.from, to: at.to, start: at.start, end: at.end };
const spotView = (spot: Spot | null | undefined): Place | null =>
  !spot
    ? null
    : 'station' in spot
      ? 'depot'
      : 'pile' in spot
        ? { pile: spot.pile }
        : 'rock' in spot
        ? { rock: spot.rock }
        : { ship: spot.hull, module: 'part' in spot ? spot.part : spot.ghost };
function botView(state: State, bot: Bot): BotView {
  const { job } = bot;
  const home = hullOf(state, bot.home);
  const resting =
    !job && home && bot.at.on === 'hull' && bot.at.hull === home.id && planOf(home).at.get(cellUnder(bot.at))?.id === bot.bed;
  return {
    ...(bot.depot !== undefined && { depot: bot.depot }),
    home: { ship: bot.home, module: bot.bed },
    place: placeOf(bot.at),
    carrying: bot.packet ? 'energy' : bot.n ? { good: GOODS[bot.good!], n: bot.n } : null,
    task: job?.task ?? null,
    step: !job ? (resting ? 'resting' : 'home') : job.step === 'loading' ? 'working' : job.step,
    good: job && job.good !== null ? GOODS[job.good] : null,
    from: spotView(job?.from),
    to: spotView(job?.to),
    act: actView(state, bot),
  };
}
/** What it does with its hands, or did last. Nothing when it was called away in the middle. */
function actView(state: State, { act, job }: Bot): ActView | null {
  if (!act) return null;
  const { good, n, start, end } = act;
  const on = job?.step === (act.do === 'pickUp' ? 'loading' : 'working');
  if (!on && (end === null || end > state.tick)) return null;
  const at = spotView(act.at)!;
  return { do: act.do, good: good === null ? (n && act.do !== 'operate' ? 'energy' : null) : GOODS[good], n, at, start, end };
}
/** Rival bots on ships in sight, and outside where this seat can see. */
function others(state: State, corp: Corp, sees: (x: number, y: number) => boolean): View['others'] {
  const list: View['others'] = {};
  const live = new Set(corp.contacts.filter((c) => c.live).map((c) => c.hull));
  for (const other of state.corps) {
    if (other === corp) continue;
    for (const bot of other.bots) {
      const { at } = bot;
      if (at.on === 'depot') continue;
      if (at.on === 'hull' ? !live.has(at.hull) : !sees(at.x, at.y)) continue;
      list[bot.id] = { owner: other.seat, place: placeOf(at), loaded: !!(bot.n || bot.packet) };
    }
  }
  return list;
}

/** What happened to modules of its own ships and of ships in sight. */
function events(state: State, corp: Corp, sees: (x: number, y: number) => boolean): View['events'] {
  const list: View['events'] = {};
  for (const e of state.events?.list ?? []) {
    const contact = corp.contacts.find((c) => c.hull === e.hull);
    // The ship itself may be gone by now.
    const seen = e.owner === corp.seat || (hullOf(state, e.hull) ? contact?.live : sees(e.at.x, e.at.y));
    if (!seen) continue;
    const { tick, what, hull: ship, part: module, type, x, y, rot, at } = e;
    const view: EventView = { tick, what, ship, module, type, x, y, rot, at: { ...at } };
    if (e.was) view.was = { ...e.was };
    if (e.n !== undefined) view.n = e.n;
    if (e.rock !== undefined) view.rock = e.rock;
    list[e.id] = view;
  }
  return list;
}

/** Bolts of the quasar in sight of this company. */
function bolts(state: State, corp: Corp): NonNullable<View['bolts']> {
  const { quasar } = state.world;
  const list: NonNullable<View['bolts']> = {};
  if (!quasar || !state.bolts?.length) return list;
  const eyes = eyesOf(state, corp).filter((e) => distance(e.x, e.y, quasar.x, quasar.y) < e.range + quasar.reach);
  if (!eyes.length) return list;
  for (const { id, heading, fired, end } of state.bolts) {
    const at = end ?? boltAt(quasar, { heading, fired }, state.tick);
    if (!eyes.some((e) => distance(e.x, e.y, at.x, at.y) <= e.range)) continue;
    list[id] = { heading, fired };
    if (end) list[id].end = { x: end.x, y: end.y, tick: end.tick, on: end.rock !== undefined ? 'rock' : end.shield !== undefined ? 'shield' : 'ship' };
  }
  return list;
}

/** Shots this seat could see at either end, wherever that turned out to be. */
function shots(state: State, corp: Corp): View['shots'] {
  const seen = (hull: number) =>
    hullOf(state, hull)?.owner === corp.seat || corp.contacts.some((c) => c.hull === hull && c.live);
  const list: View['shots'] = {};
  for (const s of state.shots)
    if (seen(s.from.hull) || seen(s.target.hull) || (s.struck && seen(s.struck.hull))) {
      list[s.id] = {
        weapon: s.weapon,
        from: { x: s.from.x, y: s.from.y },
        to: { x: s.x, y: s.y },
        fired: s.fired,
        lands: s.lands,
        result: s.result,
      };
      if (s.from.part !== undefined && seen(s.from.hull)) list[s.id].gun = { ship: s.from.hull, module: s.from.part };
      if (s.struck && seen(s.struck.hull)) {
        list[s.id].ship = s.struck.hull;
        list[s.id].module = s.struck.part;
        if (s.shield !== undefined) list[s.id].shield = s.shield;
      }
      if (s.rock !== undefined && corp.finds.some((f) => f.live && f.rock === s.rock)) list[s.id].rock = s.rock;
    }
  return list;
}

/** Latest positions of everything in sight that moves. Each frame stands on its own. */
export function posesFor(state: State, seat: number, epoch: number): PoseFrame {
  const corp = state.corps[seat];
  const poses: PoseFrame['poses'] = [];
  const add = (body: Hull | Rock, sighting: number) => {
    if (body.moved === state.tick)
      poses.push([
        body.id,
        sighting,
        Math.round(body.x),
        Math.round(body.y),
        wrapHeading(Math.round(body.heading)),
      ]);
  };
  for (const hull of state.hulls) if (hull.owner === seat) add(hull, 1);
  for (const c of corp.contacts) {
    const hull = c.live && hullOf(state, c.hull);
    if (hull) add(hull, c.sighting);
  }
  const drifting = state.rocks.filter((r) => r.moved === state.tick);
  if (drifting.length) {
    const finds = new Map(corp.finds.map((f) => [f.rock, f]));
    for (const rock of drifting) {
      const find = finds.get(rock.id);
      if (find?.live) add(rock, find.sighting);
    }
  }
  return { epoch, tick: state.tick, poses };
}
