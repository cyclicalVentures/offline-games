import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** What the browser says about the page: whether it can be seen, and that it was put to sleep or woken. */
const window = new EventTarget();
const document = Object.assign(new EventTarget(), { hidden: false });
const show = (on: boolean) => {
  document.hidden = !on;
  document.dispatchEvent(new Event('visibilitychange'));
};
const tell = (type: 'pagehide' | 'pageshow') => window.dispatchEvent(new Event(type));

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', document);
  document.hidden = false;
});
afterEach(() => vi.unstubAllGlobals());
const page = async () => (await import('../../src/games/belt-foundry/net/phone')).browserPage;

it('knows that the page woke up when the link that followed it ended while it slept', async () => {
  const it = await page();
  const changes: boolean[] = [];
  const stop = it.watch(() => changes.push(it.hidden));
  show(false);
  tell('pagehide');
  expect(it.hidden).toBe(true);
  stop();
  show(true);
  tell('pageshow');
  expect(it.hidden).toBe(false);
  expect(changes).toEqual([true, true]);
});

it('counts as awake as soon as it can be seen, also when the phone never says that it woke the page', async () => {
  const it = await page();
  const changes: boolean[] = [];
  it.watch(() => changes.push(it.hidden));
  tell('pagehide');
  show(false);
  show(true);
  expect(it.hidden).toBe(false);
  expect(changes).toEqual([true, true, false]);
});
