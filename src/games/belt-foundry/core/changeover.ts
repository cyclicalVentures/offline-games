import { CHANGE, changeTime, ticks, type Tier } from '../shared';
import { defOf } from './hull';
import { replaying34 } from './state';
import type { Corp, Fab, Ghost, Part, State } from './state';

/** What a player chose for a fabricator, and how far it is with that. A planned one has the same. */
type Setting = Pick<Fab, 'good' | 'limit' | 'until' | 'half'> & { set?: number | null };

/**
 * Chooses what a fabricator makes. For another recipe than the one it is set up for, setting it up begins anew, even when
 * that is the one it had before. Without a recipe it stays as it is, and goes on if it is being set up.
 */
export function choose(state: State, tier: Tier, fab: Setting, good: number | null) {
  const wait = changeTime({ tier, set: fab.set ?? null }, good);
  fab.good = good;
  if (good === null || good === fab.set) return;
  delete fab.half;
  fab.set = good;
  if (wait) fab.until = state.tick + wait;
  else delete fab.until;
}
/** What a plan has to remember of the fabricator that stood there. */
export const settingOf = ({ good, limit, set, until, queue, work, auto }: Fab): NonNullable<Ghost['fab']> => {
  const temporary = queue ?? work;
  return {
    good: temporary ? temporary.manual : good, limit: temporary ? temporary.limit : limit,
    set, ...(until && { until }), ...(auto !== undefined && { auto }),
  };
};

const fresh = (state: State, { tier, gone }: { tier: Tier; gone: number }) => state.tick < gone + ticks(CHANGE[tier]);
/**
 * A fabricator was taken apart, or its plan was dropped after it was shot away. If a company puts one like it together
 * before it could have been set up anew, that counts as the same one, on any of its ships. So building it again saves no time.
 */
export function takenApart(state: State, corp: Corp, { type, fab }: Pick<Part | Ghost, 'type' | 'fab'>) {
  if (!fab || (fab.set ?? null) === null) return;
  const { tier } = defOf({ type }).fab!;
  if (!CHANGE[tier]) return;
  const { set, until } = fab as Fab;
  corp.apart = [...(corp.apart ?? []).filter((old) => fresh(state, old)), { tier, set: set!, gone: state.tick, ...(until && { until }) }];
}
/** Sets up a fabricator that was just built. Its first recipe costs no time. */
export function begin(state: State, corp: Corp, { type, fab }: Part, plan: Ghost['fab']) {
  if (!fab) return;
  const { tier } = defOf({ type }).fab!;
  Object.assign(fab, plan);
  if (corp.apart) {
    const list = corp.apart.filter((old) => fresh(state, old));
    const like = list.filter((old) => old.tier === tier);
    const old = (plan?.set ?? null) === null ? (like.find((o) => o.set === fab.good) ?? like.at(-1)) : undefined;
    if (old) {
      fab.set = old.set;
      if (old.until) fab.until = old.until;
      choose(state, tier, fab, fab.good);
    }
    const rest = list.filter((o) => o !== old);
    if (rest.length) corp.apart = rest;
    else delete corp.apart;
  }
  fab.set ??= fab.good;
  if (!replaying34(state) && fab.good !== fab.set) choose(state, tier, fab, fab.good);
}
