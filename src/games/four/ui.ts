/** Four Fathoms UI: menu → lobby → board. All networking goes through the Session layer. */
import { AcousticLink } from '../../net/acoustic-link';
import { radio } from '../../net/radio';
import { ClientSession, HostSession } from '../../net/session';
import { loadString } from '../../settings';
import { COLS, dropEvent, FourGame, GAME_ID_FOUR, REJECT, rematchEvent, ROWS } from './rules';

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & Record<string, unknown> = {}, ...kids: (Node | string)[]) => {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const k of kids) el.append(k);
  return el;
};

const REJOIN_KEY = 'four.client.v1';
const REJECT_TEXT: Record<number, string> = {
  [REJECT.GAME_OVER]: 'The game is over.',
  [REJECT.NOT_YOUR_TURN]: "It's not your turn.",
  [REJECT.BAD_COLUMN]: 'That column is full.',
  [REJECT.NOT_OVER]: 'The game is still going.',
};

export function mountFour(root: HTMLElement, gateAudio: (el: HTMLElement) => Promise<void>): () => void {
  let session: HostSession | ClientSession | null = null;
  let link: AcousticLink | null = null;
  const game = new FourGame();
  const debugLines: string[] = [];
  let pendingCol = -1;
  let toast = '';
  let toastTimer = 0;
  let rendered = '';
  let txOn = false;
  const cleanups: (() => void)[] = [];
  cleanups.push(
    radio.onTx((tx) => {
      txOn = tx;
      render();
    }),
  );

  const name = () => loadString('player.name') || 'Captain';
  const debug = (m: string) => {
    debugLines.unshift(`${new Date().toLocaleTimeString()} ${m}`);
    debugLines.length = Math.min(debugLines.length, 60);
  };
  const flash = (t: string) => {
    toast = t;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast = '';
      render();
    }, 3500);
    render();
  };

  async function host() {
    await gateAudio(root);
    link = new AcousticLink(radio);
    const s = new HostSession(link, game, { gameId: GAME_ID_FOUR, name: name(), maxPlayers: 2, debug });
    s.onChange = render;
    session = s;
    s.openLobby();
    render();
  }

  async function join(rejoin = false) {
    await gateAudio(root);
    link = new AcousticLink(radio);
    const s = new ClientSession(link, game, { gameId: GAME_ID_FOUR, name: name(), debug });
    s.onChange = render;
    session = s;
    render();
    let nonce: number | undefined;
    if (rejoin) {
      try {
        nonce = JSON.parse(sessionStorage.getItem(REJOIN_KEY) || '{}').nonce;
      } catch {
        /* ignore */
      }
    }
    const ok = await s.join(nonce);
    if (ok) sessionStorage.setItem(REJOIN_KEY, JSON.stringify({ nonce: s.nonce }));
    render();
  }

  function leave() {
    link?.close();
    link = null;
    session = null;
    game.reset();
    render();
  }

  async function play(col: number) {
    if (!session || pendingCol >= 0) return;
    const ev = dropEvent(col);
    const mySlot = session.slot;
    const code = game.validate(mySlot, ev);
    if (code) return flash(REJECT_TEXT[code] ?? `Can't do that (${code})`);
    if (session instanceof HostSession) {
      session.submit(ev);
      return;
    }
    pendingCol = col;
    render();
    const r = await session.submit(ev);
    pendingCol = -1;
    if (!r.ok) flash(r.reason === 'timeout' ? 'Move not delivered. Try again closer to the host.' : (REJECT_TEXT[r.code] ?? 'Rejected'));
    render();
  }

  async function rematch() {
    if (!session) return;
    if (session instanceof HostSession) session.submit(rematchEvent());
    else {
      const r = await session.submit(rematchEvent());
      if (!r.ok && r.reason === 'timeout') flash('Rematch request not delivered. Try again.');
    }
  }

  // ---------- rendering ----------
  function render() {
    if (!session) return renderMenu();
    if (!session.started) return renderLobby();
    renderBoard();
  }

  function renderMenu() {
    rendered = 'menu';
    root.innerHTML = '';
    const canRejoin = !!sessionStorage.getItem(REJOIN_KEY);
    root.append(
      h(
        'main',
        { className: 'four' },
        h('h2', {}, '🐙 Four Fathoms'),
        h('p', { className: 'hint' }, 'Drop four of your subs in a row to win. One phone hosts, the other joins. Keep phones about 1 m apart with volume up.'),
        h('button', { className: 'big primary', onclick: () => void host() }, '📡 Host a game'),
        h('button', { className: 'big', onclick: () => void join(false) }, '🎧 Join a game'),
        canRejoin ? h('button', { className: 'big', onclick: () => void join(true) }, '↩︎ Rejoin my last game') : '',
        h('p', { className: 'hint' }, `Playing as ${name()} (change it on the home screen).`),
      ),
    );
  }

  function statusLine(): string {
    if (toast) return toast;
    if (txOn) return '📢 Transmitting…';
    return session?.status || '';
  }

  function renderLobby() {
    const s = session!;
    root.innerHTML = '';
    const main = h('main', { className: 'four' }, h('h2', {}, '🐙 Four Fathoms · Lobby'));
    if (s instanceof HostSession) {
      const players = s.lobbyPlayers;
      main.append(
        h('p', {}, 'You are hosting. Ask your opponent to tap ', h('b', {}, 'Join a game'), ' on their phone.'),
        h('ul', { className: 'roster' }, ...players.map((p) => h('li', {}, `${p.slot === 0 ? '📡' : '🎧'} ${p.name}`))),
        h('button', { className: 'big primary', disabled: players.length < 2, onclick: () => s.startGame() }, players.length < 2 ? 'Waiting for opponent…' : '▶ Start game'),
      );
    } else {
      main.append(h('p', {}, s.joinState === 'joined' ? '✅ Joined! Waiting for the host to start…' : '📞 Calling the host…'));
      if (s.joinState === 'failed' || s.joinState === 'full') main.append(h('button', { className: 'big', onclick: () => void join(false) }, 'Try again'));
    }
    main.append(h('p', { className: 'status' }, statusLine()), h('button', { onclick: leave }, 'Leave'), debugBox());
    root.append(main);
    rendered = 'lobby';
  }

  function debugBox() {
    return h('details', { className: 'debug' }, h('summary', {}, 'Radio log'), h('pre', {}, debugLines.join('\n')));
  }

  function renderBoard() {
    const s = session!;
    const mySeat = game.seatOf(s.slot);
    const names = game.seats.map((p, i) => (i === mySeat ? `${p.name} (you)` : p.name));
    const myTurn = game.winner === -1 && game.turn === mySeat;
    let headline: string;
    if (game.winner === 2) headline = "It's a draw!";
    else if (game.winner >= 0) headline = game.winner === mySeat ? '🎉 You win!' : `${game.seats[game.winner]?.name} wins!`;
    else if (pendingCol >= 0) headline = 'Sending your move…';
    else headline = myTurn ? 'Your turn: tap a column' : `Waiting for ${game.seats[game.turn]?.name}…`;

    const key = `${game.hash()}|${pendingCol}|${headline}|${statusLine()}|${txOn}|${s.transmitting}`;
    if (rendered === key) return;
    rendered = key;

    root.innerHTML = '';
    const board = h('div', { className: 'board' });
    for (let c = 0; c < COLS; c++) {
      const col = h('div', { className: `col${myTurn && pendingCol < 0 ? ' active' : ''}`, onclick: () => void play(c) });
      for (let r = ROWS - 1; r >= 0; r--) {
        const i = r * COLS + c;
        const v = game.board[i];
        const cell = h('div', { className: 'cell' });
        if (v) {
          const disc = h('div', { className: `disc p${v - 1}${game.winLine.includes(i) ? ' win' : ''}${i === game.lastDrop ? ' last' : ''}` });
          disc.style.setProperty('--fall', `${ROWS - r}`);
          cell.append(disc);
        } else if (c === pendingCol && game.dropRow(c) === r) {
          cell.append(h('div', { className: `disc p${mySeat} ghost` }));
        }
        col.append(cell);
      }
      board.append(col);
    }
    const score = h(
      'div',
      { className: 'score' },
      h('span', { className: 'chip p0' }), ` ${names[0] ?? '?'} ${game.scores[0]}`,
      h('span', { className: 'vs' }, '–'),
      `${game.scores[1]} ${names[1] ?? '?'} `, h('span', { className: 'chip p1' }),
    );
    const main = h(
      'main',
      { className: 'four' },
      score,
      h('h3', { className: `headline${myTurn ? ' mine' : ''}` }, headline),
      board,
      h('p', { className: `status${txOn ? ' tx' : ''}` }, statusLine() || '👂 Listening'),
    );
    const btns = h('div', { className: 'row wrap' });
    if (game.winner !== -1) btns.append(h('button', { className: 'primary', onclick: () => void rematch() }, '🔁 Rematch'));
    if (s instanceof ClientSession) btns.append(h('button', { onclick: () => void s.requestSync(true) }, '🔄 Resync'));
    btns.append(h('button', { onclick: leave }, 'Leave'));
    main.append(btns, debugBox());
    root.append(main);
  }

  render();
  return () => {
    cleanups.forEach((f) => f());
    link?.close();
    session = null;
  };
}
