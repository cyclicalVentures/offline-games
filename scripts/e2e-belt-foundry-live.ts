/** Full production launcher with Mercury's real clock, seat, receipts and IndexedDB. */
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const base = process.argv.find((s) => s.startsWith('http')) ?? 'http://127.0.0.1:4249/';
const folder = process.env.BELT_SHOTS;
if (folder) await mkdir(folder, { recursive: true });
const browser = await chromium.launch();
const errors: string[] = [];
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => {
    console.error('Page error', e);
    errors.push(e.message);
  });
  const action = (key: string) => page.locator('[data-do="' + key + '"]:not([inert] *):visible').first();
  const tap = (key: string) => action(key).tap();
  const shot = async (name: string) => {
    await page.waitForTimeout(350);
    if (folder) await page.screenshot({ path: folder + '/' + name + '.png', animations: 'disabled' });
    const problems = await page.evaluate(() => {
      const bad: string[] = [];
      if (
        document.documentElement.scrollWidth > innerWidth ||
        document.documentElement.scrollHeight > innerHeight
      )
        bad.push('page');
      for (const el of document.querySelectorAll<HTMLElement>(
        '.bf .hud,.bf .orders,.bf button,.bf select,.bf input,.bf .sheet,.bf .actions',
      )) {
        if (el.closest('[inert]')) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (el.matches('button,select,input') && (r.width < 43.95 || r.height < 43.95))
          bad.push('Target ' + el.dataset.do);
        if (!el.closest('.tabs,.palette') && (r.left < -1 || r.right > innerWidth + 1))
          bad.push('Bounds ' + el.dataset.do);
      }
      return bad;
    });
    errors.push(...problems.map((p) => name + ' ' + p));
    console.log(name, (await page.locator('.bf').innerText()).replace(/\s+/g, ' ').slice(0, 165));
  };
  const tip = (text: RegExp) => action('guide').filter({ hasText: text }).waitFor({ timeout: 80000 });
  try {
    await page.goto(base);
    await page
      .locator('app-update')
      .filter({ hasText: /ready offline/i })
      .first()
      .waitFor({ state: 'attached', timeout: 18000 });
    await page.getByTestId('open-belt-foundry').tap();
    await action('solo').waitFor();
    await shot('title');
    await tap('solo');
    await tap('rivals:1');
    await page.locator('[name=seed]').fill('7');
    await shot('solo');
    await tap('start');
    await page.locator('[data-surface=map]>svg').waitFor();
    await shot('prospector');
    await tap('find');
    await page.locator('[data-do^="site:"]').filter({ hasText: /Iron/i }).first().tap();
    await tap('mine');
    await shot('approach');
    await tip(/approach the exchange/i);
    await shot('mining');
    await tap('depot');
    await tap('approach');
    await tip(/unload/i);
    await tap('cargo');
    await shot('depot');
    await tap('cargoItem:iron');
    await tap('transfer');
    await tap('close');
    await tip(/sell/i);
    await tap('page:exchange');
    await tap('good:iron');
    await shot('book');
    await tap('side:sell');
    await page.locator('[name=price]').fill('0.01');
    await tap('review');
    const credits = () =>
      page.locator('.credits').evaluate((el) => Number(el.textContent!.replaceAll(',', '')));
    const starting = await credits();
    await tap('submit');
    // Rival corporations can improve the bid before the player reaches the depot.
    const receipt = await page
      .locator('.toast')
      .filter({ hasText: /Filled 1 ·/ })
      .innerText();
    const earned = Number(receipt.match(/Filled 1 · ([0-9.]+) cr/)?.[1]);
    assert.ok(earned >= 0.01);
    await page
      .locator('.credits')
      .filter({ hasText: String(starting + earned) })
      .waitFor();
    assert.equal(await credits(), starting + earned);
    await shot('sale');
    await tap('page:build');
    await tap('part:corridor');
    await tap('place');
    await tap('materials');
    await shot('cost');
    await tap('construct');
    await page.locator('.sheet').waitFor({ state: 'hidden' });
    await tap('page:map');
    await tip(/First delivery complete/i);
    await tap('guide');
    await shot('first-delivery');
    await tap('close');
    await tap('menu');
    await tap('save');
    await page
      .getByText(/^Saved at [0-9]+:[0-9]+$/)
      .first()
      .waitFor();
    await tap('exit');
    await action('slots').waitFor();
    await page.context().setOffline(true);
    await page.reload();
    await tap('slots');
    await tap('slot:0');
    await shot('restored');
    await tap('resume');
    await tip(/First delivery complete/i);
    await tap('portfolio');
    assert.equal(await credits(), starting + earned);
    await page
      .getByText('Sell · 1/1 Iron ore · Market at 0.01 · Filled · ' + earned + ' cr · Avg ' + earned, {
        exact: true,
      })
      .waitFor();
    await shot('settled');
    await tap('close');
    await tap('menu');
    await tap('exit');
    await action('solo').waitFor();
    assert.deepEqual(errors, []);
    console.log('Real delivery, sale, construction and offline save/resume passed.');
  } catch (e) {
    console.error(
      (
        await page
          .locator('.bf')
          .innerText({ timeout: 1000 })
          .catch(() => '')
      ).slice(-750),
      errors,
    );
    if (folder) await page.screenshot({ path: folder + '/blocked.png' });
    throw e;
  }
} finally {
  await browser.close();
}
