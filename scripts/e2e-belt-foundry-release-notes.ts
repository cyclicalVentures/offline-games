import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { home, joinLobby, key, openBelt, phones, seen } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { tap } from './belt-foundry-input';
import { viewport } from './belt-foundry-viewport';

// Pin this upgrade scenario even after more releases ship. The signed build
// tests use the real shell instead of substituting a development build label.
const which = process.argv[2] ?? 'solo';
const solo = which === 'solo';
const server = await site('dev');
const errors: string[] = [];
const seats = await phones(solo ? 1 : 2, errors, which === 'warp' ? ['webkit', 'chromium'] : ['chromium','webkit'],
  { width: 568, height: 320 });
const pages = seats.map(s => s.page);
const [host, guest] = pages;
const setup = async (p: Page, previous?: string) => {
  await p.evaluate(prev => {
    document.querySelector<HTMLMetaElement>('meta[name="last-light-build"]')!.content = '0.22.31-b20261229.0800';
    if (prev) localStorage.setItem('belt-foundry.notes.' + localStorage.getItem('player.id') + '.played', prev);
  }, previous);
};
const played = (p: Page) => p.evaluate(() =>
  localStorage.getItem('belt-foundry.notes.' + localStorage.getItem('player.id') + '.played'));
const versions = (p: Page) => p.locator('.match-notes [data-version]').evaluateAll(xs =>
  xs.map(x => x.getAttribute('data-version')));
const running = async (p: Page) => {
  await p.locator('.bf .console').waitFor();
  assert.equal(await p.locator('.match-notes').count(), 0);
};
const frame = async (p: Page, name: string, control: string) => {
  await p.evaluate(() => document.fonts.ready);
  await shot(p, which + '-' + name);
  const status = await p.locator('.setup').evaluate((root, control) => {
    const edge = parseFloat(getComputedStyle(root).paddingLeft);
    const bottom = parseFloat(getComputedStyle(root).paddingBottom);
    for (const version of root.querySelectorAll('.notes-list b')) {
      const a = version.getBoundingClientRect(), b = version.nextElementSibling!.getBoundingClientRect();
      if (a.width && b.top < a.bottom - 1 && b.left < a.right + 4) throw Error('Release number overlaps text');
    }
    return ['dismissNotes',control].map(k => {
      const r = root.querySelector('[data-do="' + k + '"]')!.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return [r.width >= 44, r.height >= 44, r.x >= edge - 1, r.right <= innerWidth - edge + 1,
        r.top >= 0, r.bottom <= innerHeight - bottom + 1, hit?.closest('button')?.dataset.do === k,
        ![...root.querySelectorAll('.scroll')].some(el => el.scrollWidth > el.clientWidth + 1)];
    });
  }, control);
  assert.ok(status.flat().every(Boolean), name + ' ' + JSON.stringify(status));
};

try {
  for (const [i, p] of pages.entries()) {
    await home(p, server.resolvedUrls!.local[0], seats[i].name);
    await setup(p, solo ? undefined : i ? '0.22.30' : '0.22.28');
  }
  if (solo) {
    await openBelt(host, 'solo');
    await key(host, 'dismissNotes').waitFor();
    assert.equal(await played(host), null);
    await frame(host, 'first', 'start');
    await host.locator('.match-notes summary').tap();
    assert.equal((await versions(host)).length, 51);
    await host.locator('.match-notes [data-version="0.22.28"]').scrollIntoViewIfNeeded();
    await frame(host, 'history', 'start');
    await tap(host, 'dismissNotes');
    await tap(host, 'back');
    await tap(host, 'solo');
    await key(host, 'start').waitFor();
    assert.deepEqual(await versions(host), []);
    await host.locator('[name=seed]').fill('bad');
    await tap(host, 'start');
    await host.getByText('Use digits for the map seed.').waitFor();
    assert.equal(await played(host), null);
    await tap(host, 'mode:colony');
    await host.locator('[name=seed]').fill('7');
    await tap(host, 'start');
    await running(host);
    assert.equal(await played(host), '0.22.31');
    await host.reload();
    await setup(host);
    await host.locator('.bf .home').waitFor();
    await tap(host, 'solo');
    await key(host, 'start').waitFor();
    assert.deepEqual(await versions(host), []);
    await shot(host, 'solo-same');
    console.log('PASS unknown history, dismissal, back, invalid start, Colony, reload and same release');
  } else {
    await joinLobby(host,[guest]);
    await openBelt(host,'host');
    await openBelt(guest,'guest');
    await host.locator('.bf .wait', {hasText:'Waiting for Ben'}).waitFor();
    await guest.locator('.bf .mode-note').waitFor();
    for (const [i, p] of pages.entries()) {
      await key(p, 'ready').waitFor();
      await key(p, 'dismissNotes').waitFor();
      if (i === Number(which === 'colony')) await viewport(p, undefined, 874, 402, 59);
      assert.deepEqual(await versions(p), i ? ['0.22.31'] : ['0.22.31','0.22.30','0.22.29']);
      await frame(p, i ? 'guest' : 'host', 'ready');
    }
    if (which === 'colony') await tap(host, 'mode:colony');
    await guest.locator('.bf .mode-note', {hasText: which === 'colony' ? 'cash' : 'warp'}).waitFor();
    await tap(host, 'rivals:0');
    await tap(guest, 'ready');
    assert.equal(await played(guest), '0.22.30');
    await tap(host, 'ready');
    assert.equal(await played(host), '0.22.28');
    await tap(host, 'start');
    for (const p of pages) {
      await running(p);
      assert.equal(await played(p),'0.22.31');
    }
    console.log('PASS', which, 'paired setup, different skipped histories, unchanged at Ready, successful start without dismissal');
  }
  assert.deepEqual(errors, []);
} catch (err) {
  for (const [i, p] of pages.entries()) {
    console.log(i, await seen(p));
    await shot(p, which + '-error-' + i);
  }
  throw err;
} finally {
  await Promise.all(seats.map(s => s.browser.close()));
  await server.close();
}
