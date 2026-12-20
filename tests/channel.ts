/** Simple acoustic-channel simulator for modem tests. */

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(r: () => number): number {
  const u = Math.max(1e-12, r());
  const v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Resample by ratio (out rate = in rate * ratio) with windowed-sinc interpolation. */
export function resample(x: Float32Array, ratio: number, taps = 24): Float32Array {
  const n = Math.floor(x.length * ratio);
  const out = new Float32Array(n);
  const cut = 0.5 * Math.min(1, ratio) * 0.95;
  for (let i = 0; i < n; i++) {
    const t = i / ratio;
    const c = Math.floor(t);
    let acc = 0;
    let wsum = 0;
    for (let k = c - taps + 1; k <= c + taps; k++) {
      if (k < 0 || k >= x.length) continue;
      const d = t - k;
      const a = 2 * cut * d;
      const s = Math.abs(a) < 1e-9 ? 1 : Math.sin(Math.PI * a) / (Math.PI * a);
      const w = 0.5 + 0.5 * Math.cos((Math.PI * d) / taps);
      acc += x[k] * s * w;
      wsum += s * w;
    }
    out[i] = wsum !== 0 ? acc / wsum : 0;
  }
  return out;
}

/** Add delayed copies: echoes = [[delaySeconds, gain], ...]. */
export function multipath(x: Float32Array, fs: number, echoes: [number, number][]): Float32Array {
  const maxD = Math.max(0, ...echoes.map((e) => Math.round(e[0] * fs)));
  const out = new Float32Array(x.length + maxD);
  out.set(x);
  for (const [d, g] of echoes) {
    const off = Math.round(d * fs);
    for (let i = 0; i < x.length; i++) out[i + off] += g * x[i];
  }
  return out;
}

/** Diffuse exponential reverb tail (sparse random taps). */
export function reverb(x: Float32Array, fs: number, rt60: number, level: number, seed = 7): Float32Array {
  const r = rng(seed);
  const len = Math.round(rt60 * fs);
  const out = new Float32Array(x.length + len);
  out.set(x);
  const nTaps = 60;
  for (let j = 0; j < nTaps; j++) {
    const d = Math.round((0.003 + r() * rt60 * 0.7) * fs);
    const g = level * (r() < 0.5 ? -1 : 1) * Math.pow(10, (-3 * d) / fs / rt60) / Math.sqrt(nTaps / 8);
    for (let i = 0; i < x.length; i++) out[i + d] += g * x[i];
  }
  return out;
}

/** One-pole high-pass + low-pass, crude phone speaker/mic response. */
export function bandpass(x: Float32Array, fs: number, hpHz: number, lpHz: number): Float32Array {
  const out = new Float32Array(x.length);
  const ah = Math.exp((-2 * Math.PI * hpHz) / fs);
  const al = Math.exp((-2 * Math.PI * lpHz) / fs);
  let hpPrevIn = 0;
  let hpPrevOut = 0;
  let lp = 0;
  for (let i = 0; i < x.length; i++) {
    const hp = ah * (hpPrevOut + x[i] - hpPrevIn);
    hpPrevIn = x[i];
    hpPrevOut = hp;
    lp = (1 - al) * hp + al * lp;
    out[i] = lp;
  }
  return out;
}

export function rms(x: Float32Array): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, x.length));
}

/** Pad with silence, scale, add white noise at the given *wideband* SNR relative to the signal RMS. */
export function addNoise(x: Float32Array, snrDb: number, seed = 1, gain = 1): Float32Array {
  const r = rng(seed);
  const sigRms = rms(x) * gain;
  const nStd = sigRms / Math.pow(10, snrDb / 20);
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i] * gain + nStd * gauss(r);
  return out;
}

export function concat(...parts: Float32Array[]): Float32Array {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Float32Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function silence(fs: number, sec: number): Float32Array {
  return new Float32Array(Math.round(fs * sec));
}
