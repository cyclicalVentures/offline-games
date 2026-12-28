import { versionLabel } from '../../../../pwa/version.js';
import { allows, lobbyHint } from '../../../../lobby/role';
import { CAPTAINS, HULLS, LENGTHS, type Hull, type Length } from '../model';
import { HULL_PATH, UPGRADES } from '../upgrades';
import { art, backButton, escape, flag, hullLines, icon, iconButton, piece, title } from './visuals';

export const version = versionLabel(globalThis.document?.querySelector<HTMLMetaElement>('meta[name="last-light-build"]')?.content ?? 'local');
export interface Setup {
  step: 'cover' | 'table' | 'captain' | 'sound';
  transport: 'wifi' | 'sound';
  mode: 'local' | 'host' | 'crew';
  length: Length;
  count: number;
  campaign: boolean;
  choosing: number;
  names: string[];
  hulls: Hull[];
}
export const newSetup = (): Setup => ({
  step: 'cover',
  transport: 'sound',
  mode: 'local',
  length: 'standard',
  count: 2,
  campaign: false,
  choosing: 0,
  names: [...CAPTAINS],
  hulls: ['gunboat', 'gunboat', 'gunboat', 'gunboat'],
});
const lengthRow = (s: Setup) =>
  `<fieldset class="fl-length"><legend>Game length</legend><div>${(Object.keys(LENGTHS) as Length[]).map((l) => `<button data-action="length" data-id="${l}" aria-pressed="${l === s.length}" ${l === 'standard' ? 'title="Recommended length"' : ''}><strong>${title(l)}${l === 'standard' ? ' <span aria-label="recommended">★</span>' : ''}</strong><span>${LENGTHS[l].target} rubies to win</span><small>~${{short:55,standard:70,long:85}[l]} min</small></button>`).join('')}</div><p>Guns free in round ${LENGTHS[s.length].ceasefire + 1}.</p></fieldset>`;
export function setupScreen(
  s: Setup,
  saved: { resumeHost: boolean; resumeCrew: boolean; resumeLocal: boolean },
  busy: boolean,
  status: string,
) {
  const resume = [
    [saved.resumeLocal, 'resume-local', 'Resume shared game'],
    [saved.resumeHost, 'resume-host', 'Resume as host'],
    [saved.resumeCrew, 'resume-crew', 'Rejoin your game'],
  ].filter(([available]) => available).map(([,action,label]) => `<button class="fl-primary" data-action="${action}">${icon('wheel')} ${label} ${icon('next')}</button>`).join('');
  if (s.step === 'cover')
    return `<main class="fl-cover" style="--cover-image:url('${art.cover}')">
    <div class="fl-cover-illustration"><h1>Last<br>Light</h1></div>
    <div class="fl-cover-bill"><div class="fl-cover-seal" aria-hidden="true">${icon('wheel')}<i></i></div><h2>The Reaches</h2>
      <p>Capture islands. Send bots to mine rubies. Bring them home before a rival takes them.</p>
      <div class="fl-cover-facts">${icon('people')} 2–4 captains <i></i> ${icon('anchor')} Offline play</div>
      ${resume}${status ? `<p class="fl-status" role="status">${escape(status)}</p>` : ''}<button class="${resume ? 'fl-secondary' : 'fl-primary'}" data-action="new-local" data-testid="fleet-local">${icon('hand')} Pass one phone ${icon('next')}</button>
      <button class="fl-secondary" data-action="new-sound" data-testid="fleet-nearby">${icon('radio')} Play over sound ${icon('next')}</button>
      <button class="fl-secondary" data-action="new-wifi">${icon('people')} Play over Wi-Fi ${icon('next')}</button>
      <nav class="fl-cover-nav"><a href="./" class="fl-library-link">${icon('back')} Games</a><button data-action="guide">${icon('book')} How to play</button><button data-action="menu">${icon('menu')} Menu</button></nav>
      <app-update></app-update><small class="fl-version" data-testid="fleet-version">${escape(version)}</small>
    </div></main>`;
  if (s.step === 'sound')
    return `<main class="fl-prep"><div class="fl-prep-art" style="--cover-image:url('${art.cover}')"></div><section class="fl-paper fl-form">
    <div class="fl-form-top">${backButton('setup-back')} ${icon('radio')}</div><h1>${s.transport === 'wifi' ? 'Play over Wi-Fi' : 'Play over sound'}</h1><p>${s.transport === 'wifi' ? 'Connect to the same Wi-Fi or phone hotspot. The host pairs each captain from the Wi-Fi lobby or by QR code.' : 'Put the host where every phone can hear it. Keep this game open on each phone.'}</p>
    ${s.transport === 'wifi' ? `<small data-lobby-hint>${escape(lobbyHint())}</small>` : ''}
    <div class="fl-sound-choices">${resume}<button class="fl-primary" data-action="host-setup" ${s.transport === 'wifi' && !allows(true) ? 'disabled' : ''}>${icon('radio')} Host a game ${icon('next')}</button><button class="fl-secondary" data-action="join-setup" ${s.transport === 'wifi' && !allows(false, 'last-light') ? 'disabled' : ''}>${icon('people')} Join a game ${icon('next')}</button></div>
    ${status ? `<p role="status">${escape(status)}</p>` : ''}${s.transport === 'sound' ? `<a class="fl-text-link" href="./?radio=1">Audio check ${icon('next')}</a>` : ''}</section></main>`;
  if (s.step === 'table')
    return `<main class="fl-prep"><div class="fl-prep-art" style="--cover-image:url('${art.cover}')"></div><section class="fl-paper fl-form">
    <div class="fl-form-top">${backButton('setup-back')} ${icon('wheel')}</div><h1>New game</h1>
    ${s.mode === 'local' ? `<fieldset class="fl-count"><legend>Captains</legend><div>${[2, 3, 4].map((n) => `<button data-action="count" data-id="${n}" aria-pressed="${s.count === n}">${n}</button>`).join('')}</div></fieldset>` : ''}
    ${lengthRow(s)}
    <button class="fl-campaign" data-action="campaign" aria-pressed="${s.campaign}"><span class="fl-tick">${s.campaign ? icon('check') : ''}</span><span>Three-game campaign<small>Change home ports each game. Count your wins.</small></span></button>
    <button class="fl-primary" data-action="choose-captain" data-testid="fleet-choose-captain">Choose your flagship ${icon('next')}</button>
  </section></main>`;
  const slot = s.choosing,
    hull = s.hulls[slot],
    last = s.mode !== 'local' || slot === s.count - 1;
  return `<main class="fl-prep fl-hull-prep"><div class="fl-prep-art" style="--cover-image:url('${art.cover}')"></div><section class="fl-paper fl-form fl-captain-form">
    <div class="fl-form-top">${backButton('setup-back')}<span>${s.mode === 'local' ? `Captain ${slot + 1} of ${s.count}` : s.mode === 'host' ? 'Host' : 'Joining the fleet'}</span></div>
    <h1>Choose your flagship</h1><label class="fl-name">${flag(slot)} <span>Name</span><input data-captain-name value="${escape(s.names[slot])}" maxlength="32" autocomplete="off" aria-label="Name"></label>
    <div class="fl-hull-focus">${piece(hull)}<div>${hull === 'gunboat' ? '<small class="fl-ribbon">Good first ship</small>' : ''}<h2>${title(hull)}</h2><b>${UPGRADES[HULL_PATH[hull]][0][0]}</b><p>${hullLines[hull]}</p></div></div>
    <div class="fl-hulls">${HULLS.map((h) => `<button data-action="pick-hull" data-id="${h}" aria-pressed="${h === hull}">${piece(h)}<b>${title(h)}</b></button>`).join('')}</div>
    ${status ? `<p class="fl-status" role="status">${escape(status)}</p>` : ''}<button class="fl-primary" data-action="captain-next" data-testid="${!last ? 'fleet-captain-next' : s.mode === 'local' ? 'fleet-local-start' : s.mode === 'host' ? 'fleet-host' : 'fleet-join'}" ${busy ? 'disabled' : ''}>${busy ? (s.transport === 'wifi' ? 'Pairing…' : 'Opening microphone…') : !last ? 'Next captain' : s.mode === 'local' ? 'Set sail' : s.mode === 'host' ? 'Host game' : 'Call the host'} ${icon('next')}</button>
  </section></main>`;
}
export function lobbyScreen(
  host: boolean,
  players: readonly { slot: number; name: string; lobbyChoice?: number }[],
  s: Setup,
  busy: boolean,
  status: string,
) {
  return `<main class="fl-prep"><div class="fl-prep-art" style="--cover-image:url('${art.cover}')"></div><section class="fl-paper fl-form">
    <div class="fl-form-top">${backButton('leave-game')}<button class="fl-lobby-connections" data-action="connections">${icon('radio')} Connections</button></div><h1>Fleet muster</h1><p>${s.transport === 'wifi' ? 'Pair each phone on the same local network.' : host ? 'Keep every phone within earshot of yours.' : 'Keep your phone within earshot of the host.'}</p>
    ${s.transport === 'wifi' && host ? '<button class="fl-secondary" data-action="wifi-pair">Pair a phone</button>' : ''}
    <div class="fl-lobby-roster">${players.length ? players.map((p) => `<div>${flag(p.slot)}<strong>${escape(p.name)}</strong><span>${title(HULLS[p.lobbyChoice ?? 0] ?? 'gunboat')}</span></div>`).join('') : '<div>Listening for captains…</div>'}</div>
    <p role="status" class="fl-status">${escape(status || 'Listening…')}</p>
    ${host ? `<button class="fl-primary" data-action="lobby-start" data-testid="fleet-lobby-start" ${players.length < 2 || busy ? 'disabled' : ''}>Start ${title(s.length)} game ${icon('next')}</button>` : `<button class="fl-secondary" data-action="update">${icon('radio')} Request update</button>`}
  </section></main>`;
}
export function handoffScreen(name: string, slot: number, round: number) {
  return `<section class="fl-handoff"><div class="fl-handoff-flag">${flag(slot)}</div><h1>Pass to ${escape(name)}</h1><p>Round ${round}. Your orders are private.</p><button class="fl-primary" data-action="open-orders" data-testid="fleet-handoff-open">${icon('wheel')} Take command</button></section>`;
}
export function waitingScreen(
  status: string,
  locked: readonly number[],
  names: readonly string[],
  host: boolean,
) {
  return `<section class="fl-handoff fl-wait"><div class="fl-handoff-radio">${icon('radio')}</div><h1>Waiting for orders</h1><p role="status">${escape(status || 'Keep the phones together until the host confirms.')}</p><div class="fl-lobby-roster">${names.map((n, i) => `<div>${flag(i)}<strong>${escape(n)}</strong>${locked.includes(i) ? icon('check') : '<span>Waiting</span>'}</div>`).join('')}</div><div class="fl-wait-keys">${host ? '' : '<button class="fl-secondary" data-action="update">Request update</button>'}${host ? '<button class="fl-secondary" data-action="stand-ins">Stand in</button>' : ''}${iconButton('menu', 'menu', 'Menu')}</div></section>`;
}
