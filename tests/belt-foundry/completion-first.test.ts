import { describe, expect, it } from 'vitest';
import { CELL, payloadHash, type OwnShipView, type Stock } from '../../src/games/belt-foundry/shared';
import { bag, pour } from '../../src/games/belt-foundry/core/bag';
import { claimsFor } from '../../src/games/belt-foundry/core/claims';
import { hashOf, inventory } from '../../src/games/belt-foundry/core/audit';
import { assign } from '../../src/games/belt-foundry/core/crew';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { spill } from '../../src/games/belt-foundry/core/rocks';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { step } from '../../src/games/belt-foundry/core/step';
import { replaying47, withBuild47 } from '../../src/games/belt-foundry/core/worksite';
import { Authority, goesBack, RULES } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { plannedRoom } from '../../src/games/belt-foundry/ui/inspection';
import { shipAt } from './colony/people-ships';
import { at, g, Scene } from './scene';

const works = [
  ...Array.from({ length: 13 }, (_, i) => at('corridor', i - 6, 0)),
  at('airlock', 7, 0), at('thruster', -8, 0, 2), at('quarters', -5, -2), at('command', -2, -2),
  at('reactor', 0, -2), at('largeStorage', 2, -2), at('fab2', -4, 1),
];
function yard(mode: 'warp' | 'colony') {
  const scene = new Scene({ mode });
  const { state } = scene;
  const depot = state.world.stations[0];
  const [first, second] = [0, 1].map(i => {
    const h = scene.ship(works);
    Object.assign(h, { x: depot.x - depot.radius - 25 * CELL, y: depot.y + i * 20 * CELL });
    return h;
  });
  const deliver = (stock: Stock) => {
    for (const to of [state.accounts[0].stock[0], state.ledger.stations[0].start, state.ledger.start]) pour(to, bag(stock));
  };
  const add = (h = first, x = 1) => expect(scene.add(h, at('largeStorage', x, 1))).toMatchObject({ ok: true });
  return { scene, first, second, state, deliver, add };
}

describe.each(['warp', 'colony'] as const)('%s completion first', mode => {
  it('funds the oldest room on the later hull before the newer depot withdrawal', () => {
    const { scene, first, second, state, deliver, add } = yard(mode);
    add(second);
    add(first);
    const [a] = first.ghosts;
    const [b] = second.ghosts;
    deliver({ steel: 16 });
    const before = state.accounts[0].cash;
    scene.run(2);
    const { into } = claimsFor(state, state.corps[0]);
    expect(into.get(a.id)?.[g('steel')] ?? 0).toBe(0);
    expect(into.get(b.id)?.[g('steel')]).toBeGreaterThan(0);
    scene.until(() => !second.ghosts.length);
    expect(a.made[g('steel')]).toBe(0);
    expect(first.ghosts).toHaveLength(1);
    deliver({ steel: 16 });
    scene.until(() => !first.ghosts.length);
    expect(state.accounts[0].cash).toBe(before);
    expect(state.accounts[0].stock[0][g('steel')]).toBe(0);
  });

  it('keeps the entire bill together when two crews have only one available carrier each', () => {
    function setup() {
      const y = yard(mode);
      y.add(y.first);
      y.add(y.second);
      y.deliver({ steel: 16 });
      return y;
    }
    function dispatch({ state, first, second }: ReturnType<typeof setup>) {
      const corp = state.corps[0];
      // Two operators and one carrier per ship at the first dispatch.
      for (const h of [first, second])
        assign(state, corp, h, corp.bots.filter(b => b.home === h.id).slice(0, 3));
      const { into } = claimsFor(state, corp);
      return [first, second].map(h => into.get(h.ghosts[0].id)?.[g('steel')] ?? 0);
    }
    const old = setup();
    const split = withBuild47(() => dispatch(old));
    expect(split).toEqual([5, 5]);
    withBuild47(() => old.scene.run(400));
    expect([old.first, old.second].map(h => h.ghosts.length)).toEqual([1, 1]);
    expect(old.first.ghosts[0].made[g('steel')] + old.second.ghosts[0].made[g('steel')]).toBe(16);
    const current = setup();
    expect(dispatch(current)).toEqual([split[0], 0]);
    current.scene.until(() => !current.first.ghosts.length, 400);
    expect(current.second.ghosts[0].made[g('steel')]).toBe(0);
    current.deliver({ steel: 16 });
    current.scene.until(() => !current.second.ghosts.length, 400);
  });

  it('keeps local steel for the older reachable mixed bill while its wire is en route', () => {
    const { scene, first, deliver, add } = yard(mode);
    expect(scene.add(first, at('fab1', 1, 1))).toMatchObject({ ok: true });
    const id = first.ghosts[0].id;
    scene.give(first, { steel: 16 });
    deliver({ wire: 8 });
    add(first, 3);
    expect(first.ghosts).toHaveLength(2);
    scene.until(() => first.parts.some(p => p.id === id));
    expect(first.ghosts.map(p => p.type)).toEqual(['largeStorage']);
    deliver({ steel: 16 });
    scene.until(() => !first.ghosts.length);
  });

  it('reserves both steel and wire for one of two identical bills while a second ship builds independently', () => {
    const { scene, first, second, deliver } = yard(mode);
    expect(scene.add(first, at('fab1', 1, 1))).toMatchObject({ ok: true });
    expect(scene.add(first, at('fab1', 3, 1))).toMatchObject({ ok: true });
    const [oldest, later] = first.ghosts;
    second.y += 260 * CELL;
    expect(scene.add(second, at('fab1', 1, 1))).toMatchObject({ ok: true });
    scene.give(second, { steel: 16, wire: 8 });
    deliver({ steel: 16, wire: 8 });
    const list = scene.own(first).ghosts;
    expect(list[oldest.id].supply?.available).toEqual({ steel: 16, wire: 8 });
    expect(list[later.id].supply?.available).toEqual({});
    scene.run(8);
    expect(second.ghosts).toHaveLength(0);
    scene.until(() => first.parts.some(p => p.id === oldest.id));
    expect(first.ghosts).toHaveLength(1);
    expect(later.made.every(n => !n)).toBe(true);
    deliver({ steel: 16, wire: 8 });
    scene.until(() => !first.ghosts.length);
  });

  it('skips an impossible mixed bill and keeps a complete bill ahead of Make', () => {
    const { scene, first, second, deliver, add } = yard(mode);
    expect(scene.add(first, at('fab1', 1, 1))).toMatchObject({ ok: true });
    add(second);
    deliver({ steel: 16 });
    scene.ok({ type: 'produce', ship: first.id, good: 'truss', kind: 'make', qty: 4 });
    const id = first.ghosts[0].id;
    const next = scene.own(second).ghosts[second.ghosts[0].id];
    expect(next.build).toMatchObject({ rank: 1, status: 'waiting' });
    expect(next.supply?.available).toEqual({ steel: 16 });
    expect(plannedRoom(scene.own(first).ghosts[id])).toContain('Bring 16 steel');
    scene.until(() => !second.ghosts.length);
    expect(first.ghosts[0].made[g('steel')]).toBe(0);
    expect(scene.stock(first, 'truss')).toBe(0);
    deliver({ steel: 16, wire: 8 });
    scene.until(() => !first.ghosts.length);
  });

  it('honors priority through a connecting corridor and does not spend pending transfer stock', () => {
    const { scene, first, second, state, deliver, add } = yard(mode);
    add(second);
    const a = second.ghosts[0];
    expect(scene.refit(first, plan => [...plan, { ...at('smallStorage', 1, 2), id: null },
      { ...at('corridor', 1, 1), id: null }])).toMatchObject({ ok: true });
    const room = first.ghosts.find(p => p.type === 'smallStorage')!;
    const hall = first.ghosts.find(p => p.type === 'corridor')!;
    scene.ok({ type: 'setPriority', ship: first.id, module: room.id, priority: 'high' });
    deliver({ steel: 20 });
    scene.ok({ type: 'transfer', from: 'depot', to: first.id, goods: { steel: 4 } });
    const rooms = scene.own(first).ghosts;
    expect(rooms[hall.id].build?.rank).toBe(1);
    expect(rooms[room.id].build).toMatchObject({ rank: 2, priority: 'high' });
    expect(scene.own(second).ghosts[a.id].supply?.available?.steel).toBe(6);
    scene.until(() => !first.ghosts.length);
    expect(second.ghosts).toHaveLength(1);
    expect(state.corps[0].transfers).toHaveLength(0);
    deliver({ steel: 6 });
    scene.until(() => !second.ghosts.length);
  });

  it('does not promise locked, distant or sealed goods and releases a cancelled pickup', () => {
    const { scene, first, second, state, deliver, add } = yard(mode);
    scene.give(second, { steel: 16 });
    second.y += 160 * CELL;
    add();
    const id = first.ghosts[0].id;
    const available = () => scene.own(first).ghosts[id].supply?.available?.steel ?? 0;
    expect(available()).toBe(0);
    scene.ok({ type: 'setSharing', ship: second.id, on: false });
    second.y -= 160 * CELL;
    expect(available()).toBe(0);
    scene.ok({ type: 'setSharing', ship: second.id, on: true });
    expect(available()).toBe(16);
    scene.run(1);
    hurt(state, second, scene.part(second, 'airlock'), 999, second);
    scene.run(60);
    expect(available()).toBe(0);
    expect(scene.stock(second, 'steel')).toBe(16);
    deliver({ steel: 16 });
    // Colony firms keep producing and consuming goods during this check.
    const steel = g('steel');
    const balance = () => inventory(state)[steel] - state.ledger.produced[steel] + state.ledger.consumed[steel];
    const before = balance();
    scene.until(() => state.corps[0].bots.some(b => b.job?.task === 'build' && 'ghost' in b.job.to && b.job.to.ghost === id && b.n));
    scene.ok({ type: 'cancelRefit', ship: first.id });
    scene.run(220);
    expect(first.parts.some(p => p.id === id)).toBe(false);
    expect(claimsFor(state, state.corps[0]).into.has(id)).toBe(false);
    expect(balance()).toBe(before);
  });

  it('delivers one loose stack directly to the oldest room without general collection', () => {
    const { scene, first, second, state, add } = yard(mode);
    scene.ok({ type: 'setCollect', ship: first.id, on: false });
    scene.ok({ type: 'setCollect', ship: second.id, on: false });
    add(second);
    add(first);
    const steel = g('steel');
    const id = second.ghosts[0].id;
    const at = partCentre(second, scene.part(second, 'airlock'));
    state.ledger.start[steel] += 16;
    spill(state, at, bag({ steel: 16 }));
    scene.until(() => state.corps[0].bots.some(b => b.job?.task === 'build' && b.job.from &&
      'pile' in b.job.from && 'ghost' in b.job.to && b.job.to.ghost === id && b.n));
    expect(claimsFor(state, state.corps[0]).into.has(first.ghosts[0].id)).toBe(false);
    scene.until(() => !second.ghosts.length);
    expect(first.ghosts[0].made[steel]).toBe(0);
    expect(state.piles.filter(p => p.good === steel)).toHaveLength(0);
  });

  it('lets an executable Maintain order use the carbon of a Make order blocked on iron', () => {
    const { scene, first } = yard(mode);
    scene.give(first, { carbon: 2, silica: 4 });
    scene.ok({ type: 'produce', ship: first.id, good: 'steel', kind: 'make', qty: 6 });
    scene.ok({ type: 'produce', ship: first.id, good: 'wafer', kind: 'maintain', qty: 6 });
    scene.run(12);
    expect(scene.part(first, 'fab2').fab?.good).toBe(g('wafer'));
    scene.until(() => scene.stock(first, 'wafer') === 6);
    scene.give(first, { iron: 6, carbon: 2 });
    scene.until(() => scene.stock(first, 'steel') === 6);
  });

  it('persists private guest priority across a dropped session and a host restore', async () => {
    const table = openTable();
    let ship = 0, module = 0;
    await table.start({ mode, rivals: 0 }, state => {
      const h = shipAt(state, 0, works, {}, 1);
      ship = h.id;
      const old = h.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
      expect(perform(state, 1, { type: 'refit', ship,
        modules: [...old, ...[1, 3].map(x => ({ ...at('smallStorage', x, 1), id: null }))] })).toMatchObject({ ok: true });
      module = h.ghosts[1].id;
    });
    try {
      const own = () => (table.guest.view!.ships[ship] as OwnShipView).ghosts[module];
      expect(own().build?.rank).toBe(2);
      const command = { type: 'setPriority', ship, module, priority: 'high' } as const;
      const other = table.host.send(command), answer = table.guest.send(command);
      await table.advance(10);
      expect(await other).toMatchObject({ ok: false });
      expect(await answer).toMatchObject({ ok: true });
      expect(own().build).toMatchObject({ rank: 1, priority: 'high' });
      expect((table.host.view!.ships[ship] as OwnShipView | undefined)?.ghosts?.[module]?.build).toBeUndefined();
      await table.host.close();
      await table.advance(3);
      await table.reopenHost();
      await table.pair();
      await table.advance(4);
      table.host.resume();
      table.guest.resume();
      await table.advance(30);
      expect(own().build).toMatchObject({ rank: 1, priority: 'high' });
    } finally {
      await table.guest.close();
      await table.host.close();
    }
  });
});

it('finishes 24.47 with the original per-crew order and resumes without replaying a priority change twice', async () => {
  const { state, first, second, deliver, add } = yard('warp');
  add(second);
  add(first);
  deliver({ steel: 16 });
  const store = new MemoryStore();
  const { match } = state;
  await store.commit(match, {
    slot: { match, title: '', mode: 'solo', names: [], updated: 0, tick: 0, phase: 'playing', devices: [] },
    checkpoint: { state: JSON.stringify(state), tick: 0, after: 0, rules: '24.47',
      seats: state.corps.map(() => ({ last: 0, receipts: [] })) },
    journal: [{ n: 1, tick: 8, action: null }],
  });
  expect(goesBack((await store.load(match))!)).toBe(0);
  withBuild47(() => { while (state.tick < 8) step(state); });
  expect(claimsFor(state, state.corps[0]).into.has(first.ghosts[0].id)).toBe(true);
  const host = await Authority.restore(store, match);
  expect(hashOf(host.state)).toBe(hashOf(state));
  expect(replaying47()).toBe(false);
  const command = { type: 'setPriority', ship: second.id, module: second.ghosts[0].id, priority: 'high' } as const;
  const envelope = { command, match, seat: 0, seq: 1, id: 'urgent', hash: payloadHash(command) };
  const pending = host.submit(0, envelope);
  await host.flush(true);
  const receipt = await pending;
  expect(receipt.ok).toBe(true);
  while (host.state.tick < 90) host.tick();
  await host.flush();
  expect((await store.load(match))!.checkpoint!.rules).toBe(RULES);
  const resumed = await Authority.restore(store, match);
  expect(await resumed.submit(0, envelope)).toEqual(receipt);
  expect(hashOf(resumed.state)).toBe(hashOf(host.state));
});
