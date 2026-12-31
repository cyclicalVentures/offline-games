import { keepTogether, launchStratego, meetGame } from '../../lobby/room';
import { GameRoute } from '../../lobby/route';
import { loadPlayerId } from '../../settings';
import { keepScreenAwake } from '../../transport/wifi/awake';
import { play, project, type Match, type Order, type View } from './rules';
import { accept, persist, receiveView, request, seatFor, snapshot, type Host, type Save } from './table';

const encoder = new TextEncoder(), decoder = new TextDecoder();
const send = (route: GameRoute, packet: unknown) => route.send(encoder.encode(JSON.stringify(packet)));
const unsaved = 'Could not save on this phone. Check available storage and try again.';

/** The shared lobby owns every route, including recovery and standby. Only
 * the host persists the authority. Guests receive freshly projected views. */
export class RidgeRoom {
  private life = new AbortController();
  private routes = new Set<GameRoute>();
  private synced = new Set<GameRoute>();
  private retry?: number;
  private table: Save;
  view?: View;
  problem = '';

  constructor(table: Save, private changed: () => void) {
    this.table = table;
    const host = table.role === 'host', { signal } = this.life;
    this.view = table.role === 'host' ? project(table.state, 0) : table.view;
    keepScreenAwake(signal);
    keepTogether(host, () => [table.peer], signal);
    meetGame({
      host, signal,
      include: (id) => host || id === table.peer.id,
      options: {
        local: { game: 'stratego-v1', client: String(loadPlayerId()), match: table.id, name: table.name, revision: 0 },
        check(phone) {
          if (phone.match !== table.id || (!host && phone.id !== table.peer.id) ||
            (phone.id === table.peer.id && phone.client !== table.peer.client))
            throw Error('Rejoin with the same phone and save.');
        },
      },
      got: (phone) => this.attach(new GameRoute(phone)),
      nearby: (_, problem) => {
        if (problem) this.problem = problem;
        this.changed();
      },
    });
    if (host) launchStratego(table.id, signal);
  }

  get host() { return this.table.role === 'host'; }
  get signal() { return this.life.signal; }
  get id() { return this.table.id; }
  get peer() { return this.table.peer; }
  get pending() { return this.table.role === 'guest' && !!this.table.pending; }
  get connected() {
    return [...this.synced].some((r) => r.up && r.identity?.id === this.peer.id);
  }

  private attach(route: GameRoute) {
    for (const old of this.routes) {
      if (old.identity?.id !== route.identity?.id) continue;
      this.routes.delete(old);
      this.synced.delete(old);
      old.close();
    }
    this.routes.add(route);
    let generation = -1;
    route.receive = (bytes) => {
      if (!this.routes.has(route) || bytes.length > (this.host ? 512 : 16384)) return;
      try {
        const packet = JSON.parse(decoder.decode(bytes));
        if (!packet || packet.match !== this.id) return;
        const table = this.table;
        if (table.role === 'host') {
          const phone = route.identity!;
          if (packet.type === 'sync') {
            this.synced.add(route);
            send(route, snapshot(table, phone));
          } else if (packet.type === 'order' && this.synced.has(route) && seatFor(table, phone) === 1) {
            const state = accept(table, phone, packet);
            if (!state || !this.commit(table, state, packet.revision))
              send(route, snapshot(table, phone, Number(packet.revision)));
          }
        } else {
          const updated = receiveView(table, packet);
          if (!updated) return;
          this.synced.add(route);
          this.problem = '';
          if (table.pending && !updated.pending && table.pending.revision === updated.view!.revision)
            this.problem = 'Order declined. Check the position and try again.';
          this.view = updated.view;
          this.table = updated;
          try { persist(updated); } catch { this.problem = unsaved; }
          clearTimeout(this.retry);
          if (updated.pending) this.transmit();
        }
        this.changed();
      } catch {
        // Never log game traffic, including invalid orders.
        route.fail();
      }
    };
    route.changed = () => {
      if (!route.up || route.route !== generation) this.synced.delete(route);
      if (route.lost) this.routes.delete(route);
      else if (route.up && generation !== route.route) {
        generation = route.route;
        if (!this.host) this.transmit();
      }
      this.changed();
    };
    route.changed();
  }

  private transmit() {
    clearTimeout(this.retry);
    if (this.table.role !== 'guest') return;
    for (const route of this.routes) {
      if (!route.up) continue;
      const order = this.synced.has(route) && this.table.pending;
      send(route, order || { type: 'sync', match: this.id });
      this.retry = window.setTimeout(() => this.transmit(), order ? 3000 : 1000);
    }
  }

  private commit(table: Host, state: Match, receipt?: number) {
    const next = { ...table, state };
    try { persist(next); } catch {
      this.problem = unsaved;
      return false;
    }
    this.table = next;
    this.view = project(state, 0);
    this.problem = '';
    // Rearrangements are private, including their cadence and count.
    const edit = !state.ready.every(Boolean) && table.state.ready.every((ready, i) => ready === state.ready[i]);
    for (const route of this.synced) {
      const phone = route.identity!;
      const reply = seatFor(next, phone) === 1 ? receipt : undefined;
      if (!edit || reply !== undefined) send(route, snapshot(next, phone, reply));
    }
    return true;
  }

  submit(order: Order) {
    if (!this.view || this.pending || this.view.seat === 'watch') return;
    this.problem = '';
    if (this.table.role === 'host') {
      const next = play(this.table.state, 0, order);
      if (next) this.commit(this.table, next);
    } else if (this.connected) {
      const pending = request(this.id, this.view, order);
      const updated = { ...this.table, pending };
      try {
        persist(updated);
        this.table = updated;
        this.transmit();
      } catch { this.problem = unsaved; }
    }
    this.changed();
  }

  close() {
    this.life.abort();
    clearTimeout(this.retry);
    for (const route of this.routes) route.close(true);
    this.routes.clear();
    this.synced.clear();
  }
}
