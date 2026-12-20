/**
 * Browser audio I/O for the acoustic modem: mic capture (AudioWorklet with
 * ScriptProcessor fallback), transmission via Web Audio or an <audio> element,
 * and iOS-specific mic/session strategies that can be switched at runtime.
 */

/** What to do with the mic while we transmit. */
export type MicMode = 'keep' | 'mute' | 'stop';
/** How to play transmissions. 'element' plays a WAV through <audio> (ignores iOS silent switch). */
export type TxOutput = 'webaudio' | 'element';
/** iOS Audio Session API (Safari 17+): 'auto' = leave default, 'pr' = play-and-record, 'switch' = playback while sending. */
export type SessionMode = 'auto' | 'pr' | 'switch';

export interface AudioSettings {
  /** Browser mic processing (echo cancel / noise suppression / AGC). iOS routes output to the
   *  loudspeaker only when this is on; Android works best with it off. */
  micProcessing: boolean;
  micMode: MicMode;
  txOutput: TxOutput;
  sessionMode: SessionMode;
  volume: number; // 0..1
}

export const isIOS = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export const DEFAULT_AUDIO: AudioSettings = {
  micProcessing: isIOS,
  micMode: 'keep',
  txOutput: 'webaudio',
  sessionMode: 'pr',
  volume: 1,
};

/** Named presets for the Modem Lab (iOS needs experimentation). */
export const AUDIO_PRESETS: Record<string, Partial<AudioSettings>> = {
  'Android / default': { micProcessing: false, micMode: 'keep', sessionMode: 'pr', txOutput: 'webaudio' },
  'iPhone A: echo-cancel on (speaker)': { micProcessing: true, micMode: 'keep', sessionMode: 'pr', txOutput: 'webaudio' },
  'iPhone B: stop mic while sending': { micProcessing: false, micMode: 'stop', sessionMode: 'switch', txOutput: 'webaudio' },
  'iPhone C: B + audio element': { micProcessing: false, micMode: 'stop', sessionMode: 'switch', txOutput: 'element' },
};

const WORKLET_SRC = `
class Cap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) {
          this.port.postMessage(this.buf, [this.buf.buffer]);
          this.buf = new Float32Array(1024);
          this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('modem-capture', Cap);
`;

type AudioSessionLike = { type: string };

function audioSession(): AudioSessionLike | null {
  const n = navigator as unknown as { audioSession?: AudioSessionLike };
  return n.audioSession ?? null;
}

export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

export class AudioIO {
  ctx: AudioContext | null = null;
  analyser: AnalyserNode | null = null;
  settings: AudioSettings;
  /** Called with raw mic samples (not called while transmitting). */
  onSamples: ((x: Float32Array) => void) | null = null;
  /** Called when TX starts/ends. */
  onTxState: ((tx: boolean) => void) | null = null;
  /** Last error message, if any. */
  lastError = '';
  transmitting = false;
  /** Raw mic history for WAV export. */
  private hist: Float32Array = new Float32Array(1);
  private histPos = 0;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private capNode: AudioWorkletNode | ScriptProcessorNode | null = null;
  private sink: GainNode | null = null;
  private element: HTMLAudioElement | null = null;
  private workletReady = false;
  private muteUntil = 0;
  /** Held to keep the screen on. */
  wakeLock: { release(): Promise<void> } | null = null;

  constructor(settings: AudioSettings) {
    this.settings = { ...settings };
  }

  get sampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  /** Must be called from a user gesture (tap). */
  async start(): Promise<void> {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC({ latencyHint: 'interactive' });
    // unlock the <audio> element within the gesture
    this.element = new Audio();
    this.element.setAttribute('playsinline', '');
    try {
      this.element.src = URL.createObjectURL(encodeWav(new Float32Array(800), 8000));
      await this.element.play().catch(() => undefined);
    } catch {
      /* ignore */
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.hist = new Float32Array(Math.round(this.ctx.sampleRate * 20));
    this.sink = this.ctx.createGain();
    this.sink.gain.value = 0;
    this.sink.connect(this.ctx.destination);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 4096;
    this.analyser.smoothingTimeConstant = 0;
    if (this.ctx.audioWorklet) {
      try {
        const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
        await this.ctx.audioWorklet.addModule(url);
        this.workletReady = true;
      } catch (e) {
        this.lastError = `worklet failed, using fallback: ${e}`;
      }
    }
    this.applySession(false);
    await this.startMic();
    await this.requestWakeLock();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void this.requestWakeLock();
        if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume();
      }
    });
  }

  private async requestWakeLock() {
    try {
      const wl = (navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> } }).wakeLock;
      if (wl) this.wakeLock = await wl.request('screen');
    } catch {
      /* not fatal */
    }
  }

  private applySession(tx: boolean) {
    const s = audioSession();
    if (!s) return;
    try {
      if (this.settings.sessionMode === 'pr') s.type = 'play-and-record';
      else if (this.settings.sessionMode === 'switch') s.type = tx ? 'playback' : 'play-and-record';
      else s.type = 'auto';
    } catch (e) {
      this.lastError = `audioSession: ${e}`;
    }
  }

  async startMic(): Promise<void> {
    const ctx = this.ctx!;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: this.settings.micProcessing,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
      video: false,
    });
    this.source = ctx.createMediaStreamSource(this.stream);
    this.source.connect(this.analyser!);
    if (this.workletReady) {
      const node = new AudioWorkletNode(ctx, 'modem-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      node.port.onmessage = (e: MessageEvent<Float32Array>) => this.handleSamples(e.data);
      this.capNode = node;
    } else {
      const sp = ctx.createScriptProcessor(2048, 1, 1);
      sp.onaudioprocess = (e) => this.handleSamples(new Float32Array(e.inputBuffer.getChannelData(0)));
      this.capNode = sp;
    }
    this.source.connect(this.capNode);
    this.capNode.connect(this.sink!);
  }

  stopMic() {
    try {
      this.source?.disconnect();
      this.capNode?.disconnect();
    } catch {
      /* ignore */
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.source = null;
    this.capNode = null;
  }

  get micActive(): boolean {
    return !!this.stream && this.stream.getAudioTracks().some((t) => t.readyState === 'live');
  }

  private handleSamples(x: Float32Array) {
    // history ring for WAV export
    const h = this.hist;
    for (let i = 0; i < x.length; i++) {
      h[this.histPos] = x[i];
      this.histPos = (this.histPos + 1) % h.length;
    }
    if (this.transmitting || performance.now() < this.muteUntil) return;
    this.onSamples?.(x);
  }

  /** Returns the last `sec` seconds of raw mic audio. */
  recentAudio(sec = 20): Float32Array {
    const h = this.hist;
    const n = Math.min(h.length, Math.round(sec * this.sampleRate));
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = h[(this.histPos - n + i + h.length) % h.length];
    return out;
  }

  /** Play a waveform (generated at this.sampleRate) and resolve when finished. */
  async transmit(samples: Float32Array): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) throw new Error('audio not started');
    if (this.transmitting) throw new Error('already transmitting');
    this.transmitting = true;
    this.onTxState?.(true);
    try {
      if (ctx.state !== 'running') await ctx.resume();
      const mode = this.settings.micMode;
      if (mode === 'mute') this.stream?.getAudioTracks().forEach((t) => (t.enabled = false));
      if (mode === 'stop') this.stopMic();
      this.applySession(true);
      const vol = this.settings.volume;
      if (this.settings.txOutput === 'element' && this.element) {
        const scaled = new Float32Array(samples.length);
        for (let i = 0; i < samples.length; i++) scaled[i] = samples[i] * vol;
        const url = URL.createObjectURL(encodeWav(scaled, ctx.sampleRate));
        const el = this.element;
        await new Promise<void>((resolve, reject) => {
          const done = () => {
            el.onended = null;
            el.onerror = null;
            resolve();
          };
          el.onended = done;
          el.onerror = () => reject(new Error('audio element error'));
          el.src = url;
          el.play().catch(reject);
          // safety timeout
          setTimeout(done, (samples.length / ctx.sampleRate) * 1000 + 1500);
        });
        URL.revokeObjectURL(url);
      } else {
        const buf = ctx.createBuffer(1, samples.length, ctx.sampleRate);
        buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const g = ctx.createGain();
        g.gain.value = vol;
        src.connect(g).connect(ctx.destination);
        await new Promise<void>((resolve) => {
          src.onended = () => resolve();
          src.start();
        });
        g.disconnect();
      }
    } finally {
      this.applySession(false);
      if (this.settings.micMode === 'mute') this.stream?.getAudioTracks().forEach((t) => (t.enabled = true));
      if (this.settings.micMode === 'stop') {
        try {
          await this.startMic();
        } catch (e) {
          this.lastError = `mic restart failed: ${e}`;
        }
      }
      // ignore our own echo tail
      this.muteUntil = performance.now() + 250;
      this.transmitting = false;
      this.onTxState?.(false);
    }
  }
}
