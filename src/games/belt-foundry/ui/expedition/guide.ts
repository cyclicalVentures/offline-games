import { CREDIT, TICK_RATE, type View } from '../../shared';
import { button, clock, esc, fmt } from '../icons';
import type { SheetData } from '../widgets';

export function timeLeft(v: View) {
  return Math.ceil(Math.max(0, v.colony!.clock.ends - v.tick) / TICK_RATE);
}

/** Use the displayed seconds, including after a host extension or a restore. */
export function deadline(v: View) {
  const left = timeLeft(v);
  const tone = left <= 60 ? 'danger' : left <= 600 ? 'warn' : 'plain';
  return button('race', clock(left), 'clock', tone + ' deadline');
}

/** Same cash ties as the finish, with seat order for a stable display.
 * A concession drops a company out of contention even if it has more cash. */
function leaderboard(v: View) {
  const scores = v.colony!.scores;
  if (!scores) return `<b>${fmt(v.me.cash / CREDIT)} cr cash</b>`;
  const seats = Object.keys(v.corps).map(Number).sort((a, b) =>
    +v.corps[a].conceded - +v.corps[b].conceded || scores[b] - scores[a] || a - b);
  let rank = 1;
  const rows = seats.map((seat, i) => {
    const { name, human, conceded } = v.corps[seat];
    if (i && scores[seat] !== scores[seats[i - 1]]) rank = i + 1;
    const own = seat === v.seat;
    return `<li data-key="seat-${seat}"${own ? ' class="mine"' : ''}>
      <span>${conceded ? '–' : rank}</span><span>${esc(name)}</span>
      <small>${conceded ? 'Conceded' : own ? 'You' : human ? '' : 'AI'}</small><b>${fmt(scores[seat] / CREDIT)} cr</b></li>`;
  });
  return `<ol class="cash-board" aria-label="Cash leaderboard">${rows.join('')}</ol>`;
}

export function guide(v: View): SheetData {
  const { minutes, extended } = v.colony!.clock;
  return {
    title: 'Colony Expedition',
    body: `<div class="row"><strong>Cash leaderboard</strong><b>${clock(timeLeft(v))} left</b></div>
      ${leaderboard(v)}
      <ul class="expedition-guide">
        <li><b>Most cash wins.</b> Reserved credits count. Ships and unsold cargo don’t. Amber at 10 minutes left, red at 1.</li>
        <li><b>Sell ore and parts</b> on the depot Market or directly at the colony.</li>
        <li><b>Carry passengers</b> from a depot. The colony pays for each live arrival.</li>
      </ul>
      <details><summary>Taking passengers</summary>
        <p>Check fares from anywhere in Resources → Colony. The target grows by 3 settlers per minute after minute 10.</p>
        <p>Fit a cabin with a path to an airlock. At a depot, open Transfer and choose Passengers. Bring oxygen, water and food. A bathroom protects health and recreation helps happiness.</p>
        <p>Tap the colony, then Approach. Choose passengers to deliver. Health earns up to the current base fare and happiness adds up to half again.</p>
      </details>
      <small>${minutes} min match${extended ? ' · Extended ' + extended + '×' : ''}. You can win on trade alone. Tap the clock to read this again.</small>
      ${button('close', 'Back to ship', 'ship', 'go')}`,
  };
}
