import { escape } from '../games/naval/fleet/ui/visuals';
import { phones } from '../transport/wifi/identity';
import {
  disconnect,
  lately,
  pairLobby,
  rejoin,
  reunite,
  updates,
  updateStatus,
  waiting,
  watchLobby,
} from './room';
import { allows, hostGame, lobbyHint, role } from './role';

export function mountLobby(root: HTMLElement, name: () => string) {
  const life = new AbortController();
  root.innerHTML = `<summary>Wi-Fi lobby <span></span></summary>
    <p>This phone · ${escape(name())}</p>
    <div class="lib-roster"></div>
    <div class="lib-pair"><button data-lobby="host">Pair a phone</button><button data-lobby="join">Join lobby</button></div>
    <div class="lib-pair" data-lobby-again></div>
    <p data-lobby-note></p>
    <p>Use the same Wi-Fi or hotspot. The lobby host chooses and hosts the game. Disconnect to switch roles.</p>
    <p>Signed updates transfer automatically. Return here to restart and reconnect. Keep the phones close for sound or use new codes.</p>
    <p role="status" data-lobby-update></p>`;
  const roster = root.querySelector<HTMLElement>('.lib-roster')!;
  const status = root.querySelector<HTMLElement>('[data-lobby-update]')!;
  const summary = root.querySelector('summary span')!;
  const note = root.querySelector<HTMLElement>('[data-lobby-note]')!;
  const again = root.querySelector<HTMLElement>('[data-lobby-again]')!;
  let last = '';
  watchLobby(life.signal, (rows, pairing, problem) => {
    const connected = rows.filter((c) => c.ready).length;
    summary.textContent = rows.length
      ? connected +
        ' connected' +
        (rows.length !== connected ? ' · ' + (rows.length - connected) + ' waiting' : '')
      : 'Pair or join';
    const list =
      rows
        .map(
          (c) => `<div><span><b>${escape(c.identity.name)}</b> · ${c.identity.id.slice(0, 8)}
      <small>${c.status} ${escape(updates.version(c) ?? '')}</small></span>
      <button data-disconnect="${c.identity.id}">Disconnect</button></div>`,
        )
        .join('') +
      waiting()
        .map(
          (p) => `<div><span>${escape(p.name)}<small>Reconnecting</small></span>
      <button data-disconnect="${p.id}">Leave lobby</button></div>`,
        )
        .join('');
    if (last !== list) roster.innerHTML = last = list;
    const lost = lately().map((p) => p.name);
    again.innerHTML = lost.length
      ? `<button data-again>Find ${escape(lost.length > 1 ? lost.slice(0, -1).join(', ') + ' and ' + lost.at(-1) : lost[0])} again</button>`
      : '';
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-lobby]'))
      b.disabled = pairing || rows.length >= 3 || !allows(b.dataset.lobby === 'host') || role() === 'guest';
    if (role() === 'guest' && hostGame()) summary.textContent += ' · ' + lobbyHint();
    if (waiting().length && !connected) summary.textContent = 'Reconnecting';
    note.textContent =
      lobbyHint() ||
      problem ||
      (rows.length
        ? ''
        : phones().some((p) => !p.revoked)
          ? 'No live link. Use fresh codes or sound with a remembered phone.'
          : 'Show a code on one phone and join on the other.');
    status.textContent = updateStatus();
    root.toggleAttribute('data-connected', !!connected);
  });
  root.ontoggle = () => {
    if ((root as HTMLDetailsElement).open) updates.foreground();
  };
  root.onclick = (e) => {
    const button = (e.target as Element).closest('button');
    if (!button) return;
    if ('again' in button.dataset) reunite();
    else if (button.dataset.disconnect) disconnect(button.dataset.disconnect);
    else void pairLobby(button.dataset.lobby === 'host', name(), life.signal);
  };
  void rejoin();
  return () => life.abort();
}
