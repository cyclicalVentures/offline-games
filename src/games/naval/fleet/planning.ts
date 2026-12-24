import {
  crewAt,
  FLAGSHIP_BERTHS,
  HOME_BERTHS,
  LANDING_BERTHS,
  shoreCapacity,
  siteOwner,
  miningSite,
  craneAt,
  LENGTHS,
  CRANE,
  ownVessels,
  isOutpost,
  ceasefire,
  orderTurn,
  PATHS,
  SYSTEMS,
  VESSELS,
  type Bot,
  type Order,
  type State,
  type Preview,
  type Vessel,
  type VesselOrder,
} from './model';
import { bill, buildPrice, FLEET, scrapValue, thrust, travelEnergy, upgradePrice, weight } from './upgrades';
import { neighbors, vesselLegs, inRange, rivalPort } from './map';
import { canSee } from './visibility';

export const vesselOrder = (s: State, v: Vessel, o: Order) =>
  o.vessels[ownVessels(s, v.slot).findIndex((b) => b.id === v.id)];
export function captureDelay(s: State, slot: number, site: number, craft: boolean) {
  const p = s.places[site],
    sh = s.ships[slot];
  if (p.owner === null || p.owner === slot) return 0;
  const bots = crewAt(s, 'place', site).length,
    garrison = Number(s.ships[p.owner].levels.marines === 3);
  return Math.max(0, bots - Number(!craft && sh.levels.marines >= 1)) + garrison;
}
export const fitsPath = (
  s: State,
  slot: number,
  from: number,
  path: readonly number[],
  max: number,
  flagship = false,
) => {
  if (!Array.isArray(path) || path.length > max || new Set([from, ...path]).size !== 1 + path.length)
    return false;
  return path.every(
    (id, i) =>
      Number.isInteger(id) &&
      neighbors(s, i === 0 ? from : path[i - 1]).includes(id) &&
      (!rivalPort(s, slot, id) || (flagship && i === path.length - 1)),
  );
};
export const samePath = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);
export const energyFor = (s: State, slot: number, o: Order) =>
  travelEnergy(weight(s.ships[slot]), o.path.length) +
  Number(o.crane !== 'off') * 10 +
  ownVessels(s, slot).reduce(
    (sum, v, i) => sum + travelEnergy(FLEET[v.kind].weight, o.vessels[i]?.path.length ?? 0),
    0,
  );
export function production(s: State, slot: number, p: number) {
  const site = s.places[p];
  return (
    (site.kind === 'scrapyard' ? 8 : 4) * (site.double ? 2 : 1) +
    Number(s.ships[slot].levels.industry >= 1) * 2
  );
}
export const generator = (s: State, slot: number) => (s.ships[slot].levels.engineering >= 2 ? 24 : 16);

export function plan(
  s: State,
  slot: number,
  o: Order,
): { preview: Preview; bots: Bot[]; repairCost: number } {
  let error = '',
    repairCost = 0;
  const bots = s.bots.map(b => ({ ...b }));
  const preview: Preview = {
    bots,
    captures: [],
    scrap: 0,
    income: { titanium: 0, energy: 0, rubies: 0 },
    legal: false,
    error: '',
    warnings: [],
    cost: 0,
    titanium: 0,
    rubies: 0,
    turn: 1,
    gunTurn: 1,
    captureTurn: 1,
    canRefit: false,
    aboard: 0,
  };
  const fail = (why: string) => {
    if (!error) error = why;
  };
  const result = () => {
    preview.error = error;
    preview.legal = !error;
    return { preview, bots, repairCost };
  };
  const at = (where: Bot['at'], id: number) => bots.filter((b) => b.at === where && b.idAt === id);
  const ship = s.ships[slot],
    fleet = ownVessels(s, slot);
  if (
    !ship ||
    s.done ||
    o.turn !== orderTurn(s) ||
    !o.path ||
    !Array.isArray(o.vessels) ||
    o.vessels.length !== fleet.length
  ) {
    fail('These orders are for another round.');
    return result();
  }
  const unique = (a: unknown[]) => Array.isArray(a) && new Set(a).size === a.length;
  if (!unique(o.fixSystems) || !unique(o.fixVessels) || !Array.isArray(o.builds)) {
    fail('Check your repairs and builds.');
    return result();
  }
  for (const key of o.fixSystems) {
    if (!SYSTEMS.includes(key) || !ship.damage[key]) fail('That system already works.');
    else repairCost += bill(ship.damage[key]!.worth);
  }
  for (const id of o.fixVessels) {
    const v = fleet.find((b) => b.id === id);
    if (!v?.damage) fail('That vessel is ready.');
    else repairCost += bill(v.damage.worth);
  }
  if (ship.titanium < repairCost) fail('Not enough titanium for repairs.');
  const down = (key: (typeof SYSTEMS)[number]) => !!ship.damage[key] && !o.fixSystems.includes(key);
  if (!fitsPath(s, slot, ship.site, o.path, 2, true)) {
    fail('Choose a connected course.');
    return result();
  }
  if (o.path.length === 2 && (down('engine') || thrust(ship) < 2 * weight(ship)))
    fail(down('engine') ? 'Engine down.' : 'Too heavy for full speed.');
  const dest = s.places[o.path.at(-1) ?? ship.site],
    origin = s.places[ship.site];
  if (!CRANE.includes(o.crane)) fail('Choose a crane order.');
  if (rivalPort(s, slot, dest.id) && !ceasefire(s))
    preview.warnings.push('Their shore guns will fire on your crane.');
  if (o.crane !== 'off') {
    if (down('crane')) fail('Crane down.');
    if (o.crane !== craneAt(dest, slot)) fail('Choose a crane order for your destination.');
    if (ceasefire(s)) {
      if (o.crane === 'lamp') fail("The lamp can't be lit until the ceasefire ends.");
      else if (o.crane === 'raid') fail('Wait for the ceasefire to end before raiding a vault.');
      else if (dest.owner !== null) fail('Ceasefire. Only neutral outposts can be captured.');
    }
  }
  if (o.fire) {
    if (ceasefire(s)) fail('Can’t fire during the ceasefire.');
    if (down('guns')) fail('Guns down.');
    if ('slot' in o.fire) {
      const target = s.ships[o.fire.slot];
      if (!target || target.slot === slot || !SYSTEMS.includes(o.fire.system))
        fail('Aim at a system on a rival flagship.');
      else if (
        !inRange(s, dest.id, target.site, Number(ship.levels.gunnery >= 2)) ||
        target.site === target.home
      )
        preview.warnings.push('The shot will miss unless they sail into range.');
    } else {
      const target = s.vessels.find((v) => v.id === ('vessel' in o.fire! ? o.fire.vessel : -1));
      if (!target || target.slot === slot || target.damage || !canSee(s, slot, target))
        fail('Choose a vessel you can see.');
      else if (!inRange(s, dest.id, target.site, Number(ship.levels.gunnery >= 2)))
        preview.warnings.push('The shot will miss unless they sail into range.');
    }
  }
  const scrapped = new Set<number>();
  const move = (
    count: number,
    from: Bot['at'],
    a: number,
    to: Bot['at'],
    b: number,
    min: number,
    max: number,
  ) => {
    const src = at(from, a),
      target = at(to, b);
    if (!Number.isInteger(count) || count < 0 || src.length - count < min || target.length + count > max) {
      if (target.length + count > max)
        fail(to === 'vessel' ? 'Landing craft carry two bots.' : to === 'flagship' ? 'Your flagship is full.' : 'No room for more bots ashore.');
      else if (min && src.length >= count) fail('Keep one bot aboard your flagship.');
      else fail('There aren’t enough bots here.');
      return;
    }
    for (const bot of src.slice(src.length - count)) {
      delete bot.job;
      bot.at = to;
      bot.idAt = b;
    }
  };
  if (!Number.isInteger(o.crew) || Math.abs(o.crew) > 127) fail('Choose how many bots to move.');
  else if (o.crew) {
    if (siteOwner(s, origin) !== slot) fail('Move crew at a place you own.');
    else if (o.crew > 0 && origin.kind === 'lighthouse') fail('Assign a miner at the lighthouse.');
    else if (o.crew > 0)
      move(o.crew, 'flagship', slot, 'place', origin.id, 1, shoreCapacity(origin, ship));
    else move(-o.crew, 'place', origin.id, 'flagship', slot, 0, FLAGSHIP_BERTHS);
  }
  for (const [i, v] of fleet.entries()) {
    const a: VesselOrder = o.vessels[i];
    if (!a || !fitsPath(s, slot, v.site, a.path, vesselLegs(s, v))) {
      fail('Choose a connected course for your vessel.');
      return result();
    }
    if (a.scrap) {
      if (v.site !== ship.home || a.path.length || a.transfer || a.capture || a.weapons || a.mine || o.fixVessels.includes(v.id))
        fail('Clear this vessel’s orders and bring it home to salvage it.');
      move(at('vessel', v.id).length, 'vessel', v.id, 'place', ship.home, 0, HOME_BERTHS);
      scrapped.add(v.id);
      preview.scrap += scrapValue(v.kind);
    }
    if (v.damage && !o.fixVessels.includes(v.id) && (a.path.length || a.capture || a.transfer || a.weapons || a.mine))
      fail('Fix this vessel before giving it orders.');
    if (a.capture) {
      const site = s.places[a.path.at(-1) ?? v.site];
      if (v.kind !== 'landing' || !isOutpost(site) || site.owner === slot)
        fail('Landing craft capture rival or neutral outposts.');
      if (ceasefire(s) && site.owner !== null && site.owner !== slot)
        fail('Ceasefire. Only neutral outposts can be captured.');
      if ((ship.levels.marines >= 2 ? 2 : 3) + captureDelay(s, slot, site.id, true) > 4)
        preview.warnings.push('Too late. This capture would finish after 4th.');
    }
    if (a.weapons && (ceasefire(s) || !['patrol', 'sub'].includes(v.kind)))
      fail(ceasefire(s) ? 'Can’t fire during the ceasefire.' : 'This vessel is unarmed.');
    const t = a.transfer;
    if (!t) continue;
    if (
      !['place', 'flagship'].includes(t.with) ||
      v.kind !== 'landing' ||
      siteOwner(s, s.places[v.site]) !== slot ||
      (t.with === 'place' && t.count < 0 && s.places[v.site].kind === 'lighthouse') ||
      (t.with === 'flagship' && v.site !== ship.site) ||
      !Number.isInteger(t.count) ||
      !t.count ||
      Math.abs(t.count) > 2
    ) {
      fail('Transfer bots at a place you own.');
      continue;
    }
    const base = t.with === 'place' ? v.site : slot;
    if (t.count > 0) move(t.count, t.with, base, 'vessel', v.id, t.with === 'flagship' ? 1 : 0, LANDING_BERTHS);
    else
      move(
        -t.count,
        'vessel',
        v.id,
        t.with,
        base,
        0,
        t.with === 'place' ? shoreCapacity(s.places[v.site], ship) : FLAGSHIP_BERTHS,
      );
  }
  preview.aboard = at('flagship', slot).length;
  preview.cost = energyFor(s, slot, o);
  if (preview.cost > ship.energy) fail('Not enough energy to sail that far.');
  preview.turn =
    1 +
    Math.max(0, 4 - preview.aboard) +
    o.path.length -
    Number(o.path.length === 2 && ship.levels.engineering >= 1);
  preview.gunTurn = Math.max(1, preview.turn - Number(ship.levels.gunnery >= 1));
  preview.captureTurn = preview.turn + (o.crane === 'capture' ? captureDelay(s, slot, dest.id, false) : 0);
  if (o.crane !== 'off' && preview.captureTurn > 4)
    preview.warnings.push('Too late. This capture would finish after 4th.');
  if (o.fire && preview.gunTurn > 4) preview.warnings.push('Too late. Your guns won’t get a shot off.');
  if (
    o.builds.length > (ship.levels.industry === 3 ? 2 : 1) ||
    o.builds.some((b) => b !== 'bot' && !VESSELS.includes(b))
  )
    fail('Check the home port builds.');
  if (fleet.length - scrapped.size + o.builds.filter((b) => b !== 'bot').length > 6)
    fail('Your fleet has room for six vessels.');
  const space = HOME_BERTHS - at('place', ship.home).length +
    (dest.id === ship.home ? FLAGSHIP_BERTHS - preview.aboard : 0);
  if (o.builds.filter(b => b === 'bot').length > space) fail('Make room for a bot at home.');
  if (o.upgrade && (!PATHS.includes(o.upgrade) || ship.levels[o.upgrade] >= 3))
    fail('Choose the next level of a path.');
  const captures = new Set<number>();
  if (o.crane === 'capture' && isOutpost(dest) && preview.captureTurn <= 4) captures.add(dest.id);
  fleet.forEach((v, i) => {
    const a = o.vessels[i],
      id = a.path.at(-1) ?? v.site;
    if (a.capture && (ship.levels.marines >= 2 ? 2 : 3) + captureDelay(s, slot, id, true) <= 4)
      captures.add(id);
  });
  preview.captures = [...captures];
  preview.canRefit = dest.owner === slot || captures.has(dest.id);
  const deployments = new Set<number>();
  function checkMiner(id: number, carrier?: Vessel) {
    const site = s.places[id];
    const claiming = captures.has(id) || (site.kind === 'lighthouse' && o.crane === 'lamp' && dest.id === id && preview.captureTurn <= 4);
    const owned = siteOwner(s, site) === slot;
    if (!miningSite(site) || (site.kind !== 'reef' && !owned && !claiming)) fail('Take control before assigning a miner.');
    else if (carrier && carrier.kind !== 'landing') fail('Only a landing craft or flagship can assign a miner.');
    else if (carrier ? !at('vessel', carrier.id).length : preview.aboard <= 1) fail('Bring a spare bot for mining.');
    else if (deployments.has(id) || (owned && at('place', id).some(b => b.job === 'miner'))) fail('A bot is already mining here.');
    else if (owned && at('place', id).length >= shoreCapacity(site, ship)) fail('Make room for a mining bot ashore.');
    deployments.add(id);
  }
  if (o.mine) checkMiner(dest.id);
  fleet.forEach((v, i) => {
    const a = o.vessels[i];
    if (a.mine) checkMiner(a.path.at(-1) ?? v.site, v);
  });
  if (o.upgrade && !preview.canRefit) fail('Upgrades are fitted at a place you own.');
  if (error) return result();
  const purchases = o.builds.map(buildPrice);
  if (o.upgrade) purchases.push(upgradePrice(ship.levels[o.upgrade] + 1));
  preview.titanium = repairCost + Number(!!o.fire) * 10 + purchases.reduce((v, p) => v + p.titanium, 0);
  preview.rubies = purchases.reduce((v, p) => v + p.rubies, 0);
  // Outposts produce before the shipyard opens. Firm orders may use this round’s
  // income. The shipyard checks actual balances again after raids and return fire.
  const income = preview.income;
  income.energy = generator(s, slot);
  for (const bot of bots)
    if (bot.at === 'place' && bot.job !== 'miner') {
      const p = s.places[bot.idAt];
      if (p.owner !== slot && !(p.owner === null && captures.has(p.id))) continue;
      if (p.kind === 'scrapyard') income.titanium += production(s, slot, p.id);
      if (p.kind === 'power') income.energy += production(s, slot, p.id);
    }
  // Only cargo docking at home can pay the shipyard this round.
  income.rubies =
    (dest.id === ship.home ? ship.rubies : 0) +
    fleet.reduce(
      (total, v, i) => total + ((o.vessels[i].path.at(-1) ?? v.site) === ship.home ? v.rubies : 0),
      0,
    );
  const available = ship.vault + income.rubies,
    target = LENGTHS[s.length].target;
  if (preview.rubies && available >= target && available - preview.rubies < target)
    preview.warnings.push('Spending this ruby drops you below ' + target + '.');
  if ((o.fire && ship.titanium - repairCost < 10) || preview.titanium > ship.titanium + income.titanium + preview.scrap)
    fail('Not enough titanium.');
  if (preview.rubies > available) fail('Not enough rubies in your vault.');
  return result();
}
