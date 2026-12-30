import { CREDIT, EXTRA_MINUTES, GOODS, GOOD_INFO, MODULES, PROJECT, isRaw, type ColonyReport, type ColonyTally, type CompanyReport, type Good, type NeutralReport, type Placed, type Seat, type Stock, type TallyReport, type View } from '../shared';
import { badge } from './atlas';
import { button, esc, fmt, icon, tool } from './icons';
import { displayTime } from './presentation';
import { picture } from './shelf';
import { tabs } from './widgets';

/** The pages of the end of a match. */
export const PAGES = { overall: 'Overview', goods: 'Goods', trade: 'Trade', fights: 'Fights', ships: 'Ships' } as const;
const EXPEDITION_PAGES = { ...PAGES, colony: 'Colony' };
export type Page = keyof typeof EXPEDITION_PAGES;
export const isPage = (s: string): s is Page => Object.hasOwn(EXPEDITION_PAGES, s);

/** Navigation only. A host extension creates a different result even in the same match. */
const pageKey = (v: View) => 'belt-foundry.report.' + JSON.stringify([v.match, v.seat]);
export function reportPage(v: View): Page {
  if (v.result && v.report) {
    try {
      const [tick, page] = JSON.parse(localStorage.getItem(pageKey(v)) ?? '[]');
      if (tick === v.result.tick && typeof page === 'string' && isPage(page) &&
        (page !== 'colony' || v.report.colony)) return page;
    } catch { /* An invalid local preference must never block the report. */ }
  }
  return 'overall';
}
export function rememberPage(v: View, page: Page) {
  if (!v.result || !v.report) return;
  try { localStorage.setItem(pageKey(v), JSON.stringify([v.result.tick, page])); } catch {}
}

/** Whole credits. A loss is rounded like a profit, so that it goes with the sums above it. */
const cr = (cents: number) => fmt(Math.sign(cents) * Math.round(Math.abs(cents) / CREDIT)) + ' cr';
const signed = (cents: number) => (cents > 0 ? '+' : '') + cr(cents);
const sum = (s: Stock) => GOODS.reduce((n, g) => n + (s[g] ?? 0), 0);
const rooms = (parts: readonly Placed[]) => parts.filter((p) => MODULES[p.type].group !== 'structure').length;
const plural = (n: number, one: string) => `${fmt(n)} ${one}${n === 1 ? '' : 's'}`;

function hull(seat: Seat, i: number, ship: { parts: Placed[]; name: string }, details = '') {
  if (!ship.parts.length) return `<small>Layout unavailable</small>${details}`;
  return `<button data-do="inspectHull:${seat}:${i}" class="${details ? 'ship-card' : 'hull'}" aria-label="View ${esc(ship.name)} full screen">
    ${picture(JSON.stringify(ship.parts), ship.parts, 2.5)}${icon('focus')}${details}</button>`;
}

interface Company {
  seat: Seat;
  name: string;
  own: boolean;
  won: boolean;
  /** Missing when the host does not send the numbers yet. */
  data?: CompanyReport;
}
const total = ({ worth }: CompanyReport) => worth.cash + worth.goods + worth.ships;
/** Winners first, then whoever got closest to a warp drive, then the richest. In a colony match only cash counts. */
function standings(v: View): Company[] {
  const colony = v.mode === 'colony';
  const closeness = (seat: Seat) => PROJECT.reduce((n, t) => { const p = v.corps[seat].project[t]; return n + (p.running ? 3 : p.built ? 2 : p.installed / Math.max(1, p.needed)); }, 0);
  return Object.keys(v.corps)
    .map(Number)
    .map((seat): Company => ({ seat, name: v.corps[seat].name, own: seat === v.seat, won: v.result!.winners.includes(seat), data: v.report?.companies[seat] }))
    .sort((a, b) => +b.won - +a.won || (colony ? (b.data?.worth.cash ?? 0) - (a.data?.worth.cash ?? 0) : closeness(b.seat) - closeness(a.seat) || (b.data ? total(b.data) : 0) - (a.data ? total(a.data) : 0)) || a.seat - b.seat);
}
export function headline(v: View) {
  const { winners, reason, tick } = v.result!;
  const names = winners.map((i) => v.corps[i].name).join(' and ');
  const title = reason === 'cash' && winners.length > 1 ? 'Tie · ' + names : winners.includes(v.seat) && winners.length === 1 ? 'You won' : names ? `${names} won` : reason === 'draw' ? 'Draw' : 'Nobody won';
  const why = reason === 'project' ? 'Warp drive running' : reason === 'cash' ? 'Most cash when the time was up' : reason === 'draw' ? 'Everybody agreed' : 'All players conceded';
  return { title, why, time: displayTime(tick) };
}

function card(v: View, c: Company, place: number) {
  const { conceded, project } = v.corps[c.seat];
  const [flagship] = [...(c.data?.fleet ?? [])].sort((a, b) => b.project - a.project || b.parts.length - a.parts.length);
  const { worth } = c.data ?? {};
  const all = c.data ? total(c.data) : 0;
  const share = (n: number) => `style="flex:${Math.max(0, n)}"`;
  return `<article class="card${c.won ? ' won' : ''}">
    <h3>${c.won ? icon('project') : `<i>${place}</i>`}<span class="cut">${esc(c.name)}</span>${c.own ? '<em>You</em>' : ''}${conceded ? '<em>Conceded</em>' : ''}</h3>
    ${flagship ? hull(c.seat, c.data!.fleet.indexOf(flagship), flagship) : c.data ? '<div class="hull"><small>No ship left</small></div>' : ''}
    ${v.mode === 'colony' ? '' : `<ul class="warp">${PROJECT.map((t) => {
      const p = project[t];
      return `<li class="${p.running ? 'on' : p.built ? 'built' : ''}"><span>${MODULES[t].name}</span><b>${p.running ? 'On' : p.built ? 'Built' : `${p.installed}/${p.needed}`}</b></li>`;
    }).join('')}</ul>`}
    ${worth && v.mode === 'colony' ? `<b class="finish-cash">${fmt(worth.cash / CREDIT)} cr</b>
      <small>Cash at finish</small>` : worth ? `<div class="worth"><b>${cr(all)}</b><small>all together</small><div class="split" aria-hidden="true"><i class="cash" ${share(worth.cash)}></i><i class="stock" ${share(worth.goods)}></i><i class="built" ${share(worth.ships)}></i></div>
    <small><i class="cash"></i>Cash ${cr(worth.cash)}</small><small><i class="stock"></i>Goods ${cr(worth.goods)}</small><small><i class="built"></i>Ships ${cr(worth.ships)}</small></div>` : ''}</article>`;
}

type Row = [label: string, value: (t: TallyReport, c: CompanyReport, seat: Seat) => string];
const UNKNOWN = '<span class="unknown">Not recorded</span>';
/** One line for every number, one column for every company. */
function table(list: Company[], sections: [title: string, rows: Row[]][]) {
  const cell = (c: Company, value: Row[1]) => `<td>${c.data?.tally ? value(c.data.tally, c.data, c.seat) : UNKNOWN}</td>`;
  return `<table><thead><tr><td></td>${list.map((c) => `<th scope="col" class="${c.won ? 'won' : ''}"><span class="cut">${esc(c.name)}</span>${c.own ? '<em>You</em>' : ''}</th>`).join('')}</tr></thead>
  ${sections
    .filter(([, rows]) => rows.length)
    .map(([title, rows]) => `<tbody>${title ? `<tr class="part"><th scope="rowgroup" colspan="${list.length + 1}">${title}</th></tr>` : ''}${rows.map(([label, value]) => `<tr><th scope="row">${label}</th>${list.map((c) => cell(c, value)).join('')}</tr>`).join('')}</tbody>`)
    .join('')}</table>`;
}
const named = (g: Good) => badge(g) + esc(GOOD_INFO[g].name);
/** Every good that somebody has some of. */
const kinds = (list: Company[], of: (t: TallyReport) => Stock) => GOODS.filter((g) => list.some((c) => c.data?.tally && of(c.data.tally)[g]));
const details = (g: Good) => tool('inspectPrice:' + g, GOOD_INFO[g].name + ' price history', 'chart', 'trade-detail') + named(g);
const units = (list: Company[], of: (t: TallyReport) => Stock, which = kinds(list, of)): Row[] => which.map((g) => [details(g), (t) => fmt(of(t)[g] ?? 0)]);

function goods(v: View, list: Company[]) {
  const { prices } = v.report!;
  const value = (s: Stock) => cr(GOODS.reduce((n, g) => n + (s[g] ?? 0) * (prices[g] ?? 0), 0));
  const found = kinds(list, (t) => t.gathered);
  // A product may only have changed hands at the exchange. Give it
  // one row here too, without repeating goods already in the report.
  const present = new Set([...found, ...kinds(list, t => t.made), ...kinds(list, t => t.returned ?? {})]);
  const traded = GOODS.filter(g => !present.has(g) && v.market[g]?.volume > 0);
  const ore = (s: Stock): Stock => Object.fromEntries(GOODS.filter((g) => isRaw(g) && s[g]).map((g) => [g, s[g]]));
  const parts = (s: Stock): Stock => Object.fromEntries(GOODS.filter((g) => !isRaw(g) && s[g]).map((g) => [g, s[g]]));
  return (
    table(list, [
      ['Ore brought in', [...units(list, (t) => t.gathered, found.filter(isRaw)), ['Worth', (t) => value(ore(t.gathered))]]],
      ['Made', [...units(list, (t) => t.made), ['Worth', (t) => value(t.made)]]],
      ['Materials from ship edits', units(list, (t) => t.returned ?? {})],
      ['Parts picked up in space', units(list, (t) => parts(t.gathered))],
      ['Other traded goods · units bought / sold', traded.map((g): Row =>
        [details(g), t => fmt(t.bought[g] ?? 0) + ' / ' + fmt(t.sold[g] ?? 0)])],
    ]) + '<p class="note">Worth: at the last price paid in this match, or the usual price for what nobody traded.</p>'
  );
}
const TRADES = { firm: 'Factory', maker: 'Dealer', quant: 'Speculator', colony: 'The colony' } as const;
/** How the traders and factories did that belong to nobody at the table. */
function neutral(list: readonly NeutralReport[]) {
  const best = [...list].sort((a, b) => b.cash + b.goods - a.cash - a.goods);
  const deals = (s: Stock) => {
    const [top] = GOODS.filter((g) => s[g]).sort((a, b) => s[b]! - s[a]!);
    return top ? `${fmt(sum(s))}<small>most of it ${esc(GOOD_INFO[top].name)}</small>` : 'None';
  };
  const row = ({ name, kind, cash, goods, bought, sold }: NeutralReport) =>
    `<tr><th scope="row">${esc(name)}<small>${TRADES[kind]}</small></th><td>${deals(bought)}</td><td>${deals(sold)}</td><td><b class="${cash + goods < 0 ? 'coral' : 'mint'}">${signed(cash + goods)}</b><small>${signed(cash)} in cash, ${signed(goods)} in goods</small></td></tr>`;
  return `<h3>Factories and traders</h3><table class="neutral"><thead><tr><td></td><th scope="col">Bought</th><th scope="col">Sold</th><th scope="col">Profit</th></tr></thead><tbody>${best.map(row).join('')}</tbody></table>
    <p class="note">They belong to nobody in the match and began with limited cash and goods. Goods count at the last price paid.</p>`;
}
function trade(list: Company[], others: readonly NeutralReport[] = []) {
  const top = (t: TallyReport) => {
    const cash = (g: Good) => (t.paid[g] ?? 0) + (t.earned[g] ?? 0);
    const best = GOODS.filter(cash).sort((a, b) => cash(b) - cash(a)).slice(0, 3);
    return best.map((g) => `<span class="deal">${named(g)}<small>${[t.bought[g] && t.bought[g] + ' bought', t.sold[g] && t.sold[g] + ' sold'].filter(Boolean).join(', ')}</small></span>`).join('') || 'None';
  };
  const open = (t: TallyReport) => sum(t.open);
  return (
    table(list, [
      [
        '',
        [
          ['Bought', (t) => `${plural(sum(t.bought), 'unit')}<small>${cr(sum(t.paid))} spent</small>`],
          ['Sold', (t) => `${plural(sum(t.sold), 'unit')}<small>${cr(sum(t.earned))} earned</small>`],
          ['Earned minus spent', (t) => signed(sum(t.earned) - sum(t.paid))],
          ['With other companies', (t) => `${plural(t.peers.units, 'unit')}<small>${cr(t.peers.cash)}</small>`],
          ['Most traded', top],
        ],
      ],
      [
        'Goods that were bought',
        [
          ['Profit from selling them again', (t) => (sum(t.resold) ? `<b class="${sum(t.proceeds) < sum(t.basis) ? 'coral' : 'mint'}">${signed(sum(t.proceeds) - sum(t.basis))}</b><small>${plural(sum(t.resold), 'unit')}: paid ${cr(sum(t.basis))}, sold for ${cr(sum(t.proceeds))}</small>` : 'None sold again')],
          ['Still there at the end', (t) => (open(t) ? `${plural(open(t), 'unit')}<small>paid ${cr(sum(t.openCost))}</small>` : 'None')],
          ['Built in, used up or lost', (t) => (sum(t.used) ? `${cr(sum(t.used))}<small>paid for them</small>` : 'None')],
        ],
      ],
    ]) +
    '<p class="note">Profit counts only goods that were bought and sold again. Goods are sold at the depot where they lie, and what got there first is sold first. What a company mined or made itself has no price it was bought at, so its sale is in “Sold” and not in the profit.</p>' +
    (others.length ? neutral(others) : '')
  );
}
const fights = (list: Company[]) =>
  table(list, [
    [
      '',
      [
        ['Damage to rivals', (t) => fmt(t.dealt)],
        ['Damage taken', (t) => fmt(t.taken)],
        ['Rival rooms destroyed', (t) => fmt(t.destroyed)],
        ['Own rooms lost', (t) => fmt(t.lost)],
        ['Ships lost', (t) => fmt(t.ships.length)],
        ['New ships after losing all', (_, c) => fmt(c.relief)],
      ],
    ],
  ]) + '<p class="note">Damage is the strength that rooms really lost. What a shield stopped is not in it. Damage taken also counts the quasar. Corridors and plating count as damage but not as rooms.</p>';
function ships(v: View, list: Company[]) {
  return list
    .map(({ data, name, own, seat }) => {
      if (!data) return '';
      const flying = data.fleet.map(
        (s, i) => `<li>${hull(seat, i, s, `<b class="cut">${esc(s.name)}</b><small>${plural(rooms(s.parts), 'room')} · ${s.health}% whole${s.project ? `<br>${s.project} of 3 warp rooms` : ''}</small>`)}</li>`,
      );
      const gone = (data.tally?.ships ?? []).map(
        (s, i) => `<li class="gone">${hull(seat, -1 - i, s, `<b class="cut">${esc(s.name)}</b><small>Lost at ${displayTime(s.tick)}${s.by === null ? '' : `<br>to ${esc(v.corps[s.by]?.name ?? 'Pirates')}`}</small>`)}</li>`,
      );
      return `<section><h3>${esc(name)}${own ? '<em>You</em>' : ''}</h3><ul class="fleet">${[...flying, ...gone].join('') || '<li><small>No ship left</small></li>'}</ul>${data.tally ? '' : '<p class="note">Lost ships were not recorded.</p>'}</section>`;
    })
    .join('');
}

function settlement(list: Company[], report: ColonyReport) {
  const row = (name: string, format: (t: ColonyTally) => string): Row =>
    [name, (_, __, seat) => report.companies[seat] ? format(report.companies[seat]) : UNKNOWN];
  const average = (value: number, n: number) => n ? fmt(Math.round(value / n)) + '%' : '—';
  return `<p>${plural(report.population, 'settler')} · ${fmt(report.wanted)} wanted · ${cr(report.cash)} in the treasury</p>` +
    table(list, [
      ['Passengers', [
        row('Boarded', (t) => fmt(t.boarded)),
        row('Delivered alive', (t) => fmt(t.delivered)),
        row('Rescued', (t) => fmt(t.rescued)),
        row('Died', (t) => fmt(t.dead)),
        row('Health on arrival', (t) => average(t.health, t.delivered)),
        row('Happiness on arrival', (t) => average(t.happiness, t.delivered)),
        row('Fares earned', (t) => cr(t.fares)),
      ]],
      ['Goods at the colony', [
        row('Sold', (t) => `${plural(sum(t.sold), 'unit')}<small>${cr(t.earned)} earned</small>`),
        row('Bought', (t) => `${plural(sum(t.bought), 'unit')}<small>${cr(t.paid)} spent</small>`),
      ]],
    ]);
}

/** Who won and how everybody did, over the whole screen. The map and the way out are one tap away. */
export function outcome(v: View, page: Page, host = false, busy = false) {
  const { title, why, time } = headline(v);
  const list = standings(v);
  const known = !!v.report;
  const colony = v.report?.colony;
  const extend = host && v.seat === 0 && v.result!.reason === 'cash'
    ? button('extend', 'Extend +' + EXTRA_MINUTES + ' min', 'clock', 'hot', busy)
    : '';
  const some = list.some((c) => c.data?.tally);
  const body =
    page === 'overall' || !known
      ? `<div class="standings">${list.map((c, i) => card(v, c, i + 1)).join('')}</div>${colony ? `<p class="note">Only cash counts. ${colony.population === 1 ? '1 person lives' : fmt(colony.population) + ' people live'} in the colony.</p>` : known ? '<p class="note">Goods and what is built into ships count at the last price paid in this match, or the usual price for what nobody traded.</p>' : '<p class="note">The phone that ran this match has a version of the game that does not send more than this.</p>'}`
      : page === 'colony' && colony ? settlement(list, colony)
      : page === 'ships'
        ? ships(v, list)
        : some
          ? page === 'goods'
            ? goods(v, list)
            : page === 'trade'
              ? trade(list, v.report!.neutral)
              : fights(list)
          : '<p class="note big">Not recorded. This match began in an earlier version of the game, which did not count this yet.</p>';
  return `<header class="${v.result!.winners.includes(v.seat) ? 'won' : ''}">${icon('project')}<div class="grow"><h2 class="cut">${esc(title)}</h2><small>${why} after ${time}</small></div>
    ${extend}${button('seeMap', 'Final map', 'map')}${button('exit', 'Leave', 'back', 'go')}</header>
    <nav>${known ? tabs('page', colony ? EXPEDITION_PAGES : PAGES, page) : ''}${button('startingMap', 'Starting map', 'map')}</nav><div class="scroll" data-key="page-${page}">${body}</div>`;
}
