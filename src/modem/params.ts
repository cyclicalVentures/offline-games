/** Legacy is the original all-QPSK frame. Adaptive frames always describe their payload in BPSK. */
export type DataMode = 'bpsk' | 'qpsk' | '8psk';
export type WireMode = DataMode | 'legacy';
export const DATA_MODES: readonly DataMode[] = ['bpsk', 'qpsk', '8psk'];
export const BITS_PER_SYMBOL: Record<WireMode, number> = { legacy: 2, bpsk: 1, qpsk: 2, '8psk': 3 };
export const MODE_LABEL: Record<WireMode, string> = { legacy: 'QPSK', bpsk: 'BPSK', qpsk: 'QPSK', '8psk': '8-PSK' };

/** Shared modem parameters. TX and RX phones MUST agree on carrierHz and baud. */
export interface ModemParams {
  /** Audio carrier frequency in Hz (centre of the warble). */
  carrierHz: number;
  /** Symbols per second. QPSK = 2 raw bits per symbol. */
  baud: number;
  /** Root-raised-cosine roll-off (0..1). Higher = smoother envelope, wider band. */
  rolloff: number;
  /** Duration of the soft constant-tone lead-in before the preamble (ms). Also gives speakers time to wake up. */
  leadInMs: number;
  /** Fade-in duration applied to the start of the lead-in (ms). */
  fadeInMs: number;
  /** Constant symbols after the data, before the fade-out. */
  tailSymbols: number;
  /** Fade-out duration at the very end (ms). */
  fadeOutMs: number;
  /** Peak amplitude of the generated waveform (0..1). */
  peak: number;
}

/** Use the same carrier on every phone at the table. Lower options trade audibility for range. */
export const CARRIER_OPTIONS = [16_500, 17_500, 18_500, 19_000] as const;

export const DEFAULT_PARAMS: ModemParams = {
  carrierHz: 18_500,
  baud: 300,
  rolloff: 0.5,
  leadInMs: 150,
  fadeInMs: 60,
  tailSymbols: 8,
  fadeOutMs: 25,
  peak: 0.48,
};

/** Leave transition room for the device's anti-alias filter. Never fold the carrier down. */
export function assertCarrierFits(rate: number, p: ModemParams) {
  const upperEdge = p.carrierHz + p.baud * (1 + p.rolloff) / 2;
  if (!Number.isFinite(rate) || !(upperEdge + 300 < rate / 2)) {
    throw new RangeError(`This audio route runs at ${(rate / 1000).toFixed(1)} kHz and cannot carry the selected signal. Use the phone’s built-in speaker and microphone or choose a lower carrier on every phone.`);
  }
}

/** Samples per symbol at the receiver's internal (decimated) rate. */
export const SPS = 8;
/** RRC filter span in symbols (total, centred). */
export const RRC_SPAN = 8;
/** Length of the known preamble sequence in symbols (m-sequence). */
export const PREAMBLE_LEN = 63;
/** Header info bits: 8-bit length + 8-bit CRC of length. */
export const HEADER_INFO_BITS = 16;
/** Convolutional code constraint length (K=7, rate 1/2). */
export const CONV_TAIL = 6;
/** QPSK symbols occupied by the header. */
export const HEADER_SYMBOLS = (HEADER_INFO_BITS + CONV_TAIL) * 2 / 2;
/** Maximum payload bytes in a single frame. */
export const MAX_PAYLOAD = 255;

export const ADAPTIVE_HEADER_BITS = 24;
export const ADAPTIVE_HEADER_SYMBOLS = 2 * (ADAPTIVE_HEADER_BITS + CONV_TAIL);

export function payloadCodedBits(payloadLen: number): number {
  return 2 * ((payloadLen + 2) * 8 + CONV_TAIL);
}

export function payloadSymbols(payloadLen: number, mode: WireMode = 'legacy'): number {
  return Math.ceil(payloadCodedBits(payloadLen) / BITS_PER_SYMBOL[mode]);
}

export function leadInSymbols(p: ModemParams): number {
  return Math.max(12, Math.round((p.leadInMs / 1000) * p.baud));
}

/** Total on-air duration in seconds for a payload of the given size. */
export function frameDurationSec(payloadLen: number, p: ModemParams, mode: WireMode = 'legacy'): number {
  const header = mode === 'legacy' ? HEADER_SYMBOLS : ADAPTIVE_HEADER_SYMBOLS;
  const syms = leadInSymbols(p) + PREAMBLE_LEN + header + payloadSymbols(payloadLen, mode) + p.tailSymbols + RRC_SPAN;
  return syms / p.baud;
}
