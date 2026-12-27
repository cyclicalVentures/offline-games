/** Up to four real pages with their own storage, brought together the way players do it. */
import { readFileSync, readdirSync } from 'node:fs';
import { chromium, webkit, type Browser, type Page } from 'playwright-core';
import { exchangeCodes } from './wifi-pair';

export const NAMES = ['Kenneth', 'Ben', 'Cleo', 'Dan'];
export interface Seat {
  name: string;
  page: Page;
  browser: Pick<Browser, 'close'>;
  /** Stops every program of this browser, or lets them go on. That is what a phone does to an app in the background. */
  stop(on: boolean): void;
  /** Ends every program of it at once, without a goodbye. */
  kill(): void;
}
/** A program and everything it started. */
function family(pid: number): number[] {
  const parents = readdirSync('/proc').flatMap((d) => {
    if (!/^\d+$/.test(d)) return [];
    try {
      const stat = readFileSync(`/proc/${d}/stat`, 'utf8');
      return [[+d, +stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]]];
    } catch {
      return [];
    }
  });
  const all = [pid];
  for (const p of all) for (const [child, parent] of parents) if (parent === p) all.push(child);
  return all;
}
/**
 * One browser for each phone, so that one can be stopped without the others. With a folder in `homes`
 * a phone keeps what it stored after its browser is closed, and finds it again when it is opened next.
 */
export async function phones(
  count: number,
  errors: string[],
  engines: string[] = [],
  size = { width: 844, height: 390 },
  homes: string[] = [],
): Promise<Seat[]> {
  return Promise.all(
    NAMES.slice(0, count).map(async (name, i) => {
      const engine = engines[i] === 'webkit' ? webkit : chromium;
      const program = engine === chromium ? { args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] } : {};
      const phone = { viewport: size, hasTouch: true, isMobile: true, serviceWorkers: 'block' } as const;
      const kept = homes[i] ? await engine.launchPersistentContext(homes[i], { ...program, ...phone }) : null;
      const browser = kept ?? (await engine.launch(program));
      const context = kept ?? (await (browser as Browser).newContext(phone));
      // Playwright keeps the program behind a browser to itself.
      type Inside = { options: { browserProcess: { process: { pid: number } } } };
      const inside = browser as unknown as { _connection: { toImpl(b: unknown): Inside & { _browser?: Inside } } };
      const own = inside._connection.toImpl(browser);
      const { pid } = (own._browser ?? own).options.browserProcess.process;
      const signal = (name: 'SIGSTOP' | 'SIGCONT' | 'SIGKILL') => {
        for (const p of family(pid))
          try {
            process.kill(p, name);
          } catch {
            // It ended together with the one before it.
          }
      };
      const stop = (on: boolean) => signal(on ? 'SIGSTOP' : 'SIGCONT');
      const kill = () => signal('SIGKILL');
      const page = context.pages()[0] ?? (await context.newPage());
      page.setDefaultTimeout(20000);
      page.on('pageerror', (e) => errors.push(name + ': ' + e.message));
      await page.addInitScript('globalThis.__name = (f) => f');
      return { name, page, browser, stop, kill };
    }),
  );
}
export async function home(p: Page, origin: string, name: string) {
  await p.goto(origin);
  // Let the picker finish its first import before the test reloads it with a name.
  // Cancelling that import on a cold WebKit page reports a spurious load error.
  await p.locator('.lib-lobby').waitFor();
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
export async function openBelt(p: Page, role?: 'host' | 'guest' | 'solo') {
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
/** Watches the session of a page, see the file. */
export const watch = (p: Page): Promise<unknown> => p.evaluate((path) => import(path), '/tests/belt-foundry-ui-table.ts');
/** A guest opens the page again while the host's stays open, takes the first match on the list and pairs once more if it has to. */
export async function comeBack(hub: Page, guest: Page, origin: string) {
  await guest.goto(origin);
  await guest.locator('.lib-lobby').waitFor();
  await openBelt(guest);
  await watch(guest);
  await tap(guest, 'slots');
  await guest.locator('.save .row').first().tap();
  const code = '[data-mend=code]';
  const there = () => guest.evaluate(() => !!window.beltTable.state);
  for (const end = Date.now() + 40_000; !(await there()); await guest.waitForTimeout(500)) {
    if (Date.now() > end) throw Error('The guest does not get back: ' + (await seen(guest)));
    if (!(await guest.locator(code).isVisible()) || !(await hub.locator(code).isVisible())) continue;
    for (const p of [hub, guest]) await p.locator(code).tap();
    await exchangeCodes(hub, guest);
  }
  for (const p of [hub, guest]) if (await key(p, 'resume').isVisible()) await tap(p, 'resume');
}
