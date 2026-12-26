import { offerFullscreen, watchViewport } from './ui/viewport';
import { Launcher } from './ui/launcher';
import { Workshop } from './ui/workshop';
import './ui/base.css';
import './ui/bridge.css';
import './ui/builder.css';
import './ui/exchange.css';
import './ui/paths.css';
import { home, help } from './ui/home';
import { button } from './ui/icons';

export function mountBelt(root: HTMLElement, name: string) {
  const el = document.createElement('div');
  root.replaceChildren(el);
  el.className = 'bf';
  document.title = 'Belt Foundry · Offline Games';
  const life = new AbortController();
  watchViewport(el, life.signal);
  const launcher = new Launcher(el, name, menu);
  let workshop: Workshop | undefined;
  function menu(note = '') {
    workshop?.close();
    workshop = undefined;
    el.innerHTML = home(
      `${button('practice', 'Learn to play', 'bot', 'go')}${button('solo', 'Solo game', 'play', 'hot')}
    <div class="actions">${button('host', 'Host', 'link')}${button('guest', 'Join', 'link')}</div>
    <div class="actions">${button('slots', 'Resume', 'save')}${button('workshop', 'Blueprints', 'design')}</div>`,
      note,
    );
    offerFullscreen(el);
    el.onclick = (e) => {
      const key = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
      if (!key) return;
      if (key === 'home') menu();
      else if (key === 'help' || key.startsWith('lesson:'))
        el.innerHTML = '<main class="menu-bg">' + help(Number(key.split(':')[1] ?? 0), 'home') + '</main>';
      else if (key === 'workshop') workshop = new Workshop(el, menu);
      else if (key === 'practice') void launcher.enter('solo', undefined, true);
      else if (key === 'solo' || key === 'slots' || key === 'host' || key === 'guest')
        void launcher.enter(key);
    };
  }
  menu();
  function close() {
    life.abort();
    workshop?.close();
    el.remove();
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
