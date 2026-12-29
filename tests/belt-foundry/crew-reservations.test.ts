import { describe, expect, it } from 'vitest';
import { PACKET, STARTER, payloadHash, type Priority } from '../../src/games/belt-foundry/shared';
import { assign, withCrew53 } from '../../src/games/belt-foundry/core/crew';
import { crewOf } from '../../src/games/belt-foundry/core/staff';
import { portsOf } from '../../src/games/belt-foundry/core/ports';
import { drop } from '../../src/games/belt-foundry/core/rocks';
import { needsOf } from '../../src/games/belt-foundry/core/needs';
import { claimsFor } from '../../src/games/belt-foundry/core/claims';
import { buildAllocations } from '../../src/games/belt-foundry/core/build-order';
import { Materials } from '../../src/games/belt-foundry/core/materials';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { step } from '../../src/games/belt-foundry/core/step';
import { startTallies } from '../../src/games/belt-foundry/core/tally';
import { Authority, goesBack, RULES } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { Scene, at, g } from './scene';

function workshop(mode: 'colony' | 'warp', priority: Priority) {
  const scene = new Scene({ mode });
  const { state } = scene;
  const ship = scene.hull();
  const corp = state.corps[0];
  const row = Array.from({ length: 7 }, (_, x) => at('corridor', x - 5, -3));
  expect(scene.add(ship, ...row, at('fab1', -5, -5))).toMatchObject({ ok: true });
  const fab = scene.part(ship, 'fab1');
  scene.strip(ship);
  scene.ok({ type: 'setPriority', ship: ship.id, module: fab.id, priority });
  scene.ok({ type: 'setRecipe', ship: ship.id, module: fab.id, good: 'wire', limit: null });
  scene.drain(fab);
  fab.energy = PACKET * 3;
  state.ledger.energyMade += fab.energy;
  const crew = crewOf(state, ship);
  function loose() {
    const pos = portsOf(ship, state)[0].at;
    drop(state, g('iron'), 5, pos, pos);
    state.ledger.start[g('iron')] += 5;
    scene.ok({ type: 'setCollect', ship: ship.id, on: true });
  }
  return { scene, state, corp, ship, fab, crew, loose };
}

function blocked(mode: 'colony' | 'warp', wire = 8, polymer = 6) {
  const setup = workshop(mode, 'high');
  const { scene, ship, fab, state } = setup;
  expect(scene.add(ship, at('fab2', -3, -5))).toMatchObject({ ok: true });
  // Another 8 Wire will not fit. By default some Polymer is left from a previous recipe.
  for (const [good, n] of [['wire', wire], ['polymer', polymer]] as const) {
    fab.output![g(good)] = n;
    state.ledger.start[g(good)] += n;
  }
  startTallies(state);
  return setup;
}

describe.each(['colony', 'warp'] as const)('%s crew reservations', mode => {
  // One dispatch with two essential posts and one free carrier.
  for (const [priority, waiting, expected] of [
    ['low', 0, 'collect'], ['medium', 0, 'supply'], ['high', 0, 'supply'],
    ['medium', 350, 'collect'], ['high', 350, 'supply'],
  ] as const) {
    it(`chooses ${expected} with ${priority} inputs and a pile waiting ${waiting} ticks`, () => {
      const { scene, state, corp, ship, crew, loose } = workshop(mode, priority);
      scene.give(ship, { copper: 4 });
      loose();
      const needs = needsOf(state, corp, ship, claimsFor(state, corp));
      const pile = needs.find(n => n.task === 'collect')!;
      expect(pile.score).toBeCloseTo(400);
      expect(needs.find(n => n.task === 'supply')?.good).toBe(g('copper'));
      state.tick = waiting;
      corp.waits[ship.id + ':' + pile.key] = 0;
      assign(state, corp, ship, crew.slice(0, 3));
      expect(crew.filter(b => b.job?.task === 'operate')).toHaveLength(2);
      expect(crew.filter(b => b.job && b.job.task !== 'operate').map(b => b.job?.task)).toEqual([expected]);
      scene.check();
    });
  }
  it('keeps an accepted pickup when new high-priority work appears', () => {
    const { scene, state, corp, ship, crew, loose } = workshop(mode, 'high');
    loose();
    const three = crew.slice(0, 3);
    assign(state, corp, ship, three);
    const assigned = three.find(b => b.job?.task === 'collect')!;
    const old = assigned.job;
    scene.give(ship, { copper: 4 });
    assign(state, corp, ship, three);
    expect(assigned.job).toBe(old);
    assign(state, corp, ship, crew);
    expect(crew.some(b => b.job?.task === 'supply' && b.job.good === g('copper'))).toBe(true);
    scene.check();
  });
  it('delivers an in-hand pickup even after pausing collection and staffing a factory', () => {
    const { scene, state, corp, ship, crew, loose } = workshop(mode, 'high');
    loose();
    scene.until(() => crew.some(b => b.n && b.job?.task === 'collect'));
    const carrier = crew.find(b => b.n && b.job?.task === 'collect')!;
    const load = carrier.job;
    scene.ok({ type: 'setCollect', ship: ship.id, on: false });
    scene.give(ship, { copper: 4 });
    assign(state, corp, ship, crew);
    expect(carrier.job).toBe(load);
    scene.until(() => scene.stock(ship, 'iron') === 5, 200);
    expect(state.piles).toHaveLength(0);
  });
  it('dispatches urgent power before an old pickup', () => {
    const { scene, state, corp, ship, fab, crew, loose } = workshop(mode, 'high');
    scene.drain(fab);
    loose();
    const pile = needsOf(state, corp, ship, claimsFor(state, corp)).find(n => n.task === 'collect')!;
    state.tick = 350;
    corp.waits[ship.id + ':' + pile.key] = 0;
    assign(state, corp, ship, crew.slice(0, 3));
    const job = crew.find(b => b.job?.task === 'energy')?.job;
    expect(job).toMatchObject({ n: PACKET, to: { part: fab.id } });
    scene.check();
  });
  it('leaves no fixed hauling reserve when the third bot can operate', () => {
    const { state, corp, ship, fab, crew, scene } = workshop(mode, 'high');
    state.ledger.start[g('copper')] += 4;
    fab.input![g('copper')] = 4;
    fab.busy = 80;
    assign(state, corp, ship, crew.slice(0, 3));
    expect(crew.filter(b => b.job?.task === 'operate')).toHaveLength(3);
    scene.check();
  });
  it.each([0, 1])('reserves a carrier only for deliverable steel with %i spare', spare => {
    const { scene, state, crew, corp, ship, fab } = workshop(mode, 'high');
    scene.give(ship, { steel: 60, wire: 30, polymer: 18, wafer: 18 });
    expect(scene.add(ship, at('fab2', -3, -5))).toMatchObject({ ok: true });
    const second = scene.part(ship, 'fab2');
    expect(scene.add(ship, at('reactionWheel', 0, -5))).toMatchObject({ ok: true });
    scene.ok({ type: 'setRecipe', ship: ship.id, module: second.id, good: 'motor', limit: null });
    scene.give(ship, { steel: 10 + spare });
    scene.drain(second);
    second.energy = 300;
    state.ledger.energyMade += 300;
    state.tick = 31;
    // A ready, powered machine competing with an input promised to the wheel.
    fab.input![g('copper')] = 4;
    state.ledger.start[g('copper')] += 4;
    fab.busy = 100;
    const needs = needsOf(state, corp, ship, claimsFor(state, corp));
    const steel = needs.find(n => n.task === 'supply' && n.good === g('steel'))!;
    expect(steel.urgent).toBe(second);
    corp.waits[ship.id + ':' + steel.key] = 0;
    assign(state, corp, ship, crew.slice(0, 3));
    const to = (type: 'command' | 'reactor' | 'fab1') => crew.some(b =>
      b.job?.task === 'operate' && 'part' in b.job.to && b.job.to.part === scene.part(ship, type).id);
    expect(to('command') && to('reactor')).toBe(true);
    expect(to('fab1')).toBe(!spare);
    const claims = claimsFor(state, corp);
    expect(claims.into.get(second.id)?.[g('steel')] ?? 0).toBe(spare);
    const plan = buildAllocations(new Materials(state, corp, claims))!;
    expect(plan.stages.get(ship.ghosts[0].id)?.left[g('steel')]).toBe(0);
    expect(scene.stock(ship, 'steel')).toBe(10 + spare);
    scene.check();
  });
  it('moves blocked output to local storage and still installs the original plan exactly once', () => {
    const { scene, state, corp, ship, fab, crew } = workshop(mode, 'high');
    scene.ok({ type: 'setCollect', ship: ship.id, on: false });
    expect(scene.add(ship, at('fab2', -2, -5))).toMatchObject({ ok: true });
    scene.give(ship, { copper: 16 });
    startTallies(state);
    scene.run(500);
    const claims = claimsFor(state, corp);
    const plan = buildAllocations(new Materials(state, corp, claims))!;
    const wire = g('wire');
    expect(plan.stages.get(ship.ghosts[0].id)?.status).toBe('short');
    expect(fab.output![wire]).toBeLessThanOrEqual(8);
    expect(crew.some(b => !b.job)).toBe(true);
    expect(corp.tally?.made[wire]).toBe(32);
    const storage = ship.parts.filter(p => p.store);
    const reserved = storage.reduce((n, p) => n + plan.held({ hull: ship.id, part: p.id }, wire), 0)
      + plan.held({ hull: ship.id, part: fab.id }, wire);
    expect(reserved).toBe(30);
    expect(tallyProblems(state)).toEqual([]);
    const id = ship.ghosts[0].id;
    scene.give(ship, { steel: 60, polymer: 18, wafer: 18 });
    scene.until(() => !ship.ghosts.length, 200);
    expect(ship.parts.filter(p => p.id === id)).toHaveLength(1);
    expect(ship.parts.find(p => p.id === id)?.made[wire]).toBe(30);
    scene.until(() => scene.stock(ship, 'wire') === 2, 200);
    scene.check();
  });

  it('accounts for each unit once while moving blocked output and through a reload', () => {
    const { scene, state, corp, ship, fab, crew } = blocked(mode);
    const stores = ship.parts.filter(p => p.store);
    const check = () => {
      const claims = claimsFor(state, corp);
      const plan = buildAllocations(new Materials(state, corp, claims))!;
      for (const [good, n] of [['wire', 8], ['polymer', 6]] as const) {
        const i = g(good);
        const held = [fab, ...stores].reduce((sum, p) => sum + plan.held({ hull: ship.id, part: p.id }, i), 0);
        const fetching = claims.out.get(fab.id)?.[i] ?? 0;
        const carrying = crew.reduce((sum, b) => sum + (b.good === i ? b.n : 0), 0);
        const arriving = stores.reduce((sum, p) => sum + (claims.into.get(p.id)?.[i] ?? 0), 0);
        expect(arriving).toBe(fetching + carrying);
        expect(held + arriving).toBe(n);
        expect(scene.stock(ship, good) + fab.output![i] + carrying).toBe(n);
      }
    };
    assign(state, corp, ship, crew);
    expect(crew.filter(b => b.job?.task === 'store')).toHaveLength(4);
    check();
    scene.until(() => crew.some(b => b.n > 0), 80);
    check();
    const restored = JSON.parse(JSON.stringify(state));
    for (let i = 0; i < 100; i++) {
      step(state);
      step(restored);
      check();
    }
    expect(hashOf(restored)).toBe(hashOf(state));
    expect([scene.stock(ship, 'wire'), scene.stock(ship, 'polymer')]).toEqual([8, 6]);
    expect(tallyProblems(state)).toEqual([]);
    scene.check();
  });

  it('moves only surplus Wire after covering a fully funded plan', () => {
    const { scene, state, corp, ship, fab, crew } = blocked(mode, 16, 0);
    expect(scene.add(ship, at('fab1', 0, -5))).toMatchObject({ ok: true });
    scene.give(ship, { steel: 16 });
    const [short, ready] = ship.ghosts;
    const plan = buildAllocations(new Materials(state, corp, claimsFor(state, corp)))!;
    expect(plan.stages.get(short.id)?.status).toBe('short');
    expect(plan.stages.get(ready.id)?.status).toBe('ready');
    assign(state, corp, ship, crew);
    const out = claimsFor(state, corp).out.get(fab.id)!;
    expect(out[g('wire')]).toBe(8);
    scene.until(() => ship.parts.some(p => p.id === ready.id), 30);
    expect(ship.parts.find(p => p.id === ready.id)!.made[g('wire')]).toBe(8);
    expect(ship.ghosts.map(p => p.id)).toEqual([short.id]);
    scene.until(() => scene.stock(ship, 'wire') === 8, 100);
  });

  it('keeps filtered goods and leftover ingredients under their holds', () => {
    const { scene, state, ship, corp, crew, fab } = blocked(mode);
    for (const p of ship.parts.filter(p => p.store))
      scene.ok({ type: 'setStorage', ship: ship.id, module: p.id, allow: ['wire'] });
    const wire = g('wire');
    fab.input![wire] = 4;
    state.ledger.start[wire] += 4;
    startTallies(state);
    assign(state, corp, ship, crew);
    const outgoing = claimsFor(state, corp).out.get(fab.id)!;
    expect([outgoing[wire], outgoing[g('polymer')]]).toEqual([8, 0]);
    scene.until(() => scene.stock(ship, 'wire') === 8, 100);
    expect(fab.input![wire]).toBe(4);
    expect(fab.output![g('polymer')]).toBe(6);
    expect(tallyProblems(state)).toEqual([]);
  });

  it('keeps construction loads for a neighbouring ship on their assigned route', () => {
    const { scene, state, ship, corp, crew, fab } = blocked(mode);
    scene.ok({ type: 'cancelRefit', ship: ship.id });
    const other = scene.ship(STARTER.modules, { dy: 20 });
    const row = Array.from({ length: 7 }, (_, x) => at('corridor', x - 5, -3));
    scene.give(other, { steel: 14 });
    expect(scene.add(other, ...row, at('fab1', -5, -5))).toMatchObject({ ok: true });
    const plan = buildAllocations(new Materials(state, corp, claimsFor(state, corp)))!;
    const wire = g('wire');
    expect(plan.held({ hull: ship.id, part: fab.id }, wire)).toBe(8);
    assign(state, corp, ship, crew);
    expect(crew.some(b => b.job?.task === 'store' && b.job.good === wire)).toBe(false);
    const site = other.ghosts.find(p => p.type === 'fab1')!;
    scene.until(() => site.made[wire] === 8, 300);
    expect(scene.stock(ship, 'wire')).toBe(0);
  });

  it('finishes a 28.53 journal before applying the fix and deduplicates the order', async () => {
    const { state, ship, fab } = blocked(mode);
    const { match } = state;
    const store = new MemoryStore();
    const host = new Authority(state, [{ last: 0, receipts: [] }],
      { match, title: '', names: [], mode: 'host', phase: 'playing', updated: 0, tick: 0, devices: [] }, store);
    const command = { type: 'setCollect', ship: ship.id, on: false } as const;
    const request = { match, seat: 0, seq: 1, id: 'stop', hash: payloadHash(command), command };
    await host.flush(true);
    const pending = host.submit(0, request);
    withCrew53(state, () => { while (state.tick < 80) host.tick(); });
    await host.flush();
    const receipt = await pending;
    expect(receipt.ok).toBe(true);
    expect(fab.output![g('wire')]).toBe(8);
    const row = (await store.load(match))!;
    expect(row.journal.length).toBeGreaterThan(1);
    row.checkpoint!.rules = '28.53';
    expect(goesBack(row)).toBe(0);
    await store.commit(match, { checkpoint: row.checkpoint! });
    const back = await Authority.restore(store, match);
    expect(hashOf(back.state)).toBe(hashOf(state));
    expect(await back.submit(0, request)).toEqual(receipt);
    for (let i = 0; i < 100; i++) back.tick();
    const hull = back.state.hulls.find(h => h.id === ship.id)!;
    expect(hull.parts.find(p => p.id === fab.id)!.output![g('wire')]).toBe(0);
    expect([...problems(back.state), ...tallyProblems(back.state)]).toEqual([]);
    await back.flush(true);
    expect((await store.load(match))!.checkpoint!.rules).toBe(RULES);
    expect(hashOf((await Authority.restore(store, match)).state)).toBe(hashOf(back.state));
  });
});
