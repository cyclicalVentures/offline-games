import { isOutpost, LENGTHS, type Card, type Report } from '../model';
import { currentCard } from '../cards';
import {
  art,
  colors,
  escape,
  flag,
  icon,
  iconButton,
  piece,
  resource,
  type Icon,
  type Piece,
} from './visuals';
import { pager } from './panels';
import { version } from './setup';
import type { Game, Play } from './view';

const rules: { heading: string; copy: string; piece?: Piece; site?: number; icon?: Icon }[] = [
  {
    heading: 'Ceasefire, then the cards',
    copy: 'Claim neutral outposts during the ceasefire. Nobody can fire or take a rival’s outpost. Then the cards begin. Win the round’s card to score. Captains who tie each get the points.',
    site: 3,
  },
  {
    heading: 'Set a course',
    copy: 'Hold position, sail one leg, or go full speed for two. One leg burns your weight in energy. Full speed costs three times your weight.',
    piece: 'cutter',
  },
  {
    heading: 'Turn order',
    copy: 'Hold position with four bots aboard and you act 1st. Each leg you sail and each empty station costs you a turn. Shots always land before captures.',
    piece: 'bot',
  },
  {
    heading: 'Capture',
    copy: 'Use your crane to capture an outpost for 10 energy. Each defending bot holds you off one turn. At the lighthouse your crane lights the lamp.',
    site: 3,
  },
  {
    heading: 'Fire',
    copy: 'Fire at a rival you can see in the same place. Guns cost 10 titanium a shot. Torpedoes cost 20 titanium. The laser uses 20 energy. A hit disables a flagship system or sinks a vessel. Working guns can return fire.',
    piece: 'patrol',
  },
  {
    heading: 'Salvage and repairs',
    copy: 'Disable a system or sink a vessel to salvage its repair bill in titanium. Pay your own bill to sail with repairs done, or let the crew fix it for free. Sunk vessels return to port.',
    piece: 'tug',
  },
  {
    heading: 'Bots ashore',
    copy: 'Bots at your scrapyards make titanium. Bots at power stations make energy. Your flagship’s generator adds 20 energy every round.',
    site: 2,
  },
  {
    heading: 'Build every round',
    copy: 'Your home port can build one bot or vessel each round. Your flagship can fit one upgrade if it finishes the round at a place you own.',
    site: 0,
  },
  {
    heading: 'Rubies',
    copy: 'ROVs mine a ruby each round on a reef. After the ceasefire, 2 rubies wait at the lighthouse. Level 3 upgrades, submarines and the New lens card need rubies.',
    piece: 'rov',
  },
  {
    heading: 'Hold a whole region',
    copy: 'Hold every outpost in a region outside your home bay to score 10 points at the end of each round. The captain with the most points wins.',
    site: 1,
  },
];
export const guideCount = rules.length + 1;
const guide = (n: number) => {
  const r = rules[n] ?? {
    heading: 'Your opening orders',
    copy: 'Sail to your bay’s power station and capture it. Send your landing craft to capture your second scrapyard. Tap your home port and build a bot.',
    piece: 'landing' as const,
  };
  return `<div class="fl-guide-plate">${r.piece ? piece(r.piece) : `<span class="fl-guide-site" style="background-image:url('${art.sites}');background-position:${(r.site! % 2) * 100}% ${Math.floor(r.site! / 2) * 100}%"></span>`}</div><small class="fl-guide-index">${n < 10 ? 'Rule ' + (n + 1) + ' of 10' : 'Opening tip'}</small><h3>${r.heading}</h3><p>${r.copy}</p><div class="fl-guide-controls">${iconButton('guide-prev', 'back', 'Previous rule', n ? '' : 'disabled')}<button class="fl-secondary" data-action="${n === 10 ? 'close-sheet' : 'guide-next'}">${n === 10 ? 'Back to the game' : n === 9 ? 'Opening tip' : 'Next rule'} ${icon('next')}</button></div>`;
};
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
const cardName = (c: Card | null, soon: number) =>
  c
    ? `${escape(c.name)} ${resource('points', c.points)}`
    : `Ceasefire <span class="fl-card-soon">· Guns free R${soon}</span>`;
export function statusBar(v: Play) {
  const { state, slot } = v,
    sh = state.ships[slot],
    c = v.game.card(),
    soon = LENGTHS[state.length].ceasefire + 1;
  return `<div class="fl-statusbar"><span class="fl-round" aria-label="Round ${state.round} of ${LENGTHS[state.length].rounds}">R${state.round}<em>/${LENGTHS[state.length].rounds}</em></span>${resource('titanium', sh.titanium)}${resource('energy', sh.energy)}${resource('rubies', sh.rubies)}<button data-action="card">${icon('cards')}${cardName(c, soon)}${icon('next')}</button></div>`;
}
export type Overlay = 'menu' | 'guide' | 'card' | 'battle' | 'leave' | 'stand-ins' | null;
export function overlay(
  view: Overlay,
  options: {
    game: Game;
    guidePage: number;
    roundPage: number;
    muted: boolean;
    kind: string;
    seat: number | null;
    locked: number[];
    confirmSlot: number | null;
    shared: boolean;
  },
) {
  if (!view) return '';
  const { game, kind, locked, seat, confirmSlot } = options,
    s = game.state,
    live = s.ships.length > 0;
  let body = '',
    heading = '';
  if (view === 'guide') {
    heading = 'How to play';
    body = guide(options.guidePage);
  }
  if (view === 'menu') {
    heading = 'Menu';
    body = `<nav class="fl-menu-rows"><button data-action="guide">${icon('book')} How to play ${icon('next')}</button>${live ? `<button data-action="battle-report">${icon('cards')} Battle report ${icon('next')}</button>` : ''}
      <button data-action="mute" aria-pressed="${options.muted}">${icon(options.muted ? 'mute' : 'sound')} Sound ${options.muted ? 'off' : 'on'}</button>
      ${kind === 'host' && live ? '<button data-action="stand-ins">Stand in</button>' : ''}${kind === 'crew' && live ? '<button data-action="update">Request update</button>' : ''}
      <a href="./?classic=1">${icon('wheel')} Earlier rules ${icon('next')}</a><a href="./?radio=1">${icon('radio')} Audio check ${icon('next')}</a>${live || kind !== 'setup' ? '<button data-action="leave-game">Leave game</button>' : ''}</nav><small class="fl-version" data-testid="fleet-version">Build ${escape(version)}</small>`;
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
    body = `<p>${live ? 'Starting a new game clears the save on this phone.' : 'Your phone will leave this table.'}</p><div class="fl-dialog-actions"><button data-action="close-sheet">Keep playing</button><button class="fl-primary" data-action="confirm-leave">Leave game</button></div>`;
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
