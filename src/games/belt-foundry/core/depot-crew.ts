import { CARRY, DEPOT_BOTS, exchanges } from '../shared';
import { atStation, freeAtDepot, reservedFor, type Reserved } from './building';
import { bestStore, claim, claimsFor, forJob, sources, stationBy, type Claims } from './claims';
import { hullOf, partOf, planOf, sound } from './hull';
import { storedBy } from './market';
import { carriedIn, cellUnder } from './moves';
import { opens } from './store';
import type { Bot, Corp, Job, State, Transfer } from './state';
import { staffedDepot } from './transfer-history';

type Pool = NonNullable<State['depotCrews']>[number];
type Work = { claims: Claims; saved: Reserved };

export function depotCrews(state: State) {
  // New games start with fixed IDs. Older saves get them on first use,
  // after journal replay. An idle slot represents a bot inside its depot.
  return state.depotCrews ??= Array.from({ length: exchanges(state.world) }, () => {
    const first = state.nextBot;
    state.nextBot += DEPOT_BOTS;
    return { first, nextSeat: 0, last: {} };
  });
}

/** Reserve one real carrying job. Existing pickup/unload claims already
 * include their room, depot space and goods. Never debit them a second time. */
function jobFor(state: State, corp: Corp, t: Transfer, { claims, saved }: Work): Job | undefined {
  const station = t.station!;
  const depot = state.world.stations[station];
  const id = t.from === 'depot' ? t.to : t.from;
  const hull = id !== 'depot' && hullOf(state, id);
  if (!hull || hull.owner !== corp.seat || stationBy(state, hull) !== station) return;
  const path = carriedIn(hull, depot, 'bot', state);
  const assigned = claims.fetching.get(t.id);
  const reserved = claims.loads?.get(t.id);
  const account = state.accounts[corp.seat];
  for (let g = 0; g < t.left.length; g++) {
    let n = Math.min(CARRY, t.left[g] - (assigned?.[g] ?? 0));
    if (n <= 0) continue;
    const common = { task: 'transfer', good: g, transfer: t.id, step: 'toSource' } as const;
    if (t.from === 'depot') {
      const part = t.pickup && planOf(hull).stores.find(p => reserved?.get(p.id)?.[g] && path(p));
      const target = t.pickup ? (part ? { part, room: reserved!.get(part.id)![g] } : null)
        : bestStore(hull, claims, g, p => !p.leaving && path(p));
      if (!target) continue;
      if (!t.pickup) n = Math.min(n, freeAtDepot(state, corp, claims, station, g) -
        (saved.get(atStation(station))?.[g] ?? 0));
      n = Math.min(n, target.room);
      if (n > 0) return { ...common, n, from: { station }, to: { hull: id, part: target.part.id } };
    } else {
      if (!t.unload) n = Math.min(n, account.capacity - account.incoming - storedBy(account) - claims.depotIn);
      if (n <= 0) continue;
      const stores = sources(hull).filter(p => !p.leaving && sound(p) && (!p.store || opens(p)) &&
        forJob(claims, p, g, t.id) > 0 && path(p));
      if (!t.unload) n = Math.min(n, stores.reduce((sum, p) => sum + forJob(claims, p, g), 0) -
        (saved.get(id)?.[g] ?? 0));
      const part = stores[0];
      if (part && n > 0) return { ...common, n: Math.min(n, forJob(claims, part, g, t.id)),
        from: { hull: id, part: part.id }, to: { station } };
    }
  }
}

/** Rotate between companies, then between their transfers, one load per
 * turn. Save both cursors so the next free bot goes to the same job after reload. */
function dispatch(state: State, station: number, pool: Pool, occupied: Set<number>, work: Map<Corp, Work>) {
  const { corps } = state;
  const blocked = new Set<Corp>();
  const queues = corps.map(c => c.transfers.filter(t => t.station === station && !t.deal && t.left.some(Boolean)));
  for (let id = pool.first; id < pool.first + DEPOT_BOTS; id++) {
    if (occupied.has(id)) continue;
    let sent = false;
    for (let i = 0; i < corps.length && !sent; i++) {
      const corp = corps[(pool.nextSeat + i) % corps.length];
      if (blocked.has(corp)) continue;
      const rows = queues[corp.seat];
      const start = Math.max(0, rows.findIndex(t => t.id > (pool.last[corp.seat] ?? 0)));
      for (let j = 0; j < rows.length; j++) {
        const t = rows[(start + j) % rows.length];
        let w = work.get(corp);
        if (!w) {
          const claims = claimsFor(state, corp);
          work.set(corp, w = { claims, saved: reservedFor(state, corp, claims) });
        }
        const job = jobFor(state, corp, t, w);
        if (!job) continue;
        const bot: Bot = { id, depot: station, home: -1, bed: -1, bunk: id - pool.first,
          at: { on: 'depot', station }, due: state.tick, good: null, n: 0, packet: 0, job };
        corp.bots.push(bot);
        claim(w.claims, bot);
        pool.nextSeat = (corp.seat + 1) % corps.length;
        pool.last[corp.seat] = t.id;
        sent = true;
        break;
      }
      if (!sent) blocked.add(corp);
    }
    if (!sent) break;
  }
}

export function dispatchDepots(state: State) {
  if (!state.corps.length || !staffedDepot(state, state.corps[0], 0)) return;
  const waiting = new Set<number>();
  const occupied = new Set<number>();
  for (const corp of state.corps) {
    for (const t of corp.transfers) if (t.station !== undefined && !t.deal && t.left.some(Boolean)) waiting.add(t.station);
    if (!state.depotCrews) continue;
    for (let i = corp.bots.length - 1; i >= 0; i--) {
      const b = corp.bots[i];
      if (b.depot === undefined) continue;
      if (!b.job && !b.n && b.at.on === 'depot' && b.at.station === b.depot && b.due <= state.tick)
        corp.bots.splice(i, 1);
      else occupied.add(b.id);
    }
  }
  if (!waiting.size) return;
  const work = new Map<Corp, Work>();
  depotCrews(state).forEach((pool, station) => {
    if (waiting.has(station)) dispatch(state, station, pool, occupied, work);
  });
}

/** Check before pickup and while crossing to a ship. A worker already
 * aboard can finish putting its load down. Loaded trips home always finish. */
export function linked(state: State, corp: Corp, bot: Bot, job: Job): boolean {
  if (job.returning || (bot.n && 'station' in job.to)) return true;
  const room = 'part' in job.to ? job.to : job.from;
  if (!room || !('part' in room)) return false;
  const hull = hullOf(state, room.hull);
  const part = hull && partOf(hull, room.part);
  if (!hull || hull.owner !== corp.seat || !part || part.leaving || !sound(part)) return false;
  if (job.transfer !== undefined) {
    const order = corp.transfers.find(t => t.id === job.transfer);
    if (!order || order.station !== bot.depot || (order.to !== hull.id && order.from !== hull.id)) return false;
  }
  // A lift pays for its cycle when boarding. Do not charge it twice
  // or finish handling from a different room after a refit.
  const handling = job.step === 'working' || (job.step === 'loading' && job.from && 'part' in job.from);
  if (handling && (bot.at.on !== 'hull' || bot.at.hull !== hull.id || planOf(hull).at.get(cellUnder(bot.at)) !== part)) return false;
  if (!handling && part.store && !opens(part)) return false;
  if (bot.n && bot.at.on === 'hull' && bot.at.hull === hull.id) return true;
  return stationBy(state, hull) === bot.depot && carriedIn(hull, state.world.stations[bot.depot!], 'bot', state)(part);
}

/** The bot keeps any parcel labels, including after cancellation. */
export function bringBack(bot: Bot, job: Job) {
  bot.job = { ...job, returning: true, from: null, to: { station: bot.depot! }, step: 'toTarget' };
  delete bot.act;
}
