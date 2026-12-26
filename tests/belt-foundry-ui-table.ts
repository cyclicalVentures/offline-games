/** Imported by the browser tests with several phones. Watches the real session of this page, and what
 * the host really did. It changes nothing, except that a test may send old messages once more. */
import { Bridge } from '../src/games/belt-foundry/ui/bridge';
import { Authority } from '../src/games/belt-foundry/net/authority';
import { GuestSession } from '../src/games/belt-foundry/net/guest';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import type { BeltSession, Command, Envelope } from '../src/games/belt-foundry/shared';

let session: BeltSession | undefined;
let guest: GuestSession | undefined;
const applied: { seat: number; id: string; seq: number; type: string; ok: boolean }[] = [];
const sent: Envelope[] = [];
const { refresh } = Bridge.prototype;
Bridge.prototype.refresh = function () {
  session = this.session;
  return refresh.call(this);
};
type Apply = (envelope: Envelope) => { ok: boolean };
const authority = Authority.prototype as unknown as { apply: Apply };
const { apply } = authority;
authority.apply = function (envelope) {
  const receipt = apply.call(this, envelope);
  applied.push({ seat: envelope.seat, id: envelope.id, seq: envelope.seq, type: envelope.command.type, ok: receipt.ok });
  return receipt;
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
  /** All text that this phone keeps or was given: its storage, its copy of the match and every saved match. */
  async everything() {
    const store = new BrowserStore();
    const rows = await Promise.all((await store.list()).map((s) => store.load(s.match)));
    return JSON.stringify([{ ...localStorage }, session?.view, session?.lobby, rows]);
  },
  saves: async () => (await new BrowserStore().list()).map((s) => ({ match: s.match, mode: s.mode, names: s.names })),
};
declare global {
  interface Window {
    beltTable: typeof table;
    /** How often this page asked for the microphone. */
    microphoneOpened: number;
  }
}
window.beltTable = table;
