import { addBot, isPort, isStrait, productionPerBot } from './chart';
import { fight, gunAndWinchBeats, type Board, type Completion } from './combat';
import { planFleet,tenderRoutes,tenderOrder,tenderName } from './tenders';
import { captainName, ROOMS, SLOTS, type Build, type Order, type RoundReport } from './model';
import { activationCost, buildCost, buildName, fitted, ROOM_NAMES } from './systems';

function tow(board: Board, tows: Map<number, Set<number>>, report: RoundReport) {
  const delta = board.ships.map(() => ({ energy: 0, titanium: 0 }));
  for (const [slot, last] of tows) {
    const ship = board.ships[slot];
    for (const item of ['titanium', 'energy'] as const) {
      const share = Math.floor(ship[item] / 2 / last.size);
      delta[slot][item] -= share * last.size;
      for (const salvager of last) delta[salvager][item] += share;
    }
    ship.site = board.sites.find((s) => s.kind === 'home' && s.owner === slot)!.id;
    report.events.push({
      beat: null,
      actor: slot,
      site: ship.site,
      kind: 'tow',
      text:
        captainName(board.ships, slot) +
        ' was towed Home. Salvage went to ' +
        [...last].map((s) => captainName(board.ships, s)).join(' and ') +
        '.',
    });
  }
  for (const s of board.ships) {
    s.titanium += delta[s.slot].titanium;
    s.energy += delta[s.slot].energy;
  }
}
function earliest(attempts: Completion[]) {
  const time = Math.min(...attempts.map((a) => a.time));
  return attempts.filter((a) => a.time === time);
}
export function resolveRound(board: Board, orders: readonly Order[], report: RoundReport, auditBuilds?: readonly Build[]) {
  const { ships, sites, bots } = board,
    name = (slot: number) => captainName(ships, slot);
  const timings = ships.map((ship) => {
    const o = orders[ship.slot];
    ship.energy -= activationCost(o);
    const crew=planFleet(board,ship.slot,o);
    for(const [id,bot] of crew.moves) bots[id]=bot;
    for(const tender of board.tenders.filter(t=>t.slot===ship.slot)) {
      tender.site=tenderRoutes(board,tender)[tenderOrder(o,tender.id).route];
    }
    ship.site = o.path.at(-1) ?? ship.site;
    return gunAndWinchBeats(ship, bots.filter((b) => b.ship === ship.slot).length, o.path.length);
  });
  report.sailedTenders=board.tenders.map(t=>({...t}));
  const battle = fight(board, orders, timings, report);
  tow(board, battle.tows, report);
  for(const tender of board.tenders.filter(t=>battle.disabledTenders.has(t.id))){
    tender.site=sites.find(s=>s.kind==='home' && s.owner===tender.slot)!.id;
    report.events.push({beat:null,actor:tender.slot,site:tender.site,kind:'tow',text:name(tender.slot)+'’s '+tenderName(tender.id)+' was towed Home with its bots.'});
  }
  const raids: Completion[] = [],
    builders: number[] = [];
  for (const site of sites.filter(isPort)) {
    const first = earliest(battle.captures.filter((c) => c.site === site.id));
    if (!first.length) continue;
    const win = first[0];
    if (new Set(first.map(c=>c.slot)).size > 1) {
      report.events.push({
        beat: win.beat,
        site: site.id,
        kind: 'tie',
        text: 'Tied lifts at ' + site.name + '. Its flag stays.',
      });
      continue;
    }
    if (site.owner !== null) {
      for (const b of bots.filter((b) => b.shore === site.id)) {
        b.ship = site.owner;
        b.shore = null;
      }
      raids.push(win);
    }
    const previousOwner=site.owner;
    site.owner = win.slot;
    report.events.push({
      beat: win.beat,
      site: site.id,
      actor: win.slot,
      kind: 'capture',previousOwner,
      text: name(win.slot) + ' captured ' + site.name + '.',
    });
  }
  for (const s of ships) {
    const income = { titanium: 0, energy: 0 };
    for (const bot of bots) {
      if (bot.shore === null || sites[bot.shore].owner !== s.slot) continue;
      const port = sites[bot.shore];
      income[port.kind === 'yard' ? 'titanium' : 'energy'] += productionPerBot(port);
    }
    s.titanium += income.titanium;
    s.energy += income.energy;
    if (income.titanium || income.energy)
      report.events.push({
        beat: null,
        actor: s.slot,
        text:
          name(s.slot) +
          '’s outposts produced ' +
          income.titanium +
          ' titanium and ' +
          income.energy +
          ' energy.',
      });
    const smelted = Math.min(fitted(s, 'hold', 'smelter'), Math.max(0, Math.floor((s.energy - 2) / 2)));
    if (smelted) {
      s.energy -= 2 * smelted;
      s.titanium += smelted;
      report.events.push({
        beat: null,
        actor: s.slot,
        text: name(s.slot) + ' smelted ' + 2 * smelted + ' energy into ' + smelted + ' titanium.',
      });
    }
    for (const room of ROOMS) {
      if (!s.broken.includes(room)) continue;
      const free = sites[s.site].kind === 'home' || fitted(s, room, 'workshop') > 0;
      if (!free && s.titanium < 1) continue;
      if (!free) s.titanium--;
      s.broken = s.broken.filter((r) => r !== room);
      report.events.push({
        beat: null,
        actor: s.slot,
        kind: 'repair',
        text: name(s.slot) + ' repaired ' + ROOM_NAMES[room] + (free ? ' for free.' : ' for 1 titanium.'),
      });
    }
    const purchases = auditBuilds ? [orders[s.slot].build, auditBuilds[s.slot]] : [orders[s.slot].build];
    for (const build of purchases) {
      if (build === 'none') continue;
      const fullFleet = build === 'tender' && board.tenders.filter(t => t.slot === s.slot).length >= 2;
      if (fullFleet || sites[s.site].owner !== s.slot || s.titanium < buildCost(build)) {
        report.events.push({ beat: null, text: name(s.slot) + ' could not finish the build.' });
        continue;
      }
      s.titanium -= buildCost(build);
      if (build === 'bot') addBot(bots, s.slot, null);
      else if(build==='tender') board.tenders.push({id:s.slot*2+1,slot:s.slot,site:s.site});
      else {
        s.deck[SLOTS.indexOf(build.slot)] = build.module;
        builders.push(s.slot);
      }
      report.events.push({
        beat: null,
        site: s.site,
        actor: s.slot,
        kind: 'build',
        text: name(s.slot) + ' built ' + buildName(build) + '.',
      });
    }
  }
  const card = report.card;
  if (card) {
    let winners: number[];
    if (card.id === 'strait')
      winners = ships
        .filter((s) =>
          board.edges.some(
            ([a, b]) => isStrait(sites, a, b) && sites[a].owner === s.slot && sites[b].owner === s.slot,
          ),
        )
        .map((s) => s.slot);
    else if (card.id === 'region') {
      const keys=[...new Set(sites.filter(isPort).map(site=>site.regionId))];
      winners=ships.filter(ship=>keys.some(key=>key && key!==sites.find(s=>s.kind==='home' && s.owner===ship.slot)?.regionId && sites.filter(s=>isPort(s)&&s.regionId===key).every(s=>s.owner===ship.slot))).map(s=>s.slot);
    }
    else if (card.id === 'shipyard') winners = builders;
    else
      winners = earliest(
        card.id === 'raid' ? raids : card.id === 'broadside' ? battle.broadsides : battle.lighthouse,
      ).map((x) => x.slot);
    report.scored = [...new Set(winners)].sort((a, b) => a - b);
    for (const slot of report.scored) ships[slot].vp += card.vp;
    report.events.push({
      beat: null,
      text: report.scored.length
        ? report.scored.map(name).join(' and ') + ' scored ' + card.vp + ' VP for ' + card.name + '.'
        : 'No captain scored ' + card.name + '.',
    });
  }
  report.events.sort((a, b) => (a.beat ?? 5) - (b.beat ?? 5));
}
