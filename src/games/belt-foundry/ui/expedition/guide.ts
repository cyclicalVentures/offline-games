import { CREDIT, TICK_RATE, FARE_OPEN_MINUTE, type View } from '../../shared';
import { button, clock, esc, fmt, icon } from '../icons';
import type { SheetData } from '../widgets';
import { credits, passengerEstimate } from './offers';
import { directSeconds, tripSupplies } from './passage';
import { passengers } from './passengers';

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

// Use only settled money, including reserves. A quote cannot change a rank.
export function scoreGap(v: View) {
  const scores = v.colony?.scores;
  if (!scores || v.practice || v.result || v.corps[v.seat].conceded) return '';
  const others = Object.keys(v.corps).map(Number).filter(id => id !== v.seat && !v.corps[id].conceded);
  if (!others.length) return '';
  const gap = scores[v.seat] - Math.max(...others.map(id => scores[id]));
  return !Number.isFinite(gap) ? '' : gap === 0 ? 'Tied for first' : gap > 0 ?
    'Leading by ' + credits(gap) : credits(-gap) + ' behind first';
}

/** One direct-flight scenario for the selected ship. No promise of a fare,
 * transfer time or future quote. No boarding, routing or payment on tap. */
export function arrivalCheck(v: View, id: number) {
  const s = v.ships[id], colony = v.colony;
  if (!colony || !s?.own || v.practice || v.result) return '';
  const people = passengers(v, id).map(({ person }) => person);
  const aboard = people.filter(p => p.ship === id && p.state === 'aboard' && p.health > 0);
  const boarding = people.filter(p => p.state === 'boarding').length;
  if (!aboard.length && !boarding) return '';
  const near = s.near.station === colony.station;
  const seconds = near ? 0 : directSeconds(v, s, colony.station);
  const fares = colony.town.quotes.fares;
  const quote = passengerEstimate(fares, aboard);
  const until = Math.max(0, Math.ceil(FARE_OPEN_MINUTE * 60 - v.tick / TICK_RATE));
  const wait = fares.length ? 0 : until;
  const size = aboard.length + ' aboard' + (boarding ? ' · ' + boarding + ' boarding' : '');
  const travel = near ? 'In range' : seconds ? 'Direct flight ≈ ' + clock(seconds) : 'Flight time unknown';
  const pay = wait ? 'Fares open in ' + clock(wait) : !fares.length ? 'No funded fares' :
    !aboard.length ? 'Boarding in progress' : quote ? credits(quote.total) + ' at current fares' : 'Too few fares for all aboard';
  const duration = Math.max(seconds ?? 0, wait);
  const tight = duration >= timeLeft(v);
  const risk = tight ? 'May miss the deadline' : !near && !seconds ? seconds === 0 ? 'Check airlock range' : 'Check thrust and power' :
    'Boarding and handover time unknown';
  const needs = tripSupplies(s, aboard.length + boarding, duration);
  const low = [needs.airShort && 'air', needs.food > needs.supply.food && 'food',
    needs.water > needs.supply.water && 'water'].filter(Boolean);
  return `<button class="check-work" data-do="reviewFare:${id}">
      <span>${esc(s.name)} · ${size}<small>${pay} · ${travel}</small>
      <small>${risk}${low.length ? ' · Check ' + low.join(', ') : ''}</small>
      <span class="mint">Review passenger delivery</span></span>${icon('next')}</button>
    <details><summary>Fare assumptions</summary><small>Only living passengers already aboard count toward this estimate.
      Fares and health can change before handover. Direct flight starts from rest. Detours and loading add time.</small></details>`;
}

export function guide(v: View, ship?: number): SheetData {
  const { minutes, extended } = v.colony!.clock;
  const gap = scoreGap(v);
  return {
    title: 'Colony Expedition',
    body: `<div class="row"><strong>Cash leaderboard</strong><b>${clock(timeLeft(v))} left</b></div>
      ${leaderboard(v)}${gap ? `<b>${gap}</b>` : ''}
      ${ship === undefined ? '' : arrivalCheck(v, ship)}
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
