import { addStock, type OwnShipView, materialsFor, GOOD_INFO, type Stock, type View } from '../shared';
import { badge, stockKinds } from './atlas';
import { button } from './icons';

/** What a design takes to build. Outside of a match nobody owns anything yet. */
export function needs(stock: Stock) {
  const kinds = stockKinds(stock);
  if (!kinds.length) return '<p>Nothing to build yet.</p>';
  return `<table class="materials"><thead><tr><th>Part</th><th>Needed</th></tr></thead><tbody>${kinds
    .map((g) => `<tr><td>${badge(g)}${GOOD_INFO[g].name}</td><td>${stock[g]}</td></tr>`)
    .join('')}</tbody></table>`;
}
export function bill(view: View, ship: number, stock: Stock, practice: boolean) {
  const rows = materialsFor(view, ship, stock).map((r) => {
    const open = Object.values(view.me.orders)
      .filter((o) => o.side === 'buy' && o.good === r.good && ['open', 'waiting'].includes(o.state))
      .reduce((s, o) => s + o.qty - o.filled, 0);
    return {
      ...r,
      buy: Math.max(0, r.missing - open),
    };
  });
  if (!rows.length) return '<p>No additional parts needed.</p>';
  return `<table class="materials"><thead><tr><th>Part</th><th>Needed</th><th>Available</th><th>Owned</th><th>Missing</th></tr></thead><tbody>${rows
    .map(
      (r) =>
        `<tr><td>${badge(r.good)}${GOOD_INFO[r.good].name}</td><td>${r.needed}</td><td>${r.available}</td><td>${r.owned}</td><td class="${r.missing ? 'coral' : 'mint'}">${r.missing}</td></tr>`,
    )
    .join('')}</tbody></table>
    <p>Available counts free stock in bot range. Owned includes free stock everywhere and goods on the way to storage. Missing is what you still need to source.</p>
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
    ${rows.some((r) => r.available < r.needed) ? '<p>Bring materials within bot range. Each room goes online as soon as all its parts arrive and its systems are ready.</p>' : ''}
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
    }`;
}

// Incoming construction deliveries are already committed and excluded from owned.
// shortfall is net of onboard stock, so passing it through materialsFor would deduct that stock twice.
export function outstanding(s: OwnShipView) {
  const need: Stock = {};
  for (const g of Object.values(s.ghosts)) {
    addStock(need, g.wanting);
    addStock(need, g.incoming, -1);
  }
  for (const m of Object.values(s.modules)) if (m.lacks && !m.leaving) addStock(need, m.lacks);
  return need;
}
