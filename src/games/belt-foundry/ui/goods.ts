import {
  GOODS,
  GOOD_INFO,
  MODULES,
  MODULE_TYPES,
  RAW,
  RECIPES,
  bomOf,
  expand,
  isProject,
  isRaw,
  leftovers,
  rawIn,
  stockAboard,
  times,
  units,
  type Good,
  type MadeGood,
  type Recipe,
  type Tier,
  type View,
} from '../shared';
import { badge, stockKinds } from './atlas';
import { button, esc, fmt, icon } from './icons';
import { contents } from './presentation';
import { stepper } from './widgets';

/** What a good is and where it matters. The tests hold these lines against the catalogue. */
export const ABOUT: Readonly<Record<Good, string>> = {
  iron: 'Heavy rust-red ore. All steel starts here. There is some near every start and much more farther out.',
  copper: 'Ore that carries current. All wire comes from it. There is some near every start.',
  silica: 'Glassy sand in the rock. It goes into wafers and polymer. There is some near every start.',
  ice: 'Frozen water, for coolant. One small rock near every start has it. More lies closer to the depot.',
  carbon: 'Dark and light. It hardens steel and goes into polymer and wafers. There is some near every start.',
  stellium:
    'A rare violet crystal. Only reactor cores and navigation arrays need it. There is none near a start: look inside ordinary rock farther out.',
  steel: 'Strong plate and beams. Almost every room is built from it, and cannons fire it.',
  wire: 'Drawn copper for electronics, motors and batteries.',
  coolant: 'Keeps hot machines cool. Heat exchangers, batteries and shields need it.',
  polymer: 'Tough plastic for insulation and light parts.',
  wafer: 'Thin slices of silicon. Control assemblies, batteries and radars are built on them.',
  control: 'A small computer, ready to fit. Motors, radars and most advanced rooms need one.',
  truss: 'A stiff frame for big structures. The Hyperspace Manifold takes a lot of it.',
  motor: 'Moves heavy things, such as gun mounts, pumps and radar dishes.',
  exchanger: 'Carries heat away. Reactor cores and big warp rooms need it.',
  battery: 'Holds energy for beams, shields and warp rooms.',
  radar: 'Sees far and exactly. Navigation arrays and the Warp GNC need it.',
  core: 'A sealed power source for the Warp Energy Core and the Hyperspace Manifold.',
  nav: 'Finds the way through a jump. Only the Warp GNC needs it.',
};
const ROMAN = ['', 'I', 'II', 'III'];
export const fabFor = (tier: Tier) => 'Fabricator ' + ROMAN[tier] + (tier < 3 ? ' or higher' : '');

export const recipesWith = (g: Good): Recipe[] => Object.values(RECIPES).filter((r) => r.inputs[g]);
/** Rooms that are built with it, the three of the project first, then the ones that take most. */
export const roomsWith = (g: Good, project: View['project']) =>
  MODULE_TYPES.flatMap((type) => {
    const n = bomOf(type, project)[g];
    return n ? [{ type, n, project: isProject(type) }] : [];
  }).sort((a, b) => Number(b.project) - Number(a.project) || b.n - a.n);
export const shotWith = (g: Good) =>
  g === 'steel' ? MODULE_TYPES.filter((t) => 'weapon' in MODULES[t] && MODULES[t].weapon!.steel > 0) : [];

/** Where the units are that the player owns. Together they are always exactly what is owned. */
export function whereabouts(v: View, g: Good): { place: string; n: number }[] {
  const { owned, depot } = v.me;
  const places = [
    ...Object.entries(v.ships).flatMap(([id, s]) => (s.own ? [{ place: s.name, n: stockAboard(v, +id)[g] ?? 0 }] : [])),
    { place: 'Depot', n: Math.max(0, (depot.stock[g] ?? 0) - (depot.held[g] ?? 0)) },
  ];
  const rest = (owned[g] ?? 0) - places.reduce((sum, p) => sum + p.n, 0);
  // Finished in a fabricator, or in the hands of a bot that puts it away.
  return [...places, { place: 'In machines and with bots', n: rest }].filter((p) => p.n > 0);
}

/** Two digits are enough to compare. Whole numbers stay whole. */
const about = (n: number) => fmt(Math.round(n * 100) / 100);
const amount = (g: Good, n: number, mark = false) => `<span class="${mark ? 'marked' : ''}">${badge(g)}<b>${n}</b></span>`;
const formula = (r: Recipe, mark?: Good) =>
  stockKinds(r.inputs)
    .map((g) => amount(g, r.inputs[g]!, g === mark))
    .join('<i>+</i>') +
  icon('next') +
  amount(r.good, r.output);

export const GROUPS: readonly { name: string; goods: readonly Good[] }[] = [
  { name: 'Mined', goods: RAW },
  ...([1, 2, 3] as const).map((tier) => ({
    name: 'Fabricator ' + ROMAN[tier],
    goods: GOODS.filter((g): g is MadeGood => !isRaw(g) && RECIPES[g].tier === tier),
  })),
];
/** Every good there is, always in the same place. What the player has none of is grey, and can still be opened. */
export function goodsList(v: View) {
  return GROUPS.map(
    ({ name, goods }) =>
      `<h3>${name}</h3><div class="goods">${goods
        .map((g) => {
          const n = v.me.owned[g] ?? 0;
          return `<button type="button" data-key="${g}" data-do="resource:${g}" class="${n ? '' : 'none'}" aria-label="${esc(GOOD_INFO[g].name)}, ${n ? n + ' owned' : 'none'}">${badge(g)}<span>${esc(GOOD_INFO[g].name)}</span><b>${n}</b></button>`;
        })
        .join('')}</div>`,
  ).join('');
}

/** Ore for a made good: on average, and what it really takes when nothing is there yet. */
function oreTable(g: MadeGood, craft: number) {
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
        ? line('1 on average', (r) => (each[r] ? about(times(each[r], 1)) : '–')) +
          line(output + ' on average', (r) => (each[r] ? about(times(each[r], output)) : '–'))
        : ''
    }
    ${line(craft + ' from scratch', (r) => String(plan.raw[r] ?? '–'))}</tbody></table>
    <div class="row craft"><span>From scratch, make</span>${stepper('craft', 'units to make', craft, 1, 999)}</div>
    <small>${
      units(left)
        ? `Every batch runs whole, so ${craft} from scratch also leaves ${contents(left)}.`
        : `Every batch runs whole. For ${craft} nothing is left over.`
    } The average counts on using up what is left.</small>`;
}

/** Everything about one good: how many, what it is, how to get it, what it is for. */
export function goodPage(v: View, g: Good, craft: number) {
  const n = v.me.owned[g] ?? 0;
  const where = whereabouts(v, g);
  const recipe = isRaw(g) ? undefined : RECIPES[g];
  const makes = recipesWith(g);
  const rooms = roomsWith(g, v.project);
  const shots = shotWith(g);
  return `<div class="good-head${n ? '' : ' none'}">${badge(g)}<div><b>${n ? 'You have ' + n : 'You have none'}</b><small>${where
    .map((p) => esc(p.place) + ' ' + p.n)
    .join(' · ')}</small></div></div>
    ${
      recipe
        ? `<h3>Recipe</h3><div class="formula made">${formula(recipe)}</div><small>One batch · ${recipe.seconds} seconds · ${fabFor(recipe.tier)}</small>
      <p>${ABOUT[g]}</p><div class="parts-of">${stockKinds(recipe.inputs)
        .map((i) => button('resource:' + i, recipe.inputs[i] + ' ' + GOOD_INFO[i].name))
        .join('')}</div>${oreTable(recipe.good, craft)}`
        : `<h3>Mined</h3><p>${ABOUT[g]}</p><p>A drill cuts it out of rock. Bots fetch the loose pieces through an airlock.</p>`
    }
    <h3>Used to make</h3>${
      makes
        .map(
          (r) =>
            `<button type="button" class="use" data-key="${r.good}" data-do="resource:${r.good}" aria-label="${esc(GOOD_INFO[r.good].name)}: ${esc(contents(r.inputs))} make ${r.output}"><span class="cut">${esc(GOOD_INFO[r.good].name)}</span><span class="formula">${formula(r, g)}</span></button>`,
        )
        .join('') || '<p>No recipe uses it.</p>'
    }
    ${shots.length ? `<h3>Fired by</h3><p>${shots.map((t) => MODULES[t].name + ' ' + MODULES[t].weapon!.steel).join(' · ')} a shot</p>` : ''}
    ${
      rooms.length
        ? `<h3>Rooms built with it</h3><div class="rooms-with">${rooms
            .map((r) => `<span class="${r.project ? 'gold' : ''}">${esc(MODULES[r.type].name)}<b>${r.n}</b></span>`)
            .join('')}</div>`
        : ''
    }`;
}
