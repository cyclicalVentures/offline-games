/** End-to-end: Chromium with a WAV file as the microphone; checks the lab decodes it. */
import { chromium } from 'playwright-core';
import { homedir } from 'node:os';

const url = process.argv[2] ?? 'http://localhost:4173/';
const wav = process.argv[3] ?? '/tmp/modem-test.wav';
const browser = await chromium.launch({
  executablePath: `${homedir()}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`,
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${wav}`,
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const page = await browser.newPage();
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url);
console.log('version label:', await page.textContent('.ver'));
await page.click('button.big');
await page.waitForTimeout(9000);
console.log('diag:', (await page.textContent('.diag'))?.split('\n').slice(0, 2).join(' | '));
console.log('stats:', await page.textContent('.stats'));
console.log('log:', (await page.$$eval('.entry', (els) => els.map((e) => e.textContent))).slice(0, 6));
console.log('frame:', (await page.textContent('.frameinfo'))?.replace(/\n/g, ' | '));
// self-test button
await page.click('text=Offline self-test');
await page.waitForTimeout(500);
console.log('selftest:', (await page.$$eval('.entry', (els) => els.map((e) => e.textContent)))[0]);
console.log('errors:', errors);
await browser.close();
