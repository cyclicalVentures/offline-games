import {
  TICK_RATE,
  type View,
  UNFILLED_WORDS,
  CREDIT,
  GOOD_INFO,
  reasonFor,
  type Notice,
  type Receipt,
  type RockView,
} from '../shared';
import { botText, words } from './presentation';
import { clock, fmt } from './icons';
import { stationName } from './station';
export const reliefTime = (v: View) =>
  v.me.relief == null || v.result ? '' : clock(Math.ceil(Math.max(0, v.me.relief - v.tick) / TICK_RATE));

export function replacement(previous: View, v: View) {
  if (previous.me.relief == null || v.me.relief != null || v.result) return;
  return Object.values(v.feed).find(
    (n) => n.code === 'relief' && n.tick > previous.tick && n.ship !== undefined && v.ships[n.ship]?.own,
  );
}
// Only the host's attack notice reveals who fired. A visible projectile
// alone must never identify an unseen rival or disclose its position.
// A bolt of the quasar is told the same way, after what a rival does.
export function newAttack(previous: View, v: View) {
  if (v.result || v.feed === previous.feed) return;
  const fresh = Object.entries(v.feed)
    .reverse()
    .filter(([id, n]) => !previous.feed[+id] && v.tick - n.tick < 5 * TICK_RATE)
    .map(([, n]) => n);
  return fresh.find((n) => n.code === 'attacked') ?? fresh.find((n) => n.code === 'quasarHit');
}
/** What became of a bot that was sent to a wreck, and what a freighter brought. */
export function arrived(previous: View, v: View) {
  if (v.result || v.feed === previous.feed) return;
  return Object.entries(v.feed).find(([id, n]) => !previous.feed[+id] && ['claimed', 'claimFailed', 'freightIn', 'minutesLeft', 'extended', 'supplyLow',
    'personDied', 'delivered', 'turnedBack', 'dealDone', 'rescued', 'boarded', 'quarrel', 'raidersSighted'].includes(n.code))?.[1];
}
function title(n: Notice, v?: View) {
  const { code } = n;
  switch (code) {
    case 'attacked': {
      const ship = n.ship !== undefined && v?.ships[n.ship];
      const rival = n.seat === undefined ? undefined : v?.corps[n.seat]?.name ?? (v?.colony ? 'pirates' : undefined);
      return (
        (ship && ship.own ? ship.name : 'Your ship') +
        (rival ? ' attacked by ' + rival : ' under attack')
      );
    }
    case 'quasarHit': {
      const ship = n.ship !== undefined && v?.ships[n.ship];
      return (ship && ship.own ? ship.name : 'Your ship') + ' hit by a quasar bolt';
    }
    case 'boarded':
      return n.n === 1 ? 'Passenger aboard' : 'Passengers aboard';
    case 'delivered':
      return n.n === 1 ? 'Passenger delivered' : 'Passengers delivered';
    case 'turnedBack':
      return 'Fare declined · Passengers returning to ship';
    case 'rescued':
      return 'Passengers rescued';
    case 'personDied':
      return n.n === 1 ? 'Passenger lost' : 'Passengers lost';
    case 'dealDone':
      return 'Colony trade settled';
    case 'quarrel':
      return 'Passenger hurt in a fight · Check recreation';
    case 'supplyLow': {
      const ship = n.ship === undefined ? undefined : v?.ships[n.ship];
      const name = ship?.own ? ship.name + ' · ' : '';
      if (!n.good) return name + 'Air running low · Check oxygen generators';
      const life = ship?.own && ship.life?.berths ? ship.life : undefined;
      const minutes = n.good === 'water' || n.good === 'food' ? life?.[n.good] : null;
      // Older feed entries have no historical estimate. Label the current one.
      const left = minutes == null ? '' : ' · Now ' + (minutes === 0 ? 'under 1 min' : '≈ ' + minutes + ' min');
      return name + GOOD_INFO[n.good].name + ' low' + left;
    }
    case 'minutesLeft':
      return n.n + (n.n === 1 ? ' minute' : ' minutes') + ' left · Most cash wins';
    case 'extended':
      return 'Match extended by ' + n.n + ' minutes';
    case 'relief':
      return 'Replacement ship arrived in your starting zone';
    case 'blocked':
      return 'Route blocked · Choose a stop around the traffic';
    case 'rockSighted': {
      if (n.rock === undefined || !v) return 'Rock sighted';
      const rock = v.rocks[n.rock] as RockView | undefined;
      if (!rock) return 'Rock not there any more';
      return rock.live ? 'Rock in sight' : rock.due === undefined ? 'Rock last seen here' : 'Rock expected here';
    }
    case 'targetGone':
      return 'Target lost · Order cleared';
    case 'brokeOff':
      return 'Hull separated';
    case 'claimed': {
      const ship = n.ship !== undefined && v?.ships[n.ship];
      return ship && ship.own ? ship.name + ' is yours now' : 'The wreck is yours now';
    }
    case 'freightIn':
      return 'Ready at ' + (v && n.station !== undefined ? stationName(v, n.station) : 'the depot');
    case 'claimFailed':
      return 'Could not take the wreck over';
    case 'abandoned':
      return 'Nobody looked after a ship you had taken over · It is a wreck again';
    default:
      return words(code).replace('No energy', 'Power low');
  }
}
export const noticeText = (n: Notice, v?: View) =>
  [
    title(n, v),
    n.code === 'minutesLeft' || n.code === 'extended' ? '' : n.code === 'brokeOff' && n.n ? n.n + ' modules' : n.n,
    n.code !== 'supplyLow' && n.good && GOOD_INFO[n.good].name,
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
  if (!r.built.length && !r.ghosts.length) return 'Ship changes applied';
  return r.built.length + ' built · ' + r.ghosts.length + ' awaiting supplies';
}
