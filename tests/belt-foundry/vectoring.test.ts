import { expect, it } from 'vitest';
import { CELL, DRAG, NOZZLE_LIMIT, TURN, type ShipView } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { planOf } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { replayStep39, replayStep38, step } from '../../src/games/belt-foundry/core/step';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { still } from './flight-lab';

const launch = (side = 1) => {
  const { state, hull } = still('starter');
  const order = perform(state, 0, {
    type: 'move', ship: hull.id, x: hull.x + 180 * CELL, y: hull.y + side * 90 * CELL, heading: 0, queue: false,
  });
  expect(order.ok).toBe(true);
  return { state, hull };
};

it('steers each paid push on either side of centre, then centres every bell at rest', () => {
  expect(NOZZLE_LIMIT * 360 / TURN).toBe(10);
  expect(DRAG).toEqual({ still: 1 / 80, each: 1 / (2200 * CELL) });
  const seen = new Set<number>();
  let different = false;
  for (const side of [-1, 1]) {
    const { state, hull } = launch(side);
    const { thrusters } = planOf(hull);
    for (let i = 0; i < 1600 && hull.route.length; i++) {
      step(state);
      const active = thrusters.filter(t => t.push);
      if (new Set(active.map(t => t.swing)).size > 1) different = true;
      for (const t of thrusters) {
        expect(Math.abs(t.swing)).toBeLessThanOrEqual(t.push ? 1 : 0);
        seen.add(Math.sign(t.swing));
      }
    }
    expect(hull.route).toHaveLength(0);
    for (let i = 0; i < 100; i++) step(state);
    expect(thrusters.every(t => !t.push && !t.swing)).toBe(true);
  }
  expect([...seen].sort()).toEqual([-1, 0, 1]);
  expect(different).toBe(true);
});

const burns = (s: ShipView) => Object.values(s.modules).flatMap(m => m.burn ? [m.burn] : []);

it.each(['warp', 'colony'] as const)('sends the actual individual angles to the guest pilot and host observer in %s', async mode => {
  const table = openTable();
  await table.start({ mode, rivals: 0 }, state => {
    state.rocks = [];
    state.arrivals = [];
    for (const c of state.corps) c.finds = [];
    for (const h of state.hulls) if (h.owner <= 1)
      Object.assign(h, { x: (h.owner - 1) * 30 * CELL, y: 300 * CELL, heading: 0 });
  });
  const state = (table.host as unknown as { authority: Authority }).authority.state;
  const ship = state.hulls.find(h => h.owner === 1)!;
  const sent = table.guest.send({ type: 'move', ship: ship.id, x: 180 * CELL, y: 390 * CELL, heading: 0, queue: false });
  const live = new Map<number, number[][]>();
  let found = false;
  for (let i = 0; i < 70; i++) {
    await table.advance(1);
    live.set(state.tick, planOf(ship).thrusters.map(p => [p.push ? Math.max(1, Math.round(p.push * 3)) : 0, p.swing]));
    const guest = table.guest.view!;
    const packet = burns(guest.ships[ship.id]);
    if (!packet.some(([, a]) => a && Math.abs(a) < 1)) continue;
    expect(guest.ships[ship.id].own).toBe(true);
    expect(packet).toEqual(live.get(guest.tick));
    const host = table.host.view!;
    expect(host.ships[ship.id].own).toBe(false);
    expect(burns(host.ships[ship.id])).toEqual(live.get(host.tick));
    found = true;
    break;
  }
  expect(await sent).toMatchObject({ ok: true });
  expect(found).toBe(true);
  const saved = hashOf(state);
  await table.host.close();
  await table.reopenHost();
  expect(hashOf((table.host as unknown as { authority: Authority }).authority.state)).toBe(saved);
}, 30_000);

it.each(['19.38', '19.39', RULES])('finishes the %s flight journal with the original pilot, then checkpoints the new rules', async rules => {
  const { state } = launch();
  const { match } = state;
  const store = new MemoryStore();
  const checkpoint = { state: JSON.stringify(state), tick: 0, after: 0, seats: [{ last: 0, receipts: [] }], rules };
  const journal = [{ n: 1, tick: 50, action: null }];
  await store.commit(match, {
    slot: { match, mode: 'solo', title: '', phase: 'playing', tick: 0, updated: 0, names: ['P'], devices: [] },
    checkpoint, journal,
  });
  expect(goesBack({ checkpoint, journal })).toBe(0);
  const restored = await Authority.restore(store, match);
  const other = structuredClone(state);
  for (let i = 0; i < 50; i++) {
    (rules === '19.38' ? replayStep38 : replayStep39)(state);
    step(other);
  }
  expect(hashOf(other)).not.toEqual(hashOf(state));
  const expected = rules === RULES ? other : state;
  expect(hashOf(restored.state)).toEqual(hashOf(expected));
  restored.tick();
  step(expected);
  await restored.flush();
  expect((await store.load(match))!.checkpoint!.rules).toBe(RULES);
  const next = await Authority.restore(store, match);
  expect(hashOf(next.state)).toEqual(hashOf(expected));
});
