import { TICK_RATE, type BeltSession, type SaveSlot } from '../shared';
import { clock, esc, icon } from './icons';
import { displayTime, words } from './presentation';

// A navigation hint, never authority to occupy a seat. Only an active network
// game can set it. A page unload leaves it intact, an explicit departure does not.
const key = 'belt-foundry.interrupted';
export function interrupted() {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function trackSeat(session: Pick<BeltSession, 'mode' | 'match' | 'phase'>, leaving = false) {
  if (session.mode === 'solo' || !session.match) return;
  try {
    if (!leaving && session.phase === 'playing') localStorage.setItem(key, session.match);
    else if (interrupted() === session.match) localStorage.removeItem(key);
  } catch { /* The saved matches list works without this hint. */ }
}

function game(s: SaveSlot) {
  const mode = s.game === 'colony' ? 'Colony' : s.game === 'warp' ? 'Warp' : '';
  return [mode, s.practice ? 'practice' : ''].filter(Boolean).join(' ');
}

function seat(s: SaveSlot) {
  if (s.mode === 'solo' || s.seat === undefined) return words(s.mode);
  return words(s.mode) + ' · Seat ' + (s.seat + 1);
}

export function saveRow(s: SaveSlot) {
  const done = s.phase === 'over';
  const status = done ? 'View result' : s.mode === 'guest' ? 'Rejoin' : 'Resume';
  const saved = s.practice ? 'Practice' : s.game === 'colony' && s.ends !== undefined && !done
    ? clock(Math.ceil(Math.max(0, s.ends - s.tick) / TICK_RATE)) + ' left'
    : displayTime(s.tick) + ' played';
  const timing = s.mode === 'guest' && !done ? 'Last seen · ' + saved : saved;
  return `<span>${esc(s.title)}<br><small>${esc([game(s), seat(s)].filter(Boolean).join(' · '))}</small>
    <br><small>${esc(s.names.join(' · '))}</small></span>
    <span>${s.problem ? '' : status}<br><small>${esc(s.problem || s.note || timing)}</small>
    <br><small>${esc(new Date(s.updated).toLocaleString())}</small></span>`;
}

export function rejoinCard(s: SaveSlot) {
  const guest = s.mode === 'guest';
  const who = guest ? 'Rejoin ' + (s.names[0] || 'host') : 'Resume hosting';
  const here = s.seat === undefined ? '' : s.names[s.seat];
  return `<button class="rejoin hot" data-do="rejoin">
    <strong>${icon('play')}${esc(who)}</strong>
    <span>${esc([game(s), s.title].filter(Boolean).join(' · '))}</span>
    <span>${esc([here, seat(s)].filter(Boolean).join(' · '))}</span>
    <small>${guest ? 'Seat saved · Check connection' : 'Saved · Wait for players'}</small></button>`;
}
