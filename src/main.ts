import { mountMending } from './lobby/overlay';
import { allows, lobbyHint, onRole, titleOf } from './lobby/role';
import { requestRestart, selectGame, updates } from './lobby/room';

const title = document.title;
let unlock: (() => void) | undefined;
// A worker cannot infer same-document route changes from WindowClient.url.
// Hold a shared lock while a game is mounted, including across game tabs.
async function playing() {
  if (!navigator.locks) return;
  await new Promise<void>((ready, reject) => {
    void navigator.locks
      .request(
        'offline-games.play',
        { mode: 'shared' },
        () =>
          new Promise<void>((release) => {
            unlock = release;
            ready();
          }),
      )
      .catch(reject);
  });
}
document.addEventListener('visibilitychange', () => updates.foreground());
document.addEventListener('offline-games-restart', (event) => {
  if (requestRestart() || document.documentElement.hasAttribute('data-wifi-lobby')) event.preventDefault();
});
try {
  navigator.serviceWorker?.addEventListener('message', ({ data }) => {
    if (data?.type === 'last-light-update' && data.phase === 'ready') updates.installed(data.version);
  });
} catch {
  /* Storage may be unavailable. */
}
async function mount() {
  document.body.classList.remove('has-library');
  document.title = title;
  const root = document.getElementById('app')!;
  root.replaceChildren();
  const query = new URLSearchParams(location.search);
  const game = query.get('game');
  document.documentElement.classList.toggle('has-station', query.has('radio'));
  selectGame(query.has('classic') ? 'last-light' : game);
  if (game || query.has('classic')) {
    try {
      await playing();
    } catch {
      /* Local play can continue with storage disabled. */
    }
  }
  if (!query.has('radio') && game !== 'last-light' && !query.has('classic')) {
    const { mountLibrary } = await import('./library');
    const dispose = await mountLibrary(root, game);
    if (root.querySelector('.game-library')) void updates.launcher(true);
    return dispose;
  } else if (!query.has('radio')) {
    let store: Storage | undefined;
    try {
      store = window.localStorage;
    } catch {
      /* Play can continue without a save. */
    }
    const [{ FleetController }, { mountFleet }, { openAcousticRoom }] = await Promise.all([
      import('./games/naval/fleet/controller'),
      import('./games/naval/fleet/ui'),
      import('./net/acoustic-room'),
    ]);
    const controller = new FleetController(async (role, name, game, options, changed) => {
        const open =
          options.transport === 'wifi' ? (await import('./net/wifi-room')).openWifiRoom : openAcousticRoom;
        return open(role, name, game, options, changed);
      }, store),
      unmount = mountFleet(root, controller);
    return () => {
      unmount();
      return controller.close();
    };
  } else {
    const [{ station }, { mountStation }] = await Promise.all([
      import('./station'),
      import('./station-view/station'),
    ]);
    const unmount = mountStation(root);
    return async () => {
      unmount();
      await station.stop();
    };
  }
}

// Keep WebRTC and verified update transfers in this document. Each title
// still owns and disposes its room, input handlers and display separately.
let dispose: void | (() => void | Promise<void>);
let route = Promise.resolve();
function navigate(url?: URL) {
  route = route
    .then(async () => {
      await updates.launcher(false);
      await dispose?.();
      unlock?.();
      unlock = undefined;
      dispose = undefined;
      if (url) history.pushState(null, '', url);
      dispose = await mount();
      window.scrollTo(0, 0);
    })
    .catch((e) => {
      unlock?.();
      console.error(e);
      document.getElementById('app')!.innerHTML =
        '<section class="pwa-start">Could not open this game. <a href="./index.html">Reopen Games</a></section>';
    });
}
{
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (
      !a ||
      a.target ||
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    )
      return;
    if (
      !a.matches(
        '.lib-game,.lib-back,.fl-library-link,[href="?phones=1"],[href="?game=four"],[href="./?share-update=1"],[href="?radio=1"],[href="./?radio=1"],.station-shell a[href="./"],.station-shell a[href="./?game=last-light"]',
      )
    )
      return;
    const url = new URL(a.href);
    if (url.origin !== location.origin) return;
    e.preventDefault();
    navigate(url);
  });
  window.addEventListener('popstate', () => navigate());
  // It stays in front of whatever is open, the way the lobby does.
  mountMending(new AbortController().signal);
  onRole(new AbortController().signal, () => {
    const hint = document.querySelector('[data-lobby-hint]');
    if (!hint) return;
    hint.textContent = lobbyHint();
    const game = titleOf(new URLSearchParams(location.search).get('game'));
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-role=host],[data-action=host-setup]'))
      b.disabled = !allows(true);
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-role=join],[data-action=join-setup]'))
      b.disabled = !allows(false, game);
  });
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) void dispose?.();
  });
}
navigate();
