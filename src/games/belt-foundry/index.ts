import { Launcher, multiplayer } from './ui/launcher';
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
  const launcher = new Launcher(el, name, menu);
  function end() {
    session?.abort();
    session = undefined;
    peer?.close(true);
    peer = undefined;
  }
  function menu(note = '', practice = false) {
    end();
    let saved = false;
    try {
      saved = !!localStorage.getItem(Bridge.storage);
    } catch {}
    el.innerHTML = home(
      !practice
        ? `${button('solo', 'Solo game', 'play', 'hot')}
      ${multiplayer ? `<div class="actions">${button('hostMatch', 'Host', 'link')}${button('guest', 'Join', 'link')}</div>` : ''}
      <div class="actions">${button('slots', 'Resume', 'save')}${button('practice', 'Flight school', 'bot')}</div>`
        : `${button('play', 'Flight school', 'play', 'hot')}
      ${saved ? button('resume', 'Resume plan', 'save', 'go') : ''}
      <div class="actions">${button('host', 'Host demo', 'link')}${button('join', 'Join demo', 'link')}</div>`,
      practice
        ? 'Sample data only · Practice plans do not affect matches.'
        : note || (!multiplayer ? 'Solo available · Paired practice in Flight school.' : ''),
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
      if (key === 'practice') {
        menu('', true);
        return;
      }
      if (['solo', 'hostMatch', 'guest', 'slots'].includes(key)) {
        await launcher.enter(key === 'hostMatch' ? 'host' : (key as 'guest' | 'solo' | 'slots'));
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
