import { afterEach, describe, expect, it, vi } from 'vitest';
import { park } from './colony/people-ships';
import { decode as message, encode } from '../../src/games/belt-foundry/net/wire';
import { openFixture, openTable } from '../../src/games/belt-foundry/net/fixture';
import { Authority, RULES } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { payloadHash, type Command, type GameMode, type PirateDifficulty } from '../../src/games/belt-foundry/shared';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { deviceInfo, selectedPair } from '../../src/games/belt-foundry/debug/connection';
import { safeCommand, decode, validHeader, validEvent } from '../../src/games/belt-foundry/debug/format';
import * as storage from '../../src/games/belt-foundry/debug/store';
import { replayLog } from '../../scripts/belt-debug-replay';

vi.setConfig({ testTimeout: 60_000 });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const preference = 'belt-foundry.debug.enabled.v2';
function preferences() {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  storage.noteFailure(false);
  return values;
}
const privateText = 'PRIVATE_10.0.0.1';
const batchText = (b: storage.Batch) => (b.first ? JSON.stringify(b.header) + '\n' +
  JSON.stringify([b.header.start,b.header.time,'start',...b.previous]) + '\n' + (b.opening ?? '') : '') + b.text;
const capture = () => {
  let text = '';
  vi.spyOn(storage, 'append').mockImplementation(async (_, b) => {
    text += batchText(b);
    return { full: false } as storage.LogInfo;
  });
  return () => text;
};

async function example(mode: GameMode, pirates?: PirateDifficulty) {
  const state = newMatch({ match: privateText, mode, pirates, minutes: 30, seed: 7, players: [
    { name: 'Test Étoile', human: true }, { name: 'Test Moon', human: false, difficulty: 'relaxed' },
  ] });
  const seats = [{ last: 0, receipts: [] }, { last: 0, receipts: [] }];
  const store = new MemoryStore();
  const host = new Authority(state, seats, {
    match: privateText, mode: 'host', title: privateText, devices: [privateText], names: [privateText], phase: 'playing', tick: 0, updated: 0,
  }, store);
  await host.flush(true);
  host.record(true);
  const order = async (seq: number, command: Command) => {
    const e = { id: privateText + seq, seq, command, hash: payloadHash(command), seat: 0, match: privateText };
    const waiting = host.submit(0, e);
    await host.flush();
    const reply = await waiting;
    expect(await host.submit(0, e)).toEqual(reply);
    return reply;
  };
  return { host, order, state, store };
}

describe('host-only debug recording', () => {
  it('validates the full Buy & load log and replays paid fills without recording extra command fields', async () => {
    const read = capture();
    const { state, host, order } = await example('warp');
    const ship = state.hulls[0].id;
    for (let i = 0; i < 400; i++) {
      host.tick();
      if (state.tick % 10 === 0) await host.flush();
    }
    const fill = await order(1, { type: 'placeOrder', kind: 'market', side: 'buy', station: 0, good: 'iron', qty: 2,
      stop: null, limit: null, maxSpend: null, destination: ship });
    expect(fill).toMatchObject({ ok: true, made: { filled: 2 } });
    const id = state.corps[0].purchases![0].order;
    expect((await order(2, { type: 'routePurchase', order: id, ship: null })).ok).toBe(true);
    const receipt = state.accounts[0].fills.find(f => f.order === id)!;
    const line = { order: id, fill: receipt.id, trip: 0, qty: 2 };
    const collect = { type: 'collectPurchases', station: 0, ship, lines: [line] } as const;
    await order(3, { ...collect, lines: [line] });
    await host.flush(true);
    host.record(false);
    await storage.settled();
    const text = read();
    const orders = decode(text).events.filter(e => e[2] === 'order');
    expect(orders).toHaveLength(3);
    expect(orders[0][6]).toMatchObject({ destination: ship });
    expect(orders[2][6]).toEqual(collect);
    expect(validEvent([400, 0, 'order', 0, 3, 3, { ...collect, lines: [{ ...line, name: privateText }] }, 'ok', []])).toBe(false);
    const again = replayLog(text).state;
    expect(again.corps[0].purchases).toEqual(state.corps[0].purchases);
    expect(again.accounts).toEqual(state.accounts);
  });
  it.each(['warp','colony'] as const)('replays the same orders and economy in %s with actual names and no duplicate retries', async mode => {
    const read = capture();
    const { state, host, order, store } = await example(mode);
    const ship = state.hulls[0].id;
    await order(1, { type: 'rename', ship, name: 'Dawn & Dusk 🚀' });
    await order(2, { type: 'move', ship, x: 0, y: 0, heading: null, queue: false });
    expect((await order(3, { type: 'stop', ship: 9000000 })).ok).toBe(false);
    for (let i = 0; i < 400; i++) {
      host.tick();
      if (state.tick % 10 === 0) await host.flush();
    }
    const purchase = await order(4, { type: 'placeOrder', kind: 'market', side: 'buy', station: 0, good: 'iron', qty: 2,
      stop: null, limit: null, maxSpend: null });
    expect(purchase).toMatchObject({ ok: true, made: { filled: 2 } });
    await host.flush(true);
    expect(host.trace?.status).toBe('recording');
    host.record(false);
    await storage.settled();
    const text = read(), { events, header } = decode(text);
    expect(header.rules).toEqual(RULES);
    expect(header.players).toEqual(['human', 'relaxed']);
    expect(text).not.toMatch(/PRIVATE|Hidden|10\.0\.0\.1|receipt|password|clientId|chat|SDP/);
    expect(events.filter(e => e[2] === 'order')).toHaveLength(4);
    expect(header.names).toEqual(['Test Étoile','Test Moon']);
    const sites = events.filter(e => e[2] === 'site');
    expect(sites.length).toBe(state.startingMap!.sites.length);
    expect(sites.map(e => e[4])).toEqual(state.startingMap!.sites.map(r => r.cells));
    if (mode === 'colony') expect(events.some(e => e[2] === 'town')).toBe(true);
    for (const tag of ['map','spawn','station','ship','part','project','output','saved','economy','timing','ai','course','fill']) expect(events.some(e => e[2] === tag), tag).toBe(true);
    const { state: again, report } = replayLog(text);
    expect(report).toMatchObject({ accepted: 3, rejected: 1, through: 400, openTail: false });
    expect(again.hulls[0].name).toBe('Dawn & Dusk 🚀');
    expect(again.corps[0].name).toBe('Test Étoile');
    expect(again.accounts).toEqual(state.accounts);
    expect(again.hulls.map(h => [h.x, h.y, h.vx, h.vy])).toEqual(state.hulls.map(h => [h.x, h.y, h.vx, h.vy]));
    expect(again.streams).toEqual(state.streams);
    const loaded = await Authority.restore(store, privateText);
    expect(loaded.state.tick).toBe(400);
    expect(read()).toBe(text);
    const missing = text.split('\n').filter(l => !l.includes('"rename"')).join('\n');
    expect(() => replayLog(missing)).toThrow(/Missing|missing/);
    console.log(mode, new TextEncoder().encode(text).byteLength, 'bytes in 400 ticks', report);
  });

  it.each(['warp', 'colony'] as const)('replays the independent %s raid schedule and rejects unknown levels', async mode => {
    const read = capture();
    const { host } = await example(mode, 'hard');
    for (let i = 0; i < 20; i++) host.tick();
    await host.flush(true);
    host.record(false);
    await storage.settled();
    const text = read();
    const { header } = decode(text);
    expect(header.pirates).toBe('hard');
    expect(header.players).toEqual(['human', 'relaxed']);
    expect(validHeader({ ...header, pirates: 'relaxed' })).toBe(false);
    expect(validHeader({ ...header, extra: true })).toBe(false);
    const { state } = replayLog(text);
    expect(state.pirates).toBe('hard');
    expect(state.corps.at(-1)?.raider).toBe(true);
    expect(state.corps[1].difficulty).toBe('relaxed');
  });

  it('reports speculative commands and refuses incomplete replay', async () => {
    const read = capture();
    const { host, state } = await example('warp');
    await storage.settled();
    const command: Command = { type: 'stop', ship: state.hulls[0].id };
    const waiting = host.submit(0, { id: 'pending', seq: 1, seat: 0, match: state.match, command, hash: payloadHash(command) });
    await host.trace!.flush();
    expect(replayLog(read()).report).toMatchObject({ accepted: 0, unconfirmed: 1, openTail: true, last: [0,0] });
    await host.flush();
    await waiting;
    await storage.settled();
    expect(replayLog(read()).report).toMatchObject({ accepted: 1, unconfirmed: 0, last: [1,0] });
    host.record(false);
    await storage.settled();
    host.tick();
    const partial = capture();
    host.record(true);
    await storage.settled();
    expect(() => replayLog(partial())).toThrow(/Partial/);
  });

  it('leaves headroom for saves when browser quota is low', async () => {
    vi.stubGlobal('navigator', { storage: { estimate: async () => ({ usage: 500, quota: 1000 }) } });
    await expect(storage.append('test', { first: true } as storage.Batch)).rejects.toThrow('Low storage');
  });

  it('allows display names only in designated fields and rejects nested extras', () => {
    const command: Command = { type: 'buildShip', x: 1, y: 2, heading: 0, near: 1,
      blueprint: { name: 'Demo Ω', modules: [{ type: 'command', x: 1, y: 2, rot: 0 }] } };
    const event = (c: unknown) => [3,4,'order',0,2,3,c,'ok',[]];
    expect(validEvent(event(command))).toBe(true);
    const safe = safeCommand(command);
    expect(safe).toEqual(command);
    expect(validEvent(event(safe))).toBe(true);
    expect(JSON.stringify(safe)).not.toContain(privateText);
    for (const raw of [
      { ...safe, chat: privateText },
      { ...safe, blueprint: { name: 'Ship', modules: [{ ...command.blueprint.modules[0], sdp: privateText }] } },
      { type: 'rename', name: 'Bearer secret', ship: 2 },
      { type: 'rename', name: 'https://game.invalid', ship: 3 },
      { type: 'rename', name: '<img>', ship: 2 },
      { type: 'transfer', from: 1, to: 2, goods: { [privateText]: 1 } },
    ]) expect(validEvent(event(raw))).toBe(false);
    for (const fields of [['error', privateText], ['network', 'connected', privateText, 1], ['link', 1, privateText, 1, 1],
      ['timing', 3, 1, 2, 4, privateText], ['console', privateText]]) expect(validEvent([1,2,...fields])).toBe(false);
  });

  it('defaults only an absent preference to On and persists both choices across match sessions', async () => {
    const values = preferences();
    const read = capture();
    const solo = await openFixture({ rivals: 0 });
    expect(solo.session.debugStatus).toBe('recording');
    expect(solo.session.lobby.recording).toBe(true);
    await solo.advance(12);
    await solo.session.close();
    await storage.settled();
    const original = read();
    expect(decode(original).header).toMatchObject({ role: 'solo', start: 0 });
    expect(values.has(preference)).toBe(false);
    storage.setEnabled(false);
    expect(values.get(preference)).toBe('no');
    const table = openTable();
    await table.start({ mode: 'colony', rivals: 0 });
    expect(table.host.debugStatus).toBe('off');
    await table.host.close();
    await table.advance(3);
    await table.reopenHost();
    await table.pair();
    await table.advance(5);
    expect(table.host.debugStatus).toBe('off');
    expect(table.guest.lobby.recording).toBeUndefined();
    await storage.settled();
    expect(read()).toBe(original);
    storage.setEnabled(true);
    expect(values.get(preference)).toBe('yes');
    expect(storage.enabled()).toBe(true);
    table.host.recordDebug(true);
    await table.advance(15);
    expect(table.host.debugStatus).toBe('recording');
    await table.guest.close();
    await table.host.close();
    await storage.settled();
    expect(read().startsWith(original)).toBe(true);
    expect(read().length).toBeGreaterThan(original.length);
  });

  it('does not retry on unreadable storage, unknown preference or a prior failed write', async () => {
    const values = preferences();
    const read = capture();
    values.set(preference, 'unknown');
    expect(storage.enabled()).toBe(false);
    values.delete(preference);
    storage.noteFailure(true);
    const solo = await openFixture({ rivals: 0 });
    expect(solo.session.debugStatus).toBe('off');
    await solo.session.close();
    await storage.settled();
    expect(read()).toBe('');
    storage.setEnabled(false);
    storage.setEnabled(true);
    expect(storage.failed()).toBe(false);
    const supported = localStorage;
    vi.stubGlobal('localStorage', {
      getItem() { throw Error('storage disabled'); },
      setItem() { throw Error('storage disabled'); },
    });
    expect(storage.enabled()).toBe(false);
    expect(() => storage.setEnabled(false)).toThrow();
    vi.stubGlobal('localStorage', supported);
    expect(storage.enabled()).toBe(false);
    storage.setEnabled(true);
    expect(storage.enabled()).toBe(true);
  });

  it('records connection loss and reconnection only on the host', async () => {
    const read = capture();
    preferences();
    const table = openTable({ host: 'Solar', guest: 'Lunar' });
    await table.start({ rivals: 0 });
    expect(table.host.debugStatus).toBe('recording');
    expect('recordDebug' in table.guest).toBe(false);
    table.road.cut();
    await table.advance(70);
    table.road.mend();
    await table.advance(35);
    await storage.settled();
    expect(decode(read()).header).toMatchObject({ role: 'host', start: 0 });
    const rows = decode(read()).events;
    expect(rows.filter(e => e[2] === 'network').map(e => e[3])).toContain('reconnecting');
    expect(rows.filter(e => e[2] === 'network').at(-1)?.[3]).toBe('connected');
    expect(read()).toContain('Lunar');
    expect(table.guest.lobby.recording).toBe(true);
    expect(JSON.stringify(table.guest.view)).not.toContain('debugStatus');
    expect(JSON.stringify(table.guest.view)).not.toContain('timing');
  });

  it('does not gate the game save or receipt on blocked or failed diagnostics', async () => {
    let release!: () => void;
    const hold = new Promise<void>(r => release = r);
    vi.spyOn(storage, 'append').mockImplementation(async () => { await hold; throw Error(privateText); });
    const { state, host, order } = await example('warp');
    expect((await order(1, { type: 'stop', ship: state.hulls[0].id })).ok).toBe(true);
    release();
    await storage.settled();
    expect(host.trace?.status).toBe('failed');
    host.tick();
    await host.flush(true);
    expect(host.savedTick).toBe(1);
    expect(host.failure).toBe('');
  });
});

it('observes real damage and module destruction without retaining a raw object', async () => {
  const read = capture();
  const { state, host } = await example('warp');
  const hull = state.hulls[0], part = hull.parts.find(p => p.hp > 2)!;
  const hp = part.hp;
  hurt(state,hull,part,1,hull,1);
  hurt(state,hull,part,part.hp,hull,1);
  host.record(false);
  await storage.settled();
  const events = decode(read()).events;
  expect(events.filter(e=>e[2] === 'hit').map(e=>e.slice(3,9))).toContainEqual([1,hull.owner,hull.id,part.id,hp,hp-1]);
  expect(events.some(e=>e[2] === 'module' && e[3] === 'destroyed')).toBe(true);
});

it('keeps the observed local/remote pair only, including hidden, relay and mDNS cases', () => {
  const stats = new Map<string,any>([
    ['transport',{ type:'transport',selectedCandidatePairId:'picked'}],
    ['unselected',{type:'local-candidate', address:'203.0.113.77', usernameFragment:'never-store' }],
    ['picked',{type:'candidate-pair', state:'succeeded',localCandidateId:'left',remoteCandidateId:'right',
      currentRoundTripTime:0.063,bytesSent:73,bytesReceived:239,packetsSent:7,packetsReceived:9,raw:'never-store'}],
    ['left',{ type:'local-candidate',address:'192.0.2.4',port:3222,protocol:'udp',candidateType:'host',url:'never-store' }],
    ['right',{ type:'remote-candidate',ip:'2001:db8::1',port:4444,protocol:'udp',candidateType:'host' }],
  ]);
  const direct = selectedPair(stats,12)!;
  expect(direct).toEqual([['192.0.2.4',3222,'host','udp','ip'],['2001:db8::1',4444,'host','udp','ip'],[63,73,239,7,9,12]]);
  expect(validEvent([20,1234,'peer',1,2,...direct])).toBe(true);
  stats.set('left',{address:'game-name.local',candidateType:'host',protocol:'udp'});
  stats.set('right',{address:'198.51.100.1',candidateType:'relay',protocol:'tcp'});
  expect(selectedPair(stats,0)?.slice(0,2)).toEqual([['game-name.local',0,'host','udp','hostname'],['198.51.100.1',0,'relay','tcp','ip']]);
  stats.set('left',{address:null,candidateType:'host',url:'never-store'});
  stats.set('right',{address:'https://example.invalid/path'});
  expect(selectedPair(stats,0)?.slice(0,2)).toEqual([[null,0,'host','unknown','hidden'],[null,0,'unknown','unknown','hidden']]);
  stats.delete('transport');
  expect(selectedPair(stats,0)).toBeUndefined();
  expect(deviceInfo('iPhone; CPU iPhone OS 18_1 Version/18.1 Safari/605.1.15 never-store',true)).toEqual(['Safari',18,'iOS',18,'iPhone',true]);
});

it('records a physical transfer through completion and the actual end of play', async () => {
  const read = capture();
  const {host,state,order} = await example('warp');
  const hull = state.hulls[0];
  park(state,hull,0);
  expect((await order(1,{type:'unload',station:0,loads:[{ship:hull.id,goods:{wire:2}}]})).ok).toBe(true);
  for (let i=0; i<300 && state.corps[0].transfers.length; i++) host.tick();
  expect(state.corps[0].transfers).toHaveLength(0);
  expect((await order(2,{type:'concede'})).ok).toBe(true);
  host.tick();
  await host.flush(true);
  host.record(false);
  await storage.settled();
  const events = decode(read()).events;
  for (const name of ['transfer','transferEnd','end']) expect(events.some(e=>e[2] === name),name).toBe(true);
  expect(events.some(e=>e[2] === 'notice' && e[4] === 'transferDone')).toBe(true);
});

it('leaves old guests playable without recording undisclosed data',async () => {
  preferences();
  const read = capture(), table = openTable({host:'Test Host',guest:'Test Guest'});
  table.road.watch = (from,bytes,fast) => {
    if (fast || from !== 'guest') return true;
    const m = message(bytes);
    if (!('value' in m)) return true;
    const hello = m.value as { t:string; debugNotice?:true };
    if (hello.t !== 'hello') return true;
    delete hello.debugNotice;
    return encode(hello as Parameters<typeof encode>[0]);
  };
  await table.start({rivals:0});
  await table.advance(25);
  await storage.settled();
  expect(table.host.debugStatus).toBe('off');
  expect(table.host.view!.tick).toBeGreaterThan(0);
  expect(read()).toBe('');
});

it('commits game endpoints across changes and discards stale reports and connection credentials',async () => {
  const read = capture();
  const {host} = await example('warp');
  const report = new Map<string,any>([
    ['pair',{type:'candidate-pair',state:'succeeded',nominated:true,localCandidateId:'mine',remoteCandidateId:'guest',currentRoundTripTime:.022}],
    ['mine',{address:'192.0.2.1',candidateType:'host',port:54321,protocol:'udp',usernameFragment:'NEVER_EXPORT'}],
    ['guest',{address:'guest-test.local',candidateType:'host',port:32123,protocol:'udp',url:'NEVER_EXPORT'}],
  ]);
  const line = {up:true,route:1,backlog:0,gameStats:async()=>report} as unknown as Parameters<NonNullable<Authority['trace']>['peer']>[1];
  host.trace!.peer(1,line,0);
  await Promise.resolve();
  await storage.settled();
  host.tick();
  Object.assign(line,{route:2});
  report.set('guest',{address:'198.51.100.4',candidateType:'relay',port:9999,protocol:'tcp'});
  host.trace!.peer(1,line,2000);
  await Promise.resolve();
  await storage.settled();
  Object.assign(line,{route:3});
  report.set('guest',{address:'203.0.113.22'});
  host.trace!.peer(1,line,3000);
  Object.assign(line,{route:4});
  await Promise.resolve();
  host.record(false);
  await storage.settled();
  expect(read()).not.toMatch(/203\.0\.113\.22|NEVER_EXPORT/);
  const rows=decode(read()).events.filter(e=>e[2] === 'peer');
  expect(rows.map(e=>[e[0],e[3],e[4],e[6]])).toEqual([
    [0,1,1,['guest-test.local',32123,'host','udp','hostname']],
    [1,1,2,['198.51.100.4',9999,'relay','tcp','ip']],
  ]);
});
