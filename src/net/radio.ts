/**
 * Radio: the single owner of the microphone/speaker. Runs one demodulator per
 * active carrier frequency on the shared mic stream, and transmits payloads on
 * a chosen carrier. The table test and game sessions both use this radio.
 */
import { AudioIO } from '../audio/audio-io';
import type { FrameResult } from '../modem/demodulator';
import type { ChannelReading, ReceiverReport, WorkerCommand } from '../modem/receiver-worker';
import { loadPayloadCodec, type PayloadCodec } from '../transport/payload-codec';
import { modulate } from '../modem/modulator';
import { assertCarrierFits, DEFAULT_PARAMS, ModemParams, type WireMode } from '../modem/params';
import { loadRadioSettings, RadioSettings, saveRadioSettings } from '../settings';

/** Every radio that holds the microphone now. Finding lost phones by sound keeps out of the way of the others. */
const inUse = new Set<Radio>();
const watchers = new Set<() => void>();
function use(radio: Radio, on: boolean) {
  if (inUse.has(radio) === on) return;
  if (on) inUse.add(radio);
  else inUse.delete(radio);
  for (const changed of [...watchers]) changed();
}
export const microphone = {
  get busy() { return [...inUse].some(r => !r.givesWay); },
  subscribe(changed: () => void) {
    watchers.add(changed);
    return () => { watchers.delete(changed); };
  },
};

export type FrameListener = (f: FrameResult, carrierHz: number) => void;

export class Radio {
  settings: RadioSettings = loadRadioSettings();
  io: AudioIO | null = null;
  /** Peak-hold mic level (linear RMS). */
  level = 0;
  private worker: Worker | null = null;
  private cancelStart?: () => void;
  private revision = 0;
  private readings = new Map<number, ChannelReading>();
  workload: { blockMs: number; peakWorkMs: number; peakQueueMs: number; dropped: number } | null = null;
  private codec: PayloadCodec | null = null;
  private carriers: number[] = [];
  private listeners = new Set<FrameListener>();
  private txListeners = new Set<(tx: boolean) => void>();
  private starting: Promise<void> | null = null;
  onInterrupted: (() => void) | null = null;
  /** Set while it only looks for lost phones. Anything else that needs sound goes first. */
  givesWay = false;

  get started(): boolean {
    return !!this.io?.ctx && !this.starting;
  }
  get transmitting(): boolean {
    return !!this.io?.transmitting;
  }
  get sampleRate(): number {
    return this.io?.sampleRate ?? 48000;
  }

  /** Must be called from a user gesture the first time. */
  start(): Promise<void> {
    if (this.started) return Promise.resolve();
    if (!this.starting) {
      this.starting = (async () => {
        const io = new AudioIO(this.settings.audio);
        this.io = io;
        use(this, true);
        io.onInterrupted = () => { if (this.io === io) this.onInterrupted?.(); };
        try {
          const worker = new Worker(new URL('../modem/receiver-worker.ts', import.meta.url), {type:'module'});
          this.worker = worker;
          const ports = new MessageChannel();
          const ready = new Promise<void>((resolve, reject) => {
            worker.onerror = () => {
              reject(new Error('The sound receiver could not start.'));
              if (this.started) this.onInterrupted?.();
            };
            worker.onmessage = ({data}: MessageEvent<ReceiverReport>) => {
              if (this.io !== io) return;
              if (data.type === 'ready') { resolve(); return; }
              if (data.revision !== this.revision || io.transmitting) return;
              if (data.type === 'frame') this.deliver(data.frame, data.hz);
              else {
                this.readings = new Map(data.channels);
                this.level = data.level;
                this.workload = {blockMs:data.blockMs, peakWorkMs:data.peakWorkMs, peakQueueMs:data.peakQueueMs, dropped:data.dropped};
              }
            };
          });
          worker.postMessage({type:'input', port:ports.port1} satisfies WorkerCommand, [ports.port1]);
          io.onTxState = tx => {
            this.command({type:'blank', until: tx ? Infinity : ((io.ctx?.currentTime ?? 0) + 0.2) * io.sampleRate});
            this.readings.clear();
            for (const l of this.txListeners) l(tx);
          };
          const cancelled = new Promise<never>((_, reject) => {
            this.cancelStart = () => reject(new Error('Microphone start cancelled.'));
          });
          const [, codec] = await Promise.race([Promise.all([io.start(ports.port2), loadPayloadCodec(), ready]), cancelled]);
          if (this.io !== io) throw new Error('Microphone start cancelled.');
          this.codec = codec;
          this.cancelStart = undefined;
          this.validateCarrier(this.settings.modem.carrierHz);
          this.rebuild();
        } catch (e) {
          if (this.io === io) {
            await this.stop(true);
          }
          throw e;
        } finally {
          if (!this.io || this.io === io) this.starting = null;
        }
      })();
    }
    return this.starting;
  }

  async stop(keepCarriers = false) {
    const io = this.io;
    this.io = null;
    this.starting = null;
    this.cancelStart?.();
    this.cancelStart = undefined;
    this.worker?.terminate();
    this.worker = null;
    this.readings.clear();
    this.workload = null;
    if (!keepCarriers) this.carriers = [];
    this.level = 0;
    if (io) {
      io.onTxState = null;
      io.onInterrupted = null;
      await io.stop();
    }
    if (!this.io) use(this, false);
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
    for (const carrier of hz) this.validateCarrier(carrier);
    this.carriers = [...new Set(hz)];
    this.rebuild(false);
  }

  get supportsOfdm() {
    return Math.min(this.sampleRate, this.io?.micRate || this.sampleRate) / 2 > DEFAULT_PARAMS.carrierHz + 1100;
  }

  validateCarrier(hz: number) {
    if (!this.io?.ctx) return;
    const params = { ...this.paramsFor(hz), baud: this.settings.modem.baud * 2 };
    assertCarrierFits(this.io.sampleRate, params);
    if (this.io.micRate) assertCarrierFits(this.io.micRate, params);
  }

  demodFor(carrierHz: number) { return this.readings.get(carrierHz); }

  isBusy(carrierHz: number): boolean {
    return this.transmitting || !!this.readings.get(carrierHz)?.busy;
  }

  /** Persist settings and rebuild demodulators (call after changing settings). */
  applySettings(rebuildReceiver = true) {
    saveRadioSettings(this.settings);
    if (this.io) this.io.settings = { ...this.settings.audio };
    if (rebuildReceiver) this.rebuild();
  }

  private rebuild(reset = true) {
    if (!this.io?.ctx) return;
    for (const hz of this.carriers) this.validateCarrier(hz);
    this.command({type:'configure', revision:++this.revision, reset, rate:this.sampleRate,
      carriers:this.carriers, params:this.settings.modem, eqHalfTaps:this.settings.eqHalfTaps, threshold:this.settings.threshold});
    this.readings.clear();
  }

  private command(command: WorkerCommand) { this.worker?.postMessage(command); }

  private deliver(frame: FrameResult, hz: number) {
    if (frame.ok && frame.payload && frame.coding !== 'raw') {
      try {
        const payload = this.codec!.unpack(frame.coding, frame.payload);
        frame = { ...frame, payload, payloadLen: payload.length };
      } catch { frame = { ...frame, ok: false, payload: undefined, error: 'coding' }; }
    }
    for (const listener of this.listeners) listener(frame, hz);
  }

  async send(payload: Uint8Array, carrierHz: number, onStart?: (durationMs: number) => void, mode: WireMode = 'legacy'): Promise<void> {
    if (!this.io) throw new Error('radio not started');
    if (this.settings.audio.volume === 0) throw new Error('Transmit volume is muted. Raise it to send sound.');
    this.validateCarrier(carrierHz);
    if (mode === 'ofdm' && (carrierHz !== DEFAULT_PARAMS.carrierHz || !this.supportsOfdm))
      throw new RangeError('OFDM needs the 18.5 kHz channel and a wide enough audio route.');
    const packed = mode === 'legacy' ? { bytes: payload, coding: 'raw' as const } : this.codec!.pack(payload);
    const wave = modulate(packed.bytes, this.io.sampleRate, this.paramsFor(carrierHz), mode, packed.coding);
    await this.io.transmit(wave, onStart);
  }
}

export const radio = new Radio();
