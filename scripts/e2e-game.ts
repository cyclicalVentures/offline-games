/** Use the same installed, offline game and audio entry points that captains use. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Browser, type Page } from 'playwright-core';
import { connectAudio, installMicrophone } from './virtual-phones';

const args = process.argv.slice(2);
const url = args.find(arg => !arg.startsWith('--')) ?? 'http://localhost:4173/';
const runLocal = !args.includes('--audio');
const runAudio = !args.includes('--local');
const roundLimit = Number(args.find(arg => arg.startsWith('--rounds='))?.split('=')[1] ?? 8);
assert.ok(Number.isInteger(roundLimit) && roundLimit >= 1 && roundLimit <= 8);
const phones: Page[] = [];
const errors: string[] = [];
const chrome = await chromium.launch();
const safari = await webkit.launch();
const overAir = { timeout: 150_000 };

async function offlinePhone(browser: Browser, width: number, height: number) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, reducedMotion: 'reduce' });
  phones.push(page);
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(url);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.context().setOffline(true);
  await page.reload();
  await page.getByTestId('set-sail').waitFor();
  return page;
}

async function fitsPhone(page: Page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'Horizontal page overflow');
  assert.equal(await page.locator('select').count(), 0, 'Game controls must be directly accessible on a phone');
}

async function asSuggested(page: Page) {
  await page.getByTestId('suggest-order').click(overAir);
  await page.getByTestId('seal-orders').click();
}

async function localVoyage() {
  const phone = await offlinePhone(chrome, 375, 667);
  await phone.getByRole('button', { name: 'How to play' }).click();
  await phone.getByRole('dialog').getByText('Read the beats').waitFor();
  await phone.keyboard.press('Escape');
  await phone.getByTestId('set-sail').click();
  await phone.getByTestId('captain-count-3').click();
  await phone.getByTestId('bonus-0').click();
  await phone.getByTestId('start-local').click();
  for (let round = 1; round <= 8; round++) {
    for (let seat = 0; seat < 3; seat++) {
      await phone.getByTestId('open-orders').click();
      if (round === 1 && seat === 0) {
        await fitsPhone(phone);
        await phone.getByRole('button', { name: 'Inspect', exact: true }).click();
        await phone.getByTestId('site-2').click();
        await phone.getByRole('dialog').getByRole('heading', { name: 'Station 1' }).waitFor();
        await phone.keyboard.press('Escape');
        await phone.getByRole('button', { name: 'Sail', exact: true }).click();
        await phone.getByTestId('site-2').click();
        await phone.getByTestId('action-lift').click();
        assert.match(await phone.locator('.ll-order-preview').innerText(), /Beat 2/);
        await phone.getByTestId('seal-orders').click();
        await phone.reload();
        await phone.getByTestId('open-orders').waitFor();
        assert.equal(await phone.getByTestId('site-2').count(), 0, 'Handoff must hide the last order after reload');
      } else if (round === 1 && seat === 1) {
        await phone.getByTestId('site-4').click();
        await phone.getByTestId('crew-build').click();
        await phone.getByTestId('build-gate').click();
        await phone.getByRole('button', { name: 'Back to orders' }).click();
        await phone.getByTestId('seal-orders').click();
      } else if (round === 2 && seat === 0) {
        await phone.getByTestId('crew-build').click();
        await phone.getByTestId('board-bot').click();
        await phone.getByRole('button', { name: 'Back to orders' }).click();
        await phone.getByTestId('boost').click();
        await phone.getByTestId('site-9').click();
        await phone.getByTestId('site-5').click();
        await phone.getByTestId('action-jam').click();
        await phone.getByTestId('jam-target-1').click();
        assert.match(await phone.locator('.ll-order-preview').innerText(), /2 energy/);
        await phone.getByTestId('seal-orders').click();
      } else {
        await asSuggested(phone);
      }
    }
    await phone.getByTestId('reveal-round').click();
    await phone.getByRole('heading', { name: 'Round ' + round + ' reveal' }).waitFor();
    if (round === 1) {
      await phone.getByRole('button', { name: 'Show beat 2' }).click();
      await phone.getByText(/Blue captured Station 1/i).first().waitFor();
      await phone.getByTestId('skip-reveal').click();
    }
    await phone.getByTestId('next-round').click();
  }
  await phone.getByTestId('new-voyage').waitFor();
  assert.equal(await phone.locator('.ll-ranking li').count(), 3);
  await phone.getByTestId('new-voyage').click();
  await phone.getByTestId('set-sail').click();
  await phone.getByTestId('captain-count-6').click();
  await phone.getByTestId('three-chart-campaign').click();
  await phone.getByTestId('start-local').click();
  await phone.getByTestId('open-orders').click();
  assert.equal(await phone.locator('[data-site]').count(), 19);
  await fitsPhone(phone);
  await phone.getByTestId('ship-intel').click();
  await phone.getByRole('dialog').getByText('Azure', { exact: true }).waitFor();
  console.log('Offline pass-and-play completed eight rounds, kept a sealed order across reload, and opened a six-captain campaign.');
  await phone.close();
}

async function nearbyVoyage() {
  const [host, first, second] = await Promise.all([offlinePhone(chrome, 390, 844), offlinePhone(safari, 375, 812), offlinePhone(chrome, 360, 760)]);
  const fleet = [host, first, second], names = ['Bridge', 'Wren', 'Pip'];
  await Promise.all(fleet.map((page, i) => connectAudio(page, ...fleet.filter((_, j) => i !== j))));
  for (let i = 0; i < fleet.length; i++) {
    const page = fleet[i];
    await page.getByTestId('set-sail').click();
    await page.getByTestId('mode-acoustic').click();
    if (i) await page.getByRole('button', { name: 'Join a table', exact: true }).click();
    await page.getByLabel('Captain’s name').fill(names[i]);
    await page.getByTestId(i ? 'join-table' : 'open-table').click();
    await host.locator('.ll-roster').getByText(names[i], { exact: true }).waitFor(overAir);
  }
  await host.getByTestId('start-host').click();
  for (let round = 1; round <= roundLimit; round++) {
    if (round === 3) {
      // Hold the last seat open while the host and one sealed guest reopen the PWA.
      await asSuggested(host);
      await asSuggested(first);
      const confirmed = host.locator('.ll-seals li').filter({ hasText: 'Wren' }).getByText('Sealed', { exact: true });
      await confirmed.waitFor(overAir);
      await host.reload();
      await installMicrophone(host);
      await host.getByTestId('set-sail').click();
      await host.getByTestId('mode-acoustic').click();
      await host.getByTestId('resume-host').click();
      await confirmed.waitFor(overAir);
      await first.reload();
      await installMicrophone(first);
      await first.getByTestId('set-sail').click();
      await first.getByTestId('mode-acoustic').click();
      await first.getByRole('button', { name: 'Join a table', exact: true }).click();
      await first.getByLabel('Captain’s name').fill('Wren');
      await first.getByTestId('join-table').click();
      await first.getByRole('heading', { name: 'Orders sealed' }).waitFor(overAir);
      await asSuggested(second);
    } else {
      await Promise.all(fleet.map(asSuggested));
    }
    const logs = await Promise.all(fleet.map(async page => {
      await page.getByRole('heading', { name: 'Round ' + round + ' reveal' }).waitFor(overAir);
      await page.getByTestId('next-round').waitFor();
      const log = await page.locator('.ll-log-list').textContent();
      await page.getByTestId('next-round').click();
      return log;
    }));
    assert.ok(logs[0], 'An empty reveal cannot confirm a shared outcome');
    assert.deepEqual(logs, [logs[0], logs[0], logs[0]], 'The three captains must see the same resolved events');
    console.log('Three acoustic phones agreed on round ' + round);
  }
  if (roundLimit === 8) {
    const rankings = await Promise.all(fleet.map(async page => {
      await page.getByTestId('new-voyage').waitFor();
      await fitsPhone(page);
      return page.locator('.ll-ranking').innerText();
    }));
    assert.deepEqual(rankings, [rankings[0], rankings[0], rankings[0]]);
    console.log('Chromium and WebKit finished the same eight-round voyage over speaker PCM while offline.\n' + rankings[0]);
  }
}

try {
  if (runLocal) await localVoyage();
  if (runAudio) await nearbyVoyage();
  assert.deepEqual(errors, []);
} catch (error) {
  for (const page of phones.filter(p => !p.isClosed())) {
    const state = await page.locator('body').innerText({ timeout: 2000 }).catch(() => 'Browser closed.');
    console.error(page.context().browser()?.browserType().name(), state.replace(/\s+/g, ' ').slice(0, 1700));
  }
  throw error;
} finally {
  await Promise.all([chrome.close(), safari.close()]);
}
