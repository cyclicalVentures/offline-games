/** Link implementation over the acoustic modem (FDMA channel plan). */
import { frameDurationSec, MAX_PAYLOAD, type WireMode } from '../modem/params';
import { channelFrequencies, Link } from './link';
import { Radio } from './radio';

export class AcousticLink implements Link {
  readonly mtu = MAX_PAYLOAD;
  readonly numChannels: number;
  readonly freqs: number[];
  onFrame: Link['onFrame'] = null;
  private unsub: () => void;

  constructor(
    private readonly radio: Radio,
    numChannels = 4,
  ) {
    this.numChannels = numChannels;
    this.freqs = channelFrequencies(numChannels, radio.settings.modem.baud * 2, radio.settings.modem.carrierHz);
    this.unsub = radio.onFrame((f, hz) => {
      if (!f.ok || !f.payload) return;
      const ch = this.freqs.indexOf(hz);
      if (ch >= 0) this.onFrame?.(f.payload, ch, f.mode);
    });
  }

  send(frame: Uint8Array, channel: number, onStart?: (durationMs: number) => void, mode: WireMode = 'legacy'): Promise<void> {
    return this.radio.send(frame, this.freqs[channel], onStart, mode);
  }

  listen(channels: number[]) {
    this.radio.setCarriers(channels.map((c) => this.freqs[c]));
  }

  isBusy(channel: number): boolean {
    return this.radio.isBusy(this.freqs[channel]);
  }

  airtimeMs(bytes: number, mode?: WireMode): number {
    return frameDurationSec(bytes, this.radio.settings.modem, mode) * 1000;
  }

  close() {
    this.unsub();
    this.onFrame = null;
  }
}
