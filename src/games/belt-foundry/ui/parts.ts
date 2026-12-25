import { CREDIT, GOOD_INFO, quote, reasonFor, type Good, type OwnShipView, type View } from '../shared';
import { button, esc, fmt } from './icons';
import { botText } from './presentation';
import type { Live } from './match';

const money = (cents: number) => fmt(cents / CREDIT) + ' cr';

// Work can appear in both endpoints' lists. Count an inbound job only
// at its destination, once per robot. Held stock has already been removed.
// Open bids are neither owned goods nor market sell depth.
export function stockForBuild(
  view: View,
  ship: OwnShipView,
  good: Good,
  needed: number,
  valid: boolean,
  queued = false,
) {
  const free = (h: OwnShipView) => Math.max(0, (h.cargo.stock[good] ?? 0) - (h.cargo.held[good] ?? 0));
  const linked = [...new Set(ship.docked)].reduce((n, id) => {
    const h = view.ships[id];
    return n + (h?.own && h !== ship ? free(h) : 0);
  }, 0);
  const d = view.me.depot;
  const depot = Math.max(0, (d.stock[good] ?? 0) - (d.held[good] ?? 0));
  const seen = new Set<number>();
  let inbound = 0;
  for (const h of Object.values(view.ships)) {
    if (!h.own) continue;
    for (const w of h.work) {
      if (w.good !== good || w.worker === null || seen.has(w.worker) || w.step === 'requested') continue;
      const toHull = typeof w.to === 'object' && view.ships[w.to.ship] === ship;
      const carrying = w.step === 'carrying' || w.step === 'unloading';
      // For submitted work the host shortage already deducted stores
      // still physically aboard this hull, even if assigned to a bot.
      if (queued && !carrying && typeof w.from === 'object' && w.from && view.ships[w.from.ship] === ship)
        continue;
      if (
        (w.task === 'transfer' && (toHull || w.to === 'depot')) ||
        (queued && w.task === 'build' && toHull)
      ) {
        seen.add(w.worker);
        inbound += w.n;
      }
    }
  }
  const aboard = queued ? 0 : free(ship);
  const owned = aboard + linked + inbound + depot;
  // Linked paths and the destination of idle cargo outside the ship are
  // not guaranteed by a dock or a free-space counter. Stay conservative.
  const crew = Object.values(ship.workers).some((w) => 'ship' in w.at && !w.stranded);
  const available =
    valid && crew
      ? Math.max(0, aboard - (ship.cargo.unreachable[good] ?? 0)) + (ship.depotInReach ? depot : 0)
      : 0;
  const missing = Math.max(0, needed - owned);
  const open = Object.values(view.me.orders)
    .filter((o) => o.good === good && o.side === 'buy' && ['open', 'waiting'].includes(o.state))
    .reduce((sum, o) => sum + o.qty - o.filled, 0);
  const take = Math.min(depot, Math.max(0, needed - aboard - linked - inbound));
  return {
    good,
    needed,
    available,
    owned,
    missing,
    linked,
    depot,
    inbound,
    open,
    buy: Math.max(0, missing - open),
    take,
  };
}

// Freeze visible quantities and worst prices for review. Stock and liquidity
// can still shrink before the host processes each separate market order.
function lines(live: Live, queued: boolean) {
  return live
    .parts(queued)
    .filter((p) => p.buy > 0)
    .map(({ good, buy }) => {
      const q = quote(live.view.market[good], 'buy', buy);
      return { good, buy, ...q, selected: q.filled > 0, result: '', spent: 0 };
    });
}

export class PartsReview {
  private readonly lines;
  private readonly ship;
  private state: 'review' | 'sending' | 'done' = 'review';
  constructor(
    private live: Live,
    private queued: boolean,
  ) {
    this.ship = live.ship;
    this.lines = lines(live, queued);
  }
  toggle(good: string) {
    const row = this.lines.find((r) => r.good === good);
    if (row?.filled && this.state === 'review') row.selected = !row.selected;
  }
  private get totals() {
    let max = 0,
      size = 0,
      estimate = 0;
    for (const r of this.lines)
      if (r.selected) {
        max += r.filled * (r.worst ?? 0);
        size += r.filled;
        estimate += r.cash;
      }
    const ui = this.live.ui;
    const problem = !size
      ? 'No parts selected'
      : max > ui.view.me.cash - ui.view.me.cashHeld
        ? 'Over budget · deselect a line'
        : size > ui.space
          ? 'Depot full · deselect a line'
          : '';
    return { max, size, estimate, problem };
  }
  get submitted() {
    return this.state !== 'review';
  }
  html() {
    const { size, estimate, max, problem } = this.totals;
    const review = this.state === 'review',
      done = this.state === 'done';
    const paid = this.lines.reduce((sum, l) => sum + l.spent, 0);
    const heading = review
      ? (this.queued ? 'Queued work' : 'Draft') + ' · Sell depth / missing'
      : done
        ? 'Paid ' + money(paid) + ' · Check depot'
        : 'Placing orders…';
    const body =
      '<h3>' +
      heading +
      '</h3>' +
      (review ? this.lines : [...this.lines].sort((a, b) => Number(b.selected) - Number(a.selected)))
        .map((r) => {
          const name = GOOD_INFO[r.good].name;
          const price = r.filled ? money(r.cash) + ' est. · ' + money(r.worst!) + ' each max' : 'No asks';
          const amount = r.filled + '/' + r.buy;
          return review
            ? `<button class="row" data-do="include:${r.good}" aria-pressed="${r.selected}" ${r.filled ? '' : 'disabled'}><span>${name} · ${amount}<br><small>${price}</small></span><b class="${r.selected ? 'mint' : ''}">${r.selected ? 'Included' : r.filled ? 'Add' : 'Unavailable'}</b></button>`
            : `<div class="row rule" data-fill="${r.good}"><b>${name}</b><span>${esc(r.result || (!r.selected ? 'Skipped' : done ? 'Not sent' : 'Waiting'))}</span></div>`;
        })
        .join('') +
      (review
        ? '<small>Five price levels. Separate buys go to the depot. Fills may be partial.</small>'
        : '');
    const footer = review
      ? button('materials', 'Back', 'back') +
        button(
          'confirmParts',
          (problem && size ? 'Max ' + money(max) + ' · ' + problem : problem) ||
            'Buy ' + size + ' · Max ' + money(max),
          undefined,
          'go',
          !!problem || this.live.busy,
        )
      : button('materials', done ? 'Back to materials' : 'Waiting for host', undefined, 'go', !done);
    return {
      body:
        body +
        (review && size
          ? '<b>Estimated ' + money(estimate) + ' · ' + this.live.ui.space + ' spaces free</b>'
          : ''),
      footer,
    };
  }
  async confirm() {
    const { live } = this;
    if (this.state !== 'review' || this.totals.problem || live.busy) return;
    this.state = 'sending';
    try {
      for (const row of this.lines) {
        if (!row.selected || !row.worst) continue;
        if (
          live.signal.aborted ||
          live.ui.panel !== 'parts' ||
          live.review !== this ||
          live.ship !== this.ship ||
          live.session.pause ||
          (live.session.mode !== 'solo' && live.session.link.state !== 'connected')
        )
          break;
        const good: Good = row.good,
          limit = row.worst;
        const remaining = live.parts(this.queued).find((p) => p.good === good)?.buy ?? 0;
        const qty = Math.min(row.filled, remaining);
        if (!qty) {
          row.result = 'Already covered';
          continue;
        }
        row.result = 'Sending…';
        const receipt = await live.send(
          {
            type: 'placeOrder',
            kind: 'market',
            side: 'buy',
            good,
            qty,
            limit,
            maxSpend: qty * limit,
            stop: null,
          },
          undefined,
          true,
        );
        if (!receipt) {
          row.result = 'Check orders';
          break;
        }
        if (!receipt.ok) {
          row.result = botText(reasonFor(receipt));
          continue;
        }
        if (receipt.made?.type !== 'order') {
          row.result = 'Check orders';
          break;
        }
        const { cash, filled } = receipt.made;
        row.spent = cash;
        row.result =
          (filled < row.buy ? 'Partial ' : 'Filled ') + filled + '/' + row.buy + ' · ' + money(cash);
      }
    } finally {
      this.state = 'done';
      if (!live.signal.aborted) live.ui.render();
    }
  }
}
