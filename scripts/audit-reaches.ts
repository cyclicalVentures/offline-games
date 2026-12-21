import assert from 'node:assert/strict';
import { NavalGame } from '../src/games/naval/game';
import { isPort } from '../src/games/naval/chart';
import { planFleet } from '../src/games/naval/tenders';
import { buildCost } from '../src/games/naval/systems';
import { suggestedInvestment } from '../src/games/naval/suggest';
import {
  CAPTAINS,
  HULLS,
  SLOTS,
  type Build,
  type Deck,
  type Hull,
  type Order,
} from '../src/games/naval/model';

function hullAssignments(count: number, used: Hull[] = []): Hull[][] {
  if (used.length === count) return [used];
  return HULLS.filter((h) => !used.includes(h)).flatMap((h) => hullAssignments(count, [...used, h]));
}
const pct = (value: number, total: number) => (total ? +((100 * value) / total).toFixed(2) : null);
const average = (value: number, total: number) => +(value / total).toFixed(2);

function secondPurchase(game: NavalGame, slot: number, order: Order): Build {
  const first = order.build;
  if (first === 'none') return 'none';
  const ship = game.ships[slot],
    deck: Deck = [...ship.deck];
  if (typeof first === 'object') deck[SLOTS.indexOf(first.slot)] = first.module;
  const projected = { ...ship, deck, titanium: ship.titanium - buildCost(first) };
  const aboard = planFleet(game, slot, order).aboard.length + Number(first === 'bot');
  const next = suggestedInvestment(projected, aboard, true, game.objective()?.id);
  if (
    typeof next === 'object' &&
    (deck[SLOTS.indexOf(next.slot)] === next.module ||
      (typeof first === 'object' && next.slot === first.slot))
  )
    return 'none';
  return next;
}

export function auditReaches(n: number, seeds: number, buildLimit: 1 | 2 = 1) {
  const roster = CAPTAINS.slice(0, n).map((name, slot) => ({ slot, name }));
  const touches = roster.map(() => 0),
    seatCredit = roster.map(() => 0),
    hullCredit = Object.fromEntries(HULLS.map((h) => [h, 0])) as Record<Hull, number>;
  let games = 0,
    neutral = 0,
    raids = 0,
    hits = 0,
    tenderHits = 0,
    titanium = 0,
    builds = 0,
    modules = 0,
    retained = 0,
    soleLeads = 0,
    soleRetained = 0;
  for (let i = 0; i < seeds; i++)
    for (const hulls of hullAssignments(n)) {
      const g = new NavalGame(),
        seed = Math.imul(i + 1, 0x9e3779b1) >>> 0;
      g.start(roster, { seed, chartId: 'reaches', hulls });
      const visited = g.ships.map((s) => new Set([s.site]));
      let halfway: number[] = [];
      while (!g.done) {
        const orders = g.ships.map((s) => g.suggest(s.slot));
        const seconds = buildLimit === 2 ? orders.map((o, slot) => secondPurchase(g, slot, o)) : undefined;
        assert.ok(g.reveal(orders, seconds), 'Illegal suggested orders');
        const log = g.reports.at(-1)!;
        log.orders.forEach((o, slot) => o.path.forEach((id) => visited[slot].add(id)));
        log.endSites.forEach((id, slot) => visited[slot].add(id));
        for (const boat of [...log.sailedTenders, ...log.endTenders]) visited[boat.slot].add(boat.site);
        for (const e of log.events) {
          if (e.kind === 'build') builds++;
          if (e.kind === 'capture' && e.previousOwner != null) raids++;
          if (e.shot?.hit) {
            if (e.shot.target === 'flagship') hits++;
            else tenderHits++;
          }
        }
        if (log.round === 5) {
          const high = Math.max(...g.ships.map((s) => s.vp));
          halfway = g.ships.filter((s) => s.vp === high).map((s) => s.slot);
        }
      }
      const winners = g.winners(),
        leaderWon = winners.some((w) => halfway.includes(w));
      if (leaderWon) retained++;
      if (halfway.length === 1) {
        soleLeads++;
        if (leaderWon) soleRetained++;
      }
      for (const w of winners) {
        seatCredit[w] += 1 / winners.length;
        hullCredit[hulls[w]] += 1 / winners.length;
      }
      for (const s of g.ships) {
        touches[s.slot] += visited[s.slot].size;
        titanium += s.titanium;
        modules += s.deck.filter(Boolean).length;
      }
      neutral += g.sites.filter((s) => isPort(s) && s.owner === null).length;
      games++;
    }
  return {
    captains: n,
    seeds,
    buildLimit,
    games,
    sitesTouchedBySeat: touches.map((v) => average(v, games)),
    sitesPerCaptain: average(
      touches.reduce((a, b) => a + b, 0),
      games * n,
    ),
    neutralOutposts: average(neutral, games),
    raids: average(raids, games),
    flagshipHits: average(hits, games),
    tenderHits: average(tenderHits, games),
    titaniumPerCaptain: average(titanium, games * n),
    buildsPerCaptain: average(builds, games * n),
    fittedSlots: average(modules, games * n),
    halfwayLeaderWonPct: pct(retained, games),
    soleHalfwayGames: soleLeads,
    soleHalfwayLeaderWonPct: pct(soleRetained, soleLeads),
    seatWinPct: seatCredit.map((v) => pct(v, games)),
    hullWinPct: Object.fromEntries(HULLS.map((h) => [h, pct(hullCredit[h], games)])),
  };
}
