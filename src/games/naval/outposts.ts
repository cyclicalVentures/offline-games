import type { Board, Order, RoundReport, Ship } from './model';

interface Producer { site: number; owner: number; bot: number }

function staff(board: Board, ship: Ship, site: number, count: number) {
  if (!board.outpost(site) || board.sites[site].owner !== ship.slot) return;
  const shore = board.ashore(site);
  for (const bot of shore.slice(count)) {
    bot.shore = null;
    bot.ship = ship.slot;
    bot.room = 'Hold';
  }
  // Keep one bot aboard, posting the newest recruits first to preserve the starting jobs.
  const deck = board.onShip(ship.slot).slice(1).reverse();
  for (const bot of deck.slice(0, Math.max(0, count - shore.length))) {
    if (bot.cell) { ship.energy++; bot.cell = false; }
    bot.ship = null;
    bot.shore = site;
    bot.room = 'Hold';
  }
}

export function depart(board: Board, orders: Order[]): Producer[] {
  for (const ship of board.ships) staff(board, ship, ship.site, orders[ship.slot].leave);
  const producers: Producer[] = [];
  for (const bot of board.bots) {
    if (bot.shore === null) continue;
    const owner = board.sites[bot.shore].owner;
    if (owner !== null) producers.push({ site: bot.shore, owner, bot: bot.id });
  }
  for (const ship of board.ships) ship.site = orders[ship.slot].dest;
  return producers;
}

export function settlePorts(board: Board, producers: Producer[], contested: Set<number>, orders: Order[], report: RoundReport) {
  for (const { site, owner, bot } of producers) {
    const port = board.sites[site];
    if (port.owner !== owner || contested.has(site) || board.bots[bot - 1].shore !== site) continue;
    const ship = board.ships[owner];
    const resource = port.kind === 'Yard' ? 'titanium' : 'energy';
    port[resource]++;
    const milestone = resource === 'titanium' ? 'madeTitanium' : 'madeEnergy';
    if (!ship[milestone]) {
      ship[milestone] = true;
      ship.vp += 2;
      report.events.push(`${ship.name} earned 2 VP for first ${resource} production.`);
    }
    report.shifts[owner].push(`Bot ${bot} produced 1 ${resource} at ${port.name}.`);
  }
  for (const ship of board.ships) {
    const port = board.sites[ship.site];
    if (port.owner !== ship.slot || contested.has(ship.site)) continue;
    if (board.outpost(ship.site)) {
      staff(board, ship, ship.site, orders[ship.slot].post);
      ship.titanium += port.titanium;
      ship.energy += port.energy;
      port.titanium = port.energy = 0;
    } else if (!ship.energy && !ship.socket && !board.onShip(ship.slot).some(bot => bot.cell)) {
      ship.energy++;
    }
  }
}
