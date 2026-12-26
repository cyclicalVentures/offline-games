/**
 * How long bots wait between two jobs, how much they get done, and what a tick
 * costs the host. Runs on a copy of older code as well, to compare the two:
 *
 *   npx tsx tests/belt-foundry/crew-bench.ts [--minutes 6]
 */
import { UNARMED } from './unarmed';
import { CELL, GOODS, MADE, RECIPES, type Good, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { assemble, newMatch } from '../../src/games/belt-foundry/core/match';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/first/growth';
import type { Bot, Job, State } from '../../src/games/belt-foundry/core/state';
import { assign } from '../../src/games/belt-foundry/core/crew';
import { step } from '../../src/games/belt-foundry/core/step';

const option = (name: string, fallback: number) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? fallback : Number(process.argv[i + 1]);
};
const minutes = option('minutes', 6);
const grown = (steps: number): Placed[] => [...UNARMED.modules, ...GROWTH.slice(0, steps).flatMap((s) => s.modules)];
const ORE: Stock = { iron: 200, copper: 120, silica: 100, ice: 60, carbon: 100 };
const LITTLE: Stock = { iron: 80, copper: 40, silica: 20, ice: 20, carbon: 40 };

interface Plan {
  name: string;
  ships: number;
  modules: Placed[];
  cargo: Stock;
  /** Ore that comes in from outside, so that machines go on for as long as the test. */
  refill: boolean;
  /** Ships that fly back and forth use far more energy. */
  fly?: boolean;
}
const plans: Plan[] = [
  { name: 'starting ship, nothing to do', ships: 1, modules: [...UNARMED.modules], cargo: {}, refill: false },
  { name: 'small ship, 2 fabricators', ships: 1, modules: grown(3), cargo: LITTLE, refill: true },
  { name: 'full ship, 4 fabricators', ships: 1, modules: grown(13), cargo: ORE, refill: true },
  { name: 'full ship, nothing to do', ships: 1, modules: grown(13), cargo: {}, refill: false },
  { name: '4 full ships under way', ships: 4, modules: grown(13), cargo: ORE, refill: true, fly: true },
];

function build({ ships, modules, cargo }: Plan): State {
  const state = newMatch({ match: 'bench', seed: 5, practice: true, players: [{ name: 'A', human: true }] });
  const { ledger, rocks, hulls, corps } = state;
  for (const rock of rocks) rock.rows = rock.rows.map((row) => row.replace(/./g, '.'));
  state.rocks = [];
  state.arrivals = [];
  corps[0].finds = [];
  const [first] = hulls;
  corps[0].bots = [];
  state.hulls = [];
  for (let i = 0; i < ships; i++) {
    const hull = assemble(state, 0, 'Bench ' + i, modules, cargo);
    Object.assign(hull, { x: first.x + i * 200 * CELL, y: first.y, collect: true });
  }
  // The goods here count as if they had always been there.
  ledger.start.fill(0);
  const fabs = state.hulls.flatMap((h) => h.parts.filter((p) => p.fab));
  const kinds: Good[] = ['steel', 'wire', 'control', 'motor'];
  fabs.forEach((p, i) => (p.fab!.good = GOODS.indexOf(kinds[i % kinds.length])));
  return state;
}

function run(plan: Plan, audit: boolean) {
  const state = build(plan);
  const [corp] = state.corps;
  const last = new Map<Bot, { job: Job | null; ended: number; begun: number; acted: boolean; walks: boolean }>();
  const waits: number[] = [];
  const costs: number[] = [];
  let back = 0,
    jobs = 0,
    idle = 0,
    missed = 0;
  const homes = state.hulls.map((h) => ({ x: h.x, y: h.y }));
  while (state.tick < minutes * 600) {
    if (plan.refill && state.tick % 100 === 0)
      for (const hull of state.hulls)
        for (const good of Object.keys(plan.cargo) as Good[]) {
          const have = hull.parts.reduce((n, p) => n + (p.store?.reduce((m, s) => m + (s?.[0] === GOODS.indexOf(good) ? s[1] : 0), 0) ?? 0), 0);
          if (have > plan.cargo[good]! / 2) continue;
          for (const part of hull.parts) {
            const slot = part.store?.findIndex((s) => s === null) ?? -1;
            if (slot < 0) continue;
            part.store![slot] = [GOODS.indexOf(good), 20];
            break;
          }
        }
    // Finished goods go away, or the storage rooms fill up.
    if (plan.refill && state.tick % 100 === 50)
      for (const hull of state.hulls)
        for (const part of hull.parts)
          part.store?.forEach((s, i) => {
            if (s && RECIPES[GOODS[s[0]] as 'steel'] && s[1] === 20) part.store![i] = null;
          });
    if (plan.fly)
      state.hulls.forEach((h, i) => {
        if (h.route.length) return;
        const out = state.tick % 1200 < 600 ? 90 : 0;
        h.route = [{ kind: 'move', x: homes[i].x, y: homes[i].y + out * CELL, heading: null, target: null }];
      });
    const start = performance.now();
    step(state);
    costs.push(performance.now() - start);
    // How many bots are free although there is something for them to do right now?
    const free = (s: State) => s.corps[0].bots.filter((b) => !b.job && !b.n && !b.packet).length;
    idle += free(state);
    if (audit) {
      const twin = structuredClone(state);
      const count = free(twin);
      for (const hull of twin.hulls) assign(twin, twin.corps[0], hull, twin.corps[0].bots.filter((b) => b.home === hull.id));
      missed += count - free(twin);
    }
    for (const bot of corp.bots) {
      const { job, at } = bot;
      const old = last.get(bot) ?? { job: null, ended: -1e9, begun: 0, acted: true, walks: false };
      const now = { ...old, job };
      if (old.job !== job) {
        if (old.job) now.ended = state.tick;
        if (job) {
          jobs++;
          Object.assign(now, { begun: state.tick, acted: false });
          if (old.walks && state.tick - now.ended < 8) back++;
        }
      }
      const moving = at.on === 'space' || (at.on === 'hull' && at.path.length > 1);
      if (job && !now.acted) {
        const off = moving && at.start >= now.begun;
        if (off || job.step === 'loading' || job.step === 'working') {
          now.acted = true;
          const wait = (off ? at.start : state.tick) - now.ended;
          // Longer than this and there was simply nothing to do.
          if (wait < 12) waits.push(wait);
        }
      }
      now.walks = !job && moving;
      last.set(bot, now);
    }
  }
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
  costs.splice(0, 200);
  const sorted = [...costs].sort((a, b) => a - b);
  const made = MADE.reduce((n, good) => n + state.ledger.produced[GOODS.indexOf(good)], 0);
  return {
    parts: plan.modules.length * plan.ships,
    bots: corp.bots.length,
    jobs,
    wait: mean(waits),
    longest: Math.max(0, ...waits),
    back,
    idle,
    missed,
    made,
    energy: Math.round(state.ledger.energyUsed),
    tick: mean(costs),
    slow: sorted[Math.floor(sorted.length * 0.99)],
  };
}

for (const plan of plans) {
  const { missed, idle } = run(plan, true);
  const r = run(plan, false);
  console.log(
    `${plan.name.padEnd(32)} ${String(r.parts).padStart(4)} modules ${String(r.bots).padStart(3)} bots | ${String(r.jobs).padStart(5)} jobs, free although there was work ${missed} of ${idle} ticks, a job waited ${(missed / Math.max(1, r.jobs)).toFixed(2)} ticks | made ${String(r.made).padStart(5)}, energy used ${String(r.energy).padStart(6)} | ${r.tick.toFixed(3)} ms a tick, slowest 1% ${r.slow.toFixed(3)}`,
  );
}
