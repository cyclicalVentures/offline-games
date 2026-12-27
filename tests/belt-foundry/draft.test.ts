import { beforeEach, expect, it, vi } from 'vitest';
import { CELL, MODULES, buildableIn, type ModuleType, type OwnShipView, type View } from '../../src/games/belt-foundry/shared';
import { bag, pour } from '../../src/games/belt-foundry/core/bag';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { assemble } from '../../src/games/belt-foundry/core/match';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import type { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { Plan, intended, placed, suggested, validate } from '../../src/games/belt-foundry/ui/plan';
import { Scene, UNARMED } from './scene';

vi.setConfig({ testTimeout: 60_000 });
/** `DRAFT_SEEDS=100:80` plays more of the random ones. */
const [FROM, SEEDS] = (process.env.DRAFT_SEEDS ?? '1:6').split(':').map(Number);
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});

function site(cargo = { steel: 30, wire: 10 }) {
  const scene = new Scene();
  const hull = scene.ship(UNARMED.modules);
  Object.assign(hull, { x: 0, y: 330 * CELL, collect: false });
  scene.strip(hull);
  scene.give(hull, cargo);
  return { scene, state: scene.state, hull };
}
/** What a phone gets to see. Nothing in it is shared with the host. */
const see = (state: State, hull: Hull) => {
  const view = JSON.parse(JSON.stringify(viewFor(state, hull.owner))) as View;
  return { view, ship: view.ships[hull.id] as OwnShipView };
};
/** Opens the builder like the player does. A draft that was left before is there again. */
function open(state: State, hull: Hull) {
  const { view, ship } = see(state, hull);
  const plan = new Plan(view, hull.id, 'refit', intended(ship));
  plan.follow(ship);
  return plan;
}
const order = (hull: Hull | { id: number }, plan: Plan) => ({
  type: 'refit' as const, ship: hull.id, modules: plan.pieces.map((m) => ({ ...placed(m), id: m.id ?? null })),
});
const add = (plan: Plan, type: ModuleType) => plan.edit([...plan.pieces, { ...suggested(type, plan.pieces) }]);
const without = (plan: Plan, id: number) => plan.edit(plan.pieces.filter((p) => p.id !== id));
const found = (plan: Plan, id: number) => plan.pieces.find((p) => p.id === id);
const sameWork = (plan: Plan) => {
  const { add, move, remove } = plan.change;
  return JSON.parse(JSON.stringify({ add, move, remove }));
};

it('keeps no draft of a ship that was only looked at, and drops an old one like that', () => {
  const { scene, state, hull } = site();
  let plan = open(state, hull);
  add(plan, 'fab3');
  scene.ok(order(hull, plan));
  plan.discard();
  plan = open(state, hull);
  plan.save();
  expect(store.size).toBe(0);
  // Work that was taken back is no draft either.
  add(plan, 'fab1');
  expect(store.size).toBe(1);
  plan.history(true);
  expect(store.size).toBe(0);
  // 0.15.0 kept one each time.
  const { key, pieces, original } = plan;
  store.set(key, JSON.stringify({ name: hull.name, pieces, original }));
  scene.ok({ type: 'cancelRefit', ship: hull.id });
  const { view, ship } = see(state, hull);
  const old = new Plan(view, hull.id, 'refit', intended(ship));
  expect(old.stale(ship)).toBe(true);
  old.follow(ship);
  expect([old.stale(ship), old.touched, store.size]).toEqual([false, false, 0]);
  expect(old.pieces).toEqual(intended(ship));
});

it('puts unfinished work on the ship as it is now', () => {
  const { scene, state, hull } = site();
  let plan = open(state, hull);
  add(plan, 'fab3');
  scene.ok(order(hull, plan));
  plan.discard();
  // Work on top of that plan: one new room, one moved, one gone.
  plan = open(state, hull);
  const drill = hull.parts.find((p) => p.type === 'drill')!, storage = hull.parts.find((p) => p.type === 'smallStorage')!;
  without(plan, drill.id);
  add(plan, 'fab1');
  const spot = suggested('smallStorage', plan.pieces.filter((p) => p.id !== storage.id));
  const far = { ...found(plan, storage.id)!, ...suggested('smallStorage', plan.pieces), id: storage.id };
  expect(spot).toBeDefined();
  plan.edit(plan.pieces.map((p) => (p.id === storage.id ? far : p)));
  const work = sameWork(plan);
  expect([work.add.length, work.move.length, work.remove]).toEqual([1, 1, [drill.id]]);
  // The plan is given up, and a wing is lost.
  scene.ok({ type: 'cancelRefit', ship: hull.id });
  const lost = hull.parts.find((p) => p.type === 'thruster')!;
  hull.parts.splice(hull.parts.indexOf(lost), 1);
  hull.revision++;
  for (const again of [plan, open(state, hull)]) {
    const { ship } = see(state, hull);
    again.follow(ship);
    expect(again.stale(ship)).toBe(false);
    expect(sameWork(again)).toEqual(work);
    // Nothing that is gone comes back, and nothing that is there goes unasked.
    expect(found(again, lost.id)).toBeUndefined();
    for (const id of hull.parts.map((p) => p.id)) if (id !== drill.id) expect(found(again, id), String(id)).toBeDefined();
  }
});

it('takes work back and forth over a change of the ship', () => {
  const { scene, state, hull } = site();
  let plan = open(state, hull);
  add(plan, 'fab3');
  scene.ok(order(hull, plan));
  plan.discard();
  plan = open(state, hull);
  add(plan, 'fab1');
  add(plan, 'radar');
  scene.ok({ type: 'cancelRefit', ship: hull.id });
  const { ship } = see(state, hull);
  plan.follow(ship);
  const types = () => plan.change.add.map((m) => m.type);
  expect(types()).toEqual(['fab1', 'radar']);
  plan.history(true);
  expect(types()).toEqual(['fab1']);
  plan.history(true);
  expect([types(), plan.touched, plan.undo.length]).toEqual([[], false, 0]);
  expect(plan.pieces.map((p) => p.id)).toEqual(intended(ship).map((p) => p.id));
  plan.history(false);
  plan.history(false);
  expect(types()).toEqual(['fab1', 'radar']);
  expect(plan.pieces.some((p) => p.type === 'fab3')).toBe(false);
});

it('never takes away or doubles a room that the player left alone, whatever happens meanwhile', () => {
  const types = buildableIn('warp').filter((t) => MODULES[t].group !== 'project');
  const seen = { followed: 0, sent: 0, refused: {} as Record<string, number> };
  for (let seed = FROM; seed < FROM + SEEDS; seed++) {
    let r = seed * 7919;
    const roll = (n: number) => (r = (r * 48271) % 2147483647) % n;
    const { scene, state, hull } = site({ steel: 60, wire: 20 });
    store.clear();
    let plan = open(state, hull);
    for (let turn = 0; turn < 50; turn++) {
      const what = roll(11);
      if (what < 3) add(plan, types[roll(types.length)]);
      else if (what === 3) without(plan, plan.pieces[roll(plan.pieces.length)]?.id ?? -1);
      else if (what === 4) plan.history(roll(2) > 0);
      else if (what === 5) scene.do({ type: 'cancelRefit', ship: hull.id });
      else if (what === 6 && hull.parts.length > 12) {
        const part = hull.parts.filter((p) => p.type !== 'command')[roll(hull.parts.length - 1)];
        hurt(state, hull, part, 999, partCentre(hull, part));
      } else if (what === 7) plan = open(state, hull);
      for (let i = roll(25); i > 0; i--) step(state);
      if (!state.hulls.includes(hull) || !hull.parts.length) break;
      const { ship } = see(state, hull);
      const wanted = new Set(plan.change.remove);
      if (plan.follow(ship)) seen.followed++;
      expect(plan.stale(ship)).toBe(false);
      const live = intended(ship);
      const numbers = plan.pieces.flatMap((p) => p.id ?? []);
      expect(new Set(numbers).size).toBe(numbers.length);
      expect(numbers.every((id) => live.some((p) => p.id === id))).toBe(true);
      for (const id of plan.change.remove) expect(wanted.has(id), `${seed} ${turn} ${id}`).toBe(true);
      if (what < 8) continue;
      // Back to the last design that can be built.
      while (plan.undo.length && validate(plan.pieces, 'refit', plan.original).problem) plan.history(true);
      if (validate(plan.pieces, 'refit', plan.original).problem) {
        // Nothing left to undo. What Reset does.
        plan.discard();
        plan = open(state, hull);
      }
      if (!plan.touched) continue;
      const before = new Set([...hull.parts.filter((p) => !p.leaving), ...hull.ghosts].map((p) => p.id));
      const gone = new Set(plan.change.remove);
      const answer = scene.do(order(hull, plan));
      if (!answer.ok) {
        seen.refused[answer.code] = (seen.refused[answer.code] ?? 0) + 1;
        continue;
      }
      seen.sent++;
      plan.discard();
      const after = [...hull.parts.filter((p) => !p.leaving), ...hull.ghosts].map((p) => p.id);
      for (const id of before) expect(after.includes(id) || gone.has(id), `${seed} ${turn} room ${id}`).toBe(true);
      plan = open(state, hull);
      expect(plan.touched).toBe(false);
    }
    expect(problems(state)).toEqual([]);
  }
  expect(seen.followed).toBeGreaterThan(SEEDS);
  expect(seen.sent).toBeGreaterThan(SEEDS * 2);
  if (SEEDS > 6) console.log(FROM, JSON.stringify(seen));
  // The host knew every room that was named.
  expect(seen.refused).not.toHaveProperty('noModule');
});

it('goes on for a guest whose answer got lost, after closing the game and coming back, while bots build', async () => {
  const table = openTable();
  let id = 0;
  await table.start({ rivals: 0, seed: 7 }, (state: State) => {
    const hull = assemble(state, 1, 'Extra', UNARMED.modules, { steel: 26, wire: 10 });
    for (const part of hull.parts) pour(state.ledger.start, part.made);
    pour(state.ledger.start, bag({ steel: 26, wire: 10 }));
    Object.assign(hull, { x: 0, y: 330 * CELL, collect: false });
    id = hull.id;
  });
  const real = () => (table.host as unknown as { authority: Authority }).authority.state.hulls.find((h) => h.id === id)!;
  const ship = () => table.guest.view!.ships[id] as OwnShipView;
  const look = () => {
    const plan = new Plan(table.guest.view!, id, 'refit', intended(ship()));
    plan.follow(ship());
    return plan;
  };
  await table.advance(20);
  const plan = look();
  add(plan, 'fab3');
  add(plan, 'corridor');
  // The order arrives. The answer and everything after it does not.
  const watch = table.road.watch;
  table.road.watch = (from) => from === 'guest';
  void table.guest.send(order({ id }, plan)).catch(() => {});
  await table.advance(3);
  table.road.cut();
  table.road.watch = watch;
  const planned = real().ghosts.length + real().parts.length;
  expect(planned).toBe(UNARMED.modules.length + 2);
  // The page closes. The draft is still on the phone.
  expect(store.size).toBe(1);
  await table.guest.close();
  await table.advance(3);
  await table.reopenGuest();
  await table.pair();
  await table.advance(10);
  expect(table.guest.pending).toEqual([]);
  let again = look();
  // It went through, so nothing is left to do, and it is not ordered twice.
  expect([again.touched, store.size]).toEqual([false, 0]);
  expect(again.pieces.length).toBe(planned);
  // New work while bots finish what they can. The numbers stay the ones of the host.
  table.host.resume();
  table.guest.resume();
  add(again, 'plating');
  for (let i = 0; i < 40; i++) {
    await table.advance(10);
    again.follow(ship());
    expect(again.stale(ship())).toBe(false);
    expect(again.change).toMatchObject({ move: [], remove: [], add: [{ type: 'plating' }] });
    if (i === 20) again = look();
  }
  const numbers = () => [...real().parts, ...real().ghosts].map((p) => p.id).sort((a, b) => a - b);
  const before = numbers();
  const answer = table.guest.send(order({ id }, again));
  await table.advance(5);
  expect(await answer).toMatchObject({ ok: true });
  expect(numbers().filter((n) => before.includes(n))).toEqual(before);
  expect(numbers().length).toBe(before.length + 1);
});
