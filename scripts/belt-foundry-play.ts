import { createServer, preview, type Plugin } from 'vite';
import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { tap } from './belt-foundry-input';

const spy: Plugin[] = [
  {
    name: 'belt-session-spy',
    enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/belt-foundry/ui/launcher.ts'))
        return code.replace('../net/index.ts', '../../../../tests/belt-foundry-ui-session.ts');
    },
  },
];
/** Colony matches from the real host, until the launcher lets a player choose the mode. `minute` is how many seconds a minute of the clock takes. */
export const colonyGame = (minute = 60): Plugin => ({
  name: 'belt-colony-game',
  enforce: 'pre',
  transform(code, id) {
    const swap = (from: string, to: string) => {
      if (!code.includes(from)) throw Error('Not in ' + id + ': ' + from);
      return code.replace(from, to);
    };
    if (id.endsWith('/belt-foundry/shared/session.ts')) return swap("practice: false, mode: 'warp'", "practice: false, mode: 'colony'");
    if (id.endsWith('/belt-foundry/core/colony/clock.ts')) return swap('ticks(minutes * 60)', `ticks(minutes * ${minute})`);
  },
});
export const mode = process.argv.includes('--production')
  ? 'production'
  : process.argv.includes('--contract')
    ? 'contract'
    : 'dev';
export async function site(kind: typeof mode = mode, extra: Plugin[] = []) {
  const server = { host: '127.0.0.1', port: 0, hmr: false as const, watch: null };
  if (process.env.BELT_SHOTS) await mkdir(process.env.BELT_SHOTS, { recursive: true });
  if (kind === 'production')
    return preview({
      build: { outDir: process.env.BELT_DIST ?? 'dist' },
      preview: server,
      logLevel: 'error',
    });
  return (
    await createServer({ server, plugins: kind === 'contract' ? spy : extra, logLevel: 'error' })
  ).listen();
}
export async function shot(p: Page, name: string) {
  if (process.env.BELT_SHOTS) await p.screenshot({ path: process.env.BELT_SHOTS + '/' + name + '.png' });
}
export async function launch(p: Page, url: string, errors: string[], standalone = false) {
  p.setDefaultTimeout(9000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript('globalThis.__name = f => f');
  if (standalone)
    await p.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true });
      const native = matchMedia.bind(window);
      window.matchMedia = (query) => (query === '(display-mode: standalone)' ? native('all') : native(query));
    });
  await p.goto(url);
  if (mode === 'production')
    await p
      .locator('app-update[data-offline-ready=true]')
      .first()
      .waitFor({ state: 'attached', timeout: 30000 });
  // The development server translates every file for the first page. On a busy computer that takes longer than anything in the game may.
  await p.getByTestId('open-belt-foundry').waitFor({ timeout: 60000 });
  await p.getByTestId('open-belt-foundry').tap();
  await p.locator('.bf .menu-bg').waitFor();
}
export async function solo(p: Page, seed = 7, rivals = 0) {
  await tap(p, 'solo');
  await tap(p, 'rivals:' + rivals);
  await p.locator('[name=seed]').fill(String(seed));
  await tap(p, 'start');
  await p.locator('canvas[data-surface=map]').waitFor();
}
/** Pauses and puts the pause card away, so that the still picture can be looked at. */
export async function freeze(p: Page) {
  await tap(p, 'pause');
  await tap(p, 'hide');
  await p.locator('.holding .hold').waitFor({ state: 'hidden' });
}
export async function unfreeze(p: Page) {
  await tap(p, 'hold');
  await tap(p, 'resume');
  await p.locator('.holding .hold').waitFor({ state: 'hidden' });
}
