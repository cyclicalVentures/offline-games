import { back, linkButtons, pairingHint, readName, setupName } from './index';
import { allows } from '../lobby/role';
import { pairButton } from '../lobby/controls';
import { linkStatus } from '../lobby/state';
import { install, installed, partner, readPackage } from './packages';
import { TableLink } from './table-link';
import { guides, minimumSeats, scenarios, sharedRange, type Scenario } from './scenarios/catalog';
import sandbox from './guest-window.js?raw';
import dice from './dice.js?raw';
import autoRoll from './auto-roll.js?raw';
import autoEnd from './auto-end.js?raw';
import rollEffects from './roll-feedback.js?raw';
import rollStyles from './roll-feedback.css?raw';
import { escape, icon } from '../games/naval/fleet/ui/visuals';
import { askName, sure } from './sure';
import { deviceKey, phones, revoke, unblock } from '../transport/wifi/identity';
import { diagnostics, recordWifi } from '../transport/wifi/diagnostics';
import {
  adapter,
  commit,
  listTables,
  loadTable,
  newTable,
  disposition,
  saveHost,
  saveView,
  removeTable,
  roster,
  validChannel,
  type Table,
} from './saves';
import './external.css';

const source =
  '<a target="_blank" rel="noopener noreferrer" href="https://github.com/sergeykrasilnikov1/catan-web">Catan Web</a>';
const credits = `<details><summary>About this app</summary>
<p>${source} is a separate browser app by sergeykrasilnikov1, based on work by Dillen Lim.
<a target="_blank" rel="noopener noreferrer" href="./licenses/catan-web.txt">MIT license</a>.
Offline Games checks the publisher’s files before opening the game. This library connects its local tabs over Wi-Fi.</p></details>`;

function guide(id?: Scenario) {
  const { edition, time, hook, detail } = guides[id ?? 'classic'];
  const name = id ? scenarios[id].name : 'Classic';
  return `<div class="catan-facts"><b>${edition}</b><span>${id ? scenarios[id].target : 10} points</span>
    <span>~${time} min</span></div>
    <p>${escape(hook)}</p>
    <details><summary>${escape(name)} rules · ${id ? minimumSeats(id) : 2}–4 Wi-Fi · ${sharedRange(id)} shared</summary>
      <p>${escape(detail)}</p>
      <p>The host picks the rules for everyone. Games save automatically on this phone. Larger groups may play longer.</p>
    </details>`;
}

function savedGames() {
  let list;
  try {
    list = listTables();
  } catch {
    return '<p>Device storage unavailable. Allow local storage to save games.</p>';
  }
  if (!list.length) return '';
  return `<section class="lib-saves"><h2>Resume game</h2>
   <p>Open the same game number on each phone. The host holds the full board. Each guest keeps their seat.</p>
   ${list
     .map(({ id, table: t }) => {
       const num = '#' + escape(id.slice(0, 8));
       const game = t?.state?.gameState;
       const setup = (game as {settings?:{boardSetup?:string}} | undefined)?.settings?.boardSetup;
       const custom = t?.scenario && ['knights','watch','twin-isles','far-shores'].includes(t.scenario);
       const legacy = game && t?.scenario && scenarios[t.scenario].family === 'Seafarers' &&
         (!setup || (game.players.length > 4 && ['new-shores','pirate-islands'].includes(t.scenario)));
       return `<article data-save="${escape(id)}">${
         t
           ? `<b>${escape(t.title || 'Catan')} · ${num}</b>
       <p>${custom ? 'Custom · ' : legacy ? 'Legacy · ' : ''}${t.scenario ? scenarios[t.scenario].name + ' · ' : ''}${t.role === 'local' ? 'Shared phone' : t.role === 'host' ? 'Host' : 'Guest'}${t.name ? ' · ' + escape(t.name) : ''} · ${t.state?.gameState ? escape(t.state!.gameState.phase.replaceAll('_', ' ')) : t.state ? 'Lobby' : 'Seat pending'}</p>
       <small>${
         t.state
           ? escape(
               roster(t.state)
                 .map((p) => p.name)
                 .join(', '),
             )
           : 'Waiting for the host'
       } · ${new Date(t.saved).toLocaleString()}</small>
       <div><button data-role="resume">Resume</button><button data-role="rename">Rename</button>`
           : `<b>${num} · Damaged or incompatible save</b><div>`
       }
       <button data-role="delete">Delete</button></div></article>`;
     })
     .join('')}</section>`;
}
export function remembered() {
  return `<details class="lib-saves"><summary>Remembered phones</summary>
    <p>Pair by QR to remember this browser on a phone. Forgetting blocks its key until you allow pairing again. Saved seats stay locked to the original phone.</p>
    ${
      phones()
        .map(
          (p) => `<article data-phone="${p.id}"><b>${escape(p.name)} · ${p.id.slice(0, 12)}</b>
      <small>${new Date(p.seen).toLocaleString()}</small><div><button data-role="${p.revoked ? 'allow' : 'forget'}">${p.revoked ? 'Allow pairing' : 'Forget and block'}</button></div></article>`,
        )
        .join('') || '<p>No phones paired yet.</p>'
    }
    </details><details><summary>Wi-Fi history · UTC</summary><pre>${escape(diagnostics().slice().reverse().join('\n') || 'No connections yet.')}</pre></details>`;
}
export async function phoneAction(b: HTMLButtonElement) {
  const id = b.closest<HTMLElement>('[data-phone]')!.dataset.phone!;
  if (b.dataset.role === 'allow') unblock(id);
  else if (await sure('Forget this phone?', 'It is blocked in all games here until you allow it again.', 'Forget')) revoke(id);
  else return;
  const details = b.closest('details')!;
  const next = document.createElement('template');
  next.innerHTML = remembered();
  const updated = next.content.querySelector('details')!;
  updated.open = true;
  details.replaceWith(updated);
}
export async function mountExternal(root: HTMLElement) {
  document.title = partner.title;
  let link: TableLink | undefined, app: MessagePort | undefined;
  let busy = false,
    opening = false,
    started = false,
    saving = false,
    failed = false;
  let current: Table | undefined;
  let selected: Scenario | undefined;
  const rollPreference = 'offline-games.catan.auto-roll';
  const endPreference = 'offline-games.catan.auto-end';
  let automatic = true;
  let ending = false;
  try {
    automatic = localStorage.getItem(rollPreference) !== 'off';
    ending = localStorage.getItem(endPreference) === 'on';
  } catch {
    // The switch still works for this visit.
  }
  let away = document.hidden;
  function syncTurnTimers() {
    if (!app || !current || !started) return;
    const game = current.state?.gameState;
    const toggle = root.querySelector<HTMLButtonElement>('[data-role=auto-roll]')!;
    toggle.hidden = !game || game.status === 'finished';
    toggle.setAttribute('aria-pressed', String(automatic));
    const end = root.querySelector<HTMLButtonElement>('[data-role=auto-end]')!;
    end.hidden = toggle.hidden || ['watch', 'knights', 'cities-knights', 'voyage', 'trade-wagons'].includes(current.scenario ?? '') ||
      (!!current.scenario && 'expedition' in scenarios[current.scenario]);
    end.setAttribute('aria-pressed', String(ending));
    // Only offer a durable board. A rejoining guest must first apply the
    // private view, confirm its seat and settle any outstanding move.
    const ready =
      !away &&
      !saving &&
      !failed &&
      !document.querySelector('html[data-mending],dialog[open]') &&
      !current.pendingAction &&
      (current.role !== 'guest' || link?.linked);
    const canEnd = ready && ending && !end.hidden && game?.phase === 'action' && !link?.reconnecting &&
      !link?.syncing && game.players.every((p) => p.isConnected || p.isBot);
    app.postMessage({
      type: 'auto-roll',
      revision: ready && automatic && game?.phase === 'roll' ? current.revision : 0,
      endRevision: canEnd ? current.revision : 0,
    });
  }
  // Pairing, exit and the shared lobby's recovery prompt cover the table.
  const covers = new MutationObserver(syncTurnTimers);
  covers.observe(document.documentElement, { subtree: true, attributeFilter: ['open', 'data-mending'] });
  const life = new AbortController();
  const visible = () => {
    away = document.hidden;
    syncTurnTimers();
  };
  document.addEventListener('visibilitychange', visible, { signal: life.signal });
  window.addEventListener('pageshow', visible, { signal: life.signal });
  window.addEventListener(
    'pagehide',
    () => {
      away = true;
      syncTurnTimers();
    },
    { signal: life.signal },
  );
  let boardVersion = 0;
  let restored = false;
  let notice = '';
  let flushTimer: number | undefined;
  const status = (message: string) => {
    const label = root.querySelector<HTMLElement>('[role=status]');
    if (label) label.textContent = message;
  };
  function release(announce = false) {
    current = undefined;
    notice = '';
    clearTimeout(flushTimer);
    link?.close(announce);
    link = undefined;
    app?.postMessage({ type: 'auto-roll', revision: 0 });
    app?.close();
    app = undefined;
    opening = started = saving = failed = false;
  }
  let disposed = false;
  let watcher: MutationObserver | undefined;
  const choose = async (error = '') => {
    watcher?.disconnect();
    release(true);
    selected = undefined;
    const has = await installed(partner);
    root.innerHTML = `<main class="lib-page"><div class="lib-bar">${back}</div><section class="lib-card">
      <h1>Catan Web</h1>
      ${
        has
          ? `<div role="status" class="lib-error">${escape(error)}</div>${savedGames()}<h2>New game</h2>
      <div class="catan-modes" role="group" aria-label="Game mode">
        <button data-role="mode" aria-pressed="true">Classic</button>
        ${Object.entries(scenarios).map(([id, s]) =>
          `<button data-role="mode" data-mode="${id}" aria-pressed="false"><small>${s.family}</small>${s.name}</button>`).join('')}
      </div>
      <section class="catan-guide" data-scenario-hint aria-live="polite">${guide()}</section>
      ${setupName()}${linkButtons('catan-web')}<button data-role="local">Pass one phone · 3–6 players</button>
      <p>${pairingHint}</p><p>The host taps <b>Pair a phone</b> for each guest. Guests tap <b>Ready</b>, then the host taps <b>Start game</b>.</p>`
          : import.meta.env.DEV
            ? '<button data-role="install">Install for offline play</button>'
            : `<p>Catan Web downloads with Offline Games. Keep this screen open until the update finishes.</p>
             <app-update></app-update><a href="./?share-update=1">Receive an update from another phone</a>`
      }
      ${has ? remembered() : `<div role="status" class="lib-error">${escape(error)}</div>`}${credits}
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
    if (!current || !pair || failed) return;
    syncTurnTimers();
    const frame = root.querySelector('iframe');
    if (frame)
      frame.inert = saving || (current.role === 'guest' && (!link?.linked || !!current.pendingAction));
    pair.hidden = saving || !link || link.full || (link.host && (!started || !current.state));
    const n = link?.linked || 0;
    if (saving) return status('Saving…');
    if (notice) return status(notice);
    if (link?.reconnecting && link.problem) return status(link.problem);
    if (link && ['pairing', 'reconnecting', 'syncing'].includes(link.state))
      return status(linkStatus(link.state));
    if (!started && opening) return status('Opening table…');
    if (n && current.pendingAction) return status('Confirming move…');
    if (n) return status(linkStatus('connected', n));
    if (current.role === 'guest') return status('Pair with the host');
    if (current.state?.gameState)
      return status((restored ? 'Game restored · #' : 'Game saved · #') + current.id.slice(0, 8));
    status(link?.host ? 'Waiting for players' : 'Shared phone');
  }
  function failure(error: unknown) {
    recordWifi('Table save or restore failed');
    failed = true;
    syncTurnTimers();
    saving = false;
    link?.close();
    const frame = root.querySelector('iframe');
    if (frame) frame.inert = true;
    root.querySelector<HTMLButtonElement>('[data-role=pair]')!.hidden = true;
    status(error instanceof Error ? error.message : 'The game could not be saved.');
  }
  async function launch(t: Table) {
    if (opening || current !== t) return;
    opening = true;
    if (adapter !== partner.files[0].sha256) throw Error('This build needs a compatible Catan release.');
    const parts = await readPackage(partner);
    const extra = t.scenario ? (await import('./scenarios/frame')).scenarioFrame : undefined;
    if (current !== t) return;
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
      <style>${rollStyles}\n${extra?.styles ?? ''}</style></head><body class="bg-slate-900 min-h-screen antialiased"><div id="root"></div>
      <script type="module" nonce="${nonce}">${dice}
        ${rollEffects}
        watchTable(document.getElementById('root'), throwDice);
      </script>
      <script type="module" nonce="${nonce}">${autoRoll}\n${autoEnd}\n${extra?.code ?? ''}\n${sandbox}</script></body></html>`;
    app.onmessage = (event) => {
      if (current !== t || app !== pipe.port1 || failed) return;
      const msg = event.data;
      try {
        if (msg?.type === 'snapshot' && t.role !== 'guest') {
          // A shared-phone rematch allocates new players. Keep the completed
          // game and start a separate slot for the new board.
          if (
            t.role === 'local' &&
            t.state?.gameState?.status === 'finished' &&
            msg.state.gameState?.status === 'initial_placement'
          )
            Object.assign(t, newTable('local', '', ''), { state: undefined });
          link?.bindSeats(msg.state);
          saveHost(t, msg.state, msg.request);
          boardVersion = msg.boardVersion;
          link?.saved();
          if (saving && msg.flush) void choose();
          else update();
        } else if (msg?.type === 'applied' && t.role === 'guest' && link?.current(msg.token)) {
          saveView(t, msg.state, msg.revision, msg.actionId);
          link.viewSaved();
          if (msg.accepted) link.applied(msg.token);
        } else if (
          msg?.type === 'rejected' &&
          t.role === 'guest' &&
          link?.current(msg.token) &&
          t.pendingAction &&
          msg.actionId === t.pendingAction.id
        ) {
          commit(t, t.state, t.revision, localStorage, { pendingAction: undefined });
          link.viewSaved();
        } else if (msg?.type === 'started') {
          started = true;
          // The publisher must restore the host board and its Local Tabs
          // channel before a returning seat can request a private snapshot.
          if (link?.host && t.version && t.state) link.resume();
          root.querySelector('[data-loading]')?.remove();
          update();
        } else if (msg?.type === 'error') {
          void choose('Could not open the table. ' + String(msg.text).slice(0, 160));
        } else if (msg?.type === 'open' && link?.host && validChannel(msg.name)) {
          if (t.channel && t.channel !== msg.name) throw Error('Wrong saved room.');
          t.channel = msg.name;
        } else if (link && msg?.type === 'send' && t.channel === msg.name) {
          link.publish(msg.data);
        } else if (
          (msg?.type === 'closed' && (!link || t.channel === msg.name)) ||
          (saving && msg?.type === 'empty')
        )
          void choose();
      } catch (e) {
        failure(e);
      }
    };
    frame.addEventListener(
      'load',
      () => {
        if (current !== t) return;
        frame.contentWindow?.postMessage(
          {
            mode: t.role === 'guest' ? 'join' : t.role,
            scenario: t.scenario && { id: t.scenario, ...scenarios[t.scenario] },
            script,
            css,
            name: t.name,
            clientId: t.client,
            room: t.channel.slice(-6),
            saved: t.role === 'guest' ? undefined : t.state,
          },
          '*',
          [pipe.port2, script, css],
        );
      },
      { once: true },
    );
    root.querySelector('.lib-session')!.appendChild(frame);
    update();
  }
  async function open(t: Table) {
    if (t.role !== 'local' && t.owner !== (await deviceKey()).id)
      throw Error('This save belongs to a different phone identity.');
    if (disposed) return;
    release();
    current = t;
    restored = !!t.state?.gameState;
    root.innerHTML = `<main class="lib-session"><div class="lib-bar">
      <button data-role="leave">${icon('back')} Exit</button><span role="status">Opening table…</span>
      <button hidden data-role="auto-roll" title="Turn off to play a Knight before rolling">Auto roll</button>
      <button hidden data-role="auto-end" title="Count down when only player trades remain">Auto-end</button>
      ${pairButton('catan-web', { hidden: true, again: t.role !== 'host' })}</div>
      <div data-loading>Opening Catan Web…</div>
      <dialog><p></p><button data-role="choose">Save and exit</button><button data-role="stay">Stay</button></dialog>
      <dialog data-end-info><h2>Auto-end turns?</h2>
        <p>When only player trades remain, a 5-second countdown starts. Tap Keep turn or open Trade to cancel it.</p>
        <p>This applies to everyone playing on this phone.</p>
        <button data-role="enable-end">Turn on</button><button data-role="cancel-end">Cancel</button>
      </dialog></main>`;
    if (t.role !== 'local') {
      link = new TableLink(t);
      link.changed = update;
      link.onProblem = (message) => {
        if (t === current && !failed) {
          notice = message;
          update();
        }
      };
      link.onOffline = (client) => app?.postMessage({ type: 'offline', client });
      link.onEvent = (data, revision, token, actionId) => {
        if (current !== t) return;
        if (data.from === 'host' && data.payload?.type === 'JOIN_REJECTED') {
          void choose(data.payload.reason || 'The host declined the connection.');
          return;
        }
        const request =
          t.role === 'host' && data.payload?.type === 'PLAYER_ACTION'
            ? { client: data.payload.clientId!, base: revision, id: actionId! }
            : undefined;
        app?.postMessage({
          name: t.channel,
          data,
          revision,
          token,
          actionId,
          request,
          boardVersion,
          result: request ? disposition(t, request) : undefined,
        });
      };
      if (!link.host) {
        link.onChannel = () =>
          void launch(t).catch((err) => {
            if (t === current) void choose(err.message);
          });
        if (!link.resume()) await link.pair();
        return;
      }
    }
    await launch(t);
  }
  root.addEventListener('click', async (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-role]');
    if (!b || busy) return;
    busy = true;
    const role = b.dataset.role!;
    const dialog = root.querySelector('dialog');
    try {
      if (role === 'mode') {
        selected = b.dataset.mode as Scenario | undefined;
        for (const option of root.querySelectorAll('[data-role=mode]'))
          option.setAttribute('aria-pressed', String(option === b));
        root.querySelector('[data-scenario-hint]')!.innerHTML = guide(selected);
        root.querySelector('[data-role=local]')!.textContent = 'Pass one phone · ' + sharedRange(selected) + ' players';
      } else if (role === 'install') {
        b.disabled = true;
        status('Downloading from the publisher…');
        await install(partner, (n) => status('Saved ' + n + ' of ' + partner.files.length + ' files.'));
        await choose();
      } else if (role === 'delete' || role === 'rename' || role === 'resume') {
        const id = b.closest<HTMLElement>('[data-save]')!.dataset.save!;
        if (role === 'delete') {
          if (
            await sure(
              'Delete this saved game?',
              'It is gone from this phone for good, and the others may not be able to go on.',
              'Delete',
            )
          ) {
            removeTable(id);
            await choose();
          }
        } else {
          const t = loadTable(id);
          if (role === 'resume') await open(t);
          else {
            const name = await askName('Name this saved game', t.title, 48);
            if (name !== undefined) {
              t.title = name;
              commit(t, t.state, t.revision);
              await choose();
            }
          }
        }
      } else if (role === 'forget' || role === 'allow') {
        await phoneAction(b);
      } else if (role === 'auto-roll') {
        automatic = !automatic;
        syncTurnTimers();
        try {
          localStorage.setItem(rollPreference, automatic ? 'on' : 'off');
        } catch {
          // Keep the in-memory choice if storage is unavailable.
        }
      } else if (role === 'auto-end' && !ending) {
        root.querySelector<HTMLDialogElement>('[data-end-info]')!.showModal();
      } else if (role === 'cancel-end') {
        b.closest('dialog')!.close();
      } else if (role === 'auto-end' || role === 'enable-end') {
        ending = role === 'enable-end';
        b.closest('dialog')?.close();
        syncTurnTimers();
        try {
          localStorage.setItem(endPreference, ending ? 'on' : 'off');
        } catch {
          // Keep the in-memory choice if storage is unavailable.
        }
      } else if (role === 'choose') {
        if (failed || !started || !app || current?.role === 'guest') await choose();
        else {
          saving = true;
          dialog?.close();
          update();
          app.postMessage({ type: 'flush' });
          flushTimer = window.setTimeout(() => {
            if (saving)
              failure(Error('Could not confirm the final save. The previous checkpoint is still here.'));
          }, 6000);
        }
      } else if (role === 'leave' && dialog) {
        dialog.querySelector('p')!.textContent = failed
          ? 'The last update was not saved. Exit with only the previous checkpoint?'
          : current?.role === 'guest' && current.version
            ? 'Your seat is saved here. Rejoin the host from Resume game.'
            : 'Return to the game list? Open this save to continue later.';
        dialog.querySelector('[data-role=choose]')!.textContent = failed
          ? 'Exit anyway'
          : current?.state
            ? 'Save and exit'
            : 'Exit';
        dialog.showModal();
      } else if (role === 'stay') dialog?.close();
      else if (role === 'pair') {
        notice = '';
        await link?.pair();
        update();
      } else if (role === 'local') await open({ ...newTable('local', '', ''), scenario: selected });
      else if ((role === 'join' || role === 'host') && allows(role === 'host', 'catan-web'))
        await open({ ...newTable(role === 'join' ? 'guest' : 'host', readName(root), (await deviceKey()).id),
          scenario: role === 'host' ? selected : undefined });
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
  await choose();
  return () => {
    disposed = true;
    life.abort();
    covers.disconnect();
    watcher?.disconnect();
    release(true);
  };
}
