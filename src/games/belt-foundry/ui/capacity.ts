import {
  CARGO_MASS,
  CARRY,
  CELL,
  GOODS,
  GOOD_INFO,
  MADE,
  MODULES,
  PACE,
  PACKET,
  RECIPES,
  TICK_RATE,
  TURN,
  turnTime,
  batchSeconds,
  boxOf,
  handlingOf,
  massOf,
  inspect,
  type FabGood,
  type ModuleDef,
  type ModuleType,
  type Placed,
  type Recipe,
} from '../shared';
import { esc, fmt, icon } from './icons';
import { batchEnergy } from './stats';

/**
 * How many bots and how much power a design has, and about how much is good to have. Only advice: it
 * never decides what can be built, and the simulation does not know it. What a ship has is exact. What is
 * advised comes from the rooms, the way between them and what a ship does at the same time.
 */
export const DOING = ['work', 'mining', 'flying', 'fight'] as const;
export type Doing = (typeof DOING)[number];
/** What a fabricator makes now, by its place in the list of modules. Unknown in a blueprint. */
export type Making = ReadonlyMap<number, FabGood>;

/** Seconds to pick a load up and to put it down. */
export const HANDLING = 0.8;
/** Share of ore in the middle one of all rocks on the maps. */
export const ORE = 0.4;
/** How fast a bot flies outside, in cells a second. */
export const FLYING = 9;
/** A bot also has to get to where its next load lies. Real ships need about this much more, see `capacity.test.ts`. */
const BETWEEN = 1.25;

export interface Capacity {
  bots: number;
  /** Energy each second. */
  output: number;
  /** About what is good to have: enough for the busiest of the things below. */
  advised: { bots: number; power: number };
  /** The same for each thing the ship can do. At work means everything but drills, thrusters and guns. */
  each: Partial<Record<Doing, { posts: number; carrying: number; power: number }>>;
  /** Energy for each damage, of every kind of shield aboard. Nobody can know a rate for them. */
  shields: number[];
  /** Energy that fits in when everything is full. An amount, not a rate. */
  stored: { reactors: number; batteries: number; rooms: number };
}

const loads = ({ inputs, output }: Recipe) =>
  GOODS.reduce((n, g) => n + Math.ceil((inputs[g] ?? 0) / CARRY), 0) + Math.ceil(output / CARRY);

export function capacityOf(modules: readonly Placed[], making: Making = new Map()): Capacity {
  const defs = modules.map((m) => MODULES[m.type] as ModuleDef);
  const middles = modules.map((m) => {
    const { x, y, w, h } = boxOf(m);
    return [x + w / 2, y + h / 2] as const;
  });
  const places = (has: (d: ModuleDef) => unknown) => middles.filter((_, i) => has(defs[i]));
  const reactors = places((d) => d.reactor),
    batteries = places((d) => d.battery),
    stores = places((d) => d.storage),
    airlocks = modules.flatMap((m, i) => (m.type === 'airlock' ? [middles[i]] : []));
  /** Bots busy with this many loads a second, there and back. Nobody carries from a place that is not there. */
  const busy = (rate: number, [x, y]: readonly [number, number], from: typeof middles, outside = 0) => {
    if (!from.length || !rate) return 0;
    const far = Math.min(...from.map(([a, b]) => Math.abs(a - x) + Math.abs(b - y)));
    return rate * ((2 * far * PACE) / TICK_RATE + HANDLING + outside) * BETWEEN;
  };
  // On a long way only the thrusters that push ahead run, and those run all the time.
  const push = [0, 0, 0, 0];
  modules.forEach((m, i) => (push[m.rot] += defs[i].thrust?.main ?? 0));
  const ahead = push.indexOf(Math.max(...push));

  const sums = Object.fromEntries(DOING.map((k) => [k, { posts: 0, carrying: 0, power: 0, rooms: 0 }])) as Record<
    Doing,
    { posts: number; carrying: number; power: number; rooms: number }
  >;
  modules.forEach((m, i) => {
    const { posts, energy, thrust, weapon, shield, drill, fab } = defs[i];
    if (!posts && !energy) return;
    const sum = sums[weapon || shield ? 'fight' : thrust ? 'flying' : drill ? 'mining' : 'work'];
    if (thrust && m.rot !== ahead) return;
    sum.rooms++;
    sum.posts += posts?.length ?? 0;
    // A gun fires once each time it has loaded.
    const power = weapon ? weapon.energy / weapon.reload : (energy?.use ?? 0);
    sum.power += power;
    // With a battery room every packet is carried twice: into the nearest one, and on to the module.
    if (batteries.length) {
      const [x, y] = middles[i];
      const near = [...batteries].sort((a, b) => Math.abs(a[0] - x) + Math.abs(a[1] - y) - Math.abs(b[0] - x) - Math.abs(b[1] - y))[0];
      sum.carrying += busy(power / PACKET, middles[i], [near]) + busy(power / PACKET, near, reactors);
    } else sum.carrying += busy(power / PACKET, middles[i], reactors);
    if (weapon) sum.carrying += busy(weapon.steel / weapon.reload / CARRY, middles[i], stores);
    if (fab) {
      const now = making.get(i);
      // Water is only made in a colony match and is no part, so it does not count for what a fabricator does on average.
      const kinds = now ? [RECIPES[now]] : MADE.map((g) => RECIPES[g]).filter((r) => r.tier === fab.tier);
      sum.carrying += busy(kinds.reduce((n, r) => n + loads(r) / batchSeconds(r, fab.tier), 0) / kinds.length, middles[i], stores);
    }
    // Ore comes loose one load at a time and floats about as far away as the drill reaches.
    if (drill && airlocks.length)
      sum.carrying += busy((ORE * TICK_RATE) / (ORE * drill.ore + (1 - ORE) * drill.rock), airlocks[0], stores, (2 * drill.range) / CELL / FLYING);
  });
  const { work } = sums;
  const each: Capacity['each'] = {};
  for (const k of DOING) {
    const { rooms, posts, carrying, power } = sums[k];
    if (k !== 'work' && !rooms) continue;
    const more = k === 'work' ? 0 : 1;
    each[k] = {
      posts: posts + more * work.posts,
      carrying: Math.round(carrying + more * work.carrying),
      power: Math.round(power + more * work.power),
    };
  }
  const all = Object.values(each);
  const total = (of: (d: ModuleDef) => number | undefined) => defs.reduce((sum, d) => sum + (of(d) ?? 0), 0);
  return {
    bots: total((d) => d.bots),
    output: total((d) => d.reactor?.output),
    advised: { bots: Math.max(...all.map((n) => n.posts + n.carrying)), power: Math.max(...all.map((n) => n.power)) },
    each,
    shields: [...new Set(defs.flatMap((d) => (d.shield ? [d.shield.energyPerDamage] : [])))].sort((a, b) => a - b),
    stored: { reactors: total((d) => d.reactor?.store), batteries: total((d) => d.battery?.store), rooms: total((d) => d.energy?.store) },
  };
}
/** How hard a ship can speed up each way, in cells a second for every second. This is its push divided by its mass. */
export interface Thrust {
  ahead: number;
  astern: number;
  left: number;
  right: number;
  mass: number;
}
/** With every thruster running, from the same calculation the ship flies by. `cargo` is the number of units aboard. */
export function thrustOf(modules: readonly Placed[], cargo = 0): Thrust {
  const { ahead, astern, left, right, mass } = handlingOf(modules, cargo);
  return { ahead: ahead / CELL, astern: astern / CELL, left: left / CELL, right: right / CELL, mass };
}
/** Units aboard a real ship, from what it weighs beyond its modules. */
export const cargoIn = (modules: readonly Placed[], mass: number) =>
  Math.max(0, Math.round((mass - modules.reduce((n, m) => n + massOf(m.type), 0)) / CARGO_MASS));
const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

export const fewBots = (c: Capacity) => c.bots < c.advised.bots;
export const lowPower = (c: Capacity) => c.output < c.advised.power;

/** One line each, for a list of facts and for whoever hears the screen. */
export const botsLine = (c: Capacity) => `${c.bots} bots · about ${c.advised.bots} advised`;
export const thrustLine = (t: Thrust) => `Thrust to weight ${one(t.ahead)} ahead`;
export const powerLine = (c: Capacity) => `Makes ${fmt(c.output)}/s · about ${fmt(c.advised.power)}/s advised`;

/** Filled as far as the ship has it, with a mark at what is advised, and another color for what is missing until there. */
function bar(has: number, advised: number) {
  const top = Math.max(1, has, advised);
  const at = (n: number) => ((n / top) * 100).toFixed(1) + '%';
  return `<svg class="gauge" height="16" aria-hidden="true"><rect class="lack" y="8" width="100%" height="8"/><rect class="full" y="8" width="${at(has)}" height="8"/>
    <svg x="${at(advised)}" y="1" overflow="visible"><path class="post" d="M0 6v9"/><path d="M-4 0h8L0 6Z"/></svg></svg>`;
}
/** Short enough for a small phone. */
const brief = (n: number) => (n < 1000 ? fmt(n) : (n / 1000).toFixed(1) + 'k');

/** All three on one line above the grid. `held` is a part that is not placed yet and counted already. */
export function meters(c: Capacity, thrust: Thrust, held?: ModuleType) {
  const row = (low: boolean, glyph: 'bot' | 'power', gauge: string, text: string) =>
    `<span class="line${low ? ' low' : ''}${held ? ' next' : ''}">${icon(glyph)}${gauge}<b>${text}<span class="word"> advised</span></b>${icon(low ? 'alert' : 'check')}</span>`;
  return `<button type="button" data-do="capacity" aria-label="Bots, power and thrust${held ? ' with ' + esc(MODULES[held].name) : ''}. ${botsLine(c)}. ${powerLine(c)}. ${thrustLine(thrust)}.">
    ${row(fewBots(c), 'bot', bar(c.bots, c.advised.bots), `${c.bots} · ${c.advised.bots}`)}
    ${row(lowPower(c), 'power', bar(c.output, c.advised.power), `${brief(c.output)}/s · ${brief(c.advised.power)}`)}
    <span class="line push${held ? ' next' : ''}">${icon('move')}<b><span class="word">Thrust/weight </span>${one(thrust.ahead)}</b></span></button>`;
}

const titles: Record<Doing, string> = { work: 'At work', mining: 'Mining', flying: 'Flying', fight: 'In a fight' };
// Advice only. Slow freighters and stationary factories remain legal designs.
export function turnAdvice(report: ReturnType<typeof inspect>) {
  if (!report.buildable || !report.mobile) return '';
  if (!report.handling.turn) return 'Cannot turn both ways. Fit a reaction wheel or opposed thrusters.';
  if (turnTime(TURN / 2, report.handling.turn) > 30) return 'Slow turns. Add a wheel or move heavy rooms inward.';
  return '';
}

/** The same three and where the numbers come from. `cargo` is what the ship has aboard now, if there is one. */
export function capacityPanel(modules: readonly Placed[], making?: Making, cargo?: number) {
  const c = capacityOf(modules, making);
  const empty = thrustOf(modules),
    now = cargo ? thrustOf(modules, cargo) : null;
  const ways = (t: Thrust) =>
    `${one(t.ahead)} ahead · ${one(t.astern)} back · ${t.left === t.right ? one(t.left) + ' to each side' : `${one(t.left)} left · ${one(t.right)} right`}<br>Mass ${fmt(Math.round(t.mass))}`;
  const rows = (all: [string, string | false][]) =>
    `<dl class="stats">${all.flatMap(([k, v]) => (v ? [`<dt>${k}</dt><dd>${v}</dd>`] : [])).join('')}</dl>`;
  const each = (say: (n: { posts: number; carrying: number; power: number }) => string) =>
    DOING.flatMap((k): [string, string][] => (c.each[k] ? [[titles[k], say(c.each[k])]] : []));
  const report = inspect(modules);
  const warning = turnAdvice(report);
  const apart = new Set(report.issues.flatMap(({ code, at }) => (at !== undefined && (code === 'cutOff' || code === 'noAccess') ? [MODULES[modules[at].type].name] : [])));
  const batches = new Set([...(making ?? [])].map(([i, good]) => {
    const { type } = modules[i];
    const seconds = batchSeconds(RECIPES[good], MODULES[type].fab!.tier);
    const average = !Number.isInteger(seconds * TICK_RATE);
    return `${GOOD_INFO[good].name} in ${MODULES[type].name}: ${batchEnergy(type, good)} energy over ${seconds} s${average ? ' on average' : ''}`;
  }));
  return `<div class="capacity-panel stack">
    ${warning ? `<p class="gold">${esc(warning)}</p>` : ''}
    ${apart.size ? `<p class="coral">Bots cannot get to: ${esc([...apart].join(', '))}. This is counted here as if they could.</p>` : ''}
    <h3>${icon('bot')} Bots</h3>${bar(c.bots, c.advised.bots)}
    <p><b>${c.bots} live here, about ${c.advised.bots} advised.</b> ${
      fewBots(c) ? 'With fewer bots the ship still works, but rooms wait for them.' : 'Enough to work the rooms and to carry what they need.'
    }</p>
    ${rows(each((n) => `about ${n.posts + n.carrying}`))}
    <h3>${icon('power')} Power</h3>${bar(c.output, c.advised.power)}
    <p><b>Makes ${fmt(c.output)} energy each second, about ${fmt(c.advised.power)} advised.</b> ${
      lowPower(c) ? 'With less power the ship lives on what is stored, and then rooms wait.' : 'Enough for the busiest thing it does.'
    }</p>
    ${rows([
      ...each((n) => `up to ${fmt(n.power)} each second`),
      ['Shields', !!c.shields.length && `take ${c.shields.join(' or ')} energy for each damage. That depends on the enemy and is not counted.`],
      ['Each batch', [...batches].join('<br>')],
      ['Stored', `up to ${fmt(c.stored.reactors + c.stored.batteries + c.stored.rooms)} energy when everything is full${c.stored.batteries ? `, ${fmt(c.stored.batteries)} of it in battery rooms` : ''}. An amount, not a rate. It helps through short peaks.`],
    ])}
    <h3>${icon('move')} Thrust to weight</h3>
    <p><b>${one((now ?? empty).ahead)} ahead${now ? ' with what is aboard now' : ' without cargo'}.</b> Each value is the total push in that direction divided by the mass of the ship.</p>
    ${rows([['Empty', ways(empty)], ['Now', !!now && ways(now) + ` with ${fmt(cargo!)} units aboard`]])}
    <small>In cells a second gained every second at full power. These ratings use centred nozzles. Nozzle travel is ±${MODULES.thruster.thrust!.tilt}° for small thrusters, ±${MODULES.mediumThruster.thrust!.tilt}° for medium and ±${MODULES.largeThruster.thrust!.tilt}° for large.</small>
    <small>Only advice, worked out from the rooms, the ways between them, average recipes and an average rock. You can build with less.</small></div>`;
}
