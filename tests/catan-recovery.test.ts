import { afterEach, expect, it, vi } from 'vitest';
import {
  commit,
  newTable,
  nextRevision,
  queueAction,
  disposition,
  saveHost,
  saveView,
  checkSeat,
  loadTable,
  listTables,
  removeTable,
  type Snapshot,
  type Table,
} from '../src/library/saves';
import { proofInput, checkPhone, phones, revoke, trusted, unblock } from '../src/transport/wifi/identity';
import { fragments, parseFragment } from '../src/transport/wifi/acoustic';
import { toBase32 } from '../src/transport/wifi/signaling';
import { Standby } from '../src/transport/wifi/standby';

class Store {
  getItem(key: string) {
    return Reflect.get(this, key) ?? null;
  }
  setItem(key: string, s: string) {
    Reflect.set(this, key, s);
  }
  removeItem(key: string) {
    Reflect.deleteProperty(this, key);
  }
}
const storage = () => new Store() as Storage;
const claim = (t: Table) => ({
  name: t.name,
  match: t.id,
  revision: t.revision,
  game: 'catan-web-v2',
  id: t.owner,
  client: t.client,
});
function table() {
  const h = newTable('host', 'Host', 'a'.repeat(64));
  const g = newTable('guest', 'Guest', 'b'.repeat(64));
  g.id = h.id;
  g.channel = h.channel = 'catan-web-bc-ABC123';
  h.bindings[g.client] = g.owner;
  g.bindings[h.client] = h.owner;
  const players = [h, g].map((t) => ({
    id: t.client,
    name: t.name,
    isBot: false,
    isHost: t === h,
    isConnected: true,
  }));
  const state = (t: Table): Snapshot => ({
    localPlayerId: t.client,
    gameMode: 'online',
    onlineRole: t.role,
    chatMessages: [],
    onlineLobby: { roomCode: 'ABC123', status: 'playing', players },
    devCardDeckOrder: t === h ? ['knight', 'victory'] : [],
    gameState: {
      roomCode: 'ABC123',
      status: 'initial_placement',
      phase: 'initial_road',
      players,
      turnOrder: players.map((p) => p.id),
      currentPlayerId: g.client,
      hexes: [{ terrain: 'forest' }],
      vertices: { a: { owner: g.client } },
      edges: {},
      log: [{ text: 'placed' }],
      devCardDeckCount: 2,
    },
  });
  return { h, g, host: state(h), guest: state(g) };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('keeps named slots independent even when room codes collide and a tab is stale', () => {
  const store = storage(),
    one = table(),
    two = table();
  one.h.title = 'Island';
  two.h.title = 'Home';
  commit(one.h, one.host, 4, store);
  commit(two.h, two.host, 1, store);
  const stale = loadTable(one.h.id, store);
  commit(one.h, one.host, 5, store);
  expect(() => commit(stale, one.host, 6, store)).toThrow('another window');
  expect(() => commit(one.h, one.host, 3, store)).toThrow('older');
  expect(listTables(store)).toHaveLength(2);
  expect(loadTable(one.h.id, store).state).toEqual(one.host);
  removeTable(one.h.id, store);
  expect(() => commit(one.h, one.host, 6, store)).toThrow('no longer');
  expect(listTables(store)[0].table).toEqual(two.h);
});
it('recovers the original guest ID after interruption before first acceptance', () => {
  const store = storage(),
    { h, g, guest } = table();
  commit(g, undefined, 0, store);
  const pending = loadTable(g.id, store);
  expect(pending.state).toBeUndefined();
  expect(() => checkSeat(h, claim(pending))).not.toThrow();
  commit(pending, guest, 2, store);
  const saved = loadTable(g.id, store);
  expect(saved.state!.localPlayerId).toBe(g.client);
  expect(saved.state!.devCardDeckOrder).toEqual([]);
  expect(() => commit(saved, { ...guest, devCardDeckOrder: ['private'] }, 3, store)).toThrow();
});
it('rejects stale hosts, unrelated matches, and stolen or duplicate seats', () => {
  const { h, g, host, guest } = table();
  commit(h, host, 8, storage());
  commit(g, guest, 7, storage());
  expect(() => checkSeat(h, claim(g))).not.toThrow();
  expect(() => checkSeat(g, claim(h))).not.toThrow();
  expect(() => checkSeat(g, { ...claim(h), revision: 6 })).toThrow('older');
  expect(() => checkSeat(h, { ...claim(g), revision: 9 })).toThrow('newer');
  expect(() => checkSeat(g, { ...claim(h), match: crypto.randomUUID() })).toThrow('Wrong game');
  expect(() => checkSeat(h, { ...claim(g), match: '' })).toThrow('saved seat');
  expect(() => checkSeat(h, { ...claim(g), id: 'e'.repeat(64) })).toThrow('another phone');
  expect(() => checkSeat(g, { ...claim(h), id: 'e'.repeat(64) })).toThrow('saved host');
  expect(() => checkSeat(h, { ...claim(g), client: table().g.client })).toThrow('already has a seat');
  expect(() => commit(h, { ...host, localPlayerId: g.client }, 9, storage())).toThrow();
  expect(() => commit({ ...g, bindings: {} }, guest, 8, storage())).toThrow('paired phones');
});
it('retains the last usable board if a deck is incomplete or a write fails and isolates damaged slots', () => {
  const store = storage(),
    { h, host } = table(),
    other = table();
  commit(h, host, 1, store);
  commit(other.h, other.host, 2, store);
  expect(() => commit(h, { ...host, devCardDeckOrder: [] }, 2, store)).toThrow('deck');
  vi.spyOn(store, 'setItem').mockImplementationOnce(() => {
    throw Error('full');
  });
  expect(() => commit(h, host, 2, store)).toThrow('Could not save');
  expect(loadTable(h.id, store)).toEqual(h);
  const key = Object.keys(store).find((k) => k.endsWith(h.id))!;
  store.setItem(key, store.getItem(key)!.replace('knight', 'different'));
  expect(() => loadTable(h.id, store)).toThrow('damaged');
  expect(listTables(store)[0].table).toEqual(other.h);
});
it('binds a real signature to the nonce, match, channel and role and enforces revocation', async () => {
  const { h, g } = table();
  const a = { key: 'a', nonce: 'one', claim: claim(h) },
    b = { key: 'b', nonce: 'two', claim: claim(g) };
  const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  const alg = { name: 'ECDSA', hash: 'SHA-256' };
  const input = proofInput(a, b, ['host', 'guest'], true);
  const sig = await crypto.subtle.sign(alg, key.privateKey, input);
  expect(await crypto.subtle.verify(alg, key.publicKey, sig, input)).toBe(true);
  for (const modified of [
    proofInput(a, { ...b, nonce: 'new' }, ['host', 'guest'], true),
    proofInput({ ...a, claim: { ...a.claim, match: 'other' } }, b, ['host', 'guest'], true),
    proofInput(a, b, ['host', 'guest'], false),
    proofInput(a, b, ['host', 'different'], true),
  ])
    expect(await crypto.subtle.verify(alg, key.publicKey, sig, modified)).toBe(false);
  vi.stubGlobal('localStorage', storage());
  revoke(g.owner);
  expect(phones()[0].revoked).toBe(true);
  expect(() => checkPhone(g.owner)).toThrow('forgotten');
  unblock(g.owner);
  expect(trusted(g.owner)).toBe(false);
  expect(phones()).toEqual([]);
});
it('bounds acoustic fragments and rejects malformed chunks', () => {
  const id = 'aabbccdd10111213';
  const payload = crypto.getRandomValues(new Uint8Array(425));
  const pieces = fragments('DL1-' + toBase32(payload), id, 1);
  expect(pieces).toHaveLength(3);
  expect(parseFragment(pieces[1])).toEqual({ kind: 1, index: 1, total: 3, id });
  expect(parseFragment(pieces[0].slice(0, 24))).toBeUndefined();
  expect(parseFragment(new Uint8Array(4))).toBeUndefined();
  expect(Uint8Array.from(pieces.flatMap((p) => [...p.slice(13)]))).toEqual(payload);
  expect(() => fragments('DL1-' + toBase32(new Uint8Array(2000)), id, 1)).toThrow();
});
it('requires two-way standby verification and a fresh promotion probe, even after an earlier successful probe', () => {
  vi.useFakeTimers();
  const sent: string[] = [];
  const channel = { readyState: 'open', send: (s: string) => sent.push(s) } as unknown as RTCDataChannel;
  vi.stubGlobal(
    'RTCPeerConnection',
    class {
      createDataChannel() {
        return channel;
      }
      close() {}
    },
  );
  const promote = vi.fn(),
    fail = vi.fn();
  const backup = new Standby(crypto.randomUUID(), false, {} as RTCDataChannel, () => {}, promote, fail);
  channel.onopen!(new Event('open'));
  const respond = (data: string) => channel.onmessage!(new MessageEvent('message', { data }));
  respond('ack:old');
  expect(backup.ready).toBe(false);
  const ack = sent[0].replace('probe:', 'ack:');
  respond(ack);
  expect(backup.ready).toBe(true);
  backup.activate();
  expect(promote).not.toHaveBeenCalled();
  const challenge = sent[1].replace('probe:', 'ack:');
  expect(challenge).not.toBe(ack);
  backup.cancelActivation();
  respond(challenge);
  expect(promote).not.toHaveBeenCalled();
  backup.activate();
  respond(sent.at(-1)!.replace('probe:', 'ack:'));
  expect(promote).toHaveBeenCalledOnce();
  vi.runAllTimers();
  expect(fail).not.toHaveBeenCalled();
});

it('does not advance a board on reload, connection changes or save and exit', () => {
  const { h, g, host, guest } = table();
  const store = storage();
  commit(h, host, 7, store);
  const original = loadTable(h.id, store);
  host.gameState!.players[1].isConnected = false;
  host.chatMessages.push('Guest disconnected');
  expect(nextRevision(original, host)).toBe(7);
  host.gameState!.log.push('Next move');
  expect(nextRevision(original, host)).toBe(8);
  const guestStore = storage();
  commit(g, guest, 7, guestStore);
  const conflict = structuredClone(guest);
  conflict.gameState!.phase = 'something else';
  expect(() => commit(g, conflict, 7, guestStore)).toThrow('conflicts');
  expect(loadTable(g.id, guestStore).state).toEqual(guest);
});

it('saves a pending move before sending and atomically records its receipt with the host board', () => {
  const { h, g, host, guest } = table();
  const a = storage(),
    b = storage();
  for (const view of [host, guest]) Object.assign(view.gameState!, { status: 'playing', phase: 'roll' });
  commit(h, host, 12, a);
  commit(g, guest, 12, b);
  const action = { type: 'ROLL_DICE' };
  queueAction(g, action, b);
  expect(() => queueAction(g, action, b)).toThrow('waiting');
  const pending = loadTable(g.id, b).pendingAction!;
  expect(pending.action).toEqual(action);
  const request = { client: g.client, base: pending.base, id: pending.id };
  const rolled = structuredClone(host);
  rolled.gameState!.phase = 'action';
  rolled.gameState!.log.push('rolled a 6');
  vi.spyOn(a, 'setItem').mockImplementationOnce(() => {
    throw Error('failed write');
  });
  expect(() => saveHost(h, rolled, request, a)).toThrow('Could not save');
  expect(h.receipts).toBeUndefined();
  const retry = loadTable(h.id, a);
  expect(retry.revision).toBe(12);
  expect(disposition(retry, request)).toBe('apply');
  saveHost(retry, rolled, request, a);
  const replay = loadTable(h.id, a);
  expect(replay.revision).toBe(13);
  expect(replay.state).toEqual(rolled);
  expect(disposition(replay, request)).toBe('repeat');
  expect(disposition(replay, { ...request, id: crypto.randomUUID() })).toBe('stale');
  expect(disposition(replay, { ...request, base: 13 })).toBe('stale');
  expect(() => disposition(replay, { ...request, client: h.client })).toThrow('Invalid move');
  expect(() => saveHost(replay, rolled, request, a)).toThrow('Unexpected board');
  // A successful rejoin with a newer view alone cannot settle the pending move.
  const received = { ...guest, gameState: rolled.gameState };
  saveView(g, received, 13, undefined, b);
  saveView(g, received, 13, crypto.randomUUID(), b);
  const fresh = loadTable(g.id, b);
  expect(fresh.pendingAction).toEqual(pending);
  saveView(fresh, received, 13, request.id, b);
  expect(loadTable(g.id, b).pendingAction).toBeUndefined();
});

it('rejects an old move after the same phase returns and the seat has a newer receipt', () => {
  const { h, g, host } = table(),
    store = storage();
  Object.assign(host.gameState!, { status: 'playing', phase: 'roll' });
  commit(h, host, 7, store);
  const old = { client: g.client, base: 7, id: crypto.randomUUID() };
  const rolled = structuredClone(host);
  rolled.gameState!.phase = 'action';
  saveHost(h, rolled, old, store);
  const next = { client: g.client, base: 8, id: crypto.randomUUID() };
  const later = structuredClone(host);
  later.gameState!.log.push('back to roll');
  saveHost(h, later, next, store);
  const reopened = loadTable(h.id, store);
  expect(disposition(reopened, old)).toBe('stale');
  expect(disposition(reopened, next)).toBe('repeat');
  expect(disposition(reopened, { ...old, id: crypto.randomUUID(), base: 9 })).toBe('apply');
});
