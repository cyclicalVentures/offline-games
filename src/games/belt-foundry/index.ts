import { offerFullscreen, watchViewport } from './ui/viewport';
import { askToTurn } from './ui/turn';
import { Launcher } from './ui/launcher';
import './ui/base.css';
import './ui/bridge.css';
import './ui/builder.css';
import './ui/exchange.css';
import { home, help } from './ui/home';
import { button } from './ui/icons';

export function mountBelt(root: HTMLElement, name: string) {
  const shell = document.createElement('div');
  root.replaceChildren(shell);
  shell.className = 'bf';
  document.documentElement.classList.add('in-belt');
  document.title = 'Belt Foundry · Offline Games';
  const life = new AbortController();
  const el = askToTurn(shell, life.signal);
  watchViewport(shell, life.signal);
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
    document.documentElement.classList.remove('in-belt');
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
