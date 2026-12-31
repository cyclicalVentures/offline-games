import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, expect, it, vi } from 'vitest';
import { androidDownload } from '../src/library/android-app';
import app from '../src/library/android-app.json';

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['Android phone', 'Android 15; Mobile', '', true],
  ['Android tablet', 'Android 14; Tablet', undefined, true],
  ['reduced UA', 'Linux', 'Android', true],
  ['non-Android platform hint', 'Android 15', 'Linux', false],
  ['iPhone', 'iPhone; CPU iPhone OS 18', undefined, false],
  ['iPad', 'iPad; CPU OS 18', undefined, false],
  ['desktop', 'X11; Linux x86_64', undefined, false],
  ['WebView', 'Linux; Android 14; wv', 'Android', false],
] as const)('%s launcher visibility', (_, userAgent, platform, show) => {
  vi.stubGlobal('location', { hostname: 'games.example.test' });
  vi.stubGlobal('window', {});
  vi.stubGlobal('navigator', { userAgent, userAgentData: { platform } });
  if (show) expect(androidDownload()).toContain('download href="./' + app.path + '"');
  else expect(androidDownload()).toBe('');
});

it('omits the link when the app bridge is absent on appassets or present on another origin', () => {
  vi.stubGlobal('navigator', { userAgent: 'Android' });
  vi.stubGlobal('window', {});
  vi.stubGlobal('location', { hostname: 'appassets.androidplatform.net' });
  expect(androidDownload()).toBe('');
  vi.stubGlobal('location', { hostname: 'games.example.test' });
  for (const key of ['OfflineGamesLan', 'offlineLobbyV1']) {
    vi.stubGlobal('window', { [key]: {} });
    expect(androidDownload()).toBe('');
  }
});

it('leaves explicit APK requests to the network without serving the cached launcher', () => {
  const scope = 'https://games.example.test/offline-games/';
  const handlers = new Map<string, (event: object) => void>();
  runInNewContext(readFileSync('src/sw-template.js', 'utf8'), {
    URL, Response, __ASSETS__: [], __RELEASE_PLAN__: [], __VERSION_LOGIC__: null, __DELTA_LOGIC__: null,
    __BUILT__: 1, __PUBLISHER__: {}, __UPDATE_PAGE__: '',
    self: { registration: { scope }, addEventListener: handlers.set.bind(handlers) },
  });
  const respondWith = vi.fn();
  for (const mode of ['navigate', 'no-cors']) {
    handlers.get('fetch')!({ request: { method: 'GET', url: scope + app.path, mode }, respondWith });
  }
  expect(respondWith).not.toHaveBeenCalled();
  // The existing publisher-file protections still apply.
  handlers.get('fetch')!({ request: { method: 'GET', url: scope + 'packages/' + 'a'.repeat(64) + '.bin' }, respondWith });
  expect(respondWith.mock.calls[0][0].status).toBe(404);
});
