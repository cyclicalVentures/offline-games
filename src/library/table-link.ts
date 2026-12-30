import { onRevocation } from '../transport/wifi/identity';
import { keepScreenAwake } from '../transport/wifi/awake';
import { pairGame } from '../lobby/room';
import type { GameChannel, GamePeer } from '../lobby/session';
import type { Verified } from '../transport/wifi/identity';
import { isScenario, scenarios, type Scenario } from './scenarios/catalog';

import {
  commit,
  checkSeat,
  queueAction,
  validChannel,
  validId,
  roster,
  type GameAction,
  type Snapshot,
  type Table,
} from './saves';
import { recordWifi } from '../transport/wifi/diagnostics';

// Adapts a local tab channel to a hub of reliable, ordered WebRTC connections.
// The endpoints have authenticated each other. Keep its control frames
// (strings) separate from application data (bounded binary chunks).
const chunk = 12 * 1024,
  limit = 2 * 1024 * 1024;
const marker = 0xbd;
type Envelope = {
  from: 'guest' | 'host';
  to?: string;
  peerId?: string;
  kind: string;
  payload?: { type?: string; clientId?: string; reason?: string; playerId?: string; action?: GameAction };
};
type Wire = { match: string; token: string } & (
  | { type: 'hello'; scenarios?: string[] }
  | { type: 'resync' | 'applied' | 'confirmed' }
  | { type: 'channel'; name: string; scenario?: Scenario }
  | { type: 'event'; data: Envelope; revision: number; actionId?: string }
);
export function pieces(message: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(message));
  if (bytes.length > limit) throw Error('This table update is too large.');
  const frames = [];
  for (let at = 0; at < bytes.length; at += chunk) {
    const payload = bytes.subarray(at, at + chunk);
    const part = new Uint8Array(2 + payload.length);
    part[0] = marker;
    part[1] = Number(at + chunk >= bytes.length);
    part.set(payload, 2);
    frames.push(part);
  }
  return frames;
}
export class Messages {
  private bytes: Uint8Array[] = [];
  private length = 0;
  read(data: unknown): Wire | undefined {
    if (!(data instanceof ArrayBuffer)) return;
    const part = new Uint8Array(data);
    if (part[0] !== marker || part.length < 3 || part.length > chunk + 2 || part[1] > 1) return;
    this.length += part.length - 2;
    if (this.length > limit) throw Error('Bad update length.');
    this.bytes.push(part.subarray(2));
    if (!part[1]) return;
    const full = new Uint8Array(this.length);
    let at = 0;
    for (const b of this.bytes) {
      full.set(b, at);
      at += b.length;
    }
    this.length = 0;
    this.bytes = [];
    return JSON.parse(new TextDecoder().decode(full));
  }
}
interface Endpoint {
  peer: GamePeer;
  channel?: GameChannel;
  id?: string;
  route: string;
  token?: string;
  ready?: boolean;
  joined?: boolean;
  accepted?: boolean;
  pending?: Envelope;
  retry?: number;
  timeout?: number;
  moveTimer?: number;
  actionId?: string;
}
function reset(end: Endpoint) {
  clearInterval(end.retry);
  clearTimeout(end.timeout);
  clearTimeout(end.moveTimer);
  end.actionId = undefined;
  end.timeout = end.retry = undefined;
  end.ready = end.joined = end.accepted = false;
  end.token = end.pending = undefined;
}
function send(end: Endpoint, packet: Wire) {
  const dc = end.channel;
  if (dc?.readyState !== 'open') return;
  try {
    if (dc.bufferedAmount > 4 * limit) throw Error('Table queue full.');
    for (const part of pieces(packet)) dc.send(part);
  } catch {
    dc.close();
  }
}

export class TableLink {
  private peers = new Set<Endpoint>();
  private lifetime = new AbortController();
  private join?: Envelope;
  private joining = new Map<string, string>();
  private hidden = false;
  private moveAttempts = 0;
  onChannel?: () => void;
  onProblem?: (message: string) => void;
  onOffline?: (client: string) => void;
  onEvent?: (message: Envelope, revision: number, token: string, actionId?: string) => void;
  changed?: () => void;
  get host() {
    return this.table.role === 'host';
  }
  get full() {
    // Lost peers may pair fresh without waiting for the away grace period.
    return (
      [...this.peers].filter((e) => e.peer.stage === 'linked' && !e.peer.remoteAway).length >=
      (this.host ? 3 : 1)
    );
  }
  get linked() {
    return [...this.peers].filter((e) => e.ready && e.peer.stage === 'linked').length;
  }
  get reconnecting() {
    return [...this.peers].some((e) => e.peer.stage === 'reconnecting' || e.peer.remoteAway);
  }
  get syncing() {
    return [...this.peers].some((e) => !e.ready);
  }
  constructor(private table: Table) {
    const { signal } = this.lifetime;
    keepScreenAwake(signal);
    onRevocation(signal, (id) => {
      for (const end of this.peers)
        if (end.peer.identity?.id === id) this.drop(end, 'This phone was blocked.');
    });
    const visibility = (hidden: boolean) => {
      if (this.hidden === hidden) return;
      this.hidden = hidden;
      for (const end of this.peers) {
        if (hidden) reset(end);
        end.peer.visibility(hidden);
      }
      this.changed?.();
    };
    document.addEventListener('visibilitychange', () => visibility(document.hidden), { signal });
    window.addEventListener('pagehide', (e) => (e.persisted ? visibility(true) : this.close()), { signal });
    window.addEventListener('pageshow', () => visibility(document.hidden), { signal });
  }
  private wait(end: Endpoint) {
    clearTimeout(end.timeout);
    end.timeout = window.setTimeout(() => {
      recordWifi('Table synchronization timed out');
      this.drop(end, 'The game did not confirm your seat. Open the same save and pair again.');
    }, 18000);
  }
  // Resend only after this channel has restored the original seat. Preserve
  // the action's base revision across a fresh JOIN_ACCEPTED and new route.
  private sendMove(end: Endpoint) {
    const pending = this.table.pendingAction;
    if (this.host || !pending || !end.ready || !end.token || !this.join) return;
    if (++this.moveAttempts > 3) {
      this.drop(end, 'No move confirmation. Your move is saved. Pair again to check the board.');
      return;
    }
    send(end, {
      type: 'event',
      token: end.token,
      match: this.table.id,
      revision: pending.base,
      actionId: pending.id,
      data: {
        from: 'guest',
        kind: 'msg',
        peerId: this.join.peerId,
        payload: { type: 'PLAYER_ACTION', clientId: this.table.client, action: pending.action },
      },
    });
    clearTimeout(end.moveTimer);
    end.moveTimer = window.setTimeout(() => {
      if (this.table.pendingAction?.id !== pending.id) return;
      recordWifi('Checking unconfirmed move');
      reset(end);
      this.refresh(end);
    }, 6000);
  }
  viewSaved() {
    if (!this.table.pendingAction) {
      for (const end of this.peers) clearTimeout(end.moveTimer);
      this.moveAttempts = 0;
    }
    this.changed?.();
  }
  private drop(end: Endpoint, problem?: string) {
    if (!this.peers.delete(end)) return;
    reset(end);
    end.peer.close();
    if (this.host && end.id) this.onOffline?.(end.peer.identity!.client);
    this.changed?.();
    if (problem) this.onProblem?.(problem);
  }
  private refresh(end: Endpoint) {
    const peer = end.peer;
    if (!this.peers.has(end)) return;
    if (peer.stopped || peer.stage === 'failed') return this.drop(end, peer.problem);
    if (peer.channel && peer.channel !== end.channel) {
      reset(end);
      const dc = (end.channel = peer.channel);
      dc.binaryType = 'arraybuffer';
      const messages = new Messages();
      dc.addEventListener('message', (e) => {
        if (peer.stopped || peer.channel !== dc) return;
        try {
          const msg = messages.read(e.data);
          if (msg && !this.hidden && !peer.remoteAway && peer.stage === 'linked') this.receive(end, msg);
        } catch {
          recordWifi('Invalid table message');
          this.drop(end, 'The table update was invalid. Pair again.');
        }
      });
    }
    if (this.hidden || peer.remoteAway || peer.stage !== 'linked') reset(end);
    else if (!end.timeout && !end.ready) {
      this.wait(end);
      if (this.host) send(end, { type: 'resync', token: crypto.randomUUID(), match: this.table.id });
      else {
        const hello = {
          type: 'hello',
          scenarios: Object.keys(scenarios),
          match: this.table.id,
          token: (end.token = crypto.randomUUID()),
        } as const;
        send(end, hello);
        end.retry = window.setInterval(() => send(end, hello), 750);
      }
    }
    this.changed?.();
  }
  private receive(end: Endpoint, packet: Wire) {
    const { token, match } = packet;
    const t = this.table;
    if (match !== t.id || !validId(token)) throw Error();
    if (packet.type === 'resync' && !this.host) {
      if (end.retry === undefined) {
        reset(end);
        this.refresh(end);
      }
      return;
    }
    if (packet.type === 'hello' && this.host) {
      if (t.scenario && !packet.scenarios?.includes(t.scenario))
        return this.drop(end, 'Update the joining phone to play this scenario.');
      if (token !== end.token) {
        reset(end);
        this.wait(end);
        end.token = token;
        this.changed?.();
      }
      send(end, { type: 'channel', name: t.channel, scenario: t.scenario, match, token });
      return;
    }
    if (token !== end.token) return;
    if (packet.type === 'channel' && !this.host) {
      if (!validChannel(packet.name) || (t.channel && t.channel !== packet.name)) throw Error();
      if (end.retry === undefined) return;
      if ((packet.scenario !== undefined && !isScenario(packet.scenario)) ||
          (t.version && t.scenario !== packet.scenario)) throw Error('Incompatible scenario.');
      t.scenario = packet.scenario;
      clearInterval(end.retry);
      end.retry = undefined;
      t.channel = packet.name;
      if (!t.version) {
        try {
          commit(t, undefined, 0);
        } catch (e) {
          this.drop(end, (e as Error).message);
          return;
        }
      }
      if (this.join) this.publish(this.join);
      else this.onChannel?.();
    } else if (packet.type === 'event') {
      const msg = packet.data,
        p = msg.payload;
      if (this.host) {
        const client = end.peer.identity!.client;
        if (
          msg.from !== 'guest' ||
          msg.kind !== 'msg' ||
          !msg.peerId ||
          typeof msg.peerId !== 'string' ||
          msg.peerId.length > 64 ||
          (end.id && end.id !== msg.peerId) ||
          p?.clientId !== client
        )
          throw Error();
        if (p.type === 'JOIN_REQUEST') {
          if (end.joined) return;
          end.id = msg.peerId;
          end.joined = true;
          this.joining.set(client, end.peer.identity!.id);
        } else if (!end.ready || !['PLAYER_ACTION', 'CHAT_MESSAGE', 'UPDATE_PROFILE'].includes(p.type ?? ''))
          return;
        if (p.type === 'PLAYER_ACTION') {
          if (
            t.bindings[client] !== end.peer.identity!.id ||
            !packet.actionId ||
            !validId(packet.actionId) ||
            !Number.isSafeInteger(packet.revision) ||
            packet.revision < 1 ||
            typeof p.action?.type !== 'string'
          )
            throw Error();
          if (end.actionId === packet.actionId) return;
          if (end.actionId) throw Error();
          end.actionId = packet.actionId;
        }
        // Never expose an old seat's private route to a guest that reuses
        // a peerId. Only the host generates publisher-side addressing.
        msg.peerId = end.route;
      } else {
        if (
          msg.from !== 'host' ||
          !p ||
          (msg.to && msg.to !== this.join?.peerId) ||
          !Number.isSafeInteger(packet.revision) ||
          packet.revision < t.revision
        )
          throw Error();
        if (p.type === 'JOIN_ACCEPTED') {
          if (p.playerId !== t.client || p.clientId !== t.client) throw Error();
          end.joined = true;
        } else if (p.type !== 'JOIN_REJECTED' && !end.joined) return;
      }
      this.onEvent?.(msg, packet.revision, token, packet.actionId);
    } else if (end.joined && end.accepted && packet.type === (this.host ? 'applied' : 'confirmed')) {
      if (this.host) send(end, { type: 'confirmed', token, match });
      clearTimeout(end.timeout);
      end.ready = true;
      recordWifi('Table seat confirmed');
      if (!this.host) this.sendMove(end);
      this.changed?.();
    }
  }
  current(token: string) {
    return [...this.peers].some((end) => end.token === token && end.joined);
  }
  applied(token: string) {
    if (!this.host)
      for (const end of this.peers)
        if (end.token === token && end.joined) {
          end.accepted = true;
          send(end, { type: 'applied', token, match: this.table.id });
        }
  }
  publish(msg: Envelope) {
    if (this.host !== (msg.from === 'host')) return;
    if (!this.host) {
      if (msg.kind !== 'msg' || msg.payload?.type === 'LEAVE_ROOM') return;
      if (msg.payload?.type === 'JOIN_REQUEST') this.join = msg;
      if (msg.payload?.type === 'PLAYER_ACTION') {
        if (!this.table.pendingAction && msg.payload.action) {
          queueAction(this.table, msg.payload.action);
          this.changed?.();
          for (const end of this.peers) this.sendMove(end);
        }
        return;
      }
    }
    for (const end of this.peers) {
      const token = end.token;
      if (
        !token ||
        (this.host ? !end.joined || (msg.to && end.route !== msg.to) : !end.ready && msg !== this.join)
      )
        continue;
      const client = end.peer.identity!.client;
      if (this.host && msg.payload?.type === 'JOIN_ACCEPTED') {
        if (msg.payload.playerId !== client || msg.payload.clientId !== client || !msg.to)
          throw Error('Wrong player seat.');
        // The publisher emits JOIN_ACCEPTED before the new lobby snapshot.
        // Persist the seat on the host before the guest can commit it.
        if (!this.table.state || !roster(this.table.state).some((p) => p.id === client)) {
          end.pending = msg;
          continue;
        }
        end.accepted = true;
      }
      if (this.host && !end.accepted && msg.payload?.type !== 'JOIN_REJECTED') continue;
      const data = this.host && msg.to ? { ...msg, to: end.id } : msg;
      if (!this.host && msg === this.join) Object.assign(data.payload!, { name: this.table.name });
      let actionId: string | undefined;
      if (
        this.host &&
        end.actionId &&
        msg.to === end.route &&
        (msg.payload?.type === 'ACTION_ERROR' ||
          (msg.payload?.type === 'GAME_STATE' && this.table.receipts?.[client]?.id === end.actionId))
      ) {
        actionId = end.actionId;
        end.actionId = undefined;
      }
      send(end, {
        type: 'event',
        token,
        match: this.table.id,
        revision: this.table.revision,
        data,
        actionId,
      });
    }
  }
  bindSeats(state: Snapshot) {
    if (!this.host) return;
    for (const player of roster(state)) {
      const key = this.joining.get(player.id);
      if (key) {
        this.table.bindings[player.id] = key;
        this.joining.delete(player.id);
      }
    }
  }
  saved() {
    for (const end of this.peers)
      if (end.pending) {
        const msg = end.pending;
        end.pending = undefined;
        this.publish(msg);
      }
  }
  async pair() {
    if (this.full) throw Error('All connections are in use.');
    const t = this.table;
    const check = (phone: Verified) => {
      checkSeat(t, phone);
      // A second pairing can finish before the publisher has saved the first
      // lobby snapshot. Reserve that seat for its authenticated owner too.
      if (!this.host) return;
      const reserved = this.joining.get(phone.client);
      if (
        (reserved && reserved !== phone.id) ||
        [...this.peers].some(
          ({ peer }) => peer.identity?.client === phone.client && peer.identity.id !== phone.id,
        )
      )
        throw Error('That seat belongs to another phone.');
    };
    const peer = await pairGame(this.host, this.lifetime.signal, {
      local: { game: 'catan-web-v2', name: t.name, client: t.client, match: t.id, revision: t.revision },
      check,
      sound: Object.keys(t.bindings).length
        ? (phone) => phone.match === t.id && t.bindings[phone.client] === phone.id
        : undefined,
    });
    if (this.lifetime.signal.aborted) {
      peer.close();
      return;
    }
    const identity = peer.identity!;
    try {
      check(identity);
    } catch (e) {
      peer.close();
      throw e;
    }
    for (const old of this.peers)
      if (!this.host || old.peer.identity?.id === identity.id) {
        reset(old);
        this.peers.delete(old);
        old.peer.close();
      }
    if (!this.host) {
      t.id = identity.match;
      t.bindings[identity.client] = identity.id;
      this.moveAttempts = 0;
    }
    const end: Endpoint = { peer, route: 'bc_' + crypto.randomUUID() };
    this.peers.add(end);
    peer.changed = () => this.refresh(end);
    if (document.hidden) {
      this.hidden = true;
      peer.visibility(true);
    }
    this.refresh(end);
  }
  close(announce = false) {
    this.lifetime.abort();
    for (const end of this.peers) {
      reset(end);
      end.peer.close(announce);
    }
    this.peers.clear();
  }
}
