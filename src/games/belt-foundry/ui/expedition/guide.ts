import { CREDIT, TICK_RATE, type View } from '../../shared';
import { button, clock, fmt } from '../icons';
import type { SheetData } from '../widgets';

export function timeLeft(v: View) {
  return Math.ceil(Math.max(0, v.colony!.clock.ends - v.tick) / TICK_RATE);
}

export function guide(v: View): SheetData {
  const { minutes, extended } = v.colony!.clock;
  return {
    title: 'Colony Expedition',
    body: `<div class="row"><strong>${clock(timeLeft(v))} left</strong><b>${fmt(v.me.cash / CREDIT)} cr cash</b></div>
      <ul class="expedition-guide">
        <li><b>Most cash wins</b> at the deadline. Ships and unsold cargo don’t count.</li>
        <li><b>Sell ore and parts</b> on the depot Market or directly at the colony.</li>
        <li><b>Carry passengers</b> from a depot. The colony pays for each live arrival.</li>
      </ul>
      <details><summary>Taking passengers</summary>
        <p>Fit a cabin with a path to an airlock. At a depot, open Transfer and choose Passengers. Bring oxygen, water and food. A bathroom protects health and recreation helps happiness.</p>
        <p>Tap the colony, then Approach. Choose passengers to deliver. Health earns up to the current base fare and happiness adds up to half again.</p>
      </details>
      <small>${minutes} min match${extended ? ' · Extended ' + extended + '×' : ''}. You can win on trade alone. Tap the clock to read this again.</small>
      ${button('close', 'Back to ship', 'ship', 'go')}`,
  };
}
