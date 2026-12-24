import { expect, it, vi } from 'vitest';
import { PeerSession } from '../src/transport/wifi/peer';
import { Messages, pieces } from '../src/library/table-link';
import { checked } from '../src/library/packages';

it('reassembles a large JSON message with split UTF-8 characters on its own connection', () => {
  const one = new Messages(),
    two = new Messages();
  const large = { type: 'event', data: { from: 'host', payload: { name: 'Mika ⚓'.repeat(24000) } } };
  const parts = pieces(large);
  expect(parts.length).toBeGreaterThan(8);
  expect(one.read('ping')).toBeUndefined();
  expect(one.read(Uint8Array.of(1, 2, 3).buffer)).toBeUndefined();
  for (const part of parts.slice(0, -1)) {
    expect(part.length).toBeLessThan(16384);
    expect(one.read(part.buffer)).toBeUndefined();
  }
  const tiny = { type: 'hello' };
  expect(two.read(pieces(tiny)[0].buffer)).toEqual(tiny);
  expect(one.read(parts.at(-1)!.buffer)).toEqual(large);
  expect(one.read(pieces(tiny)[0].buffer)).toEqual(tiny);
  expect(() => pieces('x'.repeat(2 * 1024 * 1024))).toThrow();
});
it('only starts a browser package with the expected length limit and digest', async () => {
  const file = {
    name: 'test',
    sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    maxBytes: 3,
  };
  const bytes = (s: string) => new TextEncoder().encode(s).buffer;
  expect(await checked(bytes('abc'), file)).toEqual(bytes('abc'));
  await expect(checked(bytes('abd'), file)).rejects.toThrow('changed');
  await expect(checked(bytes('abcd'), file)).rejects.toThrow('changed');
});

it('offers a new scan after a local-name timeout without opening the camera automatically', async () => {
  const getUserMedia = vi.fn();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.useFakeTimers();
  class Unresolved extends EventTarget {
    iceGatheringState = 'complete';
    localDescription = { type: 'offer', sdp: 'v=0\r\na=candidate:0 1 udp 1 phone.local 9 typ host\r\n' };
    createOffer() {
      return this.localDescription;
    }
    createDataChannel() {
      return { readyState: 'connecting', close() {} };
    }
    setLocalDescription() {}
    setRemoteDescription() {}
    close() {}
  }
  vi.stubGlobal('RTCPeerConnection', Unresolved);
  try {
    const peer = new PeerSession(
      'host',
      null,
      () => {},
      () => {},
    );
    await peer.start();
    expect(peer.stage).toBe('offer');
    await peer.acceptAnswer({ id: peer.id, description: { type: 'answer' } });
    expect(peer.stage).toBe('connecting');
    vi.advanceTimersByTime(36000);
    expect(peer.stage).toBe('failed');
    expect(peer.needCamera).toBe(true);
    expect(peer.problem).toContain('scan your new code');
    expect(getUserMedia).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
