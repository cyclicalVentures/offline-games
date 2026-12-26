import {
  CARRY,
  GOODS,
  GOOD_INFO,
  HANDLE,
  HAULERS,
  MODULES,
  PACE,
  PACKET,
  RECIPES,
  TICK_RATE,
  boxOf,
  inspect,
  operatorsFrom,
  type MadeGood,
  type ModuleDef,
  type ModuleType,
  type Placed,
  type Recipe,
} from '../shared';
import { esc, fmt, icon } from './icons';
import { batchEnergy } from './stats';

/**
 * How many bots a design has and needs, and how much power. Everything is read from the catalogue and
 * from the rule that the host fills posts by. What nobody can know from a drawing is not made up: it is
 * an upper limit, and says so, or it is left out of the bar and named.
 */
type When = 'always' | 'work' | 'push' | 'fight';
const when = (d: ModuleDef): When =>
  d.weapon || d.shield ? 'fight' : d.thrust ? 'push' : d.drill || d.fab ? 'work' : 'always';
/** The most a room draws in a second. A gun fires once each time it has loaded. Shields draw by damage, not by time. */
const drawOf = ({ weapon, energy }: ModuleDef) => (weapon ? weapon.energy / weapon.reload : (energy?.use ?? 0));

export interface Capacity {
  /** The most bots that can live here. */
  bots: number;
  /** How many of them the ship lets stand at posts. The others always stay free to carry things. */
  hands: number;
  /** Posts that want a bot: while everything works, and at most, in a fight as well. */
  posts: { work: number; most: number };
  /** Energy each second. */
  output: number;
  /** Energy each second at most: while everything works, then also at full push, then also firing without a break. */
  draw: { work: number; push: number; most: number };
  /** Energy for each damage, of every kind of shield aboard. */
  shields: number[];
  /** Energy that fits in when everything is full. An amount, not a rate. */
  stored: { reactors: number; rooms: number };
  names: Record<When, Map<ModuleType, number>>;
}
export function capacityOf(modules: readonly { type: ModuleType }[]): Capacity {
  const names = { always: new Map(), work: new Map(), push: new Map(), fight: new Map() } as Capacity['names'];
  const posts = { always: 0, work: 0, push: 0, fight: 0 },
    draw = { ...posts },
    stored = { reactors: 0, rooms: 0 };
  let bots = 0,
    output = 0;
  const shields = new Set<number>();
  for (const { type } of modules) {
    const d = MODULES[type] as ModuleDef;
    const at = when(d);
    bots += d.bots ?? 0;
    output += d.reactor?.output ?? 0;
    stored.reactors += d.reactor?.store ?? 0;
    stored.rooms += d.energy?.store ?? 0;
    posts[at] += d.posts?.length ?? 0;
    draw[at] += drawOf(d);
    if (d.shield) shields.add(d.shield.energyPerDamage);
    if (d.posts || d.energy) names[at].set(type, (names[at].get(type) ?? 0) + 1);
  }
  const atWork = posts.always + posts.work;
  const steady = draw.always + draw.work;
  return {
    bots,
    hands: operatorsFrom(bots),
    posts: { work: atWork, most: atWork + posts.fight },
    output,
    draw: { work: steady, push: steady + draw.push, most: steady + draw.push + draw.fight },
    shields: [...shields].sort((a, b) => a - b),
    stored,
    names,
  };
}
/** What a fabricator makes now, by its place in the list of modules. Unknown in a blueprint. */
export type Making = ReadonlyMap<number, MadeGood>;
const loads = ({ inputs, output, seconds }: Recipe) =>
  (GOODS.reduce((n, g) => n + Math.ceil((inputs[g] ?? 0) / CARRY), 0) + Math.ceil(output / CARRY)) / seconds;
/**
 * About how many bots are busy carrying while every room works: energy from the nearest reactor, goods from
 * and to the nearest storage room, there and back. Without a recipe a fabricator counts as an average one of
 * its kind. A guess that helps to choose, never a rule. Real factories came out within a sixth of it, see
 * `capacity.test.ts`. Ore from drills is not in it, because nobody knows the rock yet.
 */
export function carriers(modules: readonly Placed[], making?: Making): number {
  const middle = (m: Placed) => {
    const { x, y, w, h } = boxOf(m);
    return [x + w / 2, y + h / 2];
  };
  const places = (has: (d: ModuleDef) => unknown) => modules.filter((m) => has(MODULES[m.type])).map(middle);
  const reactors = places((d) => d.reactor),
    stores = places((d) => d.storage);
  // Seconds for one load, with a quarter more to get to where the next one lies.
  const trip = (m: Placed, from: number[][]) => {
    if (!from.length) return 0;
    const [x, y] = middle(m);
    const far = Math.min(...from.map(([a, b]) => Math.abs(a - x) + Math.abs(b - y)));
    return ((2 * far * PACE + 2 * HANDLE) / TICK_RATE) * 1.25;
  };
  return modules.reduce((sum, m, i) => {
    const d = MODULES[m.type] as ModuleDef;
    const at = when(d);
    if (!d.energy || (at !== 'always' && at !== 'work')) return sum;
    sum += (d.energy.use / PACKET) * trip(m, reactors);
    if (!d.fab) return sum;
    const good = making?.get(i);
    const kinds = Object.values(RECIPES).filter((r) => (good ? r.good === good : r.tier === d.fab!.tier));
    return sum + (kinds.reduce((n, r) => n + loads(r), 0) / kinds.length) * trip(m, stores);
  }, 0);
}
/** Whether something that should run all day cannot. Short peaks in flight or in a fight live on what is stored. */
export const botsShort = (c: Capacity) => c.posts.most > c.hands;
export const powerShort = (c: Capacity) => c.draw.work > c.output;

const whole = (n: number) => fmt(Math.round(n));
const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's');
const range = (a: number, b: number) => whole(a) + (Math.round(b) > Math.round(a) ? '–' + whole(b) : '');

/** One line each, for a list of facts and for whoever hears the screen. */
export const botsLine = (c: Capacity) =>
  `${plural(c.bots, 'bot')} at most, ${c.hands} can stand at posts · ${plural(c.posts.work, 'post')} at work` +
  (c.posts.most > c.posts.work ? `, ${c.posts.most} with a fight` : '');
export const powerLine = (c: Capacity) =>
  `Makes ${whole(c.output)}/s · uses up to ${whole(c.draw.work)}/s at work` +
  (c.draw.push > c.draw.work ? `, ${whole(c.draw.push)}/s at full push` : '') +
  (c.draw.most > c.draw.push ? `, ${whole(c.draw.most)}/s firing as well` : '') +
  (c.shields.length ? ', and more when shields take damage' : '');

const carryLine = (c: Capacity, carry: number) => {
  const n = Math.max(1, Math.round(carry));
  return `About ${plural(n, 'bot')} busy carrying while everything works (estimate).${c.posts.work + n > c.bots ? ' Rooms will often wait for goods or energy.' : ''}`;
};

/** Marks above the bar. Each has its own shape, the same as in the panel that explains them. */
const shapes = { work: 'M-4 0h8L0 6Z', carry: 'M-3 .5h6v5h-6Z', push: 'M-3.5 0h3L3 3l-3.5 3h-3l3-3Z', fight: 'M0-1 4 3 0 7-4 3Z' };
type Mark = keyof typeof shapes;
const sign = (k: Mark) => `<svg class="sign ${k}" viewBox="-6 -2 12 10" aria-hidden="true"><path d="${shapes[k]}"/></svg>`;
/** `full` is solid, `rest` is there but kept for something else. What is needed beyond that shows as stripes. */
function bar(full: number, rest: number, marks: [Mark, number][]) {
  const top = Math.max(1, full + rest, ...marks.map(([, n]) => n));
  const at = (n: number) => ((n / top) * 100).toFixed(1) + '%';
  return `<svg class="gauge" height="16" aria-hidden="true"><rect class="lack" y="8" width="100%" height="8"/><rect class="has" y="8" width="${at(full + rest)}" height="8"/>
    <rect class="full" y="8" width="${at(full)}" height="8"/><rect class="rest" x="${at(full)}" y="12" width="${at(rest)}" height="4"/>
    ${marks.map(([k, n]) => `<svg class="${k}" x="${at(n)}" y="1" overflow="visible"><path class="post" d="M0 6v9"/><path d="${shapes[k]}"/></svg>`).join('')}</svg>`;
}
const botsBar = (c: Capacity, carry: number) =>
  bar(c.hands, c.bots - c.hands, [
    ['carry', c.posts.work + carry],
    ['work', c.posts.work],
    ...(c.posts.most > c.posts.work ? [['fight', c.posts.most] as [Mark, number]] : []),
  ]);
const powerBar = (c: Capacity) =>
  bar(c.output, 0, [
    ['work', c.draw.work],
    ...(c.draw.push > c.draw.work ? [['push', c.draw.push] as [Mark, number]] : []),
    ...(c.draw.most > c.draw.push ? [['fight', c.draw.most] as [Mark, number]] : []),
  ]);

/** Both meters on one line above the grid. `held` is a part that is not placed yet and counted already. */
export function meters(c: Capacity, carry: number, held?: ModuleType) {
  const next = held ? '→ ' : '';
  const row = (short: boolean, glyph: 'bot' | 'power', gauge: string, text: string) =>
    `<span class="line${short ? ' short' : ''}">${icon(glyph)}${gauge}<b>${text}</b>${icon(short ? 'alert' : 'check')}</span>`;
  return `<button type="button" data-do="capacity" aria-label="Bots and power${held ? ' with ' + esc(MODULES[held].name) : ''}. ${botsLine(c)}. ${carryLine(c, carry)} ${powerLine(c)}.">
    ${row(botsShort(c), 'bot', botsBar(c, carry), `${next}${range(c.posts.work, c.posts.most)} of ${c.hands}`)}
    ${row(powerShort(c), 'power', powerBar(c), `${next}${range(c.draw.work, c.draw.most)}${c.shields.length ? '+' : ''} of ${whole(c.output)}/s`)}</button>`;
}

/** Without the reactors, which draw nothing. */
const users = (m: Map<ModuleType, number>) => new Map([...m].filter(([t]) => MODULES[t].energy));
const list = (...maps: Map<ModuleType, number>[]) =>
  maps.flatMap((m) => [...m].map(([t, n]) => (n > 1 ? n + ' × ' : '') + MODULES[t].name)).join(', ');
/** The same meters with everything they are made of. */
export function capacityPanel(modules: readonly Placed[], making: Making = new Map()) {
  const c = capacityOf(modules),
    carry = carriers(modules, making);
  const { always, work, fight } = c.names;
  const apart = [...new Set(inspect(modules).issues.flatMap(({ code, at }) => (at !== undefined && (code === 'cutOff' || code === 'noAccess') ? [at] : [])))];
  const rows = (all: [string, string | false][]) =>
    `<dl class="stats">${all.flatMap(([k, v]) => (v ? [`<dt>${k}</dt><dd>${v}</dd>`] : [])).join('')}</dl>`;
  const batches = new Map([...making].map(([i, good]) => [modules[i].type, good] as const).map(([type, good]) => [type + good, `${GOOD_INFO[good].name} in ${MODULES[type].name}: ${batchEnergy(type, good)} energy over ${RECIPES[good].seconds} s`]));
  return `<div class="capacity-panel stack">
    ${apart.length ? `<p class="coral">Bots cannot get to ${esc(list(tally(apart.map((i) => modules[i].type))))}. This is counted below as if they could.</p>` : ''}
    <h3>${icon('bot')} Bots</h3>${botsBar(c, carry)}
    ${rows([
      ['Live here', `${c.bots} at most`],
      ['Stay free', `${c.bots - c.hands} to carry energy and goods. Every ship keeps about ${Math.round(HAULERS.share * 100)}% of its bots free, and never fewer than ${HAULERS.least}.`],
      ['Can stand at posts', `${c.hands}`],
      [sign('work') + ' At work', `${plural(c.posts.work, 'post')} · ${list(always, work) || 'none'}`],
      [sign('carry') + ' Carrying', `${carryLine(c, carry)} Not a rule: it changes with recipes and distances, and ore from drills is extra.`],
      [sign('fight') + ' In a fight', c.posts.most > c.posts.work && `${plural(c.posts.most, 'post')} · also ${list(fight)}`],
    ])}
    <p class="${botsShort(c) ? 'coral' : ''}">${
      c.posts.work > c.hands
        ? 'Not every room can work at once. The least important ones wait for a bot.'
        : botsShort(c)
          ? 'Enough bots at work. In a fight guns and shields come first, and other rooms wait for a bot.'
          : 'Enough bots for every post at once.'
    }</p>
    <h3>${icon('power')} Power</h3>${powerBar(c)}
    ${rows([
      ['Makes', `${whole(c.output)} energy each second, with a bot at every reactor`],
      [sign('work') + ' At work', `up to ${fmt(c.draw.work)}/s · ${list(users(always), work) || 'nothing'}`],
      [sign('push') + ' Full push', c.draw.push > c.draw.work && `up to ${fmt(c.draw.push - c.draw.work)}/s more, only if all thrusters push as hard as they can at the same time`],
      [sign('fight') + ' Firing', c.draw.most > c.draw.push && `up to ${fmt(Math.round((c.draw.most - c.draw.push) * 10) / 10)}/s more, with every gun firing without a break`],
      ['Shields', !!c.shields.length && `${c.shields.join(' or ')} energy for each damage they take. It depends on the enemy, so it is not in the bar.`],
      ['Each batch', [...batches.values()].join('<br>')],
      ['Stored', `Room for ${fmt(c.stored.reactors + c.stored.rooms)} energy: ${fmt(c.stored.reactors)} in reactors and ${fmt(c.stored.rooms)} in other rooms. This is an amount, not energy each second. It carries a ship through short peaks.`],
    ])}
    <p class="${powerShort(c) ? 'coral' : ''}">${
      powerShort(c)
        ? 'Not enough power for all rooms to work without a break.'
        : c.draw.most > c.output || c.shields.length
          ? 'Enough power at work. Long flights and fights can use up what is stored.'
          : 'Enough power for everything at once.'
    }</p>
    <small>Counted as if everything is whole, switched on and supplied. Bots also have to carry the energy to each room.</small></div>`;
}
const tally = (types: ModuleType[]) => {
  const all = new Map<ModuleType, number>();
  for (const t of types) all.set(t, (all.get(t) ?? 0) + 1);
  return all;
};
