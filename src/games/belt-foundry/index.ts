import './ui/base.css';
import './ui/bridge.css';
import './ui/builder.css';
import './ui/exchange.css';
import { Bridge } from './ui/bridge';
import { home, help } from './ui/home';
import { button } from './ui/icons';
import { pair, schoolPartner, type Phone } from './ui/pair';
import { keepScreenAwake } from '../../transport/wifi/awake';

export function mountBelt(root: HTMLElement, name: string) {
  const el = document.createElement('div');
  root.replaceChildren(el);
  el.className = 'bf';
  document.title = 'Belt Foundry · Offline Games';
  const life = new AbortController();
  let session: AbortController | undefined;
  let peer: Phone | undefined;
  function end() {
    session?.abort();
    session = undefined;
    peer?.close(true);
    peer = undefined;
  }
  function menu(note = 'Flight school uses sample data. No simulation or fills.') {
    end();
    let saved = false;
    try {
      saved = !!localStorage.getItem(Bridge.storage);
    } catch {}
    el.innerHTML = home(
      `${button('play', 'Flight school', 'play', 'hot')}
      ${saved ? button('resume', 'Resume plan', 'save', 'go') : ''}
      <div class="actions">${button('host', 'Host demo', 'link')}${button('join', 'Join demo', 'link')}</div>`,
      note,
    );
    el.onclick = async (e) => {
      const key = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
      if (!key) return;
      if (key === 'home') {
        menu();
        return;
      }
      if (key === 'help' || key.startsWith('lesson:')) {
        el.innerHTML = '<main class="menu-bg">' + help(Number(key.split(':')[1] ?? 0), 'home') + '</main>';
        return;
      }
      el.onclick = null;
      session = new AbortController();
      const { signal } = session;
      try {
        if (key === 'host' || key === 'join') {
          peer = await pair(key === 'host', name, '', '', signal);
        }
        if (signal.aborted) return;
        keepScreenAwake(signal);
        const game = new Bridge(el, signal, () => menu(), peer ? 'Wi-Fi demo' : 'Demo');
        if (key === 'resume') game.restore();
        if (peer) {
          const name = peer.identity!.name;
          game.info =
            'Flight school with ' +
            name +
            '. Only completed steps are shared. Plans and sample data are private.';
          game.share = schoolPartner(peer, signal, (status, completed) => {
            if (game.status === status && game.partner?.completed === completed) return;
            game.status = status;
            game.partner = { name, completed };
            game.render();
          });
          game.toast(game.info);
        }
      } catch (e) {
        if (!signal.aborted) menu(e instanceof Error ? e.message : 'Could not open this plan.');
      }
    };
  }
  menu();
  function close() {
    life.abort();
    end();
    el.remove();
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
