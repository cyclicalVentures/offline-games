/** Touch down during the builder's own inertia. Locator.tap() would scroll
 * the target first and hide the jump. Use screen coordinates throughout. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Locator, type Page } from 'playwright-core';
import { action, grid, middle, observe, pieces, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { fingers } from './belt-foundry-touch';
import { viewport } from './belt-foundry-viewport';

const errors: string[] = [];
const server = await site('dev');
const y = (button: Locator) => button.evaluate(el => el.getBoundingClientRect().top);
async function check(p: Page, name: string) {
  const f = await fingers(p);
  const tree = p.locator('.drydock .tree');
  const row = (key: string) => action(p, key, '.tree');
  const open = (key: string) => row(key).getAttribute('aria-expanded');
  const jump = async (button: Locator, stage: string, before: number) => {
    const delta = await y(button) - before;
    console.log(name, stage, 'change in y', delta);
    if (Math.abs(delta) > 1) errors.push(name + ' ' + stage + ' jumped ' + delta);
  };
  const key = (k: string) => tap(p, k);
  await observe(p);
  for (const k of ['solo', 'mode:colony', 'rivals:0']) await key(k);
  await p.locator('[name=seed]').fill('7');
  await key('start');
  await p.locator('canvas[data-surface=map]').waitFor();
  await key('close');
  await key('build');
  await p.evaluate(() => document.fonts.ready.then(() => true));
  const base = await pieces(p);
  const box = (await tree.boundingBox())!;
  const a = { x: box.x + box.width / 2, y: box.y + box.height * 0.65 };
  // A short flick continues through the lower half of the closed list.
  await f.down(a);
  await f.slide({ x: a.x, y: a.y - 56 }, 9);
  await f.up();
  const at = await tree.evaluate(el => el.scrollTop);
  await p.waitForTimeout(45);
  const target = await tree.evaluate(el => {
    const r = el.getBoundingClientRect();
    const button = [...el.querySelectorAll<HTMLElement>('.branch')].reverse().find(b => {
      const t = b.getBoundingClientRect();
      return t.bottom < r.bottom && t.top > r.top + 12;
    })!;
    const b = button.getBoundingClientRect();
    return { x: b.left + 25, y: b.top + 22, key: button.dataset.do!, top: el.scrollTop };
  });
  console.log(name, 'rolling', at, target.top, target.key);
  assert(target.top > at, 'tap while momentum is active');
  await f.down(target);
  const before = await y(row(target.key));
  await shot(p, name + '-press');
  await f.up();
  if (await open(target.key) !== 'true') errors.push(name + ' first tap lost');
  else {
    await jump(row(target.key), 'first tap', before);
    await key(target.key);
  }
  assert.deepEqual(await pieces(p), base);
  const last = 'category:Passengers';
  const family = 'family:Oxygen';
  await f.drag(a, { x: a.x, y: box.y + 4 });
  await tree.evaluate(el => el.scrollTop = el.scrollHeight);
  const toggle = async (id: string, value: boolean) => {
    const button = row(id);
    const point = await middle(button);
    const top = await y(button);
    await p.touchscreen.tap(point.x, point.y);
    await p.waitForTimeout(200);
    assert.equal(await open(id), String(value));
    await jump(button, id + ' ' + value, top);
  };
  await toggle(last, true);
  await toggle(family, true);
  const oxygen = row('part:bigOxygen');
  const handle = await oxygen.elementHandle();
  await key('part:bigOxygen');
  await shot(p, name + '-advanced-oxygen');
  assert(await handle.evaluate(el => el.isConnected && el.classList.contains('active')));
  await key('clearTool');
  // Exercise an actual refresh with a projected restock above the held row.
  // Only the editor sees this stock for one update. The next tick restores it.
  await key('category:Power');
  await key('family:Batteries');
  const part = await middle(oxygen);
  const height = await y(oxygen);
  await f.down(part);
  const changed = await p.evaluate(async path => {
    const { Editor } = await import(path) as typeof import('../src/games/belt-foundry/ui/editor');
    const { refresh } = Editor.prototype;
    return new Promise<number>(resolve => {
      Editor.prototype.refresh = function (v, busy) {
        const ship = v?.ships[this.id];
        if (!v || !ship?.own) return refresh.call(this, v, busy);
        Editor.prototype.refresh = refresh;
        const stock = { ...v.me.owned, steel: 500, battery: 500, lattice: 500, wire: 500, wafer: 500 };
        const copy = { ...ship, planSupply: { available: stock, owned: stock } };
        const batteries = document.querySelector('[data-key="family:Batteries"]')!;
        const before = batteries.getBoundingClientRect().height;
        refresh.call(this, { ...v, ships: { ...v.ships, [this.id]: copy } }, busy);
        resolve(before - batteries.getBoundingClientRect().height);
      };
    });
  }, '/src/games/belt-foundry/ui/editor.ts');
  assert(changed > 0, 'shortage rows above the finger shrank');
  await jump(oxygen, 'restock', height);
  await p.waitForFunction(() => document.querySelector('[data-part=latticeBattery] .lacks')?.textContent);
  await jump(oxygen, 'stock restored', height);
  await f.up();
  assert(await handle.evaluate(el => el.isConnected && el.classList.contains('active')));
  await key('clearTool');
  await toggle(family, false);
  await toggle(last, false);
  await shot(p, name + '-collapsed');
  assert.deepEqual(await pieces(p), base);
  const connect = action(p, 'connect');
  const checkConnection = async (when: string, disconnected: boolean) => {
    const lit = await connect.evaluate(el => getComputedStyle(el).boxShadow !== 'none');
    if (lit !== disconnected) errors.push(name + ' wrong Connect state ' + when);
  };
  await checkConnection('initial', false);
  const m = base.find(m => m.type === 'command')!;
  for (let i = 0; i < 2; ++i) await key('outGrid');
  await f.drag(await grid(p, m.x, m.y), await grid(p, -1, -5));
  await checkConnection('split', true);
  await shot(p, name + '-split');
  await key('connect');
  await action(p, 'applyCorridors').waitFor();
  await checkConnection('preview', true);
  await shot(p, name + '-preview');
  for (const [k, split] of [['cancelCorridors', true], ['connect', true], ['applyCorridors', false], ['undo', true], ['redo', false]] as const) {
    await key(k);
    await checkConnection(k, split);
  }
  await shot(p, name + '-connected');
  await key('leaveGrid');
  await key('center');
  const bin = await p.evaluate(() => window.watchBelt.room('smallStorage'));
  await p.touchscreen.tap(bin.x, bin.y);
  const summary = p.locator('.sheet .advanced summary');
  await summary.waitFor();
  const point = await middle(summary);
  const top = await y(summary);
  await p.touchscreen.tap(point.x, point.y);
  const first = action(p, 'first');
  await first.waitFor();
  await jump(summary, 'Advanced', top);
  await middle(first);
  const button = await first.elementHandle();
  const pressed = await first.getAttribute('aria-pressed');
  const firstTop = await y(first);
  await first.tap();
  await p.waitForFunction(value => document.querySelector('[data-do=first]')?.getAttribute('aria-pressed') !== value, pressed);
  await p.waitForTimeout(500);
  assert(await button.evaluate(el => el.isConnected));
  await jump(first, 'Fill first', firstTop);
  await shot(p, name + '-advanced');
  const close = await middle(summary);
  const closeTop = await y(summary);
  await p.touchscreen.tap(close.x, close.y);
  await first.waitFor({ state: 'hidden' });
  await p.waitForTimeout(450);
  await jump(summary, 'Advanced collapsed', closeTop);
}
try {
  for (const [engine, width, height, edge] of [[chromium, 667, 375, 0], [webkit, 874, 402, 62]] as const) {
    const browser = await engine.launch();
    try {
      const p = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
      await launch(p, server.resolvedUrls!.local[0], errors);
      await viewport(p, engine === chromium ? await p.context().newCDPSession(p) : undefined, width, height, edge);
      await check(p, engine.name());
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  console.log(errors);
  await server.close();
}
