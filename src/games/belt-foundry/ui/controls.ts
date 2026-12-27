import { depotAt, stationName, stationNear } from './station';
import {
  BOT_RANGE,
  GOOD_INFO,
  GOODS,
  stackSize,
  MODULES,
  PROJECT,
  REASONS,
  aimProblem,
  targetsOn,
  isProtected,
  units,
  usedDepot,
  type OwnShipView,
  type View,
  type Command,
  type Good,
  type Stock,
} from '../shared';
import { credits } from './expedition/offers';
import { button, esc, icon, tool } from './icons';
import { tabs, stepper, meter } from './widgets';
import { pick } from './picker';
import { contents, words } from './presentation';
import { hidden } from './cutaway';
import { badge } from './atlas';
import { cells, label } from './inspection';
import { distance } from './gestures';
import { survival, winning } from './winning';

export const owned = (v: View) =>
  Object.entries(v.ships).flatMap(([key, s]) => (s.own ? [{ id: Number(key), s }] : []));
export const ready = (s: OwnShipView) =>
  !s.derelict && s.activity !== 'foundation' && Object.values(s.modules).some((m) => MODULES[m.type].thrust);
export const weapon = (s: OwnShipView) =>
  Object.values(s.modules).some((m) => MODULES[m.type].weapon && m.type !== 'interceptor');
export const stanceTabs = (s: OwnShipView) => tabs('stance', { attack: 'Auto', defend: 'Defend', hold: 'Hold' }, s.stance);
export const stances = (s: OwnShipView) =>
  stanceTabs(s) +
  '<p>' +
  {
    attack: 'Auto engages nearby rivals.',
    defend: 'Defend returns fire.',
    hold: 'Hold stops firing and clears the target.',
  }[s.stance] +
  '</p>';

export class Contact {
  module?: number;
  constructor(
    readonly target: number,
    readonly sighting: number,
    readonly source: number,
  ) {}
  visible(v: View, id: number) {
    const t = v.ships[this.target];
    return id === this.source && t && !t.own && t.sighting === this.sighting;
  }
  review(v: View, id: number): { problem: string; order?: Command } {
    const s = v.ships[id],
      module = this.module;
    if (!s?.own || !this.visible(v, id)) return { problem: 'Contact lost.' };
    if (module === undefined) return { problem: 'Choose a visible module to target.' };
    const code = aimProblem(v, this.target, module);
    if (code) return { problem: REASONS[code] };
    if (isProtected(v.map, s)) return { problem: 'Leave your protected zone to engage.' };
    if (v.corps[v.seat].truce !== null) return { problem: REASONS.truce };
    if (s.derelict) return { problem: REASONS.noCommand };
    if (!weapon(s)) return { problem: REASONS.noWeapon };
    return { problem: '', order: { type: 'attack', ship: id, target: this.target, module } };
  }
  /** `problem` says why it cannot attack yet, so it stands above the list. */
  body(v: View, problem = '') {
    const t = v.ships[this.target];
    if (!this.visible(v, this.source)) return 'Contact lost.';
    return (
      `<b>${esc(t.name)} · ${esc(v.corps[t.owner]?.name ?? 'Pirates')}</b>` +
      (problem ? `<p class="gold">${esc(problem)}</p>` : '') +
      targetsOn(v, this.target)
        .map((id) => {
          const m = t.modules[id];
          return button(
            'aim:' + id,
            MODULES[m.type].name + ' · ' + m.health + '% · #' + id,
            undefined,
            this.module === id ? 'active' : '',
          );
        })
        .join('') +
      (this.module !== undefined && hidden(t.modules[this.module]?.type ?? 'corridor', t.modules[this.module]) ? '<small>Nobody but its owner sees what is inside.</small>' : '')
    );
  }
}
/** Rival ships this one can attack now, the nearest first. Without any, `problem` says what is in the way. */
export function rivalsFor(v: View, id: number) {
  const s = v.ships[id];
  const near = Object.entries(v.ships)
    .filter(([, t]) => !t.own)
    .sort(([, a], [, b]) => distance(s, a) - distance(s, b));
  const open: number[] = [];
  let problem = near.length ? '' : 'No rival ship in sight. Fly closer to one.';
  for (const [key, t] of near) {
    const contact = new Contact(+key, t.sighting, id);
    [contact.module] = targetsOn(v, +key);
    const { problem: why, order } = contact.review(v, id);
    if (order) open.push(+key);
    problem ||= why;
  }
  return { open, problem: open.length ? '' : problem };
}
/** The room this ship has orders to attack. */
export const aimedAt = (s: OwnShipView) => {
  const w = s.route.find((w) => w.kind === 'attack');
  return w && w.target !== null && w.module !== undefined ? { ship: w.target, module: w.module } : undefined;
};
/** What one of the three rooms takes in this match. The seed picks it. */
const needs = (bom: Stock) =>
  `<ul class="needs">${GOODS.filter((g) => bom[g]).map((g) => `<li>${badge(g)}<b>${bom[g]}</b> ${esc(GOOD_INFO[g].name)}</li>`).join('')}</ul>`;
/** One line for everybody, so that the whole race is in sight above the conditions. */
const standings = (v: View, seats: number[]) =>
  `<ol class="race">${seats
    .map((seat) => {
      const { name, project } = v.corps[seat];
      return `<li><span class="${seat === v.seat ? 'mint' : ''}">${esc(name)}</span>${PROJECT.map((t) => meter(project[t].installed, project[t].needed, `${name}, ${MODULES[t].name}`)).join('')}<b>${PROJECT.filter((t) => project[t].running).length}/${PROJECT.length}</b></li>`;
    })
    .join('')}</ol>`;
/** How far everybody is. During a match others only show how much of each room is there. */
export function project(v: View) {
  const seats = [
    v.seat,
    ...Object.keys(v.corps)
      .map(Number)
      // The practice target is not in the race.
      .filter((n) => n !== v.seat && !v.practice),
  ];
  return (
    (v.result ? '' : `${standings(v, seats)}<h3>How to win</h3>${winning}${v.practice ? '' : `<small>${survival}</small>`}`) +
    seats
      .map((seat) => {
        const c = v.corps[seat];
        return (
          `<h3>${esc(c.name)}${seat === v.seat ? ' · You' : ''}${c.conceded ? ' · Conceded' : ''}</h3>` +
          PROJECT.map((t) => {
            const p = c.project[t];
            return `<div class="row"><span>${MODULES[t].name}</span><span class="${p.running ? 'mint' : ''}">${p.running ? 'Online' : p.built ? 'Offline' : p.installed + '/' + p.needed}</span></div>${meter(p.installed, p.needed, t)}
        ${seat !== v.seat ? '' : p.left
          ? (units(p.left) ? '<small>Still needed</small>' + needs(p.left) : '') +
            (p.incoming && units(p.incoming) ? '<small>On the way · ' + contents(p.incoming) + '</small>' : '')
          : '<small>Full build cost</small>' + needs(v.project.bom[t])}`;
          }).join('')
        );
      })
      .join('')
  );
}
type Endpoint = number | 'depot';
function title(v: View, id: Endpoint, station?: number) {
  return id === 'depot' ? (station === undefined ? 'Depot' : stationName(v, station)) : esc(v.ships[id]?.name ?? 'Lost ship');
}
/** One stack accepts one kind. Reserve enough stacks for everything already on
 * the way, including other kinds that will occupy a currently empty stack. */
export function spaceFor(ship: OwnShipView, good: Good) {
  let space = 0;
  for (const m of Object.values(ship.modules)) {
    const bins = m.storage;
    if (!bins || m.leaving || m.health < 30 || (bins.allow && !bins.allow.includes(good))) continue;
    const counts: Stock = { ...bins.incoming };
    for (const stack of bins.stacks) {
      if (stack) counts[stack[0]] = (counts[stack[0]] ?? 0) + stack[1];
    }
    let slots = bins.stacks.length;
    for (const other of GOODS) if (other !== good) slots -= Math.ceil((counts[other] ?? 0) / stackSize(other));
    space += Math.max(0, slots * stackSize(good) - (counts[good] ?? 0));
  }
  return space;
}
function store(v: View, id: Endpoint, good: Good, station: number) {
  if (id === 'depot') {
    const d = v.me.depot;
    return { ...depotAt(v, station), incoming: d.incoming, free: d.capacity - usedDepot(d), size: d.capacity };
  }
  const s = v.ships[id];
  if (!s?.own) return;
  const a = s.cargo;
  return {
    ...a,
    incoming: units(a.incoming),
    free: spaceFor(s, good),
    size: a.slots * a.size,
  };
}
const free = (s: { stock: Stock; held: Stock }, g: Good) => Math.max(0, (s.stock[g] ?? 0) - (s.held[g] ?? 0));

export class Haul {
  peer: Endpoint = 'depot';
  receive = false;
  good: Good = 'steel';
  n = 1;
  /** The station that is meant while the ship is at none. */
  station?: number;
  /** Bots carry to the station the ship is at, whatever was looked at before. */
  private at(v: View, id: number) {
    const s = v.ships[id];
    if (v.colony && this.station !== undefined) return this.station;
    return (s?.own ? s.near.station : null) ?? this.station ?? stationNear(v, id);
  }
  maximum(v: View, id: number) {
    const at = this.at(v, id);
    if (this.peer === 'depot' && v.map.stations[at]?.colony) return 0;
    const [from, to] = this.receive
      ? [store(v, this.peer, this.good, at), store(v, id, this.good, at)]
      : [store(v, id, this.good, at), store(v, this.peer, this.good, at)];
    return from && to ? Math.max(0, Math.min(100000, free(from, this.good), to.free)) : 0;
  }
  command(id: number): Command {
    const [from, to] = this.receive ? [this.peer, id] : [id, this.peer];
    return { type: 'transfer', from, to, goods: { [this.good]: this.n } };
  }
  html(v: View, id: number, ship: OwnShipView) {
    const other = this.peer;
    const at = this.at(v, id);
    const a = store(v, id, this.good, at)!,
      b = store(v, other, this.good, at);
    const near = other === 'depot' ? ship.near.station !== null : ship.near.ships.includes(other);
    const range = (near: boolean) => `<small class="${near ? 'mint' : 'coral'}">${near ? 'In range' : 'Out of range'}</small>`;
    const controls = `<div class="row field"><span>With</span>${pick(
      'peer',
      'Transfer with',
      [
        { value: 'depot', label: stationName(v, at), icon: icon('depot'), note: range(ship.near.station !== null) },
        ...owned(v)
          .filter((o) => o.id !== id)
          .map((o) => ({
            value: String(o.id),
            label: o.s.name,
            icon: icon('ship'),
            note: range(ship.near.ships.includes(o.id)),
          })),
      ],
      String(other),
    )}</div>`;
    if (!b) return controls + '<p>Pick a destination.</p>';
    const [from, to] = this.receive ? [b, a] : [a, b];
    const available = free(from, this.good);
    return (
      controls +
      `<small class="${near ? 'mint' : 'coral'}">${near ? 'In range' : 'Out of range · move closer to transfer'} · ${cells(BOT_RANGE)} from airlock</small>
      ${tabs('direction', { send: 'Send', receive: 'Receive' }, this.receive ? 'receive' : 'send')}
      <div class="row">${label(this.good)}${stepper('amount', 'Quantity', this.n, 1, 100000)}</div>
      <div class="row"><p>${available} free · ${to.free ? 'Room for ' + to.free : 'No compatible space'} at destination</p>${button('maximum', 'Max', undefined, '', !this.maximum(v, id))}</div>
      <div class="row"><b>${title(v, id)}</b><b>${title(v, other, at)}</b></div>
      <div class="row">${[a, b].map((d) => `<small>${units(d.stock)}/${d.size} · ${d.incoming} in</small>`).join('')}</div>
      <small>Free units · reserved</small>
      ${GOODS.filter((g) => g === this.good || a.stock[g] || b.stock[g])
        .map(
          (g) =>
            `<button class="stock-pair ${this.good === g ? 'active' : ''}" data-do="cargoItem:${g}"><span>${free(a, g)} · ${a.held[g] ?? 0}</span><span>${label(g)}</span><span>${free(b, g)} · ${b.held[g] ?? 0}</span></button>`,
        )
        .join('')}
      ${transfers(v)}`
    );
  }
  /** What to do next. It stays in sight, however long the list of goods is. */
  foot(v: View, id: number, ship: OwnShipView) {
    const near = this.peer === 'depot' ? ship.near.station !== null : ship.near.ships.includes(this.peer);
    const most = Math.min(100000, this.maximum(v, id));
    const valid = near && Number.isInteger(this.n) && this.n > 0 && this.n <= most;
    return (
      (this.peer === 'depot' && !near ? button('approach', 'Fly to ' + (v.map.stations.length > 1 ? stationName(v, this.at(v, id)) : 'depot'), 'move', 'go', !ready(ship)) : '') +
      button('sendTransfer', (this.receive ? 'Receive ' : 'Send ') + this.n + ' ' + GOOD_INFO[this.good].name, 'trade', near ? 'go' : '', !valid)
    );
  }
}
export function transfers(v: View) {
  return Object.entries(v.me.transfers)
    .map(
      ([id, t]) =>
        `<div class="rule"><div class="row"><b>${title(v, t.from, t.station)} → ${title(v, t.to, t.station)}</b>${tool('cancelTransfer:' + id, 'Cancel transfer', 'close')}</div><p>${!units(t.carried) && !units(t.left) ? 'Complete' : words(t.state)} · ${t.moved} delivered${t.deal ? ' · ' + credits(t.deal.cash) + (t.deal.side === 'buy' ? ' paid' : ' received') : ''}<br>Carrying · ${contents(t.carried)}<br>Left · ${contents(t.left)}</p></div>`,
    )
    .join('');
}
