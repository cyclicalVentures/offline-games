import { bringBack, dispatchDepots, linked } from './depot-crew';
import { finishLoad, replaying52 } from './transfer-history';
import { buildAllocations } from './build-order';
import { CARRY, CELL, PACKET, TICK_RATE, distance } from '../shared';
import { BATCHES, BINS, bag, type Bag } from './bag';
import {
  bestStore,
  claim,
  claimsFor,
  claimsOf,
  forJob,
  lacks,
  strengthOf,
  takeable,
  wanting,
  wantsInput,
  type Claims,
} from './claims';
import { observedHealth, record } from './events';
import { FAR, postSpot, slotSpot } from './floor';
import { defOf, energyRoom, hullOf, mostEnergy, partOf, planOf, sound } from './hull';
import { SAFETY, isFree, signOf } from './looks';
import { storedBy } from './market';
import { ACROSS, TOUCH, between, cellUnder, find, ghostAt, goTo, halt, restSpot, salvageRoute, timeTo, waysIn, worldOf } from './moves';
import { canStartBatch, hasInputs, hasSpace, underLimit } from './industry';
import { drillOrder } from './drill-attack';
import { connected, Materials, sharedTrip, stillFree, transferPath } from './materials';
import { canDrawPacket, freeSpaceAt, needsOf, type Need } from './needs';
import { releaseSale, sellDelivered } from './delivery';
import { delivered, returnParcels, takeParcels, useDepotParcels } from './parcels';
import { runPurchases } from './purchases';
import { drop } from './rocks';
import { AGEING, BATCHES_KEPT, HANDLE, MENDED_AT_ONCE, MENDING, NO_WAY, PATIENCE, RANK, TRIP } from './rules';
import { PRODUCTION, crewOf, fewest, inFight, staffScore, vital } from './staff';
import { accepts, put, roomFor, stackOf, take } from './store';
import { countIn } from './tally';
import { takeOver } from './claiming';
import { inLine, liftAt, lineSpot, queueUp } from './storing';
import { awayFrom, colonyAt, dealDone, dealLeft, tellDeal } from './colony/deals';
import { dealRoom, handOver, pickUp } from './colony/economy/deals';
import { replaying46, replaying68 } from './worksite';
import { replaying34, replaying42 } from './state';
import type { Act, Bot, Corp, Hull, Job, Part, Spot, State, Transfer } from './state';
import { notify } from './notices';

/**
 * Bots walk, carry and work. A bot that is done with its job gets the next one
 * in the same tick, and one that rests is called as soon as there is work.
 */
export function runCrew(state: State) {
  dispatchDepots(state);
  for (const corp of state.corps) {
    if (corp.purchases) runPurchases(state, corp);
    for (const bot of corp.bots) {
      const job = bot.job;
      if (job?.shared) {
        const home = hullOf(state, bot.home);
        if (!home || !connected(state, home, job.from!, job) || (!bot.n && !requested(state, job))) {
          halt(state, bot);
          const { due } = bot;
          delete bot.act;
          // Give up the promise immediately. Finish any physical step already
          // under way, then carry a collected load to a real storage slot.
          reroute(state, corp, bot);
          bot.due = due;
        }
      }
      if (bot.due <= state.tick) act(state, corp, bot);
    }
    if (corp.transfers.length) sellDelivered(state, corp);
    // Give the crew already at the goods first pick. A short transfer
    // shouldn't wait for a round trip just because the receiver was built first.
    let senders: Set<number> | undefined;
    if (!replaying52()) for (const t of corp.transfers) {
      if (t.from !== 'depot' && t.to !== 'depot') (senders ??= new Set()).add(t.from);
    }
    if (senders) for (const h of state.hulls) if (h.owner === corp.seat && senders.has(h.id)) look(state, corp, h);
    for (const h of state.hulls) if (h.owner === corp.seat && !senders?.has(h.id)) look(state, corp, h);
    if (state.tick % 10 === 0) finishTransfers(state, corp);
  }
}

/** Hands out jobs on a hull if anything has changed since the last time, and now and then anyway. */
function look(state: State, corp: Corp, hull: Hull) {
  const crew = crewOf(state, hull);
  if (!crew.length) return;
  if ((state.tick + hull.id) % SAFETY && hull.seen === signOf(state, corp, hull, crew)) return;
  const before = crew.map((bot) => bot.job);
  assign(state, corp, hull, crew);
  crew.forEach((bot, i) => {
    if (bot.job && bot.job !== before[i] && bot.due <= state.tick) act(state, corp, bot);
  });
  hull.seen = signOf(state, corp, hull, crew);
}

// --- What a bot does when its present step is over ---

/** A cancelled transfer can still have a load in hand, with no transfer id. */
function shipTrip(job: Job) {
  return job.task === 'transfer' && job.from && 'part' in job.from && 'part' in job.to && !replaying52()
    ? { from: job.from, to: job.to } : null;
}

/** Recheck both floors before taking anything or starting another leg.
 * A carrier already through the receiving door can finish a local delivery. */
function continueHaul(state: State, corp: Corp, bot: Bot, job: Job, trip: NonNullable<ReturnType<typeof shipTrip>>) {
  const { from, to } = trip;
  const transfer = corp.transfers.find(t => t.id === job.transfer);
  if (transfer && (transfer.from !== from.hull || transfer.to !== to.hull)) return false;
  const target = hullOf(state, to.hull);
  const room = target && partOf(target, to.part);
  if (!target || target.owner !== corp.seat || !room || room.leaving || !wanted(state, bot, job)) return false;
  const aboard = bot.at.on === 'hull' && bot.at.hull === target.id;
  // A refit or breakup can interrupt the last handling step. Arrive again
  // with the same load, even if the room still has its original id.
  if (job.step === 'working' && (!aboard || !inside(bot, target, room))) {
    delete bot.act;
    job.step = 'toTarget';
  }
  if (bot.n && aboard) return true;
  const source = hullOf(state, from.hull);
  const part = source && partOf(source, from.part);
  if (!source || (bot.home !== source.id && bot.home !== target.id)) return false;
  if (!bot.n) {
    if (!transfer || !part || part.leaving || !sound(part)) return false;
    if (job.step === 'loading' && !inside(bot, source, part)) return false;
  }
  return transferPath(source, target, bot.n ? undefined : part, room, state);
}

function act(state: State, corp: Corp, bot: Bot) {
  const { job } = bot;
  if (!job) {
    rest(state, corp, bot);
    return;
  }
  if (bot.depot !== undefined && !linked(state, corp, bot, job)) {
    delete bot.act;
    return bot.n ? reroute(state, corp, bot) : quit(state, bot);
  }
  const peer = shipTrip(job);
  if (peer && !continueHaul(state, corp, bot, job, peer)) {
    delete bot.act;
    return bot.n ? reroute(state, corp, bot) : quit(state, bot);
  }
  const salvage = job.task === 'build' && job.from && 'pile' in job.from && !replaying42(state);
  const site = salvage ? find(state, job.to) : null;
  const direct = site && 'ghost' in site && site.ghost && !site.ghost.lost;
  if (salvage && !site && !bot.n) {
    delete bot.act;
    return quit(state, bot);
  }
  if (direct && !bot.n) {
    // An order, the airlock or the pile may disappear during a walk or
    // even during pickup. Leave uncollected units in the world.
    const source = find(state, job.from!);
    if (!source || !('pile' in source) || !salvageRoute(site.hull, site.ghost, source.pile, state) || !requested(state, job)) {
      delete bot.act;
      return quit(state, bot);
    }
  }
  if (job.step === 'toSource') {
    const from = job.from!;
    if (!sourceHas(state, corp, job)) return quit(state, bot);
    const checked = job.transfer !== undefined && corp.transfers.some((t) => t.id === job.transfer && t.parcels);
    const went = goTo(state, bot, from, fetchSpot(state, bot, job), bot.depot !== undefined || !!peer || checked || !!direct || (job.shared && job.task !== 'build'));
    if (went === 'stuck') return quit(state, bot);
    const shelves = went === 'there' && liftAt(state, from);
    if (shelves) {
      if (job.task === 'energy' || !queueUp(state, corp, bot, from, shelves, true)) return quit(state, bot);
      job.step = 'loading';
      return;
    }
    if (went === 'there') {
      job.step = 'loading';
      bot.due = state.tick + HANDLE;
      bot.act = { do: 'pickUp', good: job.good, n: job.n, at: from, start: state.tick, end: bot.due };
    }
    return;
  }
  if ((job.step === 'loading' || job.step === 'working') && inLine(state, corp, bot)) return;
  if (job.step === 'loading') {
    if (!load(state, corp, bot, job)) {
      // Somebody else took the last of it.
      delete bot.act;
      return quit(state, bot);
    }
    if (bot.act) bot.act.n = bot.packet || bot.n;
    job.step = 'toTarget';
  }
  if (job.step === 'toTarget') {
    if (!wanted(state, bot, job)) return reroute(state, corp, bot);
    const went = goTo(state, bot, job.to, targetSpot(state, bot, job), (bot.depot !== undefined && 'part' in job.to) || !!peer || !!direct || (job.shared && job.task !== 'build'));
    if (went === 'stuck') {
      if (!mayOpen(state, bot, job)) return reroute(state, corp, bot);
      job.noWay ??= state.tick;
      bot.due = state.tick + NO_WAY.again;
      return;
    }
    const shelves = went === 'there' && job.good !== null && job.task !== 'repair' && liftAt(state, job.to);
    if (shelves) {
      if (queueUp(state, corp, bot, job.to, shelves, false)) {
        delete job.noWay;
        job.step = 'working';
        return;
      }
      // The lift stands still. What it holds goes somewhere else if that lasts.
      job.noWay ??= state.tick;
      if (state.tick - job.noWay >= NO_WAY.most) return reroute(state, corp, bot);
      bot.due = state.tick + NO_WAY.again;
      return;
    }
    delete job.noWay;
    if (went === 'there' && job.task === 'claim') {
      const to = find(state, job.to);
      bot.job = null;
      if (to && 'rock' in to) takeOver(state, corp, bot, to.rock);
      return;
    }
    if (went === 'there') {
      // An outside installer must stay within reach through the last tick of work.
      if (replaying46() || job.task !== 'build' || bot.at.on !== 'space') delete job.shared;
      job.step = 'working';
      bot.due = state.tick + (job.task === 'operate' ? 20 : HANDLE);
      const act = (what: Act['do'], n: number) =>
        (bot.act = { do: what, good: job.good, n, at: job.to, start: state.tick, end: what === 'operate' ? null : bot.due });
      if (job.task === 'repair') {
        const had = bot.n;
        mend(state, bot, job);
        act('repair', had - bot.n);
      } else if (job.task === 'operate') act('operate', 0);
      else act('putDown', bot.packet || bot.n);
    }
    return;
  }
  // Working
  if (job.task === 'operate') {
    // Its post may have moved. Then it walks after it.
    if (goTo(state, bot, job.to, targetSpot(state, bot, job)) === 'there') bot.due = state.tick + 20;
    else if (find(state, job.to)) job.step = 'toTarget';
    else quit(state, bot);
    return;
  }
  // The four ticks of work are long enough for a coasting site to
  // move beyond arm's reach. Close the remaining gap with the same load.
  if (!replaying46() && job.task === 'build' && bot.at.on === 'space') {
    const target = find(state, job.to);
    if (target && 'ghost' in target && target.ghost) {
      const site = ghostAt(target.hull, target.ghost);
      if (distance(bot.at.x, bot.at.y, site.x, site.y) > TOUCH) {
        delete bot.act;
        job.step = 'toTarget';
        return;
      }
    }
  }
  if (job.task === 'repair') heal(state, job);
  else {
    const had = bot.packet || bot.n;
    deliver(state, corp, bot, job);
    if (bot.act) bot.act.n = had - (bot.packet || bot.n);
  }
  reroute(state, corp, bot);
}

/** Where aboard a bot stands to take something. Anywhere in the room will do once it is there. */
function fetchSpot(state: State, bot: Bot, job: Job) {
  const from = find(state, job.from!);
  if (!from || !('part' in from) || !from.part?.store || inside(bot, from.hull, from.part))
    return null;
  if (defOf(from.part).storage!.lift) return lineSpot(state, state.corps[from.hull.owner], from, bot);
  return slotSpot(from.part, stackOf(from.part, job.good!, true));
}
function targetSpot(state: State, bot: Bot, job: Job) {
  const to = find(state, job.to);
  if (!to || !('part' in to) || !to.part) return null;
  if (job.task === 'operate') return postSpot(to.part, job.post!);
  if (!to.part.store || job.good === null || inside(bot, to.hull, to.part)) return null;
  if (defOf(to.part).storage!.lift && job.task !== 'repair') return lineSpot(state, state.corps[to.hull.owner], to, bot);
  return slotSpot(to.part, stackOf(to.part, job.good, false));
}
const inside = (bot: Bot, hull: Hull, part: Part) =>
  bot.at.on === 'hull' && bot.at.hull === hull.id && planOf(hull).at.get(cellUnder(bot.at)) === part;

function requested(state: State, job: Job) {
  const target = find(state, job.to);
  if (!target || !('hull' in target)) return false;
  const g = job.good!;
  if (target.ghost) return wanting(state, target.ghost)[g] > 0;
  const { part, hull } = target;
  if (job.task === 'repair') return lacks(state, part)[g] > 0;
  if (!wantsInput(part, g)) return false;
  if (part.fab) return !part.fab.queue?.paused && !part.fab.work?.paused && underLimit(state, hull, part) &&
    part.input![g] < BATCHES[part.fab.good!]!.inputs[g];
  return inFight(state, hull) && inputRoom(part, g) > 0;
}

function sourceHas(state: State, corp: Corp, job: Job): boolean {
  const from = find(state, job.from!);
  if (!from) return false;
  if (job.task === 'energy') return 'part' in from && !!from.part && canDrawPacket(state, from.part);
  if ('station' in from) {
    const colony = colonyAt(state, from.station);
    if (colony) {
      const transfer = corp.transfers.find((t) => t.id === job.transfer);
      return !!transfer && dealRoom(state, colony, corp.seat, transfer, job.good!) > 0;
    }
    const { stock, held } = state.accounts[corp.seat];
    return stock[from.station][job.good!] > held[from.station][job.good!];
  }
  if ('pile' in from) return from.pile.n > 0;
  return 'hull' in from && !!from.part && takeable(from.part, job.good!) > 0;
}
/** Takes what is there, up to what the job is about. */
function load(state: State, corp: Corp, bot: Bot, job: Job): boolean {
  if (!sourceHas(state, corp, job)) return false;
  const from = find(state, job.from!)!;
  if (job.task === 'energy') {
    (from as { part: Part }).part.energy -= PACKET;
    bot.packet = PACKET;
    return true;
  }
  const good = job.good!;
  const transfer = corp.transfers.find((t) => t.id === job.transfer);
  if (job.transfer !== undefined) {
    if (!transfer) return false;
    job.n = Math.min(job.n, transfer.left[good]);
  }
  let n = Math.min(job.n, CARRY);
  if (job.shared) {
    const home = hullOf(state, bot.home);
    if (!home) return false;
    n = Math.min(n, stillFree(state, corp, home, job));
    if (!n) return false;
  }
  const colony = 'station' in from ? colonyAt(state, from.station) : null;
  if (colony) n = transfer ? pickUp(state, colony, corp.seat, transfer, good, n) : 0;
  else if ('station' in from) {
    const { stock, held } = state.accounts[corp.seat];
    n = Math.min(n, stock[from.station][good] - held[from.station][good]);
    if (n <= 0) return false;
    if (transfer?.parcels) {
      const lots = takeParcels(transfer.parcels, n);
      if (lots.length) job.parcels = lots;
    } else if (!transfer?.pickup) {
      const lots = useDepotParcels(corp, from.station, good, n);
      if (job.task === 'transfer' && lots.length) job.parcels = lots;
    }
    stock[from.station][good] -= n;
    state.ledger.stations[from.station].taken[good] += n;
  } else if ('pile' in from) {
    n = Math.min(n, from.pile.n);
    from.pile.n -= n;
    countIn(corp, 'gathered', good, n);
    if (!from.pile.n) state.piles = state.piles.filter((p) => p !== from.pile);
  } else if ('hull' in from && from.hull.owner === corp.seat) n = takeFrom(from.part!, good, n);
  else return false;
  if (n <= 0) return false;
  if (transfer) transfer.left[good] -= n;
  bot.good = good;
  bot.n = n;
  job.n = n;
  if (colony && transfer) {
    // It is paid for. Wherever the bot takes it from here, nobody has to buy it again.
    transfer.moved += n;
    delete job.transfer;
    dealDone(state, corp, transfer, good);
  }
  return true;
}
/** Takes goods out of a part, finished ones first. */
export function takeFrom(part: Part, good: number, n: number): number {
  if (part.store) return take(part, good, n);
  const first = Math.min(n, part.output?.[good] ?? 0);
  if (first) part.output![good] -= first;
  const second = part.input && !wantsInput(part, good) ? Math.min(n - first, part.input[good]) : 0;
  if (second) part.input![good] -= second;
  return first + second;
}

/** Whether what a bot brings is still of use where it is going. */
function wanted(state: State, bot: Bot, job: Job): boolean {
  const to = find(state, job.to);
  if (!to) return false;
  if ('station' in to) return true;
  if ('pile' in to) return false;
  if ('rock' in to) return true;
  if (to.ghost) return wanting(state, to.ghost)[job.good!] > 0;
  const { part } = to;
  switch (job.task) {
    case 'operate':
      return true;
    case 'energy':
      return true;
    case 'repair':
      return bot.n ? lacks(state, part)[job.good!] > 0 : part.hp < strengthOf(state, part);
    case 'supply':
      return wantsInput(part, job.good!) && inputRoom(part, job.good!) > 0;
    default:
      return !!part.store && sound(part) && accepts(part, job.good!) && roomFor(part, job.good!) > 0;
  }
}
/** Units of an ingredient, of steel or of what people use that still go into a part's bin. */
export function inputRoom(part: Part, good: number): number {
  const { weapon } = defOf(part);
  const most = weapon ? (weapon.bin ?? 0) : BINS[part.type] ? BINS[part.type]![good] : BATCHES[part.fab?.good ?? -1]!.inputs[good] * BATCHES_KEPT;
  return Math.max(0, most - (part.input?.[good] ?? 0));
}

function deliver(state: State, corp: Corp, bot: Bot, job: Job) {
  if (!wanted(state, bot, job)) return;
  const to = find(state, job.to)!;
  const transfer = corp.transfers.find((t) => t.id === job.transfer);
  const give = (n: number) => {
    if (job.returning) {
      if (job.parcels) returnParcels(corp, takeParcels(job.parcels, n));
      // Paid lots become available through their purchase again. A
      // manual request instead regains the same undelivered quantity.
      if (transfer && !transfer.parcels) transfer.left[job.good!] += n;
    } else if (job.parcels) delivered(corp, job.parcels, n);
    bot.n -= n;
    if (!bot.n) bot.good = null;
    if (transfer && !job.returning) transfer.moved += n;
  };
  if ('station' in to) {
    const colony = colonyAt(state, to.station);
    if (colony) {
      // The bot takes home what was not sold, and everything when the order was cancelled on the way.
      if (!transfer) return;
      give(handOver(state, colony, corp.seat, transfer, job.good!, bot.n));
      if (!bot.n) {
        delete job.transfer;
        dealDone(state, corp, transfer, job.good!);
      }
      return;
    }
    const account = state.accounts[corp.seat];
    const n = Math.max(0, Math.min(bot.n, account.capacity - account.incoming - storedBy(account)));
    account.stock[to.station][job.good!] += n;
    if (transfer?.sale) account.held[to.station][job.good!] += n;
    state.ledger.stations[to.station].brought[job.good!] += n;
    give(n);
    if (bot.n) notify(state, corp.seat, { code: 'depotFull', urgent: false }, 600);
    return;
  }
  if (!('hull' in to)) return;
  if (to.ghost) {
    const n = Math.min(bot.n, wanting(state, to.ghost)[job.good!]);
    to.ghost.made[job.good!] += n;
    give(n);
    return;
  }
  const { part } = to;
  if (job.task === 'energy') {
    const room = (bot.packet > PACKET ? mostEnergy(part) : energyRoom(part)) - part.energy;
    const n = Math.max(0, Math.min(bot.packet, room));
    part.energy += n;
    state.ledger.energyLost += bot.packet - n;
    bot.packet = 0;
    return;
  }
  if (job.task === 'supply') {
    const n = Math.min(bot.n, inputRoom(part, job.good!));
    part.input![job.good!] += n;
    give(n);
    return;
  }
  give(put(part, job.good!, bot.n));
}

// --- Repairs ---

/** Hands over the material, then works for as long as that takes. */
function mend(state: State, bot: Bot, job: Job) {
  const to = find(state, job.to);
  if (!to || !('part' in to) || !to.part) return;
  if (job.good !== null && bot.n) {
    const n = Math.min(bot.n, lacks(state, to.part)[job.good]);
    to.part.made[job.good] += n;
    bot.n -= n;
    if (!bot.n) bot.good = null;
  }
  bot.due = state.tick + Math.max(20, mendable(state, to.part) * MENDING);
}
/** What one bot adds before it looks for the next thing to do. */
const mendable = (state: State, part: Part) => Math.max(0, Math.min(MENDED_AT_ONCE, strengthOf(state, part) - part.hp));
export function heal(state: State, job: Job) {
  const to = find(state, job.to);
  if (!to || !('part' in to) || !to.part) return;
  const { part, hull } = to;
  const before = sound(part);
  const more = mendable(state, part);
  part.hp += more;
  if (more) observedHealth(state,hull,part,part.hp - more,hull);
  if (more && part.hp >= defOf(part).integrity) record(state, 'repaired', hull, part);
  if (before !== sound(part)) hull.revision++;
}

// --- When a plan does not work out ---

/**
 * Whether a way that is missing now may still come. Rooms are not always finished in the order in which they hang
 * together, so a corridor can stand for a moment before the one that joins it to the ship. Nobody waits in a fight.
 */
function mayOpen(state: State, bot: Bot, job: Job): boolean {
  if (!bot.n && !bot.packet) return false;
  if (job.noWay !== undefined && state.tick - job.noWay >= NO_WAY.most) return false;
  const ids = [bot.at.on === 'hull' ? bot.at.hull : null, 'hull' in job.to ? job.to.hull : null];
  const ships = ids.flatMap((id) => (id === null ? [] : (hullOf(state, id) ?? [])));
  const home = hullOf(state, bot.home);
  if ([...ships, ...(home ? [home] : [])].some((hull) => inFight(state, hull))) return false;
  return ships.some((hull) => hull.ghosts.length);
}

/** Nothing in its hands: it is free again at once. */
function quit(state: State, bot: Bot) {
  bot.job = null;
  if (bot.n || bot.packet) return;
  bot.due = state.tick + 1;
}
/** Ends a job. What the bot still holds goes to some other place that has a use for it, or floats free. */
export function reroute(state: State, corp: Corp, bot: Bot) {
  const old = bot.job;
  bot.job = null;
  bot.due = state.tick;
  if (!bot.n && !bot.packet) return;
  if (bot.depot !== undefined && bot.n && old) {
    // Unload cargo still has its original destination. A pickup with
    // nowhere to go must physically return before releasing its claim.
    if ('station' in old.to) bot.job = { ...old, step: 'toTarget' };
    else bringBack(bot, old);
    return;
  }
  const here = bot.at.on === 'hull' ? hullOf(state, bot.at.hull) : undefined;
  const claims = claimsFor(state, corp);
  const trip = old && shipTrip(old);
  // A different bin aboard the recipient counts toward this delivery.
  // Otherwise undo the debit once and stow at the source, never at the
  // helper's home (which would deliver a second, uncounted load).
  const transfer = corp.transfers.find(t => t.id === old?.transfer);
  if (trip && bot.n && here?.id === trip.to.hull && here.owner === corp.seat &&
      (!transfer || (transfer.from === trip.from.hull && transfer.to === here.id))) {
    const room = bestStore(here, claims, bot.good!, p =>
      p.id !== trip.to.part && !p.leaving && roomFor(p, bot.good!, claims.into.get(p.id)) >= bot.n &&
      timeTo(state, bot.at, spotOf(here, p)) < FAR);
    if (room) {
      bot.job = { ...old, n: bot.n, to: spotOf(here, room.part), step: 'toTarget' };
      return;
    }
  }
  const options = trip ? [hullOf(state, trip.from.hull)] : [here, hullOf(state, bot.home)];
  const places = options.filter((h, i, all): h is Hull => h?.owner === corp.seat && all.indexOf(h) === i);
  // A manual pickup already left the depot. Reroute that load without requesting a second copy.
  if (transfer && !transfer.pickup && bot.n) transfer.left[bot.good!] += bot.n;
  if (bot.packet) {
    for (const hull of places) {
      const plan = planOf(hull);
      const open = [...plan.powered, ...plan.batteries, ...plan.reactors].filter(
        (p) => energyRoom(p) - p.energy - (claims.packetsIn.get(p.id) ?? 0) >= bot.packet,
      );
      const goal = nearest((most) => open.find((p) => timeTo(state, bot.at, spotOf(hull, p)) < most));
      if (!goal) continue;
      bot.job = { task: 'energy', good: null, n: bot.packet, from: null, to: spotOf(hull, goal), step: 'toTarget' };
      return;
    }
    state.ledger.energyLost += bot.packet;
    bot.packet = 0;
    return;
  }
  for (const hull of places) {
    const room = nearest((most) => bestStore(hull, claims, bot.good!, (part) =>
      (!trip || !here || here === hull || transferPath(here, hull, undefined, part, state)) &&
      timeTo(state, bot.at, spotOf(hull, part)) < most));
    if (!room) continue;
    bot.job = {
      task: 'store',
      ...(old?.parcels && { parcels: old.parcels }),
      good: bot.good,
      n: bot.n,
      from: null,
      to: spotOf(hull, room.part),
      step: 'toTarget',
    };
    return;
  }
  letGo(state, bot);
}
/** What there is without crossing a gap in the ship, and only then what there is across it. */
const nearest = <T>(find: (most: number) => T | null | undefined) => find(ACROSS) ?? find(FAR);
const spotOf = (hull: Hull, part: Part): Spot => ({ hull: hull.id, part: part.id });
/** What a bot holds floats out beside the ship it is on. */
export function letGo(state: State, bot: Bot) {
  if (bot.packet) state.ledger.energyLost += bot.packet;
  bot.packet = 0;
  if (!bot.n) return;
  // A lost carrier drops cargo, never a successful delivery. Its physical
  // load no longer holds a claim, so the shortfall remains on the request.
  if (bot.job && shipTrip(bot.job)) {
    const home = hullOf(state, bot.home);
    const transfer = home && state.corps[home.owner].transfers.find(x => x.id === bot.job!.transfer);
    if (transfer) transfer.left[bot.good!] += bot.n;
  }
  const at = worldOf(state, bot);
  let out = at;
  if (bot.at.on === 'hull') {
    const hull = hullOf(state, bot.at.hull);
    const door = hull && waysIn(hull, state)[0];
    if (door) out = door.at;
  }
  drop(state, bot.good!, bot.n, at, {
    x: out.x + ((bot.id % 5) - 2) * CELL,
    y: out.y + ((bot.id % 3) - 1) * CELL,
  });
  bot.good = null;
  bot.n = 0;
}

/** Off duty: home to its bunk, where it stays until there is something to do. */
function rest(state: State, corp: Corp, bot: Bot) {
  if (bot.n || bot.packet) {
    reroute(state, corp, bot);
    return;
  }
  if (bot.depot !== undefined) {
    if (goTo(state, bot, { station: bot.depot }) === 'stuck') bot.due = state.tick + NO_WAY.again;
    return;
  }
  const home = hullOf(state, bot.home);
  const bed = home && partOf(home, bot.bed);
  if (!home || !bed) {
    bot.due = state.tick + 20;
    return;
  }
  const went = goTo(state, bot, spotOf(home, bed), restSpot(bed, bot));
  if (went !== 'going') bot.due = state.tick + (went === 'there' ? 100 : 20);
}

// --- Who does what ---

// Only the saved journal runs under the old reservation rules.
const legacyReservations = new WeakSet<State>();
export function withCrew53<T>(state: State, play: () => T): T {
  if (legacyReservations.has(state)) return play();
  legacyReservations.add(state);
  try {
    return play();
  } finally {
    legacyReservations.delete(state);
  }
}

// Neutral factories run their own state in the same world. Include their
// crews in the old rules while the saved journal is replayed.
const legacyStaffing = new WeakSet<State['world']>();
export function withStaffing63<T>({ world }: State, play: () => T): T {
  if (legacyStaffing.has(world)) return play();
  legacyStaffing.add(world);
  try { return play(); } finally { legacyStaffing.delete(world); }
}

export function assign(state: State, corp: Corp, hull: Hull, crew: Bot[]) {
  const idle = crew.filter(isFree);
  const claims = claimsFor(state, corp);
  const prefix = hull.id + ':';
  const since = (key: string) => corp.waits[prefix + key];
  const materials = new Materials(state, corp, claims);
  const needs = needsOf(state, corp, hull, claims, materials);
  const old = legacyStaffing.has(state.world) || legacyReservations.has(state);
  if (old) {
    legacyPosts(state, corp, hull, crew, idle, claims, materials, needs, since);
  } else {
    // An accepted trip finishes. Only free bots and operators can change jobs.
    idle.push(...crew.filter(b => b.job?.task === 'operate'));
  }
  if (!idle.length) {
    // Nobody is free. What is missing still counts how long it has been waiting.
    const open = new Set(needs.map((n) => prefix + n.key));
    for (const key of Object.keys(corp.waits)) if (key.startsWith(prefix) && !open.has(key)) delete corp.waits[key];
    for (const key of open) corp.waits[key] ??= state.tick;
    return;
  }
  for (const need of needs) {
    const from = since(need.key);
    if (from === undefined) continue;
    const wait = state.tick - from;
    let age = (wait / TICK_RATE) * AGEING.each;
    if (!old && !need.refill && wait >= PATIENCE) {
      // A blocked room or a trip still waiting past the ageing cap can
      // displace even a minimum team. Otherwise promote it one priority
      // step, allowing a trip already in service time to finish.
      if (need.urgent || age > AGEING.most) need.score += PRODUCTION;
      else if (wait >= TRIP * TICK_RATE || !crew.some(b => b.job?.task === need.task)) age += RANK.high;
    }
    need.score += Math.min(AGEING.most, age);
  }
  // Filling a battery room never gets ahead of a module that is about to run dry, however long it waits.
  const dry = Math.min(...needs.filter((n) => n.task === 'energy' && n.urgent && n.sources!.length).map((n) => n.score));
  for (const need of needs) if (need.refill) need.score = Math.min(need.score, dry - 1);
  const work = old ? needs : [...needs, ...postWork(state, hull, claims)];
  work.sort(byPriority);
  const open = new Set<string>();
  for (const need of work) {
    if ('part' in need) {
      fillPost(state, hull, idle, need);
      continue;
    }
    if (idle.length) {
      const free = old ? idle : idle.filter(isFree);
      let found = free.length ? match(state, corp, need, free, claims, materials, hull) : null;
      if (!found && free.length < idle.length) found = match(state, corp, need, idle, claims, materials, hull);
      if (found) {
        const { bot, from } = found;
        idle.splice(idle.indexOf(bot), 1);
        if (bot.job) delete bot.act;
        begin(state, bot, {
          task: need.task,
          good: need.good,
          n: need.n,
          from,
          to: need.to,
          step: from ? 'toSource' : 'toTarget',
          ...(!replaying34(state) && from && sharedTrip(need, from) && { shared: true as const }),
          ...(need.transfer === undefined ? {} : { transfer: need.transfer }),
        });
        if (need.task === 'build' && from) buildAllocations(materials)?.assigned(from, need.good!, need.n);
        claim(claims, bot);
        continue;
      }
    }
    open.add(prefix + need.key);
  }
  for (const bot of idle) if (bot.job?.task === 'operate') {
    bot.job = null;
    delete bot.act;
    halt(state, bot);
  }
  for (const key of Object.keys(corp.waits)) if (key.startsWith(prefix) && !open.has(key)) delete corp.waits[key];
  for (const key of open) corp.waits[key] ??= state.tick;
}
export function begin(state: State, bot: Bot, job: Job) {
  bot.job = job;
  if (bot.at.on === 'hull') halt(state, bot);
}

/** The bot and the source that together get a need done soonest. */
function match(
  state: State,
  corp: Corp,
  need: Need,
  idle: Bot[],
  claims: Claims,
  materials: Materials,
  home: Hull,
): { bot: Bot; from: Spot | null } | null {
  const quickest = (spot: Spot): { bot: Bot; time: number } | null => {
    let best: Bot | null = null,
      least = FAR;
    for (const bot of idle) {
      // A visitor on a third ship must finish its walk home first.
      if (need.task === 'transfer' && !replaying52() && 'part' in spot && 'part' in need.to &&
          (bot.at.on !== 'hull' || (bot.at.hull !== spot.hull && bot.at.hull !== need.to.hull))) continue;
      const time = timeTo(state, bot.at, spot);
      if (time < least) {
        least = time;
        best = bot;
      }
    }
    return best && { bot: best, time: least };
  };
  // An earlier job of this same look may have taken the last of it, or the last space.
  if ('station' in need.to && !state.world.stations[need.to.station].colony && !claims.loads?.has(need.transfer!)) {
    need.n = Math.min(need.n, freeSpaceAt(state, corp, claims));
    if (need.n <= 0) return null;
  }
  if (need.good !== null && 'part' in need.to && fillsStore(need)) {
    const to = find(state, need.to);
    if (!to || !('part' in to) || !to.part?.store) return null;
    const load = need.transfer === undefined ? undefined : claims.loads?.get(need.transfer);
    const room = load ? load.get(to.part.id)?.[need.good] ?? 0 : roomFor(to.part, need.good, claims.into.get(to.part.id) ?? none);
    if (room <= 0) return null;
    need.n = Math.min(need.n, room);
  }
  const allocation = need.good === null ? undefined : buildAllocations(materials);
  const protectedStock = (from: Spot) => {
    if (!allocation || need.good === null || need.task === 'build' || need.task === 'transfer' || need.task === 'repair') return 0;
    if (need.task === 'supply' && 'part' in need.to) {
      const target = find(state, need.to);
      // Keep emergency ammunition and life support at their normal priorities.
      if (target && 'part' in target && target.part && !target.part.fab) return 0;
    }
    const held = allocation.held(from, need.good);
    if (held && need.task === 'store' && 'part' in from && 'part' in need.to &&
        from.hull === home.id && need.to.hull === home.id && !legacyReservations.has(state)) {
      const part = partOf(home, from.part), store = partOf(home, need.to.part);
      // Before rules 74 a full tray without a recipe kept its goods, and no job could give that machine one.
      const blocked = part?.fab && (replaying68() ? part.fab.good !== null && !hasSpace(part) :
        part.fab.good === null || !!home.construction || !hasSpace(part));
      if (part && blocked && store?.store) {
        // takeFrom moves finished goods first. Keep holds on any leftover
        // ingredients. freeAt already subtracts earlier carriers on this pass.
        const output = part.output![need.good];
        if (output) {
          const ingredients = takeable(part, need.good) - output;
          return Math.max(Math.min(ingredients, held), held - allocation.movableOutput(part, store, need.good));
        }
      }
    }
    return held;
  };
  if (need.from) {
    // The same goes for goods that two needs were after.
    if (need.good !== null) {
      need.n = Math.min(need.n, freeAt(state, corp, claims, need.from, need.good) - protectedStock(need.from));
      if (need.n <= 0) return null;
    }
    const found = quickest(need.from);
    if (!found) return null;
    if (timeTo(state, found.bot.at, need.to) >= FAR && need.task !== 'collect') return null;
    return { bot: found.bot, from: need.from };
  }
  if (!need.sources) {
    const found = quickest(need.to);
    return found && { bot: found.bot, from: null };
  }
  let best: { bot: Bot; from: Spot; n: number } | null = null,
    least = Infinity,
    gap = false;
  for (const [i, from] of need.sources.entries()) {
    // One of the sources that come first will do. The others are for when none of those can be used, or only
    // across a gap in the ship, while corridors lead to another one.
    if (best && i === need.first) {
      if (least < ACROSS) break;
      gap = true;
    }
    if (gap && !sameHull(from, need.to)) continue;
    const pickup = 'station' in from && need.transfer !== undefined && claims.loads?.has(need.transfer);
    let n = need.good === null ? PACKET : pickup ? need.n : freeAt(state, corp, claims, from, need.good, need.transfer);
    n -= protectedStock(from);
    if (!(allocation && need.task === 'build') && !replaying34(state) && n > 0 && need.good !== null && sharedTrip(need, from))
      n = Math.min(n, materials.available(home, from, need, need.good));
    if (n <= 0) continue;
    if (need.good === null && energyFree(state, claims, from) < PACKET) continue;
    const found = quickest(from);
    if (!found) continue;
    const across = between(state, from, need.to);
    if (across >= FAR) continue;
    // Several trips for a few units each are worse than one longer walk.
    const time = found.time + across + (need.good !== null && n < need.n ? 60 : 0);
    if (time < (gap ? Math.min(least, ACROSS) : least)) {
      least = time;
      best = { bot: found.bot, from, n };
    }
  }
  if (!best) return null;
  if (need.good !== null) need.n = Math.min(need.n, best.n);
  return best;
}
const none: Bag = bag();
const sameHull = (a: Spot, b: Spot) => 'hull' in a && 'hull' in b && a.hull === b.hull;
const fillsStore = ({ task }: Need) =>
  task === 'store' || task === 'collect' || task === 'sort' || task === 'transfer';
function freeAt(state: State, corp: Corp, claims: Claims, spot: Spot, good: number, transfer?: number): number {
  const at = find(state, spot);
  if (!at) return 0;
  if ('station' in at) {
    const colony = colonyAt(state, at.station);
    if (colony) return Math.max(0, ...corp.transfers.map((t) => (t.deal?.side === 'buy' ? dealLeft(state, colony, corp, claims, t, good) : 0)));
    const { stock, held } = state.accounts[corp.seat];
    return stock[at.station][good] - held[at.station][good] - (claims.depotOut.get(at.station)?.[good] ?? 0);
  }
  if ('pile' in at) return at.pile.n - (claims.piles.get(at.pile.id) ?? 0);
  return 'hull' in at && at.part ? forJob(claims, at.part, good, transfer) : 0;
}
function energyFree(state: State, claims: Claims, spot: Spot): number {
  const at = find(state, spot);
  if (!at || !('part' in at) || !at.part) return 0;
  return at.part.energy - (claims.packetsOut.get(at.part.id) ?? 0);
}

/** Useful hands right now. A drill needs its minimum team to clear its
 * backlog timer. Fabricators need a batch to run or the means to start one. */
function usefulPosts(state: State, hull: Hull, part: Part) {
  const def = defOf(part);
  if (def.energy && !part.energy && !vital(part)) return 0;
  if (part.fab) {
    if (state.tick < (part.fab.until ?? 0)) return 0;
    if (!part.fab.left && !canStartBatch(state, hull, part)) return 0;
  }
  if (def.drill) {
    if (!part.dig && !drillOrder(state, hull)) return 0;
    if (part.dig && part.timer) return fewest(part);
  }
  return def.posts!.length;
}

/** A minimum team competes as a unit. Additional posts compete individually. */
type Post = { part: Part; score: number; offset: number; size: number; filled: Set<number> };

function postWork(state: State, hull: Hull, claims: Claims): Post[] {
  const posts: Post[] = [];
  for (const part of planOf(hull).posts) {
    const base = staffScore(state, hull, part);
    if (base === null) continue;
    const minimum = fewest(part), useful = usefulPosts(state, hull, part);
    const assigned = claims.posts.get(part.id)?.length ?? 0;
    const filled = new Set<number>();
    const rank = RANK[part.priority];
    const offer = (offset: number, size: number, value: number) => {
      const n = offset + size;
      if (n > useful && n > assigned) return;
      // Retain a walk for one patience interval's worth of ageing.
      // Idle operators may linger between batches only if no work needs them.
      const keep = n <= assigned ? AGEING.each * PATIENCE / TICK_RATE : 0;
      const score = n <= useful ? value + keep : -Infinity;
      posts.push({ part, score, offset, size, filled });
    };
    offer(0, minimum, base);
    for (let i = minimum; i < Math.max(useful, assigned); ++i) {
      // Each extra hand contributes a smaller share. Cap its base at the
      // most a waiting trip can earn. Player priority still applies in full.
      offer(i, 1, rank + Math.min(AGEING.most, (base - rank) * minimum / (i + 1)));
    }
  }
  return posts;
}

function byPriority(a: Post | Need, b: Post | Need) {
  const essential = Number('part' in b && vital(b.part)) - Number('part' in a && vital(a.part));
  if (essential) return essential;
  if (a.score !== b.score) return b.score - a.score;
  if (!('part' in a)) return 'part' in b ? 1 : a.key < b.key ? -1 : 1;
  if (!('part' in b)) return -1;
  return RANK[b.part.priority] - RANK[a.part.priority] || a.offset - b.offset || a.part.id - b.part.id;
}

/** Hold the whole team only if they can get there. Retain existing posts
 * (including bots en route), then prefer idle hands to moving operators. */
function fillPost(state: State, hull: Hull, pool: Bot[], { part, score, size, offset, filled }: Post) {
  if (pool.length < size || filled.size !== offset) return;
  const to = spotOf(hull, part);
  const group: { bot: Bot; post?: number }[] = [];
  for (let i = 0; i < size; ++i) {
    let best: { bot: Bot; post?: number; rank: number; time: number } | undefined;
    for (const bot of pool) {
      if (group.some(m => m.bot === bot)) continue;
      const job = bot.job;
      const here = job?.task === 'operate' && 'part' in job.to && job.to.part === part.id;
      if (!here && score === -Infinity) continue;
      const rank = here ? (job.step === 'working' ? 0 : 1) : (job ? 3 : 2);
      if (best && rank > best.rank) continue;
      const time = timeTo(state, bot.at, to);
      if (time >= FAR || (best && rank === best.rank && time >= best.time)) continue;
      best = { bot, rank, time, post: here ? job.post : undefined };
    }
    if (!best) return;
    group.push(best);
  }
  for (const member of group) if (member.post !== undefined) filled.add(member.post);
  for (const { bot, post } of group) {
    pool.splice(pool.indexOf(bot), 1);
    if (post !== undefined) continue;
    let vacant = 0;
    while (filled.has(vacant)) ++vacant;
    filled.add(vacant);
    delete bot.act;
    begin(state, bot, { task: 'operate', good: null, n: 0, from: null, to, step: 'toTarget', post: vacant });
  }
}

// Legacy journal only. Keep the prior urgency calculation and crew order.
function legacyPosts(state: State, corp: Corp, hull: Hull, crew: Bot[], idle: Bot[], claims: Claims,
  materials: Materials, needs: Need[], since: (key: string) => number | undefined) {
  let candidates: Bot[] | undefined;
  const urgent = needs.filter((n) => {
    if (!n.urgent || n.sources?.length === 0 || state.tick - (since(n.key) ?? state.tick) < PATIENCE) return false;
    // A construction hold can leave an urgent factory trip with no legal
    // source. Probe only affected trips before withholding an operator.
    const { task, good, from, sources } = n;
    if (!n.urgent.fab || good === null || (task !== 'supply' && task !== 'store') || legacyReservations.has(state)) return true;
    const plan = buildAllocations(materials);
    if (!plan || !(from ? plan.held(from, good) : sources?.some(source => plan.held(source, good)))) return true;
    candidates ??= crew.filter(b => isFree(b) || b.job?.task === 'operate');
    // match can shrink a load. Do not change the request or claim it.
    return !!match(state, corp, { ...n }, candidates, claims, materials, hull);
  });
  legacyStaffPosts(state, hull, crew, idle, claims, needs.length, urgent);
}

/**
 * Fills the posts that matter most and frees bots whose post has nothing to do. Nobody is kept back for
 * carrying. When there are not enough bots, what rooms urgently wait for counts like a post. A machine
 * keeps its operators until its batch is done, and another one starts only when nothing urgent is left lying.
 * A drill gets its first bot like that. More of them go there only while nobody has any other use for them.
 */
function legacyStaffPosts(state: State, hull: Hull, crew: Bot[], idle: Bot[], claims: Claims, open: number, urgent: Need[]) {
  const wants: { part: Part; score: number }[] = [];
  for (const part of planOf(hull).posts) {
    const score = staffScore(state, hull, part);
    if (score !== null) wants.push({ part, score });
  }
  wants.sort((a, b) => b.score - a.score || a.part.id - b.part.id);
  const waitsFor = (part: Part) => urgent.filter((n) => n.urgent === part).length;
  const hasSomebody = (part: Part) => !!claims.posts.get(part.id)?.some((b) => b.job?.task === 'operate');
  /** Working, about to start, and standing still for want of something. */
  const turn = ({ part }: { part: Part }) =>
    !part.fab || (part.fab.left && hasSomebody(part)) ? 0 : part.fab.left || hasInputs(part) ? 1 : 2;
  const loads = [0, urgent.filter((n) => n.urgent!.fab).length, open];
  let left = idle.length + crew.filter((b) => b.job?.task === 'operate').length;
  left -= urgent.filter((n) => !defOf(n.urgent!).posts).length;
  /** Bots each part gets, by its number. */
  const kept = new Map<number, number>();
  for (const now of [0, 1, 2])
    for (const want of wants) {
      const { part } = want;
      if (turn(want) !== now) continue;
      const posts = fewest(part);
      if (posts > left - loads[now] && !vital(part)) continue;
      left -= posts;
      if (!part.fab) left -= waitsFor(part);
      kept.set(part.id, posts);
    }
  for (const { part } of wants) {
    const { posts, drill } = defOf(part);
    if (!drill || !kept.has(part.id)) continue;
    const more = Math.min(posts!.length - 1, Math.max(0, left - open));
    left -= more;
    kept.set(part.id, 1 + more);
  }
  const there = new Map<number, number>();
  for (const bot of crew.filter((b) => b.job?.task === 'operate').sort((a, b) => a.job!.post! - b.job!.post!)) {
    const { to } = bot.job!;
    if ('part' in to) {
      const n = there.get(to.part) ?? 0;
      if (n < (kept.get(to.part) ?? 0)) {
        there.set(to.part, n + 1);
        continue;
      }
    }
    bot.job = null;
    halt(state, bot);
    idle.push(bot);
  }
  for (const { part } of wants) {
    const wanted = kept.get(part.id) ?? 0;
    const taken = (claims.posts.get(part.id) ?? []).filter((b) => b.job?.task === 'operate').map((b) => b.job!.post);
    for (let post = 0; post < defOf(part).posts!.length; post++) {
      if (taken.length >= wanted) break;
      if (taken.includes(post)) continue;
      const to = spotOf(hull, part);
      let best: Bot | null = null,
        least = FAR;
      for (const bot of idle) {
        const time = timeTo(state, bot.at, to);
        if (time < least) {
          least = time;
          best = bot;
        }
      }
      if (!best) break;
      idle.splice(idle.indexOf(best), 1);
      taken.push(post);
      begin(state, best, { task: 'operate', good: null, n: 0, from: null, to, step: 'toTarget', post });
    }
  }
}

function finishTransfers(state: State, corp: Corp) {
  if (!corp.transfers.length) return;
  const { fetching, carried } = claimsOf(corp);
  const over = (t: Transfer) =>
    t.left.every((n) => !n) && !fetching.has(t.id) && !carried.has(t.id);
  const gone = (t: Transfer) => [t.from, t.to].some((end) => end !== 'depot' && !hullOf(state, end));
  for (const t of corp.transfers) {
    if (t.parcels && gone(t)) returnParcels(corp, t.parcels);
    if (t.sale) {
      if (gone(t)) releaseSale(state, corp, t);
      continue;
    }
    if (over(t) && t.moved) {
      if (t.manifest && !gone(t)) finishLoad(corp, t);
      const ship = [t.to, t.from].find((end) => end !== 'depot') as number | undefined;
      // A deal ends when its last load is paid for. Here the last load was lost on the way.
      if (t.deal) tellDeal(state, corp, t);
      else notify(state, corp.seat, { code: 'transferDone', urgent: false, ship, n: t.moved });
    }
  }
  // A deal that still waits ends with the visit, once the last bot is through with it.
  const ended = corp.transfers.filter((t) => t.deal && !gone(t) && !over(t) && !fetching.has(t.id) && !carried.has(t.id) && awayFrom(state, t));
  corp.transfers = corp.transfers.filter((t) => (t.sale || !over(t)) && !gone(t) && !ended.includes(t));
  for (const t of ended) if (t.moved) tellDeal(state, corp, t, t.left.findIndex((n) => n > 0));
}
