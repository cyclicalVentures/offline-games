import { DEPOT_BOTS, GOODS, MODULES, canonical, hashText, type ModuleDef } from '../shared';
import { KINDS, bag, goBy, pour, type Bag } from './bag';
import { personProblems } from './colony/people';
import { underWay } from './freight';
import { hullOf, mostEnergy, partOf, planOf } from './hull';
import { insideOf } from './industry';
import { marketProblems } from './market';
import { oreIn } from './rocks';
import { inLots, openLots, takeStock } from './tally';
import type { State } from './state';

/** Every unit of every good that physically exists in the match. */
export function inventory(state: State): Bag {
  goBy(state);
  const sum = bag();
  for (const { corp, hull, piles } of state.firms ?? []) {
    for (const part of hull.parts) {
      pour(sum, part.made);
      insideOf(part, sum);
    }
    for (const bot of corp.bots) if (bot.n) sum[bot.good!] += bot.n;
    for (const pile of piles) sum[pile.good] += pile.n;
  }
  for (const hull of state.hulls) {
    for (const part of hull.parts) {
      pour(sum, part.made);
      insideOf(part, sum);
    }
    for (const ghost of hull.ghosts) pour(sum, ghost.made);
  }
  for (const corp of state.corps) for (const bot of corp.bots) if (bot.n) sum[bot.good!] += bot.n;
  for (const account of state.accounts) for (const here of account.stock) pour(sum, here);
  for (const { good, n } of underWay(state)) sum[good] += n;
  for (const rock of state.rocks) {
    oreIn(rock, sum);
    for (const part of rock.ship?.parts ?? []) insideOf(part, pour(sum, part.made));
  }
  for (const pile of state.piles) sum[pile.good] += pile.n;
  return sum;
}

/** Places in the state that a saved match would lose or change, because JSON cannot hold them. */
function unsaved(value: unknown, path: string, list: string[]) {
  if (value === undefined || (typeof value === 'number' && !Number.isFinite(value))) list.push(path + ' is ' + value);
  else if (typeof value === 'object' && value !== null)
    for (const [key, inner] of Object.entries(value)) unsaved(inner, path + '.' + key, list);
}

/** Checks what the companies did against what they have: no unit from nowhere, and every cent of a purchase in one place. */
export function tallyProblems(state: State): string[] {
  goBy(state);
  const list: string[] = [];
  for (const corp of state.corps) {
    if (!corp.tally) continue;
    const tally = structuredClone(corp.tally);
    const odd = takeStock(state, corp, tally);
    odd.forEach((n, g) => n && list.push(`${corp.name} has ${n} ${GOODS[g]} that nobody counted`));
    const way = state.world.stations.map(() => bag());
    for (const { good, n, to } of underWay(state, corp.seat)) way[to][good] += n;
    way.forEach((goods, to) =>
      goods.forEach((n, g) => {
        const known = inLots(tally.way[to][g]);
        if (n !== known) list.push(`${corp.name} has ${n} ${GOODS[g]} on the way to station ${to}, but ${known} are counted`);
      }),
    );
    tally.paid.forEach((paid, g) => {
      const open = openLots(tally, g).reduce((sum, [n, cost]) => sum + n * cost!, 0);
      const known = tally.basis[g] + tally.used[g] + open;
      if (paid !== known) list.push(`${corp.name} paid ${paid} for ${GOODS[g]}, but ${known} is accounted for`);
    });
  }
  return list;
}

/** Checks the whole match against its ledger and its own rules. An empty list means all is well. */
export function problems(state: State): string[] {
  const list = marketProblems(state);
  unsaved(state, 'state', list);
  const { ledger } = state;
  const have = inventory(state);
  for (let g = 0; g < KINDS; g++) {
    const should =
      ledger.start[g] +
      ledger.arrived[g] +
      ledger.produced[g] -
      ledger.consumed[g] -
      ledger.exported[g] -
      ledger.fired[g];
    if (have[g] !== should) list.push(`${GOODS[g]}: ${have[g]} exist, the ledger says ${should}`);
  }
  // Goods get from one station to another only aboard a ship or on a freighter. Any other trade just changes whose they are.
  ledger.stations.forEach(({ start, brought, taken }, station) => {
    const there = bag();
    for (const account of state.accounts) pour(there, account.stock[station]);
    there.forEach((n, g) => {
      const should = start[g] + brought[g] - taken[g];
      if (n !== should) list.push(`${GOODS[g]} at station ${station}: ${n} lie there, the ledger says ${should}`);
    });
  });
  const cash = state.accounts.reduce((sum, a) => sum + a.cash, 0);
  if (cash !== ledger.cashStart + ledger.cashIn - ledger.cashOut) list.push(`cash is ${cash}`);
  let energy = 0;
  for (const hull of state.hulls) for (const part of hull.parts) energy += part.energy;
  for (const corp of state.corps) for (const bot of corp.bots) energy += bot.packet;
  for (const { hull, corp } of state.firms ?? []) {
    for (const part of hull.parts) energy += part.energy;
    for (const bot of corp.bots) energy += bot.packet;
  }
  const made = ledger.energyMade - ledger.energyUsed - ledger.energyLost;
  if (energy !== made) list.push(`energy is ${energy}, the ledger says ${made}`);

  const bodies = [...state.hulls, ...state.rocks];
  if (new Set(bodies.map((b) => b.id)).size !== bodies.length) list.push('two bodies share a number');
  const modules = new Set<number>();
  for (const hull of state.hulls) {
    for (const part of [...hull.parts, ...hull.ghosts]) {
      if (modules.has(part.id)) list.push(`module ${part.id} exists twice`);
      modules.add(part.id);
    }
    if (planOf(hull).at.size !== hull.parts.reduce((n, p) => n + MODULES[p.type].w * MODULES[p.type].h, 0))
      list.push(`hull ${hull.id} has parts on top of each other`);
    for (const part of hull.parts) {
      const def = MODULES[part.type] as ModuleDef;
      const bins = [part.made, part.input, part.output].filter((b) => b !== null);
      if (bins.some((b) => b.some((n) => n < 0 || !Number.isInteger(n))))
        list.push(`hull ${hull.id} part ${part.id} has a bad count`);
      if (part.store) {
        const { slots, size } = def.storage!;
        if (part.store.length !== slots || part.store.some((s) => s && (s[1] <= 0 || s[1] > size)))
          list.push(`hull ${hull.id} storage ${part.id} has a bad stack`);
      }
      if (part.energy < 0 || part.energy > mostEnergy(part) || !Number.isInteger(part.energy))
        list.push(`hull ${hull.id} part ${part.id} energy ${part.energy}`);
    }
  }
  const borrowed = new Set<number>();
  for (const corp of state.corps) {
    const posts = new Set<string>();
    for (const bot of corp.bots) {
      const home = hullOf(state, bot.home);
      if (bot.depot !== undefined) {
        const pool = state.depotCrews?.[bot.depot];
        if (!pool || bot.id < pool.first || bot.id >= pool.first + DEPOT_BOTS || borrowed.has(bot.id))
          list.push(`invalid or duplicate depot bot ${bot.id}`);
        borrowed.add(bot.id);
      } else if (!home || !partOf(home, bot.bed)) list.push(`bot ${bot.id} has no home`);
      if (bot.at.on === 'hull' && !hullOf(state, bot.at.hull)) list.push(`bot ${bot.id} is on a hull that is gone`);
      if (bot.n && bot.packet) list.push(`bot ${bot.id} carries two things`);
      if (bot.n && bot.good === null) list.push(`bot ${bot.id} carries nothing it can name`);
      const { job } = bot;
      if (job?.task === 'operate' && 'part' in job.to) {
        const key = `${job.to.part}.${job.post}`;
        if (posts.has(key)) list.push(`two bots at post ${key}`);
        posts.add(key);
      }
    }
    for (const hull of state.hulls) {
      if (hull.owner !== corp.seat) continue;
      for (const part of hull.parts) {
        const { bots } = MODULES[part.type] as ModuleDef;
        if (!bots) continue;
        const living = corp.bots.filter((b) => b.home === hull.id && b.bed === part.id).length;
        if (living !== bots) list.push(`quarters ${part.id} on hull ${hull.id} have ${living} bots`);
      }
    }
  }
  if (state.colony) list.push(...personProblems(state));
  return list;
}

/** Names the complete state. Equal states give equal hashes on every engine. */
export const hashOf = (state: State) => hashText(canonical(state));
