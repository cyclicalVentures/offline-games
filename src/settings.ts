/** Persisted radio settings shared by the Modem Lab and the games. */
import { AudioSettings, DEFAULT_AUDIO } from './audio/audio-io';
import { DEFAULT_PARAMS, ModemParams } from './modem/params';

export interface RadioSettings {
  modem: ModemParams;
  audio: AudioSettings;
  eqHalfTaps: number;
  threshold: number;
}

const KEY = 'radio.settings.v1';

export function loadRadioSettings(): RadioSettings {
  const d: RadioSettings = { modem: { ...DEFAULT_PARAMS }, audio: { ...DEFAULT_AUDIO }, eqHalfTaps: 6, threshold: 0.3 };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem('modemLab.settings.v1') || '{}');
    return {
      ...d,
      eqHalfTaps: s.eqHalfTaps ?? d.eqHalfTaps,
      threshold: s.threshold ?? d.threshold,
      modem: { ...d.modem, ...(s.modem || {}) },
      audio: { ...d.audio, ...(s.audio || {}) },
    };
  } catch {
    return d;
  }
}

export function saveRadioSettings(s: RadioSettings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function loadString(key: string, def = ''): string {
  return localStorage.getItem(key) ?? def;
}
export function saveString(key: string, v: string) {
  localStorage.setItem(key, v);
}
