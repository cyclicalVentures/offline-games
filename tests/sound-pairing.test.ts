import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { frameDurationSec, DEFAULT_PARAMS } from '../src/modem/params';
import {
  Kind,
  bodyOf,
  grow,
  hasMark,
  kindOf,
  markedId,
  parseFragment,
  seal,
  sealedFor,
  shrink,
} from '../src/transport/wifi/acoustic-message';
import { friends, idOf } from './sound-phones';
import { browserSdp, facts, fakeBrowser, pass } from './sound-room';

let page: ReturnType<typeof fakeBrowser>;
beforeEach(() => {
  page = fakeBrowser();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const air = (n: number) => frameDurationSec(n, DEFAULT_PARAMS, 'qpsk-600');

describe('the short description', () => {
  // Kept as the installed Chromium and WebKit wrote them.
  const chromium = `v=0\r\no=- 5294698977356036506 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\na=group:BUNDLE 0\r\na=extmap-allow-mixed\r\na=msid-semantic: WMS\r\nm=application 43871 UDP/DTLS/SCTP webrtc-datachannel\r\nc=IN IP4 192.168.0.198\r\na=candidate:4213111428 1 udp 2122129151 172.19.0.1 52361 typ host generation 0 network-id 1\r\na=candidate:1858280352 1 udp 2121998079 192.168.0.198 43871 typ host generation 0 network-id 3\r\na=candidate:1150378339 1 udp 2122265343 fd3a:e043:8dbb:3d69:f204:c880:5973:4534 59578 typ host generation 0 network-id 4\r\na=candidate:94387212 1 tcp 1518018303 192.168.0.198 9 typ host tcptype active generation 0 network-id 3\r\na=ice-ufrag:vusC\r\na=ice-pwd:IKKbSmRg9NhMEc6zcNuUvqg5\r\na=ice-options:trickle\r\na=fingerprint:sha-256 06:73:4D:FF:88:09:BD:F4:B3:05:24:26:F6:8A:58:5B:44:C1:C7:9B:71:BF:BE:DF:A4:44:BC:D1:EB:24:76:BB\r\na=setup:actpass\r\na=mid:0\r\na=sctp-port:5000\r\na=max-message-size:262144\r\n`;
  const webkit = `v=0\r\no=- 8154515556545360529 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\na=group:BUNDLE 0\r\na=extmap-allow-mixed\r\na=msid-semantic: WMS\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\nc=IN IP4 0.0.0.0\r\na=candidate:1492584880 1 udp 2113937151 cfe86e98-773a-4aa8-8b4d-d7efe7e758dd.local 56029 typ host generation 0 network-cost 999\r\na=ice-ufrag:VUZ5\r\na=ice-pwd:l6t752XXUpKk1OKKfPx8pfDe\r\na=ice-options:trickle\r\na=fingerprint:sha-256 5D:5C:C4:A3:DF:0A:A7:72:42:4B:D3:7B:B9:D5:9E:BC:BA:66:E0:28:09:D6:52:1B:D7:98:FF:85:9F:E9:8E:AA\r\na=setup:active\r\na=mid:0\r\na=sctp-port:5000\r\na=max-message-size:262144\r\n`;

  it('keeps the full fingerprint, the one-time secret, the role and every address that can be dialled', () => {
    const offer = grow(shrink({ type: 'offer', sdp: chromium })!, 'offer')!;
    expect(facts(offer.sdp!).split('|')).toEqual(
      facts(chromium)
        .split('|')
        .filter((line) => !line.startsWith('fd3a')),
    );
    const answer = shrink({ type: 'answer', sdp: webkit })!;
    expect(facts(grow(answer, 'answer')!.sdp!)).toBe(facts(webkit));
    expect(answer.length).toBe(54 + 18);
  });
  it('sends the Wi-Fi address before the mobile one and the long kind only when there is no other', () => {
    const both = shrink({ type: 'offer', sdp: browserSdp('offer', ['100.70.25.39', '192.168.1.7', 'fd00::1:2']) })!;
    const back = grow(both, 'offer')!.sdp!;
    expect(back.indexOf('192.168.1.7')).toBeLessThan(back.indexOf('100.70.25.39'));
    expect(back).not.toContain('fd00');
    const only = grow(shrink({ type: 'offer', sdp: browserSdp('offer', ['fe80::1c2d:33ff:fe44:5566']) })!, 'offer')!;
    expect(only.sdp).toContain(' fe80:0:0:0:1c2d:33ff:fe44:5566 ');
    // Wi-Fi with long addresses only, beside a mobile network with a short one.
    const mixed = grow(shrink({ type: 'offer', sdp: browserSdp('offer', ['100.70.25.39', 'fd00::1:2']) })!, 'offer')!;
    expect(mixed.sdp).toContain(' fd00:0:0:0:0:0:1:2 ');
  });
  it('does not guess when a browser writes something else, or when bytes are missing', () => {
    const sdp = browserSdp('offer');
    expect(shrink({ type: 'offer', sdp: sdp.replace(/ice-ufrag:\S+/, 'ice-ufrag:0123abcd') })).toBeUndefined();
    expect(shrink({ type: 'offer', sdp: sdp.replace('sha-256', 'sha-384') })).toBeUndefined();
    expect(shrink({ type: 'offer', sdp: sdp.replace('mid:0', 'mid:data') })).toBeUndefined();
    expect(shrink({ type: 'offer', sdp: sdp.replace(/a=candidate.*\r\n/, '') })).toBeUndefined();
    const short = shrink({ type: 'offer', sdp })!;
    expect(grow(short.subarray(0, -1), 'offer')).toBeUndefined();
    expect(grow(new Uint8Array(60), 'offer')).toBeUndefined();
  });
  it('is one message of about a second and a quarter where the older form took two', () => {
    const short = shrink({ type: 'offer', sdp: browserSdp('offer') })!;
    expect(short.length + 5).toBe(65);
    expect(air(65)).toBeLessThan(1.3);
    expect(air(205)).toBeGreaterThan(3.1);
  });
  it('is readable only as meant: right pair, right call, nothing personal in it', async () => {
    const [host, guest, other] = ['host', 'guest', 'other'].map(idOf);
    const body = shrink({ type: 'offer', sdp: browserSdp('offer') })!;
    const call = await seal(Kind.call, body, { host, guest });
    expect(kindOf(call)).toBe(Kind.call);
    expect(parseFragment(call)).toBeUndefined();
    expect(bodyOf(call)).toEqual(body);
    expect(await sealedFor(call, [{ host: other, guest }, { host, guest: other }])).toBeUndefined();
    expect(await sealedFor(call, [{ host: other, guest }, { host, guest }])).toEqual({ host, guest });
    const spoilt = call.slice();
    spoilt[20] ^= 1;
    expect(await sealedFor(spoilt, [{ host, guest }])).toBeUndefined();
    // The same two phones leave a different mark each time.
    const again = await seal(Kind.call, shrink({ type: 'offer', sdp: browserSdp('offer') })!, { host, guest });
    expect(again.slice(-4)).not.toEqual(call.slice(-4));
    const reply = await seal(Kind.answer, body, { host, guest, call });
    expect(await sealedFor(reply, [{ host, guest, call: again }])).toBeUndefined();
    const text = Buffer.from(call).toString('hex');
    for (const id of [host, guest]) for (let i = 0; i < 58; i++) expect(text).not.toContain(id.slice(i, i + 6));
    const id = await markedId(host);
    expect(id).toMatch(/^[a-f0-9]{16}$/);
    expect(await hasMark(id, [other, host])).toBe(true);
    expect(await hasMark(id, [other])).toBe(false);
  });
});

describe('the pairing screen', () => {
  const linked = (pair: { owner: string; other?: { owner: string } }[], a: string, b: string) => {
    expect(pair.map((p) => p.owner)).toEqual([a, b]);
    expect(pair.map((p) => p.other!.owner)).toEqual([b, a]);
  };
  it.each([
    ['guest first', 1500, 0],
    ['host first', 0, 1500],
    ['host long before', 0, 23000],
    ['together', 0, 0],
  ])('links with one tap on each phone, %s', async (_name, hostAt, guestAt) => {
    const { phones, room } = friends(['host', 'guest'], { seed: 4 });
    const [host, guest] = phones;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const start = Date.now();
    const pair = await pass(
      Promise.all([wait(hostAt).then(() => host.pair(true)), wait(guestAt).then(() => guest.pair(false))]),
    );
    linked(pair, host.id, guest.id);
    expect(Date.now() - start - Math.max(hostAt, guestAt)).toBeLessThan(11000);
    if (hostAt > guestAt) expect(room.said.filter((s) => s.who === 'host')).toHaveLength(1);
    expect(phones.some((p) => p.open)).toBe(false);
  });
  it.each([
    ['0.10.0 host, new guest', true],
    ['new host, 0.10.0 guest', false],
  ])('still pairs with a phone that was never updated: %s', async (_name, oldHost) => {
    for (const [seed, hosts] of [
      [1, undefined],
      [2, ['192.168.1.4', 'fd3a:e043:8dbb:3d69:f204:c880:5973:4534', '2a02:8109:9c40:1234:5678:9abc:def0:1234']],
    ] as const) {
      const { phones } = friends(['host', 'guest'], { seed }, hosts && [...hosts]);
      const [host, guest] = phones;
      host.older = true;
      guest.newer = false;
      const pair = await pass(
        Promise.all(oldHost ? [host.pairOld(true), guest.pair(false)] : [host.pair(true), guest.pairOld(false)]),
      );
      linked(pair, host.id, guest.id);
    }
  });
  it.each([true, false])('gets through to an older phone when one message in seven is lost (old host %s)', async (old) => {
    for (let seed = 1; seed <= 6; seed++) {
      const { phones } = friends(['host', 'guest'], { seed, loss: 0.14 });
      const [host, guest] = phones;
      host.older = true;
      linked(
        await pass(
          Promise.all(old ? [host.pairOld(true, 9), guest.pair(false)] : [host.pair(true), guest.pairOld(false, 9)]),
        ),
        host.id,
        guest.id,
      );
    }
  });
  it.each([0, 2000])('links two updated phones that only met on 0.10.0 (host starts after %i ms)', async (hostAt) => {
    for (let seed = 1; seed <= 6; seed++) {
      const { phones } = friends(['host', 'guest'], { seed });
      const [host, guest] = phones;
      host.older = true;
      guest.newer = false;
      const start = Date.now();
      const later = new Promise((r) => setTimeout(r, hostAt)).then(() => host.pair(true));
      linked(await pass(Promise.all([later, guest.pair(false)])), host.id, guest.id);
      expect(Date.now() - start - hostAt).toBeLessThan(12000);
    }
  });
  it('sorts itself out when two guests answer the same call', async () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { phones } = friends(['host', 'one', 'two'], { seed });
      const [host, one, two] = phones;
      const first = one.pair(false),
        second = two.pair(false);
      const peer = await pass(host.pair(true));
      const who = [one, two].find((p) => p.id === peer.other!.owner)!;
      expect(who).toBeDefined();
      // The other one stays on its screen and is next.
      const next = await pass(host.pair(true));
      expect(next.other!.owner).toBe(who === one ? two.id : one.id);
      await pass(Promise.all([first, second]));
    }
  });
});

describe('finding a lost phone', () => {
  const both = (host: ReturnType<typeof friends>['phones'][0], ...guests: ReturnType<typeof friends>['phones']) =>
    Promise.all([
      host.recover(true, guests.map((g) => g.id)),
      ...guests.map((g) => g.recover(false, [host.id])),
    ]);

  it('links again without a tap and closes the microphone', async () => {
    const { phones, net } = friends(['host', 'guest']);
    const [host, guest] = phones;
    const start = Date.now();
    await pass(both(host, guest));
    expect(Date.now() - start).toBeLessThan(4000);
    expect(host.found).toEqual([guest.id]);
    expect(guest.found).toEqual([host.id]);
    expect(phones.some((p) => p.open)).toBe(false);
    expect(host.steps.at(-1)).toMatchObject({ phase: 'joining', phone: guest.id, attempt: 1 });
    expect(guest.steps.map((s) => s.phase)).toContain('joining');
    // Both linked peers stay open for the lobby.
    expect(net.peers.filter((p) => !p.stopped)).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });
  // Both sides notice a lost link at about the same time, so they often start together.
  it.each([
    [1, 0, 4, 4],
    [2, 0, 7, 7],
    [3, 0, 10, 10],
    [1, 4000, 7, 12],
    [2, 4000, 11, 15],
    [3, 4000, 13, 18],
  ])(
    'brings back %i phones, all starting within %i ms, in 19 of 20 cases within %i s and always within %i s',
    async (guests, spread, usual, worst) => {
      const times = await pass(
        Promise.all(
          Array.from({ length: 120 }, async (_, i) => {
            const { phones, room } = friends(['host', 'a', 'b', 'c'].slice(0, guests + 1), { seed: 1000 + i });
            const [host, ...others] = phones;
            const starts = phones.map(() => room.random() * spread);
            const begun = Date.now() + Math.max(...starts);
            await Promise.all(
              phones.map(async (p, k) => {
                await new Promise((r) => setTimeout(r, starts[k]));
                await p.recover(p === host, p === host ? others.map((g) => g.id) : [host.id]);
              }),
            );
            expect(host.found).toHaveLength(guests);
            return (Date.now() - begun) / 1000;
          }),
        ),
      );
      times.sort((a, b) => a - b);
      expect(times[Math.floor(times.length * 0.95)]).toBeLessThan(usual);
      expect(times.at(-1)).toBeLessThan(worst);
    },
    30000,
  );
  it('finds a phone that comes back much later as soon as it is there', async () => {
    const { phones } = friends(['host', 'guest']);
    const [host, guest] = phones;
    const searching = host.recover(true, [guest.id]);
    await vi.advanceTimersByTimeAsync(97000);
    const back = Date.now();
    await pass(Promise.all([searching, guest.recover(false, [host.id])]));
    expect(Date.now() - back).toBeLessThan(7000);
  });
  it('finds a host that comes back much later', async () => {
    const { phones } = friends(['host', 'guest']);
    const [host, guest] = phones;
    const searching = guest.recover(false, [host.id]);
    await vi.advanceTimersByTimeAsync(97000);
    const back = Date.now();
    await pass(Promise.all([searching, host.recover(true, [guest.id])]));
    expect(Date.now() - back).toBeLessThan(6000);
  });
  it('brings three phones back to one host, also when messages get lost', async () => {
    for (const [seed, loss] of [
      [1, 0],
      [2, 0],
      [3, 0.2],
      [4, 0.2],
      [5, 0.35],
    ]) {
      const { phones } = friends(['host', 'a', 'b', 'c'], { seed, loss });
      const [host, ...guests] = phones;
      const start = Date.now();
      await pass(both(host, ...guests));
      expect([...host.found].sort()).toEqual(guests.map((g) => g.id).sort());
      for (const g of guests) expect(g.found).toEqual([host.id]);
      if (!loss) expect(Date.now() - start).toBeLessThan(20000);
      expect(host.said.length).toBeLessThan(30);
    }
  });
  it('stays silent towards a stranger, a forgotten phone and a call for someone else', async () => {
    const { phones, room } = friends(['host', 'guest', 'bystander', 'forgotten', 'stranger']);
    const [host, guest, bystander, forgotten, stranger] = phones;
    forgotten.known.delete(host.id);
    host.known.delete(forgotten.id);
    stranger.known.clear();
    for (const p of phones) p.known.delete(stranger.id);
    // All of them have their microphones open. Only the one that is called may answer.
    const life = new AbortController();
    const others = [
      bystander.recover(false, [idOf('its own host'), forgotten.id], life.signal),
      forgotten.recover(false, [host.id], life.signal),
      stranger.recover(false, [host.id], life.signal),
    ];
    await pass(both(host, guest));
    expect(host.found).toEqual([guest.id]);
    expect(forgotten.said).toHaveLength(0);
    expect(stranger.said).toHaveLength(0);
    expect(room.said.filter((s) => s.who === 'bystander' && kindOf(s.frame) === Kind.answer)).toHaveLength(0);
    life.abort();
    await pass(Promise.all(others));
    expect([bystander, forgotten, stranger].flatMap((p) => p.found)).toEqual([]);
  });
  it('does not link a phone that is forgotten while its link opens', async () => {
    const { phones, net } = friends(['host', 'guest']);
    const [host, guest] = phones;
    net.linkMs = 3000;
    const life = new AbortController();
    const work = [host.recover(true, [guest.id], life.signal), guest.recover(false, [host.id], life.signal)];
    while (!host.steps.some((s) => s.phase === 'joining')) await vi.advanceTimersByTimeAsync(100);
    host.known.delete(guest.id);
    await vi.advanceTimersByTimeAsync(8000);
    life.abort();
    await pass(Promise.all(work));
    expect(host.found).toEqual([]);
    expect(guest.found).toEqual([]);
    expect(net.peers.every((p) => p.stopped)).toBe(true);
  });
  it('stops at once in the middle of a message, and starts again when asked', async () => {
    for (const at of [100, 900, 2000, 2600, 3400]) {
      const { phones, net } = friends(['host', 'guest']);
      const [host, guest] = phones;
      net.linkMs = 1000;
      const life = new AbortController();
      const work = [host.recover(true, [guest.id], life.signal), guest.recover(false, [host.id], life.signal)];
      await vi.advanceTimersByTimeAsync(at);
      life.abort();
      await vi.advanceTimersByTimeAsync(5);
      expect(phones.some((p) => p.open)).toBe(false);
      await pass(Promise.all(work), 1000);
      expect(net.peers.every((p) => p.stopped)).toBe(true);
      expect(phones.flatMap((p) => p.found)).toEqual([]);
      await pass(both(host, guest));
      expect(guest.found).toEqual([host.id]);
    }
  });
  it('ends when the page is hidden and does nothing while it is', async () => {
    const { phones } = friends(['host', 'guest']);
    const [host, guest] = phones;
    const work = host.recover(true, [guest.id]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(host.open).toBe(true);
    page.hidden = true;
    page.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(5);
    expect(host.open).toBe(false);
    await pass(work, 1000);
    await pass(host.recover(true, [guest.id]), 1000);
    expect(host.opened).toBe(1);
    page.hidden = false;
    await pass(both(host, guest));
    expect(host.found).toEqual([guest.id]);
  });
  it('leaves a link alone that came back by itself', async () => {
    const { phones, net } = friends(['host', 'guest']);
    const [host, guest] = phones;
    net.linkMs = 1500;
    const work = both(host, guest);
    while (!host.steps.some((s) => s.phase === 'joining')) await vi.advanceTimersByTimeAsync(50);
    host.lost = guest.lost = [];
    await pass(work, 1000);
    expect(phones.flatMap((p) => p.found)).toEqual([]);
    expect(net.peers.every((p) => p.stopped)).toBe(true);
    expect(phones.some((p) => p.open)).toBe(false);
  });
  it.each([false, true])('gives up after a bounded number of tries with longer and longer rests (clatter %s)', async (din) => {
    for (const isHost of [true, false]) {
      const { phones } = friends(['host', 'guest'], { din });
      const [host] = phones;
      const start = Date.now();
      await pass(host.recover(isHost, [phones[1].id]));
      const last = host.steps.at(-1)!;
      expect(last.phase).toBe('failed');
      expect(last.problem).toMatch(/No answer by sound/);
      if (din) expect(host.said.length).toBeLessThanOrEqual(2 * last.attempts);
      else {
        expect(host.said.length).toBe(last.attempts);
        const rests = host.said.slice(1).map((s, i) => s.at - host.said[i].at);
        expect(rests.at(-1)).toBeGreaterThan(5 * rests[0]);
      }
      expect(Date.now() - start).toBeGreaterThan(180000);
      expect(Date.now() - start).toBeLessThan(din ? 400000 : 330000);
      expect(host.open).toBe(false);
    }
  });
  it('says so when sound works and the Wi-Fi does not', async () => {
    const { phones, net } = friends(['host', 'guest']);
    const [host, guest] = phones;
    net.up = false;
    await pass(both(host, guest));
    expect(host.steps.at(-1)!.problem).toMatch(/no Wi-Fi link/);
    expect(guest.steps.at(-1)!.problem).toMatch(/no Wi-Fi link/);
    expect(net.peers.every((p) => p.stopped)).toBe(true);
  });
  it('only listens for a phone that went to another app, and calls it when it is back', async () => {
    const { phones } = friends(['host', 'guest', 'other']);
    const [host, guest, other] = phones;
    let away = true;
    host.away = (id) => id === guest.id && away;
    const searching = host.recover(true, [guest.id]);
    await vi.advanceTimersByTimeAsync(400000);
    expect(host.said).toHaveLength(0);
    expect(host.open).toBe(true);
    expect(host.steps.at(-1)).toMatchObject({ phase: 'listening', phone: guest.id, attempt: 1 });
    const back = Date.now();
    await pass(Promise.all([searching, guest.recover(false, [host.id])]));
    expect(Date.now() - back).toBeLessThan(6000);
    expect(host.found).toEqual([guest.id]);

    // Another phone may be lost for other reasons in the meantime.
    host.found.length = host.steps.length = 0;
    guest.lost = [];
    await pass(Promise.all([host.recover(true, [guest.id, other.id]).then(() => {}), (async () => {
      await other.recover(false, [host.id]);
      expect(host.found).toEqual([other.id]);
      const calls = host.said.length;
      await new Promise((r) => setTimeout(r, 60000));
      expect(host.said).toHaveLength(calls);
      // It never said that it is back, but its page is awake again.
      away = false;
      await guest.recover(false, [host.id]);
    })()]));
    expect(host.found).toEqual([other.id, guest.id]);
  });
  it('only listens for a host that went to another app, and answers its call', async () => {
    const { phones } = friends(['host', 'guest']);
    const [host, guest] = phones;
    let away = true;
    guest.away = () => away;
    const searching = guest.recover(false, [host.id]);
    await vi.advanceTimersByTimeAsync(400000);
    expect(guest.said).toHaveLength(0);
    expect(guest.open).toBe(true);
    expect(guest.steps.at(-1)).toMatchObject({ phase: 'listening', phone: host.id, attempt: 1 });
    // The host calls by itself on return. The guest only has to answer.
    const back = Date.now();
    await pass(Promise.all([searching, host.recover(true, [guest.id])]));
    expect(Date.now() - back).toBeLessThan(5000);
    expect(guest.said.map((s) => kindOf(s.frame))).toEqual([Kind.answer]);

    // When it only says that it is back, the guest speaks up as usual.
    guest.found.length = guest.steps.length = 0;
    const life = new AbortController();
    const again = guest.recover(false, [host.id], life.signal);
    await vi.advanceTimersByTimeAsync(30000);
    expect(guest.said).toHaveLength(1);
    away = false;
    await vi.advanceTimersByTimeAsync(2000);
    expect(guest.said.map((s) => kindOf(s.frame))).toEqual([Kind.answer, Kind.here]);
    expect(guest.steps.at(-1)).toMatchObject({ attempt: 1 });
    life.abort();
    await pass(again, 1000);
  });
  it.each([true, false])(
    'does not keep the microphone open for ever for a phone in another app (host %s)',
    async (isHost) => {
      const { phones } = friends(['one', 'two']);
      const [one, two] = phones;
      one.away = () => true;
      const start = Date.now();
      await pass(one.recover(isHost, [two.id]));
      expect(one.steps.at(-1)!.phase).toBe('failed');
      expect(Date.now() - start).toBeGreaterThan(590000);
      expect(Date.now() - start).toBeLessThan(620000);
      expect(one.said).toHaveLength(0);
      expect(one.open).toBe(false);
    },
  );
  it('waits for a tap, keeps out of the way of other sound and reports a refused microphone', async () => {
    const { phones } = friends(['host', 'guest']);
    const [host, guest] = phones;
    host.set('tap');
    const work = both(host, guest);
    await vi.advanceTimersByTimeAsync(3000);
    expect(host.steps.at(-1)!.phase).toBe('tap');
    expect(host.opened).toBe(0);
    host.set('ready');
    await vi.advanceTimersByTimeAsync(700);
    expect(host.open).toBe(true);
    host.set('busy');
    await vi.advanceTimersByTimeAsync(5);
    expect(host.open).toBe(false);
    await vi.advanceTimersByTimeAsync(3000);
    expect(host.steps.at(-1)!.phase).toBe('waiting');
    expect(host.opened).toBe(1);
    host.set('ready');
    await pass(work);
    expect(host.found).toEqual([guest.id]);

    host.set('blocked');
    await pass(host.recover(true, [guest.id]), 1000);
    expect(host.steps.at(-1)).toMatchObject({ phase: 'failed', problem: expect.stringMatching(/blocked/) });
    expect(host.opened).toBe(2);
  });
  it('ends when the player takes the permission back', async () => {
    const { phones } = friends(['host', 'guest']);
    const work = phones[0].recover(true, [phones[1].id]);
    await vi.advanceTimersByTimeAsync(5000);
    phones[0].set('off');
    await pass(work, 2000);
    expect(phones[0].open).toBe(false);
  });
});

describe('with the real modem', () => {
  it.each([
    ['a quiet room', { snrDb: 12 }],
    ['noise as loud as twice the signal', { snrDb: -6 }],
    ['a hard room with echo', { snrDb: 0, walls: true }],
  ])('two phones find each other again in %s, hearing their own loud signal', async (_name, real) => {
    const { phones } = friends(['host', 'guest'], { seed: 3, real });
    const [host, guest] = phones;
    const start = Date.now();
    await pass(Promise.all([host.recover(true, [guest.id]), guest.recover(false, [host.id])]));
    expect(host.found).toEqual([guest.id]);
    expect(guest.found).toEqual([host.id]);
    expect(Date.now() - start).toBeLessThan(20000);
  }, 60000);
  it('an older phone and a new one pair in a noisy room', async () => {
    const { phones } = friends(['host', 'guest'], { seed: 5, real: { snrDb: -3 } });
    const [host, guest] = phones;
    const pair = await pass(Promise.all([host.pairOld(true, 4), guest.pair(false)]));
    expect(pair[0].other!.owner).toBe(guest.id);
  }, 60000);
});

it('pairs and reconnects with real OFDM waveforms and the existing verified short exchange', async () => {
  const { phones: [host, guest], room } = friends(['host', 'guest'], { seed: 3, real: { snrDb: 0 } });
  host.speaker.preferOfdm = id => id === guest.id;
  guest.speaker.preferOfdm = id => id === host.id;
  const pair = await pass(Promise.all([host.pair(true), guest.pair(false)]), 40000);
  expect(pair[0].other?.owner).toBe(guest.id);
  expect(room.said.filter(s => s.mode === 'ofdm').map(s => kindOf(s.frame))).toContain(Kind.open);
  expect(guest.said.some(s => s.mode === 'ofdm' && kindOf(s.frame) === Kind.answer)).toBe(true);
  room.said.length = 0;
  await pass(Promise.all([host.recover(true, [guest.id]), guest.recover(false, [host.id])]), 40000);
  expect(host.found).toEqual([guest.id]);
  expect(guest.found).toEqual([host.id]);
  expect(host.said[0].mode).toBe('ofdm');
  expect(host.open || guest.open).toBe(false);
}, 60000);

it('automatically retries a stale OFDM capability on PSK and an older guest can answer', async () => {
  const { phones: [host, guest] } = friends(['host', 'guest'], {
    seed: 3, hears: from => from.room.said.at(-1)?.mode !== 'ofdm',
  });
  host.speaker.preferOfdm = () => true;
  guest.newer = false;
  const pair = await pass(Promise.all([host.pair(true), guest.pair(false)]), 30000);
  expect(pair[0].other?.owner).toBe(guest.id);
  expect(host.said.map(s => s.mode)).toEqual(['ofdm', 'qpsk-600']);
  expect(guest.said.every(s => s.mode !== 'ofdm')).toBe(true);
});
