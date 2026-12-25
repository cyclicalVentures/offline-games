import {
  GOODS,
  MODULES,
  PROJECT,
  distance,
  type ModuleType,
  type Skill,
  type Tick,
} from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { bag, pour, total } from '../../src/games/belt-foundry/core/bag';
import { ordersFor } from '../../src/games/belt-foundry/core/bots/foreman';
import type { Mind } from '../../src/games/belt-foundry/core/bots/mind';
import { STYLE_NAMES, type StyleName } from '../../src/games/belt-foundry/core/bots/styles';
import { survey } from '../../src/games/belt-foundry/core/bots/survey';
import { choose, claimsOf, needsOf } from '../../src/games/belt-foundry/core/crew';
import { goalOf } from '../../src/games/belt-foundry/core/flight';
import {
  hasCommand,
  holdSpace,
  linksOf,
  planOf,
  sound,
  working,
} from '../../src/games/belt-foundry/core/hull';
import { inRange } from '../../src/games/belt-foundry/core/industry';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { inReach, walkwaysOf } from '../../src/games/belt-foundry/core/paths';
import { ARRIVE, ORE_BIN, RECALL } from '../../src/games/belt-foundry/core/rules';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';

/**
 * Something that stood still. A `simulation` stall is an order the game did not
 * carry out although nothing was in the way. A `policy` stall is a rival that
 * got nothing done although the game would have let it.
 */
export interface Stall {
  kind: 'simulation' | 'policy';
  seat: number;
  from: Tick;
  to: Tick;
  what: string;
}

/** Ticks each kind of standstill may last before it counts. */
const PATIENCE = { fly: 200, arm: 50, bin: 300, berth: 0, job: 100, lost: 600, work: 1500 };
const EVERY = 10;

/** Looks at a running match once a second and notes everything that stands still. */
export class Watch {
  readonly stalls: Stall[] = [];
  private open = new Map<string, { since: Tick; seat: number; what: string }>();
  private marks = new Map<number, { text: string; since: Tick }>();
  private stops = new Map<number, string>();

  constructor(private state: State) {}

  look() {
    const { state } = this;
    if (state.tick % EVERY) return;
    const now = new Set<string>();
    const hold = (key: string, seat: number, what: string) => {
      now.add(key);
      if (!this.open.has(key)) this.open.set(key, { since: state.tick, seat, what });
    };
    for (const hull of state.hulls) this.ship(hull, hold);
    const ways = walkwaysOf(state);
    for (const corp of state.corps) {
      const claims = claimsOf(corp);
      for (const group of ways) {
        if (group.owner !== corp.seat || group.hulls.some((h) => h.leaving !== null)) continue;
        const idle = corp.workers.filter(
          (w) => !w.job && !w.step && !w.n && !w.packet && !w.out && group.hulls.some((h) => h.id === w.hull),
        );
        if (!idle.length) continue;
        for (const need of needsOf(state, corp, group, claims))
          if (typeof choose(state, corp, group, claims, need, idle) !== 'string')
            hold('job' + need.key, corp.seat, `robots leave a ${need.task} job undone (${need.key})`);
      }
      for (const w of corp.workers)
        if (w.home && !w.job && !w.door && (w.out || w.atDepot))
          hold('lost' + corp.seat + '.' + w.id, corp.seat, `robot ${w.id} cannot get home`);
      this.progress(corp.seat);
    }
    for (const [key, entry] of this.open) if (!now.has(key)) this.close(key, entry);
  }

  private ship(hull: Hull, hold: (key: string, seat: number, what: string) => void) {
    const { state } = this;
    const { holds, miners, thrusters } = planOf(hull);
    const next = hull.route[0];
    const goal = next && goalOf(state, hull, next);
    const name = `ship ${hull.id % 1000}`;
    if (hull.mining !== null) {
      const rock = state.deposits.find((d) => d.id === hull.mining);
      if (rock && !miners.some((m) => inRange(hull, m, rock)))
        hold('arm' + hull.id, hull.owner, `${name} sits at a rock no arm can reach`);
      const room = holds.some((h) => sound(h) && holdSpace(h) > 0);
      const idle = state.corps[hull.owner].workers.some((w) => w.home === hull.id && !w.job && !w.step);
      if (room && idle)
        for (const m of miners)
          if (working(m) && total(m.output!) >= ORE_BIN)
            hold('bin' + hull.id + '.' + m.id, hull.owner, `robots leave a full arm on ${name} alone`);
    } else if (
      next &&
      // An order to be where it already is needs no flight, however often it is given.
      !(goal && distance(hull.x, hull.y, goal.x, goal.y) <= ARRIVE.near) &&
      !hull.vx &&
      !hull.vy &&
      !linksOf(state, hull).length &&
      hasCommand(hull) &&
      thrusters.some((t) => working(t) && t.energy > 0) &&
      (hull.leaving === null || state.tick - hull.leaving > RECALL)
    )
      hold('fly' + hull.id, hull.owner, `${name} does not follow its ${next.kind} order`);
    // The depot order is done, so robots must be able to cross.
    const stop = next?.kind === 'depot' ? next.x + ',' + next.y : null;
    const before = this.stops.get(hull.id);
    if (stop) this.stops.set(hull.id, stop);
    else if (before) {
      if (before !== hull.x + ',' + hull.y) this.stops.delete(hull.id);
      else if (!next && !inReach(state, hull) && planOf(hull).walk.length)
        hold('berth' + hull.id, hull.owner, `${name} parked out of reach of the depot`);
    }
  }

  /** Whatever a corporation makes, digs, moves into a site or trades changes this. */
  private progress(seat: number) {
    const { state } = this;
    const goods = bag();
    let built = 0;
    for (const hull of state.hulls) {
      if (hull.owner !== seat) continue;
      for (const part of hull.parts) {
        built += Number(part.phase === 'built') + part.work + total(part.made) * 100;
        for (const bin of [part.hold, part.input, part.output]) if (bin) pour(goods, bin);
        // A batch in the works is progress too.
        if (part.factory?.left) built += part.factory.left;
      }
    }
    for (const w of state.corps[seat].workers) if (w.n) goods[w.good!] += w.n;
    const { cash, stock } = state.accounts[seat];
    pour(goods, stock);
    const text = [built, cash, ...goods].join();
    const mark = this.marks.get(seat);
    if (mark?.text === text) return;
    this.idle(seat);
    this.marks.set(seat, { text, since: state.tick });
  }
  private idle(seat: number) {
    const mark = this.marks.get(seat);
    if (!mark || this.state.tick - mark.since < PATIENCE.work) return;
    this.stalls.push({
      kind: 'policy',
      seat,
      from: mark.since,
      to: this.state.tick,
      what: thoughts(this.state, seat),
    });
  }
  private close(key: string, { since, seat, what }: { since: Tick; seat: number; what: string }) {
    this.open.delete(key);
    const kind = /^[a-z]+/.exec(key)![0] as keyof typeof PATIENCE;
    if (this.state.tick - since > PATIENCE[kind])
      this.stalls.push({ kind: 'simulation', seat, from: since, to: this.state.tick, what });
  }

  /** Ends the watch and returns everything it saw, oldest first. */
  finish(): Stall[] {
    for (const [key, entry] of this.open) this.close(key, entry);
    for (const corp of this.state.corps) this.idle(corp.seat);
    // A rival that waits for an order the game never carries out is not to blame for waiting.
    const broken = this.stalls.filter((s) => s.kind === 'simulation');
    return this.stalls
      .filter(
        (s) =>
          s.kind === 'simulation' || !broken.some((b) => b.seat === s.seat && b.from < s.to && b.to > s.from),
      )
      .sort((a, b) => a.from - b.from);
  }
}

/** What a rival lacks and what it is doing about it, in one line. */
export function thoughts(state: State, seat: number): string {
  const mind = structuredClone(state.corps[seat].bot) as Mind | null;
  const s = mind && survey(viewFor(state, seat), mind);
  if (!s) return 'no ship';
  const { needs } = ordersFor(s, mind);
  const list = (b: readonly number[]) =>
    b.flatMap((n, g) => (n ? [`${GOODS[g]} ${Math.ceil(n)}`] : [])).join(', ') || 'nothing';
  const { kind } = mind.errand;
  const cash = (state.accounts[seat].cash / 100).toFixed(0);
  return `wants to make ${list(needs.batches)}; lacks ${list(needs.short)}; ${kind}, $${cash}, plan ${mind.plan.join(' ') || 'done'}`;
}

export interface CorpReport {
  style: StyleName;
  /** Tick each project module was first seen working, or null. */
  project: (Tick | null)[];
  modules: ModuleType[];
  ships: number;
  robots: number;
  cash: number;
  bought: number;
  sold: number;
}
export interface MatchReport {
  seed: number;
  seats: number;
  skill: Skill;
  tick: Tick;
  winners: number[];
  corps: CorpReport[];
  trades: number;
  stalls: Stall[];
  audit: string[];
  /** Milliseconds of work a tick. */
  mean: number;
  worst: number;
}

/** Plays one match between rivals from start to finish, or until time runs out. */
export function playMatch({
  seed,
  seats = 1,
  skill = 'normal',
  minutes = 60,
  rotate = false,
  each,
}: {
  seed: number;
  seats?: number;
  skill?: Skill;
  minutes?: number;
  /** Deals the styles out by seed, so that over six seeds every seat plays every style once. */
  rotate?: boolean;
  each?: (state: State) => void;
}): MatchReport {
  const state = newMatch({
    match: 'rivals-' + seed,
    seed,
    skill,
    players: Array.from({ length: seats }, (_, i) => ({
      name: 'Rival ' + (i + 1),
      human: false,
      ...(rotate && { style: STYLE_NAMES[(seed + i) % STYLE_NAMES.length] }),
    })),
  });
  const watch = new Watch(state);
  const project = state.corps.map(() => PROJECT.map((): Tick | null => null));
  const traded = state.corps.map(() => ({ bought: 0, sold: 0, seen: 0 }));
  const audit: string[] = [];
  let busy = 0,
    worst = 0;
  while (!state.result && state.tick < minutes * 600 && !audit.length) {
    const start = performance.now();
    step(state);
    const took = performance.now() - start;
    busy += took;
    worst = Math.max(worst, took);
    watch.look();
    each?.(state);
    if (state.tick % 10 === 0)
      for (const hull of state.hulls)
        for (const part of hull.parts) {
          const i = PROJECT.indexOf(part.type as (typeof PROJECT)[number]);
          if (i >= 0 && part.phase === 'built') project[hull.owner][i] ??= state.tick;
        }
    if (state.tick % 50 === 0)
      traded.forEach((sum, seat) => {
        for (const fill of state.accounts[seat].fills)
          if (fill.id >= sum.seen) sum[fill.side === 'buy' ? 'bought' : 'sold'] += fill.qty;
        sum.seen = state.accounts[seat].nextFill;
      });
    if (state.tick % 101 === 0) audit.push(...problems(state));
  }
  audit.push(...problems(state));
  return {
    seed,
    seats,
    skill,
    tick: state.tick,
    winners: state.result?.winners ?? [],
    corps: state.corps.map(({ seat, workers, bot }) => {
      const hulls = state.hulls.filter((h) => h.owner === seat);
      const { bought, sold } = traded[seat];
      return {
        style: (bot as Mind).style,
        project: project[seat],
        modules: hulls.flatMap((h) =>
          h.parts.filter((p) => p.phase === 'built' && !MODULES[p.type].walk).map((p) => p.type),
        ),
        ships: hulls.length,
        robots: workers.length,
        cash: state.accounts[seat].cash,
        bought,
        sold,
      };
    }),
    trades: state.books.reduce((sum, b) => sum + b.volume, 0),
    stalls: watch.finish(),
    audit: [...new Set(audit)],
    mean: busy / state.tick,
    worst,
  };
}

export const clock = (tick: Tick) =>
  `${Math.floor(tick / 600)}:${String(Math.floor((tick % 600) / 10)).padStart(2, '0')}`;
