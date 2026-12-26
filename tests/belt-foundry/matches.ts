import { GOODS, MODULES, PROJECT, type Tick } from '../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import type { Mind } from '../../src/games/belt-foundry/core/rivals';
import { GROWTH, shipAfter } from '../../src/games/belt-foundry/core/rivals/growth';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';

export interface MatchPlan {
  seed: number;
  seats?: number;
  /** Gives up after this long. */
  minutes?: number;
  /** Times the project's bill, for trying out another length. */
  scale?: number;
  /** Nobody goes near the depot. */
  noTrade?: boolean;
  /** Has a say before each step, for trying something out. */
  meddle?: (state: State) => void;
}
export interface CorpReport {
  /** When each step of the plan was complete, in ticks, or null. */
  steps: (Tick | null)[];
  /** Share of all bot time spent at posts, carrying, and resting. */
  bots: { posts: number; carrying: number; resting: number };
  /** Share of the time its fabricators had a batch running. */
  fabs: number;
  /** Share of the time its ship was cutting, and on its way somewhere. */
  cutting: number;
  flying: number;
  /** Share of module time without any energy. */
  empty: number;
  bought: number;
  sold: number;
  cash: number;
  /** Modules shot away, and ships it has at the end. */
  lost: number;
  ships: number;
  /** Fights it picked, by reason, second ships it laid out, and how long it had one. */
  wars: { ore: number; lead: number; raid: number; answer: number };
  guards: number;
  guarded: number;
}
/** A time in which a rival got nothing at all done. */
export interface Stall {
  seat: number;
  from: Tick;
  to: Tick;
  what: string;
}
export interface MatchReport {
  seed: number;
  seats: number;
  tick: Tick;
  winners: number[];
  corps: CorpReport[];
  stalls: Stall[];
  /** Units made and shots fired by everyone together. */
  made: number;
  shots: number;
  /** The most loose piles there were at one time. */
  piles: number;
  audit: string[];
  /** Milliseconds a tick on average, the slowest one, and what 95 and 99 of 100 ticks stay below. */
  mean: number;
  worst: number;
  p95: number;
  p99: number;
}
/** No ore, no finished batch and no new module for this long counts as a standstill. */
const PATIENCE = 1500;
export const clock = (tick: Tick) => `${Math.floor(tick / 600)}:${String(Math.floor((tick % 600) / 10)).padStart(2, '0')}`;

const mainOf = (state: State, seat: number) =>
  state.hulls
    .filter((h) => h.owner === seat && h.parts.length)
    .reduce<Hull | null>((best, h) => (!best || h.parts.length > best.parts.length ? h : best), null);

/** How many of what a ship has once a step of the plan is complete, wherever that stands. Corridors do not count. */
const AFTER = GROWTH.map((_, i) => {
  const n = new Map<string, number>();
  for (const { type } of shipAfter(GROWTH.slice(0, i + 1))) if (type !== 'corridor') n.set(type, (n.get(type) ?? 0) + 1);
  return [...n];
});

/** Plays one match between rivals to the end and says what happened in it. */
export function playMatch({ seed, seats = 2, minutes = 75, scale = 1, noTrade = false, meddle }: MatchPlan): MatchReport {
  const state = newMatch({
    match: 'study',
    seed,
    players: Array.from({ length: seats }, (_, i) => ({ name: 'Rival ' + (i + 1), human: false })),
  });
  if (scale !== 1)
    for (const type of PROJECT)
      state.project.bom[type] = Object.fromEntries(
        Object.entries(state.project.bom[type]).map(([good, n]) => [good, Math.round((n * scale) / 2) * 2]),
      );
  if (noTrade) for (const corp of state.corps) (corp.mind as Mind).shut = 1e9;
  const tally = state.corps.map(() => ({
    steps: GROWTH.map(() => null as Tick | null),
    looks: 0,
    bots: 0,
    posts: 0,
    carrying: 0,
    fabs: 0,
    running: 0,
    cutting: 0,
    flying: 0,
    powered: 0,
    empty: 0,
    lost: 0,
    parts: new Set<number>(),
    sum: -1,
    since: 0,
    stalled: false,
    fill: 0,
    bought: 0,
    sold: 0,
    war: -1,
    wars: { ore: 0, lead: 0, raid: 0, answer: 0 },
    guarded: 0,
  }));
  const stalls: Stall[] = [];
  const audit: string[] = [];
  const ticks: number[] = [];
  let worst = 0,
    spent = 0,
    piles = 0,
    shots = 0;
  while (!state.result && state.tick < minutes * 600) {
    meddle?.(state);
    const before = performance.now();
    step(state);
    const took = performance.now() - before;
    spent += took;
    worst = Math.max(worst, took);
    ticks.push(took);
    if (state.tick % 10) continue;
    shots = state.nextShot - 1;
    piles = Math.max(piles, state.piles.length);
    if (state.tick % 300 === 0 && audit.length < 5) audit.push(...[...problems(state), ...tallyProblems(state)].map((p) => clock(state.tick) + ' ' + p));
    for (const corp of state.corps) {
      const t = tally[corp.seat];
      t.looks++;
      const { war } = corp.mind as Mind;
      if (war && war.since !== t.war) {
        t.war = war.since;
        t.wars[war.why]++;
      }
      if (state.hulls.filter((h) => h.owner === corp.seat && h.parts.length && !h.foundation).length > 1) t.guarded++;
      for (const bot of corp.bots) {
        t.bots++;
        if (bot.job?.task === 'operate') t.posts++;
        else if (bot.job) t.carrying++;
      }
      let sum = 0;
      const parts = new Set<number>();
      for (const hull of state.hulls) {
        if (hull.owner !== corp.seat) continue;
        for (const part of hull.parts) {
          parts.add(part.id);
          sum += 1000 + part.hp;
          for (const [, n] of (part.store ?? []).filter((s) => s !== null)) sum += n;
          if (part.output) sum += part.output.reduce((a, n) => a + n, 0);
          if (part.fab) {
            t.fabs++;
            if (part.fab.left) t.running++;
          }
          if (MODULES[part.type].hasOwnProperty('energy')) {
            t.powered++;
            if (!part.energy) t.empty++;
          }
        }
      }
      for (const id of t.parts) if (!parts.has(id)) t.lost++;
      t.parts = parts;
      const main = mainOf(state, corp.seat);
      if (main) {
        const cutting = main.parts.some((p) => p.type === 'drill' && p.dig);
        if (cutting) t.cutting++;
        else if (main.route.length) t.flying++;
        const has = new Map<string, number>();
        for (const { type } of main.parts) has.set(type, (has.get(type) ?? 0) + 1);
        AFTER.forEach((all, i) => {
          if (t.steps[i] === null && all.every(([type, n]) => (has.get(type) ?? 0) >= n)) t.steps[i] = state.tick;
        });
      }
      const { fills } = state.accounts[corp.seat];
      for (const fill of fills)
        if (fill.id > t.fill) {
          t.fill = fill.id;
          t[fill.side === 'buy' ? 'bought' : 'sold'] += fill.qty;
        }
      // Any change of what it owns counts as getting on, apart from steel spent on shots.
      if (Math.abs(sum - t.sum) > 1) {
        if (t.stalled) stalls.at(-1)!.to = state.tick;
        Object.assign(t, { sum, since: state.tick, stalled: false });
      } else if (!t.stalled && state.tick - t.since > PATIENCE) {
        t.stalled = true;
        const mind = corp.mind as { errand: { kind: string; target: number } };
        stalls.push({
          seat: corp.seat,
          from: t.since,
          to: state.tick,
          what: main ? `${mind.errand.kind} ${mind.errand.target}, step ${t.steps.filter((s) => s !== null).length}` : 'no ship',
        });
      }
    }
  }
  for (const s of stalls) if (tally[s.seat].stalled && !stalls.slice(stalls.indexOf(s) + 1).some((o) => o.seat === s.seat)) s.to = state.tick;
  const { result } = state;
  ticks.sort((a, b) => a - b);
  const at = (share: number) => ticks[Math.floor(ticks.length * share)] ?? 0;
  return {
    seed,
    seats,
    tick: state.tick,
    winners: result?.winners ?? [],
    corps: tally.map((t, seat) => ({
      steps: t.steps,
      bots: {
        posts: t.posts / t.bots,
        carrying: t.carrying / t.bots,
        resting: 1 - (t.posts + t.carrying) / t.bots,
      },
      fabs: t.running / Math.max(1, t.fabs),
      cutting: t.cutting / t.looks,
      flying: t.flying / t.looks,
      empty: t.empty / Math.max(1, t.powered),
      bought: t.bought,
      sold: t.sold,
      cash: Math.round(state.accounts[seat].cash / 100),
      lost: t.lost,
      ships: state.hulls.filter((h) => h.owner === seat).length,
      wars: t.wars,
      guards: (state.corps[seat].mind as Mind).guards,
      guarded: t.guarded / t.looks,
    })),
    stalls,
    made: GOODS.reduce((sum, _, i) => sum + state.ledger.produced[i], 0),
    shots,
    piles,
    audit,
    mean: spent / state.tick,
    worst,
    p95: at(0.95),
    p99: at(0.99),
  };
}
/** How many of the three project modules a report shows as built. */
export const projectDone = (corp: CorpReport) =>
  GROWTH.filter(({ name }, i) => (PROJECT as readonly string[]).includes(name) && corp.steps[i] !== null).length;
