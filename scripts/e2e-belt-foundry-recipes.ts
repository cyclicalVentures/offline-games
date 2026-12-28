/**
 * What goes into a motor and a battery, by real touch: a new match has the recipes of today, on the pages of the goods and in
 * what a machine really uses up. A match that an earlier version saved goes on with the ones it had.
 *   npx tsx scripts/e2e-belt-foundry-recipes.ts [--webkit]     WIDTH=568, 844 or 956
 *   BEFORE=<the tree of version 0.22.2, with its node_modules> also has that version begin a match, and opens it with this one.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, webkit, type Page } from 'playwright-core';
import { createServer } from 'vite';
import type { Good } from '../src/games/belt-foundry/shared';
import { action, observe, tap } from './belt-foundry-input';
import { launch, shot, solo } from './belt-foundry-play';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const [width, height] = { 568: [568, 320], 956: [956, 440] }[process.env.WIDTH ?? ''] ?? [844, 390];
/** Both versions at the same address, one after the other, so that they find the same saved matches. */
const PROFILE = '/tests/belt-foundry-ui-fabricators.ts';
/** The ship to begin with is the same in both. Everything else there is what that version was. */
const profile = { name: 'profile', load: (id: string) => (id.endsWith(PROFILE) ? readFileSync(process.cwd() + PROFILE, 'utf8') : null) };
const serve = async (root: string, port = 0) => (await createServer({ root, plugins: [profile], configFile: root + '/vite.config.ts', server: { host: '127.0.0.1', port, strictPort: !!port, hmr: false, watch: null }, logLevel: 'error' })).listen();
const browser = await engine.launch();
const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const errors: string[] = [];
const look = (p: Page, name: string) => shot(p, `recipes-${engine.name()}-${width}-${name}`);
const text = (p: Page, q: string) => p.locator(q).evaluateAll((all) => all.map((e) => (e as HTMLElement).innerText).join(' ').replace(/\s+/g, ' '));

async function open(url: string) {
  const p = await context.newPage();
  await launch(p, url, errors);
  p.setDefaultTimeout(40000);
  await observe(p);
  return p;
}
/** A new match whose ship has a fabricator of every size, saved by the version that runs at this address. */
async function begin(url: string) {
  const p = await open(url);
  await solo(p, 7, 0);
  await tap(p, 'menu');
  await tap(p, 'exit');
  await action(p, 'slots').waitFor();
  await p.evaluate(async (path) => ((await import(path)) as typeof import('../tests/belt-foundry-ui-fabricators')).saveFabricators(false, { polymer: 40, coolant: 20 }), PROFILE);
  await p.close();
}
async function resume(url: string) {
  const p = await open(url);
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await tap(p, 'resume');
  await p.locator('canvas[data-surface=map]').waitFor();
  await p.waitForFunction(() => !!window.watchBelt?.ship);
  if (await p.locator('.holding .hold').isVisible()) await tap(p, 'resume');
  return p;
}
const NAMES: Partial<Record<Good, string>> = { steel: 'Steel', wire: 'Wire', wafer: 'Wafer', control: 'Control assembly', polymer: 'Polymer', coolant: 'Coolant' };
type Takes = Partial<Record<Good, number>>;
const names = (takes: Takes) => Object.entries(takes).map(([g, n]) => n + ' ' + g).join(', ');
/** Opens the page of a good from the list. On a small screen the page lies over the list. */
async function page(p: Page, good: Good) {
  if (await action(p, 'list').count()) await tap(p, 'list');
  await tap(p, 'resource:' + good);
  await p.locator('.trade-head', { hasText: NAMES[good] ?? (good === 'motor' ? 'Motor' : 'Battery') }).waitFor();
}
/** What the page of a good says that goes into it. */
async function recipePage(p: Page, name: string, good: Good, takes: Takes) {
  await page(p, good);
  const all = await text(p, '.exchange');
  const recipe = all.slice(all.search(/Recipe/i), all.search(/Used to make/i));
  await look(p, `${name}-${good}-page`);
  const says = Object.fromEntries((Object.keys(NAMES) as Good[]).map((g) => [g, recipe.includes(NAMES[g]!)]));
  assert.deepEqual(says, Object.fromEntries((Object.keys(NAMES) as Good[]).map((g) => [g, !!takes[g]])), recipe);
  for (const n of Object.values(takes)) assert.match(recipe, new RegExp(`\\b${n}\\b`));
}
/** What the machine wants for the next two batches, and that some come out of it. */
async function makes(p: Page, name: string, id: number, good: Good, takes: Takes) {
  const want = Object.fromEntries(Object.entries(takes).map(([g, n]) => [g, n * 2]));
  await p.waitForFunction(({ id, want }) => {
    const room = Object.values(window.watchBelt.view.ships).flatMap((s) => (s.own ? Object.entries(s.modules) : [])).find(([key]) => +key === id)?.[1];
    const has = room?.fab?.batch && room.input?.want;
    return has && Object.keys(has).length === Object.keys(want).length && Object.entries(want).every(([g, n]) => has[g as keyof typeof has] === n);
  }, { id, want }, { timeout: 120000 });
  const made = () => p.evaluate((good) => window.watchBelt.view.me.owned[good] ?? 0, good);
  const before = await made();
  await p.waitForFunction(({ good, n }) => (window.watchBelt.view.me.owned[good] ?? 0) > n, { good, n: before }, { timeout: 120000 });
  await look(p, `${name}-${good}-made`);
  console.log(`  ✓ ${name}: ${names(takes)} on the page and in the machine, ${good} ${before} → ${await made()}`);
}
/** Everywhere a player can see it, and then what the machine takes for the next ones. */
async function check(p: Page, name: string, motor: Takes, battery: Takes) {
  await tap(p, 'resources');
  await recipePage(p, name, 'motor', motor);
  await recipePage(p, name, 'battery', battery);
  for (const good of ['control', 'wafer', 'wire'] as const) {
    await page(p, good);
    const used = await text(p, '.exchange');
    const list = used.slice(used.search(/Used to make/i), used.search(/Rooms built with it/i));
    assert.deepEqual([/Motor/.test(list), /Battery/.test(list)], [!!motor[good], !!battery[good]], good + ': ' + list);
  }
  await tap(p, 'leaveMarket');

  const { id } = await p.evaluate(() => window.watchBelt.rooms.find((r) => r.type === 'fab2')!);
  await p.evaluate((id) => (window.watchBelt.lookAtRoom(id, 24), window.watchBelt.unfocus()), id);
  const at = await p.evaluate(() => window.watchBelt.rooms.find((r) => r.type === 'fab2')!);
  await p.touchscreen.tap(at.x, at.y);
  await p.locator('.sheet h2', { hasText: /^Fabricator II$/ }).waitFor();
  await makes(p, name, id, 'motor', motor);
  // The other recipe, out of the list of the same machine.
  const option = p.locator('.picker [role=option][data-value=battery]');
  do await tap(p, 'pick:recipe');
  while (!(await option.waitFor({ timeout: 2000 }).then(() => true, () => false)));
  await option.scrollIntoViewIfNeeded();
  await look(p, name + '-list');
  await option.tap();
  await makes(p, name, id, 'battery', battery);
}
const former = process.env.BEFORE ? await serve(process.env.BEFORE) : undefined;
let server: Awaited<ReturnType<typeof serve>> | undefined;
try {
  if (former) {
    const url = former.resolvedUrls!.local[0];
    await begin(url);
    await former.close();
    server = await serve(process.cwd(), +new URL(url).port);
    const p = await resume(server.resolvedUrls!.local[0]);
    await check(p, 'old match', { steel: 4, wire: 4, control: 2 }, { wire: 4, polymer: 4, wafer: 2, coolant: 2 });
    await p.close();
  } else {
    server = await serve(process.cwd());
    const url = server.resolvedUrls!.local[0];
    await begin(url);
    const p = await resume(url);
    await check(p, 'new match', { steel: 2, wire: 8, wafer: 2 }, { steel: 3, polymer: 4, coolant: 2 });
    await p.close();
  }
  assert.deepEqual(errors, []);
  console.log(`PASS recipes ${engine.name()} ${width}`);
} catch (e) {
  for (const p of context.pages()) await look(p, 'failed');
  throw e;
} finally {
  await browser.close();
  await former?.close();
  await server?.close();
}
