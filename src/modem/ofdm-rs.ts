// Systematic RS(12,6) over GF(128), evaluated at 1…12. Each carrier holds
// one field element, MSB first, across seven successive OFDM symbols.
const product = new Uint8Array(128 * 128);
const inverse = new Uint8Array(128);
for (let a = 1; a < 128; a++) {
  for (let b = 1; b < 128; b++) {
    let x = a, y = b, p = 0;
    while (y) {
      if (y & 1) p ^= x;
      y >>= 1;
      x <<= 1;
      if (x & 128) x ^= 0x83; // x^7 + x + 1
    }
    product[a * 128 + b] = p;
    if (p === 1) inverse[a] = b;
  }
}
const mul = (a: number, b: number) => product[a * 128 + b];

// Lagrange interpolation. Cache only the 6 missing rows for each mask ever
// used, at most C(12,6) small tables, shared across frames and receivers.
const tables = new Map<number, Uint8Array>();
function interpolation(mask: number) {
  const cached = tables.get(mask);
  if (cached) return cached;
  const t = new Uint8Array(12 + 36);
  let i = 0, j = 6;
  for (let k = 0; k < 12; k++) t[mask & (1 << k) ? i++ : j++] = k;
  for (let r = 6; r < 12; r++) {
    for (let c = 0; c < 6; c++) {
      let v = 1;
      for (let k = 0; k < 6; k++) if (k !== c) {
        const num = (t[r] + 1) ^ (t[k] + 1);
        const den = (t[c] + 1) ^ (t[k] + 1);
        v = mul(v, mul(num, inverse[den]));
      }
      t[j++] = v;
    }
  }
  tables.set(mask, t);
  return t;
}

function reconstruct(hard: Uint8Array, mask: number, word: Uint8Array) {
  const t = interpolation(mask);
  let at = 12;
  for (let i = 0; i < 6; i++) word[t[i]] = hard[t[i]];
  for (let i = 6; i < 12; i++) {
    let v = 0;
    for (let j = 0; j < 6; j++) v ^= mul(t[at++], hard[t[j]]);
    word[t[i]] = v;
  }
}

/** Pack 42 input bits and fill the six parity carriers. */
export function encodeRs(bits: Uint8Array, offset: number) {
  const word = new Uint8Array(12);
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 7; j++) word[i] = (word[i] << 1) | bits[offset++];
  reconstruct(word, 63, word);
  return word;
}

/** Positive LLR favors zero. Rank carriers by their weakest bit, erase the
 * bottom six and score alternate reconstructions by weighted bit distance.
 * At most 1 + 36 + 225 candidates, usually just one. No CRC-guided search. */
export function decodeRs(llr: Float32Array) {
  const hard = new Uint8Array(12);
  const confidence = new Float32Array(12).fill(Infinity);
  for (let i = 0; i < 84; i++) {
    const k = i % 12;
    hard[k] = (hard[k] << 1) | Number(llr[i] < 0);
    confidence[k] = Math.min(confidence[k], Math.abs(llr[i]));
  }
  const order = Array.from({ length: 12 }, (_, i) => i).sort((a, b) => confidence[b] - confidence[a]);
  let mask = 0, bound = 0;
  for (let i = 0; i < 6; i++) mask |= 1 << order[i];
  // Two distinct codewords differ in at least seven positions.
  for (let i = 5; i < 12; i++) bound += confidence[order[i]];
  const candidate = new Uint8Array(12), best = new Uint8Array(6);
  let cost = Infinity;
  function trial(keep: number) {
    reconstruct(hard, keep, candidate);
    let distance = 0;
    for (let k = 0; k < 12; k++) {
      let changed = candidate[k] ^ hard[k];
      for (let bit = 6; changed; bit--, changed >>= 1)
        if (changed & 1) distance += Math.abs(llr[bit * 12 + k]);
      if (distance >= cost) return false;
    }
    cost = distance;
    for (let i = 0; i < 6; i++) best[i] = candidate[i];
    return cost === 0 || 2 * cost < bound;
  }
  if (trial(mask)) return best;
  const flags = order.map(i => 1 << i);
  for (let a = 5; a >= 0; a--) for (let b = 6; b < 12; b++)
    if (trial(mask ^ flags[a] ^ flags[b])) return best;
  for (let a = 5; a > 0; a--) for (let b = 6; b < 11; b++)
    for (let c = a - 1; c >= 0; c--) for (let d = b + 1; d < 12; d++)
      if (trial(mask ^ flags[a] ^ flags[b] ^ flags[c] ^ flags[d])) return best;
  return best;
}
