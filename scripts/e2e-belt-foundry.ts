/** Build and run Vite preview first. Exercise the public entry, never a mount harness. */
import { chromium, webkit, type Page } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { exchangeCodes, background } from './wifi-pair';

const site = process.argv.find((s) => s.startsWith('http')) ?? 'http://127.0.0.1:4249/';
const shots = process.env.BELT_SHOTS;
const failures: string[] = [];
if (shots) await mkdir(shots, { recursive: true });
async function start(p: Page) {
  p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => {
    console.error(e);
    failures.push(e.message);
  });
  await p.goto(site);
  await p
    .locator('app-update')
    .filter({ hasText: /ready offline/i })
    .first()
    .waitFor({ state: 'attached', timeout: 18000 });
  await p.getByTestId('open-belt-foundry').click();
  await p.locator('.bf .home').waitFor();
  await p.evaluate(() => document.fonts.ready);
}
function click(p: Page, key: string) {
  return p
    .locator('[data-do="' + key + '"]:not([inert] *):visible')
    .first()
    .tap();
}
async function capture(p: Page, where: string, name = '') {
  await p.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  const problems = await p.evaluate(() => {
    const bad: string[] = [];
    if (
      document.documentElement.scrollWidth > innerWidth ||
      document.documentElement.scrollHeight > innerHeight
    )
      bad.push('page overflow');
    for (const el of document.querySelectorAll<HTMLElement>(
      '.bf .hud,.bf .orders,.bf button,.bf select,.bf input,.bf a,.bf .sheet,.bf .scroll,.bf .tools,.bf .buildbar,.bf .actions',
    )) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || el.closest('[inert]')) continue;
      const label = el.dataset.do ?? el.className;
      if (el.matches('button,select,input,a') && (r.width < 43.95 || r.height < 43.95))
        bad.push(label + ' target ' + r.width + 'x' + r.height);
      if (r.right > innerWidth + 1 || r.left < -1) {
        if (!el.closest('.palette,.tabs')) bad.push(label + ' offscreen ' + r.left + ' to ' + r.right);
      }
      if (
        el.scrollWidth > el.clientWidth + 2 &&
        !el.matches('.scroll,.tabs,input,select') &&
        !el.closest('.palette')
      )
        bad.push(label + ' overflow ' + el.scrollWidth + '/' + el.clientWidth);
    }
    return [...new Set(bad)];
  });
  if (problems.length) failures.push(where + ' ' + problems.join(', '));
  if (shots && name) await p.screenshot({ path: shots + '/' + name + '.png', animations: 'disabled' });
}
async function practice(p: Page) {
  await p.locator('.bf .home').waitFor();
  if (await p.locator('[data-do=practice]').count()) await click(p, 'practice');
}
async function match(p: Page, w: number) {
  const key = (s: string) => click(p, s);
  const check = (label: string, save = false) =>
    capture(p, w + ' live ' + label, save ? 'live-' + w + '-' + label : '');
  await start(p);
  if (w === 568) {
    await p.context().setOffline(true);
    await p.reload();
  }
  await key('solo');
  await key('rivals:1');
  await key('skill:normal');
  if (w === 568) {
    await p.locator('[name=seed]').fill('invalid');
    await key('start');
    await p.getByText('Use digits for the map seed.').waitFor();
    await check('seed warning');
  }
  await p.locator('[name=seed]').fill('7');
  await check('setup');
  await key('start');
  await p.locator('[data-surface=map]>svg').waitFor();
  await check('map', true);
  if (w === 844) {
    await background(p, true);
    await p.getByText(/Paused · Away/).waitFor();
    await background(p, false);
    await p.getByText(/Resuming in/).waitFor();
    await p.locator('.sheet').waitFor({ state: 'hidden' });
  }
  await key('skip');
  await key('race');
  await check('race', w === 390);
  await key('close');
  await key('fleet');
  await check('fleet');
  await key('close');
  await key('jobs');
  await key('job:energy');
  await check('jobs', w === 390);
  await key('close');
  await key('cargo');
  await check('cargo');
  await key('cargoItem:steel');
  await check('transfer', w === 390);
  await key('close');
  await key('page:build');
  const bots = p.locator('[data-worker]');
  assert.ok((await bots.count()) > 0);
  if (w === 844) await check('deck', true);
  await key('hull');
  const top = p.locator('[data-do^="port:"]').filter({ hasText: 'Top' }).first();
  await top.tap();
  await key('starter');
  await check('alongside', w === 844);
  await key('materials');
  assert.equal(await p.locator('[data-do="construct"]').isEnabled(), true);
  await check('ship-cost');
  await key('close');
  await key('hull');
  await p.locator('[data-do^="port:"]').filter({ hasText: 'Bottom' }).first().tap();
  await key('close');
  await check('switch-port');
  await key('hull');
  p.once('dialog', (d) => d.accept());
  await key('refit');
  await key('part:corridor');
  await key('place');
  await key('materials');
  await check('materials');
  await key('close');
  await key('page:exchange');
  await key('good:steel');
  await check('depth');
  await key('side:buy');
  await key('review');
  await check('review');
  await key('menu');
  await key('pause');
  await check('paused');
  await key('exit');
  await key('slots');
  await check('saves');
  await key('slot:0');
  await key('resume');
  await p.locator('[data-surface=map]>svg').waitFor();
  if (w === 844) {
    await key('page:build');
    await key('hull');
    await top.tap();
    // The unsubmitted corridor now survives Save & exit.
    p.once('dialog', (d) => d.accept());
    await key('starter');
    await key('materials');
    await key('construct');
    await p.getByText('Hull #2 planned').waitFor();
    await key('page:map');
    await key('fleet');
    await key('ship:2');
    await key('page:build');
    await key('materials');
    await check('new-ship', true);
    await key('close');
  }
  await key('menu');
  await key('exit');
  await p.locator('.bf .home').waitFor();
  console.log(w, 'real seat checks passed');
}
async function play(p: Page, w: number) {
  const key = (s: string) => click(p, s);
  const check = (label: string, name = '') => capture(p, w + ' ' + label, name);
  await start(p);
  // After installation all game modules and sprites must work from the local cache.
  if (w === 568) {
    await p.context().setOffline(true);
    await p.reload();
    await p.locator('.bf .home').waitFor();
  }
  await check('cover', w === 844 ? 'cover' : '');
  await practice(p);
  await key('play');
  await p.locator('[data-surface=map]>svg').waitFor();
  await p.waitForTimeout(150);
  await check('map', w === 390 ? 'mobile' : w === 1440 ? 'desktop' : 'user-' + w);
  await key('skip');
  const surface = p.locator('[data-surface=map]');
  const box = (await surface.boundingBox())!;
  const x = Math.round(box.x + box.width * 0.55),
    y = Math.round(box.y + box.height * 0.53);
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 26, y + 20);
  await p.mouse.up();
  assert.equal(await p.locator('[data-ghost]').count(), 0);
  await key('move');
  await key('queue');
  await p.touchscreen.tap(x - 70, y);
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 30, y + 30, { steps: 4 });
  assert.equal(await p.locator('[data-ghost]').count(), 2);
  await check('ghost', w === 844 ? 'waypoints' : '');
  await p.mouse.up();
  await key('pop');
  assert.equal(await p.locator('[data-ghost]').count(), 1);
  await key('browse');
  await key('cargo');
  await check('cargo', w === 844 ? 'cargo' : '');
  await key('cargoItem:iron');
  await key('maximum');
  await check('transfer');
  await key('close');
  await key('jobs');
  await key('job:Energy');
  await key('priority:9');
  await check('jobs');
  await key('close');
  await key('page:build');
  await key('overlay');
  await key('layer:Power');
  await p.getByText('GEN', { exact: true }).waitFor();
  await key('overlay');
  await key('layer:Crew');
  assert.equal(await p.locator('[data-worker]').count(), 4);
  await key('part:corridor');
  await check('builder', w === 844 ? 'builder' : '');
  await key('place');
  await key('undo');
  await key('redo');
  await key('materials');
  await check('materials');
  await key('blueprints');
  await p.locator('[name=blueprint]').fill('Bus 1');
  await key('saveSketch');
  await key('load:0');
  await key('page:exchange');
  await check('market');
  await key('good:steel');
  await check('depth', w === 844 ? 'exchange' : '');
  await key('recipe:steel');
  await p.getByText(/Batch of 3/).waitFor();
  await key('recipe:iron');
  await key('close');
  await key('market:chart');
  await check('tape');
  await key('side:buy');
  await key('digits:qty');
  await key('digit:3');
  await key('digit:0');
  await check('keypad', w === 568 ? 'keypad' : '');
  await key('acceptDigits');
  assert.equal(await p.locator('[name=qty]').inputValue(), '30');
  await p.locator('[name=price]').fill('11');
  await key('review');
  await p.getByText(/Estimated 30\/30 · 310 cr/).waitFor();
  await check('review', w === 568 ? 'ticket' : '');
  await key('edit');
  await p.locator('[name=kind]').selectOption('stopLimit');
  await p.locator('[name=trigger]').fill('12');
  await key('review');
  await p.getByText(/trade to cross 12/).waitFor();
  await key('submit');
  await key('race');
  await check('race', w === 390 ? 'project' : '');
  await key('close');
  await key('menu');
  await key('save');
  await p.reload();
  await practice(p);
  await key('resume');
  await p.locator('[data-ghost="1"]').waitFor({ state: 'attached' });
  await key('menu');
  await key('notes');
  await p.getByText(/Buy 30 Steel/).waitFor();
  await key('close');
  await key('page:build');
  await key('materials');
  await p.getByText(/1 planned/).waitFor();
  console.log(w, 'passed interaction checks');
}
if (!process.argv.includes('--pair-only')) {
  for (const browserType of [chromium, webkit]) {
    const browser = await browserType.launch();
    try {
      const sizes =
        browserType === chromium
          ? [
              [568, 320],
              [844, 390],
              [390, 844],
              [1440, 850],
            ]
          : [
              [667, 375],
              [360, 740],
            ];
      for (const [width, height] of sizes) {
        const p = await browser.newPage({
          viewport: { width, height },
          hasTouch: true,
          isMobile: true,
          reducedMotion: 'reduce',
        });
        try {
          if (process.argv.includes('--matches')) await match(p, width);
          else await play(p, width);
        } catch (e) {
          console.error(await p.locator('body').innerText());
          throw e;
        } finally {
          await p.close();
        }
      }
    } finally {
      await browser.close();
    }
  }
}
if (!process.argv.includes('--single') && !process.argv.includes('--matches')) {
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  try {
    const make = () =>
      browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const [host, guest] = await Promise.all([make(), make()]);
    await Promise.all([start(host), start(guest)]);
    for (const p of [host, guest]) p.setDefaultTimeout(18000);
    await Promise.all([practice(host), practice(guest)]);
    await click(host, 'host');
    await click(guest, 'join');
    await exchangeCodes(host, guest);
    for (const p of [host, guest]) await p.getByText('Wi-Fi demo', { exact: true }).waitFor();
    await click(host, 'find');
    await click(host, 'site:a0');
    await click(host, 'mine');
    await click(guest, 'guide');
    await guest.locator('[data-partner]').filter({ hasText: '2 / 6' }).waitFor();
    assert.equal(await guest.locator('[data-ghost]').count(), 0);
    await click(guest, 'close');
    await background(guest, true);
    await host.getByText('Away', { exact: true }).waitFor();
    await background(guest, false);
    await host.getByText('Wi-Fi demo', { exact: true }).waitFor();
    await click(host, 'page:build');
    await click(guest, 'page:exchange');
    await host.locator('[data-surface=builder]').waitFor();
    await guest.locator('.exchange').waitFor();
    console.log('Two independent browser contexts paired via the production Wi-Fi dialog');
  } finally {
    await browser.close();
  }
}
assert.deepEqual(failures, []);
