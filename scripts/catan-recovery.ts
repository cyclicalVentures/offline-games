import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { Table } from '../src/library/saves';
import { exchangeCodes, interruptPhone, background } from './wifi-pair';
import { connectAudio } from './virtual-phones';

const saved = (p: Page, id?: string): Promise<Table> =>
  p.evaluate((id) => {
    const key = 'offline-games.catan.v1.';
    return JSON.parse(
      localStorage.getItem(id ? key + id : Object.keys(localStorage).find((k) => k.startsWith(key))!)!,
    ).table;
  }, id);
const button = (p: Page, role: string) => p.locator('[data-role="' + role + '"]');
const resume = (p: Page, id: string) => p.locator('[data-save="' + id + '"] [data-role=resume]').click();
const paired = (p: Page) =>
  p.locator('.lib-bar [role=status]').filter({ hasText: '1 phone paired' }).waitFor();
async function leave(p: Page) {
  await button(p, 'leave').click();
  await button(p, 'choose').click();
  await button(p, 'host').waitFor();
}
async function same(p: Page, before: Table) {
  const after = await saved(p, before.id);
  assert.ok(after.revision >= before.revision);
  for (const key of ['id', 'owner', 'channel', 'client', 'name', 'role', 'bindings'] as const)
    assert.deepEqual(after[key], before[key], key);
  for (const key of ['localPlayerId', 'devCardDeckOrder', 'gameState'] as const)
    assert.deepEqual(after.state![key], before.state![key], key + ' on ' + before.role);
  const count = before.state!.gameState!.players.reduce(
    (sum, p) => sum + (p as unknown as { settlementsBuilt: number }).settlementsBuilt,
    0,
  );
  // During placement a translucent hover preview may also be present.
  await p
    .frameLocator('iframe')
    .locator('g.settlement-piece')
    .nth(count - 1)
    .waitFor({ state: 'attached' });
}
export async function firstBoard(host: Page) {
  const { id } = await saved(host);
  return host.evaluate((id) => localStorage.getItem('offline-games.catan.v1.' + id)!, id);
}
export async function recoverTable(host: Page, guest: Page, sound: boolean, stale: string) {
  const group = [host, guest];
  const h = await saved(host),
    g = await saved(guest);
  const id = h.id;
  assert.ok(JSON.parse(stale).table.revision < g.revision);
  assert.equal(id, g.id);
  assert.notEqual(h.client, g.client);
  assert.equal(h.bindings[g.client], g.owner);
  assert.equal(g.bindings[h.client], h.owner);
  assert.ok(h.state!.devCardDeckOrder.length);
  assert.deepEqual(g.state!.devCardDeckOrder, []);
  const check = async () => {
    await Promise.all(group.map(paired));
    await same(host, h);
    await same(guest, g);
  };
  const pair = async () => {
    await button(host, 'pair').click();
    await exchangeCodes(host, guest, true);
    await check();
  };
  await check();
  for (const p of group) {
    await background(p, true);
    await p.waitForTimeout(700);
    await background(p, false);
    await check();
  }
  console.log('Both sides recovered from visibility/pagehide without re-pairing.');
  for (const p of [guest, host, guest]) {
    await interruptPhone(p, 650);
    await check();
  }
  console.log(
    'Three primary failures recovered with verified replacements and the original board and seats.',
  );
  await guest.evaluate(() =>
    (window as unknown as { testChannels: RTCDataChannel[] }).testChannels.forEach((dc) => dc.close()),
  );
  await button(guest, 'pair').click();
  await pair();
  console.log('Closed both routes and rejoined the live board via fresh QR.');
  await guest.reload();
  await resume(guest, id);
  await pair();
  await host.reload();
  await resume(host, id);
  await button(guest, 'pair').click();
  await pair();
  console.log('Independent guest and host reloads restored the exact game and private seats.');
  await leave(guest);
  await leave(host);
  await button(host, 'rename').click();
  await host.getByRole('textbox', { name: 'Name this saved game' }).fill('First voyage');
  await host.locator('dialog.ll-pair [data-yes]').click();
  await host.getByText(/First voyage/).waitFor();
  await button(host, 'host').click();
  await button(host, 'pair').waitFor();
  const wrong = await host.evaluate(
    (id) =>
      Object.keys(localStorage)
        .find((k) => k.startsWith('offline-games.catan.v1.') && !k.endsWith(id))!
        .split('.')
        .pop()!,
    id,
  );
  const before = await saved(host, id);
  assert.notEqual((await saved(host, wrong)).client, h.client);
  const guestBefore = await saved(guest, id);
  await resume(guest, id);
  await button(host, 'pair').click();
  await exchangeCodes(host, guest);
  await button(guest, 'resume').waitFor();
  assert.equal((await saved(host, id)).version, before.version);
  assert.equal((await saved(guest, id)).version, guestBefore.version);
  assert.equal((await saved(host, wrong)).state!.onlineLobby!.players.length, 1);
  await leave(host);
  assert.equal(await button(host, 'resume').count(), 2);
  console.log('Distinct named save slots isolated. Wrong match declined.');
  const other = await saved(host, wrong);
  const latest = await host.evaluate((id) => localStorage.getItem('offline-games.catan.v1.' + id)!, id);
  const replace = async (raw: string) => {
    await host.evaluate(({ id, raw }) => localStorage.setItem('offline-games.catan.v1.' + id, raw), {
      id,
      raw,
    });
    await host.reload();
  };
  // Replay a previously valid, older checkpoint with correct keys.
  await replace(stale);
  await resume(host, id);
  await resume(guest, id);
  await button(host, 'pair').click();
  await exchangeCodes(host, guest);
  await button(guest, 'resume').waitFor();
  assert.equal((await saved(guest, id)).version, guestBefore.version);
  await leave(host);
  await replace(latest);
  console.log('Rejected a stale host checkpoint without changing the guest save.');
  await guest.getByText('Remembered phones', { exact: true }).click();
  await guest.locator('[data-phone="' + h.owner + '"] [data-role=forget]').click();
  await guest.locator('dialog.ll-pair [data-yes]').click();
  await resume(host, id);
  await resume(guest, id);
  await button(host, 'pair').click();
  await exchangeCodes(host, guest);
  await button(guest, 'resume').waitFor();
  assert.equal((await saved(guest, id)).version, guestBefore.version);
  await guest.getByText('Remembered phones', { exact: true }).click();
  await guest.locator('[data-phone="' + h.owner + '"] [data-role=allow]').click();
  await leave(host);
  console.log('Blocked the saved phone, refused a new connection and explicitly allowed pairing again.');
  await resume(host, id);
  // The origin is offline. Use a separate key in a tab of the installed browser.
  const installedChrome = group.find((p) => p.context().browser()!.browserType().name() === 'chromium')!;
  const tab = await installedChrome.context().newPage();
  try {
    await tab.addInitScript(() => {
      const original = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name: string, version?: number) {
        return original.call(this, name === 'offline-games.device' ? 'test.impostor' : name, version);
      };
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key: string) {
        if (key === 'player.displayName') return 'Rowan';
        return get.call(this, key);
      };
    });
    await tab.goto(host.url());
    await button(tab, 'join').click();
    await button(host, 'pair').click();
    await exchangeCodes(host, tab);
    await button(tab, 'join').waitFor();
    assert.equal(await tab.locator('iframe').count(), 0);
  } finally {
    await tab.close();
  }
  await resume(guest, id);
  await pair();
  assert.equal((await saved(host, wrong)).version, other.version);
  console.log('Unrecognized phone refused. Correct original seat accepted after exit from both sides.');
  if (sound) {
    await leave(guest);
    await guest.evaluate(() => {
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        configurable: true,
        async value() {
          document.body.dataset.micRequested = 'yes';
          throw new DOMException('Denied', 'NotAllowedError');
        },
      });
    });
    await resume(guest, id);
    await button(host, 'pair').click();
    assert.equal(await guest.locator('body').getAttribute('data-mic-requested'), null);
    await guest.locator('[data-sound]').click();
    await guest.locator('[data-note]').filter({ hasText: 'use the code' }).waitFor();
    assert.equal(await guest.locator('body').getAttribute('data-mic-requested'), 'yes');
    await guest.locator('dialog[open] [data-read]').waitFor();
    await guest.evaluate(() => Reflect.deleteProperty(navigator.mediaDevices, 'getUserMedia'));
    console.log('Microphone required a tap and denial left QR available.');
    await Promise.all([connectAudio(host, [guest]), connectAudio(guest, [host])]);
    await guest.locator('[data-sound]').click();
    await host.locator('[data-sound]').click();
    await guest.locator('dialog.ll-pair[open]').waitFor({ state: 'hidden', timeout: 100000 });
    await check();
    console.log('Fresh acoustic negotiation rejoined via virtual microphones.');
  }
}
export async function resumeAfterRoll(host: Page, guest: Page) {
  const g = await saved(guest),
    h = await saved(host, g.id);
  await leave(guest);
  await leave(host);
  await host.reload();
  await guest.reload();
  await resume(host, h.id);
  await resume(guest, g.id);
  await button(host, 'pair').click();
  await exchangeCodes(host, guest);
  await Promise.all([paired(host), paired(guest)]);
  await same(host, h);
  await same(guest, g);
  console.log('Exact post-roll board, hands, bank, turn, log and unrevealed deck survived exit and reload.');
}
async function sharedId(host: Page): Promise<string> {
  return host.evaluate(
    () =>
      Object.keys(localStorage)
        .map((k) => k.startsWith('offline-games.catan.v1.') && JSON.parse(localStorage.getItem(k)!).table)
        .find((t) => t.role === 'local').id,
  );
}

export async function checkSharedPass(host: Page) {
  const id = await sharedId(host);
  const frame = host.frameLocator('iframe');
  const read = async () => (await saved(host, id)).state!.gameState!;
  const count = async () =>
    (await read()).log.filter((e) => (e as { text: string }).text.startsWith('rolled a ')).length;
  const first = await read();
  // A seven on the opening roll requires moving the robber. Pick a hex
  // without a victim so we can reach End Turn on any randomly dealt board.
  if (first.phase === 'move_robber') {
    const hexes = first.hexes as { id: number; hasRobber: boolean }[];
    const vertices = first.vertices as { building?: { playerId: string }; adjacentHexIds: number[] }[];
    const legal = hexes.filter((h) => !h.hasRobber);
    const target = legal.findIndex(
      (h) =>
        !vertices.some(
          (v) =>
            v.building && v.building.playerId !== first.currentPlayerId && v.adjacentHexIds.includes(h.id),
        ),
    );
    assert.ok(target >= 0);
    await frame.locator('.robber-targets > g').nth(target).dispatchEvent('click');
  }
  await frame.locator('button[title="End Turn"]').click();
  const reveal = frame.getByRole('button', { name: /show cards/i });
  const armed = frame.locator('button[data-auto-roll]');
  for (let i = 0; i < 5; i++) {
    await reveal.click();
    const pass = frame.locator('button[title="Pass / Done"]');
    await pass.waitFor();
    assert.equal(await armed.count(), 0);
    await pass.click();
  }
  await reveal.waitFor();
  await host.waitForTimeout(2100);
  assert.equal(await count(), 1);
  assert.equal((await read()).currentPlayerId, first.turnOrder[1]);
  await reveal.click();
  await armed.waitFor();
  // Pausing for the exit sheet must not commit a roll underneath it.
  await button(host, 'leave').click();
  await armed.waitFor({ state: 'hidden' });
  await host.waitForTimeout(2100);
  assert.equal(await count(), 1);
  await button(host, 'choose').click();
  await button(host, 'local').waitFor();
  await host.reload();
  await resume(host, id);
  await armed.waitFor();
  await armed.waitFor({ state: 'hidden' });
  await frame
    .locator('.og-announcement')
    .filter({ hasText: /rolled/ })
    .waitFor({ state: 'attached' });
  assert.equal(await count(), 2);
  assert.equal((await read()).currentPlayerId, first.turnOrder[1]);
  console.log(
    'Five special builds passed. No roll under handoff or exit. Resumed and rolled once for the new shared seat.',
  );
}

export async function resumeShared(host: Page) {
  const id = await sharedId(host);
  const state = await saved(host, id);
  await leave(host);
  await host.reload();
  await resume(host, id);
  await host.frameLocator('iframe').getByText('Player 6', { exact: true }).first().waitFor();
  await same(host, state);
  console.log('Shared six-player game restored separately.');
}
