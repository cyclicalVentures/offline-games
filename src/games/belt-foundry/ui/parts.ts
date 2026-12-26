import {
  addStock,
  type Good,
  type Material,
  type OwnShipView,
  materials,
  stockInReach,
  GOOD_INFO,
  type Stock,
  type View,
} from '../shared';
import { badge, stockKinds } from './atlas';
import { button, esc } from './icons';
import { recoverable, type Plan } from './plan';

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
  const near = s.near.ships.map((id) => view.ships[id]?.name).filter(Boolean);
  const places = [s.name, ...near, ...(s.near.depot ? ['the depot'] : [])];
  const last = places.pop()!;
  return (places.length ? places.join(', ') + ' and ' : '') + last + (s.near.depot || view.practice ? '' : '. The depot is too far');
}

/** What a design takes to build. Outside of a match nobody owns anything yet. */
export function needs(stock: Stock) {
  const kinds = stockKinds(stock);
  if (!kinds.length) return '<p>Nothing to build yet.</p>';
  return `<table class="materials"><thead><tr><th>Part</th><th>Needed</th></tr></thead><tbody>${kinds
    .map((g) => `<tr><td>${badge(g)}${GOOD_INFO[g].name}</td><td>${stock[g]}</td></tr>`)
    .join('')}</tbody></table>`;
}
export function bill(view: View, ship: number, stock: Stock, practice: boolean, { near, all } = fundsOf(view, ship)) {
  const rows = materials(stock, near, all).map((r) => {
    const open = Object.values(view.me.orders)
      .filter((o) => o.side === 'buy' && o.good === r.good && ['open', 'waiting'].includes(o.state))
      .reduce((s, o) => s + o.qty - o.filled, 0);
    return {
      ...r,
      buy: Math.max(0, r.missing - open),
    };
  });
  if (!rows.length) return '<p>No additional parts needed.</p>';
  // What is missing and what to do about it. How to read the table comes last.
  return `<table class="materials"><thead><tr><th>Part</th><th>Needed</th><th>Available</th><th>Owned</th><th>Missing</th></tr></thead><tbody>${rows
    .map(
      (r) =>
        `<tr><td>${badge(r.good)}${GOOD_INFO[r.good].name}</td><td>${r.needed}</td><td>${r.available}</td><td>${r.owned}</td><td class="${r.missing ? 'coral' : 'mint'}">${r.missing}</td></tr>`,
    )
    .join('')}</tbody></table>
    ${rows
      .filter((r) => r.bring || r.missing)
      .map(
        (r) =>
          '<div>' +
          GOOD_INFO[r.good].name +
          ' · ' +
          [r.bring && 'Bring ' + r.bring, r.missing && (practice ? 'Make ' : 'Buy or make ') + r.missing]
            .filter(Boolean)
            .join(' · ') +
          '</div>',
      )
      .join('')}
    ${
      practice
        ? ''
        : rows
            .filter((r) => r.buy)
            .map((r) =>
              button(
                'short:' + r.good + ':' + r.buy,
                'Buy ' + r.buy + ' ' + GOOD_INFO[r.good].name + ' at depot…',
                'trade',
              ),
            )
            .join('')
    }
    ${rows.some((r) => r.available < r.needed) ? '<p>Bring materials within bot range. Each room goes online as soon as all its parts arrive and its systems are ready.</p>' : ''}
    <p>Available is what bots can take from ${esc(reachText(view, ship))}. Owned is everything you have anywhere. Missing is what you still have to mine, make or buy.</p>`;
}

// Incoming construction deliveries are already committed and excluded from owned.
// shortfall is net of onboard stock, so passing it through materialsFor would deduct that stock twice.
export function planned(s: OwnShipView) {
  const need: Stock = {};
  for (const g of Object.values(s.ghosts)) {
    addStock(need, g.wanting);
    addStock(need, g.incoming, -1);
  }
  return need;
}
export function outstanding(s: OwnShipView) {
  const need = planned(s);
  for (const m of Object.values(s.modules)) if (m.lacks && !m.leaving) addStock(need, m.lacks);
  return need;
}
