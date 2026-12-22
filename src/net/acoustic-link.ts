/** Link implementation over the acoustic modem (FDMA channel plan). */
import { frameDurationSec, MAX_PAYLOAD, type WireMode } from '../modem/params';
import type { Link } from './link';
import { recoveryFor, uplinkBaudLimit } from './acoustic-channels';
import { Radio } from './radio';

export class AcousticLink implements Link {
  readonly mtu = MAX_PAYLOAD;
  readonly numChannels: number;
  private readonly usable: Set<number>;
  onFrame: Link['onFrame'] = null;
  private unsub: () => void;

  constructor(
    private readonly radio: Radio,
    readonly freqs: readonly number[] = [radio.settings.modem.carrierHz],
  ) {
    this.numChannels = freqs.length;
    // The table carrier is mandatory. Keep the same logical seat numbers even
    // when an optional uplink is outside this phone's audio route.
    radio.validateCarrier(freqs[0]);
    this.usable = new Set([0]);
    for (let ch = 1; ch < freqs.length; ch++) {
      try { radio.validateCarrier(freqs[ch]); this.usable.add(ch); }
      catch (error) { if (!(error instanceof RangeError)) throw error; }
    }
    this.unsub = radio.onFrame((f, hz) => {
      if (!f.ok || !f.payload) return;
      const ch = this.freqs.indexOf(hz);
      if (ch >= 0) this.onFrame?.(f.payload, ch, f.mode, {
        carrierHz: hz, snrDb: Number.isFinite(f.snrDb) ? f.snrDb : undefined, baud: f.baud,
        bytes: f.payload.length, wireBytes: f.wireBytes, coding: f.coding,
      });
    });
  }

  frequencyHz(channel: number) { return this.freqs[channel]; }
  get recoveryChannel() { return recoveryFor(this.freqs); }
  supportsChannel(channel: number) { return this.usable.has(channel); }
  uplinkBaudLimit(channel: number, guests: number) {
    // A narrow shared return does not overlap a healthy 600-baud neighbor.
    if (channel === this.recoveryChannel && guests > 1) return 150;
    return uplinkBaudLimit(this.freqs, channel, guests);
  }

  send(frame: Uint8Array, channel: number, onStart?: (durationMs: number) => void, mode: WireMode = 'legacy'): Promise<void> {
    return this.radio.send(frame, this.freqs[channel], onStart, mode);
  }

  listen(channels: number[]) {
    this.radio.setCarriers(channels.filter(c => this.supportsChannel(c)).map(c => this.freqs[c]));
  }

  receiving(channel: number) {
    const state = this.radio.demodFor(this.freqs[channel])?.receiveState;
    return state === 'header' || state === 'payload';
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
