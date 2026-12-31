import { bytesToBits, crc8, crc16, pnSequence } from './codec';
import { encodeRs } from './ofdm-rs';
import {
  assertCarrierFits, formatTag, MAX_PAYLOAD, OFDM_TRAINING, payloadSymbols, RS_BITS,
  type ModemParams, type PayloadCoding,
} from './params';
import { lowpassTap } from './pulse';

export const BASEBAND = 4800, N = 48, CP = 16, BLOCK = N + CP;
export const TONES = [-7, -6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6, 7];
// The six measured training blocks, low frequency first. The last two repeat.
const training = [0x3ca2, 0x0403, 0x2c0d, 0x08f4, 0x3017, 0x3017];
export const trainingSign = (block: number, k: number) => 1 - 2 * ((training[block] >> (13 - k)) & 1);

// Pruned 48-point transform. Only the 14 active bins are needed in either direction.
const angles = Array.from({ length: N * 14 }, (_, i) => 2 * Math.PI * Math.floor(i / 14) * TONES[i % 14] / N);
export const cosine = Float32Array.from(angles, Math.cos);
export const sine = Float32Array.from(angles, Math.sin);
function synthesize(out: Float32Array, block: number, signs: Int8Array) {
  const start = 2 * BLOCK * block;
  for (let n = 0; n < N; n++) {
    let re = 0, im = 0;
    for (let k = 0; k < 14; k++) {
      re += signs[k] * cosine[n * 14 + k];
      im += signs[k] * sine[n * 14 + k];
    }
    out[start + 2 * (CP + n)] = re / Math.sqrt(14);
    out[start + 2 * (CP + n) + 1] = im / Math.sqrt(14);
  }
  out.copyWithin(start, start + 2 * N, start + 2 * BLOCK);
}

export const preamble = new Float32Array(2 * OFDM_TRAINING * BLOCK);
for (let b = 0; b < OFDM_TRAINING; b++)
  synthesize(preamble, b, Int8Array.from(TONES, (_, k) => trainingSign(b, k)));

export const whitening = pnSequence(payloadSymbols(MAX_PAYLOAD, 'ofdm') / 7 * RS_BITS);

export function ofdmBits(payload: Uint8Array, coding: PayloadCoding) {
  const len = payload.length;
  if (len > MAX_PAYLOAD) throw new RangeError('Payload exceeds the transport MTU.');
  const tag = formatTag('ofdm', coding);
  const crc = crc16(payload);
  const bits = whitening.slice(0, payloadSymbols(len, 'ofdm') / 7 * RS_BITS);
  const input = bytesToBits([len, tag, crc8([len, tag]), ...payload, crc >> 8, crc & 255]);
  for (let i = 0; i < input.length; i++) bits[i] ^= input[i];
  return bits;
}

// Interpolate the complex envelope before mixing. 160 phases include all
// fractional offsets at 44.1 and 48 kHz, without per-sample filter design.
const phases = 160, taps = 20;
const filter = Float32Array.from({ length: phases * taps }, (_, i) =>
  lowpassTap(Math.floor(i / taps) / phases + taps / 2 - 1 - i % taps, 0.5, taps / 2));

export function ofdmPassband(bits: Uint8Array, rate: number, p: ModemParams) {
  assertCarrierFits(rate, p, 800);
  const blocks = OFDM_TRAINING + bits.length / RS_BITS * 7;
  const bb = new Float32Array(2 * (blocks * BLOCK + taps));
  bb.set(preamble);
  const signs = new Int8Array(14).fill(1); // Pilots at -7 and +7 always transmit +1.
  let block = OFDM_TRAINING;
  for (let at = 0; at < bits.length; at += RS_BITS) {
    const word = encodeRs(bits, at);
    for (let bit = 6; bit >= 0; bit--) {
      for (let k = 0; k < 12; k++) signs[k + 1] = 1 - 2 * ((word[k] >> bit) & 1);
      synthesize(bb, block++, signs);
    }
  }
  const wave = new Float32Array(Math.round(blocks * BLOCK * rate / BASEBAND));
  const step = 2 * Math.PI * p.carrierHz / rate;
  for (let i = 0; i < wave.length; i++) {
    const phase = Math.round(i * BASEBAND * phases / rate);
    const base = Math.floor(phase / phases) - taps / 2 + 1;
    const offset = (phase % phases) * taps;
    let re = 0, im = 0;
    for (let j = Math.max(0, -base); j < taps; j++) {
      const h = filter[offset + j];
      re += bb[2 * (base + j)] * h;
      im += bb[2 * (base + j) + 1] * h;
    }
    wave[i] = re * Math.cos(step * i) - im * Math.sin(step * i);
  }
  return wave;
}

/** Limit this real packet only. Keep clipping products in the transmitted PCM. */
export function modulateOfdm(payload: Uint8Array, rate: number, p: ModemParams, coding: PayloadCoding) {
  const wave = ofdmPassband(ofdmBits(payload, coding), rate, p);
  const sorted = wave.map(Math.abs).sort();
  const threshold = sorted[Math.floor(0.8 * sorted.length)];
  const gain = p.peak / threshold;
  for (let n = 0; n < wave.length; n++)
    wave[n] = Math.max(-p.peak, Math.min(p.peak, wave[n] * gain));
  return wave;
}
