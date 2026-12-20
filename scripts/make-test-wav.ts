/** Writes a 48 kHz WAV containing modem frames, for fake-mic browser tests and for listening. */
import { writeFileSync } from 'node:fs';
import { modulate } from '../src/modem/modulator';
import { DEFAULT_PARAMS } from '../src/modem/params';
import { encodeWavNode } from './wav';

const out = process.argv[2] ?? '/tmp/modem-test.wav';
const fs = 48000;
const text = new TextEncoder().encode('hello from wav');
const msg = new Uint8Array(2 + text.length);
msg[0] = 0x4d;
msg[1] = 0x42;
msg.set(text, 2);
const frame = modulate(msg, fs, { ...DEFAULT_PARAMS, peak: 0.5 });
const gap = new Float32Array(fs * 1);
const all = new Float32Array(gap.length * 2 + frame.length);
all.set(gap, 0);
all.set(frame, gap.length);
for (let i = 0; i < all.length; i++) all[i] += (Math.random() - 0.5) * 0.01;
writeFileSync(out, encodeWavNode(all, fs));
console.log('wrote', out, (all.length / fs).toFixed(2), 's');
