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

export const DEFAULT_PARAMS: ModemParams = {
  carrierHz: 1500,
  baud: 300,
  rolloff: 0.5,
  leadInMs: 150,
  fadeInMs: 60,
  tailSymbols: 8,
  fadeOutMs: 25,
  peak: 0.9,
};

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

export function payloadSymbols(payloadLen: number): number {
  // payload + CRC16, conv-coded at rate 1/2 with tail, 2 bits per symbol
  return ((payloadLen + 2) * 8 + CONV_TAIL);
}

export function leadInSymbols(p: ModemParams): number {
  return Math.max(12, Math.round((p.leadInMs / 1000) * p.baud));
}

/** Total on-air duration in seconds for a payload of the given size. */
export function frameDurationSec(payloadLen: number, p: ModemParams): number {
  const syms = leadInSymbols(p) + PREAMBLE_LEN + HEADER_SYMBOLS + payloadSymbols(payloadLen) + p.tailSymbols + RRC_SPAN;
  return syms / p.baud;
}
