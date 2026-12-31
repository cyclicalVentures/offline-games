import { back, linkButtons, pairingHint, playerName, readName, setupName } from '../../library';
import { addPhone, watchLobby } from '../../lobby/room';
import { allows, role } from '../../lobby/role';
import { escape } from '../naval/fleet/ui/visuals';
import { field, mountBoard } from './board';
import { guide } from './guide';
import { RidgeRoom } from './room';
import { newHost, persist, saves, type Phone, type Save } from './table';
import './ridge.css';

export function mountStratego(root: HTMLElement) {
  document.title = 'Signal Ridge · Offline Games';
  const life = new AbortController(), { signal } = life;
  const head = `<header>${back}<b>Signal Ridge</b><button data-guide>Ranks</button></header>`;
  let room: RidgeRoom | undefined, board: (() => void) | undefined;
  let opponents: Phone[] = [], chosen = '', problem = '', previous = '';
  let busy = false, opening = false;
  let records: Save[] = [];
  try { records = saves(); } catch { problem = 'Allow storage on this phone to keep a match.'; }

  function draw() {
    if (signal.aborted || opening) return;
    if (room?.view) {
      if (board) return board();
      root.innerHTML = `<main class="sr sr-play">${head}${field}</main>`;
      board = mountBoard(root.querySelector('main')!, room, room.signal);
      return;
    }
    let body: string;
    if (room) {
      body = `<h1>Joining the ridge</h1><p role="status">${escape(room.problem || 'Waiting for ' + room.peer.name + '…')}</p>
        <button data-pair data-wifi-pair>Pair again</button>`;
    } else {
      const guests = role() === 'guest';
      const seats = opponents.map((phone, i) =>
        `<button data-seat-choice="${i}" aria-pressed="${chosen === phone.id}">
          ${escape(phone.name)} · ${escape(phone.id.slice(0, 6))}</button>`).join('');
      const actions = guests ? '<p role="status">Waiting for the host to start…</p>' :
        opponents.length ? `<small>Choose your opponent</small>
          <div class="sr-seats">${seats}</div>
          ${opponents.length > 1 ? '<p>The other phones can watch with both sides hidden.</p>' : ''}
          <button class="sr-primary" data-start ${chosen ? '' : 'disabled'}>Start game</button>` :
          `${setupName()}${linkButtons('stratego')}<p>${pairingHint}</p>`;
      const list = records.map((save, i) => {
        const host = save.role === 'host', state = host ? save.state : save.view;
        const status = state?.result ? 'Finished' : state?.ready.every(Boolean) ? 'Move ' + (state.ply + 1) : 'Setup';
        return `<button data-resume="${i}" ${allows(host, 'stratego') ? '' : 'disabled'}>
          <b>Resume · ${host ? 'Red' : 'Blue'}</b><span>${escape(save.peer.name)} · ${status} · #${save.id.slice(0, 5)}</span></button>`;
      }).join('');
      body = `<small>Two players · Stratego rules</small><h1>Signal Ridge</h1>
        <p>Hide your flag in the foothills. Send scouts through three passes and outwit the guards across the lakes.</p>
        ${actions}${list ? '<h2>Saved matches</h2>' + list : ''}`;
    }
    const html = `<main class="sr sr-home">${head}<div class="sr-hero"></div>
      <section>${body}<p class="sr-error" role="alert">${escape(problem)}</p></section></main>`;
    if (previous !== html) root.innerHTML = previous = html;
  }

  function open(save: Save) {
    opening = true;
    try {
      room?.close();
      board = undefined;
      previous = '';
      room = new RidgeRoom(save, draw);
    } finally {
      opening = false;
    }
    draw();
  }
  watchLobby(signal, (rows) => {
    if (opening) return;
    const centre = rows.find((c) => c.ready && c.peer.role === 'join' && c.match);
    if (centre?.match && room?.id !== centre.match && !room?.host) {
      const { id, client, name } = centre.identity;
      const saved = records.find((s) => s.role === 'guest' && s.peer.id === id && s.id === centre.match);
      open(saved || { role: 'guest', peer: { id, client, name }, id: centre.match, name: playerName() });
      return;
    }
    opponents = rows.filter((c) => c.ready && c.peer.role === 'host')
      .map(({ identity: { id, client, name } }) => ({ id, client, name }));
    if (!opponents.some((p) => p.id === chosen)) chosen = opponents.length === 1 ? opponents[0].id : '';
    draw();
  });

  root.addEventListener('click', async (e) => {
    const b = (e.target as Element).closest('button');
    if (!b || b.disabled || busy) return;
    const data = b.dataset;
    if ('guide' in data) return guide(root.querySelector('main')!, room?.view);
    if ('seatChoice' in data) {
      chosen = opponents[Number(data.seatChoice)].id;
      return draw();
    }
    if (!('role' in data || 'pair' in data || 'resume' in data || 'start' in data)) return;
    busy = true;
    problem = '';
    try {
      if ('resume' in data) {
        const save = records[Number(data.resume)];
        if (save && allows(save.role === 'host', 'stratego')) open(save);
      } else if ('start' in data) {
        const peer = opponents.find((p) => p.id === chosen);
        if (!peer || !allows(true)) return;
        const save = newHost(playerName(), peer);
        try { persist(save); } catch { throw Error('Could not save. Check storage on this phone.'); }
        open(save);
      } else {
        const host = room?.host ?? data.role === 'host';
        if (!allows(host, 'stratego')) return;
        await addPhone(host, room ? playerName() : readName(root), signal, room && [room.peer.id]);
      }
    } catch (e) {
      problem = e instanceof Error ? e.message : 'Could not open this match.';
      if (room) room.problem = problem;
    } finally {
      busy = false;
      draw();
    }
  }, { signal });
  return () => {
    life.abort();
    room?.close();
  };
}
