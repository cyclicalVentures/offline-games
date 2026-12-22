import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FleetGame } from '../src/games/naval/fleet/game';
import { FleetAdapter, FLEET_GAME_ID, encodeConfig, encodeOrder } from '../src/games/naval/fleet/orders';
import { decodePacket, T } from '../src/net/packet';
import { ClientSession, HostSession } from '../src/net/session';
import { SimAir } from '../src/net/sim';
import { Table, Signal } from '../src/net/table';
import { RateReceiver } from '../src/modem/rate-receiver';
import { modulate } from '../src/modem/modulator';
import { DEFAULT_PARAMS, type WireMode } from '../src/modem/params';
import { rng, resample } from './channel';

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(Math, 'random').mockImplementation(rng(315)); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

function tableAir() {
  return new SimAir({ numChannels: 5, recoveryChannel: 4, overheadMs: 80, msPerByte: 3, rand: Math.random });
}

it('recovers orders and reveals when both original carriers fail and only 75 baud works on the alternate', async () => {
  const air = tableAir(), hl = air.createLink('H'), cl = air.createLink('C');
  const a = new FleetGame(), b = new FleetGame();
  const host = new HostSession(hl, new FleetAdapter(a), { name: 'Host', gameId: FLEET_GAME_ID, maxPlayers: 2 });
  const crew = new ClientSession(cl, new FleetAdapter(b), { name: 'Guest', gameId: FLEET_GAME_ID });
  const h = hl.onFrame!, c = cl.onFrame!;
  let impaired = false;
  const sends: { at: number; ch: number; mode: WireMode }[] = [];
  const reveals: { ch: number; mode: WireMode }[] = [];
  hl.onFrame = (bytes, ch, mode = 'legacy') => {
    if (impaired && decodePacket(bytes)?.type === T.Propose) sends.push({ at: Date.now(), ch, mode });
    if (!impaired || ch === 4 && mode === 'bpsk-75') h(bytes, ch, mode);
  };
  cl.onFrame = (bytes, ch, mode = 'legacy') => {
    if (impaired && decodePacket(bytes)?.type === T.Log) reveals.push({ ch, mode });
    if (!impaired || ch === 4 && mode === 'bpsk-75') c(bytes, ch, mode);
  };
  try {
    host.openLobby();
    const joining = crew.join(101);
    await vi.advanceTimersByTimeAsync(15000);
    expect(await joining).toBe(true);
    host.startGame(encodeConfig({ length: 'short', seed: 8 }, 2));
    await vi.advanceTimersByTimeAsync(8000);
    impaired = true;
    const submit = crew.submit(encodeOrder(b, 1, b.suggest(1)));
    await vi.advanceTimersByTimeAsync(160000);
    expect(crew.locked).toContain(1);
    expect(await submit).toEqual({ok:true});
    expect(sends[0].ch).toBe(crew.myChannel);
    expect(sends[1].ch).toBe(4);
    expect(sends[1].at - sends[0].at).toBeLessThan(3500);
    expect(sends.at(-1)).toMatchObject({ch:4, mode:'bpsk-75'});
    host.submit(encodeOrder(a, 0, a.suggest(0)));
    await vi.advanceTimersByTimeAsync(210000);
    expect(a.state.round).toBe(2);
    expect(b.hash()).toBe(a.hash());
    expect(reveals.at(-1)).toMatchObject({ch:4, mode:'bpsk-75'});
    expect(host.connections[0].lastSend).toMatchObject({channel:4, baud:75});
    expect(crew.connections[0].lastSend).toMatchObject({channel:4, baud:75});
    sends.length = 0;
    const again = crew.submit(encodeOrder(b, 1, b.suggest(1)));
    await vi.advanceTimersByTimeAsync(25000);
    expect(await again).toEqual({ok:true});
    expect(sends.map(p=>[p.ch,p.mode])).toEqual([[4,'bpsk-75']]);
  } finally { host.close(); crew.close(); }
});

it('leaves a continuously occupied guest frequency and confirms the order once on the alternate', async () => {
  const air = tableAir();
  const hostLink = air.createLink('Host'), guestLink = air.createLink('Guest');
  const hostGame = new FleetGame(), guestGame = new FleetGame();
  const host = new HostSession(hostLink, new FleetAdapter(hostGame), { name: 'Host', gameId: FLEET_GAME_ID, maxPlayers: 2 });
  const guest = new ClientSession(guestLink, new FleetAdapter(guestGame), { name: 'Guest', gameId: FLEET_GAME_ID });
  try {
    host.openLobby();
    const joining = guest.join(45);
    await vi.advanceTimersByTimeAsync(15000);
    expect(await joining).toBe(true);
    host.startGame(encodeConfig({ length: 'short', seed: 7 }, 2));
    await vi.advanceTimersByTimeAsync(8000);

    const isBusy = guestLink.isBusy.bind(guestLink);
    guestLink.isBusy = ch => ch === guest.myChannel || isBusy(ch);
    // The loud tone on this carrier never yields a packet preamble.
    Object.assign(guestLink, { receiving: () => false });
    const start = Date.now();
    const heard: { ch: number; afterMs: number }[] = [];
    const receive = hostLink.onFrame!;
    hostLink.onFrame = (bytes, ch, mode, reading) => {
      if (decodePacket(bytes)?.type === T.Propose) heard.push({ ch, afterMs: Date.now() - start });
      receive(bytes, ch, mode, reading);
    };
    const submitted = guest.submit(encodeOrder(guestGame, 1, guestGame.suggest(1)));
    await vi.advanceTimersByTimeAsync(12000);
    expect(await submitted).toEqual({ ok: true });
    expect(heard).toHaveLength(1);
    expect(heard[0].ch).toBe(air.recoveryChannel);
    expect(heard[0].afterMs).toBeLessThan(2600);
    expect(guest.connections[0]).toMatchObject({ attempts: 1, confirmed: 1 });
    expect(guest.connections[0].lastSend).toMatchObject({ channel: air.recoveryChannel, attempt: 2 });
  } finally { host.close(); guest.close(); }
});

it('pairs on the alternate if the table carrier is inaudible and measures speed across the same fallback', async () => {
  const air = tableAir(), a = air.createLink('H'), b = air.createLink('C');
  const host = new Table(a, 'host', 10, 'Host', () => {}), crew = new Table(b, 'crew', 20, 'Guest', () => {});
  const ah = a.onFrame!, bh = b.onFrame!;
  let impaired = false;
  const attempts: [number, WireMode][] = [];
  a.onFrame = (bytes, ch, mode = 'legacy') => { if(ch===4 && (!impaired || mode==='bpsk-75')) ah(bytes,ch,mode); };
  b.onFrame = (bytes, ch, mode = 'legacy') => {
    if(bytes[1] === Signal.SpeedBlock) attempts.push([ch,mode]);
    if(ch===4 && (!impaired || mode==='bpsk-75')) bh(bytes,ch,mode);
  };
  try {
    void crew.checkLink();
    await vi.advanceTimersByTimeAsync(55000);
    expect([...host.peers.keys()]).toEqual([20]);
    impaired = true;
    const run = host.testSpeed(20);
    await vi.advanceTimersByTimeAsync(220000);
    expect(host.speed.result?.stage).toBe('complete');
    expect(await run).toBe(true);
    expect(host.speed.result?.confirmed).toBe(3);
    expect(attempts.some(([ch])=>ch===0)).toBe(true);
    expect(attempts.at(-1)).toEqual([4,'bpsk-75']);
  } finally { host.close(); crew.close(); }
});

it('recovers a divergent phone from its gap receipt even when its explicit replay request is lost', async () => {
  const air = tableAir(), hostLink = air.createLink('Host'), guestLink = air.createLink('Guest');
  const a = new FleetGame(), b = new FleetGame();
  const host = new HostSession(hostLink, new FleetAdapter(a), { name: 'Host', gameId: FLEET_GAME_ID, maxPlayers: 2 });
  const guest = new ClientSession(guestLink, new FleetAdapter(b), { name: 'Guest', gameId: FLEET_GAME_ID });
  const receive = hostLink.onFrame!;
  let lostRequests = 0, gapReceipts = 0;
  hostLink.onFrame = (bytes, ch, mode, reading) => {
    const packet = decodePacket(bytes);
    if (packet?.type === T.SyncReq) { lostRequests++; return; }
    if (packet?.type === T.Ack && !packet.profile) gapReceipts++;
    receive(bytes, ch, mode, reading);
  };
  try {
    host.openLobby();
    const join = guest.join(102);
    await vi.advanceTimersByTimeAsync(10000);
    expect(await join).toBe(true);
    host.startGame(encodeConfig({ length: 'short', seed: 9 }, 2));
    await vi.advanceTimersByTimeAsync(10000);
    for (let round = 1; round <= 2; round++) {
      if (round === 2) b.ships[1].rubies++;
      const submit = guest.submit(encodeOrder(b, 1, b.suggest(1)));
      host.submit(encodeOrder(a, 0, a.suggest(0)));
      await vi.advanceTimersByTimeAsync(60000);
      expect(await submit).toEqual({ ok: true });
      expect(b.hash()).toBe(a.hash());
    }
    expect(lostRequests).toBeGreaterThan(0);
    expect(gapReceipts).toBeGreaterThan(0);
  } finally { host.close(); guest.close(); }
});

it.each([3, 6, 13, 30])('seats three hidden callers starting on the same frequency with 25%% loss (seed %i)', async seed => {
  vi.mocked(Math.random).mockImplementation(rng(seed));
  const air = new SimAir({ lossRate: .25, rand: rng(seed), hears: (a, b) => a.name === 'host' || b.name === 'host' });
  const host = new HostSession(air.createLink('host'), new FleetAdapter(new FleetGame()), { name: 'H', gameId: FLEET_GAME_ID, maxPlayers: 4 });
  const guests = [0, 1, 2].map(i => new ClientSession(air.createLink('C' + i), new FleetAdapter(new FleetGame()), { name: 'C' + i, gameId: FLEET_GAME_ID }));
  try {
    host.openLobby();
    const calls = guests.map(async (guest, i) => {
      await new Promise(resolve => setTimeout(resolve, i * 3000));
      return guest.join(3 * (i + 1) + seed);
    });
    await vi.advanceTimersByTimeAsync(220000);
    expect(await Promise.all(calls)).toEqual([true, true, true]);
    expect(new Set(guests.map(g => g.slot)).size).toBe(3);
  } finally { host.close(); guests.forEach(g => g.close()); }
});

it('uses three separate order channels after all welcomes arrive on a shared fallback', async () => {
  const air = tableAir(), hostLink = air.createLink('Host');
  const hostGame = new FleetGame();
  const host = new HostSession(hostLink, new FleetAdapter(hostGame), { name: 'Host', gameId: FLEET_GAME_ID, maxPlayers: 4 });
  const guests = [1, 2, 3].map(slot => {
    const game = new FleetGame();
    const session = new ClientSession(air.createLink('Guest ' + slot), new FleetAdapter(game), { name: 'Guest ' + slot, gameId: FLEET_GAME_ID });
    return { game, session };
  });
  const receive = hostLink.onFrame!;
  const orders: number[] = [], receipts: number[] = [];
  hostLink.onFrame = (bytes, ch, mode, reading) => {
    const packet = decodePacket(bytes);
    if (packet?.type === T.Join && ch !== air.recoveryChannel) return;
    if (packet?.type === T.Propose) orders.push(ch);
    if (packet?.type === T.Ack && packet.have === 0) receipts.push(ch);
    receive(bytes, ch, mode, reading);
  };
  try {
    host.openLobby();
    for (const [index, { session }] of guests.entries()) {
      const join = session.join(100 + index);
      await vi.advanceTimersByTimeAsync(40000);
      expect(await join).toBe(true);
    }
    host.startGame(encodeConfig({ length: 'short', seed: 11 }, 4));
    await vi.advanceTimersByTimeAsync(12000);
    expect(receipts.sort()).toEqual([1, 2, 3]);
    const sent = vi.spyOn(hostLink, 'send');
    const submissions = guests.map(({ game, session }) => session.submit(encodeOrder(game, session.slot, game.suggest(session.slot))));
    host.submit(encodeOrder(hostGame, 0, hostGame.suggest(0)));
    await vi.advanceTimersByTimeAsync(22000);
    expect(await Promise.all(submissions)).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(orders.sort()).toEqual([1, 2, 3]);
    expect(guests.map(g => g.game.hash())).toEqual(guests.map(() => hostGame.hash()));
    expect(sent.mock.calls.filter(([data]) => decodePacket(data)?.type === T.Sealed).length).toBeLessThan(3);
  } finally { host.close(); guests.forEach(g => g.session.close()); }
});

it.each(['bpsk-75', 'qpsk'] as const)('recovers a coded %s packet with a payload dropout, echo, noise and clock offset', profile => {
  const original = Uint8Array.from({length:32}, (_,i)=> (i * 79 + 18) & 255);
  const rate = 44100, wave = modulate(original, rate, DEFAULT_PARAMS, profile);
  const noise = rng(99);
  const first = Math.floor(wave.length * .69);
  const lost = Math.round(rate * (profile === 'bpsk-75' ? .14 : .033));
  const impaired = Float32Array.from(wave, (x,i) => {
    const sound = i >= first && i < first + lost ? 0 : .25 * x - .047 * (wave[i - 93] ?? 0);
    return sound + .001 * (noise() - .5);
  });
  const receiver = new RateReceiver(48000, DEFAULT_PARAMS);
  const got: Uint8Array[] = [];
  receiver.onFrame = f => {
    if (f.ok && f.payload) {
      expect(f.erasedSymbols).toBeGreaterThan(0);
      got.push(f.payload);
    }
  };
  const signal = resample(impaired, 48000/rate * 1.000065);
  for(let i=0;i<signal.length;i+=1024) receiver.push(signal.subarray(i,i+1024));
  receiver.push(new Float32Array(12000));
  expect(got).toEqual([original]);
});

it('attributes a faintly duplicated 75-baud burst to its actual carrier and keeps the adjacent guest’s order', async () => {
  const { CarrierFrames } = await import('../src/modem/carrier-frames');
  const { gameCarriers } = await import('../src/net/acoustic-channels');
  const carriers = gameCarriers(18500), fs = 48000;
  const a = Uint8Array.of(0xa3, 0x21, 0, 1, 2, 3), b = Uint8Array.of(0xa3, 0x21, 0, 2, 4, 6);
  const rx = new CarrierFrames();
  const got: [number, number[]][] = [];
  const banks = carriers.map(hz => ({hz, bank:new RateReceiver(fs,{...DEFAULT_PARAMS,carrierHz:hz})}));
  const one = modulate(a, fs, {...DEFAULT_PARAMS,carrierHz:16700}, 'bpsk-75');
  const two = modulate(b, fs, {...DEFAULT_PARAMS,carrierHz:19700}, 'bpsk-75');
  const mix = new Float32Array(one.length + fs / 3);
  for (let i=0;i<one.length;i++) mix[i] = .42 * one[i] + .16 * two[i];
  for (let i=0;i<mix.length;i+=1024) {
    const now = i / fs * 1000;
    for (const {hz,bank} of banks) {
      bank.onFrame = f => rx.add(f,hz,now);
      bank.push(mix.subarray(i,i+1024));
    }
    for(const p of rx.take(now)) got.push([p.hz,[...p.frame.payload!]]);
  }
  expect(got.sort((x,y)=>x[0]-y[0])).toEqual([[16700,[...a]],[19700,[...b]]]);
});
