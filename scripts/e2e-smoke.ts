/** Smoke test: home -> Four Fathoms host lobby -> back -> Modem Lab self-test. Fake mic. */
import { chromium } from 'playwright-core';
import { homedir } from 'node:os';

const url = process.argv[2] ?? 'http://localhost:4173/';
const browser = await chromium.launch({
  executablePath: `${homedir()}/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome`,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url);
await page.fill('label.name input', 'Kenneth');
await page.click('text=Four Fathoms');
await page.click('text=Host a game');
await page.click('text=Tap to enable sound');
await page.waitForSelector('text=Waiting for opponent');
console.log('lobby:', (await page.textContent('main'))?.replace(/\s+/g, ' ').slice(0, 160));
await page.screenshot({ path: '/tmp/four-lobby.png' });
await page.click('text=Leave');
await page.click('h1.home');
await page.click('text=Modem Lab');
await page.click('text=Offline self-test');
await page.waitForTimeout(400);
console.log('lab:', (await page.$$eval('.entry', (els) => els.map((e) => e.textContent)))[0]);
console.log('url hash unchanged:', JSON.stringify(new URL(page.url()).hash));
console.log('errors:', errors);
await browser.close();
