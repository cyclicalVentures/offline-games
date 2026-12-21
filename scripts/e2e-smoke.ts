/** Run against the production preview. Bridge real speaker PCM to a virtual microphone in the other browser. */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium, webkit, type Page } from 'playwright-core';

interface Burst { rate: number; pcm: string }
declare global {
  interface Window {
    sendToOtherPhone(burst: Burst): Promise<void>;
    playIntoMic(burst: Burst): void;
  }
}

async function connectAudio(page: Page, other: Page) {
  await page.exposeFunction('sendToOtherPhone', (burst: Burst) => other.evaluate(b => window.playIntoMic(b), burst));
  await page.addScriptTag({ path: fileURLToPath(new URL('./virtual-mic.js', import.meta.url)) });
}

async function cacheAndReopen(page: Page, url: string, carrier: string) {
  await page.goto(url);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.getByLabel('Carrier', { exact: true }).selectOption(carrier);
  await page.context().setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Host a table' }).waitFor();
  await page.waitForFunction(() => Array.from(document.images).every(image => image.complete && image.naturalWidth > 0));
  assert.equal(await page.getByLabel('Carrier', { exact: true }).inputValue(), carrier);
  await page.getByRole('button', { name: 'Field guide' }).click();
  await page.getByText('Install before leaving Wi-Fi', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Close field guide' }).click();
}

const url = process.argv[2] ?? 'http://localhost:4173/';
const chrome = await chromium.launch();
const safari = await webkit.launch();
let inspected: Page[] = [];
try {
  const host = await chrome.newPage({ viewport: { width: 390, height: 844 } });
  const crew = await safari.newPage({ viewport: { width: 393, height: 852 } });
  inspected = [host, crew];
  const errors: string[] = [];
  for (const page of [host, crew]) page.on('pageerror', err => errors.push(err.message));
  await Promise.all([cacheAndReopen(host, url, '18500'), cacheAndReopen(crew, url, '18500')]);
  await Promise.all([connectAudio(host, crew), connectAudio(crew, host)]);
  await host.getByRole('button', { name: 'Run silent self-test' }).click();
  await host.locator('[data-ui="test-result"][data-passed="true"]').waitFor();
  assert.equal(await host.locator('[data-ui="roster-count"]').textContent(), '0 confirmed');
  await host.getByLabel('Your call sign').fill('Bridge');
  await host.getByRole('button', { name: 'Host a table' }).click();
  await host.getByText('Hosting as Bridge', { exact: true }).waitFor();
  await crew.getByLabel('Your call sign').fill('Wren');
  await crew.getByRole('button', { name: 'Join a table' }).click();
  await Promise.all([
    host.locator('[data-ui="roster"]').getByText('Wren', { exact: true }).waitFor({ timeout: 90000 }),
    crew.locator('[data-ui="roster"]').getByText('Bridge', { exact: true }).waitFor({ timeout: 90000 }),
  ]);
  for (const [sender, receiver, message] of [[host, crew, 'Crew aboard!'], [crew, host, 'All clear 🚢']] as const) {
    await sender.getByRole('textbox', { name: 'Test message' }).fill(message);
    await sender.getByRole('button', { name: 'Send', exact: true }).click();
    await receiver.locator('[data-ui="entries"] [data-kind="received"]').filter({ hasText: message }).first().waitFor();
  }
  await host.getByRole('button', { name: 'Stop microphone' }).click();
  await host.getByRole('button', { name: 'Host a table' }).waitFor();
  assert.deepEqual(errors, []);
  console.log('Chromium ↔ WebKit: offline reopen, silent self-test, reciprocal acoustic check, two-way UTF-8 text, stop.');
} catch (error) {
  for (const page of inspected) {
    const state = await page.locator('[data-ui="phase"], [data-ui="report"], [data-ui="error"], [data-ui="sent"], [data-ui="received"], [data-ui="entries"]').allTextContents();
    console.error(page.context().browser()?.browserType().name(), state.join(' ').replace(/\s+/g, ' ').trim());
  }
  throw error;
} finally {
  await Promise.all([chrome.close(), safari.close()]);
}
