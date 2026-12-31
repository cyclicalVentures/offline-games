import { CREDIT, goodsIn, GOOD_INFO, type Good, type View } from '../shared';
import { badge } from './atlas';
import { esc, fmt, icon } from './icons';

const KEY = 'belt-foundry.stores';
/** Milliseconds between two changes of the order, so that rows do not jump under the eye. */
const SETTLE = 3000;

/** One word is enough beside the picture where there is little room. */
const BRIEF: Partial<Record<Good, string>> = {
  iron: 'Iron',
  copper: 'Copper',
  control: 'Control',
  truss: 'Truss',
  exchanger: 'Exchanger',
  powerAssembly: 'Assembly',
  core: 'Core',
  nav: 'Nav array',
  cultures: 'Cultures',
  lattice: 'Lattice',
  niu: 'Neural',
};
export const brief = (g: Good) => BRIEF[g] ?? GOOD_INFO[g].name;

/** What the player owns, most first, in a corner of the map. Folds away to just the money. */
export class Stores {
  open = true;
  private order: Good[] = [];
  private sorted = -Infinity;
  constructor() {
    try {
      this.open = localStorage.getItem(KEY) !== 'folded';
    } catch {
      /* It opens again next time. */
    }
  }
  toggle() {
    this.open = !this.open;
    this.sorted = -Infinity;
    try {
      localStorage.setItem(KEY, this.open ? 'open' : 'folded');
    } catch {
      /* Only this visit remembers it. */
    }
  }
  /** Goods in stock, most first. Equal amounts keep the order of the catalogue. */
  rows(view: View, now: number, held = false): Good[] {
    const { owned } = view.me;
    const goods = goodsIn(view.mode);
    const has = (g: Good) => (owned[g] ?? 0) > 0;
    if (!held && now - this.sorted >= SETTLE) {
      this.sorted = now;
      this.order = goods.filter(has).sort((a, b) => owned[b]! - owned[a]!);
    }
    // Counts are always right. Something new goes to the end until the next sorting.
    return [...this.order.filter(has), ...goods.filter((g) => has(g) && !this.order.includes(g))];
  }
  html(view: View, now: number, held = false) {
    const { cash, cashHeld, owned } = view.me;
    // Reserved credits still count toward the cash victory. Resources shows spendable funds.
    const money = view.practice ? 'Goods' : fmt(Math.floor((view.colony ? cash : cash - cashHeld) / CREDIT));
    const rows = this.open ? this.rows(view, now, held) : [];
    const scope = view.practice ? 'On your ship' : 'Ships + depot';
    return `<button type="button" data-do="stores" aria-expanded="${this.open}" aria-label="${this.open ? 'Hide' : 'Show'} what you own${view.practice ? '' : '. ' + money + (view.colony ? ' credits total' : ' credits free')}">
      ${icon(view.practice ? 'cargo' : 'cash')}<b>${esc(money)}</b>${icon('next')}${this.open ? `<small>${scope}</small>` : ''}</button>
      ${
        this.open
          ? `<div class="stock" role="group" aria-label="${scope}">${
              rows
                .map(
                  (g) =>
                    `<button type="button" data-key="${g}" data-do="resource:${g}" aria-label="${esc(GOOD_INFO[g].name)} · ${owned[g]} owned">${badge(g)}<span class="full">${esc(GOOD_INFO[g].name)}</span><span class="short">${esc(brief(g))}</span><b>${owned[g]}</b></button>`,
                )
                .join('') || '<small>Nothing yet</small>'
            }</div>`
          : ''
      }`;
  }
}
