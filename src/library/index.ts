import { versionLabel } from '../pwa/version.js';
import { defaultPlayerName, playerNameError } from '../player';
import { loadPlayerId, loadPlayerName, savePlayerName } from '../settings';
import { escape, icon, symbols } from '../games/naval/fleet/ui/visuals';
import { androidDownload } from './android-app';
import { partner } from './packages';
import { mountLobby } from '../lobby/view';
import { onStrategoLaunch } from '../lobby/room';
export { wifiControls as linkButtons, pairingHint } from '../lobby/controls';
import { measureScreen, screens } from './screen';
import './library.css';

const version = versionLabel(document.querySelector<HTMLMetaElement>('meta[name=last-light-build]')?.content ?? 'local');
export function playerName() {
  return loadPlayerName() || defaultPlayerName(loadPlayerId());
}
export function setupName() {
  return `<label class="lib-name">Name <input name="name" autocomplete="nickname" maxlength="16" value="${escape(playerName())}"></label>`;
}
export function readName(root: HTMLElement) {
  const value = root.querySelector<HTMLInputElement>('[name=name]')!.value.trim() || playerName();
  const problem = playerNameError(value);
  if (problem) throw Error(problem);
  savePlayerName(value);
  return value;
}
export const back = '<a href="./" class="lib-back">' + icon('back') + 'Games</a>';
const games = [
  { key: 'last-light', title: 'Last Light', players: '2–4 players', detail: 'Naval strategy', image: '' },
  { key: 'belt-foundry', title: 'Belt Foundry', players: '1–4 players', detail: 'Space industry', image: '' },
  {
    key: 'catan-web',
    title: partner.title,
    players: '2–4 Wi-Fi · 3–6 shared',
    detail: 'Trade, build cities or explore by ship',
    image: `<svg class="lib-art" viewBox="0 0 125 115" aria-hidden="true">
    <circle cx="65" cy="46" r="38" fill="#ffde91"/><path fill="#d98449" d="M0 65L34 39l15 12L83 33l42 22v60H0z"/>
    <path d="M0 66Q39 46 96 74L125 92V115H0" fill="#e9b95b"/>
    <path d="M0 92Q90 70 125 35V115H0" fill="#69936b"/>
    <path d="M0 74Q66 79 125 111V115H0" fill="#335e51"/>
    <g fill="#224f48"><path d="M78 47l-8 21h4l-7 10h22l-7-10h4zM96 26L86 52h4L80 68h32l-10-16h5z"/><path d="M93 59h5v15h-5zm-17 7h4v18h-4z"/></g></svg>`,
  },
  {
    key: 'stratego',
    title: 'Signal Ridge',
    players: '2 players · Wi-Fi',
    detail: 'Stratego · Hidden ranks',
    image: '',
  },
  {
    key: 'four',
    title: 'Four Fathoms',
    players: '2 players',
    detail: 'Four in a row',
    image: `<div class="lib-fours" aria-hidden="true">${Array.from('...o..ox.oxoxxox')
      .map((x) => '<i class="lib-' + x + '"></i>')
      .join('')}</div>`,
  },
];
export async function mountLibrary(root: HTMLElement, game: string | null) {
  document.body.classList.add('has-library');
  root.innerHTML = symbols() + '<div id="table"></div>';
  const table = root.querySelector<HTMLElement>('#table')!;
  if (new URLSearchParams(location.search).has('phones')) {
    const { remembered, phoneAction } = await import('./external');
    table.innerHTML = `<main class="lib-page"><div class="lib-bar">${back}</div><section class="lib-card"><h1>Wi-Fi</h1>${remembered()}
      <details><summary>Screen · UTC</summary><pre>${escape([...screens(), 'now · ' + measureScreen()].reverse().join('\n'))}</pre></details><div role="status"></div></section></main>`;
    table.querySelector('details')!.open = true;
    table.addEventListener('click', async (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('[data-phone] button');
      if (b)
        try {
          await phoneAction(b);
        } catch {
          table.querySelector('[role=status]')!.textContent = 'Phone settings could not be saved.';
        }
    });
    return;
  }
  if (game === 'belt-foundry') return (await import('../games/belt-foundry')).mountBelt(table, playerName());
  if (game === 'four') return (await import('../games/four/ui')).mountFour(table);
  if (game === 'stratego') return (await import('../games/stratego/ui')).mountStratego(table);
  if (game === 'catan-web') return (await import('./external')).mountExternal(table);
  table.innerHTML = `<main class="game-library">
    <header><h1>Offline Games</h1><a href="?radio=1" aria-label="Audio check">${icon('radio')}</a></header>
    <details class="lib-lobby"></details>
    <nav aria-label="Choose a game">${games
      .map(
        (g) => `<a class="lib-game lib-${g.key}" data-testid="open-${g.key}" href="?game=${g.key}">${g.image}
      <div><span>${icon('people')}${g.players}</span><h2>${g.title}</h2>
      <p>${g.detail}</p></div>${icon('next')}</a>`,
      )
      .join('')}
    </nav>
    <footer aria-label="App updates">
      <app-update></app-update>
      <button type="button" class="lib-share" data-action="share-update" aria-haspopup="dialog">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 7h17m-5-5 5 5-5 5m6 5H4m5 5-5-5 5-5"/>
        </svg>Updates
      </button>
      <small><span data-testid="fleet-version">${escape(version)}</span> · <a href="?phones=1">Remembered phones</a></small>
      ${androidDownload()}
      <p class="lib-error" role="alert"></p>
    </footer></main>`;
  const unmount = mountLobby(table.querySelector('.lib-lobby')!, playerName);
  const life = new AbortController();
  onStrategoLaunch(life.signal, () => table.querySelector<HTMLAnchorElement>('.lib-stratego')?.click());
  const share = table.querySelector<HTMLButtonElement>('[data-action="share-update"]')!;
  const problem = table.querySelector<HTMLElement>('[role="alert"]')!;
  async function openSharing() {
    problem.textContent = '';
    try {
      const { shareUpdate } = await import('../peer-update/panel');
      shareUpdate();
    } catch {
      problem.textContent =
        'Couldn’t open update sharing. Connect to the internet and finish installing Offline Games.';
    }
  }
  share.onclick = openSharing;
  // A shared link opens the chooser only. Reloading after installation returns
  // to the library without opening the transfer a second time.
  const url = new URL(location.href);
  if (url.searchParams.has('share-update')) {
    url.searchParams.delete('share-update');
    history.replaceState(history.state, '', url);
    void openSharing();
  }
  return () => {
    life.abort();
    unmount();
  };
}
