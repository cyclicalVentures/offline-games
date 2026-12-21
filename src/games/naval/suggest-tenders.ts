import { isPort } from './chart';
import type { NavalGame } from './game';
import type { Order, Tender } from './model';
import { idleTender, planFleet, setTenderOrder, tenderCargo, tenderRoutes } from './tenders';

function sailingRange(game: NavalGame, tender: Tender) {
  const distance = game.sites.map(() => Infinity),
    first = game.sites.map(() => 0);
  const routes = tenderRoutes(game, tender),
    queue = [tender.site];
  distance[tender.site] = 0;
  for (let i = 0; i < queue.length; i++) {
    const here = queue[i];
    for (const next of game.neighbors(tender.slot, here)) {
      if (distance[next] !== Infinity) continue;
      distance[next] = distance[here] + 1;
      first[next] = here === tender.site ? routes.indexOf(next) : first[here];
      queue.push(next);
    }
  }
  return { distance, first };
}

export function suggestTenders(game: NavalGame, slot: number, flagship: Order): Order {
  const ship = game.ships[slot],
    home = game.sites.find((s) => s.kind === 'home' && s.owner === slot)!;
  let order = flagship;
  const destination = order.path.at(-1) ?? ship.site;
  const claimed = new Set<number>(order.lift ? [destination] : []);
  const fleet = game.tenders.filter((t) => t.slot === slot);
  if (
    fleet.length === 1 &&
    game.round >= 2 &&
    game.round <= 4 &&
    game.objective()?.id !== 'shipyard' &&
    ship.titanium >= 3 &&
    (game.sites[destination].owner === slot || (order.lift && isPort(game.sites[destination])))
  )
    order = { ...order, build: 'tender' };
  for (const tender of fleet) {
    const action = idleTender(),
      origin = game.sites[tender.site],
      projected = planFleet(game, slot, order);
    const workers = (id: number) =>
      game.bots.filter((b) => (projected.moves.get(b.id) ?? b).shore === id).length;
    const initial = tenderCargo(game, tender.id).length;
    let cargo = initial;
    if (origin.owner === slot) {
      const count = workers(origin.id);
      if (initial && isPort(origin) && !count) action.transfer = { with: 'berths', count: -1 };
      else if (initial < 2 && isPort(origin) && count > 1)
        action.transfer = { with: 'berths', count: Math.min(2 - initial, count - 1) };
      else if (
        initial < 2 &&
        ship.site === tender.site &&
        projected.aboard.length > (game.round === 1 ? 3 : 4)
      )
        action.transfer = { with: 'flagship', count: 1 };
      cargo += action.transfer?.count ?? 0;
    }
    const { distance, first } = sailingRange(game, tender);
    const rank = (id: number) => (id - home.id + game.sites.length - 1) % (game.sites.length - 1);
    const nearest = (ids: number[]) => ids.sort((a, b) => distance[a] - distance[b] || rank(a) - rank(b))[0];
    const ports = game.sites.filter((s) => isPort(s) && !claimed.has(s.id));
    const captures = ports.filter((s) => s.owner !== slot && (s.owner === null || workers(s.id) <= 1));
    const empty = ports.filter(
      (s) =>
        s.owner === slot &&
        workers(s.id) === 0 &&
        !(s.id === origin.id && action.transfer && action.transfer.count < 0),
    );
    const capture = nearest(captures.map((s) => s.id));
    const delivery = cargo > 0 ? nearest(empty.map((s) => s.id)) : undefined;
    let goal = capture;
    if (delivery !== undefined && (capture === undefined || distance[delivery] <= distance[capture]))
      goal = delivery;
    if (goal === undefined && !cargo && empty.length) {
      goal = nearest(ports.filter((s) => s.owner === slot && workers(s.id) > 1).map((s) => s.id));
    }
    if (goal !== undefined) {
      claimed.add(goal);
      action.route = first[goal];
      action.lift = game.sites[goal].owner !== slot && distance[goal] <= 1;
    }
    order = setTenderOrder(order, tender.id % 2, action);
  }
  return order;
}
