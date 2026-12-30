import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PeerSession } from '../src/transport/wifi/peer';
import { MatchPort, type GamePeer } from '../src/lobby/session';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// A route can stop carrying traffic while both RTC and its channel continue saying connected.
class Channel extends EventTarget {
  label = 'decklink';
  readyState = 'connecting';
  replies = true;
  sent: string[] = [];
  lobby?: (msg: Parameters<MatchPort['control']>[0]) => void;
  onopen?: () => void;
  onerror?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: string }) => void;
  open() {
    this.readyState = 'open';
    this.onopen?.();
  }
  close() { this.readyState = 'closed'; }
  receive(data: string) {
    this.onmessage?.({ data });
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
  send(data: string) {
    this.sent.push(data);
    if (!this.replies) return;
    if (data.startsWith('lobby:1:')) this.lobby?.(JSON.parse(data.slice(8)));
    if (data.startsWith('probe:')) Promise.resolve().then(() => this.receive(data.replace('probe:', 'ack:')));
    if (data.startsWith('{"type":"ping"'))
      Promise.resolve().then(() => this.receive(data.replace('"ping"', '"pong"')));
  }
}

async function connect(role: 'host' | 'join') {
  const routes: Channel[] = [];
  const offer = { id: '1234567890abcdef', description: { type: 'offer' as const } };
  class PC extends EventTarget {
    iceGatheringState = 'complete';
    connectionState = 'connected';
    channel = new Channel();
    localDescription = { type: role === 'host' ? 'offer' : 'answer', sdp: 'v=0\r\na=candidate:0 1 udp 1 phone.local 9 typ host\r\n' };
    ondatachannel?: (e: { channel: Channel }) => void;
    constructor() { super(); routes.push(this.channel); }
    createDataChannel() { return this.channel; }
    createOffer() { return { type: 'offer' }; }
    createAnswer() { return { type: 'answer' }; }
    setLocalDescription() {}
    setRemoteDescription() {}
    close() { this.channel.close(); }
  }
  vi.stubGlobal('RTCPeerConnection', PC);
  const peer = new PeerSession(role, role === 'host' ? null : offer, () => {}, () => {});
  await peer.start();
  if (role === 'host') await peer.acceptAnswer({ id: peer.id, description: { type: 'answer' } });
  else (peer.pc as unknown as PC).ondatachannel!({ channel: routes[0] });
  const [primary] = routes;
  primary.open();
  await vi.advanceTimersByTimeAsync(0);
  if (role === 'join')
    primary.receive('standby:' + JSON.stringify({ generation: crypto.randomUUID(), description: { type: 'offer' } }));
  const backup = routes[1];
  backup.open();
  await vi.advanceTimersByTimeAsync(0);
  expect(peer.stage).toBe('linked');
  expect(peer.standby?.ready).toBe(true);
  return { peer, primary, backup };
}

for (const role of ['host', 'join'] as const) {
  for (const returns of ['primary', 'backup', 'both', 'neither']) {
    it(role + ' recovers only with a verified round trip on ' + returns, async () => {
      const { peer, primary, backup } = await connect(role);
      primary.replies = backup.replies = false;
      const oldClose = primary.onclose!;
      await vi.advanceTimersByTimeAsync(27100); // heartbeat, three missed probes, standby activation
      expect(peer.stage).toBe('reconnecting');
      primary.replies = returns === 'primary' || returns === 'both';
      backup.replies = returns === 'backup' || returns === 'both';
      // Inbound alone does not confirm a return path. Neither browser emits a new ICE event.
      primary.receive('{"type":"ping","id":"1111111111111111"}');
      await vi.advanceTimersByTimeAsync(9000);
      if (returns === 'neither') {
        expect(peer.stage).toBe('reconnecting');
        await vi.advanceTimersByTimeAsync(12000);
        expect(peer.stopped).toBe(true);
        expect(peer.problem).toContain('No reply on either Wi-Fi connection');
      } else {
        expect(peer.stage).toBe('linked');
        if (returns === 'backup') {
          expect(peer.channel).toBe(backup);
          oldClose();
          primary.receive('{"type":"bye"}');
        }
        await vi.advanceTimersByTimeAsync(20000);
        expect(peer.stage).toBe('linked');
        expect(peer.problem).toBe('');
        expect(peer.stopped).toBe(false);
      }
      peer.close();
    });
  }
}

it('ignores late deadlines and old replies during repeated outages, without extending a real outage', async () => {
  const { peer, primary, backup } = await connect('host');
  const timers = vi.spyOn(globalThis, 'setTimeout');
  primary.replies = backup.replies = false;
  const interrupt = async () => {
    primary.onerror!();
    await vi.advanceTimersByTimeAsync(1);
    const timeout = timers.mock.calls.slice().reverse().find(([, ms]) => ms === 20000)![0] as () => void;
    const pong = primary.sent.slice().reverse().find((text) => text.includes('"ping"'))!.replace('"ping"', '"pong"');
    return { timeout, pong };
  };
  const old = await interrupt();
  primary.receive(old.pong);
  old.timeout();
  expect(peer.ready).toBe(true);
  for (let i = 0; i < 3; i++) {
    const current = await interrupt();
    old.timeout();
    primary.receive(old.pong);
    expect(peer.stage).toBe('reconnecting');
    primary.receive(current.pong);
    expect(peer.ready).toBe(true);
  }
  await interrupt();
  await vi.advanceTimersByTimeAsync(19000);
  primary.onerror!();
  await vi.advanceTimersByTimeAsync(1100);
  expect(peer.problem).toContain('No reply on either Wi-Fi connection');
  expect(vi.getTimerCount()).toBe(0);
});

vi.mock('../src/transport/wifi/pair', () => ({ pairWifi: vi.fn() }));
vi.mock('../src/transport/wifi/recover', () => ({ soundRecovery: { state: 'off', subscribe() {} } }));

for (const role of ['host', 'join'] as const) {
  it(role + ' lobby and game follow the verified route and discard the old session failure', async () => {
    vi.resetModules();
    vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout }));
    vi.stubGlobal('document', Object.assign(new EventTarget(), {
      hidden: false, documentElement: { toggleAttribute() {} },
    }));
    vi.stubGlobal('localStorage', { getItem: (k: string) => k.startsWith('offline-games.phone.') ? '{}' : null, setItem() {} });
    const room = await import('../src/lobby/room');
    const { pairWifi } = await import('../src/transport/wifi/pair');
    vi.spyOn(room.updates, 'connect').mockImplementation(() => {});
    const { signal } = new AbortController();
    const host = role === 'host';
    const local = { game: 'belt-foundry', client: '1', name: 'Ana', match: 'save', revision: 0 };
    const options = { local, check() {} };
    const id = 'a'.repeat(64);
    const add = async (peer: PeerSession, phone = id) => {
      peer.identity = { ...local, id: phone };
      vi.mocked(pairWifi).mockResolvedValueOnce(peer);
      await room.addPhone(host, 'Ben', signal);
    };
    let ready = false, warning = '';
    room.watchLobby(signal, (rows, _, reason) => {
      ready = !!rows.find((c) => c.identity.id === id)?.ready;
      warning = reason;
    });
    const { peer, primary, backup } = await connect(role);
    await add(peer);
    const games: GamePeer[] = [];
    const joinGame = async (root: PeerSession, channel: Channel) => {
      const other = new MatchPort(root, (m) => channel.receive('lobby:1:' + JSON.stringify(m)));
      channel.lobby = (msg) => { void Promise.resolve().then(() => other.control(msg)); };
      await other.open(!host, options, signal);
      await vi.advanceTimersByTimeAsync(1);
    };
    room.meetGame({ host, signal, options, got: (game) => games.push(game), nearby() {} });
    await joinGame(peer, primary);
    const [game] = games;
    const original = game.channel;
    expect([ready, game.stage]).toEqual([true, 'linked']);
    primary.replies = false;
    primary.close();
    primary.onclose!();
    expect([ready, game.stage]).toEqual([false, 'reconnecting']);
    await vi.advanceTimersByTimeAsync(10);
    expect([ready, game.stage, game.problem]).toEqual([true, 'linked', '']);
    expect(game.channel).not.toBe(original);
    backup.replies = false;
    await vi.advanceTimersByTimeAsync(48000);
    expect(game.stopped).toBe(true);
    expect(game.problem).toContain('No reply on either Wi-Fi connection');
    expect(warning).toContain(game.problem);
    if (host) {
      await add((await connect(role)).peer, 'b'.repeat(64));
      expect(warning).toContain(game.problem);
    }
    const next = await connect(role);
    await add(next.peer);
    await joinGame(next.peer, next.primary);
    peer.changed();
    expect([ready, warning]).toEqual([true, '']);
    expect(games[1]).toMatchObject({ stage: 'linked', problem: '', stopped: false });
  });
}
