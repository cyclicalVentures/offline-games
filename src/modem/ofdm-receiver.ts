import { bitsToBytes, crc8, crc16 } from './codec';
import type { FrameResult } from './demodulator';
import { BASEBAND, BLOCK, CP, N, TONES, cosine, preamble, sine, trainingSign, whitening } from './ofdm';
import { decodeRs } from './ofdm-rs';
import { MAX_PAYLOAD, OFDM_TRAINING, RS_BITS, ofdmCoding, payloadSymbols, type PayloadCoding } from './params';

const tau = 2 * Math.PI;
const length = OFDM_TRAINING * BLOCK; // eight cycles of a 100 Hz tone
const mask = 2047;
const maxBlocks = payloadSymbols(MAX_PAYLOAD, 'ofdm');
const power = (re: number, im: number) => re * re + im * im;

// Remove components that repeat every 48 samples from each reference.
// A loud, stationary interferer on a bin then contributes zero correlation.
// Only acquisition uses this projection. Data and pilots retain their phase.
function reference(hz: number) {
  const ref = new Float32Array(length * 2);
  let energy = 0;
  for (let n = 0; n < N; n++) {
    let re = 0, im = 0;
    for (let i = n; i < length; i += N) {
      const a = tau * i * hz / BASEBAND, c = Math.cos(a), s = Math.sin(a);
      const x = preamble[2 * i], y = preamble[2 * i + 1];
      re += ref[2 * i] = x * c - y * s;
      im += ref[2 * i + 1] = x * s + y * c;
    }
    for (let i = n; i < length; i += N) {
      const r = ref[2 * i] -= re * N / length;
      const q = ref[2 * i + 1] -= im * N / length;
      if (!(i & 1)) energy += power(r, q);
    }
  }
  return { hz, ref, energy };
}
const spacing = BASEBAND / length / 2;
const refs = [-spacing, 0, spacing].map(reference);

interface Peak { at: number; hz: number; score: number }

/** One bounded frame in progress. Carrier observations are interleaved I,Q. */
class Burst {
  readonly h = new Float64Array(28);
  readonly variance = new Float64Array(14);
  readonly rel = new Float64Array(14);
  readonly data = new Float32Array(maxBlocks * 28);
  readonly bits = new Uint8Array(maxBlocks / 7 * RS_BITS);
  readonly points = new Float32Array(maxBlocks * 24);
  readonly llr = new Float32Array(84);
  len = -1;
  coding: PayloadCoding = 'raw';
  blocks = 7;
  read = 0;
  decoded = 0;
  erased = 0;
  level = 0;
  snrDb = 0;
  slope = 0;
  readonly drift: number;

  constructor(readonly peak: Peak, carrier: number) {
    // Clock error shifts both carrier and symbol timing. Use it to keep the
    // FFT inside the CP. The pilot phase slope tracks residual timing error.
    this.drift = Math.max(-0.0003, Math.min(0.0003, -peak.hz / carrier));
  }

  train(observations: Float32Array) {
    let good = 0, total = 0;
    for (let k = 0; k < 14; k++) {
      let re = 0, im = 0, e = 0;
      for (let b = 0; b < OFDM_TRAINING; b++) {
        const i = b * 28 + k * 2, sign = trainingSign(b, k);
        re += observations[i] * sign;
        im += observations[i + 1] * sign;
        e += power(observations[i], observations[i + 1]);
      }
      this.h[2 * k] = re /= OFDM_TRAINING;
      this.h[2 * k + 1] = im /= OFDM_TRAINING;
      const gain = power(re, im);
      this.variance[k] = Math.max(1e-16, e / OFDM_TRAINING - gain);
      const rel = this.rel[k] = gain / this.variance[k];
      if (rel > 0.75) good++;
      total += Math.min(1000, rel);
      this.level += Math.sqrt(gain);
    }
    this.level /= 14;
    this.snrDb = 10 * Math.log10(Math.max(1e-8, total / 14));
    return good >= 6;
  }

  // Seven-symbol smoothing, with shorter windows at the packet edges.
  private pilot(k: number, b: number) {
    const h = this.h, i = 2 * k;
    let re = 0, im = 0;
    for (let j = Math.max(0, b - 3); j <= Math.min(this.read - 1, b + 3); j++) {
      re += this.data[28 * j + i];
      im += this.data[28 * j + i + 1];
    }
    return Math.atan2(im * h[i] - re * h[i + 1], re * h[i] + im * h[i + 1]);
  }

  decodeGroup() {
    const h = this.h, rel = this.rel;
    for (let n = 0; n < 7; n++) {
      const b = this.decoded + n;
      const left = this.pilot(0, b), right = this.pilot(13, b);
      const delta = right - left - this.slope;
      const slope = this.slope + Math.atan2(Math.sin(delta), Math.cos(delta));
      const both = Math.min(rel[0], rel[13]) >= 1.5;
      if (both) this.slope += 0.2 * (slope - this.slope);
      const w0 = Math.min(30, rel[0]), w1 = Math.min(30, rel[13]);
      const phase = both ? left : Math.atan2(w0 * Math.sin(left) + w1 * Math.sin(right),
        w0 * Math.cos(left) + w1 * Math.cos(right));
      for (let k = 1; k <= 12; k++) {
        const i = b * 28 + k * 2;
        const re = this.data[i] * h[2 * k] + this.data[i + 1] * h[2 * k + 1];
        const im = this.data[i + 1] * h[2 * k] - this.data[i] * h[2 * k + 1];
        const a = phase + (both ? slope * (TONES[k] + 7) / 14 : 0);
        const c = Math.cos(a), s = Math.sin(a);
        const value = re * c + im * s;
        const gain = Math.max(1e-16, power(h[2 * k], h[2 * k + 1]));
        const point = 2 * (b * 12 + k - 1);
        this.points[point] = value / gain;
        this.points[point + 1] = (im * c - re * s) / gain;
        if (rel[k] < 1) this.erased++;
        this.llr[n * 12 + k - 1] = value / Math.max(this.variance[k], gain / 30);
      }
    }
    const word = decodeRs(this.llr);
    let at = this.decoded / 7 * RS_BITS;
    for (const symbol of word) for (let j = 6; j >= 0; j--) {
      this.bits[at] = ((symbol >> j) & 1) ^ whitening[at];
      at++;
    }
    this.decoded += 7;
    if (this.len < 0) {
      const header = bitsToBytes(this.bits.subarray(0, 24));
      const coding = ofdmCoding(header[1]);
      if (!coding || crc8(header.subarray(0, 2)) !== header[2]) return false;
      this.len = header[0];
      this.coding = coding;
      this.blocks = payloadSymbols(this.len, 'ofdm');
    }
    return true;
  }

  result(): FrameResult {
    const end = (this.len + 5) * 8;
    const body = bitsToBytes(this.bits.subarray(24, end));
    const payload = body.subarray(0, this.len);
    const ok = !this.bits.subarray(end, this.blocks / 7 * RS_BITS).some(Boolean)
      && crc16(payload) === ((body[this.len] << 8) | body[this.len + 1]);
    return {
      mode: 'ofdm', baud: 75, coding: this.coding, wireBytes: this.len, payloadLen: this.len,
      ok, ...(ok ? { payload } : { error: 'crc' as const }),
      snrDb: this.snrDb, level: this.level, corr: Math.sqrt(this.peak.score),
      freqOffsetHz: this.peak.hz, timingDriftPpm: this.drift * 1e6, erasedSymbols: this.erased,
      constellation: this.points.slice(0, this.blocks * 24), decodingPasses: 1,
      time: this.peak.at / BASEBAND,
    };
  }
}

/** Streaming branch of the shared 4.8 kHz decimator. No PCM backlog or
 * capture-length search. A fresh valid header can replace a truncated burst. */
export class OfdmReceiver {
  private readonly re = new Float32Array(mask + 1);
  private readonly im = new Float32Array(mask + 1);
  private readonly training = new Float32Array(28 * OFDM_TRAINING);
  private end = 0;
  private scan = length;
  private best?: Peak;
  private header?: Burst;
  private payload?: Burst;

  constructor(private carrier: number, private emit: (frame: FrameResult) => void) {}

  get receiveState(): 'payload' | 'header' | 'search' { return this.payload ? 'payload' : this.header ? 'header' : 'search'; }
  get corrPeak() { return Math.sqrt((this.payload ?? this.header)?.peak.score ?? 0); }

  resetFrame() {
    this.header = this.payload = this.best = undefined;
    this.scan = this.end + length;
  }

  push(re: number, im: number) {
    this.re[this.end & mask] = re;
    this.im[this.end & mask] = im;
    this.end++;
    if (this.end >= this.scan) {
      this.scan += 2;
      this.search(this.end - length);
    }
    if (this.header && this.advance(this.header)) {
      if (this.header.len >= 0) this.payload = this.header;
      this.header = undefined;
    }
    if (this.payload && (this.payload.decoded === this.payload.blocks || this.advance(this.payload))) {
      const frame = this.payload.result();
      this.payload = undefined;
      this.emit(frame);
    }
  }

  private correlate(at: number, ref: Float32Array) {
    let x = 0, y = 0;
    for (let n = 0; n < length; n += 2) {
      const i = (at + n) & mask;
      x += this.re[i] * ref[2 * n] + this.im[i] * ref[2 * n + 1];
      y += this.im[i] * ref[2 * n] - this.re[i] * ref[2 * n + 1];
    }
    return power(x, y);
  }

  private search(at: number) {
    let energy = 0;
    for (let n = 0; n < N; n += 2) {
      let re = 0, im = 0;
      for (let j = n; j < length; j += N) {
        const i = (at + j) & mask;
        re += this.re[i];
        im += this.im[i];
        energy += power(this.re[i], this.im[i]);
      }
      energy -= 0.95 * N / length * power(re, im);
    }
    if (energy > 1e-12) {
      for (const { hz, ref, energy: norm } of refs) {
        const score = this.correlate(at, ref) / (energy * norm);
        if (score > 0.13 && score > (this.best?.score ?? 0)) this.best = { at, hz, score };
      }
    }
    const peak = this.best;
    if (!peak || at - peak.at < BLOCK) return;
    this.best = undefined;
    // Refine to one sample and 1 Hz only around a local peak. Bound the
    // training rate even if a continuous interferer passes the first gate.
    this.scan = this.end + BLOCK;
    let best = 0;
    const start = peak.at, center = peak.hz;
    for (let j = -4; j <= 4; j++) {
      const { hz, ref, energy } = reference(center + j);
      for (let t = Math.max(0, start - 1); t <= start + 1; t++) {
        const score = this.correlate(t, ref) / energy;
        if (score > best) { best = score; peak.at = t; peak.hz = hz; }
      }
    }
    const burst = new Burst(peak, this.carrier);
    for (let b = 0; b < OFDM_TRAINING; b++) this.transform(burst, b, this.training, b * 28);
    if (burst.train(this.training)) this.header = burst;
  }

  private transform(burst: Burst, block: number, bins: Float32Array, offset: number) {
    const start = (block * BLOCK + CP) * (1 + burst.drift) - 2;
    const base = Math.floor(start), fraction = start - base;
    bins.fill(0, offset, offset + 28);
    for (let n = 0; n < N; n++) {
      const i = (burst.peak.at + base + n) & mask;
      const a = tau * burst.peak.hz * (base + n) / BASEBAND;
      const c = Math.cos(a), s = Math.sin(a);
      const re = this.re[i] * c + this.im[i] * s;
      const im = this.im[i] * c - this.re[i] * s;
      for (let k = 0; k < 14; k++) {
        const x = cosine[n * 14 + k], y = sine[n * 14 + k];
        bins[offset + k * 2] += re * x + im * y;
        bins[offset + k * 2 + 1] += im * x - re * y;
      }
    }
    for (let k = 0; k < 14; k++) {
      const i = offset + 2 * k, re = bins[i], im = bins[i + 1];
      const a = tau * fraction * TONES[k] / N;
      const c = Math.cos(a) * Math.sqrt(14) / N, s = Math.sin(a) * Math.sqrt(14) / N;
      bins[i] = re * c - im * s;
      bins[i + 1] = im * c + re * s;
    }
  }

  private advance(burst: Burst) {
    const block = OFDM_TRAINING + burst.read;
    if (this.end < burst.peak.at + (block + 1) * BLOCK * (1 + burst.drift)) return false;
    this.transform(burst, block, burst.data, 28 * burst.read++);
    // Keep up to three following pilots for smoothing, never wait past the end.
    if (burst.read < Math.min(burst.blocks, burst.decoded + 10)) return false;
    if (!burst.decodeGroup() || burst.decoded === 7) return true;
    return burst.decoded === burst.blocks;
  }
}
