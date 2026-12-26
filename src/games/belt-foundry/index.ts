import { offerFullscreen, watchViewport } from './ui/viewport';
import { askToTurn } from './ui/turn';
import { Launcher } from './ui/launcher';
import './ui/base.css';
import './ui/bridge.css';
import './ui/builder.css';
import './ui/exchange.css';
import { home, help } from './ui/home';
import { button } from './ui/icons';
import { installed, noteScreen } from '../../library/screen';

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
  function menu(note = '') {
    el.innerHTML = home(
      `${button('practice', 'Learn to play', 'bot', 'go')}${button('solo', 'Solo game', 'play', 'hot')}
    <div class="actions">${button('host', 'Host', 'link')}${button('guest', 'Join', 'link')}</div>
    ${button('slots', 'Resume', 'save')}`,
      note,
    );
    offerFullscreen(shell);
    el.onclick = (e) => {
      const key = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
      if (!key) return;
      if (key === 'home') menu();
      else if (key === 'help' || key.startsWith('lesson:'))
        el.innerHTML = '<main class="menu-bg">' + help(Number(key.split(':')[1] ?? 0), 'home') + '</main>';
      else if (key === 'practice') void launcher.enter('solo', undefined, true);
      else if (key === 'solo' || key === 'slots' || key === 'host' || key === 'guest')
        void launcher.enter(key);
    };
  }
  menu();
  function close() {
    life.abort();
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
