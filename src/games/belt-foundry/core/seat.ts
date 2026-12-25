import {
  CELL,
  CONTRACT,
  GOODS,
  PRESET_PRIORITIES,
  PROJECT,
  TASKS,
  TICK_RATE,
  bomOf,
  cellOf,
  distance,
  flightTime,
  type BookView,
  type CorpView,
  type Good,
  type MadeGood,
  type ModuleId,
  type Motion,
  type OwnModuleView,
  type OwnShipView,
  type Place,
  type PoseFrame,
  type ProjectModule,
  type RivalShipView,
  type ShipActivity,
  type ShipView,
  type Stock,
  type Task,
  type TransferView,
  type View,
  type WaypointView,
  type WorkerView,
  type WorkView,
} from '../shared';
import { BATCHES, KINDS, bag, pour, toStock, total, type Bag } from './bag';
import { choose, claimsOf, needsOf, stranded, type Claims } from './crew';
import {
  HULLS_EACH,
  cargoOf,
  defOf,
  doorstep,
  hasCommand,
  hullsOf,
  linksOf,
  loadOf,
  motionNow,
  numberOf,
  planOf,
  sound,
  working,
} from './hull';
import { inRange, statusOf } from './industry';
import { depth, ordersOf, robotClaims } from './market';
import { FAR, depotWays, nodeKey, spotPart, stepsTo, walkwaysAt, type Walkways } from './paths';
import { EXPANSIONS, FOG_TILE, OUTSIDE, RETOOL, WALK } from './rules';
import type { Corp, Hull, Order, Part, Spot, State, Worker } from './state';

const LEVELS = 5;
const MOST_WORK = 40;

/**
 * Everything one seat may know, copied out field by field. Nothing reaches a
 * player, a guest's phone or a bot except through here.
 */
export function viewFor(state: State, seat: number): View {
  const corp = state.corps[seat];
  const { world } = state;
  const claims = claimsOf(corp);
  const ships: Record<number, ShipView> = {};
  const own = hullsOf(state, seat);
  for (const hull of own) ships[numberOf(hull)] = ownShip(state, corp, hull, claims);
  const contacts: View['contacts'] = {};
  for (const c of corp.contacts) {
    if (c.live) {
      const hull = state.hulls.find((h) => h.id === c.hull);
      if (hull) ships[c.id] = rivalShip(state, corp, hull, c.sighting);
    } else if (c.marked)
      contacts[c.id] = {
        owner: c.owner,
        name: c.name,
        x: c.x,
        y: c.y,
        heading: c.heading,
        radius: c.radius,
        seen: c.seen,
      };
  }
  const deposits: View['deposits'] = {};
  for (const f of corp.finds)
    deposits[f.id] = {
      kind: f.kind,
      x: Math.round(f.x),
      y: Math.round(f.y),
      vx: f.vx,
      vy: f.vy,
      at: f.at,
      radius: f.radius,
      stock: toStock(f.stock),
      seen: f.seen,
      live: f.live,
      leaves: f.leaves,
    };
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
  const feed: View['feed'] = {};
  for (const { id, good, ...line } of corp.notices)
    feed[id] = good === undefined ? line : { ...line, good: GOODS[good] };
  return {
    contract: CONTRACT,
    match: state.match,
    seat,
    tick: state.tick,
    map: {
      radius: world.radius,
      depot: { ...world.depot },
      zones: Object.fromEntries(world.zones.map((z, i) => [i, { ...z }])),
      fog: { tile: FOG_TILE, seen: [...corp.fog] },
    },
    project: { variant: state.project.variant, bom: state.project.bom },
    corps: Object.fromEntries(state.corps.map((c) => [c.seat, corpView(state, c)])),
    me: account(state, corp),
    ships,
    contacts,
    deposits,
    market: Object.fromEntries(GOODS.map((good, g) => [good, book(state, g)])) as Record<Good, BookView>,
    news,
    shots: shots(state, corp),
    feed,
    result: state.result && { ...state.result, winners: [...state.result.winners] },
  };
}

/** Public progress: what is installed on the hull that is furthest along. */
function corpView(state: State, corp: Corp): CorpView {
  let best = -1;
  let project = Object.fromEntries(
    PROJECT.map((type) => [
      type,
      { installed: 0, needed: total(bag(state.project.bom[type])), online: false },
    ]),
  ) as CorpView['project'];
  for (const hull of hullsOf(state, corp.seat)) {
    const found = Object.fromEntries(
      PROJECT.map((type) => {
        const part = hull.parts.find((p) => p.type === type);
        const needed = total(bag(state.project.bom[type]));
        return [
          type,
          {
            installed: part ? total(part.made) : 0,
            needed,
            online: !!part && working(part) && part.energy > 0,
          },
        ];
      }),
    ) as Record<ProjectModule, CorpView['project'][ProjectModule]>;
    const score = PROJECT.reduce(
      (sum, type) => sum + found[type].installed + (found[type].online ? 1000 : 0),
      0,
    );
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

function account(state: State, corp: Corp): View['me'] {
  const mine = state.accounts[corp.seat];
  const { out, space } = robotClaims(state, corp.seat);
  const next = EXPANSIONS[mine.level];
  const orders: View['me']['orders'] = {};
  for (const order of [...mine.closed, ...ordersOf(state, corp.seat)]) orders[order.id] = orderView(order);
  const outside: View['me']['outside'] = {};
  for (const worker of corp.workers)
    if (!worker.hull) outside[worker.id] = workerView(state, corp.seat, worker);
  return {
    cash: mine.cash,
    cashHeld: mine.cashHeld,
    depot: {
      stock: toStock(mine.stock),
      held: toStock(pour([...mine.held], out)),
      incoming: mine.incoming + space,
      capacity: mine.capacity,
      expansion: next ? { cost: next.cost, adds: next.adds } : null,
    },
    orders,
    fills: Object.fromEntries(
      mine.fills.map((f) => [
        f.id,
        { tick: f.tick, order: f.order, side: f.side, good: GOODS[f.good], qty: f.qty, price: f.price },
      ]),
    ),
    outside,
  };
}
const orderView = (o: Order) => ({
  kind: o.kind,
  side: o.side,
  good: GOODS[o.good],
  qty: o.qty,
  filled: o.filled,
  limit: o.limit,
  stop: o.stop,
  cash: o.cash,
  placed: o.placed,
  state: o.state,
});

function book(state: State, good: number): BookView {
  const { bids, asks, last, volume, trades, candles } = state.books[good];
  return {
    bids: depth(bids, LEVELS),
    asks: depth(asks, LEVELS),
    last: last && { ...last },
    volume,
    trades: trades.map((t) => [...t]),
    candles: candles.map((c) => [...c]),
  };
}

function base(hull: Hull, sighting: number, docked: number[]) {
  return {
    owner: hull.owner,
    name: hull.name,
    sighting,
    x: hull.x,
    y: hull.y,
    heading: hull.heading,
    pivot: { ...hull.pivot },
    radius: planOf(hull).radius,
    docked,
  };
}
const health = (part: Part) => Math.ceil((part.hp * 100) / defOf(part).integrity);

function rivalShip(state: State, corp: Corp, hull: Hull, sighting: number): RivalShipView {
  const docked = linksOf(state, hull)
    .map((l) => (l.a.hull === hull.id ? l.b.hull : l.a.hull))
    .flatMap((other) => corp.contacts.filter((c) => c.hull === other && c.live).map((c) => c.id));
  const modules: RivalShipView['modules'] = {};
  for (const part of hull.parts)
    // A plan nobody has started on is invisible to others.
    if (part.phase !== 'planned' || total(part.made))
      modules[part.id] = {
        type: part.type,
        x: part.x,
        y: part.y,
        rot: part.rot,
        built: part.phase === 'built',
        health: health(part),
      };
  return {
    own: false,
    ...base(hull, sighting, docked),
    radius: planOf(hull).shell,
    at: state.tick,
    modules,
  };
}

function ownShip(state: State, corp: Corp, hull: Hull, claims: Claims): OwnShipView {
  const ways = walkwaysAt(state, hull.id)!;
  const motion = motionNow(hull);
  const near = depotWays(state, ways).exits.some((e) => e.hull === hull);
  const stock = bag(),
    held = bag(),
    unreachable = bag();
  let capacity = 0,
    incoming = 0;
  const crew = corp.workers.filter((w) => w.home === hull.id);
  const reach = crew.filter((w) => w.hull && ways.hulls.some((h) => h.id === w.hull));
  for (const part of hull.parts) {
    const key = nodeKey(hull.id, part.id);
    if (part.hold) {
      if (part.phase === 'built') capacity += defOf(part).hold!;
      incoming += total(claims.into.get(key) ?? none);
      pour(stock, part.hold);
      if (reach.length && !connected(state, ways, hull, part, reach)) pour(unreachable, part.hold);
    }
    const out = claims.out.get(key);
    if (out && part.hold) pour(held, out);
  }
  const { delivered, used } = hull.meter;
  let output = 0,
    stored = 0,
    most = 0;
  for (const part of hull.parts) {
    const { reactor, capacitor } = defOf(part);
    if (!(reactor || capacitor) || part.phase !== 'built') continue;
    if (reactor && working(part)) output += reactor.output;
    stored += part.energy;
    most += reactor?.store ?? capacitor!.store;
  }
  const modules: Record<ModuleId, OwnModuleView> = {};
  for (const part of hull.parts) modules[part.id] = ownModule(state, hull, part, claims);
  const workers: OwnShipView['workers'] = {};
  for (const worker of corp.workers)
    if (worker.hull === hull.id) workers[worker.id] = workerView(state, corp.seat, worker);
  const deposit = corp.finds.find((f) => f.deposit === hull.mining);
  const target = hull.target && corp.contacts.find((c) => c.hull === hull.target!.hull);
  return {
    own: true,
    ...base(
      hull,
      1,
      linksOf(state, hull).map((l) => (l.a.hull === hull.id ? l.b.hull : l.a.hull) % HULLS_EACH),
    ),
    at: state.tick,
    route: route(state, corp, hull, motion),
    activity: activity(state, hull),
    motion,
    mass: hull.parts.reduce((sum, p) => sum + (p.phase === 'planned' ? 0 : defOf(p).mass), 0) + loadOf(hull),
    depotInReach: near,
    mining: deposit?.id ?? null,
    stance: hull.stance,
    target: target?.id ?? null,
    preset: hull.preset,
    priorities: Object.fromEntries(
      TASKS.map((t) => [t, hull.priorities[t] ?? PRESET_PRIORITIES[hull.preset][t]]),
    ) as Record<Task, number>,
    modules,
    cargo: {
      capacity,
      stock: toStock(stock),
      held: toStock(held),
      incoming,
      unreachable: toStock(unreachable),
    },
    energy: {
      output,
      delivered: Math.round(delivered.reduce((a, b) => a + b, 0) / 10),
      used: Math.round(used.reduce((a, b) => a + b, 0) / 10),
      stored,
      capacity: most,
    },
    robots: { total: crew.length, idle: crew.filter((w) => !w.job).length },
    workers,
    work: work(state, corp, hull, ways, claims),
    transfers: transfers(state, corp, hull, ways, claims, near),
    rules: Object.fromEntries(hull.rules.map((r) => [GOODS[r.good], { min: r.min, max: r.max }])),
    shortage: shortage(state, hull),
  };
}
const none = bag();

const connected = (state: State, ways: Walkways, hull: Hull, part: Part, crew: readonly Worker[]) => {
  const steps = stepsTo(state, ways, hull, part);
  return crew.some((w) => {
    const node = ways.index.get(nodeKey(w.hull, w.cell));
    return node !== undefined && steps[node] < FAR;
  });
};

function activity(state: State, hull: Hull): ShipActivity {
  const linked = linksOf(state, hull).length > 0;
  if (linked) return hull.leaving !== null ? 'undocking' : hull.building ? 'underConstruction' : 'docked';
  if (hull.building) return 'underConstruction';
  if (!hasCommand(hull)) return 'noCommand';
  if (hull.target) return 'fighting';
  const { thrusters, miners } = planOf(hull);
  const [next] = hull.route;
  if (next || hull.vx || hull.vy) {
    if (hull.mining !== null) {
      const deposit = state.deposits.find((d) => d.id === hull.mining);
      return deposit && miners.some((p) => inRange(hull, p, deposit)) ? 'mining' : 'holding';
    }
    if (!thrusters.some(sound)) return 'noThrust';
    if (!thrusters.some((p) => working(p) && p.energy > 0)) return 'noEnergy';
    return next?.kind === 'dock' ? 'docking' : 'moving';
  }
  return 'holding';
}

/** The stops ahead. One beside a drifting rock is shown where the ship will meet it. */
function route(state: State, corp: Corp, hull: Hull, motion: Motion): WaypointView[] {
  let { x, y } = hull,
    passed = 0;
  return hull.route.map((point) => {
    const { kind, heading } = point;
    const find = kind === 'mine' ? corp.finds.find((f) => f.deposit === point.target) : undefined;
    const target =
      kind === 'mine'
        ? (find?.id ?? null)
        : kind === 'attack'
          ? (corp.contacts.find((c) => c.hull === point.target)?.id ?? null)
          : point.target === null
            ? null
            : point.target % HULLS_EACH;
    const { vx, vy } = find ?? { vx: 0, vy: 0 };
    const to = { x: point.x + vx * passed, y: point.y + vy * passed };
    // It gives up on a rock it cannot catch when that leaves the belt.
    const time =
      flightTime(motion, to.x - x, to.y - y, vx, vy) ??
      (find?.leaves ? Math.max(0, (find.leaves - state.tick) / TICK_RATE - passed) : 0);
    passed += time;
    x = Math.round(to.x + vx * time);
    y = Math.round(to.y + vy * time);
    const view: WaypointView = { kind, x, y, heading, target, eta: Math.round(time * TICK_RATE) };
    if (point.aim !== undefined) view.module = point.aim;
    return view;
  });
}

function ownModule(state: State, hull: Hull, part: Part, claims: Claims): OwnModuleView {
  const def = defOf(part);
  const key = nodeKey(hull.id, part.id);
  const view: OwnModuleView = {
    type: part.type,
    x: part.x,
    y: part.y,
    rot: part.rot,
    built: part.phase === 'built',
    health: health(part),
    on: part.on,
    status: statusOf(state, hull, part),
    priority: part.priority,
  };
  const store = def.energy?.store ?? def.reactor?.store ?? def.capacitor?.store;
  if (store && part.phase === 'built')
    view.energy = { stored: part.energy, capacity: store, incoming: claims.packetsIn.get(key) ?? 0 };
  if (part.input) view.input = toStock(part.input);
  if (part.hold) view.output = toStock(part.hold);
  else if (part.output) view.output = toStock(part.output);
  if (def.factory) {
    const { good, limit, left, retool, recent } = part.factory ?? {
      good: null,
      limit: null,
      left: 0,
      retool: 0,
      recent: [],
    };
    const batch = good === null ? null : BATCHES[good]!;
    view.factory = {
      good: good === null ? null : (GOODS[good] as MadeGood),
      limit,
      progress:
        left && batch
          ? Math.round(((batch.ticks - left) * 100) / batch.ticks)
          : retool
            ? Math.round(((RETOOL - retool) * 100) / RETOOL)
            : 0,
      rate: recent.reduce((a, b) => a + b, 0) / 2,
      bestRate: batch ? (batch.output * def.factory.scale * 60 * TICK_RATE) / batch.ticks : 0,
    };
  }
  if (part.phase !== 'built' || part.hp < def.integrity) {
    const bom = bag(bomOf(part.type, state.project));
    view.site = {
      delivered: toStock(part.made),
      missing: part.phase === 'removing' ? {} : toStock(bom.map((n, g) => Math.max(0, n - part.made[g]))),
      progress:
        part.phase === 'built'
          ? health(part)
          : Math.min(100, Math.round((part.work * 100) / (def.work * (part.phase === 'removing' ? 5 : 10)))),
    };
  }
  return view;
}

function shortage(state: State, hull: Hull): Stock {
  const need = bag();
  for (const part of hull.parts) {
    if (part.phase === 'removing') continue;
    const bom = bag(bomOf(part.type, state.project));
    for (let g = 0; g < KINDS; g++) need[g] += Math.max(0, bom[g] - part.made[g]);
  }
  const have: Bag = cargoOf(hull);
  return toStock(need.map((n, g) => Math.max(0, n - have[g])));
}

const middle = (cell: number) => {
  const { x, y } = cellOf(cell);
  return { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL };
};
function workerView(state: State, owner: number, worker: Worker): WorkerView {
  const { job } = worker;
  let at: WorkerView['at'];
  if (worker.atDepot) at = { depot: true };
  else if (worker.out) {
    const from = { ...worker.out };
    const door = worker.door && spotPart(state, worker.door);
    const goal = door ? doorstep(door.hull, door.part) : state.world.depot;
    const far = distance(from.x, from.y, goal.x, goal.y);
    at = {
      space: true,
      from,
      to: { x: Math.round(goal.x), y: Math.round(goal.y) },
      start: state.tick,
      end: state.tick + Math.max(1, Math.ceil(far / OUTSIDE)),
    };
  } else if (worker.step && worker.hull === worker.toHull)
    at = {
      ship: worker.hull % HULLS_EACH,
      from: middle(worker.cell),
      to: middle(worker.toCell),
      start: state.tick - (WALK - worker.step),
      end: state.tick + worker.step,
    };
  else
    at = {
      ship: worker.hull % HULLS_EACH,
      from: middle(worker.cell),
      to: middle(worker.cell),
      start: state.tick,
      end: state.tick,
    };
  return {
    home: worker.home % HULLS_EACH,
    at,
    carrying: worker.n
      ? { good: GOODS[worker.good!], n: worker.n }
      : worker.packet
        ? { energy: worker.packet }
        : null,
    task: job?.task ?? null,
    step: job?.step ?? null,
    stranded: stranded(state, owner, worker),
  };
}

const place = (spot: Spot): Place =>
  spot === 'depot' ? 'depot' : { ship: spot.hull % HULLS_EACH, module: spot.part };

function work(state: State, corp: Corp, hull: Hull, ways: Walkways, claims: Claims): WorkView[] {
  const list: WorkView[] = [];
  for (const { id, job } of corp.workers) {
    if (!job) continue;
    const here = (spot: Spot | null) => !!spot && spot !== 'depot' && spot.hull === hull.id;
    if (!here(job.to) && !here(job.from)) continue;
    list.push({
      task: job.task,
      step: job.step,
      good: job.good === null ? null : GOODS[job.good],
      n: job.n,
      from: job.from && place(job.from),
      to: place(job.to),
      priority: job.priority,
      urgent: job.urgent,
      since: job.since,
      worker: id,
      blocked: null,
    });
  }
  for (const need of needsOf(state, corp, ways, claims)) {
    if (need.hull !== hull) continue;
    const found = choose(state, corp, ways, claims, need, []);
    list.push({
      task: need.task,
      step: 'requested',
      good: need.good === null ? null : GOODS[need.good],
      n: need.n,
      from: need.from && place(need.from),
      to: need.to
        ? place(need.to)
        : place({ hull: (need.toHull ?? hull).id, part: planOf(need.toHull ?? hull).holds[0]?.id ?? 0 }),
      priority: need.priority,
      urgent: need.urgent,
      since: need.since,
      worker: null,
      blocked: typeof found === 'string' ? found : null,
    });
  }
  return list
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.priority - a.priority || a.since - b.since)
    .slice(0, MOST_WORK);
}

function transfers(state: State, corp: Corp, hull: Hull, ways: Walkways, claims: Claims, near: boolean) {
  const list: Record<number, TransferView> = {};
  for (const t of hull.transfers) {
    const reach = t.with === 'depot' ? near : ways.hulls.some((h) => h.id === t.with);
    let status: TransferView['state'] = reach ? 'moving' : 'waitingForReach';
    if (reach && !claims.transfers.has(t.id)) {
      const stuck = needsOf(state, corp, ways, claims)
        .filter((n) => n.transfer?.id === t.id)
        .map((n) => choose(state, corp, ways, claims, n, []));
      if (stuck.length && stuck.every((s) => s === 'noStock')) status = 'noStock';
      else if (stuck.length && stuck.every((s) => s === 'noRoom' || s === 'noStock')) status = 'noRoom';
    }
    list[t.id] = {
      with: t.with === 'depot' ? 'depot' : t.with % HULLS_EACH,
      load: toStock(t.load),
      unload: toStock(t.unload),
      moved: t.moved,
      state: status,
    };
  }
  return list;
}

/** Shots this seat could see at either end. */
function shots(state: State, corp: Corp): View['shots'] {
  const seen = (hull: number) =>
    Math.floor(hull / HULLS_EACH) === corp.seat || corp.contacts.some((c) => c.hull === hull && c.live);
  const list: View['shots'] = {};
  for (const s of state.shots)
    if (seen(s.from.hull) || seen(s.target.hull))
      list[s.id] = {
        weapon: s.weapon,
        from: { x: s.from.x, y: s.from.y },
        to: { x: s.x, y: s.y },
        fired: s.fired,
        lands: s.lands,
        result: s.result,
      };
  return list;
}

/** Latest positions of moving ships in sight. Each frame stands on its own. */
export function posesFor(state: State, seat: number, epoch: number): PoseFrame {
  const corp = state.corps[seat];
  const poses: PoseFrame['poses'] = [];
  for (const hull of state.hulls)
    if (hull.owner === seat) poses.push([numberOf(hull), 1, hull.x, hull.y, hull.heading]);
  for (const c of corp.contacts) {
    const hull = c.live && state.hulls.find((h) => h.id === c.hull);
    if (hull) poses.push([c.id, c.sighting, hull.x, hull.y, hull.heading]);
  }
  return { epoch, tick: state.tick, poses };
}
