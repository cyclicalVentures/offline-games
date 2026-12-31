import {
  MODULES,
  REASONS,
  addStock,
  bomOf,
  type ModuleType,
  coreBill,
  coreOf,
  type Good,
  type BuildSupply,
  type GhostView,
  units,
  type Material,
  type OwnShipView,
  materials,
  ghostBill,
  repairBill,
  stockInReach,
  GOOD_INFO,
  suppliers,
  type Placed,
  type Stock,
  type View,
} from '../shared';
import { contents } from './presentation';
import { badge, stockKinds } from './atlas';
import { esc } from './icons';
import { recoverable, type Plan } from './plan';

/** Goods to build with: in reach of the bots of a ship, and everywhere. */
export interface Funds {
  near: Stock;
  all: Stock;
}
const buildStock = (view: View, ship: number) => {
  const s = view.ships[ship];
  return s?.own && s.buildStock ? s.buildStock : stockInReach(view, ship);
};
export const fundsOf = (view: View, ship: number): Funds => ({
  near: buildStock(view, ship),
  all: addStock({}, view.me.owned),
});
/** What is left after a bill, plus what comes back. A good that runs out counts below zero. */
export const spend = ({ near, all }: Funds, cost: Stock, back: Stock = {}): Funds => {
  const rest = (from: Stock) => addStock(addStock(addStock({}, from), cost, -1), back);
  return { near: rest(near), all: rest(all) };
};
/**
 * What a design can be built with, and what is left for one more room once everything on the grid
 * is paid for. Parts of rooms it removes come back. Rooms that already wait on the ship that builds
 * a new one come first.
 */
export function budget(view: View, id: number, plan: Plan): { funds: Funds; spare: Funds } {
  const s = view.ships[id];
  const share = s?.own && s.planSupply;
  const inputs = share ? { near: share.available, all: share.owned } : fundsOf(view, id);
  const funds = s?.own
    ? spend(inputs, plan.kind === 'refit' ? {} : planned(s), recoverable(s, view.project, plan.change.remove))
    : inputs;
  return { funds, spare: spend(funds, plan.cost(view)) };
}
/** Everything a bill still lacks, split into what has to be mined, made or bought and what only has to be brought. */
export function lacking(cost: Stock, { near, all }: Funds) {
  const rows = materials(cost, near, all).filter((r) => r.missing || r.bring);
  const list = (n: (r: Material) => number) => rows.flatMap((r) => (n(r) ? [[r.good, n(r)] as [Good, number]] : []));
  return { missing: list((r) => r.missing), bring: list((r) => r.bring) };
}
/** Where the bots of a ship take goods from right now. */
export function reachText(view: View, ship: number) {
  const s = view.ships[ship];
  if (!s?.own) return '';
  const { ships, stations } = suppliers(view, ship);
  const depot = stations.length > 0;
  const near = ships.map((id) => view.ships[id]?.name).filter(Boolean);
  // A new ship has nothing to take from until it has a storage room. One that was taken over may have one with goods in it.
  const stores = s.activity !== 'foundation' || Object.values(s.modules).some((m) => MODULES[m.type].storage);
  const places = [...(stores ? [s.name] : []), ...near, ...(depot ? ['the depot'] : [])];
  const last = places.pop() ?? 'nowhere yet';
  return (places.length ? places.join(', ') + ' and ' : '') + last + (depot || view.practice ? '' : '. The depot is too far');
}

/** What a design takes to build. Outside of a match nobody owns anything yet. */
export function needs(stock: Stock) {
  const kinds = stockKinds(stock);
  if (!kinds.length) return '<p>Nothing to build yet.</p>';
  return `<table class="materials"><thead><tr><th>Part</th><th>Needed</th></tr></thead><tbody>${kinds
    .map((g) => `<tr><td>${badge(g)}${GOOD_INFO[g].name}</td><td>${stock[g]}</td></tr>`)
    .join('')}</tbody></table>`;
}
/** Host shares already account for reserved, carried, delivered and recoverable
 * parts. Open buys and unarrived freight are outside free stock. Never deduct
 * depot.incoming again from materials (it reserves capacity, including transfers). */
export function onOrder(v: View) {
  const orders: Stock = {}, sales: Stock = {};
  for (const o of Object.values(v.me.orders))
    if (o.state === 'open' || o.state === 'waiting')
      addStock(o.side === 'buy' ? orders : sales, { [o.good]: o.qty - o.filled });
  const incoming: Stock = {};
  for (const f of Object.values(v.me.freight ?? {}))
    if (!f.ready) addStock(incoming, { [f.good]: f.qty });
  // Manual depot transfers reserve existing parts. On the final pickup load
  // the bot holds them as owned again. Ship-to-ship moves stay owned throughout.
  const reserved: Stock = {};
  // Landed orders waiting for a ship have already been paid for. A lot
  // leaves this list as soon as a checked transfer takes its place.
  for (const p of Object.values(v.me.purchases ?? {})) if (p.ship !== null)
    for (const lot of p.available) addStock(reserved, { [p.good]: lot.qty });
  for (const t of Object.values(v.me.transfers ?? {})) {
    if (t.sale) {
      addStock(sales, { [t.sale.good]: t.sale.qty });
      continue;
    }
    if (t.deal || (t.to !== 'depot' && (t.from !== 'depot' || !units(t.left)))) continue;
    addStock(reserved, t.left);
    addStock(reserved, t.carried);
  }
  // Legacy transfers can already be in owned. Never count the same physical
  // unit again, or count paid freight and staged sales as extra depot stock.
  const total = v.me.liquidation?.total;
  if (total) for (const g of stockKinds(reserved)) {
    const held = (total[g] ?? 0) - (v.me.owned[g] ?? 0) - (sales[g] ?? 0) - (incoming[g] ?? 0);
    if (held > 0) addStock(incoming, { [g]: Math.min(held, reserved[g]!) });
  }
  return addStock(orders, incoming);
}

export interface Selection {
  type: ModuleType;
  id?: number;
  included: boolean;
}

/** The sheet and the reviewed purchase draw on the same room or whole draft. */
export function planBill(v: View, id: number, plan: Plan, room?: Selection): { cost: Stock; funds: Funds } {
  if (!room) return { cost: plan.cost(v), funds: budget(v, id, plan).funds };
  const s = v.ships[id];
  if (room.id !== undefined && s?.own) {
    const g = s.ghosts[room.id], m = s.modules[room.id];
    return {
      cost: g ? ghostBill(g) : m?.lacks ? repairBill(m) : {},
      funds: shares([g?.supply ?? m?.repairSupply]) ?? fundsOf(v, id),
    };
  }
  const cost = bomOf(room.type, v.project);
  const { spare } = budget(v, id, plan);
  return { cost, funds: room.included ? spend(spare, {}, cost) : spare };
}

/** What is missing of a bill and what to do about it. */
function shopping(view: View, stock: Stock, { near, all }: Funds) {
  const { practice } = view;
  const rows = materials(stock, near, all);
  const pending = onOrder(view);
  return `<table class="materials"><thead><tr><th>Part</th><th>Needed</th><th>Available</th><th>Owned</th><th>Missing</th></tr></thead><tbody>${rows
    .map(
      (r) =>
        `<tr><td>${badge(r.good)}${GOOD_INFO[r.good].name}</td><td>${r.needed}</td><td>${r.available}</td><td>${r.owned}</td><td class="${r.missing ? 'coral' : 'mint'}">${r.missing}</td></tr>`,
    )
    .join('')}</tbody></table>
    ${rows
      .filter((r) => r.bring || r.missing)
      .map((r) => {
        const incoming = Math.min(pending[r.good] ?? 0, r.missing);
        const left = r.missing - incoming;
        const todo = [r.bring && 'Bring ' + r.bring, incoming && incoming + ' on order or in transit', left && (practice ? 'Make ' : 'Buy or make ') + left];
        return '<div>' + [GOOD_INFO[r.good].name, ...todo.filter(Boolean)].join(' · ') + '</div>';
      })
      .join('')}`;
}
/** How to read the tables. It comes last. */
const legend = (view: View, ship: number) =>
  `<p>Available is the share in bot range. Owned includes it and free goods elsewhere. ${view.practice ? 'Mine or make the missing parts.' : 'Missing includes parts on order or in transit. Buy missing skips those parts.'}</p><small>Local sources · ${esc(reachText(view, ship))}</small>`;
const outOfReach = (stock: Stock, { near, all }: Funds) => materials(stock, near, all).some((r) => r.available < r.needed);

export function bill(view: View, ship: number, stock: Stock, funds = fundsOf(view, ship)) {
  if (!materials(stock, funds.near, funds.all).length) return '<p>No additional parts needed.</p>';
  return `${shopping(view, stock, funds)}
    ${outOfReach(stock, funds) ? '<p>Bring materials within bot range. Each room goes online as soon as all its parts arrive and its systems are ready.</p>' : ''}
    ${legend(view, ship)}`;
}

/** The core of a design and what it takes, or null when no corridors join one. */
export interface Launch {
  rooms: readonly Placed[];
  cost: Stock;
}
export function launchOf(rooms: readonly Placed[], project: View['project']): Launch | null {
  const core = coreOf(rooms);
  return core && { rooms: core.map((i) => rooms[i]), cost: coreBill(rooms, project, core) };
}
/** What has to be in reach before a new ship can be placed and is not. */
export const shortOf = (view: View, ship: number, { cost }: Launch) => {
  const { near } = fundsOf(view, ship);
  return Object.fromEntries(materials(cost, near, near).flatMap((r) => (r.missing ? [[r.good, r.missing]] : []))) as Stock;
};
const roomsOf = ({ rooms }: Launch) => {
  const ways = rooms.filter((r) => r.type === 'corridor').length;
  const names = rooms.flatMap((r) => (r.type === 'corridor' ? [] : [MODULES[r.type].name]));
  return names.join(', ') + ` and ${ways} corridor${ways === 1 ? '' : 's'}`;
};
export type LaunchScope = 'core' | 'whole';

/** The placement check uses the builder's immediately accessible stock. The
 * full design can also have a different budget after other committed work. */
export function launchBill(view: View, ship: number, core: Launch | null, whole: Stock, funds: Funds, scope: LaunchScope = 'core') {
  const mine = fundsOf(view, ship);
  const initial = scope === 'core';
  const ready = core && !outOfReach(core.cost, mine);
  const gap = core && units(shortOf(view, ship, core));
  const hint = !core ? REASONS.coreApart : initial
    ? ready ? 'Core parts are in bot range. You can add the rest later.' : 'Bring these parts within bot range to place the ship.'
    : 'Includes the core once. Bots can finish other rooms later.';
  return `<div class="tabs part-scopes" role="group" aria-label="Bill">
    <button type="button" data-do="partsScope:core" aria-pressed="${initial}">Placement core</button>
    <button type="button" data-do="partsScope:whole" aria-pressed="${!initial}">Whole ship</button></div>
    <div class="decision-summary" data-part="${scope}"><b class="${ready ? 'mint' : 'gold'}">${ready ? 'Core ready' : gap ? 'Core needs ' + gap + ' more here' : 'Connect the core'}</b>
    <small>${hint}</small></div>
    ${initial ? core ? shopping(view, core.cost, mine) : '' : shopping(view, whole, funds)}
    ${core ? `<details class="part-detail"><summary>What counts as the core?</summary>${roomsOf(core)}.</details>` : ''}
    ${legend(view, ship)}`;
}
/** The same outside of a match. */
export const launchNeeds = (core: Launch | null, whole: Stock) => `<h3 data-part="core">To place it</h3>
    <p>${core ? `The core: ${roomsOf(core)}. Its parts must be in reach of bots.` : REASONS.coreApart}</p>
    ${core ? needs(core.cost) : ''}
    <h3 data-part="whole">The whole ship</h3>${needs(whole)}`;
/** Goods that have already been committed are outside the free-stock table. */
export function deliveries(rooms: GhostView[], repairs: Stock[] = []) {
  const arrived: Stock = {}, coming: Stock = {}, held: Stock = {};
  for (const g of rooms) {
    addStock(arrived, g.delivered);
    addStock(coming, g.incoming);
    if (g.core) addStock(held, g.core);
  }
  for (const stock of repairs) addStock(coming, stock);
  const lines = [units(arrived) && 'On site · ' + contents(arrived), units(coming) && 'On the way · ' + contents(coming), units(held) && 'Set aside · ' + contents(held)];
  return lines.filter(Boolean).map((line) => '<small>' + line + '</small>').join('');
}

/** The host has divided each stack once, in construction order. */
export function shares(list: (BuildSupply | undefined)[]): Funds | undefined {
  const funds: Funds = { near: {}, all: {} };
  for (const supply of list) {
    if (!supply) return undefined;
    addStock(funds.near, supply.available);
    addStock(funds.all, supply.owned);
  }
  return funds;
}

/** This also applies to refits restored from before the bay safeguard. */
export function bayAdvice(s: OwnShipView) {
  if (s.activity === 'foundation') return '';
  if (!s.crew.bots)
    return '<p>No bots aboard. Connect a bot bay to Command with corridors. Bring a crewed ship with spare parts alongside to help.</p>';
  if (Object.values(s.modules).some(m => MODULES[m.type].bots && (m.leaving || m.moveTo)))
    return '<p>The old bot bay stays in service until the parts and a corridor to Command are ready.</p>';
  return '';
}

export function siteBill(view: View, ship: number, s: OwnShipView) {
  const rooms = Object.values(s.ghosts);
  const core = rooms.filter((g) => g.core);
  const repairs = Object.values(s.modules).filter((m) => m.lacks && !m.leaving);
  const rest = rooms.filter((g) => !g.core);
  const funds = shares([...rest.map((g) => g.supply), ...repairs.map((m) => m.repairSupply)]);
  const billFor = (group: GhostView[]) => group.reduce((sum, g) => addStock(sum, ghostBill(g)), {} as Stock);
  const later = billFor(rest);
  for (const m of repairs) addStock(later, repairBill(m));
  const progress = deliveries(rest, repairs.map((m) => m.repairing ?? {}));
  const details = bill(view, ship, later, funds);
  const note = rooms.length ? '<small>Fleet order follows priority, then age. Bots reserve parts for rooms they can finish first.</small>' : '';
  if (!core.length) return details + progress + note;
  const short = billFor(core);
  return `<h3 class="row" data-part="core"><span>Core</span><span class="gold">${core.length} room${core.length === 1 ? '' : 's'} to go</span></h3>
    <p>The ship works as soon as the core is done.${units(short) ? '' : ' All its parts are set aside.'}</p>
    ${units(short) ? shopping(view, short, shares(core.map((g) => g.supply)) ?? fundsOf(view, ship)) : ''}
    ${deliveries(core)}
    <h3 data-part="rest">The rest</h3>
    ${details}${progress}${note}`;
}

// Incoming construction deliveries are already committed and excluded from owned.
// shortfall is net of onboard stock, so passing it through materialsFor would deduct that stock twice.
export function planned(s: OwnShipView) {
  const need: Stock = {};
  for (const g of Object.values(s.ghosts)) {
    addStock(need, ghostBill(g));
  }
  return need;
}
export function outstanding(s: OwnShipView) {
  const need = planned(s);
  for (const m of Object.values(s.modules)) if (m.lacks && !m.leaving) addStock(need, repairBill(m));
  return need;
}
