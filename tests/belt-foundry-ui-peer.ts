/** Playwright imports this file into the Vite page, never into the game bundle.
 * Observe the actual launcher, both seat projections and the existing WebRTC
 * transport. Neither the session nor its storage is replaced or written here. */
import { Bridge } from '../src/games/belt-foundry/ui/bridge';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import {
  chunks,
  decode,
  encode,
  Joiner,
  readGuest,
  readHost,
  VERSION,
} from '../src/games/belt-foundry/net/wire';
import { applyPatch } from '../src/games/belt-foundry/net/patch';
import {
  CELL,
  units,
  type BeltSession,
  type Envelope,
  type Receipt,
  type View,
} from '../src/games/belt-foundry/shared';

const store = new BrowserStore();
let session: BeltSession | undefined;
let epoch = 0,
  rev = 0;
let channel: RTCDataChannel | undefined, wireView: View | undefined;
let firstByte = 0,
  lastByte = 0,
  totalBytes = 0,
  largestFrame = 0;
function snapshot(view: View) {
  const ship = Object.values(view.ships).find((s) => s.own);
  if (!ship?.own) throw Error('Starter ship missing');
  const { me } = view;
  const hands = Object.values(view.bots).reduce(
    (n, w) => n + (w.carrying && w.carrying !== 'energy' && w.carrying.good === 'iron' ? w.carrying.n : 0),
    0,
  );
  const depot = me.depot.stock.iron ?? 0;
  const cargo = ship.cargo.stock.iron ?? 0;
  const book = view.market.iron;
  const leaks: string[] = [];
  if ('seed' in view.map || 'accounts' in view || 'seed' in view) leaks.push('map');
  for (const corp of Object.values(view.corps))
    for (const key of Object.keys(corp))
      if (!['human', 'project', 'name', 'conceded', 'offersDraw', 'truce'].includes(key))
        leaks.push('corp.' + key);
  for (const [key, hull] of Object.entries(view.ships)) {
    if (hull.own !== (hull.owner === view.seat)) leaks.push('wrong owner ' + key);
    if (!hull.own) {
      for (const k of Object.keys(hull))
        if (
          ![
            'own',
            'owner',
            'name',
            'sighting',
            'x',
            'y',
            'heading',
            'at',
            'pivot',
            'radius',
            'derelict',
            'modules',
          ].includes(k)
        )
          leaks.push('rival.' + k);
      for (const mod of Object.values(hull.modules))
        for (const k of Object.keys(mod))
          if (!['type', 'x', 'y', 'rot', 'running', 'health', 'aim', 'burn'].includes(k))
            leaks.push('module.' + k);
    }
  }
  return {
    seat: view.seat,
    tick: view.tick,
    cash: me.cash,
    escrow: me.cashHeld,
    stock: me.depot.stock,
    held: me.depot.held,
    depot,
    hands,
    cargo,
    inventory: ship.cargo.stock,
    capacity: ship.cargo.slots * ship.cargo.size,
    room: ship.cargo.slots * ship.cargo.size - units(ship.cargo.stock) - units(ship.cargo.incoming),
    availablePort: Object.values(ship.modules).some(
      (m) =>
        m.type === 'airlock' &&
        m.health > 0 &&
        !m.status.blockers.some((b) => b.code === 'unreachable') &&
        m.on,
    ),
    inRange: ship.near.depot,
    distance: Math.round(Math.hypot(ship.x - view.map.depot.x, ship.y - view.map.depot.y) / CELL),
    transfers: Object.values(me.transfers),
    orders: Object.values(me.orders),
    fills: Object.values(me.fills),
    book,
    asks: book.asks,
    bids: book.bids,
    volume: book.volume,
    trade: book.last,
    leaks,
    ships: Object.keys(view.ships).length,
  };
}
// The public seat has no revision number. For the integration assertion read
// just HostSession's last published Authority.version, never the world state.
function published(seat: BeltSession): string | null {
  if (seat.mode !== 'host') return null;
  const stamp = Reflect.get(seat, 'shown');
  if (typeof stamp !== 'string') throw Error('Check HostSession.refresh for the published version');
  return stamp;
}

const probe = {
  version: VERSION,
  incompatible: '' as '' | 'protocol' | 'catalog',
  dropReceipt: false,
  withheld: [] as Receipt[],
  commands: [] as Envelope[],
  receipts: [] as { receipt: Receipt; rev: number }[],
  frames: [] as (ReturnType<typeof snapshot> & { rev: number })[],
  views: [] as (ReturnType<typeof snapshot> & { published: string | null })[],
  failures: [] as string[],
  downlink() {
    const seconds = (lastByte - firstByte) / 1000;
    return {
      seconds,
      totalBytes,
      largestFrame,
      bytesPerSecond: Math.round(totalBytes / seconds),
      views: this.frames.length,
    };
  },
  async saveIds() {
    return (await store.list()).map((s) => s.match).sort();
  },
  workshop() {
    const view = session!.view!;
    const ship = Object.values(view.ships).find((s) => s.own)!;
    return {
      still: ship.still,
      room: Object.values(ship.modules).find((m) => m.type === 'fab1'),
      steel: ship.cargo.stock.steel ?? 0,
    };
  },
  current() {
    if (!session?.view) throw Error('No live session');
    return {
      ...snapshot(session.view),
      epoch,
      rev,
      published: published(session),
      match: session.match,
      pending: session.pending,
      seed: session.lobby.options.seed,
      pause: session.pause,
      link: session.link.state,
    };
  },
  async journal() {
    const row = await store.load(session!.match);
    if (!row) throw Error('No stored match');
    return {
      mode: row.slot.mode,
      checkpoint: !!row.checkpoint,
      after: row.checkpoint?.after ?? 0,
      logs: row.checkpoint?.seats,
      entries: row.journal,
      notes: row.guest,
    };
  },
  // A normal send() creates a new intent. A transport retry must instead
  // carry the original unmodified envelope inside the current connection.
  retry(envelope: Envelope) {
    if (!channel || channel.readyState !== 'open' || !epoch) throw Error('No paired channel');
    for (const frame of chunks(encode({ t: 'command', epoch, envelope }))) channel.send(frame);
  },
};
declare global {
  interface Window {
    bfProbe: typeof probe;
  }
}
window.bfProbe = probe;
const refresh = Bridge.prototype.refresh;
Bridge.prototype.refresh = function () {
  if (this.session !== session) {
    const seat = (session = this.session);
    const look = () => {
      if (seat.view && seat === session)
        probe.views.push({ ...snapshot(seat.view), published: published(seat) });
    };
    look();
    seat.subscribe((reason) => {
      if (reason === 'view') look();
    });
  }
  return refresh.call(this);
};

const joiners = new WeakMap<RTCDataChannel, Joiner>();
function watch(c: RTCDataChannel) {
  const input = new Joiner();
  c.addEventListener(
    'message',
    (event) => {
      if (!(event.data instanceof ArrayBuffer)) return;
      const frame = new Uint8Array(event.data);
      if (frame[0] !== 0xbf) return;
      lastByte = performance.now();
      firstByte ||= lastByte;
      totalBytes += frame.byteLength;
      largestFrame = Math.max(largestFrame, frame.byteLength);
      const full = input.add(frame);
      if (!full) return;
      const data = decode(full);
      if (!('value' in data)) return;
      const m = readHost(data.value);
      if (!m) return;
      if (m.t === 'welcome') {
        channel = c;
        epoch = m.epoch;
        rev = 0;
        wireView = undefined;
      }
      if ('table' in m && m.table.lobby.options.seed !== null) probe.failures.push('seed sent to guest');
      if (!('epoch' in m) || m.epoch !== epoch) return;
      if (m.t === 'view') {
        if (m.rev !== rev + 1) probe.failures.push('non-contiguous revision ' + m.rev);
        rev = m.rev;
        wireView = applyPatch(wireView, m.patch) as View;
        probe.frames.push({ ...snapshot(wireView), rev });
      }
      if (m.t === 'receipt') {
        probe.receipts.push({ receipt: m.receipt, rev });
      }
    },
    true,
  );
}
// Observe only the game frames. Pairing, identity, authentication and all
// data-channel handshakes run normally. Negative tests vary the hello alone.
const send = RTCDataChannel.prototype.send;
RTCDataChannel.prototype.send = function (this: RTCDataChannel, bytes: unknown) {
  const forward = (value: unknown) => Reflect.apply(send, this, [value]);
  if (!(bytes instanceof Uint8Array) || bytes[0] !== 0xbf) return forward(bytes);
  let joiner = joiners.get(this);
  if (!joiner) {
    joiner = new Joiner();
    joiners.set(this, joiner);
    watch(this);
  }
  const message = joiner.add(bytes);
  if (message) {
    const data = decode(message);
    if (probe.dropReceipt && 'value' in data) {
      const answer = readHost(data.value);
      if (answer?.t === 'receipt') {
        probe.withheld.push(answer.receipt);
        return;
      }
    }
    const m = 'value' in data ? readGuest(data.value) : null;
    if (m?.t === 'command') probe.commands.push(m.envelope as Envelope);
    if (m?.t === 'hello' && probe.incompatible) {
      const pieces = m.version.split('.');
      pieces[probe.incompatible === 'protocol' ? 0 : pieces.length - 1] = 'different';
      for (const frame of chunks(encode({ ...m, version: pieces.join('.') }))) forward(frame);
      return;
    }
  }
  return forward(bytes);
};
