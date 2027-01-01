import { afterEach, describe, expect, it, vi } from 'vitest';
import { CELL, TURN, payloadHash, shipJobs, type Command, type GameMode, type Good, type OwnShipView, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { BATCHES, KINDS, bag, pour } from '../../src/games/belt-foundry/core/bag';
import { BUILD, adoptQueues } from '../../src/games/belt-foundry/core/build-jobs';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { SCHEMA } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { portsOf } from '../../src/games/belt-foundry/core/ports';
import { drop } from '../../src/games/belt-foundry/core/rocks';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { crewOf } from '../../src/games/belt-foundry/core/staff';
import type { Hull, Part, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { startTallies } from '../../src/games/belt-foundry/core/tally';
import { withProduction68 } from '../../src/games/belt-foundry/core/worksite';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { Scene, UNARMED, at, g } from './scene';

vi.setConfig({ testTimeout: 60_000 });

const works: Placed[] = [
  ...Array.from({ length: 13 }, (_, i) => at('corridor', i - 6, 0)),
  at('airlock', 7, 0), at('thruster', -8, 0, 2), at('quarters', -5, -2), at('command', -2, -2),
  at('reactor', 0, -2), at('largeStorage', 2, -2), at('fab2', -4, 1),
];
/** Two ships side by side whose bots can cross. Each has one Fabricator II, and `more` rooms. */
function yard(mode: GameMode, a: Stock = {}, b: Stock = {}, more: Placed[] = []) {
  const scene = new Scene({ mode, players: 2 });
  const { state } = scene;
  const A = scene.ship([...works, ...more], { cargo: a }), B = scene.ship(works, { cargo: b });
  Object.assign(A, { x: 0, y: 330 * CELL, heading: 0 });
  Object.assign(B, { x: 0, y: 355 * CELL, heading: 0 });
  startTallies(state);
  const fab = (h: Hull) => scene.part(h, 'fab2');
  const plan = (h: Hull, ...rooms: Placed[]) => expect(scene.add(h, ...rooms)).toMatchObject({ ok: true });
  const queue = (h: Hull, action: 'start' | 'pause' | 'resume' | 'cancel' = 'start') => scene.ok({ type: 'queueParts', ship: h.id, action });
  const job = (h: Hull) => scene.own(h).construction;
  // `ledger.produced` includes the factories of the Colony. The tally is about one company, and starts again
  // when goods are put aboard, so keep what it had until then.
  const earlier = bag();
  const made = (good: Good) => earlier[g(good)] + state.corps[0].tally!.made[g(good)];
  const change = (goods: () => void) => {
    pour(earlier, state.corps[0].tally!.made);
    goods();
    startTallies(state);
  };
  const give = (h: Hull, stock: Stock) => change(() => scene.give(h, stock));
  const sound = () => expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  return { scene, state, A, B, fab, plan, queue, job, made, change, give, sound };
}
const builds = (p: Part) => p.fab!.work?.order === BUILD;
/** Every unit of a good, wherever it is. */
function everywhere(state: State, good: number) {
  let n = 0;
  for (const h of state.hulls) {
    n += cargoOf(h)[good];
    for (const p of h.parts) n += (p.output?.[good] ?? 0) + (p.input?.[good] ?? 0);
    for (const p of h.ghosts) n += p.made[good];
  }
  for (const c of state.corps) for (const b of c.bots) if (b.good === good) n += b.n;
  return n;
}
const copyOf = (state: State) => JSON.parse(JSON.stringify(state)) as State;

const wire = BATCHES[g('wire')]!, usual = wire.output;
afterEach(() => { BATCHES[g('wire')]!.output = wire.output = usual; });

describe.each(['warp', 'colony'] as const)('%s construction job', mode => {
  it('makes exactly two batches for two sites that lack eight, once each, through a save and a cancellation', () => {
    // Synthetic numbers: A and B need 6 Wire each, a batch gives 4. A has 2 on the way and 2 free.
    const { scene, state, A, B, fab, plan, queue, job, made, give, sound } = yard(mode, { steel: 6, control: 4 }, { steel: 6, control: 4 });
    BATCHES[g('wire')]!.output = 4;
    scene.ok({ type: 'setCollect', ship: A.id, on: true });
    plan(A, at('radar', 1, 1));
    plan(B, at('radar', 1, 1));
    const pos = portsOf(A, state)[0].at;
    drop(state, g('wire'), 2, pos, pos);
    state.ledger.start[g('wire')] += 2;
    startTallies(state);
    const crew = crewOf(state, A);
    scene.until(() => crew.some(b => b.job?.task === 'build' && b.good === g('wire') && b.n === 2));
    give(A, { wire: 2, copper: 4 });
    // An unrelated order that needs nothing of what the sites need.
    give(B, { ice: 4 });
    scene.ok({ type: 'produce', ship: B.id, good: 'coolant', kind: 'make', qty: 6 });
    queue(A);
    queue(B);
    expect([job(A)!.batches, job(B)!.batches]).toEqual([{ wire: 1 }, { wire: 1 }]);
    expect(scene.own(A).materials!.incoming.wire).toBe(2);
    // Only one of the batches has its Copper. Nobody else sits and waits for the other four.
    expect([A, B].map(h => job(h)!.missing.copper ?? 0).reduce((a, b) => a + b)).toBe(4);
    expect([fab(A), fab(B)].filter(builds)).toHaveLength(1);
    // Asking again is the same job.
    const before = hashOf(state);
    queue(A);
    queue(B);
    queue(A);
    expect(hashOf(state)).toBe(before);

    // Saved while a bot has the 2 Wire of A in its hands.
    const early = copyOf(state), other = copyOf(state);

    // In a match of its own, A is cancelled now. Only its claims on machines go: its room keeps what lies there for it
    // and what is on the way, and B still lacks all of its 6.
    const [otherA, otherB] = [A, B].map(h => other.hulls.find(o => o.id === h.id)!);
    const units = Array.from({ length: KINDS }, (_, i) => everywhere(other, i));
    expect(perform(other, 0, { type: 'queueParts', ship: A.id, action: 'cancel' })).toMatchObject({ ok: true });
    expect(otherA.construction).toBeUndefined();
    expect((viewFor(other, 0).ships[B.id] as OwnShipView).construction).toMatchObject({ paused: false, batches: { wire: 2 } });
    expect(other.hulls.flatMap(h => h.parts).some(p => p.fab?.work?.order === BUILD && p.fab.work.ship === A.id)).toBe(false);
    expect(Array.from({ length: KINDS }, (_, i) => everywhere(other, i))).toEqual(units);
    for (let i = 0; i < 100; i++) step(other);
    expect(otherA.ghosts[0].made[g('wire')]).toBe(2);
    expect(otherB.construction).toBeDefined();
    expect([...problems(other), ...tallyProblems(other)]).toEqual([]);

    // The first batch completes A, and what is left of it crosses over to B.
    scene.until(() => made('wire') === 4);
    scene.until(() => state.corps[0].bots.some(b => b.good === g('wire') && b.n));
    expect([A.ghosts.length, B.ghosts.length]).toEqual([0, 1]);
    expect([!!A.construction, !!B.construction]).toEqual([false, true]);
    sound();
    while (early.tick < state.tick) step(early);
    expect(hashOf(early)).toBe(hashOf(state));
    const saved = copyOf(state);
    for (let i = 0; i < 200; i++) { step(state); step(saved); }
    expect(hashOf(saved)).toBe(hashOf(state));
    expect(B.ghosts[0].made[g('wire')]).toBe(2);

    // Without Copper for the second batch the other machine did what it could.
    scene.until(() => made('coolant') === 6);
    expect(made('wire')).toBe(4);
    // The second batch, and no third one.
    give(B, { copper: 12 });
    scene.until(() => !A.ghosts.length && !B.ghosts.length);
    scene.run(200);
    expect(made('wire')).toBe(8);
    expect([A.construction, B.construction]).toEqual([undefined, undefined]);
    expect([fab(A), fab(B)].some(p => p.fab!.work)).toBe(false);
    expect(scene.stock(A, 'copper') + scene.stock(B, 'copper')).toBe(8);
    sound();
  });

  it('unloads a tray that a planned Fabricator II claims, then makes only the rest', () => {
    const scene = new Scene({ mode });
    const { state } = scene, ship = scene.hull();
    const row = Array.from({ length: 7 }, (_, x) => at('corridor', x - 5, -3));
    expect(scene.add(ship, ...row, at('fab1', -5, -5))).toMatchObject({ ok: true });
    const fab = scene.part(ship, 'fab1');
    scene.strip(ship);
    expect(scene.add(ship, at('fab2', -3, -5))).toMatchObject({ ok: true });
    for (const [good, n] of [['wire', 8], ['polymer', 6]] as const) {
      fab.output![g(good)] = n;
      state.ledger.start[g(good)] += n;
    }
    // 22 Wire, 12 Polymer and 18 Wafers are left to make.
    scene.give(ship, { steel: 60, copper: 12, carbon: 14, silica: 16 });
    startTallies(state);
    scene.ok({ type: 'queueParts', ship: ship.id, action: 'start' });
    expect(scene.own(ship).construction!.batches).toEqual({ wire: 3, polymer: 2, wafer: 3 });
    scene.until(() => fab.output![g('wire')] + fab.output![g('polymer')] === 0, 200);
    scene.until(() => !ship.ghosts.length, 6000);
    expect((['wire', 'polymer', 'wafer'] as const).map(k => state.corps[0].tally!.made[g(k)])).toEqual([24, 12, 18]);
    scene.run(5);
    expect(ship.construction).toBeUndefined();
    expect(tallyProblems(state)).toEqual([]);
  });

  it('uses all suitable machines at once, in the order of the ingredients, and is faster than one borrowed machine', () => {
    const run = () => {
      const all = yard(mode, { steel: 6, copper: 8, carbon: 6, silica: 6 }, {}, [at('fab1', -1, 1), at('fab1', 4, 1)]);
      const { scene, A, B, plan } = all;
      scene.ok({ type: 'setFabAuto', ship: B.id, module: all.fab(B).id, on: false });
      plan(A, at('radar', 2, 1));
      expect(scene.own(A).materials!.batches).toEqual({ wire: 2, polymer: 1, wafer: 1, control: 1 });
      const { module } = scene.own(A).materials!.machine!;
      scene.ok({ type: 'queueParts', ship: A.id, module, action: 'start' });
      const fabs = A.parts.filter(p => p.fab);
      let most = 0;
      const ticks = scene.until(() => {
        const busy = fabs.filter(p => p.fab!.left && (builds(p) || p.fab!.queue));
        most = Math.max(most, busy.length);
        for (const p of busy) if (p.type === 'fab1') expect(p.fab!.good).not.toBe(g('control'));
        return !A.ghosts.length;
      }, 6000);
      scene.run(5);
      expect((['wire', 'polymer', 'wafer', 'control'] as const).map(all.made)).toEqual([16, 6, 6, 4]);
      expect(scene.stock(A, 'copper')).toBe(0);
      expect(fabs.some(p => p.fab!.work || p.fab!.queue || p.fab!.good !== null)).toBe(false);
      all.sound();
      return { ticks, most };
    };
    const now = run(), before = withProduction68(run);
    expect(before.most).toBe(1);
    expect(now.most).toBeGreaterThan(1);
    expect(now.ticks).toBeLessThan(before.ticks);
  });

  it('fetches the last unit from the ship beside it when the one aboard is promised to a room', () => {
    const more = [at('fab1', -1, 1), at('fab1', 4, 1)], raw = { steel: 20, copper: 40, carbon: 30, silica: 30 };
    const { scene, state, A, plan, queue, made, sound } = yard(mode, raw, {}, more);
    const C = Object.assign(scene.ship([...works, ...more], { cargo: raw }), { x: 0, y: 305 * CELL, heading: 0 });
    startTallies(state);
    for (const h of [A, C]) {
      plan(h, at('radar', 2, 1), at('radar', 3, 1));
      queue(h);
    }
    scene.until(() => !A.ghosts.length && !C.ghosts.length, 2000);
    // Four rooms take 24 Wire, and their 16 Control Units another 16.
    expect((['wire', 'control'] as const).map(made)).toEqual([40, 16]);
    sound();
  });

  it('works on a neighbouring ship and stays private', () => {
    const { scene, state, A, B, fab, plan, queue, job, made } = yard(mode, { steel: 6, control: 4 }, { copper: 4 });
    scene.ok({ type: 'setActive', ship: A.id, module: fab(A).id, on: false });
    plan(A, at('radar', 1, 1));
    queue(A);
    expect(scene.do({ type: 'queueParts', ship: A.id, action: 'cancel' }, 1)).toMatchObject({ ok: false, code: 'noShip' });
    scene.until(() => fab(B).fab!.left);
    expect(job(A)).toMatchObject({ status: 'working', machines: [{ ship: B.id, module: fab(B).id }], paused: false });
    expect(scene.module(B, fab(B)).fab).toMatchObject({ queue: { site: A.id, paused: false, manual: null } });
    expect(JSON.stringify(scene.view(1))).not.toContain('"construction"');
    // The batch is out of the machine long before the room stands. The job stays until then.
    scene.until(() => made('wire') === 8);
    expect(A.ghosts).toHaveLength(1);
    expect(shipJobs(scene.own(A)).map(j => j.key)).toEqual(['build']);
    scene.until(() => !A.ghosts.length);
    scene.run(5);
    expect(shipJobs(scene.own(A))).toEqual([]);
    expect(made('wire')).toBe(8);
    expect(state.hulls.every(h => !h.construction)).toBe(true);
  });

  it('leaves opted-out machines and recipes chosen by hand alone until it is asked again', () => {
    const { scene, A, B, fab, plan, queue, job, made } = yard(mode, { steel: 6, control: 4, copper: 4, ice: 8 });
    for (const h of [A, B]) scene.ok({ type: 'setFabAuto', ship: h.id, module: fab(h).id, on: false });
    plan(A, at('radar', 1, 1));
    queue(A);
    scene.run(60);
    expect(job(A)).toMatchObject({ status: 'manual', machines: [] });
    expect(made('wire')).toBe(0);
    scene.ok({ type: 'setFabAuto', ship: A.id, module: fab(A).id, on: true });
    scene.until(() => builds(fab(A)));
    // Whoever picks a recipe wants that machine back.
    scene.ok({ type: 'setRecipe', ship: A.id, module: fab(A).id, good: 'coolant', limit: 6 });
    scene.until(() => made('coolant') === 6);
    expect(builds(fab(A))).toBe(false);
    expect(made('wire')).toBe(0);
    expect(job(A)!.status).toBe('manual');
    queue(A);
    scene.until(() => !A.ghosts.length);
    scene.run(5);
    expect(made('wire')).toBe(8);
    expect(fab(A).fab).toMatchObject({ good: g('coolant'), limit: 6 });
    expect(fab(A).fab!.work).toBeUndefined();
  });

  it('pauses a running batch, goes on after a save, and gives everything back when cancelled', () => {
    const { scene, state, A, B, fab, plan, queue, job, made, sound } = yard(mode, { steel: 6, control: 4, copper: 4 });
    scene.ok({ type: 'setFabAuto', ship: B.id, module: fab(B).id, on: false });
    plan(A, at('radar', 1, 1));
    queue(A);
    scene.until(() => fab(A).fab!.left);
    queue(A, 'pause');
    const { left } = fab(A).fab!;
    scene.run(40);
    expect(fab(A).fab!.left).toBe(left);
    expect(job(A)).toMatchObject({ paused: true, status: 'paused' });
    expect(shipJobs(scene.own(A)).map(j => j.key)).toEqual(['build']);
    const saved = copyOf(state);
    for (const s of [state, saved]) {
      expect(perform(s, 0, { type: 'queueParts', ship: A.id, action: 'resume' })).toMatchObject({ ok: true });
      for (let i = 0; i < 20; i++) step(s);
    }
    expect(hashOf(saved)).toBe(hashOf(state));
    expect(fab(A).fab!.left).toBeLessThan(left);
    queue(A, 'cancel');
    expect(A.construction).toBeUndefined();
    expect(fab(A).fab).toMatchObject({ good: null });
    scene.until(() => scene.stock(A, 'copper') === 4);
    expect(made('wire')).toBe(0);
    expect(scene.do({ type: 'queueParts', ship: A.id, action: 'cancel' })).toMatchObject({ ok: false, code: 'nothingToDo' });
    sound();
  });

  it('shows what no machine can make, buys and mines nothing, and does not hold up other orders', () => {
    const { scene, state, A, B, fab, plan, queue, job, made, give } = yard(mode, { steel: 6, control: 4, ice: 8 });
    scene.ok({ type: 'setFabAuto', ship: B.id, module: fab(B).id, on: false });
    plan(A, at('radar', 1, 1));
    queue(A);
    scene.ok({ type: 'produce', ship: A.id, good: 'coolant', kind: 'make', qty: 6 });
    scene.ok({ type: 'produce', ship: A.id, good: 'wire', kind: 'maintain', qty: 8 });
    const { cash } = state.accounts[0], orders = state.corps[0].purchases?.length ?? 0;
    scene.until(() => made('coolant') === 6);
    scene.run(100);
    expect(job(A)).toMatchObject({ status: 'inputs', missing: { copper: 4 }, batches: { wire: 1 } });
    expect(state.accounts[0].cash).toBe(cash);
    expect(state.corps[0].purchases?.length ?? 0).toBe(orders);
    expect(A.route).toEqual([]);
    // Done Make jobs leave the list. A Maintain order and a blocked job stay.
    expect(shipJobs(scene.own(A)).map(j => j.key)).toEqual(['build', 'order:2']);
    // The room comes before the stock that the order wants to keep.
    give(A, { copper: 4 });
    scene.until(() => !A.ghosts.length);
    expect(made('wire')).toBe(8);
    give(A, { copper: 8 });
    scene.until(() => scene.stock(A, 'wire') >= 8);
    scene.check();
  });

  it('waits for room in full stores without losing or repeating a batch', () => {
    const { scene, state, A, B, fab, plan, queue, made, change, sound } = yard(mode, { steel: 6, control: 4, copper: 4 });
    scene.ok({ type: 'setFabAuto', ship: B.id, module: fab(B).id, on: false });
    plan(A, at('radar', 1, 1));
    for (const p of A.parts) if (p.store) p.store = p.store.map(s => {
      if (s) return s;
      state.ledger.start[g('iron')] += 1;
      return [g('iron'), 1] as never;
    });
    startTallies(state);
    queue(A);
    scene.until(() => made('wire') === 8);
    scene.run(300);
    expect(made('wire')).toBe(8);
    sound();
    change(() => {
      for (const p of A.parts) if (p.store) p.store = p.store.map(s => {
        if (s?.[0] !== g('iron')) return s;
        state.ledger.start[g('iron')] -= s[1];
        return null;
      });
    });
    scene.until(() => !A.ghosts.length);
    expect(made('wire')).toBe(8);
    sound();
  });

  it('replays a 35.72 journal with a fight beside a borrowed fabricator, and keeps both', async () => {
    const { scene, state, A, fab, plan } = yard(mode, { steel: 6, copper: 12, carbon: 6, silica: 6 });
    const plain = UNARMED.modules.filter(m => m.type !== 'drill');
    const guns = [...plain, at('corridor', 2, 0), at('corridor', 2, -1), at('cannon', 3, 0)];
    const place = (seat: number, modules: readonly Placed[], x: number, heading: number) =>
      Object.assign(scene.ship(modules, { seat, cargo: { steel: 40 } }), { x: x * CELL, y: 400 * CELL, heading, stance: 'hold' as const });
    const C = place(0, guns, 90, 0), D = place(1, plain, 130, TURN / 2);
    scene.run(60);
    startTallies(state);
    plan(A, at('radar', 1, 1));
    const { match } = state, store = new MemoryStore(), module = fab(A).id, ship = C.id;
    const host = new Authority(state, state.corps.map(() => ({ last: 0, receipts: [] })),
      { match, title: '', names: [], mode: 'host', phase: 'playing', updated: 0, tick: state.tick, devices: [] }, store);
    await host.flush(true);
    const orders: Command[] = [
      { type: 'queueParts', ship: A.id, module, action: 'start' },
      { type: 'move', ship, x: 60 * CELL, y: 420 * CELL, heading: null, queue: false },
      { type: 'attack', ship, target: D.id, module: scene.part(D, 'command').id },
      { type: 'move', ship, x: 95 * CELL, y: 405 * CELL, heading: 0, queue: false },
      { type: 'pursue', ship },
    ];
    // 0.22.90 knows the fight as it is now, but still borrows a machine.
    const answers = withProduction68(() => orders.map((command, i) => {
      const answer = host.submit(0, { match, seat: 0, seq: i + 1, id: 'o' + i, hash: payloadHash(command), command });
      // The journal marks every tenth tick.
      for (let n = 0; n < 24; n++) host.tick();
      return answer;
    }));
    await host.flush();
    for (const answer of answers) expect(await answer).toMatchObject({ ok: true });
    expect(fab(A).fab!.queue).toBeDefined();
    const fight = (s: State) => (viewFor(s, 0).ships[ship] as OwnShipView).combat;
    expect(fight(state)).toMatchObject({ attack: { ship: D.id, helm: 'pursue' }, paused: { route: [{ kind: 'move' }] } });

    const row = (await store.load(match))!;
    const open = async (rules: string) => {
      const saved = { ...JSON.parse(row.checkpoint!.state), schema: parseInt(rules) };
      const old = { slot: row.slot, journal: row.journal, checkpoint: { ...row.checkpoint!, rules, state: JSON.stringify(saved) } };
      expect(goesBack(old)).toBe(0);
      const other = new MemoryStore();
      await other.commit(match, old);
      return (await Authority.restore(other, match)).state;
    };
    const back = await open('35.72');
    expect(back.tick).toBe(state.tick);
    adoptQueues(state);
    expect(hashOf(back)).toBe(hashOf(state));
    expect(fight(back)).toEqual(fight(state));
    expect(back.hulls.find(h => h.id === A.id)!.construction).toBeDefined();
    // The same orders are another match under the new rules.
    expect(hashOf(await open(RULES))).not.toBe(hashOf(back));
    for (let i = 0; i < 200; i++) { step(back); step(state); }
    expect(hashOf(back)).toBe(hashOf(state));
    expect(problems(back)).toEqual([]);
  });

  it.each(['35.68', '35.69', '35.72', '35.73'])('replays a %s journal with its borrowed fabricator, then turns that into the same job', async rules => {
    const { scene, state, A, B, fab, plan } = yard(mode, { steel: 6, copper: 12, carbon: 6, silica: 6 });
    scene.ok({ type: 'setRecipe', ship: A.id, module: fab(A).id, good: 'coolant', limit: 12 });
    plan(A, at('radar', 1, 1));
    const { match } = state, store = new MemoryStore(), module = fab(A).id;
    const host = new Authority(state, state.corps.map(() => ({ last: 0, receipts: [] })),
      { match, title: '', names: [], mode: 'host', phase: 'playing', updated: 0, tick: state.tick, devices: [] }, store);
    await host.flush(true);
    const command: Command = { type: 'queueParts', ship: A.id, module, action: 'start' };
    const envelope = { match, seat: 0, seq: 1, id: 'queue', hash: payloadHash(command), command };
    // The old engine answers and plays 140 ticks. Its journal is all that is left of them.
    const answer = withProduction68(() => host.submit(0, envelope));
    withProduction68(() => { while (state.tick < 140) host.tick(); });
    await host.flush();
    const receipt = await answer;
    expect(receipt.ok).toBe(true);
    expect(fab(A).fab!.queue).toBeDefined();
    const row = (await store.load(match))!;
    expect(row.journal.length).toBeGreaterThan(1);
    const old = { ...JSON.parse(row.checkpoint!.state), schema: 35 };
    const legacy = { slot: row.slot, journal: row.journal, checkpoint: { ...row.checkpoint!, rules, state: JSON.stringify(old) } };
    expect(goesBack(legacy)).toBe(0);
    const second = new MemoryStore();
    await second.commit(match, legacy);

    const { good, left } = fab(A).fab!, { made } = fab(A).fab!.queue!;
    const back = await Authority.restore(second, match);
    adoptQueues(state);
    expect(back.state.schema).toBe(SCHEMA);
    expect(hashOf(back.state)).toBe(hashOf(state));
    const [ship] = back.state.hulls.filter(h => h.id === A.id), part = ship.parts.find(p => p.id === module)!;
    expect(ship.construction).toEqual({ made });
    expect(part.fab).toMatchObject({ good, left, work: { ship: A.id, order: BUILD, manual: g('coolant'), limit: 12 } });
    expect(part.fab!.queue).toBeUndefined();
    // The guest or the owner asks again after a reconnect.
    expect(await back.submit(0, envelope)).toEqual(receipt);
    expect(ship.construction).toEqual({ made });

    for (let i = 0; i < 100; i++) back.tick();
    await back.flush(true);
    expect((await second.load(match))!.checkpoint!.rules).toBe(RULES);
    const again = await Authority.restore(second, match);
    expect(hashOf(again.state)).toBe(hashOf(back.state));
    for (let i = 0; i < 4000 && again.state.hulls.find(h => h.id === A.id)!.ghosts.length; i++) again.tick();
    for (let i = 0; i < 5; i++) again.tick();
    const end = again.state.hulls.find(h => h.id === A.id)!;
    expect(end.ghosts).toEqual([]);
    expect(end.construction).toBeUndefined();
    expect((['wire', 'polymer', 'wafer', 'control'] as const).map(k => again.state.corps[0].tally!.made[g(k)])).toEqual([16, 6, 6, 4]);
    expect(end.parts.find(p => p.id === module)!.fab).toMatchObject({ good: g('coolant'), limit: 12 });
    expect(again.state.hulls.find(h => h.id === B.id)!.parts.some(p => p.fab?.work)).toBe(false);
    expect([...problems(again.state), ...tallyProblems(again.state)]).toEqual([]);
  });
});
