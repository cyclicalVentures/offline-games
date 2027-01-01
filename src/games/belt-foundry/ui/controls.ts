import { completed, deliveredRow } from './repeat-transfer';
import { carriers, freightDraft } from './repeat-route';
import { splitAction } from './action-group';
import { visibleName } from './identity';
import { depotAt, exchangesOf, stationName, stationNear } from './station';
import {
  BOT_RANGE,
  DEPOT_BOTS,
  GOOD_INFO,
  GOODS,
  goodsIn,
  stackSize,
  MODULES,
  PROJECT,
  isProject,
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
  type TransferView,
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
import { projectProblem } from './fleet-attention';

export const owned = (v: View) =>
  Object.entries(v.ships).flatMap(([key, s]) => (s.own ? [{ id: Number(key), s }] : []));
export const ready = (s: OwnShipView) =>
  !s.derelict && s.activity !== 'foundation' && Object.values(s.modules).some((m) => MODULES[m.type].thrust);
export const weapon = (s: OwnShipView) =>
  Object.values(s.modules).some(m => (MODULES[m.type].weapon && m.type !== 'interceptor') ||
    (MODULES[m.type].drill && m.on && !m.leaving && m.health >= 30));
export const stanceTabs = (s: OwnShipView) => tabs('stance', { attack: 'Auto', defend: 'Defend', hold: 'Hold' }, s.stance);
export const stances = (s: OwnShipView) =>
  stanceTabs(s) +
  '<p>' +
  {
    attack: 'Auto engages nearby rivals.',
    defend: 'Defend returns fire.',
    hold: 'Hold stops firing and clears the target.',
  }[s.stance] +
  (Object.values(s.modules).some(m => MODULES[m.type].drill) ? ' Drills need an Attack order.' : '') +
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
      `<b>${esc(visibleName(v, this.target)!)}</b>` +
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
  // A manual course has no attack waypoint. The owner still has a target.
  const attack = s.combat?.attack;
  if (attack) return { ship: attack.ship, module: attack.module };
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
// Each hull must run the three different rooms together. The host owns the
// standings and result. Count only the staffed, energised rooms here.
export function warpReadiness(v: View) {
  if (v.practice || v.result || v.colony) return '';
  const ships = owned(v).flatMap(({ id, s }) => {
    const rooms = Object.entries(s.modules).filter(([, m]) => isProject(m.type) && !m.leaving);
    if (!rooms.length) return [];
    const running = new Set(rooms.flatMap(([, m]) =>
      m.on && m.health >= 30 && m.energy?.stored && m.staff && m.staff.have >= m.staff.need ? [m.type] : []));
    const first = rooms.find(([, m]) => !running.has(m.type));
    const name = esc(s.name);
    const count = running.size + '/' + PROJECT.length + ' online';
    if (!first) return [`<small>${name} · ${count}</small>`];
    const [part, m] = first;
    const reason = projectProblem(m) || 'Check staffing and power';
    return [`<button class="check-work" data-do="checkWarp:${id}:${part}"><span>${name} · ${count}
      <small>${esc(MODULES[m.type].name)} · ${esc(reason)}</small></span>${icon('next')}</button>`];
  });
  return ships.length ? ships.join('') + (ships.length > 1 ? '<small>All three rooms must run on the same ship.</small>' : '') : '';
}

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
    (v.result ? '' : `${standings(v, seats)}${warpReadiness(v)}<h3>How to win</h3>${winning}${v.practice ? '' : `<small>${survival}</small>`}`) +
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
export function spaceFor(ship: Pick<OwnShipView, 'modules'>, good: Good) {
  let space = 0;
  for (const m of Object.values(ship.modules)) {
    const bins = m.storage;
    if (!bins || bins.blocked || m.leaving || m.health < 30 || (bins.allow && !bins.allow.includes(good))) continue;
    const counts: Stock = { ...bins.incoming };
    for (const stack of bins.stacks) {
      if (stack) counts[stack[0]] = (counts[stack[0]] ?? 0) + stack[1];
    }
    let slots = bins.stacks.length;
    for (const other of GOODS) if (other !== good) slots -= Math.ceil((counts[other] ?? 0) / Math.min(bins.size, stackSize(other)));
    space += Math.max(0, slots * Math.min(bins.size, stackSize(good)) - (counts[good] ?? 0));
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

export const inRangeFirst = (a: { reachable: boolean }, b: { reachable: boolean }) =>
  Number(b.reachable) - Number(a.reachable);

export class Haul {
  peer: Endpoint = 'depot';
  receive = false;
  good: Good = 'steel';
  n = 1;
  /** The station that is meant while the ship is at none. */
  station?: number;
  private amounts = new Map<string, number>();
  private selected = new Map<string, Good>();
  private route = '';
  private routeFor(id: number) {
    return [id, this.peer, this.station, this.receive].join('/');
  }
  private review?: { route: string; good: Good; qty: number };

  /** Reopen a single delivered good in the regular editable transfer form. Never submit here. */
  repeat(v: View, ship: number, id: number, good: Good) {
    const load = completed(v, ship, id, good);
    if (!load || this.pending && v.tick <= this.pending.tick) return;
    this.peer = load.peer;
    this.station = load.station;
    this.receive = load.receive;
    this.pinned = false;
    this.select(good, ship);
    this.review = { route: this.routeFor(ship), good, qty: load.qty };
    this.sync(ship, this.options(v, ship));
    this.edit(load.qty);
  }

  /** Show the last route for this ship when reopening Transfer. */
  recent(v: View, ship: number) {
    if (this.pinned || this.review || this.active(v, ship) || this.delivered(v, ship)) return '';
    const last = completed(v, ship);
    return last ? deliveredRow(v, last.t, last.good) : '';
  }

  private delivered(v: View, ship: number) {
    const p = this.pending;
    if (p && p.draft === this.draft && !this.review && p.route === this.routeFor(ship) && p.good === this.good)
      return completed(v, ship, p.transfer, p.good);
  }

  private finished(v: View, ship: number) {
    const done = this.delivered(v, ship);
    return done ? deliveredRow(v, done.t, done.good) : '';
  }

  /** Keep the chosen quantity when stock changes. Offer Max only as an explicit edit. */
  reviewAction(v: View, ship: number, near: boolean, busy = false) {
    if (!this.review) return this.finished(v, ship);
    const { good, qty } = this.review;
    const limit = this.maximum(v, ship);
    const source = store(v, this.receive ? this.peer : ship, good, this.at(v, ship));
    const left = source ? free(source, good) : 0;
    const fits = this.n <= limit;
    const detail = !near ? 'Out of range' : !fits ? left + ' free · limit ' + limit : left + ' free';
    return `<div class="haul-review"><span><b>Last · ${qty} ${GOOD_INFO[good].name}</b>
      <small class="${near && fits ? 'mint' : 'gold'}">${detail}</small></span>
      ${button('sendTransfer', (this.receive ? 'Receive ' : 'Send ') + this.n + ' ' + GOOD_INFO[good].name, undefined, 'go', busy || !near || !fits || !this.n)}</div>`;
  }

  readyToSend(v: View, ship: number) {
    const s = v.ships[ship];
    if (!s?.own || this.active(v, ship) || this.delivered(v, ship)) return false;
    const near = this.peer === 'depot' ? s.near.station === this.at(v, ship) : s.near.ships.includes(this.peer);
    return near && Number.isInteger(this.n) && this.n > 0 && this.n <= this.maximum(v, ship);
  }

  private draft = 0;
  private pending?: { transfer: number; tick: number; route: string; good: Good; draft: number };
  /** A guest may receive the receipt before the projection containing its job. */
  receipt(ship: number) {
    const route = this.routeFor(ship), good = this.good, draft = this.draft;
    return (transfer: number, tick: number) => {
      if (draft === this.draft && this.review?.route === route && this.review.good === good) this.review = undefined;
      this.pending = { transfer, tick, route, good, draft };
    };
  }

  active(v: View, ship: number) {
    const { pending, receive, peer, good } = this;
    const same = pending && pending.route === this.routeFor(ship) && pending.good === good;
    if (same && pending.tick >= v.tick && !v.me.transfers[pending.transfer])
      return { id: String(pending.transfer), html: '<b role="status" class="haul-progress">Queued · Waiting for bots</b>' };
    // The first view can arrive several ticks after the receipt. Follow this
    // load until an explicit quantity edit or cargo selection starts another.
    const current = same && pending.draft === this.draft && v.me.transfers[pending.transfer];
    if (!current && (!pending || v.tick > pending.tick) && this.maximum(v, ship) > 0) return;
    const from = receive ? peer : ship, to = receive ? ship : peer;
    for (const [id, t] of Object.entries(v.me.transfers)) {
      if (current && t !== current) continue;
      if (t.deal || t.sale || t.automatic !== undefined || t.from !== from || t.to !== to ||
          (peer === 'depot' && (t.station ?? 0) !== this.at(v, ship)) ||
          !(t.manifest?.[good] || t.left[good] || t.carried[good])) continue;
      const carried = units(t.carried), left = units(t.left);
      const status = !carried && !left ? 'Finishing delivery' : t.state === 'moving' ? carried + ' with bots · ' + left + ' to collect' : words(t.state);
      const total = t.moved + carried + left;
      return { id, html: `<div class="haul-progress" data-key="haul-${id}">
        <div role="status"><b>${t.moved}/${total} ${t.manifest && Object.keys(t.manifest).length === 1 ? GOOD_INFO[good].name : 'units'} delivered</b><small>${status}${depotHelp(t)}</small></div>
        ${button('cancelTransfer:' + id, 'Cancel', undefined, 'danger')}</div>` };
    }
  }

  /** A new resource starts at Max. Revisiting a resource or direction restores the player's own edit. */
  sync(id: number, options: { good: Good; max: number }[]) {
    this.route = this.routeFor(id);
    const previous = this.selected.get(this.route);
    this.good = previous ?? options.find((o) => o.good === this.good)?.good ?? options[0]?.good ?? this.good;
    if (options.length) this.selected.set(this.route, this.good);
    const max = options.find((o) => o.good === this.good)?.max ?? 0;
    if (this.review && (this.review.route !== this.route || this.good !== this.review.good)) this.review = undefined;
    const chosen = this.amounts.get(this.route + '/' + this.good);
    this.n = this.review ? chosen ?? this.review.qty : Math.min(max, chosen ?? max);
  }
  select(g: Good, id?: number) {
    this.draft++;
    this.good = g;
    this.selected.set(id === undefined ? this.route : this.routeFor(id), g);
  }
  edit(n: number, v?: View, ship?: number) {
    // Editing the amount after a handover is also an explicit review. Keep
    // that edit instead of forcing Repeat to overwrite it with the old lot.
    const done = v && ship !== undefined && this.delivered(v, ship);
    this.draft++;
    if (done) this.review = { route: this.route, good: done.good, qty: done.qty };
    this.n = n;
    this.amounts.set(this.route + '/' + this.good, n);
  }
  options(v: View, id: number) {
    return goodsIn(v.mode).map((good) => ({ good, max: this.maximum(v, id, good) }))
      .filter(o => o.max || this.review?.route === this.routeFor(id) && this.review.good === o.good)
      .sort((a, b) => b.max - a.max);
  }
  /** Keep a pickup opened from My orders when the player explicitly flies there. */
  pinned = false;
  private at(v: View, id: number) {
    const s = v.ships[id];
    return this.station ?? (s?.own ? s.near.station : null) ?? stationNear(v, id);
  }
  maximum(v: View, id: number, good = this.good) {
    const at = this.at(v, id);
    const ship = v.ships[id];
    if (this.peer === 'depot' && (v.map.stations[at]?.colony || !ship?.own)) return 0;
    const [from, to] = this.receive
      ? [store(v, this.peer, good, at), store(v, id, good, at)]
      : [store(v, id, good, at), store(v, this.peer, good, at)];
    return from && to ? Math.max(0, Math.min(100000, free(from, good), to.free)) : 0;
  }
  command(id: number, v: View): Command {
    if (this.peer === 'depot' && !v.practice) {
      const station = this.at(v, id);
      return this.receive ? { type: 'pickup', station, ship: id, good: this.good, qty: this.n } :
        { type: 'unload', station, loads: [{ ship: id, goods: { [this.good]: this.n } }] };
    }
    const [from, to] = this.receive ? [this.peer, id] : [id, this.peer];
    return { type: 'transfer', from, to, goods: { [this.good]: this.n } };
  }
  html(v: View, id: number, ship: OwnShipView) {
    const other = this.peer;
    const at = this.at(v, id);
    const options = this.options(v, id);
    this.sync(id, options);
    const a = store(v, id, this.good, at)!,
      b = store(v, other, this.good, at);
    const near = other === 'depot' ? ship.near.station === at : ship.near.ships.includes(other);
    const range = (near: boolean) => `<small class="${near ? 'mint' : 'coral'}">${near ? 'In range' : 'Out of range'}</small>`;
    const controls = pick(
      'peer',
      'Transfer with',
      [
        ...exchangesOf(v).map((_, i) => ({
          value: 'depot:' + i, label: stationName(v, i), icon: icon('depot'), reachable: ship.near.station === i, note: range(ship.near.station === i),
        })),
        ...owned(v)
          .filter((o) => o.id !== id)
          .map((o) => ({
            value: String(o.id),
            label: o.s.name,
            icon: icon('ship'),
            reachable: ship.near.ships.includes(o.id), note: range(ship.near.ships.includes(o.id)),
          })),
      ].sort(inRangeFirst),
      other === 'depot' ? 'depot:' + at : String(other),
    );
    if (!b) return controls + '<p>Pick a destination.</p>';
    const max = this.maximum(v, id);
    const empty = this.receive ? 'No free goods fit aboard.' : 'No free cargo fits at this destination.';
    return (
      `<div class="haul-grid"><div class="stack">${controls}${this.recent(v, id)}</div>
        <div class="stack haul-count"><div class="line haul-way">${tabs('direction', { send: 'Send', receive: 'Receive' }, this.receive ? 'receive' : 'send')}
          ${other === 'depot' && !v.practice && !this.receive ? button('bulk:' + at, 'Bulk') : ''}</div>
          ${max ? `<div class="row">${stepper('amount', 'Quantity', this.n, 1, max)}${button('maximum', 'Max')}</div>` : ''}
          <small class="${near ? 'mint' : 'coral'}">${near ? (other === 'depot' ? 'Depot bots in range' : 'In range') : this.receive && max ? 'Ready for pickup · Out of range' : 'Out of range'} · ${cells(BOT_RANGE)} from airlock</small>
          ${max ? `<b>${GOOD_INFO[this.good].name} · ${max} available</b>
            <small>${title(v, id)} · ${free(a, this.good)} free · ${a.held[this.good] ?? 0} reserved</small>
            <small>${title(v, other, at)} · ${free(b, this.good)} free · ${b.held[this.good] ?? 0} reserved</small>`
            : options.length ? '<small>Choose available cargo.</small>' : ''}
        </div>
        <div class="stack">${options.map(({ good: g, max }) =>
          `<button class="row ${this.good === g ? 'active' : ''}" data-do="cargoItem:${g}" aria-pressed="${this.good === g}">
            <span class="line">${label(g)}</span><small>${max} available</small></button>`
        ).join('') || '<p>' + empty + '</p>'}</div>
      </div>${transfers(v, false, this.active(v, id)?.id)}`
    );
  }
  /** A transfer can be out of bot range and still describe a valid freight run.
   * The carrier must be separate from both endpoints. Keep the source's other
   * free units in reserve and let the player review the minimum per trip. */
  private freight(v: View, ship: number) {
    const { good, n, receive, peer } = this;
    if (v.practice || this.review || this.pinned || this.route !== this.routeFor(ship) ||
        !Number.isInteger(n) || n < 1 || n > this.maximum(v, ship) || this.active(v, ship) || this.delivered(v, ship)) return;
    const other = peer === 'depot' ? { station: this.at(v, ship) } : { ship: peer };
    const load = { from: receive ? other : { ship }, to: receive ? { ship } : other, goods: { [good]: n } };
    const ships = carriers(v, load, good).filter(id => {
      const h = v.ships[id];
      return h.own && ready(h);
    });
    const fit = ships.filter(id => v.ships[id].own && spaceFor(v.ships[id], good) >= n);
    const available = fit.length ? fit : ships;
    const carrier = available.find(id => v.ships[id].own && v.ships[id].courier) ?? available[0];
    if (carrier !== undefined) return { load, carrier };
  }

  /** Recheck the live ship and good bound to the button. Never silently switch carriers. */
  planFreight(v: View, ship: number, carrier: number, good: Good) {
    const offer = this.freight(v, ship);
    if (offer?.carrier === carrier && this.good === good) return freightDraft(v, offer.load, good, carrier);
  }

  transferAction(v: View, ship: number, primary: string, busy: boolean) {
    const offer = this.freight(v, ship);
    if (!offer) return primary;
    const { carrier } = offer;
    const label = 'Freight · Plan recurring trips with ' + v.ships[carrier].name;
    return splitAction('Transfer ' + GOOD_INFO[this.good].name, primary,
      `<button type="button" class="plan-freight" data-do="planFreight:${carrier}:${this.good}"
        aria-label="${esc(label)}"${busy ? ' disabled' : ''}>${icon('route')}<span>Freight</span></button>`);
  }

  /** What to do next. It stays in sight, however long the list of goods is. */
  foot(v: View, id: number, ship: OwnShipView, busy = false) {
    const near = this.peer === 'depot' ? ship.near.station === this.at(v, id) : ship.near.ships.includes(this.peer);
    const progress = this.active(v, id);
    const most = Math.min(100000, this.maximum(v, id));
    const valid = near && Number.isInteger(this.n) && this.n > 0 && this.n <= most;
    const status = progress?.html || this.reviewAction(v, id, near, busy);
    const label = most ? (this.receive ? 'Receive ' : 'Send ') + this.n + ' ' + GOOD_INFO[this.good].name : 'No cargo selected';
    return (
      (this.peer === 'depot' && !near ? button('approach', 'Fly to ' + (v.map.stations.length > 1 ? stationName(v, this.at(v, id)) : 'depot'), 'move', 'go', !ready(ship)) : '') +
      (status || this.transferAction(v, id, button('sendTransfer', label, 'trade', near ? 'go' : '', busy || !valid), busy))
    );
  }
}
function depotHelp(t: TransferView) {
  if (t.depotBots === undefined || (!units(t.left) && !units(t.carried))) return '';
  return t.depotBots ? ' · ' + t.depotBots + '/' + DEPOT_BOTS + ' depot bots' +
    (t.returningBots ? ' · ' + t.returningBots + ' returning cargo' : '') :
    t.state === 'moving' && !units(t.carried) ? ' · Waiting for depot bots' : '';
}

export function pendingSale(v: View, id: string, t: TransferView) {
  if (!t.sale) return '';
  const { good, ready, qty, limit, stop, fetching, bids } = t.sale;
  const there = ready + t.moved;
  const carried = units(t.carried);
  const status = there === qty ? 'Ready · Blocked by order limit' :
    t.state !== 'moving' ? 'Blocked · ' + words(t.state) :
    carried || fetching || t.moved ? 'Transferring' : 'Staged';
  return `<div class="rule sale-progress" data-key="sale-${id}">
    <div class="row"><b>Sell ${qty} ${GOOD_INFO[good].name} · ${stationName(v, t.station!)}</b>${button('cancelTransfer:' + id, 'Cancel sale')}</div>
    <strong class="${status.includes('Blocked') ? 'coral' : 'mint'}">${status}</strong> · ${there}/${qty} ready · ${carried} carried${depotHelp(t)}
    <p>${title(v, t.from)} · ${bids ? 'Checked bids only' : limit === null ? 'Market' : 'Limit ' + credits(limit)}${stop ? ' · Trigger ' + credits(stop) : ''} on delivery</p>
    <small>${there === qty ? 'Cancel an open order to continue.' : 'Cancel to stop pickups. Bots deliver what they carry.'}</small>
  </div>`;
}
export function transfers(v: View, hideAutomatic = false, except?: string) {
  return Object.entries(v.me.transfers)
    .filter(([id, t]) => id !== except && (!hideAutomatic || t.automatic === undefined))
    .map(
      ([id, t]) => t.sale ? pendingSale(v, id, t) :
        `<div class="rule" data-key="transfer-${id}"><div class="row"><b>#${id} · ${title(v, t.from, t.station)} → ${title(v, t.to, t.station)}</b>${tool('cancelTransfer:' + id, 'Cancel transfer', 'close')}</div><p>${!units(t.carried) && !units(t.left) ? 'Complete' : words(t.state)} · ${t.moved}/${t.moved + units(t.left) + units(t.carried)} delivered${depotHelp(t)}${t.deal ? ' · ' + credits(t.deal.cash) + (t.deal.side === 'buy' ? ' paid' : ' received') : ''}<br>Carrying · ${contents(t.carried)}<br>Left · ${contents(t.left)}</p></div>`,
    )
    .join('');
}
