/** Exercise the published app shell and independent phones connected only by acoustic PCM. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { connectAudio } from './virtual-phones';

const url = process.argv[2] ?? 'http://localhost:4173/';
const chrome = await chromium.launch();
const safari = await webkit.launch();
const errors: string[] = [];
const pages: Page[] = [];

async function offlineOpening(page: Page) {
  pages.push(page);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.context().setOffline(true);
  await page.getByRole('link', { name: 'Play Opening Watch' }).click();
  await page.getByRole('heading', { name: 'Opening Watch' }).waitFor();
}

async function order(page: Page, dest: number, action: number, leave?: number, post?: number) {
  await page.getByLabel('Destination', { exact: true }).selectOption(String(dest), { timeout: 65000 });
  await page.getByLabel('Ship action', { exact: true }).selectOption(String(action));
  if (leave !== undefined) await page.getByLabel('Bots ashore at departure').selectOption(String(leave));
  if (post !== undefined) await page.getByLabel('Bots ashore on arrival').selectOption(String(post));
  await page.getByRole('button', { name: 'Lock orders' }).click();
}

async function planLocal(page: Page) {
  await page.getByLabel('Number of captains').selectOption('2');
  await page.getByRole('button', { name: 'Start pass-and-play' }).click();
  const ready = page.getByRole('button', { name: 'Show my orders' });
  await ready.click();
  await order(page, 2, 1, undefined, 1);
  await page.reload();
  await page.getByRole('heading', { name: 'Pass to Gold' }).waitFor();
  assert.equal(await page.getByLabel('Destination', { exact: true }).count(), 0);
  await ready.click();
  await order(page, 4, 1, undefined, 2);
  await ready.click();
  await order(page, 6, 2, 1);
  await ready.click();
  await order(page, 4, 0, 2, 2);
  await page.getByRole('heading', { name: 'Blue wins' }).waitFor();
  assert.deepEqual(await page.locator('.ow-results-list b').allTextContents(), ['7 VP', '2 VP']);
  console.log('Pass-and-play finished 7–2 after an offline reload between private orders.');
}

try {
  const local = await chrome.newPage({ viewport: { width: 375, height: 812 } });
  await offlineOpening(local);
  await planLocal(local);
  await local.close();
  const host = await chrome.newPage({ viewport: { width: 390, height: 844 } });
  const crew = await safari.newPage({ viewport: { width: 375, height: 812 } });
  await Promise.all([offlineOpening(host), offlineOpening(crew)]);
  await Promise.all([connectAudio(host, crew), connectAudio(crew, host)]);
  for (const [page, name] of [[host, 'Blue'], [crew, 'Gold']] as const) {
    await page.getByRole('tab', { name: 'Nearby phones' }).click();
    await page.getByLabel('Call sign').fill(name);
  }
  await host.getByRole('button', { name: 'Host a table' }).click();
  await crew.getByRole('button', { name: 'Join a table' }).click();
  await host.getByRole('button', { name: 'Start watch' }).click({ timeout: 65000 });
  // Simultaneously lock inputs on two independent browser processes with the network offline.
  await Promise.all([order(host, 2, 1, undefined, 1), order(crew, 4, 1, undefined, 2)]);
  await Promise.all([host, crew].map(page => page.getByText('Round 2 of 2', { exact: true }).waitFor({ timeout: 120000 })));
  await Promise.all([order(host, 6, 2, 1), order(crew, 4, 0, 2, 2)]);
  for (const page of [host, crew]) {
    await page.getByRole('heading', { name: 'Blue wins' }).waitFor({ timeout: 120000 });
    assert.deepEqual(await page.locator('.ow-results-list b').allTextContents(), ['7 VP', '2 VP']);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  }
  assert.deepEqual(errors, []);
  console.log('Two offline browsers, Chromium and WebKit, played the same two rounds over acoustic PCM and both finished 7–2.');
} catch (error) {
  for (const page of pages.filter(p => !p.isClosed())) console.error(page.context().browser()?.browserType().name(),
    (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 1800));
  throw error;
} finally { await Promise.all([chrome.close(), safari.close()]); }
