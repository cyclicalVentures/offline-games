import { describe, expect, it, vi } from 'vitest';
import { CELL, PACKET, PROSPECTOR, TICK_RATE, inspect, payloadHash, type OwnShipView, type Priority, type Placed } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { pour } from '../../src/games/belt-foundry/core/bag';
import { claimsFor } from '../../src/games/belt-foundry/core/claims';
import { assign, withStaffing63 } from '../../src/games/belt-foundry/core/crew';
import { cargoOf, muzzle } from '../../src/games/belt-foundry/core/hull';
import { needsOf } from '../../src/games/belt-foundry/core/needs';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { assemble, newMatch } from '../../src/games/belt-foundry/core/match';
import { portsOf } from '../../src/games/belt-foundry/core/ports';
import { drop, oreIn } from '../../src/games/belt-foundry/core/rocks';
import { AGEING, PATIENCE } from '../../src/games/belt-foundry/core/rules';
import { discover } from '../../src/games/belt-foundry/core/sight';
import { crewOf, operating, staffed } from '../../src/games/belt-foundry/core/staff';
import type { Bot, Part, Rock, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, goesBack } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { Bridge } from '../../src/games/belt-foundry/ui/bridge';
import { roomInfo } from '../../src/games/belt-foundry/ui/inspection';
import { Scene, at, g } from './scene';

const design = PROSPECTOR.modules.filter(m => m.type !== 'beam')
  .map(m => m.type === 'drill' ? at('bigDrill', 2, -2) : m);
const operators = (crew: Bot[], part: Part) => crew.filter(({ job }) =>
  job?.task === 'operate' && 'part' in job.to && job.to.part === part.id);

function field(s: State, seat = 0, more: Placed[] = []) {
  expect(inspect([...design, ...more]).issues).toEqual([]);
  const h = assemble(s, seat, 'Drill II', [...design, ...more]);
  for (const p of h.parts) pour(s.ledger.start, p.made);
  Object.assign(h, { x: 0, y: 330 * CELL, heading: 0, stance: 'hold', collect: true });
  const drill = h.parts.find(p => p.type === 'bigDrill')!;
  const cmd = h.parts.find(p => p.type === 'command')!;
  const reactor = h.parts.find(p => p.type === 'reactor')!;
  const from = muzzle(h, drill), pivot = { x: 6 * CELL, y: 7.5 * CELL };
  const rock: Rock = { id: s.nextBody++, kind: 'asteroid', rows: Array(15).fill('a'.repeat(12)), odd: {}, revision: 1,
    heading: 0, vx: 0, vy: 0, spin: 0, moved: 0, pivot,
    x: from.x + 6 * CELL + pivot.x, y: from.y };
  s.rocks.push(rock);
  pour(s.ledger.start, oreIn(rock));
  discover(s, s.corps[seat], rock, true);
  const corp = s.corps[seat], crew = crewOf(s, h);
  const high = { type: 'setPriority', ship: h.id, module: drill.id, priority: 'high' } as const;
  const loose = (n: number) => {
    const port = portsOf(h, s)[0].at;
    for (let i = 0; i < n; i++) {
      const p = { x: port.x - (6 + i) * CELL, y: port.y };
      drop(s, 0, 5, p, p);
      s.ledger.start[0] += 5;
    }
  };
  return { s, h, corp, crew, cmd, reactor, drill, rock, high, loose };
}

function dispatch(priority: Priority, hands: number, ...more: Placed[]) {
  const scene = new Scene();
  const f = field(scene.state, 0, more);
  const { s, h, drill, rock, corp, crew, high } = f;
  scene.ok({ ...high, priority });
  drill.dig = { rock: rock.id, cell: 7 * 64, done: 0 };
  const available = crew.slice(0, hands);
  const send = () => assign(s, corp, h, available);
  const waiting = () => needsOf(s, corp, h, claimsFor(s, corp));
  return { ...f, scene, send, waiting, available };
}

describe('priority, demand and physically available hands', () => {
  it('gives High all four reachable posts ahead of a lower-priority sensor and fresh loose ore', () => {
    const f = dispatch('medium', 6, at('radar', 1, -2));
    const sensor = f.scene.part(f.h, 'radar');
    f.scene.ok({ ...f.high, module: sensor.id, priority: 'low' });
    const counts = () => [f.cmd, f.reactor, f.drill, sensor].map(part => operators(f.crew, part).length);
    f.send();
    expect(counts()).toEqual([1, 1, 3, 1]);
    f.scene.ok(f.high);
    f.loose(4);
    f.send();
    expect(counts()).toEqual([1, 1, 4, 0]);
    f.scene.ok({ ...f.high, priority: 'low' });
    f.send();
    expect(counts()).toEqual([1, 1, 1, 0]);
    expect(f.available.filter(b => b.job?.task === 'collect')).toHaveLength(3);
  });

  it('gives each equal drill a first turn and shares the remaining hands evenly', () => {
    const f = dispatch('high', 6, at('corridor', 1, -2), at('corridor', 1, -3), at('drill', 2, -4));
    const second = f.scene.part(f.h, 'drill');
    second.dig = { ...f.drill.dig! };
    f.scene.ok({ ...f.high, module: second.id });
    f.send();
    expect([operators(f.crew, f.drill).length, operators(f.crew, second).length]).toEqual([2, 2]);
  });

  it('keeps a short crew at Command and power, with no hypothetical hauler', () => {
    for (const n of [2, 3, 4, 5, 6]) {
      const f = dispatch('high', n);
      f.send();
      for (const part of [f.cmd, f.reactor]) expect(operators(f.crew, part)).toHaveLength(1);
      const posts = operators(f.crew, f.drill).map(b => b.job!.post);
      expect(new Set(posts).size).toBe(n - 2);
    }
  });

  it('does not demand four bots with no target, no power, a broken room or the switch off', () => {
    for (const condition of ['noTarget', 'empty', 'broken', 'off']) {
      const f = dispatch('high', 10);
      if (condition === 'noTarget') f.drill.dig = null;
      if (condition === 'empty') f.scene.drain(f.drill);
      if (condition === 'broken') f.drill.hp = 0;
      if (condition === 'off') f.scene.ok({ type: 'setActive', ship: f.h.id, module: f.drill.id, on: false });
      f.send();
      expect(operators(f.crew, f.drill), condition).toHaveLength(0);
      if (condition === 'empty') expect(f.crew.some(b => b.job?.task === 'energy')).toBe(true);
    }
  });

  it('does not give up a post for an unavailable energy source, but releases it for a real delivery', () => {
    const f = dispatch('high', 6);
    f.scene.drain(f.reactor);
    f.scene.drain(f.drill);
    f.drill.energy = 1;
    f.s.ledger.energyMade++;
    f.send();
    f.s.tick += PATIENCE;
    f.send();
    expect(f.waiting().some(n => n.task === 'energy' && !n.sources?.length)).toBe(true);
    expect(operators(f.crew, f.drill)).toHaveLength(4);
    f.reactor.energy = PACKET;
    f.s.ledger.energyMade += PACKET;
    f.send();
    expect(f.crew.filter(b => b.job?.task === 'energy')).toHaveLength(1);
    expect(operators(f.crew, f.drill)).toHaveLength(3);
    f.scene.check();
  });

  it('lets the last operator service an overdue pickup without leaving Command or the reactor', () => {
    const f = dispatch('high', 3);
    f.loose(1);
    f.send();
    expect(operators(f.crew, f.drill)).toHaveLength(1);
    f.s.tick += Math.ceil(AGEING.most / AGEING.each * TICK_RATE) + 1;
    f.send();
    for (const room of [f.cmd, f.reactor]) expect(operators(f.crew, room)).toHaveLength(1);
    expect(f.available.filter(bot => bot.job?.task === 'collect')).toHaveLength(1);
  });

  it('dispatches a waiting pickup once and finishes it after High is toggled', () => {
    const f = dispatch('high', 6);
    f.loose(1);
    f.send();
    expect(operators(f.crew, f.drill)).toHaveLength(4);
    f.s.tick += PATIENCE;
    f.send();
    const carrier = f.available.find(b => b.job?.task === 'collect')!;
    expect(carrier).toBeDefined();
    const job = carrier.job;
    f.scene.ok({ ...f.high, priority: 'medium' });
    f.send();
    f.scene.ok(f.high);
    f.send();
    expect(carrier.job).toBe(job);
    expect(operators(f.crew, f.drill)).toHaveLength(3);
    f.scene.until(() => carrier.n > 0, 180);
    f.scene.ok({ type: 'setCollect', ship: f.h.id, on: false });
    f.scene.until(() => cargoOf(f.h)[0] >= 5, 160);
    expect(carrier.n).toBe(0);
  });
});

describe.each(['warp', 'colony'] as const)('%s Drill II allocation', mode => {
  it('reproduces one of four at ten seconds on .42 and runs full crews more often with real energy and pickups', () => {
    const run = (state: State) => {
      const f = field(state);
      const { s, h, high, crew, drill, cmd, reactor } = f;
      expect(perform(s, 0, high)).toMatchObject({ ok: true });
      let one = 0, full = 0, power = 0;
      const atTen = { operators: 0, hauling: 0, power: 0 };
      for (let t = 1; t <= 400; t++) {
        const before = drill.energy;
        step(s);
        if (drill.energy > before) power++;
        if (t > 40 && (!operating(s, cmd) || !staffed(s, reactor))) throw Error('Lost the helm or reactor');
        const posts = operators(crew, drill);
        if (posts.length !== new Set(posts.map(b => b.job!.post)).size) throw Error('Duplicate operator');
        const working = posts.filter(b => b.job!.step === 'working').length;
        if (working === 1) one++;
        if (working === 4) full++;
        if (t === 100) {
          atTen.operators = working;
          atTen.hauling = crew.filter(b => b.job?.task === 'collect').length;
          atTen.power = crew.filter(b => b.job?.task === 'energy').length;
        }
      }
      const delivered = cargoOf(h)[0];
      expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
      return { one, full, delivered, power, atTen };
    };
    const legacy = new Scene({ mode, seed: 7 }).state;
    const old = withStaffing63(legacy, () => run(legacy));
    const current = run(new Scene({ mode, seed: 7 }).state);
    expect(old.atTen).toEqual({ operators: 1, hauling: 5, power: 2 });
    expect(current.full).toBeGreaterThan(old.full);
    expect(current.one).toBeLessThan(old.one);
    expect(current.power).toBeGreaterThan(0);
    expect(current.delivered).toBeGreaterThan(0);
  });

  it('finishes the old priority journal before running new ticks and surviving another save', async () => {
    const match = 'crew-' + mode;
    const s = newMatch({ match, mode, seed: 7, players: [{ name: 'A', human: true }, { name: 'B', human: true }] });
    expect(s.firms?.length).toBeGreaterThan(0);
    const { drill, crew, high } = field(s);
    const store = new MemoryStore();
    const host = new Authority(s, s.corps.map(() => ({ last: 0, receipts: [] })),
      { match, phase: 'playing', tick: 0, title: '', mode: 'host', names: ['A', 'B'], updated: 0, devices: [] }, store);
    await host.flush(true);
    const envelope = { match, seat: 0, id: 'high', seq: 1, command: high, hash: payloadHash(high) };
    const result = host.submit(0, envelope);
    await host.flush();
    const receipt = await result;
    expect(receipt.ok).toBe(true);
    withStaffing63(s, () => { for (let i = 0; i < 120; i++) host.tick(); });
    await host.flush();
    const row = (await store.load(match))!, checkpoint = row.checkpoint!;
    expect(operators(crew, drill).length).toBeGreaterThan(1);
    expect(row.journal.some(j => j.action)).toBe(true);
    checkpoint.rules = '31.63';
    checkpoint.state = JSON.stringify({ ...JSON.parse(checkpoint.state), schema: 31 });
    await store.commit(match, { checkpoint });
    expect(goesBack(row)).toBe(0);
    const resumed = await Authority.restore(store, match);
    expect(hashOf(resumed.state)).toBe(hashOf(s));
    expect(await resumed.submit(0, envelope)).toEqual(receipt);
    await resumed.flush(true);
    const restored = await Authority.restore(store, match);
    for (let i = 0; i < 80; i++) { resumed.tick(); restored.tick(); }
    expect(hashOf(restored.state)).toBe(hashOf(resumed.state));
    expect([...problems(restored.state), ...tallyProblems(restored.state)]).toEqual([]);
  });

  it.each([0, 1])('uses the High action on seat %i and shows operators separately from arrivals on rejoin', async seat => {
    const table = openTable({ host: 'One', guest: 'Two' });
    let setup!: ReturnType<typeof field>;
    await table.start({ mode, rivals: 0, seed: 7 }, s => { setup = field(s, seat); });
    const { s, h, drill } = setup;
    const phone = () => seat ? table.guest : table.host;
    const room = () => (phone().view!.ships[h.id] as OwnShipView).modules[drill.id];
    const info = () => roomInfo(phone().view!, h.id, drill.id, room());
    await table.advance(4);
    expect(info()).toContain('data-do="priority:high"');
    const bridge = Object.assign(Object.create(Bridge.prototype), {
      state: { ship: h.id, focus: { kind: 'ship', id: h.id, module: drill.id } },
      session: phone(), view: phone().view, signal: new AbortController().signal, panel: 'module', floor: '',
      shelf: { act: () => false }, render() {}, refresh() {}, toast: vi.fn(),
    });
    bridge.run('priority:high');
    await table.advance(5);
    expect(drill.priority).toBe('high');
    expect(room().priority).toBe('high');
    expect(room().staff!.coming).toBeGreaterThan(0);
    expect(info()).toContain(' coming');
    for (let i = 0; i < 60 && room().staff!.have < 4; i++) await table.advance(1);
    expect(info()).toContain('4 of 4 bots');
    await table.advance(70);
    table.host.askPause();
    await table.advance(6);
    await table.guest.close();
    await table.advance(3);
    await table.reopenGuest();
    await table.pair();
    await table.advance(5);
    expect(room().priority).toBe('high');
    const back = await Authority.restore(table.phones.host.device.store, 'table');
    while (back.state.tick < s.tick) back.tick();
    expect(hashOf(back.state)).toBe(hashOf(s));
    expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
  }, 30000);
});

const workshop = (mode: 'warp' | 'colony', split = false) => {
  const scene = new Scene({ mode });
  const { state } = scene;
  const layout = [
    ...Array.from({ length: 15 }, (_, x) => at(split && x === 5 ? 'plating' : 'corridor', x, 0)),
    at('airlock', -1, 0, 2), at('quarters', 0, 1), at('command', 0, -2),
    at('reactor', 3, -2), at('smallStorage', 3, 1), at('thruster', 12, 1, 1),
    at('fab2', 6, -2), at('fab3', 9, -3),
  ];
  if (!split) expect(inspect(layout).issues).toEqual([]);
  const ship = scene.ship(layout);
  const crew = crewOf(state, ship);
  const [a, b] = [scene.part(ship, 'fab2'), scene.part(ship, 'fab3')];
  const priority = (part: Part, priority: Priority) =>
    scene.ok({ type: 'setPriority', ship: ship.id, module: part.id, priority });
  for (const part of [a, b]) {
    scene.ok({ type: 'setRecipe', ship: ship.id, module: part.id, good: 'wire', limit: null });
    part.input![g('copper')] = 4;
    state.ledger.start[g('copper')] += 4;
    part.busy = 80;
  }
  priority(a, 'low');
  priority(b, 'high');
  const send = (n: number) => assign(state, state.corps[0], ship, crew.slice(0, n));
  const counts = () => [operators(crew, a).length, operators(crew, b).length];
  return { scene, state, ship, a, b, crew, priority, send, counts };
};

describe.each(['warp', 'colony'] as const)('%s minimum teams', mode => {
  it('dispatches a full pair, retains both walks and changes teams on a priority change', () => {
    const { scene, a, b, crew, priority, send, counts } = workshop(mode);
    send(3);
    expect(counts()).toEqual([0, 0]);
    send(4);
    expect(counts()).toEqual([0, 2]);
    const walking = operators(crew, b).map(bot => bot.job);
    send(5);
    expect(counts()).toEqual([0, 2]);
    operators(crew, b).forEach((bot, i) => expect(bot.job).toBe(walking[i]));
    priority(b, 'low');
    priority(a, 'high');
    send(5);
    expect(counts()).toEqual([2, 0]);
    send(6);
    expect(counts()).toEqual([2, 2]);
    scene.check();
  });

  it('leaves the free hand for a real delivery when only one of two posts can be reached', () => {
    const { state, scene, ship, send, counts, crew } = workshop(mode, true);
    crew[3].at = { on: 'hull', hull: ship.id, path: [[6.5, 0.5]], start: state.tick };
    const p = portsOf(ship, state)[0].at;
    drop(state, g('iron'), 5, p, p);
    state.ledger.start[g('iron')] += 5;
    scene.ok({ type: 'setCollect', ship: ship.id, on: true });
    send(4);
    expect(counts()).toEqual([0, 0]);
    expect(crew.filter(bot => bot.job?.task === 'collect')).toHaveLength(1);
  });

  it('completes both recipes and brings the real output to storage', () => {
    const { scene, state, a, b, ship } = workshop(mode);
    scene.until(() => scene.stock(ship, 'wire') === 16, 450);
    expect(a.fab!.left + b.fab!.left).toBe(0);
    expect(state.ledger.produced[g('wire')]).toBe(16);
    scene.check();
  });

  it('does not block a running team for an unpowered, switched-off or input-starved higher priority room', () => {
    const { state, scene, ship, b, send, counts } = workshop(mode);
    const change = (on: boolean) => scene.ok({ type: 'setActive', ship: ship.id, module: b.id, on });
    change(false);
    send(4);
    expect(counts()).toEqual([2, 0]);
    change(true);
    b.input![g('copper')] = 0;
    state.ledger.start[g('copper')] -= 4;
    send(4);
    expect(counts()).toEqual([2, 0]);
    b.input![g('copper')] = 4;
    state.ledger.start[g('copper')] += 4;
    send(4);
    expect(counts()).toEqual([0, 2]);
    scene.drain(b);
    send(4);
    expect(operators(crewOf(state, ship), b)).toHaveLength(0);
    expect(crewOf(state, ship).some(bot => bot.job?.task === 'energy')).toBe(true);
    scene.check();
  });
});

it('keeps Warp drive rooms in complete pairs and releases an empty room for power', () => {
  const scene = new Scene();
  const ship = scene.ship([
    ...Array.from({ length: 13 }, (_, x) => at('corridor', x, 0)),
    at('quarters', 0, 1), at('command', 0, -2), at('reactor', 3, -2),
    at('warpCore', 5, -3), at('manifold', 8, -2),
  ]);
  const { state } = scene;
  const crew = crewOf(state, ship).slice(0, 5);
  const core = scene.part(ship, 'warpCore'), manifold = scene.part(ship, 'manifold');
  const send = () => assign(state, state.corps[0], ship, crew);
  const counts = () => [operators(crew, core).length, operators(crew, manifold).length];
  scene.ok({ type: 'setPriority', ship: ship.id, module: manifold.id, priority: 'high' });
  send();
  expect(counts()).toEqual([0, 2]);
  scene.drain(manifold);
  send();
  expect(counts()).toEqual([2, 0]);
  expect(crew.some(bot => bot.job?.task === 'energy')).toBe(true);
});
