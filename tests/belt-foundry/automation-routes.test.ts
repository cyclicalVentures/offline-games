import { describe, expect, it } from 'vitest';
import { parseCommand, payloadHash, type Command, type GameMode, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { indexOf as g } from '../../src/games/belt-foundry/core/bag';
import { cargoOf, hullsOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { put } from '../../src/games/belt-foundry/core/store';
import { Authority, RULES } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { intended } from '../../src/games/belt-foundry/ui/plan';
import { at } from './scene';

const setup = (mode: GameMode) => newMatch({ match: 'automation', seed: 7, mode, recipes: 2, players: [{ name: 'Operator', human: true }] });
const clean = (s: State) => expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
const send = (s: State, command: Command, seat = 0) => {
  const c = parseCommand(command);
  expect(c).not.toBeNull();
  expect(perform(s, seat, c!)).toMatchObject({ ok: true });
};
const stats = (s: State, h: Hull) => (viewFor(s, h.owner).ships[h.id] as OwnShipView).automation!;
const core = (h: Hull) => h.parts.find(p => p.type === 'automationCore')!;
const freight = (ship: number, source: number) => ({ type: 'automate', ship,
  plan: { kind: 'freight', good: 'polymer', from: { ship: source }, to: { station: 2 }, minStock: 4, minCargo: 5 } } as const);
const mine = { kind: 'mine', ore: 'iron', region: 0, to: { station: 2 } } as const;
const next = (s: State, ticks: number, ready: () => boolean) => {
  for (let n = 0; n < ticks && !ready(); n++) step(s);
  expect(ready(), 'timed out at tick ' + s.tick).toBe(true);
};

// Supply only the missing Core components. Normal refit pays the bill,
// including starting steel and wire. No route cargo or energy is supplied.
function equip(s: State, h: Hull) {
  for (const [i, qty] of [[g.niu, 1], [g.control, 2], [g.wafer, h.courier ? 2 : 0]]) {
    let left = qty;
    for (const p of planOf(h).stores) left -= put(p, i, left);
    expect(left).toBe(0);
    s.ledger.start[i] += qty;
  }
  const modules = [...intended(viewFor(s, h.owner).ships[h.id] as OwnShipView),
    { ...at('automationCore', -2, h.courier ? 3 : 1), id: null }];
  send(s, { type: 'refit', ship: h.id, modules: modules.map(m => ({ ...m, id: m.id ?? null })) }, h.owner);
  expect(core(h).energy).toBe(0);
  send(s, { type: 'setCollect', ship: h.id, on: false }, h.owner);
}

for (const mode of ['warp', 'colony'] as const) describe(mode + ' powered routes', () => {
  it('collects with real bots, deposits and repeats without general salvage', () => {
    const s = setup(mode), h = s.hulls[0];
    equip(s, h);
    send(s, { type: 'automate', ship: h.id, plan: mine });
    expect(stats(s, h).jobs[0].status).toBe('corePower');
    const cash = s.accounts[0].cash;
    let carried = false;
    next(s, 2800, () => {
      carried ||= s.corps[0].bots.some(b => b.n && b.good === g.iron && b.job?.task === 'collect' && b.at.on === 'space');
      return s.accounts[0].stock[2][g.iron] > 0 && h.route[0]?.kind === 'mine';
    });
    expect(carried).toBe(true);
    expect(h.collect).toBe(false);
    expect(cargoOf(h)[g.iron]).toBe(0);
    expect(s.accounts[0].cash).toBe(cash);
    expect(stats(s, h)).toMatchObject({ slots: 2, used: 1, jobs: [{ active: true, progress: 0 }] });
    // On this return the loaded starter overshoots its berth. The
    // depot being near is insufficient. Wait for the second real credit.
    const first = s.accounts[0].stock[2][g.iron];
    next(s, 2100, () => s.accounts[0].stock[2][g.iron] > first && !s.corps[0].transfers.length);
    step(s);
    expect(cargoOf(h)[g.iron]).toBe(0);
    expect(h.route).toHaveLength(0);
    expect(stats(s, h)).toMatchObject({ used: 0, jobs: [{ status: 'depleted', active: false }] });
    expect(s.accounts[0].cash).toBe(cash);
    clean(s);
  }, 60000);

  it('holds for a separate Courier and resumes after its bots pick up ore', async () => {
    const table = openTable();
    const seat = mode === 'warp' ? 0 : 1;
    let s!: State;
    await table.start({ mode, seed: 7, rivals: 0 }, state => {
      s = state;
      s.project.recipes = 2;
      const [miner, courier] = hullsOf(s, seat);
      equip(s, miner);
      equip(s, courier);
      // A real filter leaves two empty stacks for iron. No ore is granted.
      send(s, { type: 'setStorage', ship: miner.id, module: planOf(miner).stores[1].id,
        allow: ['steel', 'wire', 'polymer', 'wafer'] }, seat);
    });
    const [miner, courier] = hullsOf(s, seat);
    const operator = seat ? table.guest : table.host;
    const other = seat ? table.host : table.guest;
    const command = { type: 'automate', ship: miner.id, plan: {
      kind: 'mine', ore: 'iron', region: 0, ...(seat && { to: null }),
    } } as const;
    const wrong = other.send(command), accepted = operator.send(command);
    await table.advance(10);
    expect(await wrong).toMatchObject({ ok: false });
    expect(await accepted).toMatchObject({ ok: true });
    const owner = () => (operator.view!.ships[miner.id] as OwnShipView).automation!;
    const full = () => owner().jobs[0].status === 'cargoFull' && !owner().used;
    for (let t = 0; t < 1500 && !full(); t += 25) await table.advance(25);
    expect(owner()).toMatchObject({ used: 0, jobs: [{ active: false, status: 'cargoFull', progress: 40 }] });
    expect(owner().jobs[0].plan).toStrictEqual(command.plan);
    const cash = s.accounts[seat].cash;
    const anchor = [miner.x, miner.y];
    const drill = planOf(miner).drills[0];
    const tick = s.tick;
    await table.advance(100);
    expect(s.tick).toBeGreaterThanOrEqual(tick + 95);
    expect(full()).toBe(true);
    expect(miner.route).toHaveLength(0);
    expect([miner.x, miner.y]).toEqual(anchor);
    expect(drill.dig).toBeNull();
    expect(drill.on).toBe(true);
    expect(s.corps[seat].transfers).toHaveLength(0);
    expect(s.accounts[seat].stock.every(b => !b[g.iron])).toBe(true);
    const pickup = operator.send({ type: 'automate', ship: courier.id, plan: {
      kind: 'freight', good: 'iron', from: { ship: miner.id }, to: { station: 2 }, minStock: 10, minCargo: 30,
    } });
    await table.advance(10);
    expect(await pickup).toMatchObject({ ok: true });
    let lifted = false, resumed = false;
    for (let t = 0; t < 1400; t += 10) {
      await table.advance(10);
      lifted ||= cargoOf(miner)[g.iron] < 40 && cargoOf(courier)[g.iron] > 0;
      resumed ||= lifted && !!miner.automation?.jobs[0].active;
      expect(miner.route.some(w => w.kind !== 'mine')).toBe(false);
      if (resumed && full() && s.accounts[seat].stock[2][g.iron] === 30) break;
    }
    expect(lifted && resumed).toBe(true);
    expect(cargoOf(miner)[g.iron]).toBe(40);
    expect(full()).toBe(true);
    expect(s.accounts[seat].stock[2][g.iron]).toBe(30);
    expect(s.accounts[seat].cash).toBe(cash);
    await table.guest.close();
    await table.host.close();
    const loaded = (await Authority.restore(table.phones.host.store, 'table')).state;
    const h = hullsOf(loaded, seat)[0];
    expect(stats(loaded, h).jobs[0]).toMatchObject({ status: 'cargoFull', progress: 40 });
    expect(h.route).toHaveLength(0);
    clean(loaded);
  }, 60000);

  it('flies two paid depot loads to a ship and leaves two units untouched', () => {
    const s = setup(mode), [a, b] = s.hulls;
    equip(s, b);
    const buy = () => send(s, { type: 'placeOrder', kind: 'market', side: 'buy', good: 'iron', station: 2,
      qty: 12, limit: null, stop: null, maxSpend: null, destination: null });
    send(s, { type: 'automate', ship: b.id, plan: { kind: 'freight', good: 'iron', from: { station: 2 },
      to: { ship: a.id }, minStock: 2, minCargo: 5 } });
    while (s.tick < 60) step(s);
    expect(stats(s, b).jobs[0].status).toBe('sourceLow');
    buy();
    next(s, 1100, () => s.corps[0].transfers.some(t => t.pickup && t.to === b.id));
    buy();
    const paid = s.accounts[0].cash;
    expect(paid).toBeLessThan(100000);
    next(s, 2400, () => cargoOf(a)[g.iron] === 22 && !s.corps[0].transfers.length);
    step(s);
    expect(cargoOf(b)[g.iron]).toBe(0);
    expect(s.accounts[0].stock[2][g.iron]).toBe(2);
    expect(s.accounts[0].cash).toBe(paid);
    expect(stats(s, b).jobs[0].status).toBe('sourceLow');
    clean(s);
  }, 60000);

  it('dispatches once through a real journal and restores mid-haul', async () => {
    const s = setup(mode), [a, b] = s.hulls;
    equip(s, b);
    const command = freight(b.id, a.id), store = new MemoryStore(), { match } = s;
    const envelope = { command, match, seat: 0, seq: 1, id: 'freight', hash: payloadHash(command) };
    await store.commit(match, {
      slot: { match, title: 'Automation', mode: 'solo', names: ['A'], updated: 0, tick: 0, phase: 'playing', devices: [] },
      checkpoint: { state: JSON.stringify(s), tick: 0, after: 0, rules: RULES, seats: [{ last: 0, receipts: [] }] },
      journal: [],
    });
    const host = await Authority.restore(store, match);
    await host.flush();
    for (let t = 0; t < 40; t++) host.tick();
    const pending = host.submit(0, envelope);
    await host.flush();
    const receipt = await pending;
    expect(receipt.ok).toBe(true);
    for (let t = 0; t < 20; t++) host.tick();
    await host.flush();
    const row = (await store.load(match))!;
    expect(row.journal.filter(j => j.action)).toHaveLength(1);
    const replay = await Authority.restore(store, match);
    expect(hashOf(replay.state)).toBe(hashOf(host.state));
    expect(await replay.submit(0, envelope)).toEqual(receipt);
    expect(replay.state.corps[0].transfers).toHaveLength(1);
    await replay.flush(true);
    const loaded = await Authority.restore(store, match);
    for (let n = 0; n < 750 && loaded.state.accounts[0].stock[2][g.polymer] < 6; n++) {
      loaded.tick();
      host.tick();
    }
    expect(loaded.state.accounts[0].stock[2][g.polymer]).toBe(6);
    expect(hashOf(loaded.state)).toBe(hashOf(host.state));
    expect(cargoOf(loaded.state.hulls[0])[g.polymer]).toBe(4);
    clean(loaded.state);
  }, 60000);

  it('honors the Core switch, a damaged Core and manual overrides on a live route', () => {
    const s = setup(mode), h = s.hulls[0];
    send(s, { type: 'automate', ship: h.id, plan: mine });
    expect(stats(s, h).jobs[0].status).toBe('noCore');
    equip(s, h);
    send(s, { type: 'automate', ship: h.id, plan: { ...mine, to: { station: 1 } } });
    next(s, 80, () => !!h.route.length);
    expect(stats(s, h).used).toBe(1);
    const p = core(h);
    send(s, { type: 'setActive', ship: h.id, module: p.id, on: false });
    expect(h.route).toHaveLength(0);
    step(s);
    expect(stats(s, h).jobs[0].status).toBe('corePower');
    send(s, { type: 'setActive', ship: h.id, module: p.id, on: true });
    next(s, 50, () => !!h.route.length);
    const hp = p.hp;
    p.hp = 1;
    step(s);
    expect(stats(s, h).used).toBe(0);
    expect(h.route).toHaveLength(0);
    p.hp = hp;
    next(s, 50, () => !!h.route.length);
    send(s, { type: 'move', ship: h.id, x: h.x, y: h.y + 23000, heading: null, queue: false });
    expect(h.route[0].kind).toBe('move');
    expect(stats(s, h).jobs.map(j => j.status)).toEqual(['manualRoute', 'manualRoute']);
    send(s, { type: 'stop', ship: h.id });
    for (let t = 0; t < 30; t++) step(s);
    expect(h.route).toHaveLength(0);
    send(s, { type: 'automationJob', job: 1, ship: h.id, action: 'resume' });
    next(s, 40, () => h.route[0]?.kind === 'mine');
    expect(stats(s, h).used).toBe(1);
    expect(stats(s, h).jobs[1].paused).toBe(true);
    clean(s);
  });

  it('releases pending transfer claims on cancellation without removing goods already on a bot', () => {
    const s = setup(mode), [a, b] = s.hulls;
    equip(s, b);
    send(s, freight(b.id, a.id));
    next(s, 200, () => s.corps[0].bots.some(x => x.good === g.polymer && x.n && x.job?.transfer !== undefined));
    const bot = s.corps[0].bots.find(x => x.n && x.good === g.polymer)!;
    const n = bot.n;
    send(s, { type: 'automationJob', job: 1, ship: b.id, action: 'cancel' });
    expect(bot.n).toBe(n);
    expect(s.corps[0].transfers).toHaveLength(0);
    expect(stats(s, b).jobs).toHaveLength(0);
    for (let t = 0; t < 160; t++) step(s);
    expect(cargoOf(a)[g.polymer] + cargoOf(b)[g.polymer]).toBe(10);
    expect(b.route).toHaveLength(0);
    clean(s);
  });

  it('limits a guest to its own jobs, re-pairs in transit and keeps the queue private', async () => {
    const table = openTable();
    let s!: State;
    await table.start({ mode, rivals: 0, seed: 7 }, state => {
      s = state;
      s.project.recipes = 2;
      equip(s, hullsOf(s, 1)[1]);
    });
    const [a, b] = hullsOf(s, 1), [host] = hullsOf(s, 0);
    const request = async (cmd: Command) => {
      const p = table.guest.send(cmd);
      await table.advance(10);
      return p;
    };
    expect(await request(freight(host.id, a.id))).toMatchObject({ ok: false });
    expect(await request(freight(b.id, host.id))).toMatchObject({ ok: false });
    expect(await request(freight(b.id, a.id))).toMatchObject({ ok: true });
    expect(await request({ type: 'automate', ship: b.id, plan: {
      kind: 'freight', good: 'niu', from: { station: 0 }, to: { station: 2 }, minStock: 4, minCargo: 5,
    } })).toMatchObject({ ok: true });
    await table.advance(100);
    const jobs = () => (table.guest.view!.ships[b.id] as OwnShipView).automation!.jobs;
    expect(jobs().map(j => j.id)).toEqual([1, 2]);
    expect(jobs()[0].active).toBe(true);
    expect((table.host.view!.ships[b.id] as OwnShipView | undefined)?.automation).toBeUndefined();
    await table.host.close();
    await table.advance(3);
    await table.reopenHost();
    await table.pair();
    await table.advance(4);
    table.host.resume();
    table.guest.resume();
    await table.advance(35);
    expect(table.guest.view!.seat).toBe(1);
    expect(jobs().map(j => j.id)).toEqual([1, 2]);
    expect(await request({ type: 'stop', ship: b.id })).toMatchObject({ ok: true });
    expect(jobs().every(j => j.status === 'manualRoute' && j.paused)).toBe(true);
    await table.guest.close();
    await table.host.close();
    const restored = await Authority.restore(table.phones.host.store, 'table');
    const ship = hullsOf(restored.state, 1)[1];
    expect(ship.route).toHaveLength(0);
    expect(stats(restored.state, ship).jobs.map(j => j.paused)).toEqual([true, true]);
    clean(restored.state);
  }, 60000);
});
