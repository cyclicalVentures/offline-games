import { describe, expect, it } from 'vitest';
import {
  CELL, distance, parseCommand, type AutomationPlan, type Command, type GameMode, type OwnShipView, type RawGood,
} from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { indexOf as g } from '../../src/games/belt-foundry/core/bag';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { oreIn } from '../../src/games/belt-foundry/core/rocks';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, RULES } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { Automation } from '../../src/games/belt-foundry/ui/automation';

const start = (mode: GameMode) => newMatch({ mode, seed: 7, match: 'auto-mine', players: [{ name: 'One', human: true }] });
const send = (s: State, command: Command) => {
  expect(parseCommand(command)).toBeTruthy();
  expect(perform(s, 0, command)).toMatchObject({ ok: true });
};
const run = (s: State, n: number) => { for (let i = 0; i < n; i++) step(s); };
const until = (s: State, ticks: number, ready: () => boolean) => {
  for (let i = 0; i < ticks && !ready(); i++) step(s);
  expect(ready(), 'not by tick ' + s.tick).toBe(true);
};
const clean = (s: State) => expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
const own = (s: State) => viewFor(s, 0).ships[s.hulls[0].id] as OwnShipView;
const jobs = (s: State) => own(s).automation!.jobs;
const mine = (s: State, ore: RawGood, region: number | null = null, to: { station: number } | null = null) =>
  send(s, { type: 'automate', ship: s.hulls[0].id, plan: { kind: 'mine', ore, region, to } });
/** Really takes every rock with one of these ores out of sensor range. The answer brings them back.
 * Sensors reach much further than the chart of the first seconds, so the charted ones alone would not do. */
const vanish = (s: State, ores: number[], but: number[] = []) => {
  const gone = s.rocks.filter(r => !but.includes(r.id) && ores.some(o => oreIn(r)[o]));
  const were = gone.map(({ x, y }) => ({ x, y }));
  gone.forEach((r, i) => Object.assign(r, { x: (900 + i * 60) * CELL, y: 0 }));
  s.corps[0].finds = s.corps[0].finds.filter(f => gone.every(r => r.id !== f.rock));
  return () => gone.forEach((r, i) => Object.assign(r, were[i]));
};
const charted = (s: State, ore: number) => s.corps[0].finds.filter(f => f.ores.includes(ore));
/** The host's rule: the nearest rock on the chart with the ore, and the lower number if two are equally near. */
const nearest = (s: State, ore: number) => {
  const { x, y } = s.hulls[0];
  return charted(s, ore).map(f => ({ rock: f.rock, far: distance(x, y, f.x, f.y) })).sort((a, b) => a.far - b.far || a.rock - b.rock);
};
const save = async (s: State) => {
  const store = new MemoryStore();
  await store.commit(s.match, {
    slot: { match: s.match, title: '', mode: 'solo', phase: 'playing', devices: [], names: ['One'], updated: 0, tick: s.tick },
    checkpoint: { rules: RULES, state: JSON.stringify(s), after: 0, seats: [{ last: 0, receipts: [] }], tick: s.tick }, journal: [],
  });
  return (await Authority.restore(store, s.match)).state;
};

describe.each(['warp', 'colony'] as const)('the %s host', mode => {
  it('passes the turn of choices without a deposit on, says so, and gives them the next rock once one is there', () => {
    const s = start(mode), h = s.hulls[0];
    const copper = charted(s, g.copper)[0].rock;
    const back = vanish(s, [g.copper, g.stellium]);
    for (const ore of ['stellium', 'copper', 'iron'] as const) mine(s, ore, null, { station: 0 });
    until(s, 1500, () => cargoOf(h)[g.iron] > 20);
    expect(jobs(s).map(j => [j.status, j.active])).toEqual([['noOre', false], ['noOre', false], ['mining', true]]);
    const first = h.route[0].target;
    // It drifts into view. The rock being worked is finished first.
    back();
    vanish(s, [g.stellium]);
    until(s, 50, () => charted(s, g.copper).some(f => f.rock === copper && f.live));
    expect(jobs(s).map(j => [j.status, j.active])).toEqual([['noOre', false], ['queued', false], ['mining', true]]);
    until(s, 2500, () => jobs(s)[1].active);
    expect(s.accounts[0].stock[0][g.iron]).toBeGreaterThan(20);
    // It goes to exactly the nearest copper from here, out of several.
    let due = nearest(s, g.copper);
    until(s, 300, () => {
      if (h.route.length) return true;
      due = nearest(s, g.copper);
      return false;
    });
    expect(due.length).toBeGreaterThan(1);
    expect(due[1].far - due[0].far).toBeGreaterThan(CELL);
    expect(h.route[0].target).toBe(due[0].rock);
    expect(h.route[0].target).not.toBe(first);
    expect(jobs(s).map(j => j.active)).toEqual([false, true, false]);
    clean(s);
  }, 60_000);

  it('finds a rock in sight again by itself when only its chart record was lost', () => {
    const s = start(mode), h = s.hulls[0];
    mine(s, 'iron');
    s.corps[0].finds = [];
    expect(jobs(s)[0].status).toBe('noOre');
    until(s, 50, () => h.route.length > 0);
    expect(jobs(s)[0].active).toBe(true);
    expect(s.corps[0].finds.find(f => f.rock === h.route[0].target)!.ores).toContain(g.iron);
  });

  it('flies once to a remembered rock that is gone, and then takes the next choice', () => {
    const s = start(mode), h = s.hulls[0], [find] = charted(s, g.copper);
    vanish(s, [g.copper]);
    // Further than the sensors reach from here.
    s.corps[0].finds.push({ ...find, live: false, x: h.x + 230 * CELL, y: h.y });
    mine(s, 'copper');
    mine(s, 'carbon');
    const targets: number[] = [];
    until(s, 2500, () => {
      const target = h.route[0]?.target;
      if (target != null && target !== targets.at(-1)) targets.push(target);
      return cargoOf(h)[g.carbon] > 10;
    });
    expect(targets).toHaveLength(2);
    expect(targets[0]).toBe(find.rock);
    expect(jobs(s).map(j => [j.status, j.active])).toEqual([['noOre', false], ['mining', true]]);
  }, 30_000);

  it('takes the nearest of several rocks, the lower number on a tie, and then the next nearest', () => {
    for (const turn of [false, true]) {
      const s = start(mode), h = s.hulls[0], [corp] = s.corps, [seen] = corp.finds, in_ = h.x < 0 ? 1 : -1;
      // All beyond the sensors: two exactly 230 cells away, one a cell further with a lower number, and a nearer one of another ore.
      const spots = [[9004, 230, 0, g.iron], [9001, 231, 0, g.iron], [9003, 138, -184, g.iron], [9000, 210, 0, g.carbon]];
      corp.finds = spots.map(([rock, dx, dy, ore]) => ({ ...seen, rock, live: false, x: h.x + in_ * dx * CELL, y: h.y + dy * CELL, ores: [ore] }));
      if (turn) corp.finds.reverse();
      vanish(s, [g.iron], [9000, 9001, 9003, 9004]);
      mine(s, 'iron');
      for (const rock of [9003, 9004, 9001]) {
        until(s, 200, () => h.route.length > 0);
        expect(h.route[0].target).toBe(rock);
        // As the pilot does with a rock it cannot reach.
        h.route = [];
        run(s, 2);
      }
    }
  });

  it('goes on to a deposit outside the starting zone, while a chosen region holds the search back', () => {
    for (const region of [null, 0]) {
      const s = start(mode), [corp] = s.corps, zone = s.world.zones[0];
      const far = s.rocks.find(r => !r.ship && distance(r.x, r.y, zone.x, zone.y) > zone.radius && corp.finds.every(f => f.rock !== r.id))!;
      // Only that one is on the chart.
      for (const f of corp.finds) f.ores = [];
      corp.finds.push({ ...structuredClone(corp.finds[0]), rock: far.id, x: far.x, y: far.y, live: false, ores: [g.iron] });
      mine(s, 'iron', region);
      step(s);
      if (region === null) {
        expect(s.hulls[0].route).toMatchObject([{ kind: 'mine', target: far.id }]);
        expect(jobs(s)[0].active).toBe(true);
      } else {
        expect(jobs(s)[0]).toMatchObject({ status: 'noOre', active: false });
        expect(s.hulls[0].route).toEqual([]);
      }
    }
  });

  it('leaves a rock that the pilot gives up on for the next one, and tries again later', () => {
    const s = start(mode), h = s.hulls[0];
    vanish(s, [g.carbon], charted(s, g.carbon).map(f => f.rock));
    mine(s, 'carbon');
    step(s);
    const first = h.route[0].target!;
    // The pilot ends a Mine order it cannot reach by dropping the waypoint.
    h.route = [];
    run(s, 2);
    expect(jobs(s)[0]).toMatchObject({ status: 'route', active: false });
    until(s, 200, () => h.route.length > 0);
    expect(h.route[0].target).not.toBe(first);
    h.route = [];
    // With both out of reach it rests. No new order goes out every tick.
    let orders = 0;
    for (let i = 0; i < 800; i++) { step(s); orders += h.route.length; }
    expect(orders).toBe(0);
    expect(jobs(s)[0]).toMatchObject({ status: 'route', active: false });
    until(s, 500, () => h.route.length > 0);
    expect(h.route[0].target).toBe(first);
  }, 30_000);

  it('rests without a single order when no ore is there or nothing fits, and keeps that through a save', async () => {
    for (const block of ['noOre', 'storage'] as const) {
      const s = start(mode), h = s.hulls[0];
      if (block === 'noOre') vanish(s, [g.iron, g.carbon, g.copper]);
      else for (const p of h.parts) if (p.store)
        send(s, { type: 'setStorage', ship: h.id, module: p.id, allow: ['steel'] });
      for (const ore of ['iron', 'carbon', 'copper'] as const) mine(s, ore);
      let orders = 0;
      for (let i = 0; i < 300; i++) { step(s); orders += h.route.length; }
      expect(orders).toBe(0);
      expect(jobs(s).map(j => [j.status, j.active])).toEqual(Array(3).fill([block, false]));
      expect(jobs(await save(s))).toEqual(jobs(s));
    }
  }, 30_000);

  it('cuts the ore of the job first on a rock with two of them', () => {
    for (const ore of ['iron', 'carbon'] as const) {
      const s = start(mode), h = s.hulls[0], [first] = h.route;
      mine(s, ore);
      until(s, 1500, () => cargoOf(h)[g[ore]] >= 40);
      expect(h.route[0].target).toBe(first.target);
      expect(cargoOf(h)[g[ore === 'iron' ? 'carbon' : 'iron']]).toBeLessThan(40);
    }
  }, 60_000);

  it('brings more of its own ore than stopping at the nearest face, from the same start', () => {
    const haul = (ore: RawGood, region: number | null) => {
      const s = start(mode), h = s.hulls[0];
      mine(s, ore, region);
      run(s, 900);
      const cargo = cargoOf(h), own = cargo[g[ore]];
      return { own, other: cargo[g.iron] + cargo[g.carbon] + cargo[g.copper] + cargo[g.silica] - own };
    };
    const carbon = haul('carbon', null), before = haul('carbon', 0);
    expect(carbon.own).toBeGreaterThan(before.own + 30);
    expect(carbon.other).toBeLessThan(before.other - 30);
    // Iron lay on the near side already. It must not get worse.
    expect(haul('iron', null).own).toBeGreaterThanOrEqual(haul('iron', 0).own);
  }, 60_000);

  it('stops every job for a manual move, waiting ones too, and never takes the helm back by itself', () => {
    const s = start(mode), h = s.hulls[0];
    for (const ore of ['stellium', 'iron', 'carbon'] as const) mine(s, ore);
    until(s, 100, () => h.route.length > 0);
    send(s, { type: 'move', ship: h.id, x: h.x + 30 * CELL, y: h.y, heading: null, queue: false });
    expect(jobs(s).map(j => [j.paused, j.active, j.status])).toEqual(Array(3).fill([true, false, 'manualRoute']));
    until(s, 1500, () => !h.route.length);
    run(s, 200);
    expect(h.route).toEqual([]);
    expect(jobs(s).every(j => j.paused)).toBe(true);
    clean(s);
  }, 30_000);

  it('goes on the same after a save in the middle of a series', async () => {
    const s = start(mode);
    mine(s, 'iron', null, { station: 0 });
    mine(s, 'carbon', null, { station: 0 });
    run(s, 1000);
    const aboard = cargoOf(s.hulls[0])[g.iron], depot = (state: State) => state.accounts[0].stock[0][g.iron];
    expect(aboard).toBeGreaterThan(50);
    expect(depot(s)).toBe(0);
    const opened = await save(s);
    expect(hashOf(opened)).toBe(hashOf(s));
    // Long enough to fill up, fly the whole way to the depot and set off again.
    for (let i = 0; i < 12; i++) {
      for (const state of [s, opened]) run(state, 100);
      expect(hashOf(opened)).toBe(hashOf(s));
      expect(opened.hulls[0].route).toEqual(s.hulls[0].route);
      expect(jobs(opened)).toEqual(jobs(s));
    }
    // The opened match itself brought in all it had, and more, and is mining again.
    expect(depot(opened)).toBeGreaterThan(aboard);
    expect(opened.hulls[0].route).toMatchObject([{ kind: 'mine' }]);
    expect(jobs(opened)[0]).toMatchObject({ active: true, paused: false });
    clean(opened);
  }, 60_000);
});

it('takes a region or none, and nothing else', () => {
  const plan = (region: unknown) => ({ type: 'automate', ship: 1, plan: { kind: 'mine', ore: 'iron', region, to: null } });
  for (const good of [null, 0, 5]) expect(parseCommand(plan(good))).toBeTruthy();
  for (const bad of [-1, 1.5, 'near', undefined, {}]) expect(parseCommand(plan(bad))).toBeNull();
  expect(parseCommand({ type: 'automate', ship: 1, plan: { kind: 'mine', ore: 'iron' } })).toBeNull();
  const s = start('warp');
  expect(perform(s, 0, { type: 'automate', ship: s.hulls[0].id, plan: { kind: 'mine', ore: 'iron', region: 99, to: null } }))
    .toMatchObject({ ok: false, code: 'noTarget' });
});

/** Everything goes through the panel, as taps would, and then to the host. */
function panel(mode: GameMode, ores: RawGood[] = []) {
  const s = start(mode);
  const form = new Automation(viewFor(s, 0), s.hulls[0].id, 'mine', ores);
  const tap = (key: string, arg: string, n = '') => {
    const sent: (AutomationPlan | string)[] = [];
    let next = form.act(viewFor(s, 0), own(s), key, arg, n);
    while (next) {
      const before = own(s);
      send(s, next);
      form.accepted(before, next);
      sent.push(next.type === 'automate' ? next.plan : next.type);
      next = form.more();
    }
    return sent;
  };
  return { s, form, tap, html: () => form.html(viewFor(s, 0), own(s), false) };
}
const job = (ore: RawGood, to: unknown = null, region: number | null = null) => ({ kind: 'mine', ore, region, to });

describe.each(['warp', 'colony'] as const)('the %s Auto mine screen', mode => {
  it('turns the order of the taps into the order of the jobs', () => {
    const { s, tap, html } = panel(mode);
    expect(html()).toContain('aria-label="Iron ore, priority 1"');
    tap('autoOre', 'iron');
    expect(html()).toContain('Pick an ore');
    expect(tap('auto', 'submit')).toEqual([]);
    for (const ore of ['carbon', 'iron', 'copper', 'copper']) tap('autoOre', ore);
    expect(html()).toContain('aria-label="Iron ore, priority 2"');
    expect(tap('auto', 'submit')).toEqual([job('carbon'), job('iron')]);
    expect(jobs(s).map(j => j.plan)).toEqual([job('carbon'), job('iron')]);
    // The same ores again add nothing.
    tap('auto', 'add');
    expect(html()).toContain('Already in the list');
    expect(tap('auto', 'submit')).toEqual([]);
  });

  it('starts from the ores of a tapped asteroid, with buttons only', () => {
    const { html, tap } = panel(mode, ['carbon', 'iron']);
    const page = html();
    expect(page).toContain('Auto mine');
    expect(page.slice(page.indexOf('auto-fields'), page.indexOf('auto-submit'))).not.toMatch(/data-do="pick|<input|<p>|<small>/);
    expect(tap('auto', 'submit')).toEqual([job('iron'), job('carbon')]);
  });

  it('unloads at the nearest depot when told to, and searches one region when told to', () => {
    const { form, tap, html } = panel(mode);
    tap('autoFull', 'unload');
    expect(html()).toMatch(/Unload · /);
    expect(tap('auto', 'submit')).toEqual([job('iron', { station: expect.any(Number) })]);
    tap('auto', 'add');
    tap('autoFull', 'wait');
    form.pick('autoRegion', '2');
    expect(tap('auto', 'submit')).toEqual([job('iron', null, 2)]);
  });

  it('resumes everything with one tap', () => {
    const { s, tap, html } = panel(mode, ['iron', 'carbon']);
    tap('auto', 'submit');
    expect(html()).not.toContain('Resume all');
    const h = s.hulls[0];
    send(s, { type: 'move', ship: h.id, x: h.x + 10 * CELL, y: h.y, heading: null, queue: false });
    expect(html()).toContain('Resume all');
    expect(tap('auto', 'resumeAll')).toEqual(['automationJob', 'automationJob']);
    expect(html()).not.toContain('Resume all');
    until(s, 1500, () => h.route[0]?.kind === 'mine');
    expect(jobs(s).map(j => j.active)).toEqual([true, false]);
  }, 30_000);

  it('drops the rest of a series when the host refuses one', () => {
    const { s, form, html } = panel(mode, ['iron', 'carbon']);
    expect(form.act(viewFor(s, 0), own(s), 'auto', 'submit', '')).toBeTruthy();
    form.refused('No.');
    expect(form.more()).toBeUndefined();
    expect(html()).toContain('No.');
  });
});
