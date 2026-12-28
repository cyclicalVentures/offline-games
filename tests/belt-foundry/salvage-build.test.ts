import { describe, expect, it } from 'vitest';
import { CARRY, parseCommand, payloadHash, type Command, type DesignPart, type GameMode, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { STEEL } from '../../src/games/belt-foundry/core/bag';
import { claimsFor } from '../../src/games/belt-foundry/core/claims';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { asPlaced, partCentre, planOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { withCrew42, type State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { roomFor, stored, usedSlots } from '../../src/games/belt-foundry/core/store';
import { Authority, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';

// No test cargo or map edits. Mine the visible starting asteroid until both
// rooms are full, remove the one holding steel, then refit the other end.
const start = (mode: GameMode) => newMatch({ mode, match: 'overflow', seed: 7, minutes: 50, players: [{ name: 'Player', human: true }] });
const ship = (s: State) => s.hulls.find(h => h.owner === 0)!;
const stores = (s: State) => planOf(ship(s)).stores;
const design = (s: State): DesignPart[] => ship(s).parts.map(p => ({ ...asPlaced(p), id: p.id }));
const large: DesignPart = { type: 'largeStorage', x: -9, y: -1, rot: 0, id: null };
const apply = (s: State, modules: DesignPart[]): Command => ({ type: 'refit', ship: ship(s).id, modules });
const send = (s: State, c: Command) => expect(perform(s, 0, parseCommand(c)!)).toMatchObject({ ok: true });
const run = (s: State, ticks: number, until = () => false) => {
  for (let i = 0; i < ticks && !until(); i++) step(s);
};
const floating = (s: State) => s.piles.reduce((n, p) => n + (p.good === STEEL ? p.n : 0), 0);
const hands = (s: State) => s.corps[0].bots.reduce((n, b) => n + (b.good === STEEL ? b.n : 0), 0);
const check = (s: State) => expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
const builds = (s: State) => s.corps[0].bots.filter(b => b.job?.task === 'build');
const removeAll = (s: State) => send(s, apply(s, design(s).filter(m => m.type !== 'smallStorage')));

describe.each(['warp', 'colony'] as const)('%s floating construction supply', mode => {
  it('recovers the live full-hold deadlock, carries only the bill and resumes a saved pickup', async () => {
    const s = start(mode);
    const id = ship(s).id;
    run(s, 5);
    expect(viewFor(s, 0).rocks[1]).toBeDefined();
    send(s, { type: 'mine', ship: id, rock: 1, queue: false });
    run(s, 1800, () => stores(s).every(p => usedSlots(p) === 8));
    send(s, { type: 'stop', ship: id });
    send(s, { type: 'setCollect', ship: id, on: false });
    run(s, 60);
    expect(stores(s).map(p => roomFor(p, STEEL))).toEqual([0, 0]);
    const removed = stores(s).find(p => stored(p, STEEL))!;
    send(s, apply(s, design(s).filter(p => p.id !== removed.id)));
    expect(floating(s)).toBe(88);
    expect(roomFor(stores(s)[0], STEEL)).toBe(0);
    const order = apply(s, [...design(s).map(m => m.type === 'smallStorage' ? { ...m, x: -2, y: 1 } : m), large]);
    const store = new MemoryStore();
    const live = new Authority(s, [{ last: 0, receipts: [] }], {
      match: s.match, phase: 'playing', tick: s.tick, mode: 'solo', updated: 0, title: '', names: ['Player'], devices: [],
    }, store);
    const envelope = { match: s.match, seat: 0, id: 'upgrade', seq: 1, hash: payloadHash(order), command: order };
    const submitted = live.submit(0, envelope);
    await live.flush(true);
    const receipt = await submitted;
    expect(receipt.ok).toBe(true);
    // A player who upgrades from .17 mid-deadlock must finish the recorded
    // ticks under the old crew rules, then start hauling on new ticks.
    withCrew42(s, () => run(s, 350));
    await live.flush(true);
    const checkpoint = (await store.load(s.match))!.checkpoint!;
    withCrew42(s, () => run(s, 100));
    expect([floating(s), ship(s).ghosts[0].made[STEEL], builds(s).length]).toEqual([88, 0, 0]);
    const saved = {
      checkpoint: { ...checkpoint, rules: '21.42' },
      journal: [{ tick: s.tick, n: checkpoint.after + 1, action: null }],
    };
    await store.commit(s.match, saved);
    expect(goesBack(saved)).toBe(0);
    const host = await Authority.restore(store, s.match);
    expect(hashOf(host.state)).toBe(hashOf(s));
    expect(await host.submit(0, envelope)).toEqual(receipt);
    const before = host.state;
    const pileIds = new Set(before.piles.filter(p => p.good === STEEL).map(p => p.id));
    let outside = false, loaded = false, throughDoor = false, partial = false, copied = false;
    const loads = new Set<number>();
    const target = ship(before).ghosts[0].id;
    let resumed: Authority | undefined;
    for (let i = 0; i < 300 && ship(before).ghosts.length; i++) {
      host.tick();
      resumed?.tick();
      const claims = claimsFor(before, before.corps[0]);
      const delivered = ship(before).ghosts[0]?.made[STEEL] ?? 16;
      partial ||= delivered > 0 && delivered < 16;
      expect(delivered + floating(before) + hands(before)).toBe(88);
      expect((claims.into.get(target)?.[STEEL] ?? 0) + delivered).toBeLessThanOrEqual(16);
      for (const [key, n] of claims.piles)
        expect(n).toBeLessThanOrEqual(before.piles.find(p => p.id === key)!.n);
      for (const b of builds(before)) {
        const from = b.job!.from!;
        expect('pile' in from && pileIds.has(from.pile)).toBe(true);
        expect(b.n).toBeLessThanOrEqual(CARRY);
        if (b.at.on === 'space') {
          outside = true;
          if (b.n) loaded = true;
        }
        if (b.at.on === 'hull' && b.n) throughDoor = true;
        if (b.n) loads.add(b.n);
      }
      if (loaded && !copied) {
        const v = viewFor(before, 0).ships[id] as OwnShipView;
        expect(v.ghosts[target].incoming.steel).toBe(claims.into.get(target)![STEEL]);
        await host.flush(true);
        resumed = await Authority.restore(store, before.match);
        copied = true;
      }
    }
    expect([outside, loaded, throughDoor, partial, copied]).toEqual([true, true, true, true, true]);
    expect(loads.has(1)).toBe(true);
    expect(ship(before).ghosts).toHaveLength(0);
    expect(stores(before).find(p => p.id === target)?.made[STEEL]).toBe(16);
    expect([floating(before), hands(before), ship(before).collect]).toEqual([72, 0, false]);
    expect(hashOf(resumed!.state)).toBe(hashOf(before));
    check(before);
  }, 30000);

  it('works with no storage, also for corridors, without enabling collection', () => {
    const s = start(mode);
    send(s, { type: 'setCollect', ship: ship(s).id, on: false });
    removeAll(s);
    expect(stores(s)).toHaveLength(0);
    expect(floating(s)).toBe(96);
    send(s, apply(s, [...design(s), large, { id: null, type: 'corridor', x: -5, y: 3, rot: 0 }]));
    run(s, 300);
    expect(ship(s).ghosts).toHaveLength(0);
    expect(floating(s)).toBe(78);
    expect(stores(s).map(usedSlots)).toEqual([0]);
    check(s);
  });

  it.each([true, false])('loses its last normal door during loaded flight, usable Command %s', available => {
    const s = start(mode), h = ship(s);
    send(s, { type: 'setCollect', ship: h.id, on: false });
    removeAll(s);
    run(s, 40);
    send(s, apply(s, [...design(s), large]));
    run(s, 160, () => builds(s).some(b => b.n && b.at.on === 'space'));
    const bot = builds(s).find(b => b.n && b.at.on === 'space')!;
    expect(bot).toBeDefined();
    const { airlocks: [door], commands: [command] } = planOf(h);
    hurt(s, h, door, 1000, partCentre(h, door));
    if (!available) hurt(s, h, command, 170, partCentre(h, command));
    const loose = floating(s) + hands(s);
    let returned = false;
    for (let i = 0; i < 750; i++) {
      step(s);
      returned ||= bot.at.on === 'hull' && !!bot.n;
      if (available && stores(s).length) break;
    }
    expect(returned).toBe(available);
    expect(stores(s).length).toBe(+available);
    if (!available) {
      expect(bot.at.on).toBe('space');
      expect(h.commandReady).toBeUndefined();
      expect(hands(s)).toBe(0);
      expect(floating(s)).toBe(loose);
    }
    expect(h.collect).toBe(false);
    check(s);
  });

  it.each(['loading', 'toTarget'] as const)('cancels at %s without destroying or manufacturing the load', stage => {
    const s = start(mode);
    removeAll(s);
    const id = ship(s).id;
    run(s, 40);
    expect([floating(s), hands(s), ship(s).collect]).toEqual([96, 0, true]);
    send(s, apply(s, [...design(s), large]));
    run(s, 150, () => builds(s).some(b => b.job!.step === stage));
    expect(builds(s).some(b => b.job!.step === stage)).toBe(true);
    send(s, { type: 'cancelRefit', ship: id });
    run(s, 180);
    expect([floating(s), hands(s), builds(s).length, stores(s).length]).toEqual([96, 0, 0, 0]);
    expect(claimsFor(s, s.corps[0]).piles.size).toBe(0);
    check(s);
  });
});
