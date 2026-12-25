import { distance, isProject, type ModuleStatus } from '../shared';
import { BATCHES, KINDS, STEEL, total } from './bag';
import { limited, taken } from './crew';
import {
  accessOf,
  defOf,
  draw,
  hasCommand,
  meter,
  numberOf,
  partCentre,
  perTick,
  sound,
  working,
} from './hull';
import { notify } from './notices';
import { BATCHES_KEPT, DEBRIS_SPEED, ORE_BIN, RETOOL } from './rules';
import type { Deposit, Hull, Part, State } from './state';

export function runIndustry(state: State) {
  const slot = Math.floor(state.tick / 10) % 10;
  for (const hull of state.hulls) {
    if (state.tick % 10 === 0) hull.meter.delivered[slot] = hull.meter.used[slot] = 0;
    for (const part of hull.parts) {
      if (part.phase !== 'built') continue;
      const def = defOf(part);
      if (part.factory && state.tick % 100 === 0) {
        part.factory.recent.pop();
        part.factory.recent.unshift(0);
      }
      if (!working(part)) continue;
      if (def.reactor) {
        const made = Math.min(perTick(def.reactor.output, state.tick), def.reactor.store - part.energy);
        part.energy += made;
        state.ledger.energyMade += made;
      } else if (part.factory) produce(state, hull, part);
      else if (def.mining) dig(state, hull, part);
      else if (def.energy?.use && !def.thrust) {
        // Command, sensors, manipulators and the project run all the time.
        const n = Math.min(part.energy, perTick(def.energy.use, state.tick));
        part.energy -= n;
        state.ledger.energyUsed += n;
        meter(hull, state.tick, 'used', n);
      }
    }
  }
}

function produce(state: State, hull: Hull, part: Part) {
  const factory = part.factory!;
  const { use } = defOf(part).energy!;
  const { scale } = defOf(part).factory!;
  if (factory.left) {
    if (!draw(state, hull, part, perTick(use, state.tick)) || --factory.left) return;
    const batch = BATCHES[factory.good!]!;
    const made = batch.output * factory.runs;
    for (let g = 0; g < KINDS; g++) state.ledger.consumed[g] += batch.inputs[g] * factory.runs;
    state.ledger.produced[batch.good] += made;
    part.output![batch.good] += made;
    factory.recent[0] += made;
  }
  if (factory.next) {
    factory.good = factory.next.good;
    factory.next = null;
    factory.retool = RETOOL;
  }
  if (factory.retool) {
    factory.retool--;
    return;
  }
  if (factory.good === null || limited(state, hull, part)) return;
  const batch = BATCHES[factory.good]!;
  const made = batch.output * scale;
  if (total(part.output!) + made > made * BATCHES_KEPT) return;
  const runs = batchesReady(part);
  if (!runs || part.energy < use) return;
  // The ingredients stay inside the running batch until it finishes.
  for (let g = 0; g < KINDS; g++) part.input![g] -= batch.inputs[g] * runs;
  factory.runs = runs;
  factory.left = batch.ticks;
}
/** Batches a factory could start with what is in its bins, up to its scale. */
function batchesReady(part: Part): number {
  let runs = defOf(part).factory!.scale;
  BATCHES[part.factory!.good!]!.inputs.forEach((n, g) => {
    if (n) runs = Math.min(runs, Math.floor(part.input![g] / n));
  });
  return runs;
}

export const inRange = (hull: Hull, part: Part, deposit: Deposit) => {
  const at = partCentre(hull, part);
  return distance(at.x, at.y, deposit.x, deposit.y) - deposit.radius <= defOf(part).mining!.range;
};

function dig(state: State, hull: Hull, part: Part) {
  if (hull.mining === null || total(part.output!) >= ORE_BIN) return;
  const deposit = state.deposits.find((d) => d.id === hull.mining);
  if (!deposit || !inRange(hull, part, deposit)) return;
  const { energy, mining } = defOf(part);
  if (!draw(state, hull, part, perTick(energy!.use, state.tick))) return;
  part.timer += deposit.kind === 'debris' ? DEBRIS_SPEED : 1;
  if (part.timer < mining!.seconds * 10) return;
  part.timer = 0;
  let good = 0;
  for (let g = 1; g < KINDS; g++) if (deposit.stock[g] > deposit.stock[good]) good = g;
  if (!deposit.stock[good]) return;
  deposit.stock[good]--;
  part.output![good]++;
  if (!total(deposit.stock)) exhausted(state, deposit);
}

/** Removes an empty deposit and tells everyone who was working on it. */
export function exhausted(state: State, deposit: Deposit) {
  state.deposits = state.deposits.filter((d) => d !== deposit);
  for (const hull of state.hulls)
    if (hull.mining === deposit.id) {
      hull.mining = null;
      const find = state.corps[hull.owner].finds.find((f) => f.deposit === deposit.id);
      notify(state, hull.owner, {
        code: 'depositEmpty',
        urgent: false,
        ship: numberOf(hull),
        deposit: find?.id,
      });
    }
}

export function statusOf(state: State, hull: Hull, part: Part): ModuleStatus {
  const def = defOf(part);
  if (part.phase === 'planned') return part.work ? 'building' : 'planned';
  if (part.phase === 'removing') return taken(part) || part.work ? 'removing' : 'removing';
  if (!sound(part)) return 'broken';
  if (!part.on) return 'off';
  if (def.group !== 'structure' && !accessOf(hull, part).length) return 'unreachable';
  if (part.factory) {
    const { good, left, next, retool } = part.factory;
    if (left) return part.energy >= perTick(def.energy!.use, state.tick) ? 'working' : 'noEnergy';
    if (retool || next) return 'retooling';
    if (good === null) return 'noRecipe';
    if (limited(state, hull, part)) return 'limitReached';
    const batch = BATCHES[good]!;
    const made = batch.output * def.factory!.scale;
    if (total(part.output!) + made > made * BATCHES_KEPT) return 'outputFull';
    if (!batchesReady(part)) return 'noInput';
    return part.energy < def.energy!.use ? 'noEnergy' : 'working';
  }
  if (def.mining) {
    const deposit = state.deposits.find((d) => d.id === hull.mining);
    if (!deposit || !inRange(hull, part, deposit)) return 'noTarget';
    if (total(part.output!) >= ORE_BIN) return 'outputFull';
    return part.energy >= def.energy!.use / 10 ? 'working' : 'noEnergy';
  }
  if (def.thrust)
    return !part.energy ? 'noEnergy' : hull.route.length && hasCommand(hull) ? 'working' : 'idle';
  if (def.weapon) {
    if (part.energy < def.weapon.energy) return 'noEnergy';
    if (def.weapon.steel && part.input![STEEL] < def.weapon.steel) return 'noInput';
    return hull.target ? 'working' : 'idle';
  }
  if (def.shield) return part.energy ? 'idle' : 'noEnergy';
  if (def.energy && !part.energy) return 'noEnergy';
  return def.energy?.use || def.reactor || isProject(part.type) ? 'working' : 'idle';
}
