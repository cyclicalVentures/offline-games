import { pairButton } from '../../lobby/controls';
import { back, linkButtons, pairingHint, readName, setupName } from '../../library';
import { allows } from '../../lobby/role';
import { openWifiRoom } from '../../net/wifi-room';
import type { GameRoom } from '../../play/room';
import { escape } from '../naval/fleet/ui/visuals';
import { COLS, ROWS, FourGame, GAME_ID_FOUR, dropEvent, rematchEvent } from './rules';
import { Drops, fall } from './drop';
import './four.css';

export function mountFour(root: HTMLElement) {
  document.title = 'Four Fathoms';
  const game = new FourGame();
  const lifetime = new AbortController();
  const drops = new Drops();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let flight: Animation | undefined;
  const settle = () => {
    flight?.cancel();
    flight = undefined;
  };
  reduced.addEventListener('change', settle, { signal: lifetime.signal });
  document.addEventListener('visibilitychange', () => {
    settle();
    drops.update(game, !document.hidden && mode === 'local');
  }, { signal: lifetime.signal });
  let room: GameRoom | undefined;
  let mode = '',
    name = '',
    problem = '',
    sending = false,
    last = '';
  const page = (body: string) => {
    const html = `<main class="lib-page"><div class="lib-bar">${back}<b>Four Fathoms</b></div>
      ${body}<div class="lib-error" role="status">${escape(problem)}</div></main>`;
    if (html !== last) root.innerHTML = last = html;
  };
  const draw = () => {
    if (!mode) {
      page(`<section class="lib-card"><h1>Four Fathoms</h1>
      <p>Drop a disc into a column. Line up four across, down or diagonally to win.</p>
      ${setupName()}<button data-role="local">Pass one phone</button>${linkButtons('four')}<p>${pairingHint}</p></section>`);
      return;
    }
    if (mode !== 'local' && !room?.started) {
      settle();
      drops.update(game, false);
      const full = room?.players.length === 2;
      page(`<section class="lib-card"><h1>${mode === 'host' ? 'Your table' : 'Join a table'}</h1>
        <p>${escape(room?.players.map((p) => p.name).join(' & ') || name)}</p>
        <p role="status">${escape(room?.status || (full ? 'Both players are here.' : 'Waiting for the other player…'))}</p>
        ${room && mode === 'host' && full && room.wifi?.state === 'connected'
          ? '<button data-start>Start game</button>'
          : room ? pairButton('four', room.wifi) : ''}
        <a href="?game=four">Cancel</a></section>`);
      return;
    }
    const current = game.seats[game.turn];
    if (!current) return;
    const over = game.winner !== -1,
      local = mode === 'local';
    const allowed = !sending && (local || room?.seat === current.slot);
    const active =
      game.winner === 2
        ? 'Draw'
        : over
          ? game.seats[game.winner].name + ' wins!'
          : sending
            ? 'Sending move…'
            : !local && allowed
              ? 'Your turn'
              : current.name + '’s turn';
    const scores = game.seats
      .map(
        (p, i) =>
          `<div class="four-color" aria-current="${i === game.turn}"><i></i><span>${escape(p.name)}</span> ${game.scores[i]}</div>`,
      )
      .join('');
    // Keep the board mounted while the turn, link status or score changes.
    // In particular, a fast acknowledgement must not restart a live drop.
    let board = root.querySelector<HTMLElement>('.four-board');
    if (!board) {
      const columns = Array.from({ length: COLS }, (_, col) => {
        const cells = Array.from({ length: ROWS }, (_, r) =>
          `<span class="four-hole"><span class="four-cell" data-index="${(ROWS - 1 - r) * COLS + col}"></span></span>`,
        ).join('');
        return `<button data-col="${col}" aria-label="Drop in column ${col + 1}">${cells}</button>`;
      }).join('');
      page(`<section class="four-table"><div class="four-scores"></div>
        <h1 aria-live="polite"></h1><div class="four-board">${columns}</div>
        <p class="four-count"></p><p class="four-tip">Tap a column to drop your disc.</p>
        <button data-again>Play again</button><p class="four-status" role="status"></p><div class="four-pair"></div></section>`);
      board = root.querySelector<HTMLElement>('.four-board')!;
    }
    const item = (selector: string) => root.querySelector<HTMLElement>(selector)!;
    item('.four-scores').innerHTML = scores;
    const heading = item('.four-table h1');
    if (heading.textContent !== active) heading.textContent = active;
    item('.four-count').textContent = `Game ${game.round} · ${game.moves} moves`;
    item('.four-tip').hidden = over;
    item('[data-again]').hidden = !over;
    item('.four-status').hidden = !room?.status;
    const pair = item('.four-pair');
    const pairHtml = room?.status && room.wifi?.state !== 'connected' ? pairButton('four', room.wifi) : '';
    if (pair.innerHTML !== pairHtml) pair.innerHTML = pairHtml;
    pair.hidden = !pairHtml;
    item('.four-status').textContent = room?.status ?? '';
    item('.lib-error').textContent = problem;
    const live = !document.hidden && !room?.catchingUp && !room?.status;
    const fresh = drops.update(game, live);
    if (!live || fresh || board.querySelector<HTMLElement>('[data-latest]')?.dataset.index !== String(game.lastDrop))
      settle();
    for (const button of board.querySelectorAll('button'))
      button.disabled = !allowed || over || game.dropRow(Number(button.dataset.col)) < 0;
    for (const cell of board.querySelectorAll<HTMLElement>('.four-cell')) {
      const i = Number(cell.dataset.index);
      const seat = String(game.board[i]);
      if (cell.dataset.seat !== seat) cell.dataset.seat = seat;
      cell.classList.toggle('four-win', game.winLine.includes(i));
      cell.toggleAttribute('data-latest', i === game.lastDrop);
    }
    if (fresh && !reduced.matches) flight = fall(board, board.querySelector<HTMLElement>('[data-latest]')!);
  };
  root.addEventListener(
    'click',
    async (e) => {
      const button = (e.target as Element).closest('button');
      if (!button || sending || button.disabled) return;
      const role = button.dataset.role;
      problem = '';
      try {
        if (role && !mode) {
          if (role !== 'local' && !allows(role === 'host', 'four')) return;
          name = readName(root);
          mode = role;
          if (role === 'local') {
            game.start([
              { slot: 0, name },
              { slot: 1, name: 'Player 2' },
            ]);
          } else {
            draw();
            room = await openWifiRoom(
              role === 'host' ? 'host' : 'crew',
              name,
              game,
              { transport: 'wifi', gameId: GAME_ID_FOUR, maxPlayers: 2, signal: lifetime.signal },
              draw,
            );
          }
        } else if (button.hasAttribute('data-pair')) await room?.pair?.();
        else if (button.hasAttribute('data-start')) room?.start(new Uint8Array());
        else if (button.hasAttribute('data-col') || button.hasAttribute('data-again')) {
          const bytes = button.hasAttribute('data-again')
            ? rematchEvent()
            : dropEvent(Number(button.dataset.col));
          const seat = room?.seat ?? game.turn;
          if (game.validate(seat, bytes)) return;
          if (!room) game.apply(seat, bytes);
          else {
            sending = true;
            draw();
            if (!(await room.submit(seat, bytes))) problem = 'Move declined. Check whose turn it is.';
          }
        }
      } catch (error) {
        problem = error instanceof Error ? error.message : 'Could not connect.';
        if (!room && !game.seats.length) mode = '';
      } finally {
        sending = false;
        draw();
      }
    },
    { signal: lifetime.signal },
  );
  draw();
  return () => {
    settle();
    lifetime.abort();
    void room?.close();
  };
}
