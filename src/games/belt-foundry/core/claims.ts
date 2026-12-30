import { BOT_RANGE, PACKET, bomOf } from '../shared';
import { BATCHES, BINS, KINDS, STEEL, bag, type Bag } from './bag';
import { defOf, hullOf, hullsOf, planOf, sound } from './hull';
import { carriedIn, depotGap, gets, hullsReach, walks } from './moves';
import type { Traveller } from './ports';
import { accepts, opens, roomFor, stored } from './store';
import type { Bot, Corp, Ghost, Hull, Part, State } from './state';

/** Everything the bots of one corporation have promised to do. Worked out from their jobs, never stored. */
export interface Claims {
  /** Units to be taken from a part, by part number. */
  out: Map<number, Bag>;
  /** Units on their way to a part or a ghost, still at the source or in hands. */
  into: Map<number, Bag>;
  /** The part of `into` that is in hands already. */
  hands: Map<number, Bag>;
  packetsOut: Map<number, number>;
  packetsIn: Map<number, number>;
  piles: Map<number, number>;
  /** By station. */
  depotOut: Map<number, Bag>;
  depotIn: number;
  /** Transfers with the colony. What goes there is sold, so it takes no room at the exchanges. */
  deals: Set<number>;
  /** Operators by part, on the way or there. */
  posts: Map<number, Bot[]>;
  menders: Map<number, number>;
  /** Replacement parts do not fill a store or a machine's ingredient bin. */
  repairs: Map<number, Bag>;
  /** Units of a transfer that bots are on their way to pick up, and units in their hands. */
  fetching: Map<number, Bag>;
  carried: Map<number, Bag>;
  /** Reserved before assignment, by transfer and storage room. Included in out or into. */
  loads?: Map<number, Map<number, Bag>>;
}
const more = (map: Map<number, Bag>, key: number, good: number, n: number) => {
  let sum = map.get(key);
  if (!sum) map.set(key, (sum = bag()));
  sum[good] += n;
};
const count = (map: Map<number, number>, key: number, n: number) => map.set(key, (map.get(key) ?? 0) + n);

export const noClaims = (): Claims => ({
  out: new Map(),
  into: new Map(),
  hands: new Map(),
  packetsOut: new Map(),
  packetsIn: new Map(),
  piles: new Map(),
  depotOut: new Map(),
  depotIn: 0,
  deals: new Set(),
  posts: new Map(),
  menders: new Map(),
  repairs: new Map(),
  fetching: new Map(),
  carried: new Map(),
});
export function claimsOf(corp: Corp): Claims {
  const claims = noClaims();
  // A paid lot only holds goods after landing. As soon as it goes onto
  // a transfer the transfer and carrier take over that same claim.
  for (const p of corp.purchases ?? []) if (p.ship !== null)
    for (const lot of p.parcels) if (lot.due === undefined) more(claims.depotOut, p.station, p.good, lot.qty);
  for (const { id, deal } of corp.transfers) if (deal) claims.deals.add(id);
  for (const bot of corp.bots) claim(claims, bot);
  for (const t of corp.transfers) {
    if (!t.unload && !t.pickup) continue;
    const fetching = claims.fetching.get(t.id);
    // Fetching and carried units already count through the jobs above.
    t.left.forEach((n, g) => {
      const waiting = n - (fetching?.[g] ?? 0);
      if (t.unload) claims.depotIn += waiting;
      else if (waiting) more(claims.depotOut, t.station!, g, waiting);
    });
  }
  return claims;
}
/** Rebuild promises from the actual stores after a save, refit or loss. Never create cargo to meet a shortfall. */
export function claimsFor(state: State, corp: Corp): Claims {
  const claims = claimsOf(corp);
  for (const t of corp.transfers) {
    if (t.pickup && t.to !== 'depot') {
      const hull = hullOf(state, t.to);
      if (hull) t.left.forEach((n, g) => {
        if (n) reserveUpTo(claims, hull, t.id, g, n - (claims.fetching.get(t.id)?.[g] ?? 0),
          t.parcels ? state.world.stations[t.station!] : undefined);
      });
      continue;
    }
    if (!t.unload || t.from === 'depot') continue;
    const loads = new Map<number, Bag>();
    (claims.loads ??= new Map()).set(t.id, loads);
    const hull = hullOf(state, t.from);
    if (!hull || hull.owner !== corp.seat) continue;
    const stores = unloadStores(hull);
    const fetching = claims.fetching.get(t.id);
    t.left.forEach((n, g) => {
      let left = n - (fetching?.[g] ?? 0);
      if (left <= 0) return;
      for (const part of stores) {
        const qty = Math.min(left, freeIn(claims, part, g));
        if (!qty) continue;
        more(loads, part.id, g, qty);
        more(claims.out, part.id, g, qty);
        left -= qty;
        if (!left) break;
      }
    });
  }
  return claims;
}

/** A depot bot needs an intact storage room with a usable path to an airlock. */
export function unloadStores(hull: Hull) {
  const reachable = carriedIn(hull);
  return planOf(hull).stores.filter((p) => !p.leaving && sound(p) && reachable(p));
}

/** Give a manual pickup only slots an incoming bot can use, in normal storage priority order. */
export function reserveRoom(claims: Claims, hull: Hull, id: number, g: number, n: number) {
  return reserveUpTo(claims, hull, id, g, n) === n;
}
export function reserveUpTo(claims: Claims, hull: Hull, id: number, g: number, n: number,
  depot?: State['world']['stations'][number]) {
  const wanted = n;
  const loads = new Map<number, Bag>();
  (claims.loads ??= new Map()).set(id, loads);
  const reachable = carriedIn(hull, depot);
  while (n > 0) {
    const next = bestStore(hull, claims, g, (p) => !p.leaving && reachable(p));
    if (!next) break;
    const amount = Math.min(n, next.room);
    more(loads, next.part.id, g, amount);
    more(claims.into, next.part.id, g, amount);
    n -= amount;
  }
  return wanted - n;
}

/** Ordinary transfers have no claim until a bot is assigned. Count their outstanding requests once when queueing more. */
export function queued(corp: Corp, claims: Claims, from: number | 'depot', station?: number): Bag {
  const waiting = bag();
  for (const t of corp.transfers) {
    if (t.unload || t.pickup || t.from !== from || (from === 'depot' && t.station !== station)) continue;
    const fetching = claims.fetching.get(t.id);
    t.left.forEach((n, g) => { waiting[g] += n - (fetching?.[g] ?? 0); });
  }
  return waiting;
}

export function claim(claims: Claims, bot: Bot) {
  const { job } = bot;
  if (!job) return;
  const { task, good, from, to } = job;
  const fetching = job.step === 'toSource' || job.step === 'loading';
  const target = 'station' in to || 'pile' in to || 'rock' in to ? null : 'part' in to ? to.part : to.ghost;
  if (task === 'operate') {
    const list = claims.posts.get(target!);
    if (list) list.push(bot);
    else claims.posts.set(target!, [bot]);
    return;
  }
  if (task === 'energy') {
    if (fetching && from && 'part' in from) count(claims.packetsOut, from.part, PACKET);
    if (target !== null) count(claims.packetsIn, target, bot.packet || PACKET);
    return;
  }
  if (task === 'repair' && target !== null) count(claims.menders, target, 1);
  if (good === null) return;
  const n = fetching ? job.n : bot.n;
  if (!n) return;
  // Keep room to return a loaded outbound depot bot if the ship departs.
  // A bot already returning counts via its station destination below.
  if (bot.depot !== undefined && bot.n && 'part' in to) claims.depotIn += bot.n;
  // During assignment the job replaces an existing reservation. Both out and depotIn already include it.
  const load = job.transfer === undefined ? undefined : claims.loads?.get(job.transfer);
  if (load && fetching && from) {
    const part = 'part' in from ? from.part : target!;
    load.get(part)![good] -= n;
    more(claims.fetching, job.transfer!, good, n);
    return;
  }
  if (fetching && from) {
    if ('station' in from) more(claims.depotOut, from.station, good, n);
    else if ('pile' in from) count(claims.piles, from.pile, n);
    else if ('part' in from) more(claims.out, from.part, good, n);
  }
  if ('station' in to) {
    if (job.transfer === undefined || !claims.deals.has(job.transfer)) claims.depotIn += n;
  } else if (target !== null && task === 'repair') {
    more(claims.repairs, target, good, n);
  } else if (target !== null) {
    more(claims.into, target, good, n);
    if (!fetching) more(claims.hands, target, good, n);
  }
  if (job.transfer !== undefined) more(fetching ? claims.fetching : claims.carried, job.transfer, good, n);
}

/** What bots may carry away from a part: stored goods, finished goods, and ingredients it has no use for. */
export function takeable(part: Part, good: number): number {
  if (part.store) return stored(part, good);
  let n = part.output?.[good] ?? 0;
  if (part.input && !wantsInput(part, good)) n += part.input[good];
  return n;
}
/** True for steel in a gun, for the ingredients of the chosen recipe, and for what a room for people uses. */
export function wantsInput(part: Part, good: number): boolean {
  if (defOf(part).weapon) return good === STEEL;
  const bins = BINS[part.type];
  if (bins) return bins[good] > 0;
  if (part.fab?.gives) return false;
  const recipe = part.fab?.good;
  return recipe !== null && recipe !== undefined && BATCHES[recipe]!.inputs[good] > 0;
}
/** What is left of that for the next bot. Nothing while the lift that leads to it stands still. */
export const freeIn = (claims: Claims, part: Part, good: number) =>
  part.store && !opens(part) ? 0 : Math.max(0, takeable(part, good) - (claims.out.get(part.id)?.[good] ?? 0));

/** A checked unload uses only its own share. Every other errand sees the remaining free stock. */
export function forJob(claims: Claims, part: Part, good: number, transfer?: number) {
  const load = transfer === undefined ? undefined : claims.loads?.get(transfer);
  return load ? (load.get(part.id)?.[good] ?? 0) : freeIn(claims, part, good);
}

/** Parts goods can come from: storage rooms first, then fabricators, then greenhouses. */
export const sources = (hull: Hull) => {
  const { stores, fabs, farms } = planOf(hull);
  return [...stores, ...fabs, ...farms];
};
/** Everything aboard that no bot has been promised. */
export function freeAboard(hull: Hull, claims: Claims): Bag {
  const sum = bag();
  for (const part of sources(hull)) for (let g = 0; g < KINDS; g++) sum[g] += freeIn(claims, part, g);
  return sum;
}

/** Own hulls whose bots or goods can cross to this one now. */
export const neighbours = (state: State, hull: Hull) =>
  hullsOf(state, hull.owner).filter((h) => h !== hull && (hullsReach(hull, h, state) || hullsReach(h, hull, state)));
/** The station that bots of a hull can cross to now, or null. */
export function stationBy(state: State, hull: Hull, who: Traveller = 'bot'): number | null {
  const { gap, station } = depotGap(state, hull, who);
  return gap <= BOT_RANGE ? station : null;
}

/** What a ghost still lacks, beyond what is in it. */
export function wanting(state: State, ghost: Ghost): Bag {
  return bag(bomOf(ghost.type, state.project)).map((n, g) => Math.max(0, n - ghost.made[g]));
}
/** What damage has taken out of a part. */
export function lacks(state: State, part: Part): Bag {
  return bag(bomOf(part.type, state.project)).map((n, g) => Math.max(0, n - part.made[g]));
}

/**
 * The storage room that suits a good best: the one that what comes aboard goes to first, then one set aside for it, then
 * one that has some, then the first with room. Only one that bots can carry it to counts, see `storeFrom` and `carriedIn`.
 */
export const bestStore = (hull: Hull, claims: Claims, good: number, open: (part: Part) => boolean, but?: Part) =>
  suits(hull, claims, good, open, but, 8);
function suits(hull: Hull, claims: Claims, good: number, open: (part: Part) => boolean, but: Part | undefined, first: number): { part: Part; room: number } | null {
  let best: { part: Part; room: number } | null = null,
    most = -1;
  for (const part of planOf(hull).stores) {
    if (part === but || !sound(part) || !accepts(part, good) || !opens(part) || !open(part)) continue;
    const room = roomFor(part, good, claims.into.get(part.id) ?? bag());
    if (room <= 0) continue;
    const score = (part.first ? first : 0) + (part.allow ? 4 : 0) + (stored(part, good) ? 2 : 0) + (part.priority === 'high' ? 1 : 0);
    if (score > most) {
      most = score;
      best = { part, room };
    }
  }
  return best;
}
/**
 * The same for goods that lie in a part of the ship. A room across a gap is only for what fits in none that corridors lead
 * to. The room for what comes aboard is one like any other here.
 */
export const storeFrom = (hull: Hull, claims: Claims, good: number, from: Part, but?: Part) =>
  suits(hull, claims, good, (part) => walks(hull, from, [part]), but, 0) ??
  suits(hull, claims, good, (part) => gets(hull, from, [part]), but, 0);
/** A part can get as strong as the material in it allows. */
export function strengthOf(state: State, part: Part): number {
  const max = defOf(part).integrity;
  const gone = lacks(state, part).reduce((a, b) => a + b, 0);
  const all = gone + part.made.reduce((a, b) => a + b, 0);
  return gone ? Math.min(max - 1, Math.floor(max * (1 - (2 * gone) / all))) : max;
}
