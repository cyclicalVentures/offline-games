import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GameController } from '../src/games/naval/controller';
import { NavalGame } from '../src/games/naval/game';
import { CAPTAINS } from '../src/games/naval/model';
import { encodeConfig, encodeOrder, NAVAL_GAME_ID, NavalAdapter } from '../src/games/naval/orders';
import { ClientSession, HostSession } from '../src/net/session';
import { decodePacket, SLOT_SYSTEM, T } from '../src/net/packet';
import { SYS_REVEAL } from '../src/net/session-base';
import { openSessionRoom } from '../src/net/session-room';
import { SimAir } from '../src/net/sim';
import type { OpenRoom, SaveStore } from '../src/play/room';

beforeEach(() => {
  vi.useFakeTimers();
  let seed = 73;
  vi.spyOn(Math,'random').mockImplementation(() => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
function storage(): SaveStore {
  const map = new Map<string,string>();
  return {getItem:k=>map.get(k)??null, setItem:(k,v)=>{map.set(k,v);}, removeItem:k=>{map.delete(k);}};
}
const noRadio: OpenRoom = async () => { throw new Error('Pass-and-play opened a microphone.'); };
const config = { seed:12345, bonusSeats:[1] };

it.each([3,4,5,6])('plays all eight rounds with %i phones and identical local resolution through loss', async n => {
  const air = new SimAir({numChannels:1,lossRate:0.08,overheadMs:140,msPerByte:7,rand:Math.random});
  const games = Array.from({length:n},()=>new NavalGame());
  const host = new HostSession(air.createLink('host'),new NavalAdapter(games[0]),{name:CAPTAINS[0],gameId:NAVAL_GAME_ID,maxPlayers:6});
  host.openLobby();
  const crew:ClientSession[] = [];
  for(let i=1;i<n;i++) {
    const client = new ClientSession(air.createLink(CAPTAINS[i]),new NavalAdapter(games[i]),{name:CAPTAINS[i],gameId:NAVAL_GAME_ID});
    const join = client.join(100+i); await advance(70_000); expect(await join).toBe(true); crew.push(client);
  }
  host.startGame(encodeConfig(config)); await advance(120_000);
  const local = new GameController(noRadio); local.local(n,config);
  for(let round=1; round<=8; round++) {
    const orders = games.map((g,slot)=>g.suggest(slot));
    if (round>1) orders[0].build='bot';
    for(const order of orders) {local.ready(); await local.submit(order);}
    expect(host.submit(encodeOrder(orders[0]))).toBe(0);
    const proposals = crew.map((c,i)=>c.submit(encodeOrder(orders[i+1])));
    await advance(360_000);
    const outcomes = await Promise.all(proposals);
    expect(outcomes).toEqual(crew.map(()=>({ok:true})));
    for(const game of games) expect(game.hash()).toBe(local.game.hash());
    expect(host.log.length).toBe(round+1);
    expect(host.log[round]).toMatchObject({slot:SLOT_SYSTEM,index:round});
    expect(host.log[round].data.length).toBe(2+4*n);
  }
  expect(games.every(g=>g.done)).toBe(true);
  expect(air.lost).toBeGreaterThan(0);
  host.close(); crew.forEach(c=>c.close());
}, 30_000);

it('reveals only when every seat is sealed, recovers a lost receipt and recent reveal, and accepts agreed standby', async () => {
  const air = new SimAir({numChannels:1,overheadMs:100,msPerByte:4});
  const ha=air.createLink('host'),ca=air.createLink('active'),cb=air.createLink('away');
  const games = [new NavalGame(), new NavalGame(), new NavalGame()];
  const host = new HostSession(ha,new NavalAdapter(games[0]),{name:'A',gameId:35,maxPlayers:6});
  const a = new ClientSession(ca,new NavalAdapter(games[1]),{name:'B',gameId:35});
  const b = new ClientSession(cb,new NavalAdapter(games[2]),{name:'C',gameId:35});
  host.openLobby();
  for (const [i,c] of [a,b].entries()) { const join=c.join(i+90); await advance(30_000); expect(await join).toBe(true); }
  host.startGame(encodeConfig(config)); await advance(60_000);
  const oldHash = games[0].hash();
  const received = ca.onFrame!;
  let dropped=false, lostReveal=false;
  ca.onFrame=(frame,channel,mode)=>{
    const p=decodePacket(frame);
    if(!dropped && p?.type===T.Sealed && p.target===1) {dropped=true;return;}
    if(!lostReveal && p?.type===T.Log && p.entries.some(e=>e.data[0]===SYS_REVEAL)) {lostReveal=true;return;}
    received(frame,channel,mode);
    if(p?.type===T.Log) received(frame,channel,mode);
  };
  const order=a.submit(encodeOrder(games[1].suggest(1))); await advance(120_000);
  expect(await order).toEqual({ok:true}); expect(dropped).toBe(true);
  host.submit(encodeOrder(games[0].suggest(0))); await advance(60_000);
  expect(host.locked).toEqual([0,1]); expect(host.log).toHaveLength(1);
  expect(games.every(g=>g.hash()===oldHash)).toBe(true);
  expect(host.standIn(1,encodeOrder(games[0].idle(1)))).toBe(false);
  expect(host.standIn(2,encodeOrder(games[0].idle(2)))).toBe(true);
  await advance(180_000);
  expect(lostReveal).toBe(true); expect(games.every(g=>g.reports.length===1 && g.hash()===games[0].hash())).toBe(true);
  host.close(); a.close(); b.close();
});

it('restores a shared phone behind its privacy curtain and preserves the pending seats', async () => {
  const save=storage(), original=new GameController(noRadio,save);
  original.local(4,config);
  original.ready(); await original.submit(original.game.suggest(0)); await original.close();
  const restored=new GameController(noRadio,save);
  expect(restored.state).toMatchObject({seat:1,handoff:true,locked:[0],restored:true});
  expect(restored.game.ships[0].site).toBe(0);
  await restored.submit(restored.game.suggest(1)); expect(restored.state.locked).toEqual([0]);
  for(const slot of [1,2,3]) {restored.ready(); await restored.submit(restored.game.suggest(slot));}
  expect(restored.game.round).toBe(2); expect(restored.game.ships[0].site).toBe(2);
  await restored.restart(); expect(new GameController(noRadio,save).state.kind).toBe('setup');
});

it('recognizes IDs across duplicate names, a host rename and a guest rejoining with a sealed order', async () => {
  const air=new SimAir({numChannels:1,overheadMs:100,msPerByte:4}), save=storage();
  const phone=(id:number):OpenRoom=>(role,name,game,options,change)=>Promise.resolve(
    openSessionRoom(air.createLink(String(id)),role,name,game,options,change,async()=>{},id));
  const bridge=phone(0xff003333), wren=phone(0xbb003333);
  let host=new GameController(bridge,save), b=new GameController(wren);
  const c=new GameController(phone(0xcc003333));
  await host.host('Bridge'); await b.join('Alex'); await advance(60_000); await c.join('Alex'); await advance(60_000);
  expect(host.state.players.map(p=>p.name)).toEqual(['Bridge','Alex','Alex']);
  expect([b.state.seat,c.state.seat]).toEqual([1,2]);
  host.start(config); await advance(60_000);
  const input=b.submit(b.game.suggest(1)); await advance(100_000); await input;
  expect(host.state.locked).toEqual([1]);
  await host.close(); await b.close(); host=new GameController(bridge,save); b=new GameController(wren);
  const impostor=new GameController(phone(0xaa003333),save);
  await impostor.resumeHost('Bridge'); expect(impostor.state.kind).toBe('setup');
  expect(host.state.resumeHost).toBe(true); await host.resumeHost('Admiral'); await b.join('Ren'); await advance(160_000);
  expect(b.state.seat).toBe(1);
  for(const captain of [host,b,c]) expect(captain.game.ships.map(s=>s.name)).toEqual(['Admiral','Ren','Alex']);
  expect(host.state.locked).toEqual([1]); expect(b.state.locked).toContain(1);
  expect(b.game.seed).toBe(config.seed);
  await host.submit(host.game.suggest(0)); const last=c.submit(c.game.suggest(2)); await advance(200_000); await last;
  expect([host.game.round,b.game.round,c.game.round]).toEqual([2,2,2]);
  expect(b.game.hash()).toBe(host.game.hash()); expect(c.game.hash()).toBe(host.game.hash());
  await host.restart(); await b.close(); await c.close();
  expect(new GameController(bridge,save).state.resumeHost).toBe(false);
});
