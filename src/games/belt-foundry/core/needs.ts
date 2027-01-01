import { building } from './build-jobs';
import { buildAllocations } from './build-order';
import { BOT_RANGE, CARRY, CELL, PACKET, type Task } from '../shared';
import { BATCHES, BINS, KINDS, SHELF, STEEL, indexOf, bag, total, type Bag } from './bag';
import { atStation, freeAtDepot, open, queueOf, type Place } from './building';
import { colonyAt, dealLeft } from './colony/deals';
import { peopleOn } from './colony/folk';
import {
  bestStore,
  forJob,
  freeAboard,
  freeIn,
  lacks,
  neighbours,
  sources,
  stationBy,
  storeFrom,
  strengthOf,
  wanting,
  type Claims,
} from './claims';
import { defOf, energyRoom, hullOf, planOf, sound, steerable, working } from './hull';
import { hasInputs, hasSpace, underLimit } from './industry';
import { storedBy } from './market';
import { replaying52, staffedDepot } from './transfer-history';
import { batchShort, Materials, transferPath } from './materials';
import { inPieces } from './floor';
import { inReach, sent } from './claiming';
import { calm, carriedIn, gets, lockGap, salvageRoute, serviceOf } from './moves';
import { portsOf } from './ports';
import { rockOf } from './rocks';
import { BATCHES_KEPT, LOW, RANK, TOGETHER, TRIP } from './rules';
import { braced, crewOf, inFight } from './staff';
import { accepts } from './store';
import { replaying68, together } from './worksite';
import { waitsFor } from './construction';
import { replaying34, replaying42 } from './state';
import type { Corp, Ghost, Hull, Part, Pile, Spot, State } from './state';

/** Replay pre-28.57 journals with their original source preference and refill budget. */
const batteryFirst = new WeakSet<State>();
export function withEnergy56<T>(state: State, play: () => T): T {
  if (batteryFirst.has(state)) return play();
  batteryFirst.add(state);
  try {
    return play();
  } finally {
    batteryFirst.delete(state);
  }
}

// Switching off stops generation or charging. Stored packets can still be collected.
export const canDrawPacket = (state: State, part: Part) =>
  part.energy >= PACKET && (batteryFirst.has(state) || (sound(part) && !part.leaving));

/** One bot's worth of work that nobody does yet. */
export interface Need {
  /** The same need has the same key from one look to the next, so that it can age. */
  key: string;
  task: Task;
  score: number;
  good: number | null;
  n: number;
  /** Where it has to come from. Null lets the bot take the nearest. */
  from: Spot | null;
  to: Spot;
  /** Parts, or a station, that have the good. Only when `from` is null. */
  sources?: Spot[];
  /** This many of the sources come first. The rest count only when none of them can be used. */
  first?: number;
  transfer?: number;
  /** Energy for a battery room. */
  refill?: true;
  /** A room that this need is about stands still without it, or soon will. */
  urgent?: Part;
}
const at = (hull: Hull, part: Part): Spot => ({ hull: hull.id, part: part.id });
const ORDER = { high: 0, medium: 1, low: 2 } as const;

/**
 * Shares the ingredients aboard out between the fabricators: one batch for each
 * before anybody gets a second one. Two machines that each hold half of what a
 * batch takes would wait for each other for good, so the one that matters less
 * gives its share up. Returns how much each may still fetch.
 */
function shareOut(state: State, hull: Hull, claims: Claims, held?: Bag): Map<Part, Bag> {
  const { fabs } = planOf(hull);
  const batchOf = (part: Part) => BATCHES[part.fab!.good!]!;
  const loaded = (part: Part, g: number) => part.input![g] + (claims.into.get(part.id)?.[g] ?? 0);
  const asking = fabs
    .filter((p) => p.fab!.good !== null && working(p) && !p.fab!.queue?.paused && !p.fab!.work?.paused &&
      (p.fab!.queue || p.fab!.work ? !p.fab!.left && underLimit(state, hull, p) : p.fab!.left || underLimit(state, hull, p)))
    .sort((a, b) => Number(building(b)) - Number(building(a)) || ORDER[a.priority] - ORDER[b.priority] ||
      (a.fab!.left ? 1 : 0) - (b.fab!.left ? 1 : 0) || a.id - b.id);
  for (const part of fabs) {
    if (!part.fab!.gives) continue;
    // It goes on giving as long as a bot is on its way to fetch some.
    const out = claims.out.get(part.id);
    if (!out || part.fab!.good === null || !batchOf(part).inputs.some((n, g) => n && out[g])) delete part.fab!.gives;
  }
  const takers = asking.filter((p) => !p.fab!.gives);
  let pool = freeAboard(hull, claims);
  let { reserve, serves } = planned(state, hull, pool, held);
  const free = (part: Part, g: number) => Math.max(0, pool[g] - (serves[part.fab!.good!] || building(part) ? 0 : reserve[g]));
  const share = new Map<Part, Bag>();
  const short: Part[] = [];
  const need = (part: Part, g: number, batches = 1) => Math.max(0, batchOf(part).inputs[g] * batches - loaded(part, g));
  const fetch = (part: Part, batches: number) => {
    const more = share.get(part) ?? bag();
    for (let g = 0; g < KINDS; g++) {
      const n = Math.min(need(part, g, batches) - more[g], free(part, g));
      if (n <= 0) continue;
      more[g] += n;
      pool[g] -= n;
    }
    share.set(part, more);
  };
  const ready = (part: Part, lent?: Bag) =>
    batchOf(part).inputs.every((_, g) => need(part, g) <= free(part, g) + (lent?.[g] ?? 0));
  for (const part of takers)
    if (ready(part)) fetch(part, 1);
    else short.push(part);
  short.forEach((part, i) => {
    if (part.fab!.gives) return;
    const others = short.slice(i + 1).filter((p) => !p.fab!.left && !p.fab!.gives && total(p.input!));
    const lent = bag();
    for (const other of others) other.input!.forEach((n, g) => (lent[g] += n));
    if (!others.length || !ready(part, lent)) return;
    for (const other of others)
      if (other.input!.some((n, g) => n && need(part, g) > free(part, g))) other.fab!.gives = true;
    pool = freeAboard(hull, claims);
    for (const more of share.values()) more.forEach((n, g) => (pool[g] -= n));
    ({ reserve, serves } = planned(state, hull, pool, held));
    fetch(part, 1);
  });
  // What is left goes to those that wait for something else, and then into second batches.
  for (const part of short) if (!part.fab!.gives) fetch(part, 1);
  for (const part of takers) if (!part.fab!.gives && !part.fab!.queue && !part.fab!.work) fetch(part, BATCHES_KEPT);
  return share;
}

/** Everything waiting to be carried or mended on a hull, and in new hulls beside it. Unsorted. */
export function needsOf(state: State, corp: Corp, hull: Hull, claims: Claims, materials = new Materials(state, corp, claims)): Need[] {
  const list: Need[] = [];
  const wreck = hull.claim === undefined ? null : rockOf(state, hull.claim);
  // The ship may still be on its way there.
  if (hull.claim !== undefined && wreck && calm(hull) && !sent(corp, hull.claim) && inReach(hull, wreck, 'bot', state))
    list.push({ key: 'claim', task: 'claim', score: 1200, good: null, n: 0, from: null, to: { rock: hull.claim } });
  const plan = planOf(hull);
  const fight = inFight(state, hull),
    shields = braced(state, hull);
  const still = calm(hull);
  const legacy = replaying34(state);
  const saved = materials.saved;
  const held = saved.get(hull.id);
  const shares = shareOut(state, hull, claims, held);
  const pool = freeAboard(hull, claims);
  // What rooms have been promised here. Bots do not hand it to a machine, so one that is only short of that has to
  // ask a ship beside this one. Before rules 74 it waited for good.
  const promised = bag();
  const rooms = replaying68() ? undefined : buildAllocations(materials);
  if (rooms) for (const p of sources(hull)) {
    const from = at(hull, p);
    for (let g = 0; g < KINDS; g++) promised[g] += rooms.held(from, g);
  }
  const near = still ? neighbours(state, hull) : [];
  const station = still ? stationBy(state, hull) : null;
  /** Parts aboard with some of a good free to take. */
  const aboard = (good: number, but?: Part) =>
    sources(hull)
      .filter((p) => p !== but && freeIn(claims, p, good) > 0)
      .map((p) => at(hull, p));
  const outside = (good: number): Spot[] => [
    ...near.filter((h) => legacy || materials.spare(h, good) > 0).flatMap((h) =>
      sources(h)
        .filter((p) => freeIn(claims, p, good) > 0)
        .map((p) => at(h, p)),
    ),
    ...(station !== null && (legacy
      ? freeAtDepot(state, corp, claims, station, good) > 0
      : !state.world.stations[station].colony && materials.depot(station, good) > 0) ? [{ station }] : []),
  ];
  // Only the next batch or the next magazine load may borrow. Local jobs
  // already cover their share and keep the normal two-batch buffer.
  const borrow = (part: Part, g: number, missing: number, local: number, score: number) => {
    if (legacy) return;
    let n = missing - local;
    if (missing > 0 && local > 0 && inPieces(plan)) {
      const goals = serviceOf(hull, part);
      const accessible = sources(hull).reduce((sum, p) =>
        sum + (p !== part && gets(hull, p, goals) ? freeIn(claims, p, g) : 0), 0);
      n = missing - Math.min(local, accessible);
    }
    if (n <= 0 || !still || (!near.length && station === null) || part.leaving) return;
    const from = outside(g);
    if (!from.length) return;
    for (let i = 0; i * CARRY < n; i++)
      list.push({
        key: `x${part.id}.${g}.${i}`, task: 'supply', good: g, n: Math.min(CARRY, n - i * CARRY),
        from: null, sources: from, to: at(hull, part), score: score + RANK[part.priority] - i * 50, urgent: part,
      });
  };

  // Let match compare the whole trip for every source. Stable order favours
  // a battery only on a tie. Claims are checked again after each assignment.
  const oldEnergy = batteryFirst.has(state);
  const packets = (list: Part[]) => list.filter((p) =>
    canDrawPacket(state, p) && p.energy - (claims.packetsOut.get(p.id) ?? 0) >= PACKET);
  const charged = packets(plan.batteries),
    full = packets(plan.reactors);
  const energy = { sources: [...charged, ...full].map((p) => at(hull, p)), ...(oldEnergy && charged.length ? { first: charged.length } : {}) };
  let direct = 0;
  const breathing = plan.airs.length > 0 && peopleOn(state, hull).length > 0;
  for (const part of plan.powered) {
    if (!working(part)) continue;
    if (part.fab && part.fab.good === null) continue;
    const { store, use } = defOf(part).energy!;
    let level = part.energy + (claims.packetsIn.get(part.id) ?? 0);
    const wants = Math.floor((store - level) / PACKET);
    if (wants <= 0) continue;
    const idle = (!!defOf(part).thrust && !hull.route.length) || (!!defOf(part).weapon && !fight);
    // A big thruster would run dry in the time that the usual number takes.
    const together = Math.max(TOGETHER, Math.ceil((use * TRIP) / PACKET));
    for (let i = 0; i < Math.min(together, wants); i++) {
      const share = level / store;
      let score = 420 + 380 * (1 - share) + RANK[part.priority] - (idle ? 150 : 0);
      if (part.type === 'command' && share < 0.5) score += 1500;
      // Without power there is no air for those aboard.
      if (breathing && defOf(part).air) score += 1200;
      if (defOf(part).thrust && hull.route.length && share < 0.6) score += 500;
      // A single unopposed engine cannot turn the ship without its wheel.
      // Prioritise one packet before the flight controls go dark. Air and
      // command still have first call on the bots.
      if (defOf(part).gyro && hull.route.length && share < 0.5) score += 900;
      if (defOf(part).shield ? shields : fight && defOf(part).weapon) score += 700;
      list.push({
        key: `e${part.id}.${i}`,
        task: 'energy',
        score,
        good: null,
        n: PACKET,
        from: null,
        to: at(hull, part),
        ...energy,
        ...(share < LOW ? { urgent: part } : {}),
      });
      level += PACKET;
      direct++;
    }
  }
  // Battery rooms get what the reactors have left once every module can have its packets, and never from each other.
  const count = (list: Part[]) =>
    list.reduce((n, p) => n + Math.floor((p.energy - (claims.packetsOut.get(p.id) ?? 0)) / PACKET), 0);
  // A distant battery no longer guarantees that a direct job will skip the reactor.
  let spare = count(full) - (oldEnergy ? Math.max(0, direct - count(charged)) : direct);
  for (const part of plan.batteries) {
    if (!working(part) || (!oldEnergy && part.leaving)) continue;
    const most = energyRoom(part);
    let level = part.energy + (claims.packetsIn.get(part.id) ?? 0);
    for (let i = 0; i < TOGETHER && level + PACKET <= most && spare > 0; i++, spare--) {
      list.push({
        key: `b${part.id}.${i}`,
        task: 'energy',
        score: 200 + 150 * (1 - level / most) + RANK[part.priority],
        good: null,
        n: PACKET,
        from: null,
        to: at(hull, part),
        sources: full.map((r) => at(hull, r)),
        refill: true,
      });
      level += PACKET;
    }
  }

  // What the ghosts of this hull still wait for stays out of the machines, except out of
  // those that work towards a ghost themselves.
  const { reserve } = planned(state, hull, pool, held);
  for (const part of plan.fabs) {
    const good = part.fab!.good;
    // Finished goods, and ingredients it no longer uses.
    for (let g = 0; g < KINDS; g++) {
      const n = freeIn(claims, part, g);
      if (!n) continue;
      const batch = good === null ? null : BATCHES[good]!;
      // Wait for a full load while more is coming.
      if (g === good && n < CARRY && part.fab!.left) continue;
      const room = storeFrom(hull, claims, g, part);
      if (!room) continue;
      const crowded = batch && g === good && total(part.output!) + batch.output > BATCHES_KEPT * batch.output;
      for (let i = 0; i * CARRY < n; i++)
        list.push({
          key: `o${part.id}.${g}.${i}`,
          task: 'store',
          score: 420 + RANK[part.priority] + (crowded ? 200 : 0) - i * 40,
          good: g,
          n: Math.min(CARRY, n - i * CARRY),
          from: at(hull, part),
          to: at(hull, room.part),
          ...(crowded && !i ? { urgent: part } : {}),
        });
    }
    const share = shares.get(part);
    if (!share || part.fab!.gives) continue;
    const batch = BATCHES[good!]!;
    const starved = !hasInputs(part);
    const collect = (near.length || station !== null) && underLimit(state, hull, part) && hasSpace(part);
    for (let g = 0; g < KINDS; g++) {
      if (!batch.inputs[g]) continue;
      const loaded = part.input![g] + (claims.into.get(part.id)?.[g] ?? 0);
      const want = share[g];
      if (collect) borrow(part, g, batchShort(part, claims, g), Math.min(want, Math.max(0, pool[g] - promised[g])), 590);
      // Half a load is only worth the walk when the next batch needs it.
      if (want <= 0 || (loaded >= batch.inputs[g] && want < Math.min(CARRY, batch.inputs[g]))) continue;
      const from = aboard(g, part);
      if (!from.length) continue;
      for (let i = 0; i * CARRY < want; i++)
        list.push({
          key: `s${part.id}.${g}.${i}`,
          task: 'supply',
          score: 430 + RANK[part.priority] + (starved && loaded < batch.inputs[g] ? 160 : 0) - i * 50,
          good: g,
          n: Math.min(CARRY, want - i * CARRY),
          from: null,
          to: at(hull, part),
          sources: from,
          ...(starved && loaded + i * CARRY < batch.inputs[g] ? { urgent: part } : {}),
        });
    }
  }
  for (const part of [...plan.guns, ...plan.interceptors]) {
    const bin = defOf(part).weapon!.bin;
    if (!bin || !working(part)) continue;
    const loaded = part.input![STEEL] + (claims.into.get(part.id)?.[STEEL] ?? 0);
    const spare = pool[STEEL] - (fight ? 0 : reserve[STEEL]);
    const want = Math.min(bin - loaded, spare);
    if (fight) borrow(part, STEEL, Math.min(bin, CARRY) - loaded, Math.max(0, want), 1230);
    if (want <= 0 || (bin - loaded < CARRY && loaded > 0)) continue;
    const from = aboard(STEEL, part);
    for (let i = 0; i * CARRY < want && from.length; i++)
      list.push({
        key: `s${part.id}.${STEEL}.${i}`,
        task: 'supply',
        score: 380 + RANK[part.priority] + (loaded + i * CARRY < CARRY ? 150 : 0) + (fight ? 700 : 0) - i * 50,
        good: STEEL,
        n: Math.min(CARRY, want - i * CARRY),
        from: null,
        to: at(hull, part),
        sources: from,
        ...(fight && loaded + i * CARRY < CARRY ? { urgent: part } : {}),
      });
  }

  // What rooms for people and greenhouses use, and what greenhouses have grown.
  const guests = plan.airs.length + plan.services.length > 0 && inhabited(state, hull);
  for (const part of [...plan.airs, ...plan.services, ...plan.farms]) {
    const bins = BINS[part.type];
    if (!bins || !working(part)) continue;
    const air = defOf(part).air;
    // Whoever is aboard dies within a minute without air, so only a dead helm comes before that, whatever its priority.
    const score = air && guests ? 1300 : defOf(part).farm ? 500 : guests ? 620 : 410;
    for (let g = 0; g < KINDS; g++) {
      if (!bins[g]) continue;
      const loaded = part.input![g] + (claims.into.get(part.id)?.[g] ?? 0);
      // One walk for more than half of it, and not one for every meal.
      if (loaded * 2 > bins[g]) continue;
      const from = aboard(g, part);
      if (!from.length) continue;
      const empty = !part.input![g];
      for (let i = 0; i * CARRY < bins[g] - loaded; i++)
        list.push({
          key: `s${part.id}.${g}.${i}`,
          task: 'supply',
          score: score + (air && guests ? (loaded + i ? 0 : 600) : RANK[part.priority] + (loaded + i ? 0 : 160)) - i * 50,
          good: g,
          n: Math.min(CARRY, bins[g] - loaded - i * CARRY),
          from: null,
          to: at(hull, part),
          sources: from,
          ...(empty && !i && (guests || defOf(part).farm) ? { urgent: part } : {}),
        });
    }
  }
  for (const part of plan.farms) {
    const shelf = SHELF[part.type];
    for (let g = 0; shelf && g < KINDS; g++) {
      const n = freeIn(claims, part, g);
      const room = n && storeFrom(hull, claims, g, part);
      if (!room) continue;
      // It grows nothing more once the shelf is full. Before that it can wait for a bot that has nothing better to do.
      const full = part.output![g] >= shelf[g];
      list.push({
        key: `o${part.id}.${g}.0`,
        task: 'store',
        score: (full ? 560 : 300) + RANK[part.priority],
        good: g,
        n: Math.min(CARRY, n),
        from: at(hull, part),
        to: at(hull, room.part),
        ...(full ? { urgent: part } : {}),
      });
    }
  }

  // Goods a storage room no longer takes, and everything in one that is damaged beyond use.
  for (const part of plan.stores) {
    if (!part.allow) continue;
    for (let g = 0; g < KINDS; g++) {
      const n = accepts(part, g) ? 0 : freeIn(claims, part, g);
      if (!n) continue;
      const room = storeFrom(hull, claims, g, part, part);
      if (!room) continue;
      for (let i = 0; i * CARRY < Math.min(n, room.room, CARRY * 4); i++)
        list.push({
          key: `m${part.id}.${g}.${i}`,
          task: 'sort',
          score: 260 - i * 30,
          good: g,
          n: Math.min(CARRY, n - i * CARRY, room.room - i * CARRY),
          from: at(hull, part),
          to: at(hull, room.part),
        });
    }
  }

  // Loose goods
  const loose: { pile: Pile; left: number }[] = [];
  const salvage = !replaying42(state) && !hull.foundation && hull.ghosts.some(g => !g.lost);
  // A mining mission explicitly requests just this ore. Do not switch on
  // general salvage or bypass the ordinary path, reservation and slot checks.
  const mission = hull.automation?.jobs.find(j => j.active && !j.paused && j.plan.kind === 'mine' &&
    (j.movement?.leg === 'mine' || j.movement?.gathering));
  const ore = mission?.plan.kind === 'mine' ? indexOf[mission.plan.ore] : undefined;
  if ((hull.collect || salvage || ore !== undefined) && still && portsOf(hull, state).length) {
    const rooms = new Map<number, ReturnType<typeof bestStore>>();
    for (const pile of state.piles) {
      const x = pile.x - hull.x,
        y = pile.y - hull.y;
      const reach = BOT_RANGE + plan.radius;
      if (Math.abs(x) > reach || Math.abs(y) > reach) continue;
      const left = pile.n - (claims.piles.get(pile.id) ?? 0);
      if (left <= 0) continue;
      const gap = lockGap(hull, pile, state);
      if (gap > BOT_RANGE) continue;
      loose.push({ pile, left });
      if (!hull.collect && pile.good !== ore) continue;
      if (!rooms.has(pile.good)) rooms.set(pile.good, bestStore(hull, claims, pile.good, carriedIn(hull, undefined, 'bot', state)));
      const room = rooms.get(pile.good);
      if (!room) continue;
      for (let i = 0; i * CARRY < Math.min(left, CARRY * 4); i++)
        list.push({
          key: `p${pile.id}.${i}`,
          task: 'collect',
          score: 400 - (gap / CELL) * 4 - i * 20,
          good: pile.good,
          n: Math.min(CARRY, left - i * CARRY),
          from: { pile: pile.id },
          to: at(hull, room.part),
        });
    }
  }

  // Repairs
  for (const part of hull.parts) {
    const max = defOf(part).integrity;
    if (part.hp >= max || part.leaving) continue;
    if ((claims.menders.get(part.id) ?? 0) >= 3) continue;
    const gone = lacks(state, part);
    const score =
      470 + RANK[part.priority] + (steerable(hull) ? 0 : part.type === 'command' ? 1500 : 0) + (sound(part) ? 0 : 120);
    for (let g = 0; g < KINDS; g++) {
      const want = gone[g] - (claims.repairs.get(part.id)?.[g] ?? 0);
      if (want <= 0) continue;
      const from = aboard(g);
      if (!from.length) from.push(...outside(g));
      if (from.length)
        list.push({
          key: `r${part.id}.${g}`,
          task: 'repair',
          score,
          good: g,
          n: Math.min(CARRY, want),
          from: null,
          to: at(hull, part),
          sources: from,
        });
    }
    // Work alone helps as far as the material in it goes.
    if (part.hp < strengthOf(state, part))
      list.push({ key: `r${part.id}`, task: 'repair', score, good: null, n: 0, from: null, to: at(hull, part) });
  }

  // A new crew can take over the routes it can actually reach. Keep the builder
  // fetching from its own depot or suppliers beyond the new airlock's range.
  const sites = [hull, ...near].filter((h) => h.ghosts.length && together(hull, h));
  const order = buildAllocations(materials);
  if (order) {
    for (const { ghost, site, rank, loads } of order.stages.values()) {
      let serial = 0;
      for (const { lot, good, n, home } of loads) {
        if (home !== hull) continue;
        for (let i = 0; i < 4 && i * CARRY < n; i++) {
          list.push({
            key: `g${ghost.id}.${good}.${serial++}`, task: 'build', good,
            n: Math.min(CARRY, n - i * CARRY), from: null, sources: [lot.from],
            to: { hull: site.id, ghost: ghost.id },
            score: 450 + RANK[ghost.priority] - Math.min(120, (rank - 1) * 30) - i * 15 + (site.parts.length ? 0 : 60),
          });
        }
      }
    }
  } else if (sites.length) {
    /** What may be fetched from outside a site. The core of a new ship may also take what is held for it. */
    const freeOf = new Map(near.map((h) => [h.id, freeAboard(h, claims)]));
    const spare = (key: Place, free: number, g: number, core: boolean) => Math.max(0, free - (core ? 0 : (saved.get(key)?.[g] ?? 0)));
    const inHull = (h: Hull, g: number, core: boolean) => legacy
      ? spare(h.id, h === hull ? pool[g] : freeOf.get(h.id)![g], g, core)
      : materials.spare(h, g, core);
    for (const site of sites) {
      const core = site.foundation;
      const local = site !== hull && corp.bots.some((b) => b.home === site.id) && open(site, state);
      const depot = station !== null && (!local || stationBy(state, site) !== station) ? station : null;
      const inDepot = (g: number) =>
        depot === null ? 0 : legacy
          ? spare(atStation(depot), freeAtDepot(state, corp, claims, depot, g), g, core)
          : state.world.stations[depot].colony ? 0 : materials.depot(depot, g, core);
      const direct = local ? neighbours(state, site).filter((h) => together(h, site)) : [];
      const others = [hull, ...near].filter((h) => h !== site && together(h, site) && together(h, hull) && !direct.includes(h));
      if (local && depot === null && !others.length) continue;
      const here = site === hull ? pool : freeOf.get(site.id)!;
      // What lies free on board already counts and needs no carrying, unless the module was shot away.
      const stock = here.map((n, g) => spare(site.id, n, g, core));
      const reach = stock.map((_, g) => others.reduce((n, h) => n + inHull(h, g, core), inDepot(g)));
      let begun = 0;
      // Piles have no owner. Prefer reachable local salvage over a remote
      // withdrawal, without counting it as stored cargo or launch capital.
      const available = (ghost: Ghost, want: Bag) => salvage && site === hull && !ghost.lost && loose.length &&
        waitsFor(hull, ghost) === 'materials'
        ? loose.filter(l => l.left && want[l.pile.good] && salvageRoute(hull, ghost, l.pile, state)) : [];
      const bring = (ghost: Ghost, want: Bag, piles: typeof loose) => {
        want.forEach((n, g) => {
          if (n <= 0) return;
          const from: Spot[] = ghost.lost && site === hull ? aboard(g) : [];
          const nearby = piles.filter(l => l.pile.good === g);
          for (const { pile } of nearby) from.push({ pile: pile.id });
          let first = from.length;
          // In a ship in pieces, what is aboard may lie where nobody gets to it.
          if (!first || nearby.length || inPieces(planOf(hull))) {
            for (const h of ghost.lost ? [site, ...others] : others)
              if ((h !== hull || !first) && (!legacy && h === site ? here[g] : inHull(h, g, core))) from.push(...sources(h).filter((p) => freeIn(claims, p, g) > 0).map((p) => at(h, p)));
            if (depot !== null && inDepot(g)) from.push({ station: depot });
          }
          first ||= from.length;
          // Loose goods come last. A ship in pieces may have no room for them that anybody gets to, but they can close the gap.
          if (ghost.lost && site === hull && hull.collect) from.push(...loose.filter((l) => l.pile.good === g).map((l) => ({ pile: l.pile.id })));
          if (!from.length) return;
          for (let i = 0; i < 4 && i * CARRY < n; i++)
            list.push({
              key: `g${ghost.id}.${g}.${i}`,
              task: 'build',
              score: Math.max(nearby.length ? 405 : -Infinity, 450 + RANK[ghost.priority] - begun * 30 - i * 15 + (site.parts.length ? 0 : 60)),
              good: g,
              n: Math.min(CARRY, n - i * CARRY),
              from: null,
              to: { hull: site.id, ghost: ghost.id },
              sources: from,
              ...(first && first < from.length ? { first } : {}),
            });
        });
        begun++;
      };
      // Bots finish one room after the other, from what stands outwards. A room that cannot be finished with what is
      // in reach waits, and gets something only when no other one can be finished either.
      let waits: { ghost: Ghost; want: Bag } | null = null;
      for (const ghost of queueOf(site)) {
        if (begun >= 4) break;
        const coming = claims.into.get(ghost.id);
        const all = wanting(state, ghost).map((n, g) => Math.max(0, n - (coming?.[g] ?? 0)));
        if (!total(all)) continue;
        const has = all.map((n, g) => (ghost.lost ? 0 : Math.min(n, stock[g])));
        const want = all.map((n, g) => n - has[g]);
        const piles = available(ghost, want);
        const more = (g: number) => reach[g] + (ghost.lost ? here[g] : 0) +
          piles.reduce((sum, l) => sum + (l.pile.good === g ? l.left : 0), 0);
        if (want.some((n, g) => n > more(g))) {
          waits ??= { ghost, want };
          continue;
        }
        has.forEach((n, g) => (stock[g] -= n));
        if (total(want)) bring(ghost, want, piles);
        // Only a forecast for later rooms. Actual jobs reserve both the
        // pile and the destination via claim(), including partial loads.
        want.forEach((n, g) => {
          for (const l of piles) {
            if (!n) break;
            if (l.pile.good !== g) continue;
            const take = Math.min(n, l.left);
            l.left -= take;
            n -= take;
          }
          reach[g] -= n;
        });
      }
      if (!begun && waits) bring(waits.ghost, waits.want, available(waits.ghost, waits.want));
    }
  }

  // Both crews read the same transfer. The next hull's claims already
  // include every bot dispatched by the first, regardless of its home.
  for (const transfer of corp.transfers) {
    const { from, to, id, left } = transfer;
    if (hull.id !== from && hull.id !== to) continue;
    if (staffedDepot(state, corp, transfer.station)) continue;
    const pair = from !== 'depot' && to !== 'depot' && !replaying52();
    if (replaying52() && [from, to].find(end => end !== 'depot' && corp.bots.some(b => b.home === end)) !== hull.id) continue;
    const source = from === 'depot' ? null : hullOf(state, from);
    const target = to === 'depot' ? null : hullOf(state, to);
    if (pair && (!source || !target || !together(source, target))) continue;
    const other = source === hull ? target : source;
    const there = transfer.station ?? null;
    const colony = transfer.deal ? colonyAt(state, there) : null;
    if (other ? !near.includes(other) : station === null || station !== there) continue;
    const going = claims.fetching.get(id);
    const trips = pair ? crewOf(state, hull).length : 6;
    for (let g = 0; g < KINDS; g++) {
      const want = left[g] - (going?.[g] ?? 0);
      if (want <= 0) continue;
      const deal = colony ? dealLeft(state, colony, corp, claims, transfer, g) : null;
      if (deal === 0) continue;
      const stores = source ? sources(source).filter(p =>
        forJob(claims, p, g, id) > 0 && (!pair || (!p.leaving && sound(p)))) : [];
      const linked = (s: Part, p: Part) => !p.leaving && transferPath(source!, target!, s, p, state);
      const room = pair ? bestStore(target!, claims, g, p => stores.some(s => linked(s, p))) : null;
      const from: Spot[] = source
        ? stores.filter(p => !pair || (room && linked(p, room.part))).map(p => at(source, p))
        : there !== null && (transfer.pickup || (deal ?? freeAtDepot(state, corp, claims, there, g)) > 0)
          ? [{ station: there }]
          : [];
      if (!from.length) continue;
      const reserved = claims.loads?.get(id);
      const part = transfer.pickup && target ? planOf(target).stores.find((p) => reserved?.get(p.id)?.[g]) : null;
      const receiving = pair ? room : transfer.pickup ? (part ? { part, room: reserved!.get(part.id)![g] } : null)
        : target ? bestStore(target, claims, g, carriedIn(target, undefined, 'bot', state)) : null;
      const space = transfer.unload ? want : Math.min(target ? (receiving?.room ?? 0) : (deal ?? freeSpaceAt(state, corp, claims)), deal ?? Infinity);
      if (space <= 0) continue;
      for (let i = 0; i < trips && i * CARRY < Math.min(want, space); i++)
        list.push({
          key: `t${id}.${g}.${i}`,
          task: 'transfer',
          score: 440 - Math.min(i, 5) * 10,
          good: g,
          n: Math.min(CARRY, want - i * CARRY),
          from: null,
          to: target ? at(target, receiving!.part) : { station: there! },
          sources: from,
          transfer: id,
        });
    }
  }
  return list;
}

/** Whether somebody who breathes lives on a hull, is on it or is on the way to it. */
const inhabited = ({ colony }: State, hull: Hull) =>
  !!colony?.people.list.some(({ at, berth }) => at.on !== 'dead' && (berth?.hull === hull.id || (at.on === 'hull' && at.hull === hull.id)));

/**
 * Goods set aside for the ghosts of a hull and for the core of a new ship beside it, and the goods
 * whose production helps to finish them. Machines that make one of those may use what is set aside.
 */
function planned(state: State, hull: Hull, pool: Bag, held?: Bag): { reserve: Bag; serves: boolean[] } {
  const reserve = bag();
  const serves = Array<boolean>(KINDS).fill(false);
  held?.forEach((n, g) => (reserve[g] += n));
  if (!hull.ghosts.length) return { reserve, serves };
  for (const ghost of hull.ghosts) wanting(state, ghost).forEach((n, g) => (reserve[g] += n));
  const need = [...reserve];
  for (let g = KINDS - 1; g >= 0; g--) {
    const batch = BATCHES[g];
    if (!batch || need[g] <= pool[g]) continue;
    serves[g] = true;
    const runs = Math.ceil((need[g] - pool[g]) / batch.output);
    batch.inputs.forEach((n, i) => (need[i] += n * runs));
  }
  return { reserve, serves };
}

export const freeSpaceAt = (state: State, corp: Corp, claims: Claims) => {
  const account = state.accounts[corp.seat];
  return account.capacity - storedBy(account) - account.incoming - claims.depotIn;
};
