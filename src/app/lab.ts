/** Modem Lab: on-device test bench for the acoustic modem. */
import { AUDIO_PRESETS, AudioSettings, encodeWav } from '../audio/audio-io';
import { Demodulator, FrameResult } from '../modem/demodulator';
import { modulate } from '../modem/modulator';
import { frameDurationSec } from '../modem/params';
import { radio } from '../net/radio';
import { RadioSettings } from '../settings';

interface LabPrefs {
  testSize: number;
  autoInterval: number;
}
const PREFS_KEY = 'modemLab.prefs.v1';
function loadPrefs(): LabPrefs {
  try {
    return { testSize: 40, autoInterval: 5, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  } catch {
    return { testSize: 40, autoInterval: 5 };
  }
}
type LabSettings = RadioSettings & LabPrefs;
function saveSettings(s: LabSettings) {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ testSize: s.testSize, autoInterval: s.autoInterval }));
  radio.settings = { modem: s.modem, audio: s.audio, eqHalfTaps: s.eqHalfTaps, threshold: s.threshold };
  radio.applySettings();
}

function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MSG_TEST = 0x54; // 'T'
const MSG_TEXT = 0x4d; // 'M'

function makeTestPayload(sender: number, seq: number, size: number): Uint8Array {
  const p = new Uint8Array(Math.max(4, size));
  p[0] = MSG_TEST;
  p[1] = sender;
  p[2] = (seq >> 8) & 0xff;
  p[3] = seq & 0xff;
  const r = prng((sender << 16) | seq);
  for (let i = 4; i < p.length; i++) p[i] = Math.floor(r() * 256);
  return p;
}
function verifyTestPayload(p: Uint8Array): { sender: number; seq: number; ok: boolean } {
  const sender = p[1];
  const seq = (p[2] << 8) | p[3];
  const ref = makeTestPayload(sender, seq, p.length);
  return { sender, seq, ok: ref.every((v, i) => v === p[i]) };
}

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & Record<string, unknown> = {}, ...kids: (Node | string)[]) => {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const k of kids) el.append(k);
  return el;
};

export function mountLab(root: HTMLElement): () => void {
  const settings: LabSettings = { ...radio.settings, ...loadPrefs() };
  let alive = true;
  const cleanups: (() => void)[] = [];
  const senderId = (() => {
    const k = 'modemLab.sender';
    let v = Number(localStorage.getItem(k));
    if (!v) {
      v = 1 + Math.floor(Math.random() * 254);
      localStorage.setItem(k, String(v));
    }
    return v;
  })();

  const carrier = () => settings.modem.carrierHz;
  const demodNow = () => radio.demodFor(carrier());
  let seq = 0;
  let autoTimer = 0;
  const stats = { sent: 0, ok: 0, crc: 0, header: 0 };
  const peers = new Map<number, { got: Set<number>; min: number; max: number }>();

  root.innerHTML = '';
  const startBtn = h('button', { className: 'big primary' }, 'Tap to start (allows microphone)');
  const info = h('div', { className: 'info' }, `Device ID ${senderId.toString(16).padStart(2, '0').toUpperCase()}`);

  const txPill = h('span', { className: 'pill' }, 'idle');
  const meter = h('div', { className: 'meter' }, h('div', { className: 'fill' }));
  const levelTxt = h('span', { className: 'mono' }, '-∞ dB');
  const corrTxt = h('span', { className: 'mono' }, 'corr 0.00');
  const statusRow = h('div', { className: 'row status' }, txPill, meter, levelTxt, corrTxt);

  const wf = h('canvas', { className: 'wf', width: 400, height: 140 });
  const cons = h('canvas', { className: 'cons', width: 160, height: 160 });
  const frameInfo = h('pre', { className: 'frameinfo' }, 'No frames yet.');
  const vis = h('div', { className: 'row vis' }, cons, frameInfo);

  const textIn = h('input', { type: 'text', placeholder: 'Message…', maxLength: 200 });
  const sendBtn = h('button', { className: 'primary' }, 'Send');
  const pingBtn = h('button', {}, 'Send test packet');
  const autoBtn = h('button', {}, '▶ Auto test');
  const durTxt = h('span', { className: 'hint' });
  const sendRow = h('div', { className: 'row' }, textIn, sendBtn);
  const testRow = h('div', { className: 'row' }, pingBtn, autoBtn, durTxt);

  const statsEl = h('pre', { className: 'stats' });
  const log = h('div', { className: 'log' });

  // settings
  const sel = (label: string, value: string | number, opts: [string | number, string][], on: (v: string) => void) => {
    const s = h('select');
    for (const [v, t] of opts) s.append(h('option', { value: String(v), textContent: t, selected: String(v) === String(value) }));
    s.onchange = () => on(s.value);
    return h('label', {}, h('span', {}, label), s);
  };
  const rebuild = () => {
    saveSettings(settings);
    radio.setCarriers([carrier()]);
    updateDuration();
  };
  const settingsBox = h(
    'details',
    { className: 'settings' },
    h('summary', {}, '⚙️ Settings (all phones must use the same tone + speed)'),
    sel('Tone (carrier)', settings.modem.carrierHz, [[900, '900 Hz (mellow)'], [1200, '1200 Hz'], [1500, '1500 Hz (default)'], [1800, '1800 Hz'], [2200, '2200 Hz (bright)']], (v) => {
      settings.modem.carrierHz = Number(v);
      rebuild();
    }),
    sel('Speed (baud)', settings.modem.baud, [[150, '150 (slow, robust)'], [250, '250'], [300, '300 (default)'], [400, '400'], [500, '500 (fast)']], (v) => {
      settings.modem.baud = Number(v);
      rebuild();
    }),
    sel('Volume', settings.audio.volume, [[0.3, '30%'], [0.5, '50%'], [0.7, '70%'], [1, '100%']], (v) => {
      settings.audio.volume = Number(v);
      rebuild();
    }),
    sel('Preset', '', [['', 'Choose a preset…'], ...Object.keys(AUDIO_PRESETS).map((k) => [k, k] as [string, string])], (v) => {
      if (!v) return;
      Object.assign(settings.audio, AUDIO_PRESETS[v]);
      rebuild();
      addLog(`Preset "${v}" applied. Restart the app (close and reopen) so the mic picks it up.`, 'tx');
    }),
    sel('Mic processing (echo cancel)', String(settings.audio.micProcessing), [['false', 'Off (best for Android)'], ['true', 'On (iPhone loudspeaker)']], (v) => {
      settings.audio.micProcessing = v === 'true';
      rebuild();
      addLog('Mic processing changes take effect after reopening the app.', 'tx');
    }),
    sel('Mic while sending', settings.audio.micMode, [['keep', 'Keep on'], ['mute', 'Mute track'], ['stop', 'Stop & restart (iPhone fix?)']], (v) => {
      settings.audio.micMode = v as AudioSettings['micMode'];
      rebuild();
    }),
    sel('Sound output', settings.audio.txOutput, [['webaudio', 'Web Audio'], ['element', 'Audio element (plays even on iPhone silent mode)']], (v) => {
      settings.audio.txOutput = v as AudioSettings['txOutput'];
      rebuild();
    }),
    sel('iOS audio session', settings.audio.sessionMode, [['auto', 'Auto'], ['pr', 'Play-and-record'], ['switch', 'Playback while sending']], (v) => {
      settings.audio.sessionMode = v as AudioSettings['sessionMode'];
      rebuild();
    }),
    sel('Equaliser', settings.eqHalfTaps, [[2, 'Short (5 taps)'], [6, 'Normal (13 taps)'], [10, 'Long (21 taps, echoey rooms)']], (v) => {
      settings.eqHalfTaps = Number(v);
      rebuild();
    }),
    sel('Detect threshold', settings.threshold, [[0.2, '0.20 (sensitive)'], [0.3, '0.30'], [0.45, '0.45 (strict)']], (v) => {
      settings.threshold = Number(v);
      rebuild();
    }),
    sel('Test packet size', settings.testSize, [[16, '16 bytes'], [40, '40 bytes'], [100, '100 bytes'], [200, '200 bytes']], (v) => {
      settings.testSize = Number(v);
      rebuild();
    }),
    sel('Auto test every', settings.autoInterval, [[3, '3 s'], [5, '5 s'], [8, '8 s'], [15, '15 s']], (v) => {
      settings.autoInterval = Number(v);
      rebuild();
    }),
  );

  const wavBtn = h('button', {}, '💾 Save last 20 s of mic audio');
  const selfBtn = h('button', {}, '🧪 Offline self-test');
  const resetBtn = h('button', {}, 'Reset counters');
  const tools = h('div', { className: 'row wrap' }, wavBtn, selfBtn, resetBtn);
  const diag = h('pre', { className: 'diag' });

  const main = h('main', {}, h('h2', {}, '🔊 Modem Lab'), startBtn, info, statusRow, wf, vis, sendRow, testRow, statsEl, settingsBox, tools, diag, h('h3', {}, 'Received'), log);
  root.append(main);

  function updateDuration() {
    durTxt.textContent = `${settings.testSize} B ≈ ${frameDurationSec(settings.testSize, settings.modem).toFixed(1)} s on air`;
  }
  updateDuration();


  function renderStats() {
    let s = `Sent ${stats.sent} · Received OK ${stats.ok} · CRC fail ${stats.crc} · Header fail ${stats.header}`;
    for (const [id, p] of peers) {
      const expected = p.max - p.min + 1;
      const loss = expected > 0 ? 100 * (1 - p.got.size / expected) : 0;
      s += `\nFrom ${id.toString(16).padStart(2, '0').toUpperCase()}: got ${p.got.size}/${expected} test packets (loss ${loss.toFixed(0)}%)`;
    }
    statsEl.textContent = s;
  }
  renderStats();

  function addLog(text: string, cls: string) {
    const line = h('div', { className: `entry ${cls}` }, `${new Date().toLocaleTimeString()}  ${text}`);
    log.prepend(line);
    while (log.childElementCount > 80) log.lastElementChild?.remove();
  }

  function drawConstellation(f: FrameResult) {
    const g = cons.getContext('2d')!;
    const W = cons.width;
    g.fillStyle = '#04141f';
    g.fillRect(0, 0, W, W);
    g.strokeStyle = '#1d4660';
    g.beginPath();
    g.moveTo(W / 2, 0);
    g.lineTo(W / 2, W);
    g.moveTo(0, W / 2);
    g.lineTo(W, W / 2);
    g.stroke();
    g.fillStyle = f.ok ? '#5effc4' : '#ff7a6b';
    const sc = W / 3;
    const c = f.constellation;
    for (let i = 0; i < c.length; i += 2) g.fillRect(W / 2 + c[i] * sc - 1, W / 2 - c[i + 1] * sc - 1, 2, 2);
  }

  function onFrame(f: FrameResult) {
    drawConstellation(f);
    frameInfo.textContent =
      `${f.ok ? '✅ OK' : f.error === 'crc' ? '❌ CRC fail' : '⚠️ header fail'}  ${f.payloadLen ?? '?'} B\n` +
      `SNR   ${f.snrDb.toFixed(1)} dB\ncorr  ${f.corr.toFixed(2)}\nlevel ${(20 * Math.log10(f.level + 1e-12)).toFixed(1)} dB\n` +
      `freq  ${f.freqOffsetHz.toFixed(2)} Hz\ndrift ${f.timingDriftPpm.toFixed(0)} ppm`;
    if (!f.ok) {
      if (f.error === 'crc') stats.crc++;
      else stats.header++;
      addLog(`✗ ${f.error} fail (SNR ${f.snrDb.toFixed(1)} dB, corr ${f.corr.toFixed(2)})`, 'bad');
      renderStats();
      return;
    }
    stats.ok++;
    const p = f.payload!;
    if (p[0] === MSG_TEST && p.length >= 4) {
      const v = verifyTestPayload(p);
      if (v.sender !== senderId) {
        let peer = peers.get(v.sender);
        if (!peer) peers.set(v.sender, (peer = { got: new Set(), min: v.seq, max: v.seq }));
        peer.got.add(v.seq);
        peer.min = Math.min(peer.min, v.seq);
        peer.max = Math.max(peer.max, v.seq);
      }
      addLog(`✓ test #${v.seq} from ${v.sender.toString(16).toUpperCase()} ${p.length} B ${v.ok ? '' : '(content mismatch!)'} SNR ${f.snrDb.toFixed(1)} dB`, v.ok ? 'ok' : 'bad');
    } else if (p[0] === MSG_TEXT) {
      const text = new TextDecoder().decode(p.subarray(2));
      addLog(`💬 ${p[1].toString(16).toUpperCase()}: ${text}  (SNR ${f.snrDb.toFixed(1)} dB)`, 'ok msg');
    } else {
      addLog(`✓ ${p.length} B unknown payload`, 'ok');
    }
    renderStats();
  }

  async function send(payload: Uint8Array) {
    if (!radio.started || radio.transmitting) return;
    stats.sent++;
    renderStats();
    try {
      await radio.send(payload, carrier());
    } catch (e) {
      addLog(`TX error: ${e}`, 'bad');
    }
  }

  async function waitClear(maxMs: number) {
    const t0 = performance.now();
    while (demodNow()?.busy && performance.now() - t0 < maxMs) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 50 + Math.random() * 400));
  }

  sendBtn.onclick = async () => {
    const t = textIn.value.trim();
    if (!t) return;
    const body = new TextEncoder().encode(t).subarray(0, 250);
    const p = new Uint8Array(2 + body.length);
    p[0] = MSG_TEXT;
    p[1] = senderId;
    p.set(body, 2);
    textIn.value = '';
    addLog(`→ sending "${t}"`, 'tx');
    await send(p);
  };
  pingBtn.onclick = async () => {
    seq = (seq + 1) & 0xffff;
    addLog(`→ test #${seq} (${settings.testSize} B)`, 'tx');
    await send(makeTestPayload(senderId, seq, settings.testSize));
  };
  autoBtn.onclick = () => {
    if (autoTimer) {
      clearTimeout(autoTimer);
      autoTimer = 0;
      autoBtn.textContent = '▶ Auto test';
      return;
    }
    autoBtn.textContent = '⏸ Stop auto';
    const tick = async () => {
      await waitClear(8000);
      if (!autoTimer || !alive) return;
      seq = (seq + 1) & 0xffff;
      await send(makeTestPayload(senderId, seq, settings.testSize));
      if (autoTimer) autoTimer = window.setTimeout(tick, settings.autoInterval * 1000 * (0.8 + Math.random() * 0.4));
    };
    autoTimer = window.setTimeout(tick, 200);
  };
  resetBtn.onclick = () => {
    stats.sent = stats.ok = stats.crc = stats.header = 0;
    peers.clear();
    renderStats();
  };
  wavBtn.onclick = async () => {
    const io = radio.io;
    if (!io) return;
    const blob = encodeWav(io.recentAudio(20), io.sampleRate);
    const name = `modem-${settings.modem.carrierHz}Hz-${settings.modem.baud}bd-${Math.round(io.sampleRate)}-${Date.now()}.wav`;
    const file = new File([blob], name, { type: 'audio/wav' });
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (nav.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return;
      } catch {
        /* fall through to download */
      }
    }
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    a.remove();
  };
  selfBtn.onclick = () => {
    const fs = radio.sampleRate;
    const pay = makeTestPayload(senderId, 9999, settings.testSize);
    const t0 = performance.now();
    const wave = modulate(pay, fs, settings.modem);
    const t1 = performance.now();
    const d = new Demodulator(fs, settings.modem, { eqHalfTaps: settings.eqHalfTaps });
    let res: FrameResult | null = null;
    d.onFrame = (f) => (res = f);
    const pad = new Float32Array(Math.round(fs * 0.3));
    d.push(pad);
    for (let i = 0; i < wave.length; i += 1024) d.push(wave.subarray(i, i + 1024).map((v) => v * 0.1 + (Math.random() - 0.5) * 0.02));
    d.push(new Float32Array(fs));
    const t2 = performance.now();
    const r = res as FrameResult | null;
    const air = wave.length / fs;
    addLog(
      `🧪 self-test ${r?.ok ? 'PASS' : 'FAIL'} — modulate ${(t1 - t0).toFixed(0)} ms, demod ${(t2 - t1).toFixed(0)} ms for ${air.toFixed(1)} s audio (${(((t2 - t1) / 1000 / (air + 1.3)) * 100).toFixed(1)}% CPU)`,
      r?.ok ? 'ok' : 'bad',
    );
  };

  // waterfall + meters
  const wfCtx = wf.getContext('2d')!;
  let freqData: Float32Array<ArrayBuffer> | null = null;
  function frame() {
    if (!alive) return;
    requestAnimationFrame(frame);
    const io = radio.io;
    if (!io?.analyser) return;
    const an = io.analyser;
    if (!freqData || freqData.length !== an.frequencyBinCount) freqData = new Float32Array(an.frequencyBinCount);
    an.getFloatFrequencyData(freqData);
    const W = wf.width;
    const H = wf.height;
    wfCtx.drawImage(wf, 0, 0, W, H - 1, 0, 1, W, H - 1);
    const maxHz = 4000;
    const binHz = io.sampleRate / an.fftSize;
    const row = wfCtx.createImageData(W, 1);
    for (let x = 0; x < W; x++) {
      const b = Math.min(freqData.length - 1, Math.floor(((x / W) * maxHz) / binHz));
      const db = freqData[b];
      const v = Math.max(0, Math.min(1, (db + 110) / 80));
      row.data[x * 4] = Math.floor(255 * Math.max(0, v * 2 - 1));
      row.data[x * 4 + 1] = Math.floor(255 * v);
      row.data[x * 4 + 2] = Math.floor(80 + 175 * v);
      row.data[x * 4 + 3] = 255;
    }
    wfCtx.putImageData(row, 0, 0);
    // carrier marker
    const cx = (settings.modem.carrierHz / maxHz) * W;
    wfCtx.fillStyle = 'rgba(255,220,0,0.8)';
    wfCtx.fillRect(cx - 1, 0, 2, 4);
    const db = 20 * Math.log10(radio.level + 1e-9);
    (meter.firstChild as HTMLElement).style.width = `${Math.max(0, Math.min(100, ((db + 80) / 80) * 100))}%`;
    levelTxt.textContent = `${db.toFixed(0)} dBFS`;
    const demod = demodNow();
    if (demod) {
      corrTxt.textContent = `corr ${demod.corrPeak.toFixed(2)}${demod.busy ? ' · busy' : ''}`;
      demod.corrPeak *= 0.9;
    }
  }

  const showDiag = () => {
    const io = radio.io!;
    const track = (io as unknown as { stream: MediaStream | null }).stream?.getAudioTracks()[0];
    const ts = track?.getSettings?.() ?? {};
    diag.textContent =
      `sample rate ${io.sampleRate} Hz · ${io.ctx?.audioWorklet ? 'AudioWorklet' : 'ScriptProcessor'}\n` +
      `mic: echoCancel=${ts.echoCancellation} noiseSupp=${ts.noiseSuppression} AGC=${ts.autoGainControl} rate=${ts.sampleRate ?? '?'}\n` +
      `audioSession API: ${'audioSession' in navigator ? 'yes' : 'no'} · standalone: ${matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone ? 'yes' : 'no'}\n` +
      (io.lastError ? `note: ${io.lastError}\n` : '') +
      navigator.userAgent;
  };
  const onStarted = () => {
    startBtn.remove();
    txPill.textContent = 'listening';
    txPill.className = 'pill rx';
    radio.setCarriers([carrier()]);
    showDiag();
    requestAnimationFrame(frame);
  };
  cleanups.push(radio.onFrame((f, hz) => hz === carrier() && onFrame(f)));
  cleanups.push(
    radio.onTx((tx) => {
      txPill.textContent = tx ? 'SENDING' : 'listening';
      txPill.className = tx ? 'pill tx' : 'pill rx';
    }),
  );
  if (radio.started) onStarted();
  startBtn.onclick = async () => {
    startBtn.disabled = true;
    startBtn.textContent = 'Starting…';
    try {
      await radio.start();
      onStarted();
    } catch (e) {
      startBtn.disabled = false;
      startBtn.textContent = 'Tap to start (allows microphone)';
      addLog(`Start failed: ${e}`, 'bad');
    }
  };
  return () => {
    alive = false;
    if (autoTimer) clearTimeout(autoTimer);
    autoTimer = 0;
    cleanups.forEach((f) => f());
  };
}
