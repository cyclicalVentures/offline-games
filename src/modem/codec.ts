/**
 * Bit-level coding: CRCs, K=7 r=1/2 convolutional code + soft Viterbi,
 * block interleaver, PN whitening, preamble m-sequence, QPSK mapping.
 */
import { CONV_TAIL, PREAMBLE_LEN } from './params';

export function crc8(data: ArrayLike<number>): number {
  let c = 0;
  for (let n = 0; n < data.length; n++) {
    c ^= data[n] & 0xff;
    for (let i = 0; i < 8; i++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff;
  }
  return c;
}

export function crc16(data: ArrayLike<number>): number {
  let c = 0xffff;
  for (let n = 0; n < data.length; n++) {
    c ^= (data[n] & 0xff) << 8;
    for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}

export function bytesToBits(bytes: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(bytes.length * 8);
  for (let i = 0; i < bytes.length; i++) for (let j = 0; j < 8; j++) out[i * 8 + j] = (bytes[i] >> (7 - j)) & 1;
  return out;
}

export function bitsToBytes(bits: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i * 8 + j] & 1);
    out[i] = b;
  }
  return out;
}

// ---- Convolutional code K=7, generators 171/133 (octal) ----
const G0 = 0o171;
const G1 = 0o133;
function parity7(x: number): number {
  x ^= x >> 4;
  x ^= x >> 2;
  x ^= x >> 1;
  return x & 1;
}
/** OUT[reg] = (o0 << 1) | o1 for 7-bit register (newest bit = LSB). */
const OUT = new Uint8Array(128);
for (let r = 0; r < 128; r++) OUT[r] = (parity7(r & G0) << 1) | parity7(r & G1);

/** Encode bits, appending CONV_TAIL zero bits. Output length = 2*(n+6). */
export function convEncode(bits: ArrayLike<number>): Uint8Array {
  const n = bits.length + CONV_TAIL;
  const out = new Uint8Array(n * 2);
  let reg = 0;
  for (let i = 0; i < n; i++) {
    const u = i < bits.length ? bits[i] & 1 : 0;
    reg = ((reg << 1) | u) & 0x7f;
    const o = OUT[reg];
    out[2 * i] = o >> 1;
    out[2 * i + 1] = o & 1;
  }
  return out;
}

/**
 * Soft-decision Viterbi decoder. llr[i] > 0 means coded bit i is more likely 0.
 * llr.length must be 2*(nInfo+6). Returns nInfo decoded bits.
 */
export function viterbiDecode(llr: ArrayLike<number>, nInfo: number): Uint8Array {
  const steps = nInfo + CONV_TAIL;
  let pm = new Float64Array(64).fill(-1e30);
  let npm = new Float64Array(64);
  pm[0] = 0;
  const dec = new Uint8Array(steps * 64);
  const bm = new Float64Array(4);
  for (let t = 0; t < steps; t++) {
    const L0 = llr[2 * t];
    const L1 = llr[2 * t + 1];
    bm[0] = L0 + L1;
    bm[1] = L0 - L1;
    bm[2] = -L0 + L1;
    bm[3] = -L0 - L1;
    const tail = t >= nInfo;
    let best = -1e30;
    for (let ns = 0; ns < 64; ns++) {
      if (tail && ns & 1) {
        npm[ns] = -1e30;
        continue;
      }
      const m0 = pm[ns >> 1] + bm[OUT[ns]];
      const m1 = pm[(ns >> 1) | 32] + bm[OUT[64 | ns]];
      if (m1 > m0) {
        npm[ns] = m1;
        dec[t * 64 + ns] = 1;
      } else {
        npm[ns] = m0;
      }
      if (npm[ns] > best) best = npm[ns];
    }
    // normalise to keep numbers bounded
    for (let s = 0; s < 64; s++) npm[s] -= best;
    const tmp = pm;
    pm = npm;
    npm = tmp;
  }
  const bits = new Uint8Array(steps);
  let s = 0;
  for (let t = steps - 1; t >= 0; t--) {
    bits[t] = s & 1;
    const b = dec[t * 64 + s];
    s = (s >> 1) | (b << 5);
  }
  return bits.subarray(0, nInfo);
}

// ---- Block interleaver ----
const INTERLEAVE_COLS = 24;
/** order[j] = index of the source coded bit that is transmitted at position j. */
export function interleaveOrder(n: number, cols = INTERLEAVE_COLS): Uint32Array {
  const rows = Math.ceil(n / cols);
  const out = new Uint32Array(n);
  let j = 0;
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows; r++) {
      const i = r * cols + c;
      if (i < n) out[j++] = i;
    }
  return out;
}

// ---- PN9 whitening (x^9 + x^5 + 1) ----
export function pnSequence(n: number, offset = 0): Uint8Array {
  const out = new Uint8Array(n);
  let s = 0x1ff;
  for (let i = 0; i < offset + n; i++) {
    const bit = ((s >> 8) ^ (s >> 4)) & 1;
    s = ((s << 1) | bit) & 0x1ff;
    if (i >= offset) out[i - offset] = bit;
  }
  return out;
}

// ---- Preamble: length-63 m-sequence as +/-1 ----
export const PREAMBLE: Int8Array = (() => {
  const out = new Int8Array(PREAMBLE_LEN);
  let s = 1;
  for (let i = 0; i < PREAMBLE_LEN; i++) {
    const bit = ((s >> 5) ^ (s >> 4)) & 1;
    s = ((s << 1) | bit) & 63;
    out[i] = bit ? -1 : 1;
  }
  return out;
})();

export const INV_SQRT2 = Math.SQRT1_2;

/** Gray QPSK: (b0,b1) -> ((1-2b0) + j(1-2b1))/sqrt2. Returns interleaved [re,im,...]. */
export function mapQpsk(bits: ArrayLike<number>): Float32Array {
  const n = bits.length >> 1;
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    out[2 * i] = (1 - 2 * (bits[2 * i] & 1)) * INV_SQRT2;
    out[2 * i + 1] = (1 - 2 * (bits[2 * i + 1] & 1)) * INV_SQRT2;
  }
  return out;
}
