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
      <p>Most cash wins when time runs out. Ships and unsold goods don’t count.</p>
      <ul class="expedition-guide">
        <li><b>Sell goods.</b> Mine ore or make parts. Transfer cargo to a depot to sell on the Market, or sell directly at the colony.</li>
        <li><b>Carry passengers.</b> Fit a cabin with a path to an airlock. At a depot, open Transfer and choose Passengers.</li>
        <li><b>Keep them alive.</b> Bring oxygen, water and food. A bathroom protects health. Recreation helps happiness.</li>
        <li><b>Deliver at the colony.</b> Tap the colony, then Approach. You earn the current fare as people step off alive. Health earns up to the base fare and happiness adds up to half again.</li>
      </ul>
      <small>${minutes} min match${extended ? ' · Extended ' + extended + '×' : ''}. You can win on trade alone. Tap the clock to read this again.</small>`,
    foot: button('close', 'Back to ship', 'ship', 'go'),
  };
}
