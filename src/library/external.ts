import { back, linkButtons, pairingHint, readName, setupName } from './index';
import { install, installed, partner, readPackage } from './packages';
import { TableLink } from './table-link';
import sandbox from './guest-window.js?raw';
import dice from './dice.js?raw';
import rollEffects from './roll-feedback.js?raw';
import rollStyles from './roll-feedback.css?raw';
import { escape, icon } from '../games/naval/fleet/ui/visuals';
import { loadString, saveString } from '../settings';
import './external.css';

// The published Local Tabs protocol rejects player five, even though the lobby
// displays six seats. Six people can use Hotseat on one phone.
const maxGuests = 3;
const validName = (s: string) => /^catan-web-bc-[A-Z0-9]{6}$/.test(s);
const clientId = () => {
  const key = 'library.partner.client';
  const id = loadString(key) || 'c_' + crypto.randomUUID();
  saveString(key, id);
  return id;
};
const source =
  '<a target="_blank" rel="noopener noreferrer" href="https://github.com/sergeykrasilnikov1/catan-web">Catan Web</a>';
const credits = `<details><summary>About this app</summary>
<p>${source} is a separate browser app by sergeykrasilnikov1, based on work by Dillen Lim.
<a target="_blank" rel="noopener noreferrer" href="./licenses/catan-web.txt">MIT license</a>.
Offline Games checks the publisher’s files before opening the game. This library connects its local tabs over Wi-Fi.</p></details>`;

export async function mountExternal(root: HTMLElement) {
  document.title = partner.title;
  let link: TableLink | undefined, app: MessagePort | undefined;
  let busy = false,
    opening = false;
  const status = (message: string) => {
    const label = root.querySelector<HTMLElement>('[role=status]');
    if (label) label.textContent = message;
  };
  function release() {
    link?.close();
    link = undefined;
    app?.close();
    app = undefined;
    opening = false;
  }
  let watcher: MutationObserver | undefined;
  const choose = async (error = '') => {
    watcher?.disconnect();
    release();
    const has = await installed(partner);
    root.innerHTML = `<main class="lib-page"><div class="lib-bar">${back}</div><section class="lib-card">
      <h1>Catan Web</h1>
      ${
        has
          ? `<p>Play with 2–4 people on Wi-Fi. Keep the host’s game open until you finish.</p>
      ${setupName()}${linkButtons}<button data-role="local">Pass one phone · 3–6 players</button>
      <p>${pairingHint}</p><p>The host taps <b>Pair a phone</b> for each guest. Guests tap <b>Ready</b>, then the host taps <b>Start game</b>.</p>`
          : import.meta.env.DEV
            ? '<button data-role="install">Install for offline play</button>'
            : `<p>Catan Web downloads with Offline Games. Keep this screen open until the update finishes.</p>
             <app-update></app-update><a href="./?share-update=1">Receive an update from another phone</a>`
      }
      <div role="status" class="lib-error">${escape(error)}</div>${credits}
      </section></main>`;
    const updater = root.querySelector('app-update');
    if (updater) {
      const check = () => {
        if (updater.getAttribute('data-offline-ready') !== 'true') return;
        watcher?.disconnect();
        void installed(partner).then((ok) => {
          if (ok) void choose();
          else
            root.querySelector('.lib-error')!.textContent =
              'Catan Web is missing. Update Offline Games from a phone with a newer build.';
        });
      };
      watcher = new MutationObserver(check);
      watcher.observe(updater, { attributes: true, attributeFilter: ['data-offline-ready'] });
      check();
    }
  };
  function update() {
    const pair = root.querySelector<HTMLButtonElement>('[data-role=pair]');
    if (!link || !pair) return;
    const n = link.linked;
    pair.hidden = link.full || (link.host && !link.channel);
    status(
      link.reconnecting
        ? 'Reconnecting…'
        : n
          ? n + (n === 1 ? ' phone paired' : ' phones paired')
          : link.host
            ? link.channel
              ? 'Waiting for players'
              : 'Opening table…'
            : 'Waiting for the host…',
    );
  }
  async function launch(mode: string, name: string) {
    if (opening) return;
    opening = true;
    const parts = await readPackage(partner);
    if (!opening) return;
    if (!parts) throw Error('Update Offline Games before playing.');
    const [script, css] = parts;
    const pipe = new MessageChannel();
    app = pipe.port1;
    const frame = document.createElement('iframe');
    frame.title = partner.title;
    frame.sandbox.add('allow-scripts');
    frame.allow = "camera 'none'; microphone 'none'; geolocation 'none'; autoplay 'none'";
    frame.referrerPolicy = 'no-referrer';
    const nonce = crypto.randomUUID().replaceAll('-', '');
    frame.srcdoc = `<!doctype html><html lang="en" class="bg-slate-900 text-slate-100"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; script-src 'nonce-${nonce}' blob:; form-action 'none'; base-uri 'none'">
      <style>${rollStyles}</style></head><body class="bg-slate-900 min-h-screen antialiased"><div id="root"></div>
      <script type="module" nonce="${nonce}">${dice}
        ${rollEffects}
        watchTable(document.getElementById('root'), throwDice);
      </script>
      <script nonce="${nonce}">${sandbox}</script></body></html>`;
    if (link)
      link.onEvent = (data) => {
        if (data.from === 'host' && data.payload?.type === 'JOIN_REJECTED') {
          void choose(data.payload.reason || 'The host declined the connection.');
          return;
        }
        app?.postMessage({ name: link?.channel, data });
      };
    app.onmessage = (event) => {
      const msg = event.data;
      if (msg?.type === 'started') {
        root.querySelector('[data-loading]')?.remove();
        update();
      } else if (msg?.type === 'error') {
        void choose('Could not open the table. ' + String(msg.text).slice(0, 160));
      } else if (link && msg?.type === 'open' && validName(msg.name) && link.host) {
        link.channel = msg.name;
        update();
      } else if (link && msg?.type === 'send' && link.channel === msg.name) {
        link.publish(msg.data);
      } else if (link && msg?.type === 'closed' && link.channel === msg.name) {
        void choose();
      }
    };
    frame.addEventListener(
      'load',
      () => {
        frame.contentWindow?.postMessage(
          { mode, script, css, name, clientId: clientId(), room: link?.channel.slice(-6) },
          '*',
          [pipe.port2, script, css],
        );
      },
      { once: true },
    );
    root.querySelector('.lib-session')!.appendChild(frame);
  }
  async function open(mode: string, name: string) {
    release();
    root.innerHTML = `<main class="lib-session"><div class="lib-bar">
      <button data-role="leave">${icon('back')} Leave</button><span role="status">Catan Web</span>
      <button hidden class="lib-bright" data-role="pair">Pair a phone</button></div>
      <div data-loading>Opening Catan Web…</div>
      <dialog><p>Leave this table? Your game will close on this phone.</p><button data-role="choose">Leave game</button><button data-role="stay">Stay</button></dialog></main>`;
    if (mode !== 'local') {
      link = new TableLink(mode === 'host', validName, maxGuests);
      link.changed = update;
      link.onProblem = (message) => void choose(message);
      if (!link.host) {
        link.onChannel = () => void launch(mode, name).catch((err) => choose(err.message));
        await link.pair();
        return;
      }
    }
    await launch(mode, name);
  }
  root.addEventListener('click', async (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-role]');
    if (!b || busy) return;
    busy = true;
    const role = b.dataset.role!;
    const dialog = root.querySelector('dialog');
    try {
      if (role === 'install') {
        b.disabled = true;
        status('Downloading from the publisher…');
        await install(partner, (n) => status('Saved ' + n + ' of ' + partner.files.length + ' files.'));
        await choose();
      } else if (role === 'choose') await choose();
      else if (role === 'leave') dialog?.showModal();
      else if (role === 'stay') dialog?.close();
      else if (role === 'pair') await link?.pair();
      else await open(role, role === 'local' ? '' : readName(root));
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not open the game.';
      if (role === 'pair' || role === 'install') {
        b.disabled = false;
        status(role === 'install' ? 'Could not install. Connect to the internet and retry. ' + msg : msg);
      } else await choose(msg);
    } finally {
      busy = false;
    }
  });
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) release();
  });
  await choose();
}
