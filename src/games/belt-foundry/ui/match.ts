import { UNFILLED_WORDS, CREDIT, GOOD_INFO, reasonFor, type Notice, type Receipt } from '../shared';
import { botText, words } from './presentation';
import { fmt } from './icons';
const title = (s: string) => words(s).replace('No energy', 'Power low');
export const noticeText = (n: Notice) =>
  [
    n.code === 'blocked'
      ? 'Route blocked · Choose a stop around the traffic'
      : n.code === 'targetGone'
        ? 'Target lost · Order cleared'
        : n.code === 'brokeOff'
          ? 'Hull separated'
          : title(n.code),
    n.code === 'brokeOff' && n.n ? n.n + ' modules' : n.n,
    n.good && GOOD_INFO[n.good].name,
    n.price && fmt(n.price / CREDIT) + ' cr',
  ]
    .filter(Boolean)
    .join(' · ');
export function message(receipt: Receipt) {
  if (!receipt.ok) {
    return botText(reasonFor(receipt));
  }
  const r = receipt.made;
  if (!r) return 'Order confirmed';
  if (r.type === 'order')
    return `${r.filled ? 'Filled ' + r.filled + ' · ' + fmt(r.cash / CREDIT) + ' cr · Avg ' + fmt(r.cash / CREDIT / r.filled) : 'No fill'}${r.open ? ' · ' + r.open + ' open' : ''}${r.cut ? ' · ' + r.cut + ' unfilled. ' + (r.why ? UNFILLED_WORDS[r.why] : '') : ''}`;
  if (r.type === 'transfer') return 'Transfer #' + r.transfer + ' queued';
  if (r.type === 'ship') return 'Hull #' + r.ship + ' planned';
  if (!r.built.length && !r.ghosts.length) return 'Refit confirmed';
  return r.built.length + ' built · ' + r.ghosts.length + ' awaiting supplies';
}
