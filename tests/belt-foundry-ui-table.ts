/** Imported by the browser tests with several phones. Watches the real session of this page, and what
 * the host really did. It changes nothing, except that a test may send old messages once more. */
import { Bridge } from '../src/games/belt-foundry/ui/bridge';
import { Authority } from '../src/games/belt-foundry/net/authority';
import { GuestSession } from '../src/games/belt-foundry/net/guest';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import {
  GOODS,
  GOOD_INFO,
  bomOf,
  type BeltSession,
  type Command,
  type Envelope,
  type Good,
  type ModuleType,
  type Stock,
} from '../src/games/belt-foundry/shared';

let session: BeltSession | undefined;
let guest: GuestSession | undefined;
const applied: { seat: number; id: string; seq: number; type: string; ok: boolean; tick: number; command: Command }[] = [];
let match: Authority | undefined;
const sent: Envelope[] = [];
const { refresh } = Bridge.prototype;
Bridge.prototype.refresh = function () {
  session = this.session;
  return refresh.call(this);
};
type Apply = (envelope: Envelope) => { ok: boolean; tick: number };
const authority = Authority.prototype as unknown as { apply: Apply };
const { apply } = authority;
authority.apply = function (envelope) {
  const receipt = apply.call(this, envelope);
  applied.push({ seat: envelope.seat, id: envelope.id, seq: envelope.seq, type: envelope.command.type, ok: receipt.ok, tick: receipt.tick, command: envelope.command });
  return receipt;
};
const { restore } = Authority;
Authority.restore = async (store, id) => (match = await restore.call(Authority, store, id));
const { flush } = Authority.prototype;
Authority.prototype.flush = function (exact) {
  match = this;
  return flush.call(this, exact);
};
type Say = (message: { t: string; envelope?: Envelope; epoch?: number }) => void;
const mouth = GuestSession.prototype as unknown as { say: Say };
const { say } = mouth;
mouth.say = function (message) {
  guest = this as unknown as GuestSession;
  if (message.t === 'command') sent.push(message.envelope!);
  return say.call(this, message);
};

const table = {
  /** What this phone's player has and knows about the table. */
  get state() {
    const view = session?.view;
    if (!session || !view) return null;
    const ship = Object.values(view.ships).find((s) => s.own);
    return {
      match: session.match,
      mode: session.mode,
      seat: view.seat,
      name: view.corps[view.seat].name,
      tick: view.tick,
      cash: view.me.cash + view.me.cashHeld,
      ship: ship?.name,
      cargo: ship?.own ? ship.cargo.stock : {},
      pause: session.pause,
      link: session.link.state,
      pending: session.pending.length,
      seats: session.lobby.seats.map((s) => `${s.name}:${s.presence}`),
      corps: Object.values(view.corps).filter((c) => c.human).length,
      rivals: Object.values(view.corps).filter((c) => !c.human).length,
    };
  },
  /** Things in this phone's copy of the match that belong to somebody else. */
  get leaks() {
    const view = session!.view!;
    const found: string[] = [];
    for (const [id, s] of Object.entries(view.ships)) {
      if (s.own !== (s.owner === view.seat)) found.push('owner of ' + id);
      if (!s.own) for (const k of ['cargo', 'orders', 'waypoints', 'draft', 'needs'] as const) if (k in s) found.push(k + ' of ' + id);
      if (!s.own) for (const m of Object.values(s.modules)) if ('stock' in m || 'recipe' in m) found.push('contents of a room of ' + id);
    }
    for (const c of Object.values(view.corps)) for (const k of ['cash', 'depot', 'orders']) if (k in c) found.push(k + ' of ' + c.name);
    if ('seed' in view || 'accounts' in view || 'seed' in view.map) found.push('map secrets');
    return found;
  },
  get view() {
    return session!.view!;
  },
  /** The id of this player's first ship. */
  get ship() {
    return +Object.entries(session!.view!.ships).find(([, s]) => s.own)![0];
  },
  order: (command: Command) => session!.send(command),
  /** Every order of this phone once more, in the wrong order and several times. */
  repeat(times = 3) {
    const epoch = Reflect.get(guest!, 'epoch') as number;
    for (let i = 0; i < times; i++) for (const envelope of [...sent].reverse()) say.call(guest!, { t: 'command', epoch, envelope });
    return sent.length * times;
  },
  /** The same number with a different order inside. */
  forge(command: Command) {
    const epoch = Reflect.get(guest!, 'epoch') as number;
    say.call(guest!, { t: 'command', epoch, envelope: { ...sent.at(-1)!, command } });
  },
  applied,
  sent,
  /** Orders from before this page was opened, sent as they were. */
  again(old: readonly Envelope[]) {
    if (session!.mode !== 'guest') return void old.forEach((envelope) => void match!.submit(envelope.seat, envelope));
    const epoch = Reflect.get(guest!, 'epoch') as number;
    for (const envelope of [...old].reverse()) say.call(guest!, { t: 'command', epoch, envelope });
  },
  /** The whole match as the host has it, and what it remembers of everybody's orders. */
  real: () => ({ state: JSON.stringify(match!.state), seats: JSON.stringify(match!.seats), tick: match!.state.tick, saved: match!.savedTick }),
  /** Moves the host's match on at once by the same steps that time would take. */
  async skip(ticks: number) {
    for (let i = 0; i < ticks; i++) match!.tick();
    await match!.flush();
  },
  /** This phone's own copy of the match, without the positions that travel on their own lane. */
  get copy() {
    const view = JSON.parse(JSON.stringify(session!.view)) as { ships: Record<string, object>; rocks: Record<string, object> };
    for (const list of [view.ships, view.rocks])
      for (const body of Object.values(list)) for (const k of ['at', 'x', 'y', 'heading']) Reflect.deleteProperty(body, k);
    return JSON.stringify(view);
  },
  /** One saved match, exactly as it is stored. */
  kept: async (id: string) => JSON.stringify(await new BrowserStore().load(id)),
  /** What each room would lack, worked out here only from the goods this player has and the prices. */
  affordable(plan: readonly { type: ModuleType; id?: number }[]) {
    const view = session!.view!;
    const [, ship] = Object.entries(view.ships).find(([, s]) => s.own)!;
    if (!ship.own) throw Error('No own ship');
    const near: Stock = {};
    const all: Stock = {};
    const put = (to: Stock, from: Stock, sign = 1) => {
      for (const [g, n] of Object.entries(from) as [Good, number][]) to[g] = (to[g] ?? 0) + sign * n;
    };
    put(near, ship.cargo.stock);
    if (ship.near.station !== null) put(near, view.me.depot.stations[0].stock);
    for (const s of Object.values(view.ships)) if (s.own) put(all, s.cargo.stock);
    put(all, view.me.depot.stations[0].stock);
    for (const p of plan)
      if (p.id === undefined) for (const s of [near, all]) put(s, bomOf(p.type, view.project), -1);
    const short = (cost: Stock, have: Stock) =>
      Object.fromEntries((Object.entries(cost) as [Good, number][]).flatMap(([g, n]) => (n > Math.max(0, have[g] ?? 0) ? [[g, n - Math.max(0, have[g] ?? 0)]] : [])));
    const parts = [...document.querySelectorAll<HTMLElement>('.drydock [data-part]')].map((e) => e.dataset.part as ModuleType);
    return Object.fromEntries(
      parts.map((t) => {
        const cost = bomOf(t, view.project);
        const missing = short(cost, all);
        const away = short(cost, near);
        const names = (s: Stock) =>
          Object.fromEntries(GOODS.flatMap((g) => (s[g] ? [[GOOD_INFO[g].name, s[g]]] : [])));
        const bring = Object.fromEntries((Object.entries(away) as [Good, number][]).flatMap(([g, n]) => (n > (missing[g] ?? 0) ? [[g, n - (missing[g] ?? 0)]] : [])));
        return [t, { grey: !!Object.keys(away).length, missing: names(missing), bring: names(bring) }];
      }),
    );
  },
  /** Two rooms that this player can pay one of, but not both. */
  pair(): [ModuleType, ModuleType] {
    const start = this.affordable([]);
    const can = Object.keys(start).filter((t) => !start[t].grey) as ModuleType[];
    for (const a of can) {
      const after = this.affordable([{ type: a }]);
      for (const b of can) if (a !== b && after[b].grey) return [a, b];
    }
    throw Error('Everything can be paid together');
  },
  /** All text that this phone keeps or was given: its storage, its copy of the match and every saved match. */
  async everything() {
    const store = new BrowserStore();
    const rows = await Promise.all((await store.list()).map((s) => store.load(s.match)));
    return JSON.stringify([{ ...localStorage }, session?.view, session?.lobby, rows]);
  },
  saves: async () => (await new BrowserStore().list()).map((s) => ({ match: s.match, mode: s.mode, names: s.names, title: s.title })),
};
declare global {
  interface Window {
    beltTable: typeof table;
    /** How often this page asked for the microphone. */
    microphoneOpened: number;
    /** Every connection this page made since it was loaded. */
    wifiLinks: RTCPeerConnection[];
  }
}
window.beltTable = table;
