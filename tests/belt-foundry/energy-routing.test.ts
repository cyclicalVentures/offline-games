import { describe, expect, it } from 'vitest';
import { inspect, PACKET, payloadHash, type GameMode } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { claimsOf } from '../../src/games/belt-foundry/core/claims';
import { energyRoom } from '../../src/games/belt-foundry/core/hull';
import { withEnergy56 } from '../../src/games/belt-foundry/core/needs';
import { crewOf } from '../../src/games/belt-foundry/core/staff';
import type { Part } from '../../src/games/belt-foundry/core/state';
import { Authority, goesBack, RULES } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { at, Scene } from './scene';

// Crew starts on the left. The room on the right is closer to the engine,
// but walking past the engine to collect a packet there costs more.
function lane(mode: GameMode, nearBattery = false, cut = false) {
  const scene = new Scene({ mode });
  const batteryType = mode === 'warp' ? 'batteryRoom' : 'smallBattery';
  const modules = [
    ...Array.from({ length: 18 }, (_, x) => at(cut && x === 13 ? 'plating' : 'corridor', x, 0)),
    at('airlock', -1, 0, 2), at('quarters', 0, 1), at('command', 0, -2),
    at('reactor', nearBattery ? 15 : 3, -2), at(batteryType, nearBattery ? 3 : 15, -2),
    at('thruster', 11, 1, 1),
  ];
  if (!cut) expect(inspect(modules).issues).toEqual([]);
  const hull = scene.ship(modules);
  const engine = scene.part(hull, 'thruster');
  const battery = scene.part(hull, batteryType);
  const reactor = scene.part(hull, 'reactor');
  const { state } = scene;
  const set = (p: Part, n: number) => {
    state.ledger.energyMade += n - p.energy;
    p.energy = n;
  };
  set(battery, energyRoom(battery));
  scene.run(60);
  set(reactor, energyRoom(reactor));
  scene.drain(engine);
  const crew = crewOf(state, hull);
  const incoming = () => crew.filter(b => b.job?.task === 'energy' && 'part' in b.job.to && b.job.to.part === engine.id);
  const sources = () => incoming().map(({ job }) => job!.from && 'part' in job!.from ? job!.from.part : -1);
  return { scene, state, hull, engine, battery, reactor, set, incoming, sources };
}

describe.each(['warp', 'colony'] as const)('%s energy trips', mode => {
  it.each([false, true])('compares both walks with either room first, battery at the crew end = %s', near => {
    const { scene, engine, battery, reactor, sources } = lane(mode, near);
    scene.run(1);
    expect(sources()).toEqual(Array(3).fill((near ? battery : reactor).id));
    expect(engine.energy).toBe(0);
    scene.until(() => engine.energy === energyRoom(engine), 150);
  });

  it('picks the other source when the same idle crew starts at the far end', () => {
    const { scene, state, hull, battery, sources } = lane(mode);
    for (const bot of crewOf(state, hull)) if (!bot.job) {
      bot.at = { on: 'hull', hull: hull.id, path: [[15.5, 0.5]], start: state.tick };
    }
    scene.run(1);
    expect(sources()).toEqual(Array(3).fill(battery.id));
  });

  it('reserves the last packet once and does not recall bots when the source refills', () => {
    const { scene, state, engine, reactor, battery, set, incoming, sources } = lane(mode, true);
    set(battery, PACKET);
    scene.run(1);
    expect(sources().sort()).toEqual([battery.id, reactor.id, reactor.id].sort());
    const claims = claimsOf(state.corps[0]);
    expect(claims.packetsOut.get(battery.id)).toBe(PACKET);
    // The reactor also supplies concurrent battery refills. Count those separately.
    const refill = claims.packetsIn.get(battery.id) ?? 0;
    expect(claims.packetsOut.get(reactor.id)).toBe(2 * PACKET + refill);
    expect(claims.packetsIn.get(engine.id)).toBe(energyRoom(engine));
    const jobs = incoming().map(b => b.job);
    set(battery, 4 * PACKET);
    scene.run(2);
    expect(incoming()).toHaveLength(jobs.length);
    incoming().forEach((b, i) => expect(b.job).toBe(jobs[i]));
    const lost = state.ledger.energyLost;
    scene.until(() => engine.energy === energyRoom(engine), 150);
    expect(state.ledger.energyLost).toBe(lost);
  });

  it('keeps the last local packet for the module even with a high-priority remote buffer', () => {
    const { scene, hull, engine, battery, reactor, set, sources } = lane(mode);
    set(reactor, PACKET);
    set(engine, 2 * PACKET);
    set(battery, 4 * PACKET);
    scene.ok({ type: 'setPriority', ship: hull.id, module: battery.id, priority: 'high' });
    scene.run(1);
    expect(sources()).toEqual([reactor.id]);
  });

  it('waits when no usable room is connected and resumes when it recovers', () => {
    const { scene, engine, battery, reactor, sources } = lane(mode, false, true);
    const hp = reactor.hp;
    reactor.hp = 1;
    scene.run(30);
    expect(sources()).toEqual([]);
    expect(battery.energy).toBe(energyRoom(battery));
    expect(engine.energy).toBe(0);
    reactor.hp = hp;
    scene.run(1);
    expect(sources()).toEqual(Array(3).fill(reactor.id));
    scene.until(() => engine.energy === energyRoom(engine), 150);
  });

  it('rechecks a damaged source before taking a packet', () => {
    const { scene, engine, battery, reactor, sources } = lane(mode, true);
    scene.run(1);
    expect(sources()).toContain(battery.id);
    battery.hp = 1;
    scene.until(() => sources().includes(reactor.id), 60);
    scene.until(() => engine.energy === energyRoom(engine), 160);
    expect(battery.energy).toBe(energyRoom(battery));
  });

  it('replays an in-flight 28.56 haul and deduplicates its receipt after upgrading', async () => {
    const { state, hull, battery, sources } = lane(mode);
    const store = new MemoryStore();
    const { match } = state;
    const host = new Authority(state, [{ last: 0, receipts: [] }],
      { match, title: '', names: [], mode: 'host', phase: 'playing', updated: 0, tick: 0, devices: [] }, store);
    const command = { type: 'setCollect', ship: hull.id, on: false } as const;
    const request = { match, seat: 0, seq: 1, id: 'energy', hash: payloadHash(command), command };
    await host.flush(true);
    const pending = host.submit(0, request);
    withEnergy56(state, () => { for (let i = 0; i < 10; i++) host.tick(); });
    await host.flush();
    const receipt = await pending;
    expect(receipt.ok).toBe(true);
    expect(sources()).toEqual(Array(3).fill(battery.id));
    const row = (await store.load(match))!;
    expect(row.journal.length).toBeGreaterThan(1);
    row.checkpoint!.rules = '28.56';
    expect(goesBack(row)).toBe(0);
    await store.commit(match, { checkpoint: row.checkpoint! });
    const back = await Authority.restore(store, match);
    expect(hashOf(back.state)).toBe(hashOf(state));
    expect(await back.submit(0, request)).toEqual(receipt);
    for (let i = 0; i < 100; i++) back.tick();
    await back.flush(true);
    expect((await store.load(match))!.checkpoint!.rules).toBe(RULES);
    const again = await Authority.restore(store, match);
    expect(hashOf(again.state)).toBe(hashOf(back.state));
    expect(await again.submit(0, request)).toEqual(receipt);
  });
});
