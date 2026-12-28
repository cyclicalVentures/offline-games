import {
  CREDIT,
  GOOD_INFO,
  MODULES,
  COLONY_RECIPES,
  canFabricate,
  batchSeconds,
  tieredFabs,
  buildableIn,
  goodsIn,
  type ModuleDef,
  RAW,
  RECIPES,
  bomOf,
  comingTo,
  expand,
  isProject,
  isRaw,
  leftovers,
  rawIn,
  stockAboard,
  times,
  units,
  usedDepot,
  quote,
  quoteStock,
  type Good,
  type FabGood,
  type GameMode,
  type ModuleType,
  type Recipe,
  type Stock,
  type Tier,
  type View,
} from '../shared';
import { badge, stockKinds } from './atlas';
import { distance } from './gestures';
import { button, esc, fmt, icon, tool } from './icons';
import { Liquidation, valueDetail, valueList, type ResourceFilter } from './liquidation';
import { cells } from './inspection';
import { contents, oneBook } from './presentation';
import { exchangesOf, stationName, stationNear } from './station';
import { productionControls } from './ship-production';
import { stepper } from './widgets';

/** What a good is and where it matters. The tests hold these lines against the catalogue. */
export const ABOUT: Readonly<Record<Good, string>> = {
  iron: 'Heavy rust-red ore. All steel starts here. There is some near every start and much more farther away.',
  copper: 'Ore that carries current. All wire comes from it. There is some near every start.',
  silica: 'Glassy sand in the rock. It goes into wafers and polymer. There is some near every start.',
  ice: 'Frozen water, for coolant. One small rock near every start has it. More lies farther away.',
  carbon: 'Dark and light. It hardens steel and goes into polymer and wafers. There is some near every start.',
  stellium:
    'A rare violet crystal. Only what a Fabricator III makes needs it: reactor cores, navigation arrays and power assemblies. There is none near a start, and it sits deep inside ordinary rock.',
  steel: 'Strong plate and beams. Almost every room is built from it, and cannons fire it.',
  wire: 'Drawn copper for electronics and motors.',
  coolant: 'Keeps hot machines cool. Heat exchangers, batteries and shields need it.',
  polymer: 'Tough plastic for insulation and light parts.',
  wafer: 'Thin slices of silicon. Control assemblies, motors and radars are built on them.',
  control: 'A small computer, ready to fit. Radars, reactor cores and most advanced rooms need one.',
  truss: 'A stiff frame for big structures. The Hyperspace Manifold takes a lot of it.',
  motor: 'Moves heavy things, such as gun mounts, pumps and radar dishes.',
  exchanger: 'Carries heat away. Reactor cores and big warp rooms need it.',
  battery: 'Holds energy for beams, shields and warp rooms.',
  radar: 'Sees far and exactly. Navigation arrays and the Warp GNC need it.',
  core: 'A sealed power source for the Warp Energy Core and the Hyperspace Manifold.',
  nav: 'Finds the way through a jump. Only the Warp GNC needs it.',
  powerAssembly: 'Carries a lot of power and heat. It is for heavy and advanced rooms.',
  water: 'People drink it, wash with it and breathe what an oxygen generator makes of it. Greenhouses need it too. Only 5 barrels fit in a stack.',
  food: 'What people eat. It grows in greenhouses and on the farms of the colony. Only 5 units fit in a stack.',
  cultures: 'Living cells that turn water into air and food. They are built into a room for good and never run out. Only the colony makes them.',
  niu: 'A durable processor for an Automation Core. Build one in a Fabricator III or buy it at an exchange.',
  lattice: 'Carries more power than any wire. It is built into the strongest rooms for good. Only the colony makes it.',
};
/** Rooms that make things, the simplest first. Each one also makes everything a simpler one does. */
const MAKERS = buildableIn('warp').flatMap((type) => {
  const { name, fab } = MODULES[type] as ModuleDef;
  return fab ? [{ name, tier: fab.tier }] : [];
}).sort((a, b) => a.tier - b.tier);
/** The basic time belongs to the first machine that can run the recipe. */
function higherTimes(r: Recipe) {
  if (!tieredFabs() || r.tier === 3) return '';
  const names = ['', 'I', 'II', 'III'];
  return ' on ' + names[r.tier] + ([2, 3] as const).filter(t => t > r.tier)
    .map(t => ` · ${names[t]} ${batchSeconds(r, t)} s`).join('');
}
/** The simplest room that can make something of this tier. */
export const makerOf = (tier: Tier) => MAKERS.find((m) => m.tier >= tier)!.name;
export const fabFor = (tier: Tier) => makerOf(tier) + (tier < MAKERS.at(-1)!.tier ? ' or higher' : '');

/** What a fabricator does to make it. There is none for ore and for what only grows or comes from the colony. */
export const recipeOf = (g: Good, mode?: GameMode) =>
  mode && !canFabricate(mode, g) ? undefined : (RECIPES as Partial<Record<Good, Recipe>>)[g];
/** Every recipe of a match of this kind. */
export const recipesIn = (mode: GameMode): Recipe[] => Object.values(RECIPES).filter((r) => canFabricate(mode, r.good));
export const recipesWith = (g: Good, mode: GameMode = 'warp'): Recipe[] => recipesIn(mode).filter((r) => r.inputs[g]);
/** Rooms that are built with it, the three of the project first, then the ones that take most. */
export const roomsWith = (g: Good, project: View['project'], mode: GameMode = 'warp') =>
  buildableIn(mode).flatMap((type) => {
    const n = bomOf(type, project)[g];
    return n ? [{ type, n, project: isProject(type) }] : [];
  }).sort((a, b) => Number(b.project) - Number(a.project) || b.n - a.n);
export const shotWith = (g: Good) =>
  g === 'steel' ? buildableIn('warp').filter((t) => 'weapon' in MODULES[t] && MODULES[t].weapon!.steel > 0) : [];
/** Rooms for people that use it up. */
export const usedBy = (g: Good, mode: GameMode): ModuleType[] =>
  buildableIn(mode).filter((t) => {
    const { bins, fab } = MODULES[t] as ModuleDef;
    return !fab && !!bins?.[g];
  });

/** Where the units are that the player owns. Together they are always exactly what is owned. */
export function whereabouts(v: View, g: Good): { place: string; n: number }[] {
  const { owned, depot } = v.me;
  const places = [
    ...Object.entries(v.ships).flatMap(([id, s]) => (s.own ? [{ place: s.name, n: stockAboard(v, +id)[g] ?? 0 }] : [])),
    ...depot.stations.slice(0, exchangesOf(v).length).map(({ stock, held }, i) => ({
      place: stationName(v, i),
      n: Math.max(0, (stock[g] ?? 0) - (held[g] ?? 0)),
    })),
  ];
  const rest = (owned[g] ?? 0) - places.reduce((sum, p) => sum + p.n, 0);
  // Finished in a fabricator, or in the hands of a bot that puts it away.
  return [...places, { place: 'In machines and with bots', n: rest }].filter((p) => p.n > 0);
}

/** What a freighter brings. It is paid for, but nobody can use it yet, so it is not in `whereabouts`. */
const onTheWay = (v: View, g: Good) =>
  exchangesOf(v).map((_, i) => ({ place: 'On the way to ' + stationName(v, i), n: comingTo(v, i)[g] ?? 0 })).filter((p) => p.n);

/** Some goods have another use where there is no warp drive to build. */
const COLONY_ABOUT: Partial<Record<Good, string>> = {
  niu: 'Only the colony makes these processors. Collect one there or buy a delivered unit at an exchange. Each Automation Core needs one.',
  ice: 'Frozen water. Fabricators melt it for drinking water, and make coolant from it. One small rock near every start has it. More lies farther away.',
  truss: 'A stiff frame for big structures. Homes in the colony and rec halls take some of it.',
  exchanger: 'Carries heat away. Reactor cores and advanced oxygen generators need it.',
  battery: 'Holds energy for beams, shields and battery rooms.',
  radar: 'Sees far and exactly. Navigation arrays need it.',
  core: 'A sealed power source.',
  nav: 'Finds the way over long distances.',
};
/** What is said about a good in this match. Older matches go on with the map they began with, without a quasar. */
export const about = (v: Pick<View, 'map' | 'mode'>, g: Good) =>
  (v.mode === 'colony' ? (COLONY_ABOUT[g] ?? ABOUT[g]) : ABOUT[g]) + (v.map.quasar && (g === 'stellium' || g === 'copper' || g === 'silica') ? ' The richest rocks lie in the middle, within reach of the quasar.' : '');

/** Two digits are enough to compare. Whole numbers stay whole. */
const rounded = (n: number) => fmt(Math.round(n * 100) / 100);
const amount = (g: Good, n: number, mark = false) => `<span class="${mark ? 'marked' : ''}">${badge(g)}<b>${n}</b></span>`;
const formula = (r: Recipe, mark?: Good) =>
  stockKinds(r.inputs)
    .map((g) => amount(g, r.inputs[g]!, g === mark))
    .join('<i>+</i>') +
  icon('next') +
  amount(r.good, r.output);

interface Group {
  name: string;
  goods: readonly Good[];
}
export const groupsIn = (mode: GameMode): readonly Group[] => [
  { name: 'Mined', goods: RAW },
  ...([1, 2, 3] as const).map((tier) => ({ name: makerOf(tier), goods: goodsIn(mode).filter((g) => recipeOf(g, mode)?.tier === tier) })),
  { name: 'Grown', goods: goodsIn(mode).filter((g) => g === 'food') },
  { name: 'Made by the colony', goods: goodsIn(mode).filter((g) => mode === 'colony' && g in COLONY_RECIPES) },
].filter(({ goods }) => goods.length);
export const GROUPS = groupsIn('warp');
/** In the lesson there is no exchange. */
export function goodsList(v: View, open?: Good) {
  return groupsIn(v.mode).map(
    ({ name, goods }) =>
      `<h3>${name}</h3><div class="goods">${goods
        .map((g) => {
          const n = v.me.owned[g] ?? 0;
          return `<button type="button" data-key="${g}" data-do="resource:${g}" class="${[n ? '' : 'none', g === open ? 'active' : ''].join(' ').trim()}" aria-label="${esc(GOOD_INFO[g].name)}, ${n ? n + ' owned' : 'none'}">${badge(g)}<span>${esc(GOOD_INFO[g].name)}</span><b>${n}</b></button>`;
        })
        .join('')}</div>`,
  ).join('');
}

/** Ore for a made good: on average, and what it really takes when nothing is there yet. */
function oreTable(g: FabGood, craft: number, showQuantity: boolean) {
  const { output } = RECIPES[g];
  const each = rawIn(g);
  const plan = expand({ [g]: craft });
  const left = leftovers({ [g]: craft }, plan);
  const kinds = RAW.filter((r) => each?.[r] || plan.raw[r]);
  const line = (name: string, cell: (r: (typeof RAW)[number]) => string) =>
    `<tr><th scope="row">${name}</th>${kinds.map((r) => `<td>${cell(r)}</td>`).join('')}</tr>`;
  return `<h3>Ore it takes</h3>
    <table class="ore-cost"><thead><tr><td></td>${kinds.map((r) => `<th scope="col">${badge(r)}<small>${esc(GOOD_INFO[r].name.replace(' ore', ''))}</small></th>`).join('')}</tr></thead><tbody>
    ${
      each
        ? line('1 on average', (r) => (each[r] ? rounded(times(each[r], 1)) : '–')) +
          line(output + ' on average', (r) => (each[r] ? rounded(times(each[r], output)) : '–'))
        : ''
    }
    ${line(craft + ' from scratch', (r) => String(plan.raw[r] ?? '–'))}</tbody></table>
    ${showQuantity ? `<div class="row craft"><span>From scratch, make</span>${stepper('craft', 'units to make', craft, 1, 100000)}</div>` : ''}
    <small>${
      units(left)
        ? `Every batch runs whole, so ${craft} from scratch also leaves ${contents(left)}.`
        : `Every batch runs whole. For ${craft} nothing is left over.`
    } The average counts on using up what is left.</small>`;
}

/**
 * One batch on the market right now, in cents: bought ready, bought as ingredients, and sold. Null where there are not
 * enough offers. It says nothing about the time and the energy of the fabricator.
 */
export function makeOrBuy(v: Pick<View, 'market'>, { good, inputs, output }: Recipe) {
  const books = { ...v.market };
  for (const g of [good, ...stockKinds(inputs)]) books[g] = oneBook(books[g]);
  const all = (side: 'buy' | 'sell') => {
    const q = quote(books[good], side, 0, output);
    return q.left ? null : q.cash;
  };
  const parts = quoteStock({ market: books }, 0, inputs);
  return { buy: all('buy'), make: units(parts.missing) ? null : parts.cash, sell: all('sell'), missing: parts.missing };
}
function deal(v: View, recipe: Recipe) {
  const { buy, make, sell, missing } = makeOrBuy(v, recipe);
  const n = recipe.output,
    name = GOOD_INFO[recipe.good].name.toLowerCase();
  const cost = (cents: number | null, none: string) => (cents === null ? `<small>${none}</small>` : `<b>${fmt(cents / CREDIT)} cr</b>`);
  const than = (a: number, b: number, more: string, less: string) => (a === b ? 'the same' : `${fmt(Math.abs(a - b) / CREDIT)} cr ${a > b ? more : less}`);
  const said = [
    buy !== null && make !== null ? (buy === make ? 'Making them costs as much as buying them.' : `Making them ${buy > make ? 'saves' : 'costs'} ${than(buy, make, '', 'more')}.`) : '',
    sell !== null && make !== null ? (sell === make ? 'Sold, they bring back what the ingredients cost.' : `Sold, they bring ${than(sell, make, 'more', 'less')} than the ingredients cost.`) : '',
  ].filter(Boolean);
  return `<h3>Make or buy</h3><div class="deal">
      <div class="row"><span>Buy ${n} ${name}</span>${cost(buy, 'not enough on sale')}</div>
      <div class="row"><span>Buy the ingredients for ${n}</span>${cost(make, 'no ' + contents(missing) + ' on sale')}</div>
      <div class="row"><span>Sell ${n} ${name}</span>${cost(sell, 'not enough wanted')}</div>
    </div>${said.length ? `<p>${said.join(' ').replace(/ \./g, '.')}</p>` : ''}<small>At the prices of right now. Without the energy and the time it takes.</small>`;
}

/** Rocks and wrecks that are known to hold it, nearest first. */
export const sources = (v: View, g: Good, from: { x: number; y: number }) =>
  Object.entries(v.rocks)
    .filter(([, r]) => r.ores.includes(g))
    .map(([id, rock]) => ({ id: +id, rock, far: distance(from, rock) }))
    .sort((a, b) => a.far - b.far);
/** This many are enough to choose from. The map shows the rest. */
const NEAREST = 5;
function sourceRows(v: View, g: Good, from: { x: number; y: number } | undefined, map: boolean) {
  const all = sources(v, g, from ?? v.map.stations[stationNear(v)]);
  const hint = g === 'stellium' && v.map.quasar ? 'Most of it lies around the quasar.' : 'Fly farther out to find some.';
  if (!all.length) return isRaw(g) ? `<h3>Where it is</h3><p>No known rock has it. ${hint}</p>` : '';
  return `<h3>Where it is</h3>${all
    .slice(0, NEAREST)
    .map(({ id, rock, far }) => {
      const n = rock.live && rock.stock ? String(rock.stock[g] ?? 0) : '?';
      const others = rock.ores.filter((o) => o !== g);
      const text = `<span>${rock.kind === 'wreck' ? 'Wreck' : 'Rock'} <b>${n}</b>${others.length ? '<small>with ' + others.map((o) => badge(o)).join('') + '</small>' : ''}</span><small>${cells(far)} from ${from ? 'your ship' : 'the depot'}</small>`;
      return map
        ? `<button type="button" class="ore" data-key="${id}" data-do="site:${id}" aria-label="${rock.kind === 'wreck' ? 'Wreck' : 'Rock'}, ${n === '?' ? 'amount unknown' : n + ' units'}, ${cells(far)} away. Show on the map.">${text}${icon('next')}</button>`
        : `<div class="ore" data-key="${id}">${text}</div>`;
    })
    .join('')}
    <small>${all.length > NEAREST ? all.length - NEAREST + ' more are farther away. ' : ''}${
      all.slice(0, NEAREST).some(({ rock }) => !rock.live) ? 'A ? means out of sight: fly closer to see how much there is.' : ''
    }</small>`;
}

/** The inventory half of the Resources page: every good on the left, one of them on the right. */
export function inventory(
  v: View,
  g: Good,
  { craft, opened, from, map, station = stationNear(v), shipId, busy = false }: {
    craft: number; opened: boolean; from?: { x: number; y: number }; map: boolean; station?: number;
    shipId?: number; busy?: boolean;
  },
  valuation = new Liquidation(),
  filter: ResourceFilter = 'all',
) {
  const estimate = valuation.estimate(v);
  const recipe = recipeOf(g, v.mode);
  const ship = shipId !== undefined ? v.ships[shipId] : undefined;
  const orders = ship?.own ? ship.production : undefined;
  const work = shipId !== undefined && recipe ? productionControls(v, shipId, recipe, craft, busy) : '';
  const active = orders?.some(o => o.good === g && o.status !== 'done');
  const canMake = ship?.own && recipe && Object.values(ship.modules).some(m => !m.leaving && m.fab && m.fab.tier >= recipe.tier);
  const n = estimate?.rows.get(g)?.owned ?? v.me.owned[g] ?? 0;
  const { depot } = v.me,
    book = oneBook(v.market[g]);
  const ask = book.asks[0]?.[0], bid = book.bids[0]?.[0];
  const spread = ask && bid ? ' · Spread ' + fmt((ask - bid) / CREDIT) + ' cr' : '';
  return `<section class="exchange inventory ${opened ? 'focused' : ''}" data-key="inventory">
    <section class="listing"><div class="scroll stack">${estimate ? valueList(v, estimate, g, filter, station, orders) : goodsList(v, g)}
      ${estimate ? '' : `<small>${v.practice ? 'Everything free to use on your ship and with your bots.' : 'Everything free to use on your ships, in the depot and with your bots.'}</small>`}</div>
      ${v.practice || !map ? '' : `<div class="actions">${button('depot', `${stationName(v, station)} · ${fmt(usedDepot(depot) - depot.incoming)}/${fmt(depot.capacity)} stored${from ? ' · ' + cells(distance(from, v.map.stations[station])) + ' away' : ''}`, 'depot')}</div>`}</section>
    <section class="detail" data-key="${g}"><div class="row trade-head"><div class="line"><span class="list-back">${tool('list', 'All resources', 'back')}</span>${badge(g)}<h3>${esc(GOOD_INFO[g].name)}</h3></div><b class="${n ? '' : 'sub'}">${n ? 'You have ' + n : 'You have none'}</b></div>
      <div class="scroll stack">${work}${estimate ? valueDetail(estimate, g) : ''}${goodPage(v, g, craft, from, map, !canMake || !!active)}</div>
      ${v.practice ? '' : `<div class="actions">${button('exchange:' + g, 'Market' + spread, 'trade', 'go')}</div>`}</section></section>`;
}

/** Where goods come from that no fabricator makes. */
function origin(g: Good) {
  if (g === 'food') {
    const { food, water } = (MODULES.greenhouse as ModuleDef).farm!;
    return `<h3>Grown</h3><div class="formula made">${amount('water', water)}${icon('next')}${amount('food', food)}</div><small><b class="maker">${MODULES.greenhouse.name}</b> · in a minute</small>`;
  }
  const inputs = (COLONY_RECIPES as Partial<Record<Good, Stock>>)[g];
  return inputs ? `<h3>Made by the colony</h3><div class="formula made">${stockKinds(inputs).map((i) => amount(i, inputs[i]!)).join('<i>+</i>')}${icon('next')}${amount(g, 1)}</div><small>Bring what goes in to the colony, and buy it there. More healthy settlers make more of it.</small>` : '';
}
/** Everything about one good: where it is, what it is, how to get it, what it is for. */
export function goodPage(v: View, g: Good, craft: number, from?: { x: number; y: number }, map = true, showQuantity = true) {
  const where = [...whereabouts(v, g), ...onTheWay(v, g)];
  const recipe = recipeOf(g, v.mode);
  const makes = recipesWith(g, v.mode);
  const rooms = roomsWith(g, v.project, v.mode);
  const eaten = usedBy(g, v.mode);
  const shots = shotWith(g);
  // Ore is opened to find it, a made good for its recipe.
  const near = sourceRows(v, g, from, map);
  return `${where.length ? `<div class="where">${where.map((p) => `<span>${esc(p.place)} <b>${p.n}</b></span>`).join('')}</div>` : ''}
    ${
      recipe
        ? `<h3>Recipe</h3><div class="formula made">${stockKinds(recipe.inputs)
            .map(
              (i) =>
                `<button type="button" data-do="resource:${i}">${badge(i)}<b>${recipe.inputs[i]}</b> ${esc(GOOD_INFO[i].name)}</button>`,
            )
            .join('<i>+</i>')}${icon('next')}${amount(g, recipe.output)}</div><small><b class="maker">${esc(fabFor(recipe.tier))}</b> · ${recipe.seconds} seconds for one batch${higherTimes(recipe)}</small>
      <p>${about(v, g)}</p>${v.practice ? '' : deal(v, recipe)}`
        : !isRaw(g)
          ? `<p>${about(v, g)}</p>${origin(g)}`
          : `${near}<h3>Mined</h3><p>${about(v, g)}</p><p>A drill cuts it out of rock. Bots fetch the loose pieces through an airlock.</p>`
    }
    <h3>Used to make</h3>${
      makes
        .map(
          (r) =>
            `<button type="button" class="use" data-key="${r.good}" data-do="resource:${r.good}" aria-label="${esc(GOOD_INFO[r.good].name)}: ${esc(contents(r.inputs))} make ${r.output}, in ${esc(fabFor(r.tier))}"><span class="cut">${esc(GOOD_INFO[r.good].name)}<small>${esc(makerOf(r.tier))}</small></span><span class="formula">${formula(r, g)}</span></button>`,
        )
        .join('') || '<p>No recipe uses it.</p>'
    }
    ${eaten.length ? `<h3>Used up in</h3><p>${eaten.map((t) => MODULES[t].name).join(' · ')}</p>` : ''}
    ${shots.length ? `<h3>Fired by</h3><p>${shots.map((t) => MODULES[t].name + ' ' + MODULES[t].weapon!.steel).join(' · ')} a shot</p>` : ''}
    ${
      rooms.length
        ? `<h3>Rooms built with it</h3><div class="rooms-with">${rooms
            .map((r) => `<span class="${r.project ? 'gold' : ''}">${esc(MODULES[r.type].name)}<b>${r.n}</b></span>`)
            .join('')}</div>`
        : ''
    }
    ${recipe ? near + oreTable(recipe.good, craft, showQuantity) : ''}`;
}
