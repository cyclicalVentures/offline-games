import type { Player } from '../contract';
import { fnv1a } from '../state-hash';
import type { Action, Board, Bot, Order, RoundReport, Ship, Site } from './model';
import { depart, settlePorts } from './outposts';
import { workFourBeats } from './work';

export const ACTIONS = ['Stand by', 'Secure', 'Hoist'] as const;
export const CAPTAINS = ['Blue', 'Gold', 'Coral', 'Jade', 'Violet', 'Azure'];
export type { Action, Order, RoundReport } from './model';

export class OpeningWatch implements Board {
  round = 1;
  done = false;
  sites: Site[] = [];
  ships: Ship[] = [];
  bots: Bot[] = [];
  edges: [number, number][] = [];
  orders: (Order | null)[] = [];
  reports: RoundReport[] = [];

  reset() {
    this.round = 1; this.done = false;
    this.sites = []; this.ships = []; this.bots = []; this.edges = []; this.orders = []; this.reports = [];
  }
  start(players: Player[]) {
    this.reset();
    const n = players.length;
    if (n < 2 || n > 6 || players.some((p, i) => p.slot !== i)) throw new Error('Choose two to six consecutive captain seats.');
    for (const p of players) {
      const home = 3 * p.slot;
      this.ships.push({ slot: p.slot, name: p.name, site: home, titanium: 2, energy: 2, socket: false, vp: 0, madeEnergy: false, madeTitanium: false });
      for (const kind of ['Home', 'Yard', 'Station'] as const) {
        this.sites.push({ name: `${kind} ${p.slot + 1}`, kind, owner: kind === 'Home' ? p.slot : null, titanium: 0, energy: 0 });
      }
      this.edges.push([home, home + 1], [home, home + 2], [home + 1, home + 2], [home + 2, 3 * ((p.slot + 1) % n) + 1], [home + 2, 3 * n]);
      for (const room of ['Hold', 'Engine', 'Winch', 'Signal Room'] as const)
        this.bots.push({ id: this.bots.length + 1, ship: p.slot, shore: null, room, cell: false });
    }
    this.sites.push({ name: 'Lighthouse', kind: 'Lighthouse', owner: null, titanium: 0, energy: 0 });
    this.sites.forEach((s, site) => {
      if (s.kind === 'Yard' || s.kind === 'Station')
        for (let i = 0; i < 2; i++) this.bots.push({ id: this.bots.length + 1, ship: null, shore: site, room: 'Hold', cell: false });
    });
    this.orders = players.map(() => null);
  }

  onShip(slot: number) { return this.bots.filter(b => b.ship === slot); }
  ashore(site: number) { return this.bots.filter(b => b.shore === site); }
  outpost(site: number) { return this.sites[site]?.kind === 'Yard' || this.sites[site]?.kind === 'Station'; }
  courses(slot: number): number[] {
    const site = this.ships[slot].site;
    const other = this.edges.flatMap(([a, b]) => a === site ? [b] : b === site ? [a] : []);
    return [site, ...other.filter(i => this.sites[i].kind !== 'Home' || this.sites[i].owner === slot)];
  }
  actions(site: number): Action[] {
    if (this.outpost(site)) return [1, 0];
    return this.round === 2 && this.sites[site]?.kind === 'Lighthouse' ? [2, 0] : [0];
  }
  legal(slot: number, order: Order): boolean {
    return !this.done && !!this.ships[slot] && !this.orders[slot] && order.round === this.round
      && [order.leave, order.post].every(count => Number.isInteger(count) && count >= 0 && count <= 2)
      && this.courses(slot).includes(order.dest) && this.actions(order.dest).includes(order.action);
  }

  lock(slot: number, order: Order): boolean {
    if (!this.legal(slot, order)) return false;
    this.orders[slot] = { round: order.round, dest: order.dest, action: order.action, leave: order.leave, post: order.post };
    if (this.orders.every(Boolean)) this.resolve();
    return true;
  }

  private resolve() {
    const orders = this.orders as Order[];
    const report: RoundReport = { round: this.round, events: [], shifts: this.ships.map(() => []) };
    const production = depart(this, orders);
    const contested = workFourBeats(this, orders, report);
    settlePorts(this, production, contested, orders, report);
    if (!report.events.length) report.events.push('All flags and scores held.');
    this.reports.push(report);
    this.orders = this.ships.map(() => null);
    if (this.round === 2) this.done = true; else this.round++;
  }

  hash(): number {
    const state = [this.round, this.done, this.ships, this.sites, this.bots, this.orders];
    return fnv1a(new TextEncoder().encode(JSON.stringify(state)));
  }
}
