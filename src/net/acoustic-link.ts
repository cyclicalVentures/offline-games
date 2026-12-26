/** Link implementation over the acoustic modem (FDMA channel plan). */
import { frameDurationSec, MAX_PAYLOAD, type WireMode } from '../modem/params';
import type { Link } from './link';
import { recoveryFor, uplinkBaudLimit } from './acoustic-channels';
import { Radio } from './radio';
import type { PauseClock } from './pause-clock';

export class AcousticLink implements Link {
  readonly medium = 'sound';
  readonly mtu = MAX_PAYLOAD;
  readonly numChannels: number;
  private readonly usable = new Set<number>();
  private listening: number[] = [];
  private epoch = 0;
  private closed = false;
  onFrame: Link['onFrame'] = null;
  private unsub: () => void;

  constructor(
    private readonly radio: Radio,
    readonly freqs: readonly number[] = [radio.settings.modem.carrierHz],
    private clock?: PauseClock,
  ) {
    this.numChannels = freqs.length;
    // The table carrier is mandatory. Keep the same logical seat numbers even
    // when an optional uplink is outside this phone's audio route.
    this.refresh();
    this.unsub = radio.onFrame((f, hz) => {
      if (!f.ok || !f.payload) return;
      const ch = this.freqs.indexOf(hz);
      if (ch >= 0) this.onFrame?.(f.payload, ch, f.mode, {
        carrierHz: hz, snrDb: Number.isFinite(f.snrDb) ? f.snrDb : undefined, baud: f.baud,
        bytes: f.payload.length, wireBytes: f.wireBytes, coding: f.coding,
      });
    });
  }

  pause() { this.epoch++; this.clock?.pause(); }
  refresh() {
    this.radio.validateCarrier(this.freqs[0]);
    this.usable.clear();
    for (let ch = 0; ch < this.freqs.length; ch++) {
      try { this.radio.validateCarrier(this.freqs[ch]); this.usable.add(ch); }
      catch (error) { if (!(error instanceof RangeError)) throw error; }
    }
    this.listen(this.listening);
  }

  frequencyHz(channel: number) { return this.freqs[channel]; }
  get recoveryChannel() { return recoveryFor(this.freqs); }
  supportsChannel(channel: number) { return this.usable.has(channel); }
  uplinkBaudLimit(channel: number, guests: number) {
    // A narrow shared return does not overlap a healthy 600-baud neighbor.
    if (channel === this.recoveryChannel && guests > 1) return 150;
    return uplinkBaudLimit(this.freqs, channel, guests);
  }

  async send(frame: Uint8Array, channel: number, onStart?: (durationMs: number) => void, mode: WireMode = 'legacy'): Promise<void> {
    if (this.clock?.paused) await this.clock.sleep(0);
    if (this.closed) return;
    const epoch = this.epoch;
    try { await this.radio.send(frame, this.freqs[channel], onStart, mode); }
    catch (error) {
      if (epoch === this.epoch && !this.closed) throw error;
      // The peer may have received the interrupted burst. Leave retries to its receipt window.
      if (this.clock?.paused) await this.clock.sleep(0);
    }
  }

  listen(channels: number[]) {
    this.listening = channels;
    this.radio.setCarriers(channels.filter(c => this.supportsChannel(c)).map(c => this.freqs[c]));
  }

  receiving(channel: number) {
    const state = this.radio.demodFor(this.freqs[channel])?.receiveState;
    return state === 'header' || state === 'payload';
  }

  /** A message whose start was read without a mistake. Noise alone hardly ever gets this far. */
  arriving(channel: number) {
    return this.radio.demodFor(this.freqs[channel])?.receiveState === 'payload';
  }
  /** Much louder than a moment ago, whatever it is. */
  loud(channel: number) {
    const reading = this.radio.demodFor(this.freqs[channel]);
    return !!reading && reading.bandPower > 6 * reading.noiseFloor;
  }

  isBusy(channel: number): boolean {
    return this.radio.isBusy(this.freqs[channel]);
  }

  airtimeMs(bytes: number, mode?: WireMode): number {
    return frameDurationSec(bytes, this.radio.settings.modem, mode) * 1000;
  }

  close() {
    this.closed = true;
    this.clock?.close();
    this.unsub();
    this.onFrame = null;
  }
}
