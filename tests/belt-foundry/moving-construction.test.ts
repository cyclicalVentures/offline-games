import { describe, expect, it } from 'vitest';
import { CELL, TURN, centreOf, inspect, payloadHash, toWorld, type Command } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { handlingNow } from '../../src/games/belt-foundry/core/flight';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre, planOf } from '../../src/games/belt-foundry/core/hull';
import { blockedRoom, hullShape } from '../../src/games/belt-foundry/core/physics';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/first/growth';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { withRefit46 } from '../../src/games/belt-foundry/core/worksite';
import { park } from './colony/people-ships';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { renew } from '../../src/games/belt-foundry/ui/plan';
import { Scene, UNARMED, at } from './scene';

const motion = ({ x, y, heading, vx, vy, spin }: Hull) => ({ x, y, heading, vx, vy, spin });
const way = (h: Hull) => h.route.map(({ x, y, kind, heading, target }) => ({ x, y, kind, heading, target }));
const hall = at('corridor', -5, 3);
const yard = [...UNARMED.modules, ...GROWTH.find((s) => s.name === 'more storage')!.modules];
const blueprint = { name: 'Tender', modules: renew(UNARMED.modules) };
const turn = TURN / 360;
function setup(mode: 'colony' | 'warp', seat = 0) {
  const scene = new Scene({ mode, players: seat + 1 });
  const parent = scene.ship(yard, { seat });
  Object.assign(parent, { x: 0, y: 330 * CELL, heading: 0, collect: false });
  scene.give(parent, inspect(blueprint.modules, scene.state.project).bom);
  for (const part of planOf(parent).thrusters)
    scene.ok({ type: 'setActive', module: part.id, ship: parent.id, on: false }, seat);
  const order = { type: 'buildShip' as const, near: parent.id, x: 28 * CELL, y: parent.y, heading: 0, blueprint };
  return { scene, state: scene.state, parent, order };
}
async function save(scene: Scene) {
  const store = new MemoryStore();
  const { state } = scene;
  const host = new Authority(state, state.corps.map(() => ({ last: 0, receipts: [] })), {
    match: state.match, title: '', mode: 'host', names: ['A', 'B'], updated: 0, tick: state.tick, phase: 'playing', devices: [],
  }, store);
  await host.flush(true);
  return { host, store };
}
function request(scene: Scene, seat: number, seq: number, command: Command) {
  return { match: scene.state.match, seat, seq, id: 'build-' + seq, hash: payloadHash(command), command };
}

describe.each(['warp', 'colony'] as const)('construction underway in %s', (mode) => {
  it('edits an accelerating hull in its own frame and replans both legs without a jump', () => {
    const scene = new Scene({ mode });
    const h = scene.ship(UNARMED.modules, { cargo: { steel: 20 } });
    Object.assign(h, { x: 0, y: 330 * CELL, heading: 0 });
    for (const [i, x] of [300, 550].entries())
      scene.ok({ type: 'move', ship: h.id, x: x * CELL, y: h.y, heading: 0, queue: !!i });
    scene.until(() => h.vx > 3 * CELL, 350);
    expect(scene.own(h).launchBlocked).toBe(true);
    const before = motion(h), orders = way(h), shape = hullShape(h);
    const reactor = scene.part(h, 'reactor');
    const fixed = partCentre(h, reactor);
    expect(scene.add(h, hall)).toMatchObject({ ok: true, made: { ghosts: [] } });
    expect(motion(h)).toEqual(before);
    expect(partCentre(h, reactor)).toEqual(fixed);
    expect(way(h)).toEqual(orders);
    expect(h.route[0].course).toBeUndefined();
    expect(hullShape(h).mass).toBeGreaterThan(shape.mass);
    expect(hullShape(h).inertia).not.toBe(shape.inertia);
    expect(hullShape(h).solid(hall.x, hall.y)).toBe(true);
    expect(scene.stock(h, 'steel')).toBe(18);
    scene.until(() => !h.route.length, 2600);
    expect(Math.abs(h.x - orders[1].x)).toBeLessThan(CELL);
  });

  it('moves a loaded room while turning and rejects a damaged move and a blocked nozzle', () => {
    const scene = new Scene({ mode });
    const h = scene.ship(UNARMED.modules, { cargo: { steel: 32 } });
    Object.assign(h, { x: 0, y: 330 * CELL, heading: TURN / 7, spin: 8 * turn, vx: 11 * CELL });
    const store = scene.part(h, 'smallStorage');
    const before = motion(h), stock = structuredClone(store.store);
    const relocate = (y: number) => scene.refit(h, (d) => d.map((m) => m.id === store.id ? { ...m, x: -5, y } : m));
    expect(relocate(3)).toMatchObject({ ok: true });
    expect(store).toMatchObject({ x: -5, y: 3, store: stock });
    expect(motion(h)).toEqual(before);
    expect(scene.add(h, at('corridor', -8, -2))).toMatchObject({ ok: false, code: 'badLayout' });
    hurt(scene.state, h, store, 1, { x: h.x, y: h.y + 20 * CELL });
    expect(relocate(3)).toMatchObject({ ok: false, code: 'nothingToDo' });
    expect(scene.refit(h, (d) => d.map((m) => m.id === store.id ? { ...m, rot: 1 } : m)))
      .toMatchObject({ ok: false, code: 'damagedMove' });
    scene.run(5);
  });

  it('makes the missing steel with real onboard bot traffic and finishes at cruising speed', () => {
    const scene = new Scene({ mode });
    const layout = [...UNARMED.modules, at('fab1', -5, -4)];
    expect(inspect(layout).buildable).toBe(true);
    const h = scene.ship(layout, { cargo: { iron: 6, carbon: 2 } });
    Object.assign(h, { x: 0, y: 330 * CELL, heading: 0, vx: 10 * CELL });
    for (const part of planOf(h).thrusters) scene.ok({ type: 'setActive', module: part.id, ship: h.id, on: false });
    const rooms = [hall, at('corridor', -5, 4), at('corridor', -5, 5)];
    expect(scene.add(h, ...rooms)).toMatchObject({ ok: true, made: { built: [] } });
    expect(h.ghosts).toHaveLength(3);
    scene.ok({ type: 'setRecipe', ship: h.id, module: scene.part(h, 'fab1').id, good: 'steel', limit: 6 });
    const crew = scene.state.corps[h.owner].bots.filter((bot) => bot.home === h.id);
    scene.until(() => crew.some((bot) => bot.job?.task === 'supply' && bot.n > 0), 250);
    expect(crew.every((bot) => bot.at.on === 'hull')).toBe(true);
    scene.until(() => !h.ghosts.length, 800);
    expect(h.vx).toBeGreaterThan(2.5 * CELL);
    expect(h.parts).toHaveLength(layout.length + rooms.length);
    for (const room of rooms) expect(hullShape(h).solid(room.x, room.y)).toBe(true);
    expect(scene.stock(h, 'steel')).toBe(0);
    expect(scene.stock(h, 'iron')).toBe(0);
    expect(scene.stock(h, 'carbon')).toBe(0);
  });

  it('relocates a firing engine and uses its new arm, mass and clearance for the rest of the trip', () => {
    const scene = new Scene({ mode });
    const h = scene.ship(UNARMED.modules, { cargo: { steel: 2 } });
    Object.assign(h, { x: 0, y: 330 * CELL, heading: 0 });
    const engine = planOf(h).thrusters.find((m) => m.y === 2)!;
    scene.ok({ type: 'move', ship: h.id, x: 320 * CELL, y: h.y, heading: 0, queue: false });
    scene.until(() => engine.push > 0 && h.vx > 2 * CELL, 350);
    const old = handlingNow(h), pose = motion(h), energy = engine.energy;
    expect(scene.refit(h, (d) => [
      ...d.map((m) => m.id === engine.id ? { ...m, y: 3 } : m), { ...hall, id: null },
    ])).toMatchObject({ ok: true, made: { ghosts: [] } });
    expect(motion(h)).toEqual(pose);
    expect(engine).toMatchObject({ y: 3, energy, push: 0, swing: 0 });
    expect(planOf(h).choked).toHaveLength(0);
    expect(handlingNow(h).inertia).not.toBe(old.inertia);
    expect(handlingNow(h).centre).not.toEqual(old.centre);
    expect(h.route).toHaveLength(1);
    scene.until(() => engine.push > 0, 260);
    scene.until(() => !h.route.length, 1600);
    expect(Math.abs(h.x - 320 * CELL)).toBeLessThan(CELL);
  });

  it('rechecks a delayed room against a rotated hull before taking any material', () => {
    const scene = new Scene({ mode });
    const h = scene.ship(UNARMED.modules);
    Object.assign(h, { x: 0, y: 330 * CELL, heading: 0, vx: 7 * CELL });
    expect(scene.add(h, hall)).toMatchObject({ ok: true });
    expect(Object.values(scene.own(h).ghosts)[0].waits).toBe('materials');
    const spot = toWorld(h, h.pivot, centreOf(hall));
    const other = scene.ship([at('command', 0, 0)]);
    Object.assign(other, { x: spot.x, y: spot.y + 1.75 * CELL, heading: TURN / 8, vx: h.vx });
    expect(blockedRoom(scene.state, h, hall)).toBe(true);
    scene.give(h, { steel: 2 });
    scene.run(6);
    expect(Object.values(scene.own(h).ghosts)[0]?.waits).toBe('space');
    expect(scene.stock(h, 'steel')).toBe(2);
    other.y += 12 * CELL;
    scene.until(() => !h.ghosts.length, 10);
    expect(h.vx).toBeGreaterThan(2 * CELL);
    expect(scene.stock(h, 'steel')).toBe(0);
  });

  it('checks translation, rotation, site velocity and separation before creating a new hull', () => {
    const { scene, state, parent, order } = setup(mode);
    const ids = [state.nextBody, state.nextModule, state.hulls.length];
    const steel = scene.stock(parent, 'steel');
    parent.vx = 2 * CELL + 1;
    expect(scene.do(order)).toMatchObject({ ok: false, code: 'launchSpeed' });
    parent.vx = 0;
    parent.spin = -turn - 1;
    expect(scene.do(order)).toMatchObject({ ok: false, code: 'launchSpeed' });
    parent.vy = 2 * CELL;
    parent.spin = turn;
    expect(scene.do({ ...order, x: 38 * CELL })).toMatchObject({ ok: false, code: 'siteSpeed' });
    parent.vy = CELL;
    expect(scene.do({ ...order, x: CELL })).toMatchObject({ ok: false, code: 'obstructed' });
    expect([state.nextBody, state.nextModule, state.hulls.length]).toEqual(ids);
    const centre = toWorld(parent, parent.pivot, hullShape(parent).centre);
    scene.ok(order);
    const h = state.hulls.at(-1)!;
    expect(h.vx).toBeCloseTo(-Math.PI / 180 * (order.y - centre.y), 8);
    expect(h.vy).toBeCloseTo(CELL + Math.PI / 180 * (order.x - centre.x), 8);
    expect(h.spin).toBe(0);
    expect(scene.stock(parent, 'steel')).toBe(steel);
    scene.run(8);
    expect(h.parts).toHaveLength(0);
    expect(h.y).toBeGreaterThan(order.y + CELL);
    expect(h.y - parent.y).toBeGreaterThan(0);
  });

  it('does not fund a new core from a donor passing the site too fast or on the far side of the builder', () => {
    const { scene, parent, order, state } = setup(mode);
    scene.strip(parent);
    const donor = scene.ship(yard);
    scene.give(donor, inspect(blueprint.modules, state.project).bom);
    Object.assign(donor, { x: 15 * CELL, y: parent.y + 20 * CELL, heading: 0, vy: -1.7 * CELL });
    parent.spin = turn;
    expect(scene.do(order)).toMatchObject({ ok: false, code: 'coreShort' });
    donor.vy = 0;
    donor.x = -30 * CELL;
    expect(scene.do(order)).toMatchObject({ ok: false, code: 'coreShort' });
    donor.x = 15 * CELL;
    scene.ok(order);
    const h = state.hulls.at(-1)!;
    expect(h.parts).toHaveLength(0);
    scene.until(() => h.parts.length > 0, 500);
    expect(h.parts[0].type).toBe('command');
  });

  it('carries the core to a coasting foundation, replays a guest order and resumes a mid-flight save', async () => {
    const { scene, parent, state, order } = setup(mode, 1);
    parent.vx = 2 * CELL;
    expect(scene.own(parent).launchBlocked).toBeFalsy();
    const { host, store } = await save(scene);
    const ask = request(scene, 1, 1, order);
    expect(await host.submit(0, ask)).toMatchObject({ ok: false, code: 'wrongSeat' });
    const promise = host.submit(1, ask);
    await host.flush();
    const receipt = await promise;
    expect(receipt.ok).toBe(true);
    const h = state.hulls.at(-1)!;
    expect(h.vx).toBe(parent.vx);
    expect(h.ghosts.every((g) => !g.made.some(Boolean))).toBe(true);
    for (let i = 0; i < 30; i++) host.tick();
    await host.flush();
    expect((await store.load(state.match))!.journal.some((e) => e.action)).toBe(true);
    const again = await Authority.restore(store, state.match);
    expect(hashOf(again.state)).toEqual(hashOf(state));
    expect(await again.submit(1, ask)).toEqual(receipt);
    scene.until(() => state.corps[1].bots.some((b) => b.home === parent.id && b.at.on === 'space' && b.n && b.job?.task === 'build'), 200);
    await host.flush(true);
    const restored = await Authority.restore(store, state.match);
    const copy = restored.state.hulls.find((s) => s.id === h.id)!;
    const start = h.x;
    const ticks = scene.until(() => !h.ghosts.length, 4400);
    for (let i = 0; i < ticks; i++) step(restored.state);
    expect(hashOf(restored.state)).toEqual(hashOf(state));
    expect(problems(restored.state)).toEqual([]);
    expect(copy.x).toBeGreaterThan(start);
    expect(copy.parts.length).toBe(blueprint.modules.length);
    expect(copy.foundation).toBe(false);
  });

  it('aborts an outside haul on unsafe relative speed, keeps its cargo and resumes with bots', () => {
    const { scene, parent, state, order } = setup(mode);
    parent.vx = 1.5 * CELL;
    scene.ok(order);
    const h = state.hulls.at(-1)!;
    const carrying = () => state.corps[0].bots.filter((b) => b.home === parent.id && b.job?.task === 'build' && b.at.on === 'space' && b.n);
    scene.until(() => carrying().length > 0, 200);
    const landed = () => h.ghosts.reduce((n, g) => n + g.made.reduce((t, v) => t + v, 0), 0);
    const before = landed();
    parent.vx = -1.5 * CELL;
    scene.run(20);
    expect(carrying()).toHaveLength(0);
    expect(landed()).toBe(before);
    expect(h.parts).toHaveLength(0);
    parent.vx = h.vx;
    scene.until(() => h.parts.length > 0, 800);
    expect(h.parts[0].type).toBe('command');
  });

  it('keeps a plan and its uncollected stock apart until the builder comes back within range', () => {
    const { scene, state, order, parent } = setup(mode);
    parent.vx = 2 * CELL;
    scene.ok({ ...order, x: 43 * CELL });
    const h = state.hulls.at(-1)!;
    // The builder brakes independently. In the frame of the site it is leaving.
    parent.vx = 0;
    scene.run(170);
    expect(h.x - parent.x).toBeGreaterThan(50 * CELL);
    expect(h.parts.length).toBe(0);
    expect(h.ghosts.every((g) => !g.made.some(Boolean))).toBe(true);
    expect(state.corps[0].bots.some((b) => b.job?.task === 'build')).toBe(false);
    // Give the builder an ordinary approach order. It must slow down as well.
    for (const part of planOf(parent).thrusters)
      scene.ok({ type: 'setActive', module: part.id, ship: parent.id, on: true });
    scene.ok({ type: 'move', ship: parent.id, x: 145 * CELL, y: parent.y - 19 * CELL, heading: null, queue: false });
    scene.until(() => h.parts.length > 0, 1100);
    expect(h.parts[0].type).toBe('command');
  });

  it('uses guest commands, keeps the launch restriction private and pauses both views', async () => {
    const table = openTable();
    let live!: State, h!: Hull;
    await table.start({ mode, rivals: 0, seed: 7 }, s => {
      live = s;
      h = s.hulls.find(x => x.owner === 1)!;
      park(s, h, 0);
      park(s, s.hulls[0], 0);
      s.hulls[0].y += 25 * CELL;
      h.vx = 14 * CELL;
    });
    expect(table.guest.view!.ships[h.id]).toMatchObject({ own: true, launchBlocked: true });
    expect(table.host.view!.ships[h.id]).toMatchObject({ own: false });
    expect(table.host.view!.ships[h.id]).not.toHaveProperty('launchBlocked');
    const blocked = table.guest.send({ type: 'buildShip', near: h.id, x: Math.round(h.x + 30 * CELL), y: Math.round(h.y), heading: 0, blueprint });
    await table.advance(4);
    expect(await blocked).toMatchObject({ ok: false, code: 'launchSpeed' });
    const modules = h.parts.map(({ type, x, y, rot, id }) => ({ type, x, y, rot, id }));
    const room = [hall, at('corridor', -5, -3), at('corridor', 0, 1), at('corridor', -1, 1)]
      .find(m => !inspect([...modules, m]).issues.length)!;
    const accepted = table.guest.send({ type: 'refit', ship: h.id, modules: [...modules, { ...room, id: null }] });
    await table.advance(8);
    expect(await accepted).toMatchObject({ ok: true, made: { ghosts: [] } });
    for (const client of [table.host, table.guest])
      expect(Object.keys(client.view!.ships[h.id].modules)).toHaveLength(modules.length + 1);
    table.host.askPause();
    await table.advance(5);
    const frozen = { tick: live.tick, pose: motion(h) };
    await table.advance(30);
    expect({ tick: live.tick, pose: motion(h) }).toEqual(frozen);
    table.host.resume();
    table.guest.resume();
    await table.advance(50); // Three-second network resume countdown.
    expect(live.tick).toBeGreaterThan(frozen.tick);
    await table.guest.close();
    await table.advance(3);
    await table.reopenGuest();
    await table.pair();
    await table.advance(4);
    expect(Object.keys(table.guest.view!.ships[h.id].modules)).toHaveLength(modules.length + 1);
    expect(problems(live)).toEqual([]);
  });

  it('replays an old moving refusal and accepts the next live order on the same ship', async () => {
    const scene = new Scene({ mode });
    const h = scene.ship(UNARMED.modules, { cargo: { steel: 2 } });
    h.vx = 7 * CELL;
    const { store, host } = await save(scene);
    const cmd: Command = { type: 'refit', ship: h.id, modules: [...scene.design(h), { ...hall, id: null }] };
    const old = withRefit46(() => host.submit(0, request(scene, 0, 1, cmd)));
    await host.flush();
    expect(await old).toMatchObject({ ok: false, code: 'moving' });
    const row = (await store.load(scene.state.match))!;
    const legacy = new MemoryStore();
    await legacy.commit(scene.state.match, { slot: row.slot, journal: row.journal, checkpoint: { ...row.checkpoint!, rules: '22.46' } });
    const restored = await Authority.restore(legacy, scene.state.match);
    expect(restored.state.hulls.find((s) => s.id === h.id)!.ghosts).toHaveLength(0);
    const now = restored.submit(0, request(scene, 0, 2, cmd));
    await restored.flush();
    expect(await now).toMatchObject({ ok: true, made: { ghosts: [] } });
    expect(problems(restored.state)).toEqual([]);
  });
});
