/**
 * A part of the ship that no corridor leads to, with an airlock of its own: laid out by finger in the builder, which says
 * how bots get there, built, given a recipe, and served by bots that fly from airlock to airlock on the map.
 *   npx tsx scripts/e2e-belt-foundry-airlocks.ts [--webkit] [--phones]   (host and guest, both build one)
 */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import type { ModuleType } from '../src/games/belt-foundry/shared';
import { above, action, choose, middle, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, shot, site, solo } from './belt-foundry-play';
import { home, joinLobby, openBelt, phones } from './belt-foundry-party';
import { fingers } from './belt-foundry-touch';

const web = process.argv.includes('--webkit');
const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
const errors: string[] = [];
const close: (() => Promise<void>)[] = [];

async function play(p: Page, who: string) {
  const key = (k: string) => tap(p, k);
  const f = await fingers(p);
  const good = (what: string) => console.log(`  ✓ ${who}: ${what}`);
  const says = () => p.locator('.drawing output').innerText();
  const put = async (folder: string, type: ModuleType, x: number, y: number) => {
    await reveal(p, 'category:' + folder);
    if (!(await action(p, 'part:' + type).waitFor({ timeout: 5000 }).then(() => true, () => false))) {
      await shot(p, `airlocks-${who}-folder`);
      const list = await action(p, 'category:' + folder).evaluate((el) => ({ open: el.getAttribute('aria-expanded'), top: el.getBoundingClientRect().top, held: document.querySelector('.drawing')?.className }));
      throw new Error(`${folder} did not open: ${JSON.stringify(list)}`);
    }
    await f.down(await middle(action(p, 'part:' + type)));
    await f.slide(await above(p, type, x, y));
    // A finger that leaves while it moves is a flick, and Chromium swallows the tap after a flick.
    await p.waitForTimeout(150);
    await f.up();
    assert((await pieces(p)).some((m) => m.type === type && m.x === x && m.y === y), `${type} at ${x}, ${y}: ${JSON.stringify((await pieces(p)).slice(-2))}`);
  };
  await key('build');
  // Under the storage room, which has no door to it. The corridor touches nothing of the rest.
  await put('Industry', 'fab1', -2, 3);
  await put('Structure', 'corridor', 0, 4);
  await shot(p, `airlocks-${who}-cut-off`);
  assert.match(await says(), /corridor/i);
  assert.doesNotMatch(await says(), /airlock to airlock/, 'nobody gets there yet');
  await put('Structure', 'airlock', 1, 4);
  assert.match(await says(), /Bots fly from airlock to airlock, and only while the ship is slow/);
  await shot(p, `airlocks-${who}-builder`);
  good('the builder says that bots fly there, once it has an airlock');
  await key('apply');
  await p.locator('.workshop').waitFor({ state: 'hidden' });
  const part = (type: string) => p.evaluate((type) => Object.entries(window.watchBelt.ship!.modules).find(([, m]) => m.type === type && m.y > 2)?.[0], type);
  await p.waitForFunction(() => ['fab1', 'corridor', 'airlock'].every((type) => Object.values(window.watchBelt.ship!.modules).some((m) => m.type === type && m.y > 2)), null, { timeout: 90000 });
  good('bots build it');
  await key('systems');
  await p.getByRole('button', { name: /Fabricator I/ }).first().tap();
  await choose(p, 'recipe', 'steel');
  await key('close');
  await key('center');
  /** Every place where one of its bots went out or came in, seen from the ship. */
  const id = Number(await part('fab1'));
  const seen = await p.evaluate(
    async (id) => {
      const flights: { task: string | null; to: number | null; carrying: unknown }[] = [];
      const out = new Set<string>();
      const end = performance.now() + 60000;
      while (performance.now() < end) {
        const { view, ship } = window.watchBelt;
        for (const [bot, b] of Object.entries(view.bots)) {
          const flying = b.place !== 'depot' && 'from' in b.place;
          const to = b.to && typeof b.to === 'object' && 'module' in b.to ? Number(b.to.module) : null;
          if (flying && !out.has(bot)) flights.push({ task: b.task, to, carrying: b.carrying });
          if (flying) out.add(bot);
          else out.delete(bot);
        }
        const m = ship!.modules[id] as { energy?: { stored: number } };
        if (m.energy?.stored && flights.some((x) => x.to === id)) return { flights, energy: m.energy.stored, outside: out.size };
        await new Promise(requestAnimationFrame);
      }
      return { flights, energy: 0, outside: out.size };
    },
    id,
  );
  assert(seen.energy > 0, `energy in the fabricator: ${JSON.stringify(seen)}`);
  assert(seen.flights.some((x) => x.to === id && x.task === 'energy' && x.carrying === 'energy'), JSON.stringify(seen.flights));
  good(`a bot flew over with energy, ${seen.flights.length} flights seen`);
  // A picture with somebody outside.
  await p.waitForFunction(() => Object.values(window.watchBelt.view.bots).some((b) => b.place !== 'depot' && 'from' in b.place && b.task === 'energy'), null, { timeout: 30000 }).catch(() => undefined);
  await shot(p, `airlocks-${who}-outside`);
  const blockers = await p.evaluate((id) => (window.watchBelt.ship!.modules[id] as { status: { blockers: { code: string }[] } }).status.blockers.map((b) => b.code), id);
  assert(!blockers.includes('unreachable'), blockers.join());
  good('and the room does not say that nobody gets in');
}
try {
  if (process.argv.includes('--phones')) {
    const seats = await phones(2, errors, ['chromium', web ? 'webkit' : 'chromium']);
    for (const s of seats) close.push(() => s.browser.close());
    const pages = seats.map((s) => s.page);
    await Promise.all(seats.map((s) => home(s.page, origin, s.name)));
    await joinLobby(pages[0], pages.slice(1));
    for (const [i, p] of pages.entries()) {
      await openBelt(p, i ? 'guest' : 'host');
      await observe(p);
      await action(p, 'ready').waitFor();
    }
    for (const p of pages) await tap(p, 'ready');
    await pages[0].locator('[data-do=start]:enabled').waitFor();
    await tap(pages[0], 'start');
    // Before the match there is nothing to ask yet.
    for (const p of pages)
      await p.waitForFunction(() => {
        try {
          return !!window.watchBelt.ship;
        } catch {
          return false;
        }
      });
    await Promise.all(pages.map((p, i) => play(p, i ? 'guest' : 'host')));
  } else {
    const browser = await (web ? webkit : chromium).launch();
    close.push(() => browser.close());
    const p = await browser.newPage({ isMobile: true, hasTouch: true, serviceWorkers: 'block', viewport: { width: 844, height: 390 } });
    await launch(p, origin, errors, true);
    await observe(p);
    await solo(p, 7, 1);
    await p.waitForFunction(() => !!window.watchBelt.ship);
    await play(p, web ? 'webkit' : 'chromium');
  }
  assert.deepEqual(errors, []);
  console.log(`PASS airlocks${process.argv.includes('--phones') ? ', host and guest' : ''}${web ? ' (webkit)' : ''}`);
} finally {
  for (const end of close) await end();
  await server.close();
}
