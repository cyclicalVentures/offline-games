/** Exercise the deployed PWA through its normal controls with two independent offline installations. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { connectAudio } from './virtual-phones';
import { LENGTHS, type Length } from '../src/games/naval/fleet/model';
const args = process.argv.slice(2),
  url = args.find((a) => !a.startsWith('--')) ?? 'http://localhost:4173/';
const length = (args.find((a) => a.startsWith('--length='))?.slice(9) ?? 'standard') as Length;
assert.ok(length in LENGTHS);
const audio = args.includes('--audio'),
  count = Number(args.find((a) => a.startsWith('--players='))?.slice(10) ?? 2);
assert.ok([2, 3, 4].includes(count));
const limit = Number(args.find((a) => a.startsWith('--rounds='))?.slice(9) ?? LENGTHS[length].rounds);
const chrome = await chromium.launch(),
  safari = await webkit.launch(),
  pages: Page[] = [],
  errors: string[] = [];
const wait = { timeout: 180000 },
  click = (p: Page, act: string) =>
    p
      .locator('[data-action="' + act + '"]')
      .first()
      .click(wait);
async function open(i: number) {
  const context = await (i === 1 ? safari : chrome).newContext({
    viewport: i === 0 ? { width: 320, height: 568 } : { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  const p = await context.newPage();
  pages.push(p);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(url);
  await p.waitForFunction(() => !!document.querySelector('app-update[data-offline-ready=true]'));
  await context.setOffline(true);
  await p.reload();
  await p.getByTestId('fleet-version').waitFor();
  return p;
}
async function captain(p: Page, i: number) {
  await p.locator('[data-captain-name]').fill(['Harbor', 'Reed', 'Kelp', 'Coral'][i]);
  await p
    .locator('[data-action="pick-hull"][data-id="' + ['gunboat', 'tug', 'trader', 'cutter'][i] + '"]')
    .click();
}
async function chooseLength(p: Page) {
  await p.locator('[data-action="length"][data-id="' + length + '"]').click();
  await click(p, 'choose-captain');
}
async function ready(p: Page) {
  await p.getByTestId('fleet-first-mate').click(wait);
  await p.getByTestId('fleet-ready').click(wait);
}
async function report(p: Page) {
  const skip = p.getByTestId('fleet-replay-skip'),
    next = p.getByTestId('fleet-replay-continue');
  await skip.or(next).first().waitFor(wait);
  if (await skip.isVisible()) await skip.click();
  await next.waitFor(wait);
  const scores = await p.getByTestId('fleet-scores').innerText();
  await next.click();
  return scores;
}
try {
  const phones = await Promise.all(Array.from({ length: audio ? count : 1 }, (_, i) => open(i)));
  const version = await phones[0].getByTestId('fleet-version').innerText();
  if (audio) {
    const last = await Promise.all(phones.map((p, i) => connectAudio(p, i ? [phones[0]] : phones.slice(1))));
    for (const [i, p] of phones.entries()) {
      await p.getByTestId('fleet-nearby').click();
      await click(p, i ? 'join-setup' : 'host-setup');
      if (!i) await chooseLength(p);
      await captain(p, i);
      await p.getByTestId(i ? 'fleet-join' : 'fleet-host').click();
      if (i)
        await phones[0]
          .getByText(['Harbor', 'Reed', 'Kelp', 'Coral'][i], { exact: true })
          .first()
          .waitFor(wait);
    }
    await phones[0].getByTestId('fleet-lobby-start').click(wait);
    for (let r = 1; r <= limit; r++) {
      await Promise.all(phones.map(ready));
      const scores = await Promise.all(phones.map(report));
      assert.deepEqual(
        scores,
        phones.map(() => scores[0]),
      );
      console.log(version, 'round', r, 'matched across', phones.length, 'installations.');
    }
    assert.ok(last.every((read) => read()?.pcm.length));
    console.log('Microphone PCM exchanged with the host while all guests were isolated from one another.');
  } else {
    const p = phones[0];
    await p.getByTestId('fleet-local').click();
    await p.locator('[data-action="count"][data-id="' + count + '"]').click();
    await chooseLength(p);
    for (let i = 0; i < count; i++) {
      await captain(p, i);
      await p.getByTestId(i === count - 1 ? 'fleet-local-start' : 'fleet-captain-next').click();
    }
    for (let r = 1; r <= limit; r++) {
      for (let i = 0; i < count; i++) {
        await p.getByTestId('fleet-handoff-open').click(wait);
        if (r === 1 && i === 0) {
          assert.ok(
            await p.evaluate(
              () =>
                document.documentElement.scrollHeight <= innerHeight + 1 &&
                document.documentElement.scrollWidth <= innerWidth + 1,
            ),
            'Orders should fit an iPhone SE viewport',
          );
        }
        await ready(p);
      }
      await report(p);
    }
    if (limit === LENGTHS[length].rounds)
      await p
        .getByRole('heading', { name: /scoreboard|results|home port|admiral|wins|victory|finish/i })
        .first()
        .waitFor();
    await p.goto(new URL('docs/map-study.html', url).href);
    await p.locator('#count2').click();
    assert.equal(await p.locator('#list button').count(), 21);
    for (const [captains, places] of [[3, 31], [4, 41]]) {
      await p.locator('#count' + captains).click();
      assert.equal(await p.locator('#list button').count(), places);
    }
    console.log(version, 'completed local rounds:', limit, 'and reopened the fleet map offline.');
  }
  assert.deepEqual(errors, []);
} catch (error) {
  for (const p of pages)
    console.error(
      p.context().browser()?.browserType().name(),
      (
        await p
          .locator('body')
          .innerText()
          .catch(() => '')
      ).slice(0, 600),
    );
  throw error;
} finally {
  await Promise.all([chrome.close(), safari.close()]);
}
