/**
 * The end of a match over the whole screen: it comes by itself when somebody wins, every page is readable on a small
 * phone, the map is one tap away, and a finished match that is opened again shows it again.
 *   npx tsx scripts/e2e-belt-foundry-finale.ts [--webkit] [--width=568] [--rivals=3] [--lost] [--old]
 */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { launch, shot, site, solo } from './belt-foundry-play';
import { action, observe, tap } from './belt-foundry-input';

const flag = (name: string) => process.argv.includes('--' + name);
const value = (name: string, or: number) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? or);
const engine = flag('webkit') ? webkit : chromium;
const [width, rivals] = [value('width', 844), value('rivals', 1)];
const height = ({ 568: 320, 844: 390, 956: 440 } as Record<number, number>)[width];
const lost = flag('lost'),
  old = flag('old');
const server = await site('dev');
const url = server.resolvedUrls!.local[0];
const errors: string[] = [];
const browser = await engine.launch();
const good = (what: string) => console.log(`  ✓ ${what}`);
const picture = (p: Page, what: string) => shot(p, `finale-${width}-${rivals + 1}${lost ? '-lost' : ''}${old ? '-old' : ''}-${what}-${engine.name()}`);
/** Nothing sticks out sideways, except a table that can be pushed, and no text is cut off. */
const faults = (p: Page) =>
  p.evaluate(() => {
    const bad: string[] = [];
    const page = document.querySelector<HTMLElement>('.outcome')!;
    const { left, right } = page.getBoundingClientRect();
    if (page.scrollWidth > page.clientWidth + 1) bad.push('the page is too wide');
    for (const b of page.querySelectorAll<HTMLElement>('button')) {
      const r = b.getBoundingClientRect();
      if (r.width < 43.9 || r.height < 43.9) bad.push(b.innerText + ' is small');
      if (r.left < left || r.right > right + 1) bad.push(b.innerText + ' is off the screen');
      if (b.scrollWidth > b.clientWidth + 1) bad.push(b.innerText + ' is cut off');
    }
    for (const e of page.querySelectorAll<HTMLElement>('td, tbody th, .worth small, .warp li')) if (e.scrollWidth > e.clientWidth + 1) bad.push(`"${e.innerText}" is cut off`);
    if (page.querySelector('select, input, dialog')) bad.push('a control of the browser');
    return bad;
  });
try {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  let p = await context.newPage();
  // A match that is over has nothing to go on with, so it opens by itself.
  const fresh = async (over = false) => {
    await p.close();
    p = await context.newPage();
    await launch(p, url, errors);
    await observe(p);
    await tap(p, 'slots');
    await tap(p, 'slot:0');
    if (!over) await tap(p, 'resume');
    await p.locator('canvas[data-surface=map]').waitFor({ state: 'attached' });
  };
  await launch(p, url, errors);
  await observe(p);
  await solo(p, 7, rivals);
  await p.waitForFunction(() => !!window.watchBelt.ship);
  // Nobody sees the numbers of others before the end.
  assert.equal(await p.evaluate(() => 'report' in window.watchBelt.view), false);
  await tap(p, 'menu');
  assert.equal(await action(p, 'result').count(), 0);
  await tap(p, 'exit');
  await action(p, 'slots').waitFor();
  const made = await p.evaluate(async ([path, winner, counted]) => ((await import(path as string)) as typeof import('../tests/belt-foundry-ui-finale')).saveFinale({ winner: winner as number, counted: counted as boolean }), ['/tests/belt-foundry-ui-finale.ts', lost ? 1 : 0, !old] as const);
  assert.deepEqual(made.deal, [true, true, true, true]);
  await fresh();
  let page = p.locator('.outcome');
  if (await p.locator('.holding .hold').isVisible()) await tap(p, 'resume');
  await page.waitFor({ timeout: 60000 });
  const { winners, names, seat } = await p.evaluate(() => {
    const { view } = window.watchBelt;
    return { winners: view.result!.winners, names: Object.values(view.corps).map((c) => c.name), seat: view.seat };
  });
  assert.deepEqual(winners, [lost ? 1 : 0]);
  assert.equal(await page.locator('h2').innerText(), lost ? `${names[1]} won` : 'You won');
  assert.match(await page.locator('header small').innerText(), /Warp drive running after \d+:\d\d/);
  const cover = await page.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height, document.elementFromPoint(innerWidth / 2, innerHeight - 8)?.closest('.outcome') === e];
  });
  assert.deepEqual(cover, [0, 0, width, height, true], 'the whole screen');
  assert.equal(await page.locator('.card').count(), rivals + 1, 'every company');
  assert.match(await page.locator('.card').first().innerText(), new RegExp(names[winners[0]].slice(0, 5)), 'the winner first');
  assert.equal((await page.locator('.card').first().innerText()).match(/Running/g)?.length, 3);
  assert.deepEqual(await faults(p), []);
  await picture(p, 'overview');
  good(`${lost ? 'a rival' : 'the player'} wins, and the end comes by itself over the whole screen with all ${rivals + 1} companies`);
  const text = async (which: string) => {
    await tap(p, 'page:' + which);
    await page.locator(`[data-key=page-${which}]`).waitFor();
    assert.deepEqual(await faults(p), [], which);
    await picture(p, which);
    return page.locator('.scroll').innerText();
  };
  if (old) {
    for (const which of ['goods', 'trade', 'fights']) assert.match(await text(which), /Not recorded.*earlier version/, which);
    assert.match(await text('ships'), /Lost ships were not recorded/);
    good('a match from before says that it was not recorded, and shows no zeros');
  } else {
    assert.match(await text('goods'), /Ore brought in[^]*Iron[^]*Worth[^]*Made[^]*last price paid/);
    const trade = await text('trade');
    const column = async (label: string) => page.locator('tr', { has: p.locator('th', { hasText: label }) }).locator('td').nth(await page.locator('thead th').evaluateAll((all) => all.findIndex((th) => th.textContent!.includes('You')))).innerText();
    assert.match(trade, /With other companies[^]*Profit from selling them again[^]*bought and sold again/);
    // The deal with known numbers, and nothing else was traded by the player.
    assert.match(await column('Bought'), /80 units\s*800 cr spent/);
    assert.match(await column('Sold'), /30 units\s*420 cr earned/);
    assert.match(await column('Earned minus spent'), /-380 cr/);
    assert.match(await column('Profit from selling'), /\+120 cr\s*30 units: paid 300 cr, sold for 420 cr/);
    good('trades: 80 bought for 800, 30 sold for 420, 120 profit, 380 less money');
    assert.match(await text('fights'), /Damage to rivals[^]*Ships lost/);
    assert.match(await text('ships'), /Farsight[^]*3 of 3 warp rooms[^]*Lantern[^]*Lost at/);
    good('goods, trades, fights and ships are readable, with the ship that fell');
  }
  // To the map and back.
  await tap(p, 'seeMap');
  await page.waitFor({ state: 'hidden' });
  await tap(p, 'menu');
  await tap(p, 'result');
  await page.waitFor();
  good('the map is one tap away, and the menu leads back');
  await fresh(true);
  page = p.locator('.outcome');
  await page.waitFor({ timeout: 20000 });
  assert.equal(await page.locator('.card').count(), rivals + 1);
  assert.equal(await page.locator('h2').innerText(), seat === winners[0] ? 'You won' : `${names[1]} won`);
  good('opened again from the saved matches it shows the same');
  await tap(p, 'exit');
  await action(p, 'slots').waitFor();
  good('Leave goes back to the title');
  assert.deepEqual(errors, []);
  console.log(`PASS finale ${engine.name()} ${width} with ${rivals + 1} companies${lost ? ', lost' : ''}${old ? ', older match' : ''}`);
} finally {
  await browser.close();
  await server.close();
}
