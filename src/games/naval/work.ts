import type { Board, Bot, Order, RoundReport, Ship } from './model';

function supplyWinch(runner: Bot, ship: Ship): string | null {
  if (ship.socket) {
    runner.room = runner.room === 'Hold' ? 'Winch' : 'Hold';
    return `walked to the ${runner.room} to operate the Winch`;
  }
  if (runner.cell) {
    if (runner.room === 'Winch') {
      runner.cell = false;
      ship.socket = true;
      return 'seated the cell in the Winch';
    }
    runner.room = runner.room === 'Hold' ? 'Winch' : 'Hold';
    return `carried the cell to the ${runner.room}`;
  }
  if (!ship.energy) return null;
  if (runner.room === 'Hold') {
    runner.cell = true;
    ship.energy--;
    return 'picked up a cell';
  }
  runner.room = 'Hold';
  return 'walked to the Hold';
}

function resolveLift(board: Board, site: number, group: Ship[], beat: number, contested: Set<number>, report: RoundReport) {
  const location = board.sites[site];
  if (group.length > 1) {
    contested.add(site);
    const effect = board.outpost(site) ? 'Its flag stays and production pauses.' : 'The beacon awards no points.';
    report.events.push(`${location.name} tied on beat ${beat}. ${effect}`);
    return;
  }
  const ship = group[0];
  if (board.outpost(site)) {
    const held = location.owner === ship.slot;
    location.owner = ship.slot;
    report.events.push(`${ship.name} ${held ? 'held' : 'captured'} ${location.name} on beat ${beat}.`);
  } else {
    ship.vp += 5;
    report.events.push(`${ship.name} lit the beacon on beat ${beat} and earned 5 VP.`);
  }
}

export function workFourBeats(board: Board, orders: Order[], report: RoundReport): Set<number> {
  const closed = new Set<number>(), contested = new Set<number>(), acted = new Set<number>();
  const runners = board.ships.map(ship => board.onShip(ship.slot).sort((a, b) =>
    Number(b.cell) - Number(a.cell) || Number(b.room === 'Hold') - Number(a.room === 'Hold') || a.id - b.id)[0]);
  for (let beat = 1; beat <= 4; beat++) {
    const lifts = new Map<number, Ship[]>();
    for (const ship of board.ships) {
      if (!orders[ship.slot].action || acted.has(ship.slot) || closed.has(ship.site)) continue;
      const shifts = report.shifts[ship.slot];
      if (ship.socket && board.onShip(ship.slot).some(bot => bot.room === 'Winch')) {
        ship.socket = false;
        acted.add(ship.slot);
        const group = lifts.get(ship.site) ?? [];
        group.push(ship);
        lifts.set(ship.site, group);
        shifts.push(`Beat ${beat} · Operated the Winch.`);
      } else {
        const runner = runners[ship.slot];
        const work = runner && supplyWinch(runner, ship);
        if (work) shifts.push(`Beat ${beat} · Bot ${runner.id} ${work}.`);
      }
    }
    // Collect the whole beat before awarding anything, so arrival order cannot break ties.
    for (const [site, group] of lifts) {
      closed.add(site);
      resolveLift(board, site, group, beat, contested, report);
    }
  }
  for (const ship of board.ships) {
    if (orders[ship.slot].action && !acted.has(ship.slot)) {
      const why = closed.has(ship.site) ? 'The lift was already decided.' : ship.socket
        ? 'The cell arrived after the last operating beat.' : 'The Winch was waiting for a cell.';
      report.shifts[ship.slot].push(why);
    }
  }
  return contested;
}
