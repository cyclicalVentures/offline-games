import {
  TICK_RATE,
  type View,
  UNFILLED_WORDS,
  CREDIT,
  GOOD_INFO,
  reasonFor,
  type Notice,
  type Receipt,
} from '../shared';
import { botText, words } from './presentation';
import { clock, fmt } from './icons';
export const reliefTime = (v: View) =>
  v.me.relief == null || v.result ? '' : clock(Math.ceil(Math.max(0, v.me.relief - v.tick) / TICK_RATE));

export function replacement(previous: View, v: View) {
  if (previous.me.relief == null || v.me.relief != null || v.result) return;
  return Object.values(v.feed).find(
    (n) => n.code === 'relief' && n.tick > previous.tick && n.ship !== undefined && v.ships[n.ship]?.own,
  );
}
function title(code: Notice['code']) {
  switch (code) {
    case 'relief':
      return 'Replacement ship arrived in your starting zone';
    case 'blocked':
      return 'Route blocked · Choose a stop around the traffic';
    case 'targetGone':
      return 'Target lost · Order cleared';
    case 'brokeOff':
      return 'Hull separated';
    default:
      return words(code).replace('No energy', 'Power low');
  }
}
export const noticeText = (n: Notice) =>
  [
    title(n.code),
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
