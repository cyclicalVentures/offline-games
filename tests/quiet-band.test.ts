import { afterEach, expect, it, vi } from 'vitest';
import { Demodulator } from '../src/modem/demodulator';
import { modulate } from '../src/modem/modulator';
import { CARRIER_OPTIONS, RATE_LADDER, DEFAULT_PARAMS } from '../src/modem/params';
import { lowpassTap } from '../src/modem/pulse';
import { channelFrequencies } from '../src/net/link';
import { loadPlayerId, loadPlayerName, loadRadioSettings, savePlayerName, saveRadioSettings } from '../src/settings';

afterEach(() => vi.unstubAllGlobals());

it('keeps the installation ID across name edits and preserves an existing player name', () => {
  const data = new Map([['sonar.callSign', 'Wren']]);
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
  const id = loadPlayerId();
  expect(id).toBeGreaterThan(0);
  expect(Number(data.get('player.id'))).toBe(id);
  expect(loadPlayerName()).toBe('Wren');
  savePlayerName('  Zoë 🐙  ');
  expect(loadPlayerName()).toBe('Zoë 🐙');
  savePlayerName('🐙'.repeat(5));
  expect(loadPlayerName()).toBe('Zoë 🐙');
  savePlayerName('');
  expect(loadPlayerName()).toBe('');
  expect(loadPlayerId()).toBe(id);
});

it.each([44100, 48000])('frames have quiet edges and very little low-frequency energy at %i Hz', rate => {
  // Measure the complete, unwindowed burst, including its transition to/from silence.
  // A Blackman low-pass isolates audible splatter, including short start/stop clicks.
  const half = 96;
  const fir = Array.from({ length: half * 2 + 1 }, (_, i) => lowpassTap(i - half, 14000 / rate, half));
  for (const carrierHz of CARRIER_OPTIONS) for (const mode of ['legacy', ...RATE_LADDER] as const) {
    const wave = modulate(Uint8Array.of(0, 255, 0x5a, 13, 97, 188), rate, { ...DEFAULT_PARAMS, carrierHz }, mode);
    expect(Math.abs(wave[0]) + Math.abs(wave[wave.length - 1])).toBe(0);
    const padded = new Float32Array(wave.length + 2 * fir.length);
    padded.set(wave, fir.length);
    let total = 0, low = 0, lowPeak = 0;
    for (let i = fir.length; i < padded.length; i++) {
      let y = 0;
      for (let j = 0; j < fir.length; j++) y += padded[i - j] * fir[j];
      total += padded[i] ** 2;
      low += y * y;
      lowPeak = Math.max(lowPeak, Math.abs(y));
    }
    expect(10 * Math.log10(low / total), `low-band energy at ${carrierHz} Hz`).toBeLessThan(-85);
    expect(lowPeak, 'peak low-band transient').toBeLessThan(0.0001);
  }
});

it('keeps every session carrier above the audible starter band and rejects aliasing routes', () => {
  const freqs = channelFrequencies(4, 300);
  expect(freqs).toEqual([18500, 19100, 19700, 20300]);
  expect(channelFrequencies(2, 300, 17500)).toEqual([17500, 18100]);
  expect(() => modulate(Uint8Array.of(1), 32000, DEFAULT_PARAMS)).toThrow(/audio route/);
  expect(() => new Demodulator(32000, DEFAULT_PARAMS)).toThrow(/audio route/);
});

it('upgrades an audible legacy profile and remembers newly selected high-band settings', () => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
  const legacy = JSON.stringify({ modem: { carrierHz: 1500, fadeInMs: 0, peak: 1 }, audio: { volume: 1 } });
  data.set('radio.settings.v1', legacy);
  data.set('modemLab.settings.v1', legacy);
  const s = loadRadioSettings();
  expect(s.modem).toEqual(DEFAULT_PARAMS);
  expect(s.audio.volume).toBeLessThan(1);
  data.set('radio.settings.v1', JSON.stringify({ audio: { volume: 0.25 } }));
  expect(loadRadioSettings().audio.volume).toBe(0.25);
  s.modem.carrierHz = 17500;
  s.audio.volume = 0.4;
  saveRadioSettings(s);
  expect(loadRadioSettings()).toEqual(s);
  data.set('radio.settings.v2', legacy);
  expect(loadRadioSettings().modem.carrierHz).toBe(18500);
});
