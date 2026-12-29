import {
  TICK_RATE,
  type View,
  UNFILLED_WORDS,
  CREDIT,
  GOOD_INFO,
  MODULES,
  reasonFor,
  type Notice,
  type Command,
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
    'personDied', 'delivered', 'turnedBack', 'dealDone', 'rescued', 'boarded', 'quarrel', 'raidersSighted'].includes(n.code)
    && !isDelivery(n))?.[1];
}
/** Alerts are history. A row is actionable only while its actual target is available. */
export function noticeTarget(n: Notice, v: View, hasShip: boolean) {
  if (v.result) return;
  if (isDelivery(n) && v.colony) return hasShip ? 'delivery' : undefined;
  if (v.colony && n.code === 'contractPosted' && n.good) return 'contract';
  if (n.order && n.good) return 'order';
  if (n.ship !== undefined) {
    const ship = v.ships[n.ship];
    if (!ship?.own || n.code === 'shipLost') return;
    if (n.module !== undefined) return ship.modules[n.module] || ship.ghosts[n.module] ? 'module' : undefined;
    return 'ship';
  }
  if (n.rock !== undefined && v.rocks[n.rock] && hasShip) return 'site';
  if (n.station !== undefined && v.map.stations[n.station] && hasShip) return 'depot';
}

function title(n: Notice, v?: View, names?: ReadonlyMap<number, string>) {
  const { code } = n;
  switch (code) {
    case 'moduleLost':
    case 'shipLost': {
      const ship = n.ship === undefined ? undefined : v?.ships[n.ship];
      const name = ship?.own ? ship.name : n.ship === undefined ? 'Your ship' : names?.get(n.ship) ?? 'Ship #' + n.ship;
      const lost = code === 'shipLost' ? 'Ship lost' : (n.type ? MODULES[n.type].name : 'Module') + ' lost';
      return name + ' · ' + lost;
    }
    case 'attacked': {
      const ship = n.ship !== undefined && v?.ships[n.ship];
      const rival = n.seat === undefined ? undefined : v?.corps[n.seat]?.name ?? (v?.colony || n.seat === v?.pirateSeat ? 'pirates' : undefined);
      return (
        (ship && ship.own ? ship.name : (n.ship !== undefined && names?.get(n.ship)) || 'Your ship') +
        (rival ? ' attacked by ' + rival : ' under attack')
      );
    }
    case 'quasarHit': {
      const ship = n.ship !== undefined && v?.ships[n.ship];
      return (ship && ship.own ? ship.name : (n.ship !== undefined && names?.get(n.ship)) || 'Your ship') + ' hit by a quasar bolt';
    }
    case 'raidersSighted':
      return (n.n === 1 ? 'Pirate' : n.n + ' pirates') + ' at the rim · Break a hold for cargo';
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
const credits = (cents: number) => fmt(cents / CREDIT) + ' cr';

function orderText(n: Notice, brief = false) {
  const order = n.order;
  if (!order || !n.good) return;
  const { id, side, qty, cash, hit, cut } = order;
  const name = GOOD_INFO[n.good].name;
  const buy = side === 'buy';
  const label = (buy ? 'Buy' : 'Sell') + ' #' + id;
  if (n.code === 'stopTriggered' && hit !== undefined)
    return (buy ? 'Buy' : 'Sell') + ' stop #' + id + ' triggered · ' + name + ' at ' + credits(hit) +
      (brief ? '' : ' · Threshold ' + credits(n.price!));
  if (n.code === 'orderCut')
    return label + ' · ' + name + ' · No fill' + (cut && !brief ? ' · ' + UNFILLED_WORDS[cut] : '');
  if (cash === undefined || !n.n) return;
  const partial = n.n < qty;
  const result = (buy ? 'Bought ' : 'Sold ') + n.n + (partial ? '/' + qty : '') + ' ' + name +
    ' · ' + (buy ? 'Paid ' : 'Received ') + credits(cash);
  const rest = cut ? ' · ' + (qty - n.n) + ' unfilled. ' + UNFILLED_WORDS[cut] : '';
  if (brief) return result + rest;
  return (partial ? 'Partial #' : 'Filled #') + id + ' · ' + result + ' · Avg ' + credits(cash / n.n) + rest;
}

// Old saves and practice have a private receipt without a delivering seat.
const isDelivery = (n: Notice): n is Notice & { seat: number } => n.code === 'delivered' && n.seat !== undefined;

/** Only the read and seen counters live on this phone. The host owns each seat's actual alert history. */
export class Alerts {
  private key: string;
  private read = 0;
  private seen = 0;
  private partial = new Map<number, number>();
  private inline: { tick: number; matches: (n: Notice) => boolean }[] = [];
  private deliveries: Notice[] = [];
  private joined: number;
  private reconnecting = false;

  constructor(v: View) {
    this.joined = v.tick;
    this.key = 'belt-foundry.alerts.' + JSON.stringify([v.match, v.seat]);
    this.seen = Math.max(0, ...Object.keys(v.feed).map(Number));
    try {
      const [read, seen] = JSON.parse(localStorage.getItem(this.key) ?? '[]');
      if (Number.isSafeInteger(read)) this.read = read;
      if (Number.isSafeInteger(seen)) this.seen = Math.max(this.seen, seen);
    } catch {}
  }
  private save() {
    try { localStorage.setItem(this.key, JSON.stringify([this.read, this.seen])); } catch {}
  }
  count(v: View) {
    return Object.entries(v.feed).filter(([id, n]) => +id > this.read && n.urgent && (!isDelivery(n) || n.tick > this.joined)).length;
  }
  open(v: View) {
    this.deliveries.length = 0;
    this.read = Math.max(this.read, ...Object.keys(v.feed).map(Number));
    this.save();
  }
  /** Wait for a free toast slot when two companies arrive together or a trade just filled. */
  nextDelivery(v: View) {
    const n = this.deliveries.shift();
    return n && noticeText(n, v);
  }
  /** A fill in the ticket or parts receipt still goes in Alerts. Suppress only
   * its immediate duplicate toast, never subsequent fills or other orders. */
  confirmed(command: Command, receipt: Receipt) {
    if (command.type !== 'placeOrder' || !receipt.ok || receipt.made?.type !== 'order' || !receipt.made.filled) return;
    const { tick, made } = receipt;
    this.inline.push({ tick, matches: n => n.tick === tick && n.good === command.good &&
      n.order?.side === command.side && n.order.qty === command.qty && n.n === made.filled &&
      n.order.cash === made.cash && (made.order === null || made.order === n.order.id) });
  }
  /** Never toast the initial snapshot, a repeated patch, or a burst of partial fills on one order. */
  update(v: View, live = true) {
    if (v.colony && (!live || this.reconnecting)) {
      this.joined = v.tick;
      this.reconnecting = !live;
      this.deliveries.length = 0;
    }
    const fresh = Object.entries(v.feed).filter(([id, n]) => +id > this.seen && (n.order || isDelivery(n)));
    const interval = 5 * TICK_RATE;
    if (this.inline.length) this.inline = this.inline.filter(r => v.tick - r.tick < interval);
    if (!fresh.length) return;
    this.seen = +fresh.at(-1)![0];
    this.save();
    for (const [id, tick] of this.partial) if (v.tick - tick >= interval) this.partial.delete(id);
    const lines = new Map<number, string>();
    for (const [, n] of fresh) {
      if (!n.order) {
        // The host stamps the last crossing, before the quiet period used to
        // group a batch. A restored save can still contain an unfinished group.
        if (v.colony && n.tick > this.joined && live) this.deliveries.push(n);
        continue;
      }
      const duplicate = this.inline.findIndex(r => r.matches(n));
      if (duplicate >= 0) {
        this.inline.splice(duplicate, 1);
        continue;
      }
      const { id } = n.order;
      if (v.result || v.tick - n.tick >= interval || (n.code === 'orderPartial' && this.partial.has(id))) continue;
      if (n.code === 'orderPartial') this.partial.set(id, n.tick);
      const text = orderText(n, true);
      if (text) lines.set(id, (lines.has(id) ? 'Stop #' + id + ' triggered · ' : '') + text);
    }
    if (lines.size > 1) return lines.size + ' market orders updated · See Alerts';
    return lines.values().next().value;
  }
}

function deliveryText(n: Notice, v?: View) {
  if (!isDelivery(n)) return;
  const who = v?.corps[n.seat]?.name ?? 'Company ' + (n.seat + 1);
  const paid = n.seat === v?.seat && n.price !== undefined ? ' · ' + credits(n.price) : '';
  return who + ' delivered ' + n.n + (n.n === 1 ? ' settler' : ' settlers') + paid;
}
export const noticeText = (n: Notice, v?: View, names?: ReadonlyMap<number, string>) => orderText(n) ?? deliveryText(n, v) ??
  [
    title(n, v, names),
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
