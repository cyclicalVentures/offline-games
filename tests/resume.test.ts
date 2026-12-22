import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {FleetGame} from '../src/games/naval/fleet/game';
import {encodeConfig, encodeOrder, FleetAdapter, FLEET_GAME_ID} from '../src/games/naval/fleet/orders';
import {ClientSession, HostSession} from '../src/net/session';
import type {GuestCheckpoint} from '../src/net/guest-checkpoint';
import {decodePacket, encodePacket, NO_INDEX, SRC_HOST, T} from '../src/net/packet';
import {PauseClock} from '../src/net/pause-clock';
import {Table} from '../src/net/table';
import {rankedCarriers} from '../src/net/carrier-check';
import {SimAir} from '../src/net/sim';
import {rng} from './channel';

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(Math,'random').mockImplementation(rng(33)); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('keeps time remaining on receipt windows when sound pauses twice and releases suspended waits on close', async () => {
  const clock = new PauseClock(), start = clock.now();
  let received = false;
  void clock.sleep(800).then(() => { received = true; });
  await vi.advanceTimersByTimeAsync(250);
  clock.pause(); clock.pause();
  await vi.advanceTimersByTimeAsync(300000);
  expect(clock.now() - start).toBe(250);
  clock.resume();
  await vi.advanceTimersByTimeAsync(549);
  expect(received).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(received).toBe(true);
  clock.pause();
  const closed = clock.sleep(20000);
  clock.close();
  await closed;
});

it.each(['before transmission', 'after host acceptance', 'after a stand-in', 'after a missed reveal', 'with a divergent guest replay'] as const)(
  'restores both phones %s without changing seats or submitting an order twice', async point => {
    const air = new SimAir({numChannels:4, overheadMs:60, msPerByte:2});
    const options = {gameId:FLEET_GAME_ID, maxPlayers:2};
    const hostId = 100, guestId = 200;
    const makeHost = () => {
      const g = new FleetGame(), l = air.createLink();
      return {g,l,s:new HostSession(l, new FleetAdapter(g), {...options,name:'Bridge',playerId:hostId})};
    };
    let saved!: GuestCheckpoint;
    const makeGuest = () => {
      const g = new FleetGame(), l = air.createLink();
      const s = new ClientSession(l, new FleetAdapter(g), {...options,name:'Tide'});
      s.onCheckpoint = value => { saved = structuredClone(value); };
      return {g,l,s};
    };
    let h = makeHost(), c = makeGuest();
    h.s.openLobby(); void c.s.join(guestId);
    await vi.advanceTimersByTimeAsync(9000);
    h.s.startGame(encodeConfig({seed:17, length:'short'}, 2));
    await vi.advanceTimersByTimeAsync(7000);
    // Play one round first so a cold guest must keep its proposal sequence.
    h.s.submit(encodeOrder(h.g,0,h.g.suggest(0)));
    void c.s.submit(encodeOrder(c.g,1,c.g.suggest(1)));
    await vi.advanceTimersByTimeAsync(15000);
    expect(c.g.turn).toBe(2);
    const data = encodeOrder(c.g,1,c.g.suggest(1));
    void c.s.submit(data);
    expect(saved.order?.data).toEqual([...data]);
    const before = structuredClone(saved);
    c.l.onFrame = null; // The guest loses every receipt and reveal.
    if (point === 'after host acceptance' || point === 'after a missed reveal') {
      await vi.advanceTimersByTimeAsync(1500);
      expect(h.s.locked).toContain(1);
    }
    c.s.close();
    if (point === 'after a stand-in') {
      expect(h.s.standIn(1,encodeOrder(h.g,1,h.g.idle(1)))).toBe(true);
    }
    if (point === 'after a stand-in' || point === 'after a missed reveal') h.s.submit(encodeOrder(h.g,0,h.g.idle(0)));
    const hostSave = h.s.checkpoint();
    h.s.close();
    h = makeHost(); h.s.restore(hostSave);
    if (point === 'with a divergent guest replay') {
      // Same original START, different replay prefix. The host must send a clean replay.
      const receive = h.l.onFrame!;
      h.l.onFrame = (bytes,ch,mode,reading) => {
        const p = decodePacket(bytes);
        if (p?.type === T.Join && p.resume) p.resume.hash = (p.resume.hash + 1) >>> 0;
        receive(p ? encodePacket(p) : bytes,ch,mode,reading);
      };
    }
    c = makeGuest(); c.s.restore(before,guestId);
    const resumedTransmissions = vi.spyOn(c.l,'send');
    const join = c.s.join(guestId);
    // Even a nearby host with the same short session number cannot claim this seat.
    c.l.onFrame!(encodePacket({type:T.Welcome,src:SRC_HOST,session:before.session,hostId:999,playerId:guestId,gameId:FLEET_GAME_ID,slot:1,logLen:0,verified:NO_INDEX}),0);
    expect(c.s.joinState).toBe('joining');
    await vi.advanceTimersByTimeAsync(18000);
    expect(await join).toBe(true);
    expect(resumedTransmissions.mock.calls.find(([bytes]) => decodePacket(bytes)?.type === T.Join)?.[1]).toBe(c.s.myChannel);
    if (h.g.turn === 2) {
      expect(h.s.checkpoint().sealed).toContainEqual([1,[...data]]);
      h.s.submit(encodeOrder(h.g,0,h.g.idle(0)));
    }
    await vi.advanceTimersByTimeAsync(15000);
    expect(c.s.slot).toBe(1);
    expect(c.g.turn).toBe(3);
    expect(c.g.checkpoint()).toEqual(h.g.checkpoint());
    expect(saved.order).toBeNull();
    expect(h.s.locked).toEqual([]);
    expect(h.s.log.length).toBe(3);
    h.s.close(); c.s.close();
  });

it('checks each lane in both directions and excludes a lane that only works one way', async () => {
  const air = new SimAir({numChannels:3, overheadMs:80, msPerByte:2,
    hears:(sender,_to,ch) => sender.name !== 'Guest' || ch !== 1});
  const hl=air.createLink('Host'), gl=air.createLink('Guest');
  const host = new Table(hl,'host',10,'Host',()=>{}), guest = new Table(gl,'crew',20,'Guest',()=>{});
  void guest.checkLink();
  await vi.advanceTimersByTimeAsync(16000);
  const ran = host.testCarriers(20);
  await vi.advanceTimersByTimeAsync(60000);
  expect(await ran).toBe(true);
  const rows = host.carriers.result!.rows;
  expect(rows.map(r=>r.times.length)).toEqual([2,0,2]);
  expect(rankedCarriers(rows).at(-1)?.channel).toBe(1);
  host.close(); guest.close();
});

it('keeps a targeted rejoin out of another open lobby', () => {
  const air = new SimAir(), link=air.createLink();
  const h=new HostSession(link,new FleetAdapter(new FleetGame()),{gameId:47,maxPlayers:4,playerId:10,name:'Host'});
  h.openLobby();
  const packet = encodePacket({type:T.Join,src:15,session:h.sessionId,gameId:47,playerId:30,name:'Guest',resume:{hostId:20,have:4,hash:23}});
  expect(decodePacket(packet)).toMatchObject({resume:{hostId:20,have:4,hash:23}});
  link.onFrame!(packet,0);
  expect(h.lobbyPlayers).toHaveLength(1);
  h.close();
});

it('protects a seat when the same host reuses a session number with a different chart seed', async () => {
  const air = new SimAir({numChannels:3,overheadMs:60,msPerByte:2});
  const h = new HostSession(air.createLink(),new FleetAdapter(new FleetGame()),{gameId:47,maxPlayers:2,playerId:10,name:'Bridge'});
  const c = new ClientSession(air.createLink(),new FleetAdapter(new FleetGame()),{gameId:47,name:'Tide'});
  let save!: GuestCheckpoint;
  c.onCheckpoint = cp => { save = cp; };
  h.openLobby(); void c.join(20);
  await vi.advanceTimersByTimeAsync(6000);
  h.startGame(encodeConfig({seed:4},2)); await vi.advanceTimersByTimeAsync(6000);
  c.close(); h.close();
  const next = new HostSession(air.createLink(),new FleetAdapter(new FleetGame()),{gameId:47,maxPlayers:2,playerId:10,name:'Bridge'});
  next.openLobby(); next.sessionId = save.session;
  const sameUser = new ClientSession(air.createLink(),new FleetAdapter(new FleetGame()),{gameId:47,name:'Tide'});
  void sameUser.join(20); await vi.advanceTimersByTimeAsync(6000);
  next.startGame(encodeConfig({seed:7},2)); await vi.advanceTimersByTimeAsync(6000);
  sameUser.close();
  const rejoining = new ClientSession(air.createLink(),new FleetAdapter(new FleetGame()),{gameId:47,name:'Tide'});
  rejoining.restore(save,20);
  const attempt = rejoining.join(20);
  await vi.advanceTimersByTimeAsync(12000);
  expect(await attempt).toBe(false);
  expect(rejoining.status).toContain('resume your game');
  expect(next.locked).toEqual([]);
  next.close(); rejoining.close();
});

it('automatically sends a saved order when the host returns after the guest exhausted its retries', async () => {
  const air = new SimAir({numChannels:3,overheadMs:60,msPerByte:2});
  const game = new FleetGame(), guestGame = new FleetGame();
  const hostOptions = {gameId:47,maxPlayers:2,playerId:10,name:'Bridge'};
  const host = new HostSession(air.createLink(),new FleetAdapter(game),hostOptions);
  const guest = new ClientSession(air.createLink(),new FleetAdapter(guestGame),{gameId:47,name:'Tide'});
  host.openLobby(); void guest.join(20); await vi.advanceTimersByTimeAsync(6500);
  host.startGame(encodeConfig({seed:13},2)); await vi.advanceTimersByTimeAsync(8000);
  const saved = host.checkpoint();
  expect(saved.clients[0].acked).toBe(0);
  host.close();
  const data = encodeOrder(guestGame,1,guestGame.suggest(1));
  const unconfirmed = guest.submit(data);
  await vi.advanceTimersByTimeAsync(180000);
  expect(await unconfirmed).toEqual({ok:false,reason:'timeout'});
  const back = new HostSession(air.createLink(),new FleetAdapter(new FleetGame()),hostOptions);
  back.restore(saved);
  await vi.advanceTimersByTimeAsync(20000);
  expect(back.checkpoint().sealed).toEqual([[1,[...data]]]);
  expect(guest.awaitingOrder).toBe(false);
  back.close(); guest.close();
});
