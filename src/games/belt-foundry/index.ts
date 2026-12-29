import { offerFullscreen, watchViewport } from './ui/viewport';
import { askToTurn } from './ui/turn';
import { Launcher } from './ui/launcher';
import { Workshop } from './ui/workshop';
import './ui/base.css';
import './ui/bridge.css';
import './ui/builder.css';
import './ui/exchange.css';
import './ui/throughput.css';
import './ui/outcome.css';
import './ui/paths.css';
import './ui/expedition/expedition.css';
import { debugMenu } from './ui/debug';
import { home, help } from './ui/home';
import { rejoinCard } from './ui/continuation';
import type { SaveSlot } from './shared';
import { button } from './ui/icons';
import { installed, noteScreen } from '../../library/screen';
import { allows, hostGame, lobbyHint, onRole } from '../../lobby/role';

/** The page around the game has the dark colour of the game while it is open, also below the home bar. */
function dress(signal: AbortSignal) {
  const page = document.documentElement;
  const bar = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
  const before = bar?.content;
  page.classList.add('in-belt');
  if (bar) bar.content = '#06112b';
  signal.addEventListener('abort', () => {
    page.classList.remove('in-belt');
    if (bar && before) bar.content = before;
  });
}
/** Notes the size of the screen when the game opens, comes back or is turned. */
function watchScreen(shell: HTMLElement, signal: AbortSignal) {
  let wait = 0;
  const note = (when: string) => {
    clearTimeout(wait);
    wait = window.setTimeout(() => noteScreen(when, shell), 600);
  };
  note('opened');
  document.addEventListener('visibilitychange', () => document.hidden || note('back'), { signal });
  matchMedia('(orientation: portrait)').addEventListener('change', () => note('turned'), { signal });
  signal.addEventListener('abort', () => clearTimeout(wait));
}

export function mountBelt(root: HTMLElement, name: string) {
  const shell = document.createElement('div');
  root.replaceChildren(shell);
  shell.className = 'bf';
  shell.classList.toggle('installed', installed());
  const life = new AbortController();
  dress(life.signal);
  document.title = 'Belt Foundry · Offline Games';
  const el = askToTurn(shell, life.signal);
  watchViewport(shell, life.signal);
  watchScreen(shell, life.signal);
  const launcher = new Launcher(el, name, menu);
  const portrait = document.createElement('button');
  portrait.className = 'turn-debug';
  portrait.textContent = 'Debug';
  portrait.onclick = () => debugMenu(shell, life.signal);
  const turn = shell.querySelector<HTMLElement>('.turn')!;
  const uprightMenu = document.createElement('div');
  uprightMenu.className = 'turn-home';
  turn.append(uprightMenu, portrait);
  let last: SaveSlot | undefined;
  function rejoin() {
    if (!last || !el.querySelector('.home')) return;
    void launcher.enter(last.mode, last.match);
  }
  uprightMenu.onclick = e => {
    if ((e.target as Element).closest('[data-do=rejoin]')) rejoin();
  };
  function arrangeHome() {
    const homePage = el.querySelector('.home');
    if (!homePage) return;
    const back = shell.querySelector('.lib-back');
    const card = shell.querySelector('.rejoin');
    if (el.inert) {
      if (back) uprightMenu.append(back);
      if (card) uprightMenu.prepend(card);
    } else {
      if (back) el.querySelector('.menu-bg > .row')?.prepend(back);
      if (card) homePage.after(card);
    }
  }
  el.addEventListener('turn-change', arrangeHome, { signal: life.signal });
  function roles() {
    const debug = el.querySelector<HTMLButtonElement>('.menu-bg [data-do=debug]');
    portrait.hidden = !allows(true);
    if (debug) debug.hidden = portrait.hidden;
    const host = el.querySelector<HTMLButtonElement>('.home [data-do=host]');
    const guest = el.querySelector<HTMLButtonElement>('.home [data-do=guest]');
    const hint = el.querySelector<HTMLElement>('[data-lobby-hint]');
    if (host) host.disabled = !allows(true);
    if (guest) {
      guest.disabled = !allows(false, 'belt-foundry');
      const invited = hostGame() === 'belt-foundry' && !last;
      guest.classList.toggle('hot', invited);
      el.querySelector('[data-do=solo]')?.classList.toggle('hot', !last && !invited);
    }
    if (last) {
      for (const b of shell.querySelectorAll<HTMLButtonElement>('[data-do=rejoin]'))
        b.disabled = !allows(last.mode === 'host', 'belt-foundry');
    }
    if (hint) {
      hint.textContent = lobbyHint();
      hint.hidden = !hint.textContent;
    }
  }
  onRole(life.signal, roles);
  let workshop: Workshop | undefined;
  function menu(note = '') {
    workshop?.close();
    workshop = undefined;
    el.innerHTML = home(
      `<div class="actions">${button('practice', 'Learn Warp', undefined, 'go')}${button('colonyPractice', 'Learn Colony', undefined, 'go')}</div>
    ${button('solo', 'Solo game', 'play', 'hot')}
    <div class="actions">${button('host', 'Host', 'link')}${button('guest', 'Join', 'link')}</div>
    <div class="actions">${button('slots', 'Resume', 'save')}${button('workshop', 'Blueprints', 'design')}</div>`,
      note,
    );
    last = undefined;
    uprightMenu.replaceChildren();
    const homePage = el.querySelector<HTMLElement>('.home')!;
    void launcher.interruptedSeat().then(s => {
      if (!s || !homePage.isConnected || life.signal.aborted) return;
      last = s;
      const card = rejoinCard(s);
      homePage.insertAdjacentHTML('afterend', card);
      arrangeHome();
      roles();
    });
    const hint = document.createElement('small');
    hint.dataset.lobbyHint = '';
    hint.setAttribute('role', 'status');
    el.querySelector('.menu-bg > .row')!.firstElementChild!.after(hint);
    roles();
    offerFullscreen(shell);
    arrangeHome();
    el.onclick = (e) => {
      const key = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
      if (!key) return;
      if (key === 'home') menu();
      else if (key === 'rejoin') rejoin();
      else if (key === 'debug') debugMenu(shell, life.signal);
      else if (key === 'help' || key.startsWith('lesson:'))
        el.innerHTML = '<main class="menu-bg setup">' + help(Number(key.split(':')[1] ?? 0), 'home') + '</main>';
      else if (key === 'workshop') workshop = new Workshop(el, menu);
      else if (key === 'practice') void launcher.enter('solo', undefined, 'warp');
      else if (key === 'colonyPractice') void launcher.enter('solo', undefined, 'colony');
      else if (key === 'solo' || key === 'slots' || key === 'host' || key === 'guest')
        void launcher.enter(key);
    };
  }
  menu();
  function close() {
    life.abort();
    workshop?.close();
    shell.remove();
    return launcher.close().then(() => {});
  }
  window.addEventListener(
    'pagehide',
    (e) => {
      if (!e.persisted) close();
    },
    { signal: life.signal },
  );
  return close;
}
