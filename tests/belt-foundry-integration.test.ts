/** Check the evidence a player actually sees, using the host and its real projection. */
import { expect, it } from 'vitest';
import { HostSession } from '../src/games/belt-foundry/net/host';
import { MemoryStore } from '../src/games/belt-foundry/net/store';
import { Scene, UNARMED } from './belt-foundry/scene';
import { hurt } from '../src/games/belt-foundry/core/damage';
import { partCentre } from '../src/games/belt-foundry/core/hull';
import { toStock } from '../src/games/belt-foundry/core/bag';
import { botAt, CELL, TURN, MODULES, coreBill, spotIn, } from '../src/games/belt-foundry/shared';
import {
  installed,
  intended,
  nearbySite,
  changes,
  Plan,
  recoverable,
  suggested,
  rotated,
} from '../src/games/belt-foundry/ui/plan';
import { ghostInfo, plannedRoom, roomInfo, systems } from '../src/games/belt-foundry/ui/inspection';
import { drillPace } from '../src/games/belt-foundry/ui/stats';
import { noticeText, replacement, reliefTime } from '../src/games/belt-foundry/ui/match';
import { Editor, initial } from '../src/games/belt-foundry/ui/editor';

it('keeps staff at real posts distinct from other bots through real operator and energy deliveries', () => {
  const c = new Scene({ practice: true, empty: false }),
    h = c.hull();
  c.run(70);
  const d = UNARMED.modules.find((m) => m.type === 'drill')!;
  expect(c.add(h, d)).toMatchObject({ ok: true, made: { ghosts: [] } });
  const drill = c.part(h, 'drill');
  const events = new Set<string>();
  for (let i = 0; i < 220; i += 2) {
    c.run(2);
    const v = c.view(),
      s = v.ships[h.id];
    if (!s.own) throw Error('Missing player ship');
    const bots = Object.values(v.bots).filter((b) => b.home.ship === h.id);
    expect(bots).toHaveLength(s.crew.bots);
    const workers = bots.filter((b) => b.task === 'operate' && b.step === 'working');
    for (const b of workers) {
      const to = b.to;
      if (!to || typeof to === 'string' || !('module' in to)) throw Error('No post');
      const m = s.modules[to.module];
      const p = botAt(b.place, v.tick)!;
      const posts = MODULES[m.type].posts!.map((spot) => spotIn(m, spot));
      expect(posts.some((a) => Math.hypot(a.x - p.x, a.y - p.y) < 0.01)).toBe(true);
    }
    expect(s.crew.staffed).toBeLessThanOrEqual(workers.length);
    expect(s.crew.staffed).toBeLessThan(s.crew.bots);
    expect(systems(s)).toContain(s.crew.staffed + '/' + s.crew.posts + ' posts staffed');
    const m = s.modules[drill.id];
    const info = roomInfo(v, h.id, drill.id, m);
    expect(info).toContain(m.staff!.have ? drillPace(m.staff!.have, m.staff!.need) : '0/2 staffed');
    if (m.staff?.have === 1 && m.status.state === 'running') events.add('mining');
    if (bots.some((b) => b.carrying === 'energy')) events.add('energy');
    if (bots.some((b) => b.task === 'collect' && b.carrying)) events.add('ore');
    if (bots.some((b) => b.step === 'resting')) events.add('rest');
  }
  expect([...events].sort()).toEqual(['energy', 'mining', 'ore', 'rest']);
});
it('forbids damaged rotation and relocation, and only dismantles the material still installed', () => {
  const c = new Scene(),
    h = c.hull();
  const part = c.part(h, 'drill');
  c.strip(h);
  hurt(c.state, h, part, MODULES.drill.integrity / 2, partCentre(h, part));
  c.check();
  const s = c.own(h);
  const before = installed(s);
  const p = before.find((m) => m.type === 'drill')!;
  const left = toStock(part.made);
  expect(recoverable(s, c.view().project, [part.id])).toEqual(left);
  const dropped = c.view().piles;
  expect(Object.keys(dropped).length).toBeGreaterThan(0);
  expect(left.steel).toBeLessThan(MODULES.drill.bom.steel!);
  expect(Editor.prototype.lock.call({ ship: s }, p)).toMatch(/Repair to 100%/);
  for (const move of [
    { rot: 1 as const, x: -4, y: 3 },
    { x: -4, y: -4, rot: 3 as const },
  ]) {
    const modified = c.design(h).map((m) => (m.id === part.id ? { ...m, ...move } : m));
    expect(c.do({ type: 'refit', ship: h.id, modules: modified })).toMatchObject({
      ok: false,
      code: 'damagedMove',
    });
  }
  const keep = before.filter((m) => m.id !== p.id);
  expect(changes(before, keep).remove).toEqual([part.id]);
  c.ok({ type: 'refit', ship: h.id, modules: c.design(h).filter((m) => m.id !== part.id) });
  expect(c.own(h).cargo.stock).toEqual(left);
  expect(c.view().piles).toEqual(dropped);
  c.check();
});

it('keeps pending deliveries when applying a different move in a staged design', () => {
  const c = new Scene(),
    h = c.hull();
  c.strip(h);
  const design = installed(c.own(h));
  const site = suggested('fab3', design);
  expect(c.add(h, site)).toMatchObject({ ok: true });
  const s = c.own(h);
  const [id] = Object.keys(s.ghosts).map(Number);
  expect(s.ghosts[id].type).toBe('fab3');
  const plan = new Plan(c.view(), h.id, 'refit', intended(s));
  plan.edit(plan.pieces.map((p) => (p.type === 'reactor' ? rotated(p) : p)));
  expect(plan.stale(s)).toBe(false);
  expect(plan.change.add).toEqual([]);
  expect(plan.change.remove).toEqual([]);
  expect(plan.cost(c.view())).toEqual(s.ghosts[id].wanting);
  c.ok({ type: 'refit', ship: h.id, modules: plan.pieces.map((m) => ({ ...m, id: m.id! })) });
  expect(c.own(h).ghosts).toEqual(s.ghosts);
  expect(c.part(h, 'reactor').rot).toBe(1);
  c.check();
});

it('counts down to a host replacement and only offers to follow a new arrival once', () => {
  const c = new Scene({ players: 2, empty: false }),
    h = c.hull();
  const initial = c.view();
  expect(reliefTime(initial)).toBe('');
  for (let i = 0; i < 40 && c.state.hulls.includes(h) && h.parts.length; i++)
    for (const part of [...h.parts])
      if (h.parts.includes(part)) hurt(c.state, h, part, 999, partCentre(h, part));
  c.run(12);
  const waiting = c.view();
  expect(reliefTime(waiting)).toBe('1:15');
  expect(reliefTime(c.view(1))).toBe('');
  c.run(waiting.me.relief! - c.state.tick - 1);
  const pending = c.view();
  expect(reliefTime(pending)).toBe('0:01');
  c.run(4);
  const arrived = c.view(),
    notice = replacement(pending, arrived)!;
  expect(reliefTime(arrived)).toBe('');
  expect(notice.ship).toBe(c.hull().id);
  expect(noticeText(notice)).toContain('Replacement ship arrived');
  expect(replacement(arrived, arrived)).toBeUndefined();
  c.check();
});

it('keeps a drill at 199 of 200 locked in the editor until the last repair', () => {
  const c = new Scene(),
    h = c.hull(),
    drill = c.part(h, 'drill');
  const piece = installed(c.own(h)).find((m) => m.id === drill.id)!;
  hurt(c.state, h, drill, 1, partCentre(h, drill));
  const ship = c.own(h);
  expect(drill.hp).toBe(199);
  expect(ship.modules[drill.id].health).toBeLessThan(100);
  expect(Editor.prototype.lock.call({ ship }, piece)).toMatch(/Repair to 100%/);
  c.until(() => drill.hp === 200, 300);
  expect(Editor.prototype.lock.call({ ship: c.own(h) }, piece)).toBe('');
  c.check();
});

it('keeps the HUD clock at ten ticks a second through browser timer jitter and ignores sleep', async () => {
  let time = 0,
    beat: () => void;
  const host = new HostSession('solo', 'timing', 'Pilot', {
    store: new MemoryStore(),
    clock: {
      now: () => time,
      every: (_ms, cb) => {
        beat = cb;
        return () => {};
      },
    },
    page: { hidden: false, watch: () => () => {} },
    pair: async () => {
      throw Error('Solo');
    },
    meet: () => () => {},
  });
  host.configure({ seed: 7, rivals: 0 });
  await host.start();
  try {
    for (let i = 1; i <= 100; i++) {
      time = i * 100 + [0, 2, 1, 0][i % 4];
      beat!();
    }
    await host.save();
    expect(host.view!.tick).toBe(100);
    time += 30000;
    beat!();
    time += 100;
    beat!();
    await host.save();
    expect(host.view!.tick).toBe(102);
  } finally {
    await host.close();
  }
});

it('explains a drill blocked by loose ore and clears the warning once the bots collect it', () => {
  const c = new Scene({ empty: false, seed: 1 });
  const h = c.hull(),
    drill = c.part(h, 'drill');
  const [rock] = Object.entries(c.view().rocks).sort(
    ([, a], [, b]) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y),
  )[0];
  c.ok({ type: 'setCollect', ship: h.id, on: false });
  c.ok({ type: 'mine', ship: h.id, rock: Number(rock), queue: false });
  c.until(() => c.module(h, drill).status.blockers.some((b) => b.code === 'outputFull'), 4000);
  const info = () => roomInfo(c.view(), h.id, drill.id, c.module(h, drill));
  expect(info()).toContain('Turn on Auto collect');
  expect(systems(c.own(h))).toContain('Loose goods nearby');
  const loose = c.state.piles.length;
  c.ok({ type: 'setCollect', ship: h.id, on: true });
  expect(info()).not.toContain('Turn on Auto collect');
  c.until(() => c.state.piles.length < loose && c.module(h, drill).status.state === 'running', 900);
  expect(info()).not.toContain('Loose goods nearby');
  c.check();
}, 15000);

it('explains which connection holds up a fully supplied room in the construction list and detail', () => {
  const room = {
    type: 'storage',
    x: 1,
    y: 1,
    rot: 0,
    delivered: { steel: 8 },
    wanting: {},
    incoming: {},
    waits: 'support',
  } as const;
  expect(plannedRoom(room)).toBe('Storage room · Waiting for a connecting room');
  expect(ghostInfo(room)).toContain('Waiting for a connecting room');
  expect(plannedRoom({ ...room, waits: 'materials', wanting: { steel: 3 } })).toContain('3 ');
});

it.each(['ship', 'station'] as const)(
  'offers a clear %s site at a crowded depot and leaves collision checks to the host',
  (kind) => {
    const c = new Scene(),
      h = c.hull();
    // The first flank points straight into the protected depot.
    Object.assign(h, { x: -37 * CELL, y: 0, heading: (3 * TURN) / 4 });
    const s = c.own(h),
      blueprint = { name: 'Courier', modules: initial(kind, s) };
    const build = { type: 'buildShip' as const, near: h.id, blueprint };
    const obstructed = { x: h.x + s.radius + 9 * CELL, y: 0, heading: s.heading };
    c.strip(h);
    c.give(h, coreBill(blueprint.modules, { bom: {} as never }));
    expect(c.do({ ...build, ...obstructed })).toMatchObject({ ok: false, code: 'obstructed' });
    const pose = nearbySite(c.view(), s, blueprint.modules);
    expect(pose.x).toBeLessThan(h.x);
    expect(c.do({ ...build, ...pose })).toMatchObject({ ok: true, made: { type: 'ship' } });
    c.check();
  },
);
