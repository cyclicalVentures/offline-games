/** node --import tsx scripts/e2e-belt-foundry-ship-tabs.ts
 * Add --overflow to load passenger ships and a long fleet in a separate match.
 * Start in the actual launcher. The guest and host must only get their own hulls. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { site, shot } from './belt-foundry-play';
import { phones, home, joinLobby, key, openBelt, seen, watch, comeBack } from './belt-foundry-party';
import { observe, tap } from './belt-foundry-input';

import { beginWith } from './belt-foundry-trip';
import { fingers } from './belt-foundry-touch';
import { colonyMatch, pass } from '../tests/belt-foundry/colony/fixture';
import { EXPRESS, serve, shipAt, waiting } from '../tests/belt-foundry/colony/people-ships';
import { CELL, STARTER } from '../src/games/belt-foundry/shared';
import { perform } from '../src/games/belt-foundry/core/orders';

const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
const errors: string[] = [];
const table = await phones(2, errors, ['chromium', 'webkit'], { width: 568, height: 320 });
const [host, guest] = table.map(({ page }) => page);
const both = (task: (p: Page, i: number) => Promise<void>) => Promise.all([host, guest].map(task));
const sizes = [{ width: 568, height: 320 }, { width: 874, height: 402 }];

async function check(p: Page) {
  const row = await p.locator('.hud').evaluate((hud) => {
    const { ship, view } = window.watchBelt;
    const hulls = Object.entries(view.ships).filter(([, s]) => s.own);
    const selected = hulls.find(([, s]) => s === ship)![0];
    const names = [...hud.querySelectorAll<HTMLButtonElement>('.ship-tabs button')];
    const current = hud.querySelector('.vessel')!;
    const rect = (el: Element) => Math.round(el.getBoundingClientRect().left);
    return {
      selected, label: current.textContent, name: ship!.name,
      order: names.map((b) => b.dataset.ship), expectedOrder: hulls.map(([id]) => id),
      active: names.filter((b) => b.getAttribute('aria-current') === 'true').map((b) => b.dataset.ship),
      peers: names.filter((b) => b !== current).map((b) => b.dataset.do),
      expected: hulls.filter(([id]) => id !== selected).map(([id]) => 'switchShip:' + id),
      count: hulls.length,
      truncated: [...hud.querySelectorAll('.vessel .cut, .ship-tabs .cut')].some((el) => el.scrollWidth > el.clientWidth + 1),
      overflow: hud.scrollWidth - hud.clientWidth,
      visible: [...hud.querySelectorAll('.vessel, .new-ship, [data-do="resources"], [data-do="race"]')].map((el) => {
        const { width, height } = el.getBoundingClientRect();
        return [rect(el), Math.round(width), Math.round(height)];
      }),
    };
  });
  assert.equal(row.label, row.name);
  assert(!row.truncated);
  assert.deepEqual(row.order, row.expectedOrder);
  assert.deepEqual(row.active, [row.selected]);
  assert.deepEqual(row.peers, row.expected);
  assert.equal(row.overflow, 0);
  assert.equal(row.visible.length, 4);
  for (const [, w, h] of row.visible) assert(w >= 44 && h >= 44, JSON.stringify(row));
  return row;
}

async function seat(p: Page, i: number) {
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => !window.watchBelt.paused);
  if (await key(p, 'close').isVisible()) await tap(p, 'close');
  await p.evaluate(() => document.fonts.ready.then(() => true));
  const mode = await p.evaluate(() => window.watchBelt.view.mode);
  const prefix = mode + (i ? '-guest' : '-host');
  const start = await check(p);
  console.log(prefix, start);
  await shot(p, prefix);
  if (start.peers.length) {
    const target = start.peers[0]!;
    await tap(p, target, '.hud');
    const other = await check(p);
    assert.equal(other.selected, target.split(':')[1]);
    assert.deepEqual(other.visible.slice(-2), start.visible.slice(-2));
    await p.waitForFunction(() => window.watchBelt.following.on && window.watchBelt.following.off < 3);
    await shot(p, prefix + '-switch');
    await tap(p, 'move');
    await tap(p, 'switchShip:' + start.selected);
    assert.equal((await check(p)).selected, start.selected);
    assert(!await key(p, 'confirm').isVisible());
  }
  await tap(p, 'ships');
  assert.equal(await p.locator('.sheet [data-do^="choose:"]').count(), start.count);
  await tap(p, 'close');
  await tap(p, 'newShip', '.hud');
  await p.locator('.drydock canvas').waitFor();
  await tap(p, 'leaveGrid');
  await tap(p, 'resources');
  await tap(p, 'leaveMarket');
  await tap(p, 'race');
  await tap(p, 'close');
  assert.equal((await check(p)).selected, start.selected);
  console.log(prefix, 'chooser, New Ship, Resources and progress OK');
}


/** Use positions in the scrollable content, independent of the viewport offset. */
async function strip(p: Page, ids: string[], selected: string) {
  const row = await p.locator('.hud .ship-tabs').evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const tabs = [...el.querySelectorAll('button')];
    const current = el.querySelector<HTMLButtonElement>('.vessel')!;
    const active = current.getBoundingClientRect();
    return {
      ids: tabs.map(t => t.dataset.ship),
      x: tabs.map(t => t.getBoundingClientRect().left - rect.left + el.scrollLeft),
      selected: current.dataset.ship,
      visible: active.left >= rect.left - 1 && active.right <= rect.right + 1,
    };
  });
  assert.deepEqual(row.ids, ids);
  assert.equal(row.selected, selected);
  assert(row.visible, JSON.stringify(row));
  return row.x;
}

/** A second match with actual passengers and more hulls than can fit across either phone. */
async function overflow() {
  const state = colonyMatch({ minutes: 30 });
  for (const seat of [0, 1]) {
    const liner = shipAt(state, seat, EXPRESS, { water: 10, food: 10 }, seat);
    liner.name = 'Orchid';
    serve(state, liner);
    waiting(state, 4, seat);
    pass(state, 5);
    assert(perform(state, seat, { type: 'board', ship: liner.id, count: 4 }).ok);
    pass(state, 220);
    assert.equal(state.colony!.people.tallies[seat].boarded, 4);
    for (let i = 1; i <= 7; i++) {
      const extra = shipAt(state, seat, STARTER.modules, {}, seat);
      extra.y += i * 30 * CELL;
      extra.name = i === 7 ? 'Last & final' : i < 3 ? 'Tender' : 'Supply tender ' + i;
    }
  }
  await beginWith(host, guest, origin, state);
  const fleets: string[][] = [];
  const names = ['Albatross', 'Artemis'];
  await both(async (p, i) => {
    await p.waitForFunction(() => !window.beltTable.state?.pause);
    if (await key(p, 'close').isVisible()) await tap(p, 'close');
    const row = p.locator('.hud .ship-tabs');
    await row.waitFor();
    const ids = fleets[i] = await p.evaluate(() => Object.entries(window.beltTable.view.ships)
      .filter(([, s]) => s.own).map(([id]) => id).sort((a, b) => +a - +b));
    const expected = ids.length;
    const startX = await strip(p, ids, ids[0]);
    for (const n of [1, 2, 0, 2, 1, 0]) {
      await tap(p, 'switchShip:' + ids[n]);
      const x = await strip(p, ids, ids[n]);
      assert(x.every((left, k) => Math.abs(left - startX[k]) <= 1), JSON.stringify({ startX, x }));
      if (n === 2) await shot(p, 'abc-seat-' + i + '-c');
    }
    console.log('Seat', i, 'A/B/C fixed tab order and positions', ids);
    assert.equal(await row.locator('button').count(), expected);
    const twins = await row.locator('button').filter({ hasText: /Tender$/ }).allTextContents();
    assert.equal(new Set(twins).size, 2);
    assert(twins.every((t) => /^#\d+ Tender$/.test(t)));
    const fixed = () => p.locator('.hud').evaluate((hud) => {
      const bounds = ['.ship-tabs', '.new-ship', '[data-do="resources"]', '[data-do="race"]'].map((q) => {
        const { left, right } = hud.querySelector(q)!.getBoundingClientRect();
        return [left, right];
      });
      return { bounds, overflow: hud.scrollWidth - hud.clientWidth };
    });
    const start = await fixed();
    const box = (await row.boundingBox())!;
    assert(box.width > 65);
    assert(await row.evaluate((el) => el.clientWidth < el.scrollWidth));
    const y = box.y + box.height / 2;
    if (!i) {
      const touch = await fingers(p);
      await touch.drag({ x: box.x + box.width - 6, y }, { x: box.x + 6, y });
    } else {
      // Playwright's Linux WebKit supports native taps but does not pan on touchMove.
      await row.evaluate((r) => r.scrollLeft = r.scrollWidth);
    }
    await p.waitForFunction(() => document.querySelector('.ship-tabs')!.scrollLeft > 10);
    const tick = await p.evaluate(() => window.beltTable.view.tick);
    await p.waitForFunction((t) => window.beltTable.view.tick > t + 8, tick);
    assert(await row.evaluate((el) => el.scrollLeft > 10));
    assert.deepEqual(await fixed(), start);
    assert.equal(await p.locator('.hud .vessel').textContent(), 'Prospector');
    await shot(p, 'scrolled-' + i);
    const last = row.locator('button').last();
    await last.scrollIntoViewIfNeeded();
    await last.tap();
    await p.locator('.hud .vessel').filter({ hasText: 'Last & final' }).waitFor();
    await tap(p, 'ships');
    const list = p.locator('.sheet [data-do^="choose:"]');
    assert.equal(await list.count(), expected);
    assert.deepEqual(await list.evaluateAll(rows => rows.map(r => r.getAttribute('data-do'))), ids.map(id => 'choose:' + id));
    await list.filter({ hasText: 'Orchid' }).tap();
    await p.locator('.hud .manifest').waitFor();
    await p.locator('.bf').evaluate((el) => {
      (el as HTMLElement).style.setProperty('--leftPad', '34px');
      (el as HTMLElement).style.setProperty('--rightPad', '34px');
    });
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
    await strip(p, ids, ids[2]);
    await shot(p, 'passenger-' + i);
    const final = await fixed();
    const remaining = (await row.boundingBox())?.width ?? 0;
    console.log('Overflow', expected, 'ships, seat', i, 'cutout', final, 'other tabs width', remaining);
    assert.equal(final.overflow, 0);
    assert(remaining >= 44);
    assert(final.bounds.at(-1)![1] <= p.viewportSize()!.width - 34);
    await tap(p, 'passengers');
    await tap(p, 'close');
    await tap(p, 'ships');
    await tap(p, 'rename');
    const field = p.locator('.sheet input[name=name]');
    await field.fill(names[i]);
    await tap(p, 'nameShip');
    await field.waitFor({ state: 'hidden' });
    await p.waitForFunction(({ id, name }) => window.beltTable.view.ships[+id].name === name, { id: ids[2], name: names[i] });
    await strip(p, ids, ids[2]);
  });
  const match = await host.evaluate(() => window.beltTable.state!.match);
  await tap(host, 'pause');
  await both(async p => {
    await p.waitForFunction(() => !!window.beltTable.state?.pause && !window.beltTable.state.pending);
  });
  await both(async p => { await p.goto('about:blank'); });
  await host.goto(origin);
  await host.locator('.lib-lobby').waitFor();
  await openBelt(host);
  await watch(host);
  await tap(host, 'slots');
  await host.locator('.save .row').first().tap();
  await host.waitForFunction(m => window.beltTable.state?.match === m, match);
  await comeBack(host, guest, origin);
  await both(async (p, i) => {
    await p.waitForFunction(() => !!window.beltTable.state && !window.beltTable.state.pause);
    const seat = await p.evaluate(() => window.beltTable.state!);
    assert.equal(seat.match, match);
    assert.equal(seat.seat, i);
    const ids = fleets[i];
    await strip(p, ids, ids[2]);
    assert.equal(await p.locator('.vessel').textContent(), names[i]);
    await shot(p, 'tabs-restored-' + i);
    for (const id of ids.slice(0, 3)) {
      await tap(p, 'switchShip:' + id);
      await strip(p, ids, id);
    }
    console.log('PASS seat', i, 'rename, reopen, same match, selected ship and fleet order, A/B/C');
  });
}

async function fresh() {
  await both(async (p, i) => {
    await p.setViewportSize(sizes[i]);
    await home(p, origin, table[i].name);
    await observe(p);
  });
  await joinLobby(host, [guest]);
  for (const mode of ['colony', 'warp'] as const) {
    for (const p of [host, guest]) {
      const role = p === host ? 'host' : 'guest';
      if (mode === 'colony') await openBelt(p, role);
      else await tap(p, role);
      await key(p, 'ready').waitFor();
    }
    await tap(host, 'mode:' + mode);
    await tap(host, 'rivals:0');
    for (const p of [host, guest]) await tap(p, 'ready');
    await host.locator('[data-do=start]:enabled').waitFor();
    await both(async (p, i) => {
      const setup = await p.locator('.bf').innerText();
      assert.match(setup, /Recording on/i);
      assert.match(setup, /Local recording includes .*visible match IPs or hostnames and host device details/i);
      if (mode === 'colony') await shot(p, 'participant-setup-' + i);
    });
    await tap(host, 'start');
    await both(seat);
    for (const p of [guest, host]) {
      await tap(p, 'menu');
      await tap(p, 'exit');
      await key(p, 'slots').waitFor();
    }
  }
}

try {
  if (process.argv.includes('--overflow')) {
    await guest.setViewportSize(sizes[1]);
    await overflow();
  } else await fresh();
  assert.deepEqual(errors, []);
} catch (e) {
  console.error(e, errors);
  await both(async (p, i) => {
    console.log(await seen(p));
    await shot(p, 'tabs-error-' + i);
  });
  process.exitCode = 1;
} finally {
  await Promise.all(table.map((s) => s.browser.close()));
  await server.close();
}
