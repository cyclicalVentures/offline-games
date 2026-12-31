import { badge, battle, colors, coordinates, label, tip } from './guide';
import type { RidgeRoom } from './room';
import { HIDDEN, lakes, orient, other, owner, shuffled, type View } from './rules';

export const field = `<section class="sr-status" aria-live="polite">
    <small data-team></small><h1 data-turn></h1><span data-rival></span>
  </section>
  <div class="sr-map">
    <div class="sr-port"><div class="sr-grid"></div></div>
    <button data-focus-map hidden aria-label="Enlarge this part of the map"></button>
  </div>
  <div class="sr-panel">
    <div class="sr-nav" hidden>
      <button data-pan="left" aria-label="Pan left">‹</button>
      <button data-pan="up" aria-label="Pan up">↑</button>
      <button data-overview>Full map</button>
      <button data-pan="down" aria-label="Pan down">↓</button>
      <button data-pan="right" aria-label="Pan right">›</button>
    </div>
    <p class="sr-instruction" aria-live="polite"></p>
    <div class="sr-orders">
      <button data-shuffle>Shuffle</button>
      <button data-ready class="sr-primary">Ready</button>
      <button data-replay>Last battle</button>
      <button data-pair data-wifi-pair>Pair again</button>
    </div>
    <small data-sync role="status"></small>
  </div>`;

type Drag = { cell: number; id: number; x: number; y: number; ghost?: HTMLElement };

export function mountBoard(root: HTMLElement, room: RidgeRoom, signal: AbortSignal) {
  const get = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const port = get('.sr-port'), grid = get('.sr-grid'), focus = get('[data-focus-map]');
  const button = (s: string) => get<HTMLButtonElement>(s);
  let selected = -1, overview = false, edge = 440, ply = room.view!.ply;
  let lastHtml = '', drag: Drag | undefined, error = '';
  const active = () => room.connected && !room.pending && !room.view!.result;
  const setup = (v: View) => v.seat !== 'watch' && !v.ready[v.seat];
  const mine = (v: View, cell: number) => !!v.board[cell] && owner(v.board[cell]) === v.seat;
  const legal = (v: View, from: number, to: number) => v.legal.some((m) => m.from === from && m.to === to);
  function paint(v: View) {
    const editable = setup(v);
    const html = v.board.map((_, i) => {
      const cell = orient(v.seat, i), piece = v.board[cell], rank = Math.abs(piece);
      const lake = lakes.has(cell), target = legal(v, selected, cell);
      const chosen = selected === cell, latest = v.last?.to === cell, left = v.last?.from === cell;
      const enabled = active() && (target || mine(v, cell) && (editable || v.turn === v.seat));
      const desc = piece ? colors[owner(piece)] + ' ' + label(rank) : lake ? 'Lake' : 'Open';
      const type = lake ? 'lake' : rank === HIDDEN ? 'hidden' : piece ? 'own' : 'clear';
      const face = piece ? badge(owner(piece), rank) : lake ?
        '<svg class="sr-wave" viewBox="0 0 32 20" aria-hidden="true"><path d="M2 8q4-4 8 0t8 0t8 0M6 14q4-4 8 0t8 0t8 0"/></svg>' : '';
      const attrs = `class="sr-cell ${chosen ? 'sr-selected' : ''} ${latest ? 'sr-latest' : left ? 'sr-from' : ''}"
        data-tile="${type}" ${target ? 'data-legal' : ''}`;
      if (overview) return `<span ${attrs}>${face}</span>`;
      return `<button ${attrs} data-cell="${cell}" aria-pressed="${chosen}" aria-disabled="${!enabled}" tabindex="${enabled ? 0 : -1}"
        aria-label="${coordinates(cell)} · ${desc}${target ? (piece ? ' · Attack' : ' · Move') : ''}"
        ${enabled && piece && !target ? 'data-drag' : ''}>${face}</button>`;
    }).join('');
    if (lastHtml !== html) {
      const prior = grid.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.cell : null;
      grid.innerHTML = lastHtml = html;
      if (prior) grid.querySelector<HTMLButtonElement>(`[data-cell="${prior}"]`)?.focus({ preventScroll: true });
    }
  }

  function draw() {
    const v = room.view!, seat = v.seat, edit = setup(v), watching = seat === 'watch';
    const deploying = !v.ready.every(Boolean), lost = v.lost.map((line) => line.length);
    const fresh = v.ply !== ply;
    if (fresh || !active()) selected = -1;
    ply = v.ply;
    root.dataset.seat = String(seat);
    root.dataset.phase = v.result ? 'over' : deploying ? 'setup' : 'play';
    root.dataset.ply = String(ply);
    get('[data-team]').textContent = (watching ? 'Watching' : 'You · ' + colors[seat]) +
      (deploying ? '  /  40 posts' : '  /  Move ' + (v.result ? ply : ply + 1));
    const title = v.result ? (v.result.winner === null ? 'Draw' : colors[v.result.winner] + ' wins') :
      edit ? 'Arrange your side' : deploying ? watching ? 'Setting up' : 'Formation locked' :
      seat === v.turn ? 'Your move' : colors[v.turn] + ' to move';
    get('[data-turn]').textContent = title;
    get('[data-rival]').textContent = deploying ?
      watching ? v.ready.filter(Boolean).length + ' of 2 ready' :
      room.peer.name + (v.ready[other(seat)] ? ' is ready' : ' is setting up') :
      `Lost  ·  Red ${lost[0]}  /  Blue ${lost[1]}`;
    let text = edit ? 'Tap two posts or drag to swap. Ready locks your side.' :
      deploying ? 'Red moves first once both sides are ready.' :
      v.last ? `${colors[v.last.side]} moved ${coordinates(v.last.from)} → ${coordinates(v.last.to)}.` :
      'Cross the ridge and find the other flag.';
    if (seat === v.turn && !deploying) text += ' Tap a post to move.';
    if (selected >= 0) {
      const rank = Math.abs(v.board[selected]);
      text = coordinates(selected) + ' · ' + label(rank) + ' · ' + (!edit && !v.legal.some((m) => m.from === selected) && rank <= 10
        ? 'No legal path. Choose another post.' : tip(rank));
    }
    if (v.result) text = v.result.reason === 'flag' ? 'Flag captured.' :
      v.result.winner === null ? 'Neither side can move.' : colors[other(v.result.winner)] + ' has no legal move.';
    get('.sr-instruction').textContent = error || text;
    for (const selector of ['[data-ready]', '[data-shuffle]']) {
      button(selector).hidden = !edit;
      button(selector).disabled = !active();
    }
    button('[data-replay]').hidden = !v.last?.battle;
    button('[data-pair]').hidden = room.connected || watching || !!v.result;
    get('[data-sync]').textContent = room.problem || (!room.connected && !v.result ? 'Waiting for ' + room.peer.name + '…' :
      room.pending ? 'Saving on host…' : watching ? 'Both armies hidden' :
        'Saved · ' + room.peer.name + ' · #' + room.id.slice(0, 5));
    paint(v);
    if (fresh && v.last) {
      if (!overview && v.last.side !== seat) reveal(orient(seat, v.last.to));
      if (v.last.battle) battle(root, v.last);
    }
  }

  function reveal(index: number) {
    port.scrollLeft = (index % 10 + .5) * edge / 10 - port.clientWidth / 2;
    port.scrollTop = (Math.floor(index / 10) + .5) * edge / 10 - port.clientHeight / 2;
  }
  let previous = [0, 0];
  function size() {
    const { clientWidth: w, clientHeight: h } = port;
    const fit = Math.min(w, h);
    if (fit >= 440) overview = false;
    edge = overview ? fit : Math.max(440, fit);
    grid.style.setProperty('--edge', edge + 'px');
    grid.style.marginBlock = Math.max(0, (h - edge) / 2) + 'px';
    focus.hidden = !overview;
    get('.sr-nav').hidden = fit >= 440;
    button('[data-overview]').textContent = overview ? 'Enlarge' : 'Full map';
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-pan]'))
      b.hidden = overview || (['up', 'down'].includes(b.dataset.pan!) ? h : w) >= edge;
    paint(room.view!);
  }
  function toggle() {
    if (!overview) previous = [port.scrollLeft, port.scrollTop];
    overview = !overview;
    size();
    if (!overview) [port.scrollLeft, port.scrollTop] = previous;
  }
  // Showing the pan controls also changes the available map height.
  // Layout writes belong in the next frame, outside observer delivery.
  let frame = 0;
  const resize = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(size);
  });
  resize.observe(port);
  size();
  port.scrollTop = port.scrollHeight;
  button('[data-overview]').onclick = toggle;
  focus.onclick = (e) => {
    const rect = grid.getBoundingClientRect();
    const axis = (offset: number) => Math.min(9, Math.max(0, Math.floor(offset / edge * 10)));
    const index = axis(e.clientX - rect.left) + 10 * axis(e.clientY - rect.top);
    toggle();
    if (e.detail) reveal(index);
  };
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-pan]'))
    b.onclick = () => {
      const dir = b.dataset.pan;
      port.scrollBy(dir === 'left' ? -220 : dir === 'right' ? 220 : 0,
        dir === 'up' ? -220 : dir === 'down' ? 220 : 0);
    };

  function submit(order: Parameters<RidgeRoom['submit']>[0]) {
    selected = -1;
    error = '';
    room.submit(order);
  }
  function choose(cell: number, from = selected) {
    const v = room.view!;
    if (!active() || v.seat === 'watch' || !(setup(v) || v.turn === v.seat)) return;
    error = '';
    if (from === cell) selected = -1;
    else if (from >= 0 && setup(v) && mine(v, cell)) {
      const ranks = Array.from({ length: 40 }, (_, i) => Math.abs(v.board[orient(v.seat, 60 + i)]));
      const a = orient(v.seat, from) - 60, b = orient(v.seat, cell) - 60;
      [ranks[a], ranks[b]] = [ranks[b], ranks[a]];
      return submit({ kind: 'arrange', ranks });
    } else if (legal(v, from, cell)) return submit({ kind: 'move', from, to: cell });
    else if (mine(v, cell)) selected = cell;
    else if (from >= 0) error = setup(v) ? 'Swap within your four rows.' :
      'Choose a highlighted square. Repeated crossings and pursuit can limit your path.';
    draw();
  }
  button('[data-ready]').onclick = () => submit({ kind: 'ready' });
  button('[data-shuffle]').onclick = () => submit({ kind: 'arrange', ranks: shuffled() });
  button('[data-replay]').onclick = () => battle(root, room.view!.last!);
  grid.onclick = (e) => {
    const tile = (e.target as Element).closest<HTMLElement>('[data-cell]');
    if (tile) choose(Number(tile.dataset.cell));
  };
  grid.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const tile = (e.target as Element).closest<HTMLElement>('[data-drag]');
    if (tile) drag = { id: e.pointerId, cell: Number(tile.dataset.cell), x: e.clientX, y: e.clientY };
  };
  function finish() {
    drag?.ghost?.remove();
    drag = undefined;
  }
  port.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const { clientX: x, clientY: y } = e;
    if (!drag.ghost) {
      if (Math.hypot(x - drag.x, y - drag.y) < 6) return;
      port.setPointerCapture(e.pointerId);
      const ghost = drag.ghost = document.createElement('div');
      ghost.className = 'sr-drag';
      ghost.innerHTML = grid.querySelector(`[data-cell="${drag.cell}"]`)!.innerHTML;
      root.append(ghost);
      selected = drag.cell;
      draw();
    }
    drag.ghost.style.transform = `translate(${x - 25}px,${y - 58}px)`;
    const r = port.getBoundingClientRect();
    port.scrollBy(x < r.left + 18 ? -8 : x > r.right - 18 ? 8 : 0, y < r.top + 18 ? -8 : y > r.bottom - 18 ? 8 : 0);
  };
  port.onpointerup = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const from = drag.cell, moved = !!drag.ghost;
    finish();
    if (!moved) return;
    const tile = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-cell]');
    if (tile) choose(Number(tile.dataset.cell), from);
  };
  port.onpointercancel = finish;
  signal.addEventListener('abort', () => {
    resize.disconnect();
    cancelAnimationFrame(frame);
    finish();
  }, { once: true });
  draw();
  return draw;
}
