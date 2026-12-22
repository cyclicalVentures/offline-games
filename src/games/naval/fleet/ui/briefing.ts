import { accounts, holdStrip, ordersLog } from './orders-log';
import { isOutpost, LENGTHS, type Report } from '../model';
import { currentCard } from '../cards';
import {
  colors,
  escape,
  flag,
  icon,
  iconButton,
  piece,
  resource,
} from './visuals';
import { pager } from './panels';
import type { PeerConnection } from '../../../../play/room';
import { connectionRows } from './connections';
import { guide } from './guide';
import { type Setup, version } from './setup';
import type { Game, Play } from './view';

export function scoreBar(game: Game, expanded: boolean, points?: number[], voyage = game.state.voyage) {
  const ships = game.state.ships,
    prev = game.state.previous.slice(0, voyage - 1),
    scores = points
      ? points.map((v, i) => v + prev.reduce((sum, p) => sum + p[i], 0))
      : ships.map((sh) => game.score(sh.slot));
  const ranks = [...ships].sort((a, b) => scores[b.slot] - scores[a.slot] || a.slot - b.slot);
  return `<header class="fl-top"><button class="fl-scores" data-action="scores" data-testid="fleet-scores" aria-expanded="${expanded}" aria-label="Scoreboard, ${ranks.map((sh) => escape(sh.name) + ' ' + scores[sh.slot]).join(', ')}">${ranks.map((sh, index) => `<span class="fl-rank" data-score-slot="${sh.slot}" style="--flag:${colors[sh.slot]}">${flag(sh.slot, index === 0)}<span>${escape(sh.name)}</span><b>${scores[sh.slot]}</b></span>`).join('')}</button>${iconButton('menu', 'menu', 'Menu')}</header>`;
}
export function scoreDrop(game: Game, report?: Report) {
  const previous = game.state.history.at(-2) ?? [];
  return `<div class="fl-score-drop"><table><caption>Scoreboard</caption><thead><tr><th>Captain</th><th>Cards</th><th>Regions</th><th>Last round</th><th>Points</th></tr></thead><tbody>${game
    .standings()
    .map((i) => {
      const s = game.state.ships[i];
      return `<tr><th>${flag(i)}${escape(s.name)}</th><td>${s.cards}</td><td>${s.regions}</td><td>+${report ? report.regionPoints[i] + (report.scored.includes(i) ? (report.card?.points ?? 0) : 0) : s.points - (previous[i] ?? 0)}</td><td>${game.score(i)}</td></tr>`;
    })
    .join('')}</tbody></table><button data-action="scores">Close scoreboard</button></div>`;
}
export function statusBar(v: Play) {
  const { state } = v, c = v.game.card();
  return `<div class="fl-statusbar fl-logbar"><button class="fl-round-card" data-action="card"><small>Round ${state.round}/${LENGTHS[state.length].rounds}</small><b>${c ? escape(c.name) : 'Ceasefire'} ${icon('next')}</b></button>${holdStrip(v)}</div>`;
}
export type Overlay = 'menu' | 'guide' | 'card' | 'battle' | 'leave' | 'stand-ins' | 'connections' | 'orders' | 'accounts' | null;
export function overlay(
  view: Overlay,
  options: {
    game: Game;
    guidePage: number;
    play: Play | null;
    connections: PeerConnection[];
    setup: Pick<Setup, 'length' | 'campaign'>;
    roundPage: number;
    muted: boolean;
    kind: string;
    seat: number | null;
    locked: number[];
    confirmSlot: number | null;
    saveError: string;
    shared: boolean;
  },
) {
  if (!view) return '';
  const { game, kind, locked, seat, confirmSlot } = options,
    s = game.state,
    live = s.ships.length > 0;
  let body = '',
    heading = '';
  if (options.play && !options.play.replay && view === 'orders') {
    heading = 'Your orders';
    body = ordersLog(options.play);
  }
  if (options.play && !options.play.replay && view === 'accounts') {
    heading = 'Bots and income';
    body = accounts(options.play);
  }
  if (view === 'guide') {
    heading = 'How to play';
    body = guide(options.guidePage, live ? s : options.setup);
  }
  if (view === 'menu') {
    heading = 'Menu';
    body = `<nav class="fl-menu-rows">${kind === 'host' || kind === 'crew' ? '<button data-action="connections">' + icon('radio') + ' Connections ' + icon('next') + '</button>' : ''}<button data-action="guide">${icon('book')} How to play ${icon('next')}</button>${live ? `<button data-action="battle-report">${icon('cards')} Battle report ${icon('next')}</button>` : ''}
      <button data-action="mute" aria-pressed="${options.muted}">${icon(options.muted ? 'mute' : 'sound')} Sound ${options.muted ? 'off' : 'on'}</button>
      ${kind === 'host' && live ? '<button data-action="stand-ins">Stand in</button>' : ''}${kind === 'crew' && live ? '<button data-action="update">Request update</button>' : ''}
      <a href="./?radio=1">${icon('radio')} Audio check ${icon('next')}</a>${live || kind !== 'setup' ? '<button data-action="leave-game">Leave game</button>' : ''}</nav><app-update></app-update><small class="fl-version" data-testid="fleet-version">Build ${escape(version)}</small>`;
  }
  if (view === 'connections') {
    heading = 'Connections';
    const host = kind === 'host';
    body = `<ul class="fl-contacts" data-connections="${kind}">${connectionRows(options.connections, host)}</ul><p class="fl-contact-note">${host ? 'Each row shows what your phone heard from that captain.' : 'Your phone talks directly to the host.'} Delivery counts cover the last eight sends that needed a reply.</p>`;
  }
  if (view === 'card') {
    heading = 'Round cards';
    const cease = LENGTHS[s.length].ceasefire,
      now = game.card(),
      next = game.card(1) ?? (s.round <= cease ? currentCard(s, cease + 1 - s.round) : null);
    body = `<div class="fl-card-brief"><small>Round ${s.round}</small><h3>${now ? escape(now.name) : 'Ceasefire'} ${now ? resource('points', now.points) : ''}</h3><p>${now ? escape(now.text) : `Claim neutral outposts. Guns free in round ${cease + 1}.`}</p></div>${next ? `<div class="fl-card-brief"><small>Up next · Round ${Math.max(cease + 1, s.round + 1)}</small><h3>${escape(next.name)} ${resource('points', next.points)}</h3><p>${escape(next.text)}</p></div>` : ''}`;
  }
  if (view === 'battle') {
    heading = 'Battle report';
    const r = game.reports.at(-1),
      mask = options.shared || seat === null ? (1 << s.ships.length) - 1 : 1 << (seat ?? 0);
    const records = r?.events.filter((e) => (e.viewers & mask) === mask) ?? [];
    body = r
      ? `<p>Round ${r.round} · ${r.card ? escape(r.card.name) : 'Ceasefire'}</p><ol class="fl-report-lines">${records
          .slice(options.roundPage * 4, options.roundPage * 4 + 4)
          .map((e) => `<li>${escape(e.text)}</li>`)
          .join(
            '',
          )}</ol><div class="fl-battle-nav"><button data-action="watch-replay">${icon('fast')} Replay round</button>${pager(options.roundPage, records.length, 4)}</div>`
      : '<p>Your first battle report comes after round 1.</p>';
  }
  if (view === 'leave') {
    heading = 'Leave this game?';
    body = live
      ? `<p>You can pick up here on this phone. ${kind === 'host' ? 'The other captains will need you to reopen the game.' : kind === 'crew' ? 'Rejoin when your host is back at the table.' : 'Pass the phone to the next captain when you return.'}</p>${options.saveError ? '<p role="alert">' + escape(options.saveError) + '</p>' : ''}<div class="fl-dialog-actions"><button class="fl-primary" data-action="park-game">Save and leave</button><button data-action="confirm-leave">Discard my save</button></div>`
      : '<p>Your phone will leave this table.</p><div class="fl-dialog-actions"><button data-action="close-sheet">Stay here</button><button class="fl-primary" data-action="park-game">Leave table</button></div>';
  }
  if (view === 'stand-ins') {
    heading = 'Stand in';
    body =
      confirmSlot !== null
        ? `<p>Order ${escape(s.ships[confirmSlot].name)}’s fleet to hold position this round?</p><div class="fl-dialog-actions"><button data-action="stand-ins">Back</button><button data-action="confirm-hold" data-id="${confirmSlot}">Hold position</button></div>`
        : `<p>If everyone agrees, choose the absent captain. Their fleet will hold position this round.</p><div class="fl-menu-rows">${
            s.ships
              .filter((sh) => sh.slot !== seat && !locked.includes(sh.slot))
              .map(
                (sh) =>
                  `<button data-action="stand-in" data-id="${sh.slot}">${flag(sh.slot)}${escape(sh.name)}</button>`,
              )
              .join('') || 'Every fleet is ready.'
          }</div>`;
  }
  return `<div class="fl-scrim" data-action="dismiss"><section class="fl-sheet fl-paper fl-sheet-${view}" role="dialog" aria-modal="true" aria-labelledby="fl-dialog-title"><header><h2 id="fl-dialog-title">${heading}</h2>${iconButton('close-sheet', 'close', 'Close')}</header>${body}</section></div>`;
}
const roundChart = (g: Game) => {
  const s = g.state,
    history = s.history,
    max = Math.max(1, ...history.flat()),
    rows = s.ships;
  return `<figure class="fl-score-chart"><figcaption>Points by round</figcaption><svg role="img" viewBox="0 0 420 118" aria-label="${escape(rows.map((sh) => sh.name + ' finishes with ' + sh.points).join(', '))}"><path d="M28 5v90h382" stroke="#8d8465" fill="none"/><text x="23" y="14" text-anchor="end">${max}</text><text x="23" y="95" text-anchor="end">0</text><text x="28" y="112">R1</text><text x="408" y="112" text-anchor="end">R${LENGTHS[s.length].rounds}</text>${rows.map((sh) => `<polyline points="${history.map((p, i) => `${28 + (i * 378) / Math.max(1, history.length - 1)},${95 - (81 * p[sh.slot]) / max}`).join(' ')}" stroke="${colors[sh.slot]}" fill="none" stroke-width="3" stroke-linejoin="round"/>`).join('')}</svg></figure>`;
};
export function results(game: Game, page: number) {
  const s = game.state,
    ranks = game.standings(),
    winners = game.winners(),
    won = winners.map((i) => s.ships[i].name).join(' & ');
  const earlier = s.history[Math.max(0, s.history.length - 4)],
    rankAt = (slot: number, points: number[]) => 1 + points.filter((x) => x > points[slot]).length;
  const scores = s.ships.map((sh) => sh.points);
  const awards: [string, (i: number) => number][] = [
    ['Admiral', (i) => game.score(i)],
    ['Sharpshooter', (i) => s.ships[i].hits],
    ['Harbor master', (i) => s.places.filter((p) => p.owner === i && isOutpost(p)).length],
    ['Silent service', (i) => s.ships[i].subHits],
    ['Comeback', (i) => rankAt(i, earlier) - rankAt(i, scores)],
    ['Iron hull', (i) => s.ships[i].received],
  ];
  return `<main class="fl-results fl-paper"><div class="fl-result-top">${icon('trophy')}<h1>${s.campaign ? 'Campaign complete' : 'Home port'}</h1>${iconButton('menu', 'menu', 'Menu')}</div>
    ${
      page === 0
        ? `<h2>${escape(won)} ${winners.length === 1 ? 'wins' : 'share the win'}</h2><div class="fl-finishing">${ranks.map((id, i) => `<div>${piece(s.ships[id].hull)}<span>${i + 1}</span>${flag(id)}<b>${escape(s.ships[id].name)}</b>${resource('points', game.score(id))}</div>`).join('')}</div>`
        : page === 1
          ? `<h2>Awards</h2><dl class="fl-awards">${awards
              .map(([name, f]) => {
                const n = Math.max(...ranks.map(f));
                return `<div><dt>${name}</dt><dd>${
                  n || name === 'Admiral'
                    ? ranks
                        .filter((i) => f(i) === n)
                        .map((i) => flag(i) + escape(s.ships[i].name))
                        .join(' & ')
                    : '—'
                }</dd></div>`;
              })
              .join('')}</dl>`
          : `<h2>Round by round</h2>${roundChart(game)}<div class="fl-chart-legend">${ranks.map((i) => flag(i) + escape(s.ships[i].name)).join(' ')}</div>`
    }
    <div class="fl-result-nav"><button data-action="result-prev" ${page === 0 ? 'disabled' : ''}>${icon('back')} Back</button>${page < 2 ? `<button data-action="result-next">${page === 0 ? 'Awards' : 'Points by round'} ${icon('next')}</button>` : ''}<button class="fl-primary" data-action="rematch">Rematch</button></div></main>`;
}
