import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  BUILDABLE,
  GOODS,
  MODULES,
  MODULE_TYPES,
  OLD_ROOMS,
  PROJECT,
  STARTER,
  STEPS,
  cellsOf,
  coreBill,
  doorsOf,
  inspect,
  spotIn,
  type Good,
  type ModuleType,
  type OwnShipView,
  type Placed,
  type Stock,
} from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { upgrade } from '../../src/games/belt-foundry/core/match';
import { openOlder } from '../../src/games/belt-foundry/core/older';
// A match from then keeps its rivals.
import { newMind, survey } from '../../src/games/belt-foundry/core/rivals/first/survey';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { put } from '../../src/games/belt-foundry/core/store';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore, type Checkpoint, type Entry, type Slot } from '../../src/games/belt-foundry/net/store';
import { Plan, intended, layOver, placed, renew, suggested, validate, type Piece } from '../../src/games/belt-foundry/ui/plan';
import { readDesign, writeDesign } from '../../src/games/belt-foundry/ui/designs';
import { Scene, at } from './scene';
import { FIRST_UNARMED } from './unarmed';

vi.setConfig({ testTimeout: 60_000 });
const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
});

const area = (t: ModuleType) => MODULES[t].w * MODULES[t].h;
const row = (y: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at('corridor', from + i, y));
/** A ship of 0.15 with rooms on every side of its Fabricator III, which took three by three cells. */
const HOME: Placed[] = [
  ...FIRST_UNARMED.modules,
  ...[3, 4, 5].map((y) => at('corridor', -5, y)),
  ...row(5, -4, 2),
  at('oldFab3', -1, 6),
  at('storage', -4, 6),
  at('reactor', 2, 6),
];
/** Those that had the name of today's room. The old storage room always had one of its own. */
const OLD = (Object.entries(OLD_ROOMS) as [ModuleType, { now: ModuleType; until: number }][]).filter(([, { until }]) => until >= 0);
/** The match as the last version that knew the old sizes would have saved it. */
const asBefore = (state: State) => OLD.reduce((text, [old, { now }]) => text.replaceAll(`"type":"${old}"`, `"type":"${now}"`), JSON.stringify(state));
const EARLIER = '10b.' + Math.min(...OLD.map(([, o]) => o.until));

async function reopen(text: string, rules: string, store = new MemoryStore()) {
  const { match, tick, corps } = JSON.parse(text) as State;
  await store.commit(match, {
    slot: { match, title: '', mode: 'solo', names: [], updated: 0, tick, phase: 'playing', devices: [], rules: RULES },
    checkpoint: { state: text, tick, after: 0, seats: corps.map(() => ({ last: 0, receipts: [] })), rules },
    journal: [],
  });
  return Authority.restore(store, match);
}
function old() {
  const scene = new Scene();
  const ship = scene.ship(HOME, { cargo: { steel: 60, wire: 20, control: 12, wafer: 18, motor: 6 } });
  scene.ok({ type: 'setRecipe', ship: ship.id, module: scene.part(ship, 'oldFab3').id, good: 'radar', limit: null });
  scene.until(() => scene.part(ship, 'oldFab3').fab!.left > 0);
  return { scene, state: scene.state, ship };
}
const rooms = (hull: Hull) => hull.parts.map((p) => [p.id, p.type, p.x, p.y, p.rot, p.hp].join());
const same = (state: State, hull: Hull) => state.hulls.find((h) => h.id === hull.id)!;

it('gives every fabricator a size of its own, the third the largest and larger than any room of the warp drive', () => {
  expect((['fab1', 'fab2', 'fab3'] as const).map((t) => [MODULES[t].w, MODULES[t].h])).toEqual([[2, 2], [3, 2], [4, 3]]);
  for (const t of PROJECT) expect(area('fab3')).toBeGreaterThan(area(t));
  // Larger means stronger as well, by the same share.
  const { fab3, oldFab3 } = MODULES;
  expect(fab3.integrity / oldFab3.integrity).toBeCloseTo(area('fab3') / area('oldFab3'), 1);
  // Not heavier: a loaded ship with one large thruster and nothing else to push would miss a corner and go round again.
  expect(fab3.mass).toBe(oldFab3.mass);
});

it('gives every operator a cell of its own inside the room, whichever way it is turned', () => {
  for (const type of MODULE_TYPES)
    for (const rot of [0, 1, 2, 3] as const) {
      const room = { type, x: 5, y: -4, rot };
      const inside = new Set(cellsOf(room).map((c) => c.x + ' ' + c.y));
      const cells = (MODULES[type].posts ?? []).map((post) => spotIn(room, post)).map(({ x, y }) => Math.ceil(x) - 1 + ' ' + (Math.ceil(y) - 1));
      expect(cells.every((c) => inside.has(c)), type).toBe(true);
      expect(new Set(cells).size, type).toBe(cells.length);
    }
});

it('opens the large room to every corridor cell beside it, on each of its sides', () => {
  for (const [hall, rot] of [[row(-1, 0, 3), 0], [row(3, 0, 3), 0], [[0, 1, 2].map((y) => at('corridor', -1, y)), 0], [[0, 1, 2].map((y) => at('corridor', 4, y)), 2], [row(4, 0, 2), 1]] as const) {
    const design = [...hall, at('fab3', 0, 0, rot)];
    const doors = doorsOf(design).filter((d) => d.b === hall.length);
    expect(doors.map((d) => d.kind)).toEqual(hall.map(() => 'door'));
    // Each leads from its corridor into a cell of the room.
    const inside = new Set(cellsOf(design.at(-1)!).map((c) => c.x + ' ' + c.y));
    for (const { x, y, side } of doors) expect(inside.has(x + STEPS[side].x + ' ' + (y + STEPS[side].y))).toBe(true);
  }
  // Where the builder puts it first, it has a way in and nothing is in the way.
  const ship = renew(STARTER.modules);
  const spot = suggested('fab3', ship);
  expect(inspect([...ship, spot]).issues).toEqual([]);
});

it('opens a match from before with every room as large as it was, and goes on as if nothing had happened', async () => {
  const { state, ship } = old();
  const store = new MemoryStore();
  const authority = await reopen(asBefore(state), EARLIER, store);
  const again = same(authority.state, ship);
  expect(rooms(again)).toEqual(rooms(ship));
  expect(hashOf(authority.state)).toBe(hashOf(state));
  for (let i = 0; i < 400; i++) {
    step(state);
    authority.tick();
  }
  expect(hashOf(authority.state)).toBe(hashOf(state));
  expect(problems(authority.state)).toEqual([]);
  expect(rooms(again)).toEqual(rooms(ship));
  // Saved and opened once more, now by these rules.
  await authority.flush(true);
  const later = await Authority.restore(store, state.match);
  expect(hashOf(later.state)).toBe(hashOf(state));
  // 0.15 and older versions know no such room. They look at the beginning of the mark and say that it is not theirs.
  const mark = (await store.load(state.match))!.checkpoint!.rules;
  expect(mark).toBe(RULES);
  expect(mark.startsWith('10.')).toBe(false);
});

it('takes every match from before the new sizes for an old one', () => {
  // Fixed by the release of 0.16.0, whose rules are 25.
  for (const [, { until }] of OLD) expect(until).toBe(24);
});

it('goes on with a match that 0.15.3 saved, and takes no room, goods or money from it', async () => {
  // Written by that version itself: a Fabricator III at work and one with half its parts, a ship that is only begun, offers
  // at the exchange, and two orders after the last full copy.
  const row = JSON.parse(gunzipSync(readFileSync(new URL('./saves/0.15.3.json.gz', import.meta.url))).toString()) as { slot: Slot; checkpoint: Checkpoint; journal: Entry[] };
  const { slot, checkpoint, journal } = row;
  expect(checkpoint.rules).toBe('10.21');
  expect(journal.filter((e) => e.action)).toHaveLength(2);
  const store = new MemoryStore();
  await store.commit(slot.match, { slot, checkpoint });
  await store.commit(slot.match, { journal });
  // Under other rules those two orders might lead somewhere else, so it goes back to the copy, a few seconds.
  expect(goesBack(row)).toBe(journal.at(-1)!.tick - checkpoint.tick);
  const authority = await Authority.restore(store, slot.match);
  const { state } = authority;
  expect(state.tick).toBe(checkpoint.tick);
  expect(authority.next(0)).toBe(1);
  // What was saved, but for the name of that one room, a place for goods that are new, and stations in place of the depot.
  const was = JSON.parse(checkpoint.state) as State;
  openOlder(was, 21);
  upgrade(was);
  expect(JSON.parse(asBefore(state))).toEqual(was);
  expect(problems(state)).toEqual([]);
  const [works, yard, site] = state.hulls.slice(1);
  const third = works.parts.find((p) => p.type === 'oldFab3')!;
  expect(third.fab!.left).toBeGreaterThan(0);
  const half = yard.ghosts.find((g) => g.type === 'oldFab3')!;
  expect(half.made.some(Boolean)).toBe(true);
  expect(site.foundation).toBe(true);

  const before = [works, yard, site].map((h) => rooms(h));
  const made = new Map([yard, site].flatMap((h) => h.ghosts.map((g) => [g.id, [...g.made]])));
  const produced = [...state.ledger.produced];
  const money = JSON.stringify(state.accounts[0].cash);
  for (let i = 0; i < 900; i++) {
    authority.tick();
    for (const ghost of [yard, site].flatMap((h) => h.ghosts)) ghost.made.forEach((n, g) => expect(n).toBeGreaterThanOrEqual(made.get(ghost.id)![g]));
  }
  expect(problems(state)).toEqual([]);
  expect(JSON.stringify(state.accounts[0].cash)).toBe(money);
  [works, yard, site].forEach((h, i) => expect(rooms(h)).toEqual(expect.arrayContaining(before[i])));
  const radar = GOODS.indexOf('radar');
  expect(state.ledger.produced[radar]).toBeGreaterThan(produced[radar]);
  // What the other one still lacks is counted at the former price, and then it stands there in its former size.
  const rest = MODULES.oldFab3.bom as Stock;
  for (const [good, n] of Object.entries(rest) as [Good, number][]) {
    const g = GOODS.indexOf(good),
      lack = n - half.made[g];
    let left = lack;
    for (const part of yard.parts) if (left && part.store) left -= put(part, g, left);
    expect(left).toBe(0);
    state.ledger.start[g] += lack;
  }
  for (let i = 0; i < 3000 && yard.ghosts.length; i++) authority.tick();
  expect(yard.parts.find((p) => p.id === half.id)).toMatchObject({ type: 'oldFab3', x: half.x, y: half.y });
  expect(problems(state)).toEqual([]);
  await authority.flush(true);
  expect(hashOf((await Authority.restore(store, slot.match)).state)).toBe(hashOf(state));
});

it('leaves a match of these rules alone', async () => {
  const scene = new Scene();
  scene.ship([...HOME.filter((m) => m.type !== 'oldFab3' && m.type !== 'reactor'), at('fab3', -1, 6)]);
  const authority = await reopen(JSON.stringify(scene.state), RULES);
  expect(hashOf(authority.state)).toBe(hashOf(scene.state));
});

it('lets a room of the old size be moved, repaired, built again after a hit and taken away', () => {
  const { scene, state, ship } = old();
  const own = () => scene.part(ship, 'oldFab3');
  const { id } = own();
  // Beside the corridor at the back.
  const spot = { x: -8, y: 3, rot: 1 as const };
  expect(scene.refit(ship, (d) => d.map((m) => (m.id === id ? { ...m, ...spot } : m)))).toMatchObject({ ok: true });
  scene.until(() => own().x === spot.x);
  expect(own()).toMatchObject({ id, ...spot, move: null });
  hurt(state, ship, own(), 100, partCentre(ship, own()));
  expect(own().hp).toBe(MODULES.oldFab3.integrity - 100);
  scene.until(() => own().hp === MODULES.oldFab3.integrity);
  // Shot away it leaves a plan of its own size, and the bots build that.
  scene.give(ship, { steel: 12, truss: 12, control: 12, motor: 8 });
  hurt(state, ship, own(), 9999, partCentre(ship, own()));
  expect(ship.ghosts).toMatchObject([{ type: 'oldFab3', ...spot, lost: true }]);
  scene.until(own);
  expect(own()).toMatchObject(spot);
  expect(scene.refit(ship, (d) => d.filter((m) => m.type !== 'oldFab3'))).toMatchObject({ ok: true });
  scene.until(() => !own());
  // Gone is gone.
  expect(scene.add(ship, at('oldFab3', -1, 6))).toMatchObject({ ok: false, code: 'badLayout', layout: 'oldRoom' });
  expect(scene.do({ type: 'buildShip', near: ship.id, x: ship.x, y: ship.y + 60_000, heading: 0, blueprint: { name: 'Old', modules: HOME } })).toMatchObject({ ok: false, code: 'badLayout', layout: 'oldRoom' });
});

it('offers only what can be built', () => {
  const all = Object.entries(OLD_ROOMS) as [ModuleType, { now: ModuleType }][];
  expect(BUILDABLE).toHaveLength(MODULE_TYPES.length - all.length);
  for (const [type, { now }] of all) {
    expect(BUILDABLE).not.toContain(type);
    expect(BUILDABLE).toContain(now);
  }
  for (const [type, { now }] of OLD) expect(MODULES[type].name).toBe(MODULES[now].name);
});

const see = (scene: Scene, ship: Hull) => JSON.parse(JSON.stringify(scene.own(ship))) as OwnShipView;
it('goes on with a draft from before without losing the room', () => {
  const { scene, ship } = old();
  const own = see(scene, ship);
  const { id } = scene.part(ship, 'oldFab3');
  const view = scene.view();
  const before = new Plan(view, ship.id, 'refit', intended(own));
  // What 0.15 kept: the room under its present name, with one change somewhere else and one new room.
  const said = (list: readonly Piece[]) => list.map((p) => ({ ...p, type: p.type === 'oldFab3' ? 'fab3' : p.type }));
  const work = (list: readonly Piece[]) => JSON.stringify({ name: 'Extra', original: said(before.original), pieces: said(list) });
  const room = (plan: Plan) => plan.pieces.find((p) => p.id === id);
  const open = (list: readonly Piece[]) => {
    kept.set(before.key, work(list));
    const plan = new Plan(view, ship.id, 'refit', intended(own));
    plan.follow(own);
    expect(plan.stale(own)).toBe(false);
    return plan;
  };
  const added: Piece = { type: 'radar', x: -6, y: 3, rot: 0 };
  let plan = open([...before.pieces, added]);
  expect(room(plan)).toMatchObject({ type: 'oldFab3', x: -1, y: 6 });
  expect(plan.change).toMatchObject({ remove: [], move: [], add: [placed(added)] });
  plan = open(before.pieces.map((p) => (p.id === id ? { ...p, x: -8, y: 3 } : p)));
  expect(room(plan)).toMatchObject({ type: 'oldFab3', x: -8, y: 3 });
  expect(plan.change).toMatchObject({ remove: [], add: [], move: [{ id }] });
  plan = open(before.pieces.filter((p) => p.id !== id));
  expect(plan.change).toMatchObject({ remove: [id], add: [], move: [] });
});

it('opens a blueprint from before with every room, and says what no longer fits', () => {
  const said = HOME.map((m): Piece => ({ ...m, type: m.type === 'oldFab3' ? 'fab3' : m.type }));
  // Its storage rooms are smaller now, which is never in the way.
  const today = renew(said);
  const { problem, marked, report } = validate(today, 'design');
  expect(problem).toBe('Rooms overlap. Drag one clear.');
  expect(marked.size).toBeGreaterThan(0);
  // The reactor beside it lies where the room is wider now.
  expect(report.issues.filter((i) => i.code === 'overlap').map((i) => today[i.at!].type)).toEqual(['reactor']);
  expect(validate(renew(said.filter((m) => m.type !== 'reactor' || m.x !== 2)), 'design').problem).toBe('');
  // One that was saved from a ship with the old room asks for the new one, in plain words.
  expect(validate(HOME.map(placed), 'design').problem).toMatch(/no longer built in this size/);
  // Laid over the ship it came from, the room that stands there stays, whatever the blueprint calls it.
  const { scene, ship } = old();
  const base = intended(see(scene, ship));
  for (const design of [said, HOME]) {
    const laid = layOver(base, design);
    expect(laid.find((p) => p.id === scene.part(ship, 'oldFab3').id)).toMatchObject({ type: 'oldFab3', x: -1, y: 6 });
    expect(laid.every((p) => p.id !== undefined)).toBe(true);
    expect(validate(laid, 'refit', base).problem).toBe('');
  }
});

it('saves a ship with an old room as a blueprint of today, which can be built and laid over the ship again', () => {
  const { scene, ship } = old();
  const own = see(scene, ship);
  const all = intended(own);
  const standing = scene.part(ship, 'oldFab3').id;
  const save = (pieces: Piece[]) => {
    writeDesign({ id: 'a', name: 'Mine', pieces });
    return readDesign('a')!.pieces;
  };
  const big = (pieces: Placed[]) => pieces.find((p) => p.type === 'fab3');
  // Rooms on both sides: nothing is left out, and the builder says what is in the way.
  const tight = save(all);
  expect(tight).toHaveLength(all.length);
  expect(tight.some((p) => p.type === 'oldFab3')).toBe(false);
  expect(validate(tight, 'design').problem).toBe('Rooms overlap. Drag one clear.');
  // One free side is enough. It grows to that one.
  const side = { reactor: all.filter((p) => p.type !== 'reactor' || p.y !== 6), storage: all.filter((p) => p.type !== 'storage' || p.y !== 6) };
  for (const [gone, x] of [['reactor', -1], ['storage', -2]] as const) {
    expect(side[gone]).toHaveLength(all.length - 1);
    const design = save(side[gone]);
    expect(big(design)).toEqual({ type: 'fab3', x, y: 6, rot: 0 });
    expect(validate(design, 'design').problem).toBe('');
    // The ship that it comes from keeps its room as it is.
    const laid = layOver(all, design);
    expect(laid.find((p) => p.id === standing)).toMatchObject({ type: 'oldFab3', x: -1, y: 6 });
    expect(validate(laid, 'refit', all).problem).toBe('');
    scene.give(ship, coreBill(design, scene.state.project));
    expect(scene.do({ type: 'buildShip', near: ship.id, x: ship.x + (gone === 'reactor' ? 0 : 30_000), y: ship.y + (gone === 'reactor' ? 24_000 : 0), heading: 0, blueprint: { name: 'Again', modules: design } })).toMatchObject({ ok: true });
  }
});

it('lets a rival count its old room, so that it builds no second one', () => {
  const next = (type: 'fab3' | 'oldFab3' | null) => {
    const scene = new Scene({ players: 2 });
    const ship = scene.ship([...HOME.filter((m) => !['oldFab3', 'reactor'].includes(m.type) || m.y < 6), ...(type ? [at(type, -1, 6)] : [])], { cargo: { steel: 60 } });
    const plan = survey(scene.view(), { ...newMind(), ship: ship.id })!;
    expect(plan.id).toBe(ship.id);
    // It looks only a few steps ahead, so ask for all that is left.
    return Object.keys(plan.whole).length + '/' + JSON.stringify(plan.whole);
  };
  expect(next('oldFab3')).toBe(next('fab3'));
  expect(next(null)).not.toBe(next('fab3'));
});
