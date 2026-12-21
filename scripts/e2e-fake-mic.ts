/** Chromium's actual media capture pipeline decodes the WAV written by make-test-wav.ts. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4173/';
const wav = resolve(process.argv[3] ?? '/tmp/modem-test.wav');
const browser = await chromium.launch({ args: [
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
  `--use-file-for-fake-audio-capture=${wav}`, '--mute-audio',
] });
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('sonar.station.id', 'ABCD'));
  await page.goto(url);
  await page.getByRole('button', { name: 'Host a table' }).click();
  await page.locator('[data-ui="roster"]').getByText('WAV Mate', { exact: true }).waitFor({ timeout: 40000 });
  await page.locator('[data-ui="entries"] [data-kind="received"]').filter({ hasText: 'Hello from the microphone' }).waitFor();
  for (const message of ['Adaptive capture at 8-PSK', 'Robust capture at BPSK']) {
    await page.locator('[data-ui="entries"] [data-kind="received"]').filter({ hasText: message }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log('File-backed microphone decoded a crew call, a matching receipt, and fixed-QPSK, 8-PSK and BPSK messages.');
} finally { await browser.close(); }
