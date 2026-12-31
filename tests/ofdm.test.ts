import { expect, it } from 'vitest';
import type { FrameResult } from '../src/modem/demodulator';
import { modulate } from '../src/modem/modulator';
import { ofdmBits, ofdmPassband } from '../src/modem/ofdm';
import { decodeRs, encodeRs } from '../src/modem/ofdm-rs';
import { DEFAULT_PARAMS as params, frameDurationSec, type WireMode } from '../src/modem/params';
import { RateReceiver } from '../src/modem/rate-receiver';
import { loadPayloadCodec } from '../src/transport/payload-codec';
import { fragments, offer, parseFragment } from '../src/transport/wifi/acoustic-message';
import { toBase32 } from '../src/transport/wifi/signaling';
import { concat, gauss, multipath, resample, rms, rng } from './channel';

const data = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 79 + 23) & 255);
function stream(rate: number) {
  const rx = new RateReceiver(rate, params);
  const frames: FrameResult[] = [];
  rx.onFrame = f => frames.push(f);
  const random = rng(301);
  const push = (x: Float32Array) => {
    for (let i = 0; i < x.length;) rx.push(x.subarray(i, i += 1 + Math.floor(random() * 2400)));
  };
  return { rx, push, frames, valid: () => frames.filter(f => f.ok) };
}

it('recovers all 924 six-carrier subsets and handles unreliable hard decisions', () => {
  const bits = Uint8Array.from([0, 1, 2, 3, 4, 5].flatMap(v => [6, 5, 4, 3, 2, 1, 0].map(b => v >> b & 1)));
  const word = encodeRs(bits, 0);
  expect([...word]).toEqual([0, 1, 2, 3, 4, 5, 108, 100, 10, 116, 116, 92]);
  const llr = Float32Array.from({ length: 84 }, (_, i) => 1 - 2 * ((word[i % 12] >> (6 - Math.floor(i / 12))) & 1));
  let n = 0;
  for (let m = 0; m < 4096; m++) {
    if (m.toString(2).replaceAll('0', '').length !== 6) continue;
    expect(decodeRs(llr.map((v, i) => m & (1 << (i % 12)) ? v : 0))).toEqual(word.slice(0, 6));
    n++;
  }
  expect(n).toBe(924);
  llr[1] *= -1;
  llr[4] *= -1;
  expect(decodeRs(llr)).toEqual(word.slice(0, 6));
});

it.each([44100, 48000])('clips only the real OFDM packet and streams adjacent mixed frames at %i Hz', rate => {
  const { push, valid } = stream(rate);
  const messages: [WireMode, number][] = [
    ['ofdm', 0], ['ofdm', 1], ['legacy', 19], ['ofdm', 65], ['qpsk-600', 32], ['ofdm', 255],
  ];
  const waves = messages.map(([mode, len]) => {
    const wave = modulate(data(len), rate, params, mode);
    if (mode === 'ofdm') {
      expect(wave.length / rate).toBeCloseTo(frameDurationSec(len, params, mode), 5);
      const peak = Math.fround(params.peak);
      expect(wave.every(x => Math.abs(x) <= peak)).toBe(true);
      expect(wave.filter(x => Math.abs(x) === peak).length / wave.length).toBeCloseTo(0.2, 3);
      if (len === 65) expect(20 * Math.log10(peak / rms(wave))).toBeCloseTo(3.85, 0);
    }
    return wave;
  });
  push(concat(new Float32Array(1373), ...waves, new Float32Array(4096)));
  expect(valid().map(f => [f.mode, f.payload])).toEqual(messages.map(([mode, len]) => [mode, data(len)]));
}, 30000);

it.each([[44100, 48000, -250], [48000, 44100, 250]])('tracks %i to %i Hz at %i ppm through echo and a loud bin', (tx, rx, ppm) => {
  const { push, valid } = stream(rx);
  const noise = rng(54);
  const wave = modulate(data(255), tx, params, 'ofdm');
  const pcm = resample(multipath(wave, tx, [[.0024, .35], [.007, .24]]), rx / tx * (1 + ppm / 1e6));
  push(concat(new Float32Array(8327), pcm, new Float32Array(8000)).map((x, i) =>
    x + .18 * gauss(noise) + .48 * Math.sin(2 * Math.PI * 18700 * i / rx)));
  expect(valid().map(f => f.payload)).toEqual([data(255)]);
  expect(Math.abs(valid()[0].freqOffsetHz + ppm * 18500 / 1e6)).toBeLessThan(2);
}, 30000);

it('preserves the variable length, compression tag and fragment boundaries up to the MTU', async () => {
  const codec = await loadPayloadCodec();
  const { push, valid } = stream(48000);
  const parts = fragments('DL1-' + toBase32(data(431)), '0123456789abcdef', offer);
  const inputs = [...parts, new Uint8Array(255).fill(0x42), new TextEncoder().encode('Lighthouse captain Station titanium '.repeat(4))];
  for (const bytes of inputs) {
    const packed = codec.pack(bytes);
    push(modulate(packed.bytes, 48000, params, 'ofdm', packed.coding));
  }
  push(new Float32Array(1024));
  const received = valid().map(f => codec.unpack(f.coding, f.payload!));
  expect(received).toEqual(inputs);
  expect(received.slice(0, parts.length).map(parseFragment)).toEqual(parts.map(parseFragment));
  expect(() => modulate(data(256), 48000, params, 'ofdm')).toThrow(/MTU/);
  expect(() => modulate(data(10), 32000, params, 'ofdm')).toThrow(/audio route/);
}, 30000);

it('rejects invalid headers, CRC and padding even with valid RS parity, resets and reacquires after truncation', () => {
  const { push, rx, frames, valid } = stream(48000);
  const random = rng(9981);
  push(Float32Array.from({ length: 96000 }, (_, i) => .1 * gauss(random) + .3 * Math.sin(2 * Math.PI * 18200 * i / 48000)));
  for (const bit of [0, 10, 16, 25, -1]) {
    const bits = ofdmBits(data(18), 'raw');
    bits[bit < 0 ? bits.length - 1 : bit] ^= 1;
    push(ofdmPassband(bits, 48000, params).map(x => .1 * x));
  }
  const wave = modulate(data(255), 48000, params, 'ofdm');
  push(wave.subarray(0, 40000));
  expect(rx.active.receiveState).toBe('payload');
  rx.resetFrame();
  push(wave.subarray(40000));
  expect(valid()).toHaveLength(0);
  expect(frames.filter(f => f.mode === 'ofdm').map(f => f.error)).toEqual(['crc', 'crc']);
  push(wave.subarray(0, 40000));
  push(modulate(data(9), 48000, params, 'ofdm'));
  push(new Float32Array(2400));
  expect(valid().map(f => f.payload)).toEqual([data(9)]);
}, 30000);
