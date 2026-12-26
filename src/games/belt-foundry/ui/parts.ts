import {
  MODULES,
  REASONS,
  addStock,
  coreBill,
  coreOf,
  type Good,
  type Material,
  type OwnShipView,
  materials,
  stockInReach,
  GOOD_INFO,
  suppliers,
  type Placed,
  type Stock,
  type View,
} from '../shared';
import { badge, stockKinds } from './atlas';
import { button, esc } from './icons';
import { recoverable, wantedBy, type Plan } from './plan';

/** Goods to build with: in reach of the bots of a ship, and everywhere. */
export interface Funds {
  near: Stock;
  all: Stock;
}
export const fundsOf = (view: View, ship: number): Funds => ({
  near: stockInReach(view, ship),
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
  const funds = s?.own
    ? spend(fundsOf(view, id), plan.kind === 'refit' ? {} : planned(s), recoverable(s, view.project, plan.change.remove))
    : fundsOf(view, id);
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
/** What is missing of a bill and what to do about it. */
function shopping(view: View, stock: Stock, { near, all }: Funds, shop = !view.practice) {
  const { practice } = view;
  const rows = materials(stock, near, all);
  const orders = Object.values(view.me.orders).filter((o) => o.side === 'buy' && ['open', 'waiting'].includes(o.state));
  const ordered = (good: Good) => orders.reduce((sum, o) => (o.good === good ? sum + o.qty - o.filled : sum), 0);
  return `<table class="materials"><thead><tr><th>Part</th><th>Needed</th><th>Available</th><th>Owned</th><th>Missing</th></tr></thead><tbody>${rows
    .map(
      (r) =>
        `<tr><td>${badge(r.good)}${GOOD_INFO[r.good].name}</td><td>${r.needed}</td><td>${r.available}</td><td>${r.owned}</td><td class="${r.missing ? 'coral' : 'mint'}">${r.missing}</td></tr>`,
    )
    .join('')}</tbody></table>
    ${rows
      .filter((r) => r.bring || r.missing)
      .map((r) => {
        const todo = [r.bring && 'Bring ' + r.bring, r.missing && (practice ? 'Make ' : 'Buy or make ') + r.missing];
        return '<div>' + [GOOD_INFO[r.good].name, ...todo.filter(Boolean)].join(' · ') + '</div>';
      })
      .join('')}
    ${rows
      .map((r) => [r.good, shop ? r.missing - ordered(r.good) : 0] as const)
      .filter(([, n]) => n > 0)
      .map(([good, n]) => button(`short:${good}:${n}`, `Buy ${n} ${GOOD_INFO[good].name} at depot…`, 'trade'))
      .join('')}`;
}
/** How to read the tables. It comes last. */
const legend = (view: View, ship: number) =>
  `<p>Available is what bots can take from ${esc(reachText(view, ship))}. Owned is everything you have anywhere. Missing is what you still have to mine, make or buy.</p>`;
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
/** What a new ship takes: first what it takes to place it, then all of it. */
export function launchBill(view: View, ship: number, core: Launch | null, whole: Stock, funds: Funds) {
  const mine = fundsOf(view, ship);
  const ready = core && !outOfReach(core.cost, mine);
  // One set of buttons at a time. The core comes first, and the whole ship includes it.
  const buys = core && lacking(core.cost, mine).missing.length > 0;
  return `<h3 class="row" data-part="core"><span>To place it</span><span class="${ready ? 'mint' : 'gold'}">${ready ? 'Ready' : 'Not yet'}</span></h3>
    <p>${core ? `The core: ${roomsOf(core)}. Its parts must be in reach of bots. Placing the ship sets them aside.` : REASONS.coreApart}</p>
    ${core ? shopping(view, core.cost, mine) : ''}
    <h3 data-part="whole">The whole ship</h3>
    <p>The core is included. The rest can come later, and bots build it room by room.</p>
    ${shopping(view, whole, funds, !buys && !view.practice)}
    ${legend(view, ship)}`;
}
/** The same outside of a match. */
export const launchNeeds = (core: Launch | null, whole: Stock) => `<h3 data-part="core">To place it</h3>
    <p>${core ? `The core: ${roomsOf(core)}. Its parts must be in reach of bots.` : REASONS.coreApart}</p>
    ${core ? needs(core.cost) : ''}
    <h3 data-part="whole">The whole ship</h3>${needs(whole)}`;
/** What a ship still takes, and for a new one how far its core is. */
export function siteBill(view: View, ship: number, s: OwnShipView) {
  const core = Object.values(s.ghosts).filter((g) => g.core);
  const rest = outstanding(s);
  if (!core.length) return bill(view, ship, rest);
  const short = core.reduce((sum, g) => addStock(sum, wantedBy(g)), {} as Stock);
  const all = addStock({}, rest);
  for (const g of core) addStock(all, wantedBy(g), -1);
  return `<h3 class="row" data-part="core"><span>Core</span><span class="gold">${core.length} room${core.length === 1 ? '' : 's'} to go</span></h3>
    <p>The ship works as soon as the core is done.${stockKinds(short).length ? '' : ' All its parts are set aside.'}</p>
    ${stockKinds(short).length ? shopping(view, short, fundsOf(view, ship)) : ''}
    <h3 data-part="rest">The rest</h3>
    ${bill(view, ship, all)}`;
}

// Incoming construction deliveries are already committed and excluded from owned.
// shortfall is net of onboard stock, so passing it through materialsFor would deduct that stock twice.
export function planned(s: OwnShipView) {
  const need: Stock = {};
  for (const g of Object.values(s.ghosts)) {
    addStock(need, wantedBy(g));
  }
  return need;
}
export function outstanding(s: OwnShipView) {
  const need = planned(s);
  for (const m of Object.values(s.modules)) if (m.lacks && !m.leaving) addStock(need, m.lacks);
  return need;
}
