import { pairButton } from '../../../lobby/controls';
import type { BeltSession, Presence, Seat, View } from '../shared';
import { button, esc, tool } from './icons';

const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
const states: Record<Presence, string> = {
  here: 'Here',
  away: 'In another app',
  joining: 'Connecting…',
  gone: 'Not connected',
};

/** Everybody at the table with where their phone is. */
export const roster = (session: BeltSession) =>
  session.lobby.seats
    .map(
      (s) =>
        `<div class="row seat"><span class="cut">${esc(s.name)}${s.you ? ' · You' : ''}</span><small class="${s.presence}">${states[s.presence]}</small></div>`,
    )
    .join('');

export interface Hold {
  title: string;
  text: string;
  /** This player can go on, or has to agree to it. */
  resume: boolean;
  /** Only a new pairing helps. */
  pair: boolean;
  count: number | null;
}
/** Why the match stands still and what helps, in words for this player. */
export function holdOf(session: BeltSession, view: View): Hold | null {
  const { pause, mode, lobby, link } = session;
  if (!pause) return null;
  const me = view.seat;
  const nameOf = (seat: Seat) => view.corps[seat]?.name ?? 'Host';
  const others = pause.waitingFor.filter((s) => s !== me);
  const who = list(others.map(nameOf));
  const mine = pause.waitingFor.includes(me);
  const hold: Hold = { title: 'Paused', text: '', resume: false, pair: false, count: null };
  if (pause.resumesIn !== null)
    return { ...hold, title: 'Get ready', count: Math.max(1, Math.ceil(pause.resumesIn / 1000)) };
  if ((pause.reason === 'disconnected' || pause.reason === 'away') && mine && !others.length)
    return { ...hold, title: 'Catching up…' };
  switch (pause.reason) {
    case 'saveFailed':
      return {
        ...hold,
        title: 'Cannot save the match',
        text:
          mode === 'guest'
            ? `${nameOf(0)}’s phone has no space left. The match waits.`
            : 'This phone has no space left. Free some up and the match goes on.',
      };
    case 'away':
      return {
        ...hold,
        title: `${who} ${others.length > 1 ? 'are' : 'is'} in another app`,
        text: 'The match waits and goes on by itself.',
      };
    case 'disconnected': {
      const gone = lobby.seats.filter((s) => others.includes(s.seat) && s.presence === 'gone');
      const lost = mode === 'guest' ? link.state === 'lost' || link.state === 'unpaired' : gone.length > 0;
      if (!lost && mode === 'guest' && others.includes(0))
        return { ...hold, title: `Reconnecting to ${who}…`, text: 'Waiting for the latest match update.' };
      return {
        ...hold,
        title: lost ? `${who} ${others.length > 1 ? 'are' : 'is'} not connected` : `Reconnecting to ${who}…`,
        text: link.problem || 'The match waits. Nothing is lost.',
        pair: lost,
      };
    }
    case 'host':
      return mine && mode !== 'guest'
        ? { ...hold, text: mode === 'solo' ? '' : 'Everyone waits for you.', resume: true }
        : { ...hold, title: `${nameOf(0)} paused the match`, text: `It goes on when ${nameOf(0)} is ready.` };
    default:
      return {
        ...hold,
        title: pause.reason === 'restored' && mode !== 'solo' ? 'Welcome back' : 'Paused',
        text:
          mode === 'solo'
            ? ''
            : mine
              ? 'It goes on when everyone taps Resume.'
              : `Waiting for ${who} to tap Resume.`,
        resume: mine,
      };
  }
}
export function holdCard(session: BeltSession, view: View, slim: boolean) {
  const hold = holdOf(session, view);
  if (!hold) return '';
  const actions =
    (hold.resume ? button('resume', 'Resume', 'play', 'go') : '') +
    (hold.pair ? pairButton('belt-foundry', { again: true }) : '');
  return `<section class="hold${slim ? ' slim' : ''}" role="status" aria-label="${esc(hold.title)}">
    <header><h2>${esc(hold.title)}</h2>${slim ? '' : tool('hide', 'Look at the map', 'close', 'plain')}</header>
    ${hold.count ? `<b class="count">${hold.count}</b>` : ''}
    ${hold.text && !slim ? `<p>${esc(hold.text)}</p>` : ''}
    ${session.mode === 'solo' || slim || hold.count ? '' : roster(session)}
    ${actions ? `<div class="actions">${actions}</div>` : ''}</section>`;
}
