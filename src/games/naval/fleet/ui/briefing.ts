import { pairButton } from '../../../../lobby/controls';
import type { WifiView } from '../../../../lobby/state';
import { accounts, holdStrip, ordersLog } from './orders-log';
import { allViewers, isOutpost, LENGTHS, rubyText, type Frame, type FleetEvent } from '../model';
import { viewers } from '../visibility';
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

function standings(game: Game, mask: number, frame?: Frame) {
  const state = game.state;
  const boats = frame?.vessels ?? state.vessels;
  return (frame?.ships ?? state.ships).map(sh => {
    const aboard = boats.reduce((n,v) => {
      const seen = 'viewers' in v ? Number(v.viewers) : viewers(state,v);
      return n + (v.slot === sh.slot && (seen & mask) === mask ? v.rubies : 0);
    },sh.rubies);
    return {...sh, aboard, name:state.ships[sh.slot].name};
  }).sort((a,b) => b.vault-a.vault || a.slot-b.slot);
}
export function scoreBar(game: Game, expanded: boolean, seat: number | null = null, frame?: Frame) {
  const {state} = game, mask = seat === null ? allViewers(state) : 1 << seat;
  const ranks = standings(game,mask,frame);
  const describe = (sh: typeof ranks[number]) => escape(sh.name) + ', ' + sh.vault + ' home, ' + sh.aboard + ' aboard';
  return `<header class="fl-top"><button class="fl-scores" data-action="scores" data-testid="fleet-scores" aria-expanded="${expanded}" aria-label="Scoreboard. ${ranks.map(describe).join('. ')}">${ranks.map(sh => {
    const run = sh.aboard > 0 && sh.vault + sh.aboard >= LENGTHS[state.length].target;
    return `<span class="fl-rank" data-score-slot="${sh.slot}" style="--flag:${colors[sh.slot]}" title="${describe(sh)}">${flag(sh.slot,sh.vault > 0 && sh.vault === ranks[0].vault)}<span>${escape(sh.name)}</span><b>${sh.vault}</b>${sh.aboard ? '<small class="fl-afloat">+'+sh.aboard+'</small>' : ''}${run ? icon('ruby','fl-winning-run') : ''}</span>`;
  }).join('')}</button>${iconButton('menu','menu','Menu')}</header>`;
}
export function scoreDrop(game: Game, mask: number, events: FleetEvent[], frame?: Frame) {
  const rows = game.ships.map(sh => ({name:sh.name,mined:0,taken:0,lost:0,spent:0}));
  for (const e of events) {
    if (e.slot === undefined || (e.viewers & mask) !== mask) continue;
    const a = rows[e.slot], amount = e.amount ?? 0;
    if (e.kind === 'mine') a.mined += amount;
    a.spent += e.rubyCost ?? 0;
    const victim = e.kind === 'take' || e.kind === 'raid' ? e.target :
      e.kind === 'capture' || e.kind === 'lamp' ? e.previousOwner : null;
    if (victim != null && victim !== e.slot) { a.taken += amount; rows[victim].lost += amount; }
  }
  const target = LENGTHS[game.state.length].target;
  return `<div class="fl-score-drop"><table><caption>Race to ${target} rubies</caption><thead><tr><th>Captain</th><th>Home</th><th>Aboard in sight</th><th>Needed at home</th></tr></thead><tbody>${standings(game,mask,frame).map(sh=>`<tr><th>${flag(sh.slot)}${escape(sh.name)}</th><td>${sh.vault}</td><td>${sh.aboard}</td><td>${Math.max(0,target-sh.vault)}</td></tr>`).join('')}</tbody></table><details><summary>Ruby ledger</summary><table><thead><tr><th>Captain</th><th>Mined</th><th>Taken</th><th>Lost</th><th>Spent</th></tr></thead><tbody>${rows.map((r,i) => `<tr><th>${flag(i)}${escape(r.name)}</th><td>${r.mined}</td><td>${r.taken}</td><td>${r.lost}</td><td>${r.spent}</td></tr>`).join('')}</tbody></table><small>Counts what you could see.</small></details><button data-action="scores">Close scoreboard</button></div>`;
}
export function statusBar(v: Play) {
  const {state} = v;
  return `<div class="fl-statusbar fl-logbar"><b class="fl-round-number">Round ${state.round}</b>${holdStrip(v)}<b class="fl-win-target">${icon('ruby')} ${state.ships[v.slot].vault}/${LENGTHS[state.length].target} home</b></div>`;
}
export type Overlay = 'menu' | 'guide' | 'battle' | 'leave' | 'stand-ins' | 'connections' | 'orders' | 'accounts' | null;
export function overlay(
  view: Overlay,
  options: {
    game: Game;
    guidePage: number;
    play: Play | null;
    connections: PeerConnection[];
    wifi?: WifiView;
    setup: Pick<Setup, 'length' | 'campaign' | 'transport'>;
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
    body = `<nav class="fl-menu-rows">${kind === 'host' || kind === 'crew' ? '<button data-action="connections">' + icon('radio') + ' Connections ' + icon('next') + '</button>' : ''}<button data-action="guide">${icon('book')} How to play ${icon('next')}</button>${live ? `<button data-action="battle-report">${icon('book')} Battle report ${icon('next')}</button>` : ''}
      <button data-action="mute" aria-pressed="${options.muted}">${icon(options.muted ? 'mute' : 'sound')} Sound ${options.muted ? 'off' : 'on'}</button>
      ${kind === 'host' && live ? '<button data-action="stand-ins">Stand in</button>' : ''}${kind === 'crew' && live ? '<button data-action="update">Request update</button>' : ''}
      ${kind === 'setup' ? '<button data-action="share-update">Updates</button>' : ''}<a href="./?radio=1">${icon('radio')} Audio check ${icon('next')}</a>${live || kind !== 'setup' ? '<button data-action="leave-game">Leave game</button>' : ''}</nav><app-update></app-update><small class="fl-version" data-testid="fleet-version">${escape(version)}</small>`;
  }
  if (view === 'connections') {
    heading = 'Connections';
    const host = kind === 'host';
    body = `<ul class="fl-contacts" data-connections="${kind}">${connectionRows(options.connections, host, options.wifi)}</ul><p class="fl-contact-note">${options.setup.transport === 'wifi' ? 'Direct connection over local Wi-Fi.' : host ? 'Each row shows what your phone heard from that captain.' : 'Your phone talks directly to the host.'} Delivery counts cover the last eight sends that needed a reply.</p>${options.setup.transport === 'wifi' ? pairButton('last-light', options.wifi) : ''}`;
  }
  if (view === 'battle') {
    heading = 'Battle report';
    const r = game.reports.at(-1),
      mask = options.shared || seat === null ? (1 << s.ships.length) - 1 : 1 << (seat ?? 0);
    const records = r?.events.filter((e) => (e.viewers & mask) === mask) ?? [];
    body = r
      ? `<p>Round ${r.round}</p><ol class="fl-report-lines">${records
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
    max = history.reduce((high, vaults) => Math.max(high, ...vaults), 1),
    rows = s.ships;
  return `<figure class="fl-score-chart"><figcaption>Rubies home by round</figcaption><svg role="img" viewBox="0 0 420 118" aria-label="${escape(rows.map((sh) => sh.name + ' finishes with ' + sh.vault).join(', '))}"><path d="M28 5v90h382" stroke="#8d8465" fill="none"/><text x="23" y="14" text-anchor="end">${max}</text><text x="23" y="95" text-anchor="end">0</text><text x="28" y="112">Start</text><text x="408" y="112" text-anchor="end">R${history.length-1}</text>${rows.map((sh) => `<polyline points="${history.map((p, i) => `${28 + (i * 378) / Math.max(1, history.length - 1)},${95 - (81 * p[sh.slot]) / max}`).join(' ')}" stroke="${colors[sh.slot]}" fill="none" stroke-width="3" stroke-linejoin="round"/>`).join('')}</svg></figure>`;
};
export function results(game: Game, page: number) {
  const s = game.state,
    ranks = game.standings(),
    winners = game.winners(),
    won = winners.map((i) => s.ships[i].name).join(' & ');
  const earlier = s.history[Math.max(0, s.history.length - 4)],
    rankAt = (slot: number, points: number[]) => 1 + points.filter((x) => x > points[slot]).length;
  const scores = s.ships.map((sh) => sh.vault);
  const awards: [string, (i: number) => number][] = [
    ['Admiral', (i) => Number(winners.includes(i))],
    ['Privateer', (i) => s.ships[i].account.taken],
    ['Quartermaster', (i) => s.ships[i].account.delivered],
    ['Sharpshooter', (i) => s.ships[i].hits],
    ['Harbor master', (i) => s.places.filter((p) => p.owner === i && isOutpost(p)).length],
    ['Silent service', (i) => s.ships[i].subHits],
    ['Comeback', (i) => rankAt(i, earlier) - rankAt(i, scores)],
    ['Iron hull', (i) => s.ships[i].received],
  ];
  return `<main class="fl-results fl-paper"><div class="fl-result-top">${icon('trophy')}<h1>${s.campaign ? 'Campaign complete' : 'Home port'}</h1>${iconButton('menu', 'menu', 'Menu')}</div>
    ${
      page === 0
        ? `<h2>${escape(won)} ${winners.length === 1 ? 'wins' : 'share the win'}</h2><div class="fl-finishing">${ranks.map((id, i) => `<div>${piece(s.ships[id].hull)}<span>${i + 1}</span>${flag(id)}<b>${escape(s.ships[id].name)}</b>${s.campaign ? game.campaignRecord(id).wins + ' wins · ' + rubyText(game.campaignRecord(id).delivered) + ' brought home' : resource('rubies', s.ships[id].vault) + ' home'}</div>`).join('')}</div>`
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
    <div class="fl-result-nav"><button data-action="result-prev" ${page === 0 ? 'disabled' : ''}>${icon('back')} Back</button>${page < 2 ? `<button data-action="result-next">${page === 0 ? 'Awards' : 'Rubies home by round'} ${icon('next')}</button>` : ''}<button class="fl-primary" data-action="rematch">Rematch</button></div></main>`;
}
