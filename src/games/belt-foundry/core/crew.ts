import { CARRY, CELL, PACKET } from '../shared';
import { BATCHES, KINDS, bag, type Bag } from './bag';
import {
  bestStore,
  claim,
  claimsOf,
  freeIn,
  lacks,
  strengthOf,
  takeable,
  wanting,
  wantsInput,
  type Claims,
} from './claims';
import { record } from './events';
import { FAR, postSpot, slotSpot } from './floor';
import { defOf, energyRoom, hullOf, partOf, planOf, sound } from './hull';
import { SAFETY, isFree, signOf } from './looks';
import { cellUnder, find, goTo, halt, restSpot, timeTo, waysIn, worldOf } from './moves';
import { hasInputs } from './industry';
import { needsOf, type Need } from './needs';
import { drop } from './rocks';
import { AGEING, BATCHES_KEPT, BORED, HANDLE, LINGER, MENDED_AT_ONCE, MENDING, PATIENCE } from './rules';
import { crewOf, staffScore, vital } from './staff';
import { accepts, put, roomFor, stackOf, take } from './store';
import type { Act, Bot, Corp, Hull, Job, Part, Spot, State, Transfer } from './state';
import { notify } from './notices';

/**
 * Bots walk, carry and work. A bot that is done with its job gets the next one
 * in the same tick, and one that rests is called as soon as there is work.
 */
export function runCrew(state: State) {
  for (const corp of state.corps) {
    for (const bot of corp.bots) if (bot.due <= state.tick) act(state, corp, bot);
    for (const hull of state.hulls) if (hull.owner === corp.seat) look(state, corp, hull);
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

function act(state: State, corp: Corp, bot: Bot) {
  const { job } = bot;
  if (!job) {
    rest(state, corp, bot);
    return;
  }
  if (job.step === 'toSource') {
    const from = job.from!;
    if (!sourceHas(state, corp, job)) return quit(state, bot);
    const went = goTo(state, bot, from, fetchSpot(state, bot, job));
    if (went === 'stuck') return quit(state, bot);
    if (went === 'there') {
      job.step = 'loading';
      bot.due = state.tick + HANDLE;
      bot.act = { do: 'pickUp', good: job.good, n: job.n, at: from, start: state.tick, end: bot.due };
    }
    return;
  }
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
    const went = goTo(state, bot, job.to, targetSpot(state, bot, job));
    if (went === 'stuck') return reroute(state, corp, bot);
    if (went === 'there') {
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
  if (!from || from === 'depot' || !('part' in from) || !from.part?.store || inside(bot, from.hull, from.part))
    return null;
  return slotSpot(from.part, stackOf(from.part, job.good!, true));
}
function targetSpot(state: State, bot: Bot, job: Job) {
  const to = find(state, job.to);
  if (!to || to === 'depot' || !('part' in to) || !to.part) return null;
  if (job.task === 'operate') return postSpot(to.part, job.post!);
  if (!to.part.store || job.good === null || inside(bot, to.hull, to.part)) return null;
  return slotSpot(to.part, stackOf(to.part, job.good, false));
}
const inside = (bot: Bot, hull: Hull, part: Part) =>
  bot.at.on === 'hull' && bot.at.hull === hull.id && planOf(hull).at.get(cellUnder(bot.at)) === part;

function sourceHas(state: State, corp: Corp, job: Job): boolean {
  const from = find(state, job.from!);
  if (!from) return false;
  if (job.task === 'energy') return from !== 'depot' && 'part' in from && !!from.part && from.part.energy >= PACKET;
  if (from === 'depot') {
    const { stock, held } = state.accounts[corp.seat];
    return stock[job.good!] > held[job.good!];
  }
  if ('pile' in from) return from.pile.n > 0;
  return !!from.part && takeable(from.part, job.good!) > 0;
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
  if (from === 'depot') {
    const { stock, held } = state.accounts[corp.seat];
    n = Math.min(n, stock[good] - held[good]);
    stock[good] -= n;
  } else if ('pile' in from) {
    n = Math.min(n, from.pile.n);
    from.pile.n -= n;
    if (!from.pile.n) state.piles = state.piles.filter((p) => p !== from.pile);
  } else n = takeFrom(from.part!, good, n);
  if (n <= 0) return false;
  if (transfer) transfer.left[good] -= n;
  bot.good = good;
  bot.n = n;
  job.n = n;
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
  if (to === 'depot') return true;
  if ('pile' in to) return false;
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
/** Units of an ingredient, or of steel, that still go into a part's bin. */
export function inputRoom(part: Part, good: number): number {
  const { weapon } = defOf(part);
  const most = weapon ? (weapon.bin ?? 0) : BATCHES[part.fab?.good ?? -1]!.inputs[good] * BATCHES_KEPT;
  return Math.max(0, most - (part.input?.[good] ?? 0));
}

function deliver(state: State, corp: Corp, bot: Bot, job: Job) {
  if (!wanted(state, bot, job)) return;
  const to = find(state, job.to)!;
  const transfer = corp.transfers.find((t) => t.id === job.transfer);
  const give = (n: number) => {
    bot.n -= n;
    if (!bot.n) bot.good = null;
    if (transfer) transfer.moved += n;
  };
  if (to === 'depot') {
    const account = state.accounts[corp.seat];
    let room = account.capacity - account.incoming;
    for (let g = 0; g < KINDS; g++) room -= account.stock[g];
    const n = Math.max(0, Math.min(bot.n, room));
    account.stock[job.good!] += n;
    give(n);
    if (bot.n) notify(state, corp.seat, { code: 'depotFull', urgent: false }, 600);
    return;
  }
  if ('pile' in to) return;
  if (to.ghost) {
    const n = Math.min(bot.n, wanting(state, to.ghost)[job.good!]);
    to.ghost.made[job.good!] += n;
    give(n);
    return;
  }
  const { part } = to;
  if (job.task === 'energy') {
    const n = Math.min(bot.packet, energyRoom(part) - part.energy);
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
  if (!to || to === 'depot' || !('part' in to) || !to.part) return;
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
  if (!to || to === 'depot' || !('part' in to) || !to.part) return;
  const { part, hull } = to;
  const before = sound(part);
  const more = mendable(state, part);
  part.hp += more;
  if (more && part.hp >= defOf(part).integrity) record(state, 'repaired', hull, part);
  if (before !== sound(part)) hull.revision++;
}

// --- When a plan does not work out ---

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
  const here = bot.at.on === 'hull' ? hullOf(state, bot.at.hull) : undefined;
  const places = [here, hullOf(state, bot.home)].filter((h, i, all): h is Hull => !!h && all.indexOf(h) === i);
  const claims = claimsOf(corp);
  // A transfer that failed is still to be done.
  const transfer = corp.transfers.find((t) => t.id === old?.transfer);
  if (transfer && bot.n) transfer.left[bot.good!] += bot.n;
  if (bot.packet) {
    for (const hull of places) {
      const plan = planOf(hull);
      const goals = [...plan.powered, ...plan.batteries, ...plan.reactors].filter((p) => {
        const room = energyRoom(p) - p.energy - (claims.packetsIn.get(p.id) ?? 0);
        return room >= PACKET && timeTo(state, bot.at, spotOf(hull, p)) < FAR;
      });
      const [goal] = goals;
      if (!goal) continue;
      bot.job = { task: 'energy', good: null, n: PACKET, from: null, to: spotOf(hull, goal), step: 'toTarget' };
      return;
    }
    state.ledger.energyLost += bot.packet;
    bot.packet = 0;
    return;
  }
  for (const hull of places) {
    const room = bestStore(hull, claims, bot.good!);
    if (!room || timeTo(state, bot.at, spotOf(hull, room.part)) >= FAR) continue;
    bot.job = {
      task: 'store',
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
const spotOf = (hull: Hull, part: Part): Spot => ({ hull: hull.id, part: part.id });
/** What a bot holds floats out beside the ship it is on. */
export function letGo(state: State, bot: Bot) {
  if (bot.packet) state.ledger.energyLost += bot.packet;
  bot.packet = 0;
  if (!bot.n) return;
  const at = worldOf(state, bot);
  let out = at;
  if (bot.at.on === 'hull') {
    const hull = hullOf(state, bot.at.hull);
    const door = hull && waysIn(hull)[0];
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

export function assign(state: State, corp: Corp, hull: Hull, crew: Bot[]) {
  const idle = crew.filter(isFree);
  const claims = claimsOf(corp);
  const prefix = hull.id + ':';
  const since = (key: string) => corp.waits[prefix + key];
  const needs = needsOf(state, corp, hull, claims);
  const waited = needs.filter((n) => !n.sources || n.sources.length).filter((n) => state.tick - (since(n.key) ?? state.tick) >= PATIENCE);
  staffPosts(state, hull, crew, idle, claims, needs.length, waited.filter((n) => n.urgent));
  if (!idle.length) {
    // Nobody is free. What is missing still counts how long it has been waiting.
    const open = new Set(needs.map((n) => prefix + n.key));
    for (const key of Object.keys(corp.waits)) if (key.startsWith(prefix) && !open.has(key)) delete corp.waits[key];
    for (const key of open) corp.waits[key] ??= state.tick;
    return;
  }
  for (const need of needs) {
    const from = since(need.key);
    if (from !== undefined) need.score += Math.min(AGEING.most, ((state.tick - from) / 10) * AGEING.each);
  }
  // Filling a battery room never gets ahead of a module that is about to run dry, however long it waits.
  const dry = Math.min(...needs.filter((n) => n.task === 'energy' && n.urgent && n.sources!.length).map((n) => n.score));
  for (const need of needs) if (need.refill) need.score = Math.min(need.score, dry - 1);
  needs.sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1));
  const open = new Set<string>();
  for (const need of needs) {
    if (idle.length) {
      const found = match(state, corp, need, idle, claims);
      if (found) {
        const { bot, from } = found;
        idle.splice(idle.indexOf(bot), 1);
        begin(state, bot, {
          task: need.task,
          good: need.good,
          n: need.n,
          from,
          to: need.to,
          step: from ? 'toSource' : 'toTarget',
          ...(need.transfer === undefined ? {} : { transfer: need.transfer }),
        });
        claim(claims, bot);
        continue;
      }
    }
    open.add(prefix + need.key);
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
): { bot: Bot; from: Spot | null } | null {
  const quickest = (spot: Spot): { bot: Bot; time: number } | null => {
    let best: Bot | null = null,
      least = FAR;
    for (const bot of idle) {
      const time = timeTo(state, bot.at, spot);
      if (time < least) {
        least = time;
        best = bot;
      }
    }
    return best && { bot: best, time: least };
  };
  // An earlier job of this same look may have taken the last of it, or the last space.
  if (need.good !== null && need.to !== 'depot' && 'part' in need.to && fillsStore(need)) {
    const to = find(state, need.to);
    if (!to || to === 'depot' || !('part' in to) || !to.part?.store) return null;
    const room = roomFor(to.part, need.good, claims.into.get(to.part.id) ?? none);
    if (room <= 0) return null;
    need.n = Math.min(need.n, room);
  }
  if (need.from) {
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
    least = Infinity;
  for (const [i, from] of need.sources.entries()) {
    // One of the sources that come first will do. The others are for when none of those can be used.
    if (best && i === need.first) break;
    const n = need.good === null ? PACKET : freeAt(state, corp, claims, from, need.good);
    if (n <= 0) continue;
    if (need.good === null && energyFree(state, claims, from) < PACKET) continue;
    const found = quickest(from);
    if (!found) continue;
    const across = between(state, from, need.to);
    if (across >= FAR) continue;
    // Several trips for a few units each are worse than one longer walk.
    const time = found.time + across + (need.good !== null && n < need.n ? 60 : 0);
    if (time < least) {
      least = time;
      best = { bot: found.bot, from, n };
    }
  }
  if (!best) return null;
  if (need.good !== null) need.n = Math.min(need.n, best.n);
  return best;
}
const none: Bag = bag();
const fillsStore = ({ task }: Need) =>
  task === 'store' || task === 'collect' || task === 'sort' || task === 'transfer';
function freeAt(state: State, corp: Corp, claims: Claims, spot: Spot, good: number): number {
  const at = find(state, spot);
  if (!at) return 0;
  if (at === 'depot') {
    const { stock, held } = state.accounts[corp.seat];
    return stock[good] - held[good] - claims.depotOut[good];
  }
  if ('pile' in at) return at.pile.n - (claims.piles.get(at.pile.id) ?? 0);
  return at.part ? freeIn(claims, at.part, good) : 0;
}
function energyFree(state: State, claims: Claims, spot: Spot): number {
  const at = find(state, spot);
  if (!at || at === 'depot' || !('part' in at) || !at.part) return 0;
  return at.part.energy - (claims.packetsOut.get(at.part.id) ?? 0);
}
/** Rough time to carry something from one spot to another. */
function between(state: State, from: Spot, to: Spot): number {
  const at = find(state, from);
  if (!at) return FAR;
  if (at === 'depot') return timeTo(state, { on: 'depot' }, to);
  if ('pile' in at || !at.part) return 0;
  // Goods and energy only ever come from rooms and machines, which all have floor.
  return timeTo(
    state,
    { on: 'hull', hull: at.hull.id, path: [[at.part.x + 0.5, at.part.y + 0.5]], start: state.tick },
    to,
  );
}

/**
 * Fills the posts that matter most and frees bots whose post has nothing to do. Nobody is kept back for
 * carrying. When there are not enough bots, a room that works comes with what it urgently waits for, so
 * the room that matters least gives its operators up for that.
 */
function staffPosts(state: State, hull: Hull, crew: Bot[], idle: Bot[], claims: Claims, open: number, urgent: Need[]) {
  const wants: { part: Part; score: number }[] = [];
  for (const part of planOf(hull).posts) {
    const score = staffScore(state, hull, part);
    if (score !== null) wants.push({ part, score });
  }
  const MODE = process.env.MODE ?? 'p3';
  wants.sort((a, b) => b.score - a.score || a.part.id - b.part.id);
  const kept = new Set<number>();
  if (MODE === 'old') {
    const most = crew.length - Math.max(2, Math.floor(crew.length * 0.35));
    let used = 0;
    for (const { part } of wants) {
      const posts = defOf(part).posts!.length;
      if (used + posts > most && !vital(part)) continue;
      used += posts;
      kept.add(part.id);
    }
  } else if (MODE === 'p3') {
    let left = idle.length + crew.filter((b) => b.job?.task === 'operate').length;
    left -= urgent.filter((n) => !defOf(n.urgent!).posts).length;
    const still = ({ part }: { part: Part }) => !!part.fab && !part.fab.left && state.tick - (part.busy - LINGER) >= BORED;
    const busy = wants.filter((w) => !still(w));
    for (const { part } of [...busy, ...wants.filter(still)]) {
      const posts = defOf(part).posts!.length;
      if (posts > (still({ part }) ? left - open : left) && !vital(part)) continue;
      left -= posts;
      kept.add(part.id);
      left -= urgent.filter((n) => n.urgent === part).length;
    }
  } else {
    // Machines in the middle of a batch keep their operators. Others get some only while nothing urgent waits.
    let left = idle.length + crew.filter((b) => b.job?.task === 'operate').length;
    left -= urgent.filter((n) => !defOf(n.urgent!).posts).length;
    const mine = (part: Part) => (claims.posts.get(part.id) ?? []).some((b) => b.job?.task === 'operate');
    const runs = ({ part }: { part: Part }) => !part.fab || (part.fab.left > 0 && mine(part));
    const ready = ({ part }: { part: Part }) => !!part.fab && (part.fab.left > 0 || hasInputs(part));
    const first = wants.filter(runs), next = wants.filter((w) => !runs(w) && ready(w)), rest = wants.filter((w) => !runs(w) && !ready(w));
    const waits = urgent.filter((n) => n.urgent!.fab).length;
    for (const w of [...first, ...next, ...rest]) {
      const { part } = w;
      const posts = defOf(part).posts!.length;
      const spare = runs(w) ? left : MODE === 'n1' ? (ready(w) ? left : left - open) : ready(w) ? left - waits : left - open;
      if (posts > spare && !vital(part)) continue;
      left -= posts;
      kept.add(part.id);
      if (!part.fab) left -= urgent.filter((n) => n.urgent === part).length;
    }
  }
  for (const bot of crew) {
    const { job } = bot;
    if (job?.task !== 'operate') continue;
    const { to } = job;
    if (to !== 'depot' && 'part' in to && kept.has(to.part)) continue;
    bot.job = null;
    halt(state, bot);
    idle.push(bot);
  }
  for (const { part } of wants) {
    if (!kept.has(part.id)) continue;
    const taken = (claims.posts.get(part.id) ?? []).filter((b) => b.job?.task === 'operate').map((b) => b.job!.post);
    for (let post = 0; post < defOf(part).posts!.length; post++) {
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
    if (over(t) && t.moved) {
      const ship = [t.to, t.from].find((end) => end !== 'depot') as number | undefined;
      notify(state, corp.seat, { code: 'transferDone', urgent: false, ship, n: t.moved });
    }
  }
  corp.transfers = corp.transfers.filter((t) => !over(t) && !gone(t));
}
