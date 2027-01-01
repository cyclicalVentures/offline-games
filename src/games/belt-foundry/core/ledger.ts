import { BATCHES, KINDS, bag, pour, type Bag } from './bag';
import { buildAllocations } from './build-order';
import type { Place } from './building';
import { freeIn, sources, stationBy } from './claims';
import { construction } from './construction';
import { hullOf, planOf } from './hull';
import { atExchange, linkedShips, type Materials } from './materials';
import type { Hull, Part } from './state';
import { linked } from './status';
import { replaying47 } from './worksite';

/** What some machines can get at in one place, before anything is promised here. */
export type Shelf = { place: Place; cap: Bag };

/** The debits of one look at everything a company makes. Construction and every order draw on the same places,
 * so no unit, no running batch and no freight is ever counted for two of them. It moves nothing: only the jobs
 * of real bots do, and their claims have already left the stock that it starts from. */
export class Ledger {
  /** Promised here, by the place where it lies. */
  readonly held = new Map<Place, Bag>();
  private readonly futures = new Map<Hull, Bag>();
  private readonly log: [Bag, number, number][] = [];
  constructor(readonly materials: Materials) {}

  used(place: Place): Bag {
    let used = this.held.get(place);
    if (!used) this.held.set(place, used = bag());
    return used;
  }
  /** Units on the way to the storage rooms of a hull and in its running batches. They lower what is left to
   * make, but no machine can use them before they are there. */
  future(hull: Hull): Bag {
    let future = this.futures.get(hull);
    if (future) return future;
    const { fabs, stores } = planOf(hull);
    future = bag();
    for (const p of stores) {
      const coming = this.materials.claims.into.get(p.id);
      if (coming) pour(future, coming);
    }
    for (const { fab } of fabs)
      if (fab!.left && !fab!.work?.paused && !fab!.queue?.paused) future[fab!.good!] += fab!.yields ?? BATCHES[fab!.good!]!.output;
    this.futures.set(hull, future);
    return future;
  }

  /** The places that machines of a hull can draw on. Construction, repairs, committed transfers and carriers
   * have already taken their shares. Without machines it is what the hull itself can get. */
  shelves(hull: Hull, eligible?: Part[]): Shelf[] {
    const { state, claims } = this.materials;
    const { pool, places } = construction(this.materials);
    const allocation = buildAllocations(this.materials);
    return places(hull).map(place => {
      const cap = pool(hull, [place]);
      if (!eligible) return { place, cap };
      const source = typeof place === 'number' ? hullOf(state, place) : null;
      if (source) {
        const accessible = bag();
        for (const p of sources(source)) {
          if (p.leaving || !eligible.some(t => source === hull ? p === t || linked(hull, p, t) : linkedShips(source, hull, p, t, replaying47() ? undefined : state))) continue;
          for (let g = 0; g < KINDS; g++) accessible[g] += allocation ? allocation.remaining(p, g) : freeIn(claims, p, g);
        }
        for (let g = 0; g < KINDS; g++) cap[g] = Math.min(cap[g], accessible[g]);
      } else {
        const station = stationBy(state, hull);
        if (station === null || !eligible.some(p => atExchange(state, hull, station, p))) cap.fill(0);
      }
      return { place, cap };
    });
  }
  /** Promises up to `n` units and says how many there were. */
  take(shelves: readonly Shelf[], g: number, n: number): number {
    let left = n;
    for (const { place, cap } of shelves) {
      if (!left) break;
      const used = this.used(place);
      const use = Math.min(left, Math.max(0, cap[g] - used[g]));
      this.add(used, g, use);
      left -= use;
    }
    return n - left;
  }

  /** Every change of a trial goes through here, so that `undo` can take back one that leads nowhere. */
  add(to: Bag, g: number, n: number) {
    if (!n) return;
    to[g] += n;
    this.log.push([to, g, n]);
  }
  mark() {
    return this.log.length;
  }
  undo(mark: number) {
    while (this.log.length > mark) {
      const [to, g, n] = this.log.pop()!;
      to[g] -= n;
    }
  }
}
