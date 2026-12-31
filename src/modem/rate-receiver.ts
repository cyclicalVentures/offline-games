import { Demodulator, type DemodOptions, type FrameResult } from './demodulator';
import { BASEBAND } from './ofdm';
import { OfdmReceiver } from './ofdm-receiver';
import { BAUDS, DEFAULT_PARAMS, profileBaud, type ModemParams } from './params';

/** A complete burst (including its protected profile header) uses one baud.
 * The short preamble can be acquired at any rate without a preceding handshake. */
export class RateReceiver {
  private readonly banks: Demodulator[];
  private readonly base: Demodulator;
  private readonly ofdm?: OfdmReceiver;
  onFrame: ((frame: FrameResult) => void) | null = null;

  constructor(sampleRate: number, params: ModemParams, options: Partial<DemodOptions> = {}) {
    this.banks = BAUDS.map(rate => {
      const baud = params.baud * rate / 300;
      const demod = new Demodulator(sampleRate, { ...params, baud }, options);
      demod.onFrame = frame => {
        // An unverified header has no usable profile. Allow only the primary
        // acquisition bank to report those misses to the diagnostic display.
        if (frame.error === 'header' ? rate !== 300 : baud !== profileBaud(frame.mode, params.baud)) return;
        this.onFrame?.(frame);
      };
      return demod;
    });
    this.base = this.banks[BAUDS.indexOf(300)];
    const wide = this.banks[BAUDS.indexOf(600)];
    if (params.carrierHz === DEFAULT_PARAMS.carrierHz && wide.fd === BASEBAND && sampleRate / 2 > params.carrierHz + 1100) {
      const ofdm = this.ofdm = new OfdmReceiver(params.carrierHz, frame => this.onFrame?.(frame));
      wide.onBaseband = (re, im) => ofdm.push(re, im);
    }
  }

  push(samples: Float32Array) { for (const bank of this.banks) bank.push(samples); }
  resetFrame() { this.ofdm?.resetFrame(); for (const bank of this.banks) bank.resetFrame(); }
  get busy() { return !!this.ofdm?.corrPeak || this.banks.some(bank => bank.busy); }
  get active() {
    if (this.ofdm && this.ofdm.receiveState !== 'search') {
      const { receiveState, corrPeak } = this.ofdm;
      const { bandPower, noiseFloor } = this.base;
      return { receiveState, corrPeak, bandPower, noiseFloor, busy: true };
    }
    return this.banks.find(bank => bank.receiveState === 'payload')
      ?? this.banks.find(bank => bank.receiveState === 'header')
      ?? this.base;
  }
}
