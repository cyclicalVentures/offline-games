import { describe, expect, it } from 'vitest';
import { PACKET, STARTER, type Good, type Stock } from '../../src/games/belt-foundry/shared';
import { claimsOf, takeable } from '../../src/games/belt-foundry/core/claims';
import { assign } from '../../src/games/belt-foundry/core/crew';
import { crewOf } from '../../src/games/belt-foundry/core/staff';
import { isFree } from '../../src/games/belt-foundry/core/looks';
import { planOf } from '../../src/games/belt-foundry/core/hull';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/growth';
import type { Hull, Job, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, g } from './scene';

const ORE: Stock = { iron: 80, copper: 60, silica: 40, ice: 20, carbon: 60 };
/** A ship with four fabricators and twenty bots that all have plenty to do. */
function works() {
  const scene = new Scene();
  const { state } = scene;
  // Far from the starting ship, so that the two have nothing to do with each other.
  const hull = scene.ship([...STARTER.modules, ...GROWTH.slice(0, 11).flatMap((s) => s.modules)], { dy: 120, cargo: ORE });
  const goods: Good[] = ['steel', 'wire', 'polymer', 'wafer'];
  hull.parts.filter((p) => p.fab).forEach((p, i) => (p.fab!.good = g(goods[i])));
  return { scene, state, hull };
}
/** Free bots that would get a job if somebody looked now. */
function overlooked(state: State, hull: Hull): number {
  const twin = structuredClone(state);
  const own = twin.hulls.find((h) => h.id === hull.id)!;
  const crew = crewOf(twin, own);
  const free = () => crew.filter(isFree).length;
  const before = free();
  assign(twin, twin.corps[hull.owner], own, crew);
  return before - free();
}

describe('jobs for bots', () => {
  it('come in the tick the last one is done, and to resting bots as soon as there is work', () => {
    const { state, hull } = works();
    let missed = 0,
      free = 0;
    for (let i = 0; i < 900; i++) {
      step(state);
      free += crewOf(state, hull).filter(isFree).length;
      missed += overlooked(state, hull);
    }
    // There were free bots the whole time, but none of them for want of a look.
    expect(free).toBeGreaterThan(500);
    expect(missed).toBeLessThanOrEqual(3);
  });

  it('never promise anything twice, or two bots to one post', () => {
    const { scene, state, hull } = works();
    const spots = () => {
      const claims = claimsOf(state.corps[0]);
      for (const part of hull.parts) {
        claims.out.get(part.id)?.forEach((n, good) => n && expect(n).toBeLessThanOrEqual(takeable(part, good)));
        expect((claims.packetsOut.get(part.id) ?? 0) <= part.energy, 'packets of ' + part.id).toBe(true);
        const posts = (claims.posts.get(part.id) ?? []).map((b) => b.job!.post);
        expect(new Set(posts).size).toBe(posts.length);
      }
    };
    for (let i = 0; i < 900; i++) {
      step(state);
      spots();
    }
    scene.check();
  });

  it('are carried through: hardly any end without anything done', () => {
    const { state, hull } = works();
    const begun = new Map<Job, { tick: number; hands: number }>();
    let jobs = 0,
      idle = 0;
    for (let i = 0; i < 1500; i++) {
      const before = new Set(crewOf(state, hull).flatMap((b) => b.job ?? []));
      step(state);
      for (const bot of crewOf(state, hull)) {
        const { job } = bot;
        if (job && !before.has(job)) {
          jobs++;
          begun.set(job, { tick: state.tick, hands: bot.n + bot.packet });
        }
        if (job) before.delete(job);
      }
      for (const job of before) if (state.tick - (begun.get(job)?.tick ?? 0) < 3 && job.task !== 'store') idle++;
    }
    expect(jobs).toBeGreaterThan(150);
    expect(idle / jobs).toBeLessThan(0.02);
  });

  it('go to a module nobody cares about as well, sooner or later', () => {
    const { scene, state, hull } = works();
    const fabs = hull.parts.filter((p) => p.fab);
    for (const part of hull.parts) part.priority = 'high';
    const [last] = fabs;
    last.priority = 'low';
    const good = last.fab!.good!;
    const before = state.ledger.produced[good];
    scene.until(() => state.ledger.produced[good] > before, 1500);
  });

  it('are not worked out again while nothing changes', () => {
    const scene = new Scene();
    const { state } = scene;
    const hull = scene.hull();
    hull.collect = false;
    scene.run(300);
    // Everybody rests except those at their posts. Only a change of the number leads to another look.
    const { seen } = hull;
    let changes = 0;
    for (let i = 0; i < 200; i++) {
      const was = hull.seen;
      step(state);
      if (hull.seen !== was) changes++;
    }
    expect(seen).toBeTypeOf('number');
    expect(changes).toBeLessThan(40);
  });

  it('go on the same way from a saved match, at whatever tick it was saved', () => {
    const { state } = works();
    for (let i = 0; i < 100; i++) step(state);
    for (let at = 0; at < 12; at++) {
      const copy = JSON.parse(JSON.stringify(state)) as State;
      for (let i = 0; i < 40; i++) step(copy);
      const straight = structuredClone(state);
      for (let i = 0; i < 40; i++) step(straight);
      expect(JSON.stringify(copy)).toBe(JSON.stringify(straight));
      step(state);
    }
  });

  it('start in the next tick when a match comes from a version without the number', () => {
    const { state, hull } = works();
    for (let i = 0; i < 50; i++) step(state);
    delete hull.seen;
    step(state);
    expect(hull.seen).toBeTypeOf('number');
    expect(overlooked(state, hull)).toBe(0);
  });

  it('begin at once when something runs dry', () => {
    const { scene, state, hull } = works();
    scene.until(() => crewOf(state, hull).filter(isFree).length > 2, 600);
    const [command] = planOf(hull).commands;
    scene.drain(command);
    step(state);
    const coming = claimsOf(state.corps[0]).packetsIn.get(command.id) ?? 0;
    expect(coming).toBeGreaterThanOrEqual(PACKET);
  });
});
