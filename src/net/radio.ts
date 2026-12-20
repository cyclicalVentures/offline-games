/**
 * Radio: the single owner of the microphone/speaker. Runs one demodulator per
 * active carrier frequency on the shared mic stream, and transmits payloads on
 * a chosen carrier. Used by the Modem Lab (raw frames) and AcousticLink (games).
 */
import { AudioIO } from '../audio/audio-io';
import { Demodulator, FrameResult } from '../modem/demodulator';
import { modulate } from '../modem/modulator';
import { ModemParams } from '../modem/params';
import { loadRadioSettings, RadioSettings, saveRadioSettings } from '../settings';

export type FrameListener = (f: FrameResult, carrierHz: number) => void;

export class Radio {
  settings: RadioSettings = loadRadioSettings();
  io: AudioIO | null = null;
  /** Peak-hold mic level (linear RMS). */
  level = 0;
  private demods = new Map<number, Demodulator>();
  private carriers: number[] = [];
  private listeners = new Set<FrameListener>();
  private txListeners = new Set<(tx: boolean) => void>();
  private starting: Promise<void> | null = null;

  get started(): boolean {
    return !!this.io?.ctx;
  }
  get transmitting(): boolean {
    return !!this.io?.transmitting;
  }
  get sampleRate(): number {
    return this.io?.sampleRate ?? 48000;
  }

  /** Must be called from a user gesture the first time. */
  start(): Promise<void> {
    if (!this.starting) {
      this.starting = (async () => {
        const io = new AudioIO(this.settings.audio);
        io.onSamples = (x) => {
          let s = 0;
          for (let i = 0; i < x.length; i++) s += x[i] * x[i];
          this.level = Math.max(Math.sqrt(s / x.length), this.level * 0.95);
          for (const d of this.demods.values()) d.push(x);
        };
        io.onTxState = (tx) => {
          if (!tx) for (const d of this.demods.values()) d.resetFrame();
          for (const l of this.txListeners) l(tx);
        };
        try {
          await io.start();
        } catch (e) {
          this.starting = null;
          throw e;
        }
        this.io = io;
        this.rebuild();
      })();
    }
    return this.starting;
  }

  onFrame(l: FrameListener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  onTx(l: (tx: boolean) => void): () => void {
    this.txListeners.add(l);
    return () => this.txListeners.delete(l);
  }

  paramsFor(carrierHz: number): ModemParams {
    return { ...this.settings.modem, carrierHz };
  }

  /** Set which carrier frequencies to demodulate. */
  setCarriers(hz: number[]) {
    this.carriers = [...new Set(hz)];
    this.rebuild();
  }

  demodFor(carrierHz: number): Demodulator | undefined {
    return this.demods.get(carrierHz);
  }

  isBusy(carrierHz: number): boolean {
    return this.transmitting || !!this.demods.get(carrierHz)?.busy;
  }

  /** Persist settings and rebuild demodulators (call after changing settings). */
  applySettings() {
    saveRadioSettings(this.settings);
    if (this.io) this.io.settings = { ...this.settings.audio };
    this.rebuild();
  }

  private rebuild() {
    this.demods.clear();
    if (!this.io) return;
    for (const hz of this.carriers) {
      const d = new Demodulator(this.io.sampleRate, this.paramsFor(hz), {
        eqHalfTaps: this.settings.eqHalfTaps,
        threshold: this.settings.threshold,
      });
      d.onFrame = (f) => {
        for (const l of this.listeners) l(f, hz);
      };
      this.demods.set(hz, d);
    }
  }

  async send(payload: Uint8Array, carrierHz: number): Promise<void> {
    if (!this.io) throw new Error('radio not started');
    const wave = modulate(payload, this.io.sampleRate, this.paramsFor(carrierHz));
    await this.io.transmit(wave);
  }
}

export const radio = new Radio();
