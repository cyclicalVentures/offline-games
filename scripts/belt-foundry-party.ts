/** Up to four real pages with their own storage, brought together the way players do it. */
import { chromium, webkit, type Browser, type Page } from 'playwright-core';
import { exchangeCodes } from './wifi-pair';

export const NAMES = ['Kenneth', 'Ben', 'Cleo', 'Dan'];
export interface Seat {
  name: string;
  page: Page;
  browser: Browser;
}
/** One browser for each phone, so that one can be stopped without the others. */
export async function phones(count: number, errors: string[], engines: string[] = [], size = { width: 844, height: 390 }): Promise<Seat[]> {
  return Promise.all(
    NAMES.slice(0, count).map(async (name, i) => {
      const browser =
        engines[i] === 'webkit'
          ? await webkit.launch()
          : await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
      const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      page.on('pageerror', (e) => errors.push(name + ': ' + e.message));
      await page.addInitScript('globalThis.__name = (f) => f');
      return { name, page, browser };
    }),
  );
}
export async function home(p: Page, origin: string, name: string) {
  await p.goto(origin);
  await p.evaluate(async ([path, name]) => (await import(path)).savePlayerName(name), ['/src/settings.ts', name]);
  await p.reload();
  await p.locator('.lib-lobby').waitFor();
}
/** Everybody joins the lobby of the first phone on the game picker. */
export async function joinLobby(hub: Page, others: Page[]) {
  for (const p of others) {
    for (const [q, role] of [
      [hub, 'host'],
      [p, 'join'],
    ] as const) {
      const panel = q.locator('.lib-lobby');
      if (!(await panel.evaluate((e) => (e as HTMLDetailsElement).open))) await panel.locator('summary').tap();
      await q.locator(`[data-lobby=${role}]`).tap();
    }
    await exchangeCodes(hub, p);
    await p.locator('.lib-lobby[data-connected]').waitFor();
  }
}
export const key = (p: Page, name: string) => p.locator(`[data-do="${name}"]:not([inert] *):visible`).first();
export const tap = (p: Page, name: string) => key(p, name).tap();
export async function openBelt(p: Page, role?: 'host' | 'guest') {
  await p.getByTestId('open-belt-foundry').tap();
  await p.locator('.bf .home').waitFor();
  if (role) await tap(p, role);
}
/** What a player sees right now, in one line. */
export const seen = (p: Page) =>
  p.evaluate(() => {
    const dialogs = [...document.querySelectorAll<HTMLElement>('dialog[open]')].map((d) => 'DIALOG ' + d.innerText);
    const page = document.querySelector<HTMLElement>('.bf .setup, .bf .hold, .bf .console, .bf, .game-library');
    return (dialogs.join(' ') || page?.innerText || '').replace(/\s+/g, ' ').slice(0, 300);
  });
