/** Walks through Belt Foundry and the windows around it with real touch and looks for controls that a
 * browser brings along. Uses every list and every question on the way: by touch, beside it, with the
 * keyboard, and while the match goes on. Both engines, two sizes. BELT_SHOTS keeps pictures. */
import { chromium, webkit, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { MADE, MODULES, RECIPES, GOOD_INFO, GOODS } from '../src/games/belt-foundry/shared';
import { enterAmount, action, choose, middle, observe, pieces, reveal, tap } from './belt-foundry-input';
import { noNativeWindows, ringed, styled } from './belt-foundry-look';
import { launch, mode, shot, site, solo } from './belt-foundry-play';
import { fingers, wait } from './belt-foundry-touch';

assert.equal(mode, 'dev');
const server = await site();
const url = server.resolvedUrls!.local[0];

async function play(p: Page, name: string) {
  const key = (k: string) => tap(p, k);
  const f = await fingers(p);
  const look = async (scene: string, save = true) => {
    await styled(p, name + ' ' + scene);
    if (save) await shot(p, name + '-' + scene);
  };
  const list = p.locator('.picker');
  const option = (v: string) => list.locator('[role=option][data-value="' + v + '"]');
  const chosen = () => list.locator('[aria-selected=true]').getAttribute('data-value');
  const tick = () => p.evaluate(() => window.watchBelt.view.tick);
  // Playwright's tap is a touch point that goes down and up in the browser, which makes the click.
  const press = (el: ReturnType<typeof option>) => el.tap();

  await look('menu', false);
  await key('help');
  await look('help', false);
  await key('home');
  await key('solo');
  await look('setup', false);
  await ringed(p, 'setup');
  await key('back');
  await solo(p, 7, 0);
  await observe(p);
  for (const panel of ['systems', 'cargo', 'ships', 'route', 'race', 'alerts', 'menu', 'depot']) {
    if (panel === 'depot') await key('resources');
    // The smallest phones have it in the menu.
    if (panel === 'alerts' && !(await action(p, panel).first().isVisible())) await key('menu');
    await key(panel);
    await look(panel, false);
    await ringed(p, panel, 2);
    await key('close');
  }
  await key('systems');
  await key('rename');
  await look('rename', false);
  await key('close');
  await key('resources');
  await look('resources');
  await key('resource:steel');
  await look('good', false);
  await ringed(p, 'good');
  await key('leaveMarket');
  await key('pause');
  await look('paused');
  await ringed(p, 'paused', 2);
  await key('resume');
  await p.locator('.holding .hold').waitFor({ state: 'hidden' });

  // A fabricator, and what it can make.
  await key('build');
  await reveal(p, 'category:Industry');
  await look('builder', false);
  await key('partInfo:fab1');
  await look('part', false);
  await key('use:fab1');
  await key('place');
  await key('apply');
  await p.locator('.workshop').waitFor({ state: 'hidden' });
  const open = async () => {
    await key('systems');
    await p
      .getByRole('button', { name: /Fabricator I/ })
      .first()
      .tap();
    await action(p, 'pick:recipe').waitFor();
  };
  await open();
  await look('recipe-closed');
  await press(action(p, 'pick:recipe'));
  await list.waitFor();
  await look('recipe-open');
  const { tier } = MODULES.fab1.fab!;
  const makes = MADE.filter((g) => RECIPES[g].tier <= tier);
  assert(makes.length < MADE.length);
  assert.deepEqual(
    await list.locator('[role=option]').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.value)),
    ['', ...makes],
    'only what this fabricator can make',
  );
  for (const g of makes) {
    const text = (await option(g).innerText()).replace(/\s+/g, ' ');
    const { inputs, output, seconds } = RECIPES[g];
    assert.equal(text, [GOOD_INFO[g].name, ...GOODS.flatMap((k) => inputs[k] ?? []), output, seconds + ' s'].join(' '), 'amounts of ' + g);
    assert.equal(await option(g).locator('.packet, .bf-badge, .bf-ore, svg, i').count() > 1, true, 'pictures of the goods');
  }
  // Behind the open list the match goes on, and nothing there can be reached.
  const started = await tick();
  await p.waitForFunction((t) => window.watchBelt.view.tick > t + 5, started);
  assert(await list.isVisible());
  assert.equal(await p.locator('.panels').evaluate((e) => (e as HTMLElement).inert), true);
  // The list scrolls below a finger without choosing anything.
  const rolls = await list.locator('[role=listbox]').evaluate((e) => e.scrollHeight > e.clientHeight + 1);
  const sizes = await list.locator('[role=option]').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().height));
  assert(Math.min(...sizes) >= 44, 'every line is high enough for a finger');
  if (rolls) {
    const a = await middle(option(makes[1]));
    await f.drag(a, { x: a.x, y: a.y - 70 });
    assert(await list.isVisible());
    assert((await list.locator('[role=listbox]').evaluate((e) => e.scrollTop)) > 20, 'the list scrolled');
  }
  // Beside the list, the button with the cross and Escape change nothing.
  assert.equal(await chosen(), '');
  await p.touchscreen.tap(8, 160);
  await list.waitFor({ state: 'hidden' });
  await key('pick:recipe');
  await key('unpick');
  await list.waitFor({ state: 'hidden' });
  await key('pick:recipe');
  await p.keyboard.press('Escape');
  await list.waitFor({ state: 'hidden' });
  assert.equal(await action(p, 'pick:recipe').getAttribute('data-value'), '');
  const recipe = () => p.evaluate(() => Object.values(window.watchBelt.ship!.modules).find((m) => m.fab)!.fab!.good);
  assert.equal(await recipe(), null);
  // By touch.
  await press(action(p, 'pick:recipe'));
  await press(option(makes[1]));
  await list.waitFor({ state: 'hidden' });
  await p.waitForFunction((g) => Object.values(window.watchBelt.ship!.modules).find((m) => m.fab)!.fab!.good === g, makes[1]);
  assert.equal(await action(p, 'pick:recipe').getAttribute('data-value'), makes[1]);
  await look('recipe-chosen');
  // With a keyboard: arrows, the first letters, Enter. The focus goes back to the button.
  await action(p, 'pick:recipe').focus();
  await p.keyboard.press('Enter');
  await list.waitFor();
  assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('role')), 'listbox');
  const at = () => list.locator('[role=listbox]').getAttribute('aria-activedescendant');
  assert.equal(await at(), 'pick-' + makes[1]);
  await p.keyboard.press('ArrowDown');
  assert.equal(await at(), 'pick-' + (makes[2] ?? makes[1]));
  await p.keyboard.press('Home');
  assert.equal(await at(), 'pick-');
  await p.keyboard.press('End');
  assert.equal(await at(), 'pick-' + makes.at(-1));
  await p.keyboard.type(GOOD_INFO[makes[0]].name.slice(0, 3).toLowerCase());
  assert.equal(await at(), 'pick-' + makes[0]);
  await look('recipe-keyboard');
  await p.keyboard.press('Enter');
  await list.waitFor({ state: 'hidden' });
  await p.waitForFunction((g) => Object.values(window.watchBelt.ship!.modules).find((m) => m.fab)!.fab!.good === g, makes[0]);
  assert.equal(await p.evaluate(() => (document.activeElement as HTMLElement).dataset.do), 'pick:recipe');
  await choose(p, 'recipe', '');
  await p.waitForFunction(() => Object.values(window.watchBelt.ship!.modules).find((m) => m.fab)!.fab!.good === null);
  await key('close');

  // Who to trade with, and what to throw out.
  await key('transfer');
  await look('transfer');
  await press(action(p, 'pick:peer'));
  await list.waitFor();
  await look('peer-open');
  await key('unpick');
  await key('close');
  await key('cargo');
  await key('jettison');
  await look('jettison');
  await press(action(p, 'pick:discardKind'));
  await list.waitFor();
  await look('cargo-open');
  await press(option('steel'));
  await list.waitFor({ state: 'hidden' });
  assert.match(await action(p, 'pick:discardKind').innerText(), /Steel/);
  // A question. The match goes on, and a second look decides.
  const steel = () => p.evaluate(() => window.watchBelt.ship!.cargo.stock.steel ?? 0);
  const had = await steel();
  await enterAmount(p, 'discard', '3');
  const sheet = p.locator('.ask');
  await press(action(p, 'releaseCargo'));
  await sheet.waitFor();
  await look('question');
  const asked = await tick();
  await p.waitForFunction((t) => window.watchBelt.view.tick > t + 5, asked);
  assert.equal(await p.evaluate(() => (document.activeElement as HTMLElement).dataset.do), 'no');
  await p.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden' });
  await key('releaseCargo');
  await p.touchscreen.tap(8, 160);
  await sheet.waitFor({ state: 'hidden' });
  await key('releaseCargo');
  await key('no');
  assert.equal(await steel(), had);
  await key('releaseCargo');
  await press(action(p, 'yes'));
  await p.waitForFunction((n) => window.watchBelt.ship!.cargo.stock.steel === n, had - 3);
  await sheet.waitFor({ state: 'hidden' });

  // Builder: throw the draft away, take a room out.
  await key('build');
  const built = await pieces(p);
  const room = built.find((m) => m.type === 'airlock')!;
  const cell = await p.evaluate(([x, y]) => window.watchBelt.grid(x, y), [room.x, room.y]);
  await p.touchscreen.tap(cell.x, cell.y);
  await key('erase');
  assert.equal((await pieces(p)).length, built.length - 1);
  await key('materials');
  await look('parts', false);
  await tap(p, 'resetPlan', '.panels');
  await look('draft-question');
  await key('no');
  assert.equal((await pieces(p)).length, built.length - 1);
  await tap(p, 'resetPlan', '.panels');
  await key('yes');
  assert.deepEqual(await pieces(p), built);
  await key('leaveGrid');

  // The market. Each type of order shows its own fields.
  await key('resources');
  await key('floor:market');
  await key('good:steel');
  await key('side:buy');
  await look('ticket');
  const fields = { market: ['budget'], limit: ['price'], stop: ['budget', 'trigger'], stopLimit: ['price', 'trigger'] };
  for (const [kind, want] of [...Object.entries(fields), ['market', fields.market] as const]) {
    await press(action(p, 'pick:kind'));
    await list.waitFor();
    if (kind === 'limit') await look('kind-open');
    await press(option(kind));
    await list.waitFor({ state: 'hidden' });
    assert.equal(await action(p, 'pick:kind').getAttribute('data-value'), kind);
    const there = await p
      .locator('.trading-floor :is([name=price],[name=trigger],[name=budget],[data-do="edit:price"],[data-do="edit:trigger"],[data-do="edit:budget"])')
      .evaluateAll((all) => [...new Set(all.map((e) => e.getAttribute('name') ?? (e as HTMLElement).dataset.do!.split(':')[1]))].sort());
    assert.deepEqual(there, [...want].sort(), kind + ' order');
    if (kind === 'stopLimit') await look('kind-stop-limit');
  }
  await key('leaveMarket');

  // Giving up can be taken back.
  await key('menu');
  await key('concede');
  await look('concede');
  await key('no');
  assert.equal(await p.evaluate(() => !!window.watchBelt.view.result), false);
  await key('exit');
  await action(p, 'solo').waitFor();

  // Another name for a saved match, with the keyboard of an iPhone over half of the screen.
  await key('slots');
  await key('renameSlot:0');
  const title = p.locator('.ask [name=answer]');
  await title.fill('Not this one');
  await look('match-name');
  await ringed(p, 'match-name');
  await title.focus();
  await p.evaluate(() => {
    Object.defineProperty(visualViewport!, 'height', { value: Math.round(innerHeight * 0.53), configurable: true });
    visualViewport!.dispatchEvent(new Event('resize'));
  });
  await p.locator('.bf.keyboard').waitFor();
  assert.deepEqual(
    await p.locator('.ask').evaluate((el) =>
      ['[name=answer]', '[data-do=no]', '[data-do=yes]'].filter((q) => {
        const r = el.querySelector(q)!.getBoundingClientRect();
        const box = el.firstElementChild!.getBoundingClientRect();
        return r.top < Math.max(0, box.top) || r.bottom > Math.min(visualViewport!.height, box.bottom);
      }),
    ),
    [],
    'above the keyboard',
  );
  await shot(p, name + '-match-name-keyboard');
  await p.evaluate(() => {
    delete (visualViewport as unknown as { height?: number }).height;
    visualViewport!.dispatchEvent(new Event('resize'));
  });
  await key('no');
  assert.equal(await p.locator('.save', { hasText: 'Not this one' }).count(), 0);
  await key('renameSlot:0');
  await title.fill('Quiet game');
  await key('yes');
  await p.locator('.save', { hasText: 'Quiet game' }).waitFor();
  await look('save-names');
  await key('back');

  // A saved match that no longer fits.
  await p.evaluate(
    () =>
      new Promise<void>((done, fail) => {
        const request = indexedDB.open('offline-games.belt-foundry', 1);
        request.onerror = fail;
        request.onsuccess = () => {
          const t = request.result.transaction(['slots', 'checkpoints'], 'readwrite');
          for (const name of ['slots', 'checkpoints']) {
            const store = t.objectStore(name);
            const cursor = store.openCursor();
            cursor.onsuccess = () => {
              if (!cursor.result) return;
              cursor.result.update({ ...cursor.result.value, rules: 'older' });
              cursor.result.continue();
            };
          }
          t.oncomplete = () => (request.result.close(), done());
        };
      }),
  );
  await key('slots');
  await action(p, 'deleteSlot:0').waitFor();
  await look('saves');
  await key('deleteSlot:0');
  await look('delete-question');
  await key('no');
  await action(p, 'deleteSlot:0').waitFor();
  await key('deleteSlot:0');
  await key('yes');
  await action(p, 'deleteSlot:0').waitFor({ state: 'hidden' });
  await key('back');

  // Blueprints without a match: the builder, a name, the list and its question.
  await key('workshop');
  await look('blueprints-empty', false);
  await key('newDesign');
  await look('workshop');
  await key('designs');
  await p.locator('[name=designName]').fill('Mole');
  await look('blueprint-name');
  await ringed(p, 'blueprint-name');
  await key('saveDesign');
  await key('materials');
  await look('blueprint-parts', false);
  await key('close');
  await key('leaveGrid');
  await look('blueprints');
  await p.locator('[data-do^=dropDesign]').first().tap();
  await look('blueprint-question');
  await key('keepDesign');
  await p.locator('[data-do^=openDesign]').first().waitFor();
  await key('home');

  // Pairing, from the game and from the lobby on the game picker.
  const dialog = p.locator('dialog.ll-pair[open]');
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  async function pairing(scene: string) {
    await dialog.first().waitFor();
    await p.waitForFunction(() => !document.querySelector<HTMLElement>('.ll-pair details')!.hidden);
    await look(scene);
    await dialog.locator('summary').tap();
    await dialog.locator('textarea').scrollIntoViewIfNeeded();
    await look(scene + '-code');
    await ringed(p, scene);
    await dialog.getByRole('button', { name: 'Paste code' }).tap();
    await p.locator('#incoming-code').fill('not a code');
    await look(scene + '-paste');
    await p.locator('#close-reader').tap();
    await cancel.tap();
    await dialog.waitFor({ state: 'hidden' });
  }
  await key('host');
  await look('host', false);
  await key('pair');
  await pairing('pairing');
  await key('back');
  await p.locator('.lib-back').tap();
  await p.locator('.lib-lobby summary').tap();
  await styled(p, 'lobby');
  await shot(p, name + '-lobby');
  await ringed(p, 'lobby');
  await p.locator('[data-lobby=host]').tap();
  await pairing('lobby-pairing');
  await p.locator('[data-action=share-update]').tap();
  await dialog.waitFor();
  await styled(p, 'share');
  await dialog.getByRole('button', { name: 'Close' }).tap();
  // Remembered phones, with one to forget.
  await p.evaluate(() => {
    const id = 'ab'.repeat(32);
    localStorage.setItem('offline-games.phone.' + id, JSON.stringify({ id, name: 'Red phone', seen: Date.now() }));
  });
  await p.goto(url + '?phones=1');
  await p.locator('.lib-saves summary').waitFor();
  await styled(p, 'phones');
  await shot(p, name + '-phones');
  await p.locator('[data-role=forget]').tap();
  await dialog.waitFor();
  await styled(p, 'forget');
  await shot(p, name + '-forget');
  await cancel.tap();
  await dialog.waitFor({ state: 'hidden' });
  await p.locator('[data-role=forget]').tap();
  await dialog.getByRole('button', { name: 'Forget' }).tap();
  await p.locator('[data-role=allow]').waitFor();

  // A saved game of the other app: another name, and away with it. Its own program is not needed here.
  await p.route('**/src/library/packages.ts*', async (route) => {
    const answer = await route.fetch();
    const body = (await answer.text()).replace('export async function installed(', 'export const installed = async () => true;\nasync function unused(');
    await route.fulfill({ response: answer, body });
  });
  await p.goto(url);
  await p.evaluate(async (path) => {
    const { newTable, commit } = (await import(path)) as typeof import('../src/library/saves');
    const ann = { id: 'a', name: 'Ann', isHost: true, isBot: false, isConnected: true };
    const gameState = {
      roomCode: 'LOCAL', status: 'playing', players: [ann], phase: 'ROLL', currentPlayerId: 'a', turnOrder: ['a'],
      hexes: [1], vertices: {}, edges: {}, devCardDeckCount: 0, log: [],
    };
    const state = { gameState, onlineLobby: null, onlineRole: null, localPlayerId: 'a', gameMode: 'hotseat', devCardDeckOrder: [], chatMessages: [] };
    commit(newTable('local', '', ''), state, 1);
  }, '/src/library/saves.ts');
  await p.goto(url + '?game=catan-web');
  const saved = p.locator('[data-save]');
  await saved.waitFor();
  await styled(p, 'saved games');
  await p.locator('[data-role=rename]').tap();
  await dialog.locator('input').fill('Never mind');
  await styled(p, 'name');
  await cancel.tap();
  await dialog.waitFor({ state: 'hidden' });
  assert.match(await saved.innerText(), /^Catan/);
  await p.locator('[data-role=rename]').tap();
  await dialog.locator('input').fill('First voyage');
  await shot(p, name + '-name');
  await p.keyboard.press('Enter');
  await saved.getByText('First voyage').waitFor();
  await p.locator('[data-role=delete]').tap();
  await dialog.waitFor();
  await styled(p, 'delete a saved game');
  await shot(p, name + '-delete-saved');
  await cancel.tap();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await saved.count(), 1);
  await p.locator('[data-role=delete]').tap();
  await dialog.getByRole('button', { name: 'Delete' }).tap();
  await saved.waitFor({ state: 'detached' });
}

const errors: string[] = [];
try {
  for (const engine of [chromium, webkit]) {
    if (process.env.ENGINE && process.env.ENGINE !== engine.name()) continue;
    const browser = await engine.launch();
    try {
      for (const [width, height] of [
        [844, 390],
        [568, 320],
      ]) {
        if (process.env.WIDTH && +process.env.WIDTH !== width) continue;
        const name = 'controls-' + engine.name() + '-' + width;
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
        const p = await context.newPage();
        try {
          await noNativeWindows(p, errors);
          await launch(p, url, errors);
          await play(p, name);
        } catch (e) {
          await shot(p, name + '-failure');
          throw Error(name + ': ' + (e as Error).message, { cause: e });
        }
        console.log('Checked', name);
        await context.close();
        await wait(100);
      }
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS no control of a browser');
} finally {
  await server.close();
}
