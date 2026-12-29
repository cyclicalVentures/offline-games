import { describe, expect, it } from 'vitest';
import { CELL, TURN, CREDIT, GOODS, GOOD_INFO, PIRATE_LEVELS, PIRATE_SCHEDULE, isProtected, ticks, type BeltSession, type GameMode, type PirateDifficulty } from '../../src/games/belt-foundry/shared';
import { hashOf, inventory, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { bag, indexOf, pour, toStock } from '../../src/games/belt-foundry/core/bag';
import { raidCargo, runRaiders } from '../../src/games/belt-foundry/core/colony/raiders';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { GIVES_UP, raidTier, waveAt, type PirateMind } from '../../src/games/belt-foundry/core/rivals/colony/pirates';
import { ahead } from '../../src/games/belt-foundry/core/rivals/war';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { ageVolumes } from '../../src/games/belt-foundry/core/volume';
import { step } from '../../src/games/belt-foundry/core/step';
import { contents, take, usedSlots } from '../../src/games/belt-foundry/core/store';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { Authority, goesBack } from '../../src/games/belt-foundry/net/authority';
import { openFixture, openTable } from '../../src/games/belt-foundry/net/fixture';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { readGuest, readHost } from '../../src/games/belt-foundry/net/wire';
import { company } from '../../src/games/belt-foundry/ui/identity';

const minute = ticks(60);
const game = (mode: GameMode, pirates?: PirateDifficulty, count = 1, practice = false) =>
  newMatch({ mode, pirates, match: 'raids', seed: 37, practice,
    players: Array.from({ length: count }, (_, i) => ({ name: 'Seat ' + i, human: true })) });
const fleet = (s: State) => s.hulls.filter(h => s.corps[h.owner].raider);
const hold = (h: Hull) => h.parts.find(p => p.store)!;
const piles = (s: State) => s.piles.reduce((b, p) => { b[p.good] += p.n; return b; }, bag());
function strike(s: State, h: Hull, room: 'command' | 'smallStorage') {
  const p = h.parts.find(p => p.type === room)!;
  hurt(s, h, p, p.hp, partCentre(h, p), 0);
}
const clean = (s: State) => {
  expect(problems(s)).toEqual([]);
  expect(tallyProblems(s)).toEqual([]);
};
function wave(mode: GameMode, pirates: PirateDifficulty, wave = 0, count = 1) {
  const s = game(mode, pirates, count);
  const { first, every } = PIRATE_SCHEDULE[pirates];
  s.tick = (first + every * wave) * minute - 1;
  step(s);
  return s;
}

it('bounds all schedules even if Warp continues indefinitely or Colony extends', () => {
  const expected = { easy: [8, 20, 32, 44], standard: [6, 14, 22, 30, 38, 46], hard: [5, 12, 19, 26, 33, 40, 47] };
  for (const level of PIRATE_LEVELS) {
    const arrivals = (ends: number) => Array.from({ length: 180 }, (_, n) => n)
      .filter(n => waveAt(n * minute, ends, level) !== null);
    expect(arrivals(Infinity)).toEqual(expected[level]);
    expect(arrivals(30 * minute)).toEqual(expected[level].filter(n => n <= 26));
    expect(arrivals(120 * minute)).toEqual(expected[level]);
    expect(waveAt(expected[level][0] * minute + 1, Infinity, level)).toBeNull();
  }
});

it('keeps rewards bounded, with a single rare component on the heaviest ships only', () => {
  const rare = new Set<number>();
  for (let seed = 1; seed <= 60; seed++) {
    const values = ([0, 1, 2] as const).map(tier => {
      const cargo = raidCargo(tier, seed, 2);
      expect(cargo.steel).toBe(30);
      expect((cargo.core ?? 0) + (cargo.radar ?? 0)).toBe(tier === 2 ? 1 : 0);
      if (cargo.core) rare.add(seed);
      return GOODS.reduce((v, g) => v + (g === 'steel' ? 0 : (cargo[g] ?? 0) * GOOD_INFO[g].reference / CREDIT), 0);
    });
    expect(values[0]).toBeGreaterThanOrEqual(100);
    expect(values[1]).toBeGreaterThan(values[0]);
    expect(values[2]).toBeGreaterThan(values[1]);
    expect(values[2]).toBeLessThan(600);
  }
  expect(rare.size).toBeGreaterThan(0);
  expect(rare.size).toBeLessThan(30);
});

describe.each(['warp', 'colony'] as const)('%s pirates', mode => {
  it.each(PIRATE_LEVELS)('spawns %s outside safe zones with real cargo, never a racing company', level => {
    const s = wave(mode, level);
    const [ship] = fleet(s);
    expect(ship.name).toBe(level === 'hard' ? 'Cutter' : 'Skiff');
    expect(isProtected(s.world, ship)).toBe(false);
    expect(usedSlots(hold(ship))).toBeLessThanOrEqual(5);
    expect(toStock(contents(hold(ship)))).toEqual(raidCargo(raidTier(0, level), s.seed, 0));
    const view = viewFor(s, 0);
    expect(view.corps[ship.owner]).toBeUndefined();
    expect(company(view, ship.owner)).toBe('Pirates');
    expect(ahead(view, ship.owner)).toBe(false);
    expect(s.accounts[ship.owner].cash).toBe(0);
    expect(s.corps[0].notices.find(n => n.code === 'raidersSighted')).toMatchObject({ n: 1 });
    clean(s);
  });

  it.each([false, true])('drops the surviving hold once on defeat, storage destroyed first = %s', destroyed => {
    const s = wave(mode, 'hard', 1);
    const [ship] = fleet(s);
    expect(ship.name).toBe('Marauder');
    const store = hold(ship);
    const ammo = take(store, indexOf.steel, 7);
    s.ledger.fired[indexOf.steel] += ammo;
    const cargo = contents(store);
    const before = inventory(s), money = s.accounts[0].cash;
    const loose = piles(s);
    if (destroyed) strike(s, ship, 'smallStorage');
    strike(s, ship, 'command');
    expect(fleet(s)).toHaveLength(0);
    expect(inventory(s)).toEqual(before);
    const delta = pour(piles(s), loose, -1);
    for (const g of ['core', 'radar', 'exchanger'] as const) expect(delta[indexOf[g]]).toBe(cargo[indexOf[g]]);
    expect(s.accounts[0].cash).toBe(money);
    const wreck = s.rocks.find(r => r.ship?.owner === ship.owner);
    expect(wreck).toBeTruthy();
    for (const part of wreck!.ship!.parts) expect(contents(part)).toEqual(bag());
    const resumed = JSON.parse(JSON.stringify(s)) as State;
    for (let n = 0; n < 30; n++) { step(s); step(resumed); }
    expect(hashOf(resumed)).toBe(hashOf(s));
    clean(s);
  });

  it('keeps the hold private during a fight, then allows bots to recover actual parts', () => {
    const s = newMatch({ mode, pirates: 'hard', seed: 37, match: 'fight',
      players: [{ name: 'Collector', human: true }, { name: 'Rival', human: false }] });
    s.tick = 12 * minute - 1;
    step(s);
    const pirates = fleet(s);
    // Two encounters in open space, one with a real industrial rival.
    // Let the pilots do their own targeting.
    for (const i of [0, 1]) {
      const victim = s.hulls.find(h => h.owner === i)!;
      const y = (i ? -500 : 500) * CELL;
      Object.assign(victim, { x: 500 * CELL, y, heading: 0, moved: s.tick });
      Object.assign(pirates[i], { x: 526 * CELL, y, heading: TURN / 2, moved: s.tick });
    }
    for (let i = 0; i < 36; i++) step(s);
    const pirate = pirates[0];
    expect(pirate.route[0]?.kind).toBe('attack');
    const view = viewFor(s, 0);
    expect(view.ships[pirate.id].own).toBe(false);
    expect(view.ships[pirate.id]).not.toHaveProperty('cargo');
    // Force the final hit, then leave movement, collection and repairs to the sim.
    strike(s, pirate, 'command');
    for (let i = 0; i < 380; i++) step(s);
    const miner = viewFor(s, 0).ships[s.hulls[0].id];
    expect(miner.own && miner.cargo.stock).toMatchObject({ radar: 1, motor: 6, exchanger: 4 });
    expect(s.corps[1].tally!.taken).toBeGreaterThan(0);
    clean(s);
  }, 30000);

  it('keeps the deadline of a raider with a disabled helm', () => {
    const s = wave(mode, 'easy');
    const [ship] = fleet(s);
    const helm = ship.parts.find(p => p.type === 'command')!;
    hurt(s, ship, helm, helm.hp - 1, partCentre(ship, helm), 0);
    s.tick += 13; // The first look by seat 1.
    runRaiders(s, s.colony);
    const mind = s.corps[ship.owner].mind as PirateMind;
    expect(mind.raids[ship.id].began).toBe(s.tick);
    s.tick += GIVES_UP + 20;
    runRaiders(s, s.colony);
    expect(fleet(s)).toHaveLength(0);
    clean(s);
  });

  it('retires an unengaged patrol without a free wreck, including in a safe zone', () => {
    const s = wave(mode, 'easy');
    const [ship] = fleet(s);
    while (!s.corps[ship.owner].mind) step(s);
    const mind = s.corps[ship.owner].mind as PirateMind;
    const began = mind.raids[ship.id].began;
    Object.assign(ship, { x: s.world.zones[0].x, y: s.world.zones[0].y, vx: 0, vy: 0 });
    const rockCount = s.rocks.length;
    const loose = piles(s);
    s.tick = began + GIVES_UP + 20;
    runRaiders(s, s.colony);
    expect(fleet(s)).toHaveLength(0);
    expect(s.rocks).toHaveLength(rockCount);
    expect(piles(s)).toEqual(loose);
    expect(s.ledger.exported[indexOf.wire]).toBeGreaterThanOrEqual(8);
    clean(s);
  });

  it('keeps raids in a full eight-seat game, with at most four patrols and no pirates in either tutorial', () => {
    const s = wave(mode, 'standard', 0, 8);
    expect(fleet(s)).toHaveLength(4);
    expect(fleet(s).every(h => !isProtected(s.world, h))).toBe(true);
    expect(s.corps.slice(0, 8).every(c => c.notices.some(n => n.code === 'raidersSighted' && n.n === 4))).toBe(true);
    s.tick = 14 * minute;
    runRaiders(s, s.colony);
    expect(fleet(s)).toHaveLength(4);
    clean(s);
    const lesson = game(mode, 'hard', 1, true);
    expect(lesson.pirates).toBeUndefined();
    expect(lesson.corps.some(c => c.raider)).toBe(false);
  });

  it('uses the host setting independently of relaxed rivals, and preserves the choice after reopening', async () => {
    const table = openTable();
    try {
      const { host, guest } = table;
      expect(host.lobby.options.pirates).toBe('standard');
      await table.start({ mode, seed: 37, pirates: 'hard', rivals: 1, difficulties: ['relaxed'] });
      (guest as BeltSession).configure({ pirates: 'easy' });
      host.configure({ pirates: 'easy' });
      await table.advance(5);
      expect(guest.lobby.options).toMatchObject({ pirates: 'hard', seed: null });
      expect(guest.lobby.options.difficulties?.[0]).toBe('relaxed');
      await host.close();
      await table.reopenHost();
      expect(table.host.lobby.options.pirates).toBe('hard');
      expect(table.host.lobby.options.difficulties?.[0]).toBe('relaxed');
    } finally { await table.host.close(); await table.guest.close(); }
    const solo = await openFixture({ mode, rivals: 0, pirates: 'easy' });
    expect(solo.session.view?.pirateSeat).toBe(1);
    await solo.session.close();
  });

  it.each([false, true])('replays the journal over the first wave without duplicating it, legacy = %s', async legacy => {
    const state = game(mode, legacy ? undefined : 'standard');
    state.tick = 6 * minute - 10;
    ageVolumes(state);
    const store = new MemoryStore();
    const host = new Authority(state, [{ last: 0, receipts: [] }], { mode: 'solo', devices: [], names: ['Seat 0'],
      match: state.match, title: 'Test', phase: 'playing', updated: 0, tick: state.tick }, store);
    await host.flush(true);
    for (let i = 0; i < 20; i++) host.tick();
    await host.flush();
    const row = (await store.load(state.match))!;
    expect(row.journal.length).toBeGreaterThan(0);
    if (legacy) {
      const old = JSON.parse(row.checkpoint!.state);
      old.schema = 26;
      await store.commit(state.match, { slot: row.slot, checkpoint: { ...row.checkpoint!, rules: '26.49', state: JSON.stringify(old) }, journal: row.journal });
    }
    expect(goesBack((await store.load(state.match))!)).toBe(0);
    const resumed = (await Authority.restore(store, state.match)).state;
    expect(hashOf(resumed)).toBe(hashOf(state));
    expect(fleet(resumed)).toHaveLength(legacy && mode === 'warp' ? 0 : 1);
    if (legacy && mode === 'colony') expect(toStock(contents(hold(fleet(resumed)[0])))).toEqual({ steel: 30 });
    expect(perform(resumed, 0, { type: 'offerDraw', on: true }).ok).toBe(true);
    expect(resumed.result?.reason).toBe('draw');
    clean(resumed);
  });
});

it('rejects invalid pirate levels on the wire and any guest attempt to configure them', () => {
  const frame = (pirates?: unknown) => ({ t: 'table', epoch: 1, table: {
    phase: 'lobby', saved: 0, lobby: { seats: [], options: { pirates } },
  } });
  expect(readHost(frame())).not.toBeNull();
  for (const v of PIRATE_LEVELS) expect(readHost(frame(v))).not.toBeNull();
  for (const v of ['relaxed', 1, ['hard'], {}, null]) expect(readHost(frame(v))).toBeNull();
  expect(readGuest({ t: 'configure', pirates: 'easy' })).toBeNull();
});
