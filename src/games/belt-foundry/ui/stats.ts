import { CELL, MADE, MODULES, RECIPES, TICK_RATE, TURN, batchSeconds, fabSpeed, isBeam, isProject, massOf, type FabGood, type ModuleDef, type ModuleType } from '../shared';
import { badge } from './atlas';
import { fmt, icon } from './icons';

/** Everything here is read from the catalogue that the host plays by. */
const def = (t: ModuleType) => MODULES[t] as ModuleDef;
const one = (n: number) => fmt(Math.round(n * 10) / 10);
const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's');

/** Both sides together, in degrees. */
const wide = (arc: number) => Math.round((arc * 720) / TURN) + '°';
/** How far a gun reaches and turns, what a shield covers, or the room a thruster needs behind it. In a few characters. */
export function span(t: ModuleType) {
  const { weapon, shield, thrust, clear } = def(t);
  if (thrust) return `${clear} cells free behind`;
  if (weapon) return `${weapon.range / CELL} cells · ${wide(weapon.arc)}`;
  return shield ? `front ${wide(shield.arc)} · ${shield.radius / CELL} cells` : '';
}
/** Damage a second while it has everything it needs and fires as fast as it can. */
export const dps = (t: ModuleType) => {
  const w = def(t).weapon;
  return w ? w.damage / w.reload : 0;
};
/** What a room is good for, in one line. Guns name their damage, defences what they really stop. */
export function effect(t: ModuleType): string {
  const { weapon, shield, reactor, battery, bots, storage, thrust, drill, fab, sight, idleSight, energy, berths, service, air, farm } = def(t);
  if (weapon?.kind === 'interceptor') return `Stops a cannon shot every ${one(weapon.reload)} s`;
  if (isBeam(t)) return `${one(dps(t))} damage/s without gaps`;
  if (weapon) return `${weapon.damage} damage/shot (${one(dps(t))} DPS)`;
  if (shield) return `Soaks up ${Math.floor(energy!.store / shield.energyPerDamage)} damage when full`;
  if (reactor) return `Makes ${reactor.output} energy/s`;
  if (battery) return `Keeps up to ${fmt(battery.store)} energy`;
  if (bots) return `Home for ${bots} bots`;
  if (storage) return `${storage.slots} stacks`;
  if (berths) return `Beds for ${berths} people`;
  if (service?.kind === 'meal') return `${service.places.length} people eat at once`;
  if (service?.kind === 'wash') return 'One person at a time';
  if (service) return `${service.places.length} people play at once`;
  if (air) return `Air for ${air.people} people`;
  if (farm) return `Grows ${farm.food} food a minute`;
  if (def(t).gyro) return `${fmt(def(t).gyro!)} turning torque`;
  if (thrust) return `${fmt(thrust.main)} push`;
  if (drill) return `Reaches ${drill.range / CELL} cells`;
  if (fab) return `Makes ${MADE.filter((g) => RECIPES[g].tier <= fab.tier).length} kinds of parts`;
  if (sight) return `Sees ${sight / CELL} cells${idleSight ? `, ${idleSight / CELL} without a bot or energy` : ''}`;
  return isProject(t) ? 'One of the three warp drive rooms' : '';
}
/** What it draws, and when. `short` fits on a card. */
export function power(t: ModuleType, short = false): string {
  const { weapon, shield, energy, reactor, thrust, sight, drill } = def(t);
  if (reactor) return short ? '+' + reactor.output + '/s' : `Makes ${reactor.output} energy/s and uses none`;
  if (!energy) return short ? '' : 'Needs no power';
  const lift = def(t).storage?.lift;
  if (lift) return short ? lift.energy + '/ride' : `${lift.energy} energy for each ride of the lift`;
  if (isBeam(t)) {
    const each = one(weapon!.energy / weapon!.reload);
    return short ? each + '/s' : `${each} energy/s while it fires`;
  }
  if (weapon) return short ? weapon.energy + '/shot' : `${weapon.energy} energy a shot`;
  if (shield) return short ? shield.energyPerDamage + '/damage' : `${shield.energyPerDamage} energy for each damage it takes`;
  if (short) return energy.use + '/s';
  const when = thrust ? ' at full push' : def(t).gyro ? ' while switched on' : sight || isProject(t) ? ' all the time' : ' while it works';
  return `${drill ? 'Up to ' : ''}${energy.use} energy/s${when}`;
}
/** Average energy per batch at this tier. Half-tick cycles alternate between adjacent tick counts. */
export const batchEnergy = (t: ModuleType, good: FabGood) => fmt((def(t).energy?.use ?? 0) * batchSeconds(RECIPES[good], def(t).fab!.tier));
export const holds = (t: ModuleType) => def(t).energy?.store ?? def(t).reactor?.store ?? def(t).battery?.store ?? 0;
/** Places for bots that work it. Bots that only bring and fetch things are not counted. */
export const operators = (t: ModuleType) => def(t).posts?.length ?? 0;
export function crew(t: ModuleType): string {
  const n = operators(t);
  if (!n) return 'Needs no operator';
  const { weapon, shield, drill, fab } = def(t);
  if (drill) return `1 to ${n} operators, only while it works. Each one adds as much speed as the first`;
  return plural(n, 'operator') + (weapon || shield ? ', only in a fight' : drill || fab ? ', only while it works' : ', all the time');
}
/** Power and operators on a card. */
export function needsLine(t: ModuleType) {
  const [energy, n] = [power(t, true), operators(t)];
  if (!energy && !n) return '<span>No power, no operator</span>';
  return (
    `<span aria-label="${power(t)}">${badge('energy')}${energy || '0'}</span>` +
    `<span aria-label="${crew(t)}">${icon('bot')}${def(t).drill ? '1-' : ''}${n}</span>`
  );
}
const parts = ['no', 'quarter', 'half', 'three quarter', 'full'];
/** How fast a drill goes with the bots that are at it. */
export const drillPace = (have: number, need: number) => `${have} of ${need} bots · ${parts[Math.round((4 * have) / need)]} speed`;
/** The same facts in full, the ones that decide a fight or a layout first. */
export function statRows(t: ModuleType): [name: string, value: string][] {
  const d = def(t);
  const store = holds(t);
  const rows: [string, string | false | undefined][] = [
    ['Power', power(t) + (store ? ` · holds ${fmt(store)}` : '')],
    ['Crew', crew(t)],
    ['Production', d.fab && fabSpeed(d.fab.tier) > 1 && `${fabSpeed(d.fab.tier)}× Fab I speed on shared recipes`],
    ['Cuts', d.drill && `${one(TICK_RATE / d.drill.rock)} cells of bare rock or ${one(TICK_RATE / d.drill.ore)} of ore each second with all its operators`],
    ['Attack only', d.drill && `${d.drill.range / CELL} cells ahead · ${d.drill.damagePerBot} HP/s per bot · ${d.drill.damagePerBot * d.posts!.length} HP/s with ${d.posts!.length} bots`],
    ['Range', d.weapon && `${d.weapon.range / CELL} cells · turns ${wide(d.weapon.arc)}`],
    ['Front edge', d.shield && `${wide(d.shield.arc)}, ${d.shield.radius / CELL} cells out. Open at the sides and behind`],
    ['Reload', d.weapon && !isBeam(t) && `${one(d.weapon.reload)} s`],
    ['Ammunition', d.weapon && (d.weapon.steel ? `${d.weapon.steel} steel a shot · holds ${d.weapon.bin}` : 'None, only energy')],
    ['Torque', !!d.gyro && fmt(d.gyro)],
    ['Time to full thrust', d.thrust && `${d.thrust.rampTicks / TICK_RATE} s`],
    ['Nozzle travel', d.thrust && `±${d.thrust.tilt}°`],
    ['For its size', d.thrust && `${Math.round(d.thrust.main / (d.w * d.h))} push for each cell it takes`],
    ['Keep free', !!d.clear && `${plural(d.clear, 'cell')} ${d.thrust ? 'behind its nozzle' : 'in front of it'}, as wide as it is`],
    ['Stacks', d.storage && `${d.storage.slots} of up to ${d.storage.size}`],
    ['Size', `${d.w} × ${d.h} cells · ${massOf(t)} mass`],
    ['Strength', `${d.integrity} damage to destroy it`],
  ];
  return rows.flatMap(([name, value]) => (value ? [[name, value]] : []));
}
