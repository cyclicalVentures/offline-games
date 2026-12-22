import assert from 'node:assert/strict';
import { FleetGame } from '../src/games/naval/fleet/game';
import { firstMate, type Style } from '../src/games/naval/fleet/mate';
import { HULLS, LENGTHS, isOutpost, PATHS, type Length } from '../src/games/naval/fleet/model';

const styles: Style[] = ['builder', 'fighter', 'cautious', 'mate'];
function assignments(n: number, a: number[] = []): number[][] {
  return a.length === n
    ? [a]
    : [0, 1, 2, 3].filter((i) => !a.includes(i)).flatMap((i) => assignments(n, [...a, i]));
}
const mean = (a: number, n: number) => +(a / n).toFixed(2);
function ranked(g: FleetGame) {
  const order = g.standings();
  return order.filter((i) => g.score(i) === g.score(order[0]) && g.ports(i) === g.ports(order[0]));
}
export function auditFleet(n: number, length: Length, seeds: number) {
  let games = 0,
    half = 0,
    sole = 0,
    soleWon = 0,
    flips = 0,
    changed = 0,
    raids = 0,
    hits = 0,
    vesselHits = 0,
    levels = 0,
    paths = 0,
    ti = 0,
    energy = 0,
    neutral = 0,
    early = 0;
  const seats = Array(n).fill(0) as number[],
    hulls = [0, 0, 0, 0],
    touches = Array(n).fill(0) as number[];
  const roster = Array.from({ length: n }, (_, slot) => ({
    slot,
    name: ['Blue', 'Gold', 'Coral', 'Jade'][slot],
  }));
  for (let seed = 0; seed < seeds; seed++)
    for (const order of assignments(n)) {
      const game = new FleetGame(),
        types = order.map((i) => HULLS[(i + seed) % 4]);
      game.start(roster, { seed: Math.imul(seed + 1, 0x9e3779b1) >>> 0, length, hulls: types });
      const visited = game.ships.map((sh) => new Set([sh.home]));
      let mid: number[] = [],
        pre: number[] = [];
      while (!game.done) {
        const round = game.state.round;
        const orders = order.map((person, slot) => firstMate(game, slot, styles[person]));
        assert.ok(game.reveal(orders), 'Suggested orders must be legal');
        const r = game.reports.at(-1)!;
        for (const e of r.events) {
          if (e.kind === 'sail') e.path?.forEach((id) => visited[e.slot!].add(id));
          if (e.kind === 'capture' && e.previousOwner != null) raids++;
          if (e.kind === 'hit') hits++;
          if (e.kind === 'sink') vesselHits++;
        }
        if (round === 4) early += game.state.places.filter((p) => isOutpost(p) && p.owner !== null).length;
        if (round === LENGTHS[length].rounds / 2) {
          const high = Math.max(...game.ships.map((sh) => sh.points));
          mid = game.ships.filter((sh) => sh.points === high).map((sh) => sh.slot);
        }
        if (round === LENGTHS[length].rounds - 1) pre = ranked(game);
      }
      const winners = game.winners(),
        won = mid.some((i) => winners.includes(i));
      half += Number(won);
      if (mid.length === 1) {
        sole++;
        soleWon += Number(won);
      }
      flips += Number(pre.every((i) => !winners.includes(i)));
      changed += Number(winners.join(',') !== pre.join(','));
      for (const i of winners) {
        seats[i] += 1 / winners.length;
        hulls[HULLS.indexOf(types[i])] += 1 / winners.length;
      }
      for (const sh of game.ships) {
        touches[sh.slot] += visited[sh.slot].size;
        ti += sh.titanium;
        energy += sh.energy;
        for (const path of PATHS) {
          levels += sh.levels[path];
          paths += Number(sh.levels[path] === 3);
        }
      }
      neutral += game.state.places.filter((p) => isOutpost(p) && p.owner === null).length;
      games++;
    }
  return {
    n,
    length,
    games,
    halfwayLeaderPct: mean(100 * half, games),
    soleHalfwayGames: sole,
    soleHalfwayPct: sole ? mean(100 * soleWon, sole) : null,
    raids: mean(raids, games),
    flagshipSystemsHit: mean(hits, games),
    vesselsSunk: mean(vesselHits, games),
    lastRoundWinnerChangePct: mean(100 * flips, games),
    lastRoundWinnerSetChangedPct: mean(100 * changed, games),
    upgradeLevels: mean(levels, games * n),
    level3Paths: mean(paths, games * n),
    titanium: mean(ti, games * n),
    energy: mean(energy, games * n),
    claimedByRound4: mean(early, games),
    neutralAtFinish: mean(neutral, games),
    visited: touches.map((k) => mean(k, games)),
    seatWinPct: seats.map((k) => mean(k * 100, games)),
    hullWinPct: Object.fromEntries(HULLS.map((h, i) => [h, mean(100 * hulls[i], games)])),
  };
}
export function runFleetAudit(args: string[]) {
  const arg = (key: string) => args.find((a) => a.startsWith('--' + key + '='))?.split('=')[1];
  const sizes = arg('players') ? [Number(arg('players'))] : [2, 3, 4];
  const lengths = arg('length') ? [arg('length') as Length] : (Object.keys(LENGTHS) as Length[]);
  for (const n of sizes)
    for (const length of lengths) {
      const seeds = Number(arg('seeds') ?? (n === 4 ? 10 : 5));
      assert.ok([2, 3, 4].includes(n) && length in LENGTHS && Number.isInteger(seeds) && seeds > 0);
      console.log(JSON.stringify(auditFleet(n, length, seeds)));
    }
}

runFleetAudit(process.argv.slice(2));
