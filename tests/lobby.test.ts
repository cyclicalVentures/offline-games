import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MatchPort, frame, gameFrame, unpack, updateFrame } from '../src/lobby/session';
import { newest } from '../src/lobby/updates';
import type { PeerSession } from '../src/transport/wifi/peer';
import type { PairOptions } from '../src/transport/wifi/identity';
import { canAdvance } from '../src/pwa/version.js';

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function pair() {
  type Message = Parameters<MatchPort['control']>[0];
  const roots = ['a', 'b'].map(
    (id) =>
      ({
        identity: { id },
        channel: { readyState: 'open', send: vi.fn() },
        stage: 'linked',
        stopped: false,
      }) as unknown as PeerSession,
  );
  const messages: { i: number; m: Message }[] = [];
  const ports = roots.map((root, i) => new MatchPort(root, (m) => messages.push({ i, m })));
  const signal = new AbortController();
  function flush(drop?: (i: number, m: Message) => boolean) {
    while (messages.length) {
      const { i, m } = messages.shift()!;
      if (!drop?.(i, m)) ports[1 - i].control(m);
    }
  }
  const options: PairOptions[] = roots.map((_, i) => ({
    local: { name: 'Test', client: String(i), game: 'A', match: 'save1', revision: 7 },
    check: vi.fn(),
  }));
  function open() {
    return ports.map((p, i) => p.open(i === 0, options[i], signal.signal));
  }
  return { ports, roots, messages, signal, options, open, flush };
}
it('recovers the final admission ack lost on promotion and keeps the authenticated phone ID', async () => {
  const { ports, roots, flush, open } = pair();
  const pending = open();
  flush((i, m) => i === 0 && m.type === 'accept');
  const a = await pending[0];
  ports[0].refresh(true);
  ports[1].refresh(true);
  vi.advanceTimersByTime(1250);
  flush();
  const b = await pending[1];
  expect(a.identity?.id).toBe(roots[0].identity!.id);
  expect(b.identity?.id).toBe(roots[1].identity!.id);
  expect(vi.getTimerCount()).toBe(0);
  b.close();
  flush();
  expect(a.stopped).toBe(true);
  expect(roots.every((r) => !r.stopped)).toBe(true);
});
it('isolates stale frames, close and replay from another save on the same lobby', async () => {
  const { ports, roots, messages, options, open, flush } = pair();
  const old = open();
  flush();
  const [a, b] = await Promise.all(old);
  const first = ports[0].route!;
  a.close();
  const stale = messages[0].m;
  flush();
  expect(b.stopped).toBe(true);
  for (const o of options) o.local.match = 'save2';
  const fresh = open();
  flush();
  const [next, target] = await Promise.all(fresh);
  const got = vi.fn();
  target.channel!.addEventListener('message', got);
  ports[1].control(stale);
  ports[1].data(stale.to!, new ArrayBuffer(1));
  expect(got).not.toHaveBeenCalled();
  expect(ports[0].route).not.toEqual(first);
  expect(target.stopped).toBe(false);
  next.channel!.send(Uint8Array.of(7));
  const sent = vi.mocked(roots[0].channel!.send).mock.calls[0][0] as unknown as Uint8Array<ArrayBuffer>;
  const packet = unpack(sent.buffer)!;
  expect(packet.kind).toBe(gameFrame);
  ports[1].data(packet.to, packet.body);
  expect(got).toHaveBeenCalledOnce();
  expect(new Uint8Array(got.mock.calls[0][0].data)).toEqual(Uint8Array.of(7));
});
it('does not send a seat claim across titles or leave a pairing request open after exit', async () => {
  const { options, signal, open, flush, ports } = pair();
  options[0].local.game = 'B';
  const pending = open();
  flush((_, m) => {
    expect(m.type).toBe('invite');
    expect(m.claim).toBeUndefined();
    return false;
  });
  signal.abort();
  await Promise.all(pending.map((p) => expect(p).rejects.toThrow(/cancelled/)));
  expect(ports.every((p) => !p.busy)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});
it('runs seat admission on a lobby connection and never accepts a claimed key', async () => {
  const { options, open, flush, ports } = pair();
  options[0].check = (phone) => {
    expect(phone.id).toBe('a');
    throw Error('wrong save');
  };
  const pending = open();
  flush((_, m) => {
    if (m.claim) Object.assign(m.claim, { id: 'impostor' });
    return false;
  });
  await expect(pending[0]).rejects.toThrow('wrong save');
  // The other player reads the reason as well.
  await expect(pending[1]).rejects.toThrow('wrong save');
  expect(ports.every((p) => !p.busy)).toBe(true);
});
it('rejects revoked keys even if a claim is already in flight', async () => {
  const { open, flush } = pair();
  const pending = open();
  vi.stubGlobal('localStorage', { getItem: () => '{"revoked":true}' });
  flush();
  for (const p of pending) await expect(p).rejects.toThrow(/forgotten/);
});
it('bounds binary envelopes and separates updater frames', () => {
  const id = crypto.randomUUID();
  expect(unpack(frame(updateFrame, id, Uint8Array.of(1)).buffer)?.kind).toBe(updateFrame);
  expect(unpack(new ArrayBuffer(37))).toBeUndefined();
  expect(unpack(new ArrayBuffer(100))).toBeUndefined();
  expect(() => frame(gameFrame, id, new Uint8Array(16386))).toThrow();
});
const build = (built: number, version: string) => ({ format: 1 as const, version, built, files: [] });
it('elects the latest compatible signed inventory and rejects rollback, collision and incompatible majors', () => {
  const current = build(10, '0.6.1-a');
  const next = build(12, '0.6.2-c');
  const candidates = [
    build(9, '0.8.0-f'),
    build(10, '0.7.0-b'),
    build(13, '0.6.0-z'),
    build(14, current.version),
    build(15, '0.6.1-different'),
    build(15, '1.0.0-a'),
  ];
  for (const c of candidates) expect(canAdvance(current, c)).toBe(false);
  const offers = [...candidates, next, build(11, '0.6.1-b')].map((release) => ({ release, hash: 'abcd' }));
  expect(newest(current, offers).release).toEqual(next);
  expect(newest(current, offers.reverse()).release).toEqual(next);
  expect(newest(next, offers)).toBeUndefined();
});
