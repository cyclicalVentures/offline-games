import { GOODS, MODULES, canonical, hashText } from '../shared';
import { BATCHES, KINDS, bag, pour, type Bag } from './bag';
import { defOf, hullOf, partOf, planOf } from './hull';
import { marketProblems } from './market';
import type { State } from './state';

/** Every unit of every good that physically exists in the match. */
export function inventory(state: State): Bag {
  const sum = bag();
  for (const hull of state.hulls)
    for (const part of hull.parts) {
      pour(sum, part.made);
      for (const bin of [part.hold, part.input, part.output]) if (bin) pour(sum, bin);
      if (part.factory?.left) pour(sum, BATCHES[part.factory.good!]!.inputs, defOf(part).factory!.scale);
    }
  for (const corp of state.corps) for (const w of corp.workers) if (w.n) sum[w.good!] += w.n;
  for (const account of state.accounts) pour(sum, account.stock);
  for (const deposit of state.deposits) pour(sum, deposit.stock);
  return sum;
}

/** Checks the whole match against its ledger and its own rules. An empty list means all is well. */
export function problems(state: State): string[] {
  const list = marketProblems(state);
  const { ledger } = state;
  const have = inventory(state);
  for (let g = 0; g < KINDS; g++) {
    const should =
      ledger.start[g] +
      ledger.arrived[g] +
      ledger.produced[g] -
      ledger.consumed[g] -
      ledger.exported[g] -
      ledger.departed[g] -
      ledger.fired[g];
    if (have[g] !== should) list.push(`${GOODS[g]}: ${have[g]} exist, the ledger says ${should}`);
  }
  const cash = state.accounts.reduce((sum, a) => sum + a.cash, 0);
  if (cash !== ledger.cashStart + ledger.cashIn - ledger.cashOut) list.push(`cash is ${cash}`);
  let energy = 0;
  for (const hull of state.hulls) for (const part of hull.parts) energy += part.energy;
  for (const corp of state.corps) for (const w of corp.workers) energy += w.packet;
  if (energy !== ledger.energyMade - ledger.energyUsed - ledger.energyLost)
    list.push(
      `energy is ${energy}, the ledger says ${ledger.energyMade - ledger.energyUsed - ledger.energyLost}`,
    );

  for (const hull of state.hulls) {
    if (planOf(hull).byId.size !== hull.parts.length)
      list.push(`hull ${hull.id} has two parts with one number`);
    for (const part of hull.parts) {
      const def = MODULES[part.type];
      const bins = [part.made, part.hold, part.input, part.output].filter((b) => b !== null);
      if (bins.some((b) => b.some((n) => n < 0 || !Number.isInteger(n))))
        list.push(`hull ${hull.id} part ${part.id} has a bad count`);
      if (part.hold && part.hold.reduce((a, b) => a + b, 0) > (def.hold ?? 0))
        list.push(`hull ${hull.id} hold ${part.id} is over full`);
      const store = def.energy?.store ?? def.reactor?.store ?? def.capacitor?.store ?? 0;
      if (part.energy < 0 || part.energy > store || !Number.isInteger(part.energy))
        list.push(`hull ${hull.id} part ${part.id} energy ${part.energy}`);
    }
  }
  for (const corp of state.corps) {
    const ids = new Set(corp.workers.map((w) => w.id));
    if (ids.size !== corp.workers.length) list.push(`seat ${corp.seat} has two robots with one number`);
    for (const w of corp.workers) {
      const places = Number(w.hull > 0) + Number(!!w.out) + Number(w.atDepot);
      if (places !== 1) list.push(`robot ${w.id} of seat ${corp.seat} is in ${places} places`);
      if (w.hull && !hullOf(state, w.hull)) list.push(`robot ${w.id} is on a hull that is gone`);
      if (w.n && w.packet) list.push(`robot ${w.id} carries two things`);
      if (w.n && w.good === null) list.push(`robot ${w.id} carries nothing it can name`);
    }
    for (const hull of state.hulls) {
      if (hull.owner !== corp.seat) continue;
      for (const part of hull.parts) {
        const beds = MODULES[part.type].robots;
        if (!beds || part.phase !== 'built') continue;
        const living = corp.workers.filter((w) => w.home === hull.id && w.bed === part.id).length;
        if (living !== beds) list.push(`quarters ${part.id} on hull ${hull.id} have ${living} robots`);
      }
    }
  }
  for (const { a, b } of state.links)
    for (const end of [a, b]) {
      const hull = hullOf(state, end.hull);
      if (!hull || !partOf(hull, end.part))
        list.push(`a link points at a missing airlock on hull ${end.hull}`);
    }
  return list;
}

/** Names the complete state. Equal states give equal hashes on every engine. */
export const hashOf = (state: State) => hashText(canonical(state));
