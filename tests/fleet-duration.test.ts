import { expect, it, vi } from 'vitest';
import { FleetController } from '../src/games/naval/fleet/controller';
import { FleetGame } from '../src/games/naval/fleet/game';
import { LENGTHS } from '../src/games/naval/fleet/model';
import { encodeConfig, encodeOrder, FleetAdapter, FLEET_GAME_ID } from '../src/games/naval/fleet/orders';
import { fleetSaves, localKey } from '../src/games/naval/fleet/saves';
import { ClientSession, HostSession } from '../src/net/session';
import {
  ackBytes,
  decodePacket,
  encodePacket,
  logPacketSize,
  NO_INDEX,
  SLOT_SYSTEM,
  T,
  type Packet,
} from '../src/net/packet';
import { encodeStart, SYS_REVEAL } from '../src/net/session-base';
import { HostSave } from '../src/net/host-checkpoint';
import { GuestSave } from '../src/net/guest-checkpoint';
import { fnv1a } from '../src/games/state-hash';
import type { GuestCheckpoint } from '../src/net/guest-checkpoint';
import { SimAir } from '../src/net/sim';
import type { SaveStore } from '../src/play/room';

function memory(): SaveStore {
  const values = new Map<string, string>();
  return {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
    removeItem: (k) => values.delete(k),
  };
}
const open = async () => {
  throw Error('Unexpected network connection');
};
const names = ['Bridge', 'Tide'];

async function submit(table: FleetController, slot: number, hold = true) {
  expect(table.state.seat).toBe(slot);
  table.ready();
  await table.submit(hold ? table.game.idle(slot) : table.game.suggest(slot));
}

it.each([
  ['short', 16],
  ['standard', 20],
  ['long', 24],
] as const)(
  'resumes a sealed %s round after the former deadline and restores the eventual winner',
  async (length, limit) => {
    const store = memory();
    const table = new FleetController(open, store);
    table.local({ length, seed: 17, hulls: ['gunboat', 'tug'] }, names, 2);
    for (let i = 0; i <= limit; i++) {
      await submit(table, 0);
      await submit(table, 1);
    }
    expect(table.game.state.round).toBe(limit + 2);
    await submit(table, 0, false);
    const pending = table.game.checkpoint();
    expect(table.saveForLater()).toBe(true);
    await table.close();
    const resumed = new FleetController(open, store);
    expect(resumed.state.locked).toEqual([0]);
    expect(resumed.game.checkpoint()).toEqual(pending);
    await submit(resumed, 1, false);
    for (let i = 0; i < 60 && !resumed.game.done; i++) {
      await submit(resumed, 0, false);
      await submit(resumed, 1, false);
    }
    expect(resumed.game.done).toBe(true);
    expect(resumed.game.reports.filter((r) => r.endOfVoyage)).toHaveLength(1);
    const winners = resumed.game.winners();
    expect(resumed.game.ships[winners[0]].vault).toBeGreaterThanOrEqual(LENGTHS[length].target);
    const final = resumed.game.checkpoint();
    await resumed.close();
    const restored = new FleetController(open, store);
    expect(restored.game.checkpoint()).toEqual(final);
    expect(restored.game.winners()).toEqual(winners);
    expect(restored.game.reveal([0, 1].map((i) => restored.game.idle(i)))).toBe(false);
    await restored.close();
  },
);

it('keeps old results final but lets a rules-18 game saved during round 16 continue', async () => {
  const store = memory();
  const table = new FleetController(open, store);
  table.local({ length: 'short', seed: 7 }, names, 2);
  for (let i = 0; i < 15; i++) {
    await submit(table, 0);
    await submit(table, 1);
  }
  await submit(table, 0);
  const legacy = 'last-light.fleet.local.18';
  const oldSave = () => {
    const save = JSON.parse(store.getItem(localKey)!);
    save.config[0] = 18;
    return save;
  };
  const pending = oldSave();
  await submit(table, 1);
  const finished = oldSave();
  // Rules 18 stopped after recording the vaults and before incrementing round.
  finished.gameState.round = 16;
  finished.gameState.done = true;
  await table.close();
  store.removeItem(localKey);
  store.setItem(legacy, JSON.stringify(pending));
  const live = new FleetController(open, store);
  expect(live.state.locked).toEqual([0]);
  await submit(live, 1);
  expect(live.game.state).toMatchObject({ round: 17, done: false });
  expect(store.getItem(legacy)).toBe(JSON.stringify(pending));
  await live.close();
  const reopened = new FleetController(open, store);
  expect(reopened.game.state.round).toBe(17);
  await reopened.restart();
  expect(fleetSaves(store)!.getItem(localKey)).toBeNull();
  const old = memory();
  old.setItem(legacy, JSON.stringify(finished));
  const historic = new FleetController(open, old);
  expect(historic.game.checkpoint()).toEqual(finished.gameState);
  expect(historic.game.winners()).toEqual([0, 1]);
  await historic.close();
});

it('keeps sealed turns distinct through 255, a mid-turn network restore and a subsequent reveal', async () => {
  vi.useFakeTimers();
  const air = new SimAir({ numChannels: 3, overheadMs: 35, msPerByte: 1 });
  const options = { gameId: FLEET_GAME_ID, maxPlayers: 2 };
  let checkpoint!: GuestCheckpoint;
  function pair() {
    const hostGame = new FleetGame(),
      guestGame = new FleetGame();
    const host = new HostSession(air.createLink(), new FleetAdapter(hostGame), {
      ...options,
      playerId: 101,
      name: names[0],
    });
    const guest = new ClientSession(air.createLink(), new FleetAdapter(guestGame), {
      ...options,
      name: names[1],
    });
    guest.onCheckpoint = (c) => {
      checkpoint = c;
    };
    return { hostGame, guestGame, host, guest };
  }
  let room = pair();
  const join = async () => {
    const joined = room.guest.join(202);
    await vi.advanceTimersByTimeAsync(12000);
    expect(await joined).toBe(true);
  };
  try {
    room.host.openLobby();
    await join();
    room.host.startGame(encodeConfig({ length: 'long', seed: 33 }, 2));
    await vi.advanceTimersByTimeAsync(10000);
    const stale = encodeOrder(room.guestGame, 1, room.guestGame.idle(1));
    for (let turn = 1; turn <= 257; turn++) {
      const { host, guest, hostGame, guestGame } = room;
      expect(guestGame.turn).toBe(turn);
      const data = encodeOrder(guestGame, 1, guestGame.idle(1));
      if (turn === 257) expect(new FleetAdapter(hostGame).validate(1, stale)).toBe(1);
      const pending = guest.submit(data);
      if (turn === 256) {
        await vi.advanceTimersByTimeAsync(10000);
        expect(await pending).toEqual({ ok: true });
        expect(host.locked).toEqual([1]);
        const save = host.checkpoint();
        host.close();
        guest.close();
        room = pair();
        room.host.restore(save);
        room.guest.restore(checkpoint, 202);
        await join();
        expect(room.guest.locked).toEqual([1]);
        expect(room.hostGame.checkpoint()).toEqual(hostGame.checkpoint());
      }
      expect(room.host.submit(encodeOrder(room.hostGame, 0, room.hostGame.idle(0)))).toBe(0);
      await vi.advanceTimersByTimeAsync(13000);
      expect(await pending).toEqual({ ok: true });
      expect(room.guestGame.hash()).toBe(room.hostGame.hash());
    }
    expect(room.guestGame.state).toMatchObject({ round: 258, done: false });
  } finally {
    room.host.close();
    room.guest.close();
    vi.useRealTimers();
  }
}, 30000);

it.each([254, 255, 256, 257, 1024])('round-trips the receipt and resume turn %i', (turn) => {
  const header = { session: 5, src: 0 };
  for (const p of [
    { ...header, type: T.Sealed, target: 1, pseq: 1, turn, mask: 2, profile: 1, channel: 1 },
    {
      ...header,
      type: T.Welcome,
      playerId: 9,
      slot: 1,
      gameId: FLEET_GAME_ID,
      logLen: turn,
      seals: { turn, mask: 2 },
      hostId: 37,
      verified: turn - 1,
    },
  ] as const)
    expect(decodePacket(encodePacket(p))).toEqual(p);
});

it('distinguishes empty replays from large positions in every session message', () => {
  const h = { session: 77, src: 1 },
    data = Uint8Array.of(1, 2);
  for (const have of [4094, 4095, 65533, 65534, 65535, 65536, 100000, NO_INDEX]) {
    const index = have === NO_INDEX ? 0 : have;
    const packets: Packet[] = [
      {
        ...h,
        type: T.Join,
        playerId: 22,
        gameId: FLEET_GAME_ID,
        name: 'Tide',
        resume: { hostId: 11, have, hash: 19, start: 12 },
      },
      {
        ...h,
        type: T.Welcome,
        playerId: 22,
        slot: 1,
        gameId: FLEET_GAME_ID,
        logLen: index + 1,
        hostId: 11,
        verified: have,
        seals: { turn: index + 1, mask: 2 },
      },
      { ...h, type: T.Propose, pseq: 1, have, data },
      { ...h, type: T.Ack, profile: 2, have },
      { ...h, type: T.SyncReq, have },
      { ...h, type: T.Log, hash: 124, entries: [{ slot: SLOT_SYSTEM, pseq: 0, index, data }] },
    ];
    for (const packet of packets) {
      const encoded = encodePacket(packet);
      expect(decodePacket(encoded)).toEqual(packet);
      if (packet.type === T.Ack) expect(encoded.length).toBe(ackBytes(have));
      if (packet.type === T.Log) expect(encoded.length).toBe(logPacketSize(packet.entries));
    }
  }
  expect(() =>
    encodePacket({ ...h, type: T.Log, hash: 1, entries: [{ slot: 1, pseq: 2, index: NO_INDEX, data }] }),
  ).toThrow('range');
  expect(() =>
    encodePacket({ ...h, type: T.Welcome, slot: 1, playerId: 2, gameId: FLEET_GAME_ID, logLen: NO_INDEX }),
  ).toThrow('length');
  const invalid = encodePacket({
    ...h,
    type: T.Log,
    hash: 1,
    entries: [{ slot: 1, pseq: 2, index: 1, data }],
  });
  invalid[8] = invalid[9] = 255;
  expect(decodePacket(invalid)).toBeNull();
});

it('rejoins a rules-18 campaign after a capped first voyage and sails past the second deadline', async () => {
  vi.useFakeTimers();
  const store = memory();
  const players = names.map((name, slot) => ({ name, slot }));
  const config = encodeConfig({ length: 'short', campaign: true, seed: 17 }, 2);
  config[0] = 18;
  const start = encodeStart(players, config);
  const log = [{ slot: SLOT_SYSTEM, index: 0, pseq: 0, data: [...start] }];
  const old = new FleetGame();
  const adapter = new FleetAdapter(old);
  adapter.start(players, config);
  for (let index = 1; index <= 17; index++) {
    const orders = [0, 1].map((slot) => encodeOrder(old, slot, old.idle(slot)));
    if (index === 1)
      expect(() => adapter.simultaneous.restoreResult(orders)).toThrow('Unexpected historic voyage');
    log.push({ slot: SLOT_SYSTEM, index, pseq: 0, data: [SYS_REVEAL, index, ...orders[0], ...orders[1]] });
    if (index === 16) adapter.simultaneous.restoreResult(orders);
    else adapter.simultaneous.reveal(orders);
  }
  const common = { session: 3, hostId: 101, gameId: 51, log };
  const hostSave = {
    ...common,
    gameState: old.checkpoint(),
    clients: [{ slot: 1, playerId: 202, name: names[1], acked: 17 }],
    sealed: [],
    receipts: [],
  };
  const guestSave = {
    ...common,
    hash: old.hash(),
    slot: 1,
    playerId: 202,
    pseq: 17,
    order: null,
    start: fnv1a(start),
  };
  store.setItem('host.checkpoint.51', JSON.stringify(hostSave));
  store.setItem('last-light.fleet.local.18.guest', JSON.stringify(guestSave));
  const upgraded = fleetSaves(store)!;
  const air = new SimAir({ numChannels: 3, overheadMs: 35, msPerByte: 1 });
  const a = new FleetGame(),
    b = new FleetGame();
  const host = new HostSession(air.createLink(), new FleetAdapter(a), {
    playerId: 101,
    gameId: FLEET_GAME_ID,
    maxPlayers: 2,
    name: names[0],
  });
  const guest = new ClientSession(air.createLink(), new FleetAdapter(b), {
    gameId: FLEET_GAME_ID,
    name: names[1],
  });
  try {
    const saved = new HostSave(upgraded, FLEET_GAME_ID).read();
    expect(saved.log[0].data).toEqual([...start]);
    host.restore(saved);
    guest.restore(new GuestSave(upgraded, localKey + '.guest').read(), 202);
    const joined = guest.join(202);
    await vi.advanceTimersByTimeAsync(45000);
    expect(await joined).toBe(true);
    expect(guest.slot).toBe(1);
    expect(a.checkpoint()).toEqual(old.checkpoint());
    expect(b.checkpoint()).toEqual(old.checkpoint());
    expect(a.state.previous).toEqual([{ rounds: 16, winners: [0, 1], delivered: [0, 0] }]);
    for (let round = 2; round <= 17; round++) {
      expect(host.submit(encodeOrder(a, 0, a.idle(0)))).toBe(0);
      const pending = guest.submit(encodeOrder(b, 1, b.idle(1)));
      await vi.advanceTimersByTimeAsync(12000);
      expect(await pending).toEqual({ ok: true });
    }
    expect(a.state).toMatchObject({ voyage: 2, round: 18, done: false });
    expect(b.hash()).toBe(a.hash());
    expect(store.getItem('host.checkpoint.51')).toBe(JSON.stringify(hostSave));
  } finally {
    host.close();
    guest.close();
    vi.useRealTimers();
  }
});
