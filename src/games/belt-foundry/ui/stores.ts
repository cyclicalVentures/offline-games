import { CREDIT, goodsIn, GOOD_INFO, type Good, type View } from '../shared';
import { badge } from './atlas';
import { button, esc, fmt, icon } from './icons';
import { displayTime } from './presentation';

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

/** Balances belong to Resources even while the stock list is covered.
 * Colony counts reserved credits toward the cash victory. */
export function resourcesButton(view: View) {
  if (view.practice) return button('resources', 'Resources', 'layers', 'plain');
  const { cash, cashHeld } = view.me;
  const money = fmt(Math.floor((view.colony ? cash : cash - cashHeld) / CREDIT));
  return `<button type="button" class="balance" data-do="resources" aria-label="Resources · ${money} credits ${view.colony ? 'total' : 'free'}">
    <b>${icon('cash')}${money}</b><small>Resources</small></button>`;
}

export function warpClock(view: View, running: number) {
  const time = displayTime(view.tick);
  return `<button type="button" class="warp-clock" data-do="race" aria-label="Warp progress · ${running} of 3 · ${time} played">
    <b>${icon('clock')}${time}</b><small>${icon('project')}${running}/3</small></button>`;
}

/** What the player owns, most first, in a corner of the map. */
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
    const { owned } = view.me;
    const rows = this.open ? this.rows(view, now, held) : [];
    const scope = view.practice ? 'On your ship' : 'Ships + depot';
    return `<button type="button" data-do="stores" aria-expanded="${this.open}" aria-label="${this.open ? 'Hide' : 'Show'} what you own · ${scope}">
      <small>${scope}</small>${icon('next')}</button>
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
