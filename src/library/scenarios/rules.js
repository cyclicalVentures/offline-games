// Rules and highlights share these predicates. Actions carry only IDs and choices.
// The host looks up the seat, turn, prices, targets, payouts and score on its board.
export const goods = ['wood', 'brick', 'wool', 'wheat', 'ore'];
export const costs = {
  road: { wood: 1, brick: 1 },
  bridge: { wood: 1, brick: 2 },
  ship: { wood: 1, wool: 1 },
  settlement: { wood: 1, brick: 1, wheat: 1, wool: 1 },
  city: { wheat: 2, ore: 3 },
  card: { wheat: 1, wool: 1, ore: 1 },
};
export const byId = (g, id) => g.players.find((p) => p.id === id);
export const canPay = (p, cost) => Object.entries(cost).every(([k, n]) => p.resources[k] >= n);
export const visiblePoints = (p) => p.settlementsBuilt + 2 * p.citiesBuilt + (p.hasLongestRoad ? 2 : 0)
  + (p.hasLargestArmy ? 2 : 0) + (p.islandValue ?? 2) * p.islands.length + (p.strongestPorts ? 2 : 0)
  + (p.defenses ?? 0) + 2 * (p.metropolises ?? 0) + (p.progressPoints ?? 0)
  + (Number.isInteger(p.merchant) ? 1 : 0) + (p.catches?.length ?? 0) + (p.seaPoints ?? 0)
  + Math.floor((p.fabric ?? 0) / 2) + (p.trainPoints ?? 0) + (p.wealthPoints ?? 0)
  + Math.floor((p.prisoners ?? 0)/2) - (p.occupiedPoints ?? 0)
  + (p.missionPoints ?? 0) + (p.deliveries ?? 0) + Number(p.wagon?.level===5);
export const score = (p) => visiblePoints(p) + (p.finalCardPoints ?? p.devCards.filter((card) => card === 'victory_point').length);

// CN3081 pp. 6, 9. These 2025 islands use the base development deck.
// Attack and the cargo campaign each have their own card timing.
export function traderBaseCards(g) {
  return g.settings?.tradersEdition===2025 &&
    ['friendly','harbors','fishing','rivers','merchant-trains'].includes(g.scenario);
}

function updatePorts(g) {
  let holder = g.players.find((p) => p.strongestPorts);
  for (const p of g.players) p.portPoints = 0;
  for (const v of g.vertices) {
    if (!v.harbor || !v.building) continue;
    byId(g, v.building.playerId).portPoints += v.building.type === 'city' ? 2 : 1;
  }
  for (const p of g.players) {
    if (p.portPoints > (holder?.portPoints ?? 2)) holder = p;
  }
  for (const p of g.players) p.strongestPorts = holder === p;
}

const mobileKnights = (g) => g.scenario === 'knights' || g.scenario === 'cities-knights';
const defenseGame = (g) => g.scenario === 'watch' || mobileKnights(g);

export function actor(g) {
  if (g.council) return g.council.queue[0];
  if (g.phase === 'fish_choice') return g.haul[0].id;
  if (g.phase === 'fleet_choice') return g.defenders[0];
  if (g.phase === 'progress_choice') return g.progressChoice.id;
  if (g.phase === 'raid_choice') return g.raidChoices[0].id;
  if (g.phase === 'retreat') return g.retreat.knight.playerId;
  if (g.phase === 'special_building') return g.specialBuildOrder[g.specialBuildIndex];
  if (g.phase === 'gold') return g.gold[0];
  if (g.phase === 'discard') return g.pendingDiscarders[0];
  if (g.settings.gameMode === 'hotseat' && g.pendingTradeOffer) {
    const offer = g.pendingTradeOffer;
    return g.turnOrder.find((id) => id !== offer.fromPlayerId && !offer.rejectedByPlayerIds.includes(id))
      ?? g.currentPlayerId;
  }
  return g.currentPlayerId;
}

export function newIsland(g, p, v) {
  return !['fog','fleet'].includes(g.settings?.routes) && v.island > 0 && !p.homeIslands?.includes(v.island) && !p.islands.includes(v.island);
}
export const conquered = (g,ids) => g.scenario==='barbarian-attack' && ids.some((i) => g.hexes[i].raiders===3);
function expeditionLocked(g,id,indices) {
  return indices.some((i) => {
    const h = g.hexes[i];
    return (h.type==='gold' && !h.numberToken) || (h.farm && !h.crew.includes(id));
  });
}
export function canSettle(g, id, v) {
  if (g.vessels && expeditionLocked(g,id,v.adjacentHexIds)) return false;
  if (v.blocked || v.plaza || conquered(g,v.adjacentHexIds)) return false;
  if (v.island === null || v.building || v.knight || v.adjacentVertexIds.some((i) => g.vertices[i].building)) return false;
  if (g.settings?.routes === 'fleet' && v.island !== 0) {
    const p = byId(g,id);
    return v.id === p.beach && p.line.length >= p.beachDistance;
  }
  if (['tribe','cloth'].includes(g.settings?.routes) && !v.adjacentHexIds.some((i) => g.hexes[i].numberToken)) return false;
  if (g.vessels && g.phase==='initial_settlement' && g.initialPlacementRound===1 &&
      (!v.launchSite || !v.adjacentEdgeIds.some((i) => g.edges[i].sea.length && g.edges[i].vertexIds.every((j) =>
        g.vertices[j].adjacentHexIds.every((k) => g.hexes[k].type!=='fog'))))) return false;
  if ((g.vessels || g.scenario === 'voyage') && v.adjacentHexIds.some((i) => g.hexes[i].type === 'fog')) return false;
  if (g.phase === 'initial_settlement' && (v.wonderSite || v.reserved)) return false;
  if (g.phase === 'initial_settlement' && g.settings?.routes === 'fog') return v.island > 0;
  if (g.phase === 'initial_settlement') return (v.island === 0 || ['archipelago','world'].includes(g.settings?.routes)) &&
    (g.scenario !== 'voyage' || g.initialPlacementRound === 2 || v.adjacentEdgeIds.some((i) => g.edges[i].sea.length));
  return v.adjacentEdgeIds.some((i) => g.edges[i].road?.playerId === id ||
    (g.scenario !== 'voyage' && g.edges[i].ship?.playerId === id));
}
export function canLink(g, id, edge, kind, removed) {
  if (!edge || edge.blocked || edge.road || edge.ship || conquered(g,edge.land)) return false;
  if (g.vessels && (kind!=='road' || edge.fog?.length || expeditionLocked(g,id,edge.land))) return false;
  if (kind==='bridge') {
    if (g.scenario!=='rivers' || !edge.crossing || g.phase!=='action' || g.freeRoadsRemaining) return false;
    kind = 'road';
  } else if (edge.crossing) return false;
  if (kind === 'road' ? !edge.land.length : (!edge.sea.length && !edge.frame) || edge.sea.includes(g.pirate)) return false;
  if (g.settings?.routes === 'fleet' && !mainCoast(g,edge)) {
    if (kind !== 'ship') return false;
    const p = byId(g,id);
    return !!fleetRoute(g,p,edge,removed);
  }
  if (g.scenario === 'voyage' && kind === 'road' && edge.land.every((i) => g.hexes[i].type === 'fog')) return false;
  if (g.phase === 'initial_road') return edge.vertexIds.includes(g.startVertex) &&
    (g.scenario !== 'voyage' || kind === (g.initialPlacementRound === 1 ? 'ship' : 'road'));
  if (g.scenario === 'voyage' && kind === 'ship') return byId(g, id).shipsBuilt < 3 &&
    edge.vertexIds.some((i) => g.vertices[i].island === 0 && g.vertices[i].building?.playerId === id);
  return edge.vertexIds.some((i) => {
    const v = g.vertices[i];
    if (g.vessels && v.neutral) return false;
    if (v.building) return v.building.playerId === id;
    if (v.knight && v.knight.playerId !== id) return false;
    return v.adjacentEdgeIds.some((j) => j !== removed && g.edges[j][kind]?.playerId === id);
  });
}
export function openShip(g, id, edge) {
  if (g.scenario === 'voyage' || g.phase !== 'action' || g.pendingTradeOffer || g.freeRoadsRemaining ||
      g.currentPlayerId !== id || g.movedShip || edge?.ship?.playerId !== id ||
      g.newShips.includes(edge.id) || edge.sea.includes(g.pirate)) return false;
  if (g.settings?.routes === 'fleet') {
    const p = byId(g,id);
    if (p.line.includes(edge.id) && (p.line.at(-1) !== edge.id || !p.layers ||
        p.launch == null && (edge.ship.warship || edge.id === p.line[0]))) return false;
  }
  // An opponent can cut the scoring trail without opening a physical end.
  // Follow our ships through such a junction even when routeLength stops there.
  const owns = (i) => g.vertices[i].building?.playerId === id || g.vertices[i].village?.partners.includes(id);
  const links = (i) => g.vertices[i].adjacentEdgeIds.filter((j) =>
    j !== edge.id && g.edges[j].ship?.playerId === id).map((j) =>
    g.edges[j].vertexIds.find((v) => v !== i));
  if (edge.vertexIds.some((i) => !owns(i) && !links(i).length)) return true;

  // A loop without a building can open anywhere. With one building,
  // it can open only beside that building. Search around the other side
  // of the loop without passing through a friendly building.
  function walk(i, path, goal) {
    if (path.has(i)) return false;
    const next = new Set(path).add(i);
    return goal(i,next) || (!owns(i) && links(i).some((j) => walk(j,next,goal)));
  }
  const [a,b] = edge.vertexIds;
  if (!links(a).some((j) => walk(j,new Set([a]),(k) => k === b))) return false;
  // Even a circular link stays closed if it lies on a simple path between
  // two buildings outside the loop. Each end must reach a distinct building
  // without reusing a junction from the other end's path.
  return !walk(a,new Set([b]),(i,path) => {
    if (!owns(i)) return false;
    path.delete(b);
    return walk(b,path,owns);
  });
}

// A trail may visit a junction again but cannot reuse a segment. An opponent
// interrupts the trail. Changing transport requires a building of your own.
export function routeLength(g, id) {
  let best = 0;
  const used = new Set();
  function visit(i, previous, length=0) {
    best = Math.max(best, length);
    const v = g.vertices[i];
    if (previous && (v.building ?? v.knight) && (v.building ?? v.knight).playerId !== id) return;
    for (const j of v.adjacentEdgeIds) {
      const e = g.edges[j];
      if (used.has(j) || (e.road ?? e.ship)?.playerId !== id || (e.ship && g.scenario === 'voyage')) continue;
      const kind = e.road ? 'road' : 'ship';
      if (previous && previous !== kind && !v.building) continue;
      used.add(j);
      visit(e.vertexIds[0] === i ? e.vertexIds[1] : e.vertexIds[0], kind, length + (e.road && e.wagon ? 2 : 1));
      used.delete(j);
    }
  }
  for (const v of g.vertices) visit(v.id);
  return best;
}
export function awardRoutes(g) {
  if (g.vessels || g.scenario==='trade-wagons' || ['cloth','fleet'].includes(g.settings?.routes)) return;
  for (const p of g.players) p.route = routeLength(g, p.id);
  const length = Math.max(...g.players.map((p) => p.route));
  const leaders = g.players.filter((p) => p.route === length && length >= 5);
  const winner = leaders.length === 1 ? leaders[0] : leaders.find((p) => p.id === g.longestRoadPlayerId);
  g.longestRoadPlayerId = winner?.id ?? null;
  g.longestRoadLength = length;
  for (const p of g.players) p.hasLongestRoad = p === winner;
}

export function victims(g, id, target) {
  const owners = target === null ? [] : g.hexes[target].type === 'sea'
    ? g.edges.filter((e) => e.sea.includes(target)).map((e) => e.ship?.playerId)
    : g.vertices.filter((v) => v.adjacentHexIds.includes(target)).map((v) => v.building?.playerId);
  return g.players.filter((p) => p.id !== id && owners.includes(p.id) &&
    (g.scenario !== 'friendly' || visiblePoints(p) > 2));
}
export function canRaid(g, target) {
  if (g.settings?.routes === 'fleet') return false;
  if (g.settings?.routes === 'wonders' && (target === null || g.hexes[target]?.type === 'sea')) return false;
  if (g.settings?.routes === 'cloth' && (target === null || g.hexes[target]?.type === 'sea') &&
      !g.vertices.some((v) => v.village?.partners.includes(g.currentPlayerId))) return false;
  if (target === null) return (g.scenario === 'twin-isles' || g.scenario === 'voyage' || !!g.settings?.routes) &&
    g.pirate !== null;
  const tile = Number.isInteger(target) && g.hexes[target];
  if (!tile || tile.type === 'fog') return false;
  if (['tribe','cloth'].includes(g.settings?.routes) && tile.type !== 'sea' && !tile.numberToken) return false;
  if (g.scenario === 'voyage') return tile.type === 'sea' && target !== g.pirate;
  if (g.scenario !== 'friendly') return !tile.hasRobber && target !== g.pirate;
  // Only public points count, even on the host. A blocked desert can be
  // selected (or retained) only if there is nowhere else to go.
  const allowed = (h) => !h.hasRobber && !g.vertices.some((v) => v.building &&
    v.adjacentHexIds.includes(h.id) && visiblePoints(byId(g, v.building.playerId)) <= 2);
  return allowed(tile) || (tile.type === 'desert' && !g.hexes.some(allowed));
}

const yieldType = { forest: 'wood', hill: 'brick', field: 'wheat', mountain: 'ore', pasture: 'wool' };
const reject = (error) => ({ valid: false, error });
function record(g, id, text) {
  g.log.push({ timestamp: Date.now(), playerId: id, text });
}
function transfer(g, p, key, n) {
  g.bank[key] -= n;
  p.resources[key] += n;
}
function pay(g, p, cost) {
  for (const [key, n] of Object.entries(cost)) transfer(g, p, key, -n);
}
function advanceSetup(g) {
  g.startVertex = null;
  g.initialPlacementIndex += g.initialPlacementRound === 2 ? -1 : 1;
  if (g.initialPlacementIndex === g.turnOrder.length && g.initialPlacementRound === 1) {
    g.initialPlacementRound = 2;
    --g.initialPlacementIndex;
  }
  if (g.initialPlacementIndex < 0 && g.settings?.routes === 'cloth') {
    g.initialPlacementRound = 3;
    g.initialPlacementIndex = 0;
  }
  if (g.initialPlacementIndex < 0 || g.initialPlacementIndex === g.turnOrder.length) {
    g.phase = 'roll';
    g.status = 'playing';
    g.currentPlayerId = g.turnOrder[0];
  } else {
    g.phase = 'initial_settlement';
    g.currentPlayerId = g.turnOrder[g.initialPlacementIndex];
  }
}

// The paired action is a new turn for purchases, cards and ship movement.
// Keep the roller on the board so a handoff or reload can advance from it.
function endPair(g, p) {
  p.devCardPlayedThisTurn = false;
  p.devCardsBoughtThisTurn = [];
  g.movedShip = false;
  g.newShips = [];
  g.lastDiceRoll = null;
  const nextRoll = g.pairLead != null;
  const lead = g.turnOrder.indexOf(g.pairLead ?? p.id);
  g.pairLead = nextRoll ? null : p.id;
  g.settings.maritimeOnly = !nextRoll;
  g.currentPlayerId = g.turnOrder[(lead + (nextRoll ? 1 : 3)) % g.turnOrder.length];
  g.phase = nextRoll ? 'roll' : 'action';
  record(g, p.id, nextRoll ? 'finished the paired turn' : 'passed to the second player');
}
function goldPhase(g) {
  g.phase = g.gold.length && goods.some((k) => g.bank[k]) ? 'gold' : 'action';
  if (g.phase !== 'gold') g.gold = [];
}

// Each route reaches at most one new tile. Only revealed sides contribute
// to the road and shipping graphs. The host draws a disc only for production.
function discover(g,p,edge) {
  if (g.settings?.routes !== 'fog') return;
  const index = edge.vertexIds.flatMap((i) => g.vertices[i].adjacentHexIds)
    .find((i) => g.hexes[i].type === 'fog');
  if (index == null) return;
  const h = g.hexes[index];
  h.type = g.private.fog.tiles.pop();
  const sea = h.type === 'sea';
  if (!sea) h.island = 0;
  for (const side of g.edges) {
    if (!side.fog?.includes(index)) continue;
    side.fog = side.fog.filter((i) => i !== index);
    if (!side.fog.length) delete side.fog;
    side[sea ? 'sea' : 'land'].push(index);
    if (!sea) {
      if (side.land.length === 1 && !side.sea.length && !side.fog) side.frame = true;
      for (const i of side.vertexIds) g.vertices[i].island ??= 0;
    }
  }
  const resource = yieldType[h.type];
  let label = h.type;
  if (resource || h.type === 'gold') {
    h.numberToken = g.private.fog.numbers.pop();
    if (h.type === 'gold') {
      g.gold.push(p.id);
      goldPhase(g);
    } else if (g.bank[resource]) {
      transfer(g,p,resource,1);
      label += ' · +1 ' + resource;
    }
  }
  g.discovery = {index,label};
  record(g,p.id,'discovered ' + label);
}
// Face-down coastal cards come out of the host deck at setup. The board
// contains only the public marker until the winning ship reaches that edge.
export function prepareTribe(g,deck) {
  g.private.coastalCards = {};
  for (const e of g.edges) if (e.reward === 'card') g.private.coastalCards[e.id] = deck.pop();
  g.devCardDeckCount = deck.length;
  for (const p of g.players) Object.assign(p,{seaPoints:0,heldPorts:[]});
}
export function prepareWorld(g,shuffle) {
  const ports = goods.concat(Array(5).fill('generic'));
  if (g.players.length > 4) ports.push('wool');
  g.private.portStack = shuffle(g.private,ports);
  g.phase = 'place_port';
  g.portDraw = g.private.portStack.pop();
  for (const p of g.players) p.islandValue = 1;
}
export function portSites(g,id) {
  return g.edges.filter((e) => e.land.length === 1 && !e.port &&
    e.vertexIds.every((i) => !g.vertices[i].harbor) &&
    (g.settings?.routes === 'world' || e.vertexIds.some((i) => g.vertices[i].building?.playerId === id)));
}
function offerPort(g,p) {
  if (p.heldPorts?.length && portSites(g,p.id).length) g.phase = 'place_port';
}
function claimCoast(g,p,edge) {
  const reward = edge.reward;
  if (!reward || g.settings?.routes !== 'tribe') return;
  delete edge.reward;
  if (reward === 'point') {
    ++p.seaPoints;
    record(g,p.id,'collected 1 point');
  } else if (reward === 'card') {
    p.devCardsBoughtThisTurn.push(p.devCards.length);
    p.devCards.push(g.private.coastalCards[edge.id]);
    delete g.private.coastalCards[edge.id];
    record(g,p.id,'collected a development card');
  } else {
    p.heldPorts.push(reward);
    offerPort(g,p);
    record(g,p.id,'collected a ' + (reward === 'generic' ? '3:1' : reward) + ' port');
  }
}

function visitVillages(g,p,edge) {
  if (g.settings?.routes !== 'cloth') return;
  for (const i of edge.vertexIds) {
    const village = g.vertices[i].village;
    if (!village || village.partners.includes(p.id)) continue;
    // Every accepted ship extends an existing line or starts at a building.
    // A later interruption can never reopen the route to this village.
    village.partners.push(p.id);
    if (village.left) {
      --village.left;
      ++p.fabric;
      record(g,p.id,'opened village trade and received cloth');
    } else record(g,p.id,'reached an empty village');
  }
}
function produceCloth(g,total) {
  for (const {village} of g.vertices) {
    if (!village?.left || village.number !== total) continue;
    // A village with stock at the start of this payout may use the reserve
    // for shortages. Later rolls of an empty village cannot use it.
    const start = g.turnOrder.indexOf(g.currentPlayerId);
    for (let k=0; k<g.turnOrder.length; ++k) {
      const id = g.turnOrder[(start+k)%g.turnOrder.length];
      if (!village.partners.includes(id)) continue;
      if (village.left) --village.left;
      else if (g.clothSupply) --g.clothSupply;
      else break;
      ++byId(g,id).fabric;
      record(g,id,'received cloth from village ' + total);
    }
  }
}
export function clothEnd(g) {
  return g.settings?.routes === 'cloth' && g.vertices.filter((v) => v.village?.left === 0).length >= 5;
}
function finishCloth(g) {
  const highest = Math.max(...g.players.map(score));
  const leaders = g.players.filter((p) => score(p) === highest);
  const most = Math.max(...leaders.map((p) => p.fabric));
  g.winnerIds = leaders.filter((p) => p.fabric === most).map((p) => p.id);
  g.winnerId = g.winnerIds[0];
  g.status = 'finished';
  record(g,g.currentPlayerId,'ended the game with five or more empty villages');
}
// Search the two sea legs independently. Preserve all equally short choices,
// then require a move to extend a single prefix, even after a lost battle.
const mainCoast = (g,e) => e.land.some((i) => g.hexes[i].island === 0);
function fleetLeg(g,start,goal,stations,owner) {
  const paths = new Map([[start,[[]]]]);
  for (const [i,prefixes] of paths) {
    if (i === goal) return prefixes;
    for (const j of g.vertices[i].adjacentEdgeIds) {
      const e = g.edges[j];
      if (!e.sea.length && !e.frame) continue;
      if (owner == null ? mainCoast(g,e) : e.road || e.ship && e.ship.playerId !== owner) continue;
      const to = e.vertexIds.find((k) => k !== i);
      if (to !== goal && stations.has(to)) continue;
      if (!paths.has(to)) paths.set(to,[]);
      const next = paths.get(to);
      if (!next.length || next[0].length === prefixes[0].length + 1)
        for (const path of prefixes) next.push([...path,j]);
    }
  }
  return [];
}

// CN3083 pp. 16–17. A coastal route can remain on the mainland while
// a different building launches the western line. Once it leaves shore,
// only its next edge is legal. Old saves have no launch vertex.
function fleetRoute(g,p,edge,removed) {
  const line = p.line.at(-1) === removed && removed != null ? p.line.slice(0,-1) : p.line;
  const initial = g.phase === 'initial_road';
  if (!initial && p.courses.some((path) => path[line.length] === edge.id && line.every((j,i) => path[i] === j)))
    return {line:[...line,edge.id]};
  if (p.launch == null || !p.layers || mainCoast(g,edge) || line.some((i) => !mainCoast(g,g.edges[i]))) return;
  if (!edge.vertexIds.some((i) => {
    const v = g.vertices[i];
    return v.island === 0 && (v.building?.playerId === p.id || v.adjacentEdgeIds.some((j) =>
      j!==edge.id && j!==removed && g.edges[j].ship?.playerId === p.id));
  })) return;
  const reserved = new Set(g.players.flatMap((q) => [q.beach,q.fort]));
  for (const v of g.vertices) if (v.building) reserved.add(v.id);
  const last = fleetLeg(g,p.beach,p.fort,reserved);
  for (const v of g.vertices) {
    if (v.island !== 0 || v.building?.playerId !== p.id || initial && g.startVertex !== v.id) continue;
    const first = fleetLeg(g,v.id,p.beach,reserved,p.id);
    for (const path of first) {
      const index = path.indexOf(edge.id);
      if (index < 0 || initial && index !== 0) continue;
      const prefix = path.slice(0,index);
      if (prefix.some((i) => i === removed || g.edges[i].ship?.playerId !== p.id || !mainCoast(g,g.edges[i]))) continue;
      const courses = first.filter((a) => a[index]===edge.id && prefix.every((j,i) => a[i]===j))
        .flatMap((a) => last.map((b) => [...a,...b])).filter((a) => new Set(a).size === a.length);
      if (courses.length) return {launch:v.id,line:[...prefix,edge.id],courses,beachDistance:path.length};
    }
  }
}
export function prepareFleet(g,deck) {
  const stations = g.vertices.filter((v) => v.station);
  const reserved = new Set(stations.filter((v) => g.players[v.station.index])
    .flatMap((v) => [v.id,v.station.beach,v.station.fort]));
  for (const v of stations) {
    const {index,ship,beach,fort} = v.station;
    const p = g.players[index];
    if (!p) continue;
    const start = g.edges[ship].vertexIds.find((i) => i !== v.id);
    const first = fleetLeg(g,start,beach,reserved);
    const last = fleetLeg(g,beach,fort,reserved);
    const courses = first.flatMap((a) => last.map((b) => [ship,...a,...b]));
    Object.assign(p,{beach,fort,courses,line:[ship],launch:v.id,beachDistance:first[0].length+1,layers:3,
      settlementsBuilt:1,shipsBuilt:1});
    v.building = {type:'settlement',playerId:p.id};
    g.edges[ship].ship = {playerId:p.id};
  }
  g.patrol = g.hexes.filter((h) => h.patrol != null).sort((a,b) => a.patrol-b.patrol).map((h) => h.id);
  for (let i=deck.length-1;i>=0;i--) if (deck[i] === 'victory_point') {
    if (g.players.length === 3) deck.splice(i,1);
    else if (g.players.length === 4) deck[i] = 'knight';
  }
  g.devCardDeckCount = deck.length;
}
export const navy = (g,p) => g.edges.filter((e) => e.ship?.playerId === p.id && e.ship.warship).length;
export const assault = (g,p) => p.line.filter((i) => g.edges[i].ship.warship).length;
export const atFort = (p) => p.layers > 0 && p.line.length === p.courses[0].length;
function deployShip(g,p,edge) {
  if (g.settings?.routes !== 'fleet') return;
  const route = fleetRoute(g,p,edge);
  if (route) Object.assign(p,route);
}
function randomCard(g,p,random) {
  const hand = goods.flatMap((k) => Array(p.resources[k]).fill(k));
  return hand.length ? hand[random(g.private,hand.length)] : null;
}
function sailPatrol(g,id,strength,random) {
  const next = (g.hexes[g.pirate].patrol + strength) % g.patrol.length;
  g.pirate = g.patrol[next];
  g.defenders = [];
  record(g,id,'fleet advanced ' + strength);
  if (g.hexes[g.pirate].safe) return;
  const seats = new Set(g.vertices.filter((v) => v.building && v.adjacentHexIds.includes(g.pirate))
    .map((v) => v.building.playerId));
  const start = g.turnOrder.indexOf(id);
  for (let i=0;i<g.players.length;i++) {
    const p = byId(g,g.turnOrder[(start+i)%g.players.length]);
    if (!seats.has(p.id)) continue;
    const force = navy(g,p);
    if (force > strength) g.defenders.push(p.id);
    if (force < strength) {
      let lost = 0;
      while (lost < 1 + p.citiesBuilt) {
        const key = randomCard(g,p,random);
        if (!key) break;
        transfer(g,p,key,-1);
        ++lost;
      }
      record(g,p.id,'lost ' + lost + ' to the fleet');
    }
  }
}
function battle(g,p,random) {
  const strength = random(g.private,6)+1;
  const margin = assault(g,p)-strength;
  let result;
  if (margin > 0) {
    --p.layers;
    result = p.layers + ' defenses left';
    if (!p.layers) {
      g.vertices[p.fort].building = {type:'settlement',playerId:p.id};
      ++p.settlementsBuilt;
      if (g.players.every((q) => !q.layers)) g.pirate = null;
      result = 'settlement recovered';
    }
  } else {
    const lost = margin ? 2 : 1;
    for (let i=0;i<lost;i++) {
      g.edges[p.line.pop()].ship = null;
      --p.shipsBuilt;
    }
    result = 'lost ' + lost + (lost === 1 ? ' ship' : ' ships');
  }
  record(g,p.id,'attacked fortress · rolled ' + strength + ' · ' + result);
}

// Keep public gold separate from the resource hand, including during a
// pending trade. The robber, discards, production and Monopoly see cards only.
function wealth(g) {
  const coins = g.players.map((p) => p.coins);
  const low = Math.min(...coins), high = Math.max(...coins);
  const leader = coins.filter((n) => n===high).length===1;
  for (const p of g.players) p.wealthPoints = p.coins===low ? -2 : leader && p.coins===high ? 1 : 0;
}
function riverIncome(g,p,amount) {
  p.coins += amount;
  wealth(g);
  record(g,p.id,'earned '+amount+' gold');
}
export function bridgeSites(g,p) {
  if (g.scenario!=='rivers' || p.bridgesBuilt>=3 || !canPay(p,costs.bridge) || g.pendingTradeOffer ||
      g.currentPlayerId!==p.id) return [];
  return g.edges.filter((e) => canLink(g,p.id,e,'bridge'));
}
function funds(p,k) {
  return k==='gold' ? p.coins : p.resources[k];
}
function covers(p,items) {
  return Object.entries(items).every(([k,n]) => n<=funds(p,k));
}
export function riverTerms(g,p,{offer,request},rates) {
  const valid = (items) => items && typeof items==='object' && !Array.isArray(items) &&
    Object.keys(items).length>0 && Object.entries(items).every(([k,n]) =>
      (goods.includes(k) || k==='gold') && Number.isSafeInteger(n) && n>0);
  if (g.phase!=='action' || g.currentPlayerId!==p.id || g.freeRoadsRemaining || g.pendingTradeOffer ||
      !valid(offer) || !valid(request) || !covers(p,offer) || Object.keys(offer).some((k) => k in request)) return {};
  const bank = (offer.gold ?? 0)/2+g.goldBuys<=2 && Object.entries(offer).every(([k,n]) => n%rates[k]===0) &&
    Object.entries(request).every(([k,n]) => k==='gold' || n<=g.bank[k]) &&
    Object.entries(offer).reduce((sum,[k,n]) => sum+n/rates[k],0)===Object.values(request).reduce((a,b) => a+b,0);
  return {bank,players:g.pairLead==null && !g.settings.maritimeOnly};
}
function riverTrade(g,p,a,rates) {
  const change = (player,key,n) => {
    if (key==='gold') player.coins += n;
    else player.resources[key] += n;
  };
  const exchange = (from,to,items) => {
    for (const [k,n] of Object.entries(items)) {
      if (from) change(from,k,-n);
      else if (k!=='gold') g.bank[k]-=n;
      if (to) change(to,k,n);
      else if (k!=='gold') g.bank[k]+=n;
    }
  };
  const pending = g.pendingTradeOffer;
  if (pending) {
    if (a.offerId!==pending.id) return false;
    const giver = byId(g,pending.fromPlayerId);
    if (a.type==='CANCEL_TRADE' && p===giver) {
      g.pendingTradeOffer = null;
      record(g,p.id,'withdrew the offer');
    } else if (a.type==='REJECT_TRADE' && p!==giver) {
      pending.rejectedByPlayerIds.push(p.id);
      if (pending.rejectedByPlayerIds.length===g.players.length-1) g.pendingTradeOffer = null;
      record(g,p.id,'declined the offer');
    } else if (a.type==='ACCEPT_TRADE' && p!==giver && covers(p,pending.request) && covers(giver,pending.offer)) {
      exchange(giver,p,pending.offer);
      exchange(p,giver,pending.request);
      g.pendingTradeOffer = null;
      record(g,p.id,'accepted the offer');
    } else return false;
  } else {
    if (a.type!=='OFFER_TRADE' && a.type!=='BANK_TRADE') return false;
    const allowed = riverTerms(g,p,a,{...rates(p.id,g.vertices),gold:2});
    if (a.type==='BANK_TRADE' && allowed.bank) {
      exchange(p,null,a.offer);
      exchange(null,p,a.request);
      g.goldBuys += (a.offer.gold ?? 0)/2;
      record(g,p.id,'traded with the bank');
    } else if (a.type==='OFFER_TRADE' && allowed.players) {
      g.tradeNumber = (g.tradeNumber ?? 0)+1;
      g.pendingTradeOffer = {id:'river_'+g.tradeNumber,fromPlayerId:p.id,offer:{...a.offer},
        request:{...a.request},rejectedByPlayerIds:[]};
      record(g,p.id,'proposed a trade');
    } else return false;
  }
  if (g.scenario==='rivers') wealth(g);
  return true;
}

// A wagon points away from the watering hole. Only an unused start or a
// tip without an outgoing wagon can extend. Roads and buildings can coexist
// with a train. Meeting a second train never creates a second outgoing leg.
export function wagonSites(g) {
  if (!g.wagons) return [];
  const sites = new Map();
  for (const v of g.vertices) {
    const sides = v.adjacentEdgeIds.map((j) => g.edges[j]);
    if (sides.some((e) => e.wagon?.from===v.id)) continue;
    const tip = sides.some((e) => e.wagon?.to===v.id);
    for (const e of sides) if (!e.wagon && (tip || e.id===v.spoke) && !sites.has(e.id))
      sites.set(e.id,{edgeId:e.id,from:v.id,to:e.vertexIds.find((j) => j!==v.id)});
  }
  return [...sites.values()];
}
function trainScore(g) {
  for (const p of g.players) p.trainPoints = 0;
  for (const v of g.vertices) if (v.building && v.adjacentEdgeIds.filter((i) => g.edges[i].wagon).length>=2)
    ++byId(g,v.building.playerId).trainPoints;
}
function openCouncil(g) {
  const start = g.turnOrder.indexOf(g.currentPlayerId);
  g.council = {queue:[...g.turnOrder.slice(start),...g.turnOrder.slice(0,start)],bids:[]};
  g.wagonPending = false;
  g.phase = 'train_bid';
}
function chooseWagon(g,id) {
  g.council.queue = [id];
  g.phase = 'train_place';
}
function placeWagon(g,site) {
  g.edges[site.edgeId].wagon = {from:site.from,to:site.to};
  --g.wagons;
  for (const bid of g.council.bids) {
    g.bank.wheat += bid.wheat;
    g.bank.wool += bid.wool;
  }
  delete g.council;
  g.phase = 'action';
  trainScore(g);
  awardRoutes(g);
  record(g,g.currentPlayerId,'added a wagon · ' + g.wagons + ' left');
}
function trainDecision(g,p,a) {
  const {queue,bids} = g.council;
  if (g.phase==='train_bid') {
    const {wool,wheat} = a;
    if (a.type!=='TRAIN_BID' || ![wheat,wool].every((n) => Number.isInteger(n) && n>=0) ||
        !canPay(p,{wool,wheat})) return false;
    p.resources.wool -= wool;
    p.resources.wheat -= wheat;
    bids.push({id:p.id,wool,wheat,votes:wool+wheat});
    record(g,p.id,wool+wheat ? 'bid '+wool+' wool and '+wheat+' wheat' : 'passed on the wagon');
    queue.shift();
    if (queue.length) return true;
    const total = bids.reduce((n,b) => n+b.votes,0);
    const majority = bids.find((b) => 2*b.votes>total);
    if (majority || !total) chooseWagon(g,majority?.id ?? g.currentPlayerId);
    else {
      g.phase = 'train_vote';
      g.council.queue = bids.filter((b) => b.votes>0).map((b) => b.id);
    }
    return true;
  }
  const sites = wagonSites(g);
  const site = sites.find((s) => s.edgeId===a.edgeId);
  if (!site) return false;
  if (g.phase==='train_place' && a.type==='TRAIN_PLACE') {
    placeWagon(g,site);
    return true;
  }
  if (g.phase!=='train_vote' || a.type!=='TRAIN_VOTE') return false;
  bids.find((b) => b.id===p.id).edgeId = site.edgeId;
  queue.shift();
  if (queue.length) return true;
  const totals = sites.map((s) => bids.reduce((sum,b) => sum + (b.edgeId===s.edgeId ? b.votes : 0),0));
  const top = Math.max(...totals);
  if (totals.filter((n) => n===top).length===1) placeWagon(g,sites[totals.indexOf(top)]);
  else {
    const high = Math.max(...bids.map((b) => b.votes));
    const leaders = bids.filter((b) => b.votes===high);
    chooseWagon(g,leaders.length===1 ? leaders[0].id : g.currentPlayerId);
  }
  return true;
}

export const fishPrices = {remove:2,steal:3,take:4,road:5,card:7};
export function prepareFishing(g) {
  const big = g.players.length>4;
  g.settings.paired = big;
  g.private.bag = [0,...(big ? [15,15,13] : [11,10,8]).flatMap((n,i) => Array(n).fill(i+1))];
  g.fishDiscard = [];
  g.boot = null;
  g.haul = [];
  for (const p of g.players) p.fish = [];
}
function drawFish(g,p,random) {
  if (!g.private.bag.length) {
    g.private.bag = g.fishDiscard;
    g.fishDiscard = [];
  }
  if (!g.private.bag.length) return;
  const [value] = g.private.bag.splice(random(g.private,g.private.bag.length),1);
  if (!value) {
    g.boot = p.id;
    record(g,p.id,'drew the old boot');
  } else p.fish.push(value);
}
function collectFish(g,random) {
  while (g.haul.length) {
    const claim = g.haul[0], p = byId(g,claim.id);
    if (!claim.count) { g.haul.shift(); continue; }
    if (p.fish.length===7) {
      g.phase = 'fish_choice';
      return;
    }
    drawFish(g,p,random);
    --claim.count;
  }
  g.phase = 'action';
}
function fishProduction(g,total,random) {
  const start = g.turnOrder.indexOf(g.currentPlayerId);
  for (let i=0;i<g.turnOrder.length;i++) {
    const id = g.turnOrder[(start+i)%g.turnOrder.length];
    let count = 0;
    for (const v of g.vertices) {
      if (v.building?.playerId!==id) continue;
      const lakes = v.adjacentHexIds.filter((j) => !g.hexes[j].hasRobber && g.hexes[j].lake?.includes(total));
      count += (Number(v.ground===total)+lakes.length)*(v.building.type==='city' ? 2 : 1);
    }
    if (count) g.haul.push({id,count});
  }
  collectFish(g,random);
}
export function bootTargets(g,p) {
  return g.boot===p.id ? g.players.filter((q) => q!==p && visiblePoints(q)>=visiblePoints(p)) : [];
}
export function fishAction(g,p,key) {
  // CN3089 p. 10 allows spending on your turn. Keep the original action
  // window for saved custom games, and never interrupt a pending choice.
  const beforeRoll = g.settings.tradersEdition===2025 && g.phase==='roll';
  if (g.scenario!=='fishing' || !(beforeRoll || g.phase==='action') || g.pendingTradeOffer || g.freeRoadsRemaining ||
      g.currentPlayerId!==p.id || !Object.hasOwn(fishPrices,key) ||
      p.fish.reduce((n,x) => n+x,0)<fishPrices[key]) return false;
  if (key==='remove') return g.hexes.some((h) => h.hasRobber);
  if (key==='steal') return g.players.some((q) => q!==p &&
    (q.hiddenResourceCount ?? Object.values(q.resources).reduce((n,x) => n+x,0))>0);
  if (key==='take') return goods.some((k) => g.bank[k]);
  if (key==='road') return p.roadsBuilt<15 && g.edges.some((e) => canLink(g,p.id,e,'road'));
  return g.devCardDeckCount>0;
}
// Choose a low-waste payment for one tap. A player can change the selection
// to make space for a future draw. The host validates the actual indices.
export function fishPayment(hand,price) {
  let best = [], least = Infinity;
  for (let mask=1;mask < (1<<hand.length);mask++) {
    const picks = hand.map((_,i) => i).filter((i) => mask & (1<<i));
    const sum = picks.reduce((n,i) => n+hand[i],0);
    if (sum>=price && (sum<least || sum===least && picks.length<best.length)) {
      best = picks;
      least = sum;
    }
  }
  return best;
}
function spendFish(g,p,action,deck,random) {
  const {key,picks,resource,targetId,edgeId} = action;
  if (typeof key!=='string' || !fishAction(g,p,key) || !Array.isArray(picks) ||
      picks.length>p.fish.length || new Set(picks).size!==picks.length ||
      !picks.every((i) => Number.isInteger(i) && i>=0 && i<p.fish.length)) return false;
  const spent = picks.map((i) => p.fish[i]);
  if (spent.reduce((n,x) => n+x,0)<fishPrices[key]) return false;
  if (key==='remove') {
    for (const h of g.hexes) h.hasRobber = false;
  } else if (key==='steal') {
    const q = byId(g,targetId);
    if (!q || q===p) return false;
    const k = randomCard(g,q,random);
    if (!k) return false;
    --q.resources[k];
    ++p.resources[k];
  } else if (key==='take') {
    if (!goods.includes(resource) || !g.bank[resource]) return false;
    transfer(g,p,resource,1);
  } else if (key==='road') {
    if (!Number.isInteger(edgeId) || !canLink(g,p.id,g.edges[edgeId],'road')) return false;
    g.edges[edgeId].road = {playerId:p.id};
    ++p.roadsBuilt;
    awardRoutes(g);
  } else {
    if (!deck?.length) return false;
    p.devCardsBoughtThisTurn.push(p.devCards.length);
    p.devCards.push(deck.pop());
    g.devCardDeckCount = deck.length;
  }
  p.fish = p.fish.filter((_,i) => !picks.includes(i));
  g.fishDiscard.push(...spent);
  record(g,p.id,'spent fish to ' + ({remove:'send the robber away',steal:'steal a card',take:'take a resource',
    road:'build a road',card:'buy a card'})[key]);
  return true;
}

function roll(g, id, base, random, chosen) {
  if (g.scenario==='trade-wagons') chosen = base.cargo.production(g,random);
  const [a,b] = chosen ?? [random(g.private, 6) + 1, random(g.private, 6) + 1];
  g.lastDiceRoll = [a, b];
  record(g, id, 'rolled a ' + (a + b));
  if (defenseGame(g)) return base.watch.event(g,a,b,random,hasWon);
  if (g.settings?.routes === 'fleet' && g.pirate !== null) {
    sailPatrol(g,id,Math.min(a,b),random);
    if (g.defenders.length && goods.some((k) => g.bank[k])) {
      g.phase = 'fleet_choice';
      return;
    }
    g.defenders = [];
  }
  afterPatrol(g,id,base,random);
}
function afterPatrol(g,id,base,random) {
  const [a,b] = g.lastDiceRoll;
  if (a + b === 7) {
    g.pendingDiscarders = g.turnOrder.filter((seat) =>
      Object.values(byId(g, seat).resources).reduce((n, x) => n + x, 0) > 7);
    g.phase = g.pendingDiscarders.length ? 'discard' : 'move_robber';
    return;
  }
  // Classic handles shortages and produces the existing dice animation's receipts.
  // Gold is chosen from the remaining bank, clockwise from the roller.
  const tiles = g.hexes;
  g.hexes = tiles.filter((h) => h.type !== 'gold');
  if (g.vessels) g.hexes = g.hexes.map((h) => h.numbers?.includes(a+b) ? {...h,numberToken:a+b} : h);
  if (g.scenario==='barbarian-attack') g.hexes = g.hexes.filter((h) => h.raiders!==3);
  if (g.scenario==='rivers' && a+b===2)
    g.hexes = g.hexes.map((h) => h.dual ? {...h,numberToken:2} : h);
  const hand = (p) => goods.reduce((n,k) => n+p.resources[k],0);
  const before = g.vessels && g.players.map(hand);
  base.distribute(a + b, g);
  g.hexes = tiles;
  if (g.vessels) {
    g.players.forEach((p,i) => { if (hand(p)===before[i]) ++p.coins; });
    for (const v of g.vertices) if (v.building) {
      for (const i of v.adjacentHexIds) if (tiles[i].type==='gold' && tiles[i].numberToken===a+b)
        byId(g,v.building.playerId).coins+=2;
    }
    g.phase = 'action';
    return;
  }
  if (g.settings?.routes === 'cloth') produceCloth(g,a+b);
  for (let i = 0; i < g.turnOrder.length; i++) {
    const seat = g.turnOrder[(g.turnOrder.indexOf(id) + i) % g.turnOrder.length];
    for (const v of g.vertices) {
      if (v.building?.playerId !== seat) continue;
      for (const index of v.adjacentHexIds) {
        const h = tiles[index];
        if (h.type !== 'gold' || h.hasRobber || h.numberToken !== a + b) continue;
        g.gold.push(seat);
        if (v.building.type === 'city') g.gold.push(seat);
      }
    }
  }
  goldPhase(g);
  if (g.scenario==='fishing') fishProduction(g,a+b,random);
}
function raid(g, p, action, random) {
  const { hexId, stealFromPlayerId, type } = action;
  if (!canRaid(g, hexId)) return reject('Pick another tile.');
  const eligible = victims(g, p.id, hexId);
  const victim = eligible.find((v) => v.id === stealFromPlayerId);
  if (eligible.length ? !victim : stealFromPlayerId != null) return reject('Choose an adjacent rival.');
  const canTakeCloth = g.settings?.routes === 'cloth' && g.hexes[hexId]?.type === 'sea' && victim?.fabric > 0;
  if (action.stealCloth && !canTakeCloth) return reject('Choose a rival ship with cloth.');
  if (type === 'PLAY_KNIGHT') {
    const i = p.devCards.findIndex((c, i) => c === 'knight' && !p.devCardsBoughtThisTurn.includes(i));
    if (i < 0 || p.devCardPlayedThisTurn) return reject('No knight available.');
    p.devCards.splice(i, 1);
    p.devCardsBoughtThisTurn = p.devCardsBoughtThisTurn.map((j) => j > i ? j - 1 : j);
    p.devCardPlayedThisTurn = true;
    if (++p.knightsPlayed >= 3 && p.knightsPlayed > g.largestArmyCount) {
      g.largestArmyCount = p.knightsPlayed;
      g.largestArmyPlayerId = p.id;
      for (const other of g.players) other.hasLargestArmy = other === p;
    }
  } else g.phase = 'action';
  const pirate = hexId === null || g.hexes[hexId].type === 'sea';
  if (pirate) g.pirate = hexId;
  else for (const h of g.hexes) h.hasRobber = h.id === hexId;
  record(g, p.id, (type === 'PLAY_KNIGHT' ? 'played a knight and ' : '') +
    (pirate ? 'moved the pirate' : 'moved the robber'));
  if (victim) {
    const hand = Object.keys(g.bank).flatMap((k) => Array(victim.resources[k]).fill(k));
    if (canTakeCloth && (action.stealCloth || !hand.length)) {
      --victim.fabric;
      ++p.fabric;
      record(g,p.id,'took cloth from a rival ship');
    } else if (hand.length) {
      const k = hand[random(g.private, hand.length)];
      --victim.resources[k];
      ++p.resources[k];
      record(g, p.id, 'stole a card');
    }
  }
}

// A claim is independent of the first payment. Once a player has claimed a
// wonder, losing the original route or qualifying points cannot revoke it.
export const wonders = {
  bridge: {name:'Great Bridge',requires:'Build at B',cost:{wood:3,wool:1,wheat:1}},
  wall: {name:'Great Wall',requires:'Build at W',cost:{brick:3,wood:1,wheat:1}},
  theater: {name:'Grand Theater',requires:'Two cities',cost:{brick:1,wood:1,wool:3}},
  castle: {name:'Grand Castle',requires:'A city and 6 points',cost:{brick:1,wheat:1,ore:3}},
  monument: {name:'Grand Monument',requires:'A port city and a route of 5+',cost:{wheat:3,ore:2}},
  lighthouse: {name:'Lighthouse',requires:'Build at L',cost:{wood:3,wool:1,wheat:1},extended:true},
  library: {name:'Great Library',requires:'Two cities',cost:{brick:1,wood:1,wool:3},extended:true},
};
export function canClaim(g,p,key) {
  if (g.settings?.routes !== 'wonders' || p.wonder || !Object.hasOwn(wonders,key) ||
      (wonders[key].extended && g.players.length < 5) || g.players.some((q) => q.wonder === key)) return false;
  if (key === 'castle') return p.citiesBuilt > 0 && score(p) >= 6;
  if (key === 'theater' || key === 'library') return p.citiesBuilt >= 2;
  if (key === 'monument') return g.vertices.some((v) =>
    v.harbor && v.building?.type === 'city' && v.building.playerId === p.id) && routeLength(g,p.id) >= 5;
  return g.vertices.some((v) => v.wonderSite === key && v.building?.playerId === p.id);
}
function hasWon(g,p) {
  const enough = score(p) >= g.settings.victoryPoints + Number(g.boot===p.id);
  if (g.settings?.routes === 'fleet') return !p.layers && enough;
  if (g.settings?.routes === 'wonders')
    return p.wonderLevel === 4 || (enough && p.wonderLevel > 0 &&
      g.players.every((q) => q === p || q.wonderLevel < p.wonderLevel));
  return enough;
}

export function scenarioPlay(base, random, action, id, state, deck) {
  if (typeof action?.type !== 'string') return reject('Unknown action.');
  const { type, vertexId, edgeId, from } = action;
  const setup = state.status === 'initial_placement', phase = state.phase;
  const reply = type === 'ACCEPT_TRADE' || type === 'REJECT_TRADE';
  if ((!setup && state.status !== 'playing') || !byId(state, id)) return reject('No active seat.');
  const explorer = state.vessels ? base.explorer : null;
  if (state.vessels && (!explorer || !['PLACE_INITIAL_SETTLEMENT','BUILD_ROAD','BUILD_SETTLEMENT','EXPLORE',
    'ROLL_DICE','DISCARD_CARDS','END_TURN','BANK_TRADE','OFFER_TRADE','ACCEPT_TRADE','REJECT_TRADE','CANCEL_TRADE'].includes(type)))
    return reject('Choose an expedition action.');
  if (setup && !(explorer && phase==='initial_ship' && type==='EXPLORE') && !(phase === 'place_port' && type === 'PLACE_PORT') && !(phase === 'gold' && type === 'TAKE_GOLD') &&
      !['PLACE_INITIAL_SETTLEMENT','BUILD_ROAD','BUILD_SHIP'].includes(type))
    return reject('Finish placing the starting pieces.');
  const fleet = state.settings?.routes === 'fleet';
  const coast = state.scenario==='barbarian-attack' ? base.coast : null;
  const cargo = state.scenario==='trade-wagons' ? base.cargo : null;
  if (cargo) {
    if (type.startsWith('PLAY_')) return reject('Choose a wagon scenario card.');
    if (phase.startsWith('wagon_') || phase==='move_robber') {
      const done = type==='END_TURN' && ['wagon_move','wagon_stop'].includes(phase);
      if (!done && type!=='WAGON') return reject('Finish the wagon decision first.');
    }
  }
  if (phase==='coast_card' && type!=='COAST_PICK') return reject('Finish playing the card first.');
  if (phase==='march_guards' && !['MARCH_GUARD','END_TURN'].includes(type)) return reject('Finish moving knights first.');
  if (state.council && !['TRAIN_BID','TRAIN_VOTE','TRAIN_PLACE'].includes(type)) return reject('Resolve the wagon first.');
  if (phase === 'fish_choice' && type !== 'FISH_SWAP') return reject('Keep or replace a token.');
  if (state.scenario==='fishing' && type==='OFFER_TRADE' &&
      [action.offer,action.request].some((o) => Object.keys(o ?? {}).some((k) => !goods.includes(k))))
    return reject('Only resources can be traded.');
  if (phase === 'fleet_choice' && type !== 'FLEET_REWARD') return reject('Choose the fleet reward first.');
  if ((fleet || coast) && phase === 'move_robber' && type !== 'FLEET_STEAL') return reject('Resolve the seven first.');
  if (phase === 'raid_choice' && type !== 'WATCH') return reject('Resolve the raid first.');
  if (phase === 'progress_choice' && type !== 'WATCH') return reject('Resolve the progress card first.');
  if (phase === 'retreat' && (type !== 'WATCH' || action.kind !== 'retreat'))
    return reject('Relocate the displaced knight first.');
  if (state.pairLead != null && type === 'OFFER_TRADE') return reject('Bank trades only for the second player.');
  if (state.pendingTradeOffer) {
    if (!reply && type !== 'CANCEL_TRADE') return reject('Finish the trade first.');
    if (reply && state.pendingTradeOffer.rejectedByPlayerIds.includes(id)) return reject('Already declined.');
  }
  if (id !== actor(state) && !(reply && state.settings.gameMode === 'online')) return reject('Wait for your turn.');
  if (phase === 'place_port' && type !== 'PLACE_PORT') return reject('Place a port first.');
  if (state.freeRoadsRemaining && phase !== 'gold' && phase !== 'place_port' &&
      !['BUILD_ROAD', 'BUILD_SHIP', 'SKIP_ROUTES'].includes(type))
    return reject('Finish your free routes first.');
  if (phase === 'gold' && type !== 'TAKE_GOLD' && type !== 'PASS_SCIENCE') return reject('Choose a resource first.');
  const build = phase === 'action' || phase === 'special_building';
  const invalid = () => reject('That move is unavailable.');
  let g = structuredClone(state);
  delete g.discovery;
  const p = byId(g, id), e = Number.isInteger(edgeId) && g.edges[edgeId], v = Number.isInteger(vertexId) && g.vertices[vertexId];
  g.lastDistribution = null;
  let newDeck = deck;
  switch (type) {
    case 'EXPLORE':
      if (!explorer || !(setup ? phase==='initial_ship' && action.kind==='launch' && explorer.setup(g,p,action) :
          explorer.play(g,p,action,random))) return invalid();
      break;
    case 'WAGON':
      if (!cargo || !cargo.play(g,p,action,random,hasWon)) return invalid();
      break;
    case 'COAST_PICK':
      if (!coast || phase!=='coast_card' || !coast.choose(g,p,action.target)) return invalid();
      break;
    case 'MARCH_GUARD':
      if (!coast || phase!=='march_guards' || !coast.march(g,p,action)) return invalid();
      break;
    case 'TRAIN_BID':
    case 'TRAIN_VOTE':
    case 'TRAIN_PLACE':
      if (g.scenario!=='merchant-trains' || !g.council || !trainDecision(g,p,action)) return invalid();
      // Resolution may give the active player the winning point. Check that
      // before the regular turn handoff, even if a rival cast the last vote.
      if (!g.council && !hasWon(g,byId(g,g.currentPlayerId)))
        return scenarioPlay(base,random,{type:'END_TURN'},g.currentPlayerId,g,newDeck);
      break;
    case 'FISH_SWAP':
      if (g.scenario!=='fishing' || phase!=='fish_choice' || p.fish.length!==7) return invalid();
      if (action.index!==null) {
        if (!Number.isInteger(action.index) || action.index<0 || action.index>=p.fish.length) return invalid();
        g.fishDiscard.push(...p.fish.splice(action.index,1));
        drawFish(g,p,random);
      }
      g.haul.shift();
      collectFish(g,random);
      break;
    case 'PASS_BOOT':
      if (g.scenario!=='fishing' || !['roll','action'].includes(phase) ||
          !bootTargets(g,p).some((q) => q.id===action.targetId)) return invalid();
      g.boot = action.targetId;
      record(g,id,'passed the old boot to ' + byId(g,g.boot).name);
      break;
    case 'SPEND_FISH':
      if (g.scenario!=='fishing') return invalid();
      if (action.key==='card') newDeck = [...(deck ?? [])];
      if (!spendFish(g,p,action,newDeck,random)) return invalid();
      break;
    case 'FLEET_REWARD':
      if (!fleet || phase !== 'fleet_choice' || !goods.includes(action.resource) || !g.bank[action.resource])
        return invalid();
      transfer(g,p,action.resource,1);
      record(g,id,'defended against the fleet and took a resource');
      g.defenders.shift();
      if (!g.defenders.length || !goods.some((k) => g.bank[k])) {
        g.defenders = [];
        afterPatrol(g,g.currentPlayerId,base,random);
      }
      break;
    case 'FLEET_STEAL': {
      if ((!fleet && !coast) || phase !== 'move_robber' || action.targetId === id) return invalid();
      if (coast && action.targetId===null && g.players.some((q) => q!==p && goods.some((k) => q.resources[k]))) return invalid();
      if (action.targetId !== null) {
        const other = byId(g,action.targetId);
        if (!other) return invalid();
        const k = randomCard(g,other,random);
        if (!k) return invalid();
        --other.resources[k];
        ++p.resources[k];
      }
      record(g,id,action.targetId === null ? 'passed on the seven' : 'stole a card');
      g.phase = 'action';
      break;
    }
    case 'CLAIM_WONDER':
      if (phase !== 'action' || typeof action.key !== 'string' || !canClaim(g,p,action.key)) return invalid();
      p.wonder = action.key;
      record(g,id,'claimed ' + wonders[p.wonder].name);
      break;
    case 'BUILD_WONDER': {
      if (phase !== 'action' || g.settings?.routes !== 'wonders' || !p.wonder || p.wonderLevel >= 4) return invalid();
      const project = wonders[p.wonder];
      if (!canPay(p,project.cost)) return invalid();
      pay(g,p,project.cost);
      ++p.wonderLevel;
      record(g,id,'built ' + project.name + ' · level ' + p.wonderLevel);
      break;
    }
    case 'PLACE_PORT': {
      const draft = setup && g.settings?.routes === 'world';
      if (phase !== 'place_port' || !portSites(g,id).includes(e)) return invalid();
      if (draft) {
        if (!g.portDraw || g.portDraw !== action.port) return invalid();
      } else {
        if (g.settings?.routes !== 'tribe' || !p.heldPorts.includes(action.port)) return invalid();
        p.heldPorts.splice(p.heldPorts.indexOf(action.port),1);
      }
      e.port = action.port;
      for (const i of e.vertexIds) g.vertices[i].harbor = {type:e.port};
      record(g,id,'placed a ' + (e.port === 'generic' ? '3:1' : e.port) + ' port');
      if (draft) {
        const next = g.private.portStack.pop();
        if (next) {
          g.portDraw = next;
          g.currentPlayerId = g.turnOrder[(g.turnOrder.indexOf(id)+1) % g.turnOrder.length];
        } else {
          delete g.portDraw;
          g.currentPlayerId = g.turnOrder[0];
          g.phase = 'initial_settlement';
        }
      } else {
        g.phase = 'action';
        offerPort(g,p);
      }
      break;
    }
    case 'SAIL':
      if (g.scenario !== 'voyage' || !base.voyage.play(g,p,action)) return invalid();
      if (action.kind === 'land') awardRoutes(g);
      break;
    case 'WATCH':
      if (!defenseGame(g) || !base.watch.play(g,p,action,random,visiblePoints,canLink,hasWon)) return invalid();
      if (action.kind === 'progress' && action.key === 'forecast') roll(g,id,base,random,action.dice);
      if (['recruit','march','retreat','surrender','enlist'].includes(action.kind) ||
          (action.kind === 'progress' && ['reroute','oust'].includes(action.key))) awardRoutes(g);
      break;
    case 'ROLL_DICE':
      if (phase !== 'roll') return invalid();
      roll(g, id, base, random);
      break;
    case 'PASS_SCIENCE':
      if (!mobileKnights(g) || phase !== 'gold' || p.levels.paper < 3) return invalid();
      g.gold.shift();
      record(g,id,'passed on Science');
      goldPhase(g);
      break;
    case 'TAKE_GOLD':
      if (phase !== 'gold' || !goods.includes(action.resource) || !g.bank[action.resource]) return invalid();
      transfer(g, p, action.resource, 1);
      g.gold.shift();
      record(g, id, 'took ' + action.resource + (defenseGame(g) ? ' from science' : ' from gold'));
      goldPhase(g);
      if (setup && g.phase !== 'gold') advanceSetup(g);
      break;
    case 'MOVE_ROBBER':
    case 'PLAY_KNIGHT': {
      if (type === 'PLAY_KNIGHT' && g.scenario === 'voyage') return invalid();
      if (type === 'PLAY_KNIGHT' ? !['roll', 'action'].includes(phase) : phase !== 'move_robber') return invalid();
      if (fleet && type === 'PLAY_KNIGHT') {
        const ship = p.line.map((i) => g.edges[i].ship).find((s) => !s.warship);
        const i = p.devCards.findIndex((key,j) => key === 'knight' && !p.devCardsBoughtThisTurn.includes(j));
        if (p.devCardPlayedThisTurn || !ship || i<0) return invalid();
        p.devCards.splice(i,1);
        p.devCardsBoughtThisTurn = p.devCardsBoughtThisTurn.map((j) => j>i ? j-1 : j);
        p.devCardPlayedThisTurn = true;
        ship.warship = true;
        record(g,id,'armed a ship · strength ' + navy(g,p));
        break;
      }
      const problem = raid(g, p, action, random);
      if (problem) return problem;
      break;
    }
    case 'PLACE_INITIAL_SETTLEMENT':
    case 'BUILD_SETTLEMENT':
      if ((setup ? phase !== 'initial_settlement' : !build) || setup !== (type === 'PLACE_INITIAL_SETTLEMENT') ||
          !v || !canSettle(g, id, v) || p.settlementsBuilt >= (p.layers ? 4 : 5)) return invalid();
      if (setup && explorer) {
        explorer.setup(g,p,action);
        break;
      }
      if (setup) {
        g.startVertex = v.id;
        g.phase = 'initial_road';
        if (g.initialPlacementRound === (g.settings?.routes === 'cloth' ? 3 : 2)) {
          if (g.scenario==='fishing' && (v.ground || v.adjacentHexIds.some((i) => g.hexes[i].lake))) drawFish(g,p,random);
          for (const i of v.adjacentHexIds) {
            if (g.settings?.routes === 'world' && g.hexes[i].type === 'gold') g.gold.push(id);
            const resource = yieldType[g.hexes[i].type];
            if (resource && g.bank[resource]) transfer(g, p, resource, 1);
          }
        }
      } else {
        if (!canPay(p, costs.settlement)) return invalid();
        pay(g, p, costs.settlement);
      }
      if (setup && (cargo || coast || defenseGame(g)) && g.initialPlacementRound === 2) {
        if (cargo) p.wagon.at = v.id;
        ++p.citiesBuilt;
        v.building = { playerId: id, type: 'city' };
        record(g, id, 'founded a city');
      } else {
        ++p.settlementsBuilt;
        v.building = { playerId: id, type: 'settlement' };
        record(g, id, 'built a settlement');
      }
      if (g.scenario==='rivers' && v.adjacentHexIds.some((i) => g.hexes[i].river)) riverIncome(g,p,1);
      if (setup && ['archipelago','world'].includes(g.settings?.routes)) {
        p.homeIslands ??= [];
        if (!p.homeIslands.includes(v.island)) p.homeIslands.push(v.island);
      } else if (newIsland(g,p,v)) {
        p.islands.push(v.island);
        record(g, id, g.settings?.routes === 'desert' ? 'settled a new region (+2)' : 'reached a new island (+' + (p.islandValue ?? 2) + ')');
      }
      if (!setup && g.settings?.routes === 'tribe') offerPort(g,p);
      awardRoutes(g);
      break;
    case 'BUILD_BRIDGE':
      if (!bridgeSites(g,p).includes(e)) return invalid();
      pay(g,p,costs.bridge);
      e.road = {playerId:id,bridge:true};
      ++p.bridgesBuilt;
      riverIncome(g,p,3);
      awardRoutes(g);
      break;
    case 'BUILD_SHIP':
    case 'BUILD_ROAD': {
      const kind = type === 'BUILD_SHIP' ? 'ship' : 'road';
      const counter = kind === 'ship' ? 'shipsBuilt' : 'roadsBuilt';
      if ((!build && phase !== 'initial_road' && !(cargo && phase==='roll' && g.freeRoadsRemaining)) || p[counter] >= 15 || !canLink(g, id, e, kind)) return invalid();
      if (setup && explorer) {
        explorer.setup(g,p,action);
        break;
      }
      if (!setup && g.freeRoadsRemaining) --g.freeRoadsRemaining;
      else if (!setup) {
        if (!canPay(p, costs[kind])) return invalid();
        pay(g, p, costs[kind]);
      }
      e[kind] = { playerId: id };
      ++p[counter];
      if (kind === 'ship' && g.scenario === 'voyage') {
        Object.assign(e.ship, {left:4, cargo:setup ? 'settler' : null, boosted:false, stopped:false});
      } else if (kind === 'ship' && phase === 'action') g.newShips.push(edgeId);
      record(g, id, 'built a ' + kind);
      if (g.scenario==='rivers' && e.land.some((i) => g.hexes[i].river)) riverIncome(g,p,1);
      discover(g,p,e);
      if (kind === 'ship') {
        deployShip(g,p,e);
        claimCoast(g,p,e);
        visitVillages(g,p,e);
      }
      if (setup && g.gold.length && g.settings?.routes === 'world') goldPhase(g);
      if (setup && g.phase !== 'gold') advanceSetup(g);
      awardRoutes(g);
      break;
    }
    case 'MOVE_SHIP':
      if (!Number.isInteger(from) || !openShip(g, id, g.edges[from]) || !canLink(g, id, e, 'ship', from))
        return invalid();
      if (fleet && p.line.at(-1) === from) p.line.pop();
      e.ship = fleet ? g.edges[from].ship : { playerId: id };
      g.edges[from].ship = null;
      deployShip(g,p,e);
      g.movedShip = true;
      record(g, id, 'moved a ship');
      discover(g,p,e);
      claimCoast(g,p,e);
      visitVillages(g,p,e);
      awardRoutes(g);
      break;
    case 'SKIP_ROUTES':
      if (!g.freeRoadsRemaining) return invalid();
      g.freeRoadsRemaining = 0;
      record(g, id, 'finished building routes');
      break;
    default: {
      if (!['DISCARD_CARDS','BUY_DEV_CARD','PLAY_MONOPOLY','PLAY_ROAD_BUILDING','PLAY_YEAR_OF_PLENTY',
        'BUILD_CITY','BANK_TRADE','OFFER_TRADE','ACCEPT_TRADE','REJECT_TRADE','CANCEL_TRADE',
        'END_TURN','PASS_SPECIAL_BUILD'].includes(type)) return invalid();
      if (coast) {
        if (type.startsWith('PLAY_')) return invalid();
        if (type==='BUILD_CITY' && (!v || conquered(g,v.adjacentHexIds))) return invalid();
        if (type==='BUY_DEV_CARD') {
          if (phase!=='action' || !canPay(p,costs.card)) return invalid();
          newDeck = coast.buy(g,p,deck,base.shuffle);
          if (!newDeck) return invalid();
          pay(g,p,costs.card);
          break;
        }
        if (type==='END_TURN') {
          if (phase!=='action' && phase!=='march_guards') return invalid();
          const movable = coast.movable(g,p);
          if (phase==='action' && movable.length) {
            g.phase = 'march_guards';
            break;
          }
          if (movable.some((e) => e.castle)) return reject('Move the castle knights first.');
          coast.resolve(g,random);
          if (hasWon(g,p)) break;
        }
      }
      if (cargo) {
        if (type==='BUY_DEV_CARD') {
          if (phase!=='action' || !deck?.length || !canPay(p,costs.card)) return invalid();
          pay(g,p,costs.card);
          newDeck = [...deck];
          p.devCardsBoughtThisTurn.push(p.devCards.length);
          p.devCards.push(newDeck.pop());
          g.devCardDeckCount = newDeck.length;
          record(g,id,'bought a development card');
          break;
        }
        if (type==='END_TURN') {
          if (!['action','wagon_move','wagon_stop'].includes(phase)) return invalid();
          if (!cargo.finish(g,p)) break;
        }
      }
      if (explorer && type==='END_TURN') {
        if (phase==='action') {
          explorer.begin(g,p);
          break;
        }
        if (phase!=='movement') return invalid();
        explorer.resolve(g,p,random);
        if (hasWon(g,p)) break;
        g.goldSales = 0;
        g.phase = 'action';
        g.underway = null;
      }
      if (g.scenario==='rivers' || coast || cargo || explorer) {
        if (type==='END_TURN') g.goldBuys = 0;
        if (['BANK_TRADE','OFFER_TRADE','ACCEPT_TRADE','REJECT_TRADE','CANCEL_TRADE'].includes(type)) {
          if (!riverTrade(g,p,action,explorer?.rates ?? base.rates)) return invalid();
          break;
        }
      }
      if (mobileKnights(g) && (type === 'BANK_TRADE' || type === 'OFFER_TRADE')) {
        if (!base.watch.trade(g,p,action,base.rates)) return invalid();
        break;
      }
      if (type === 'END_TURN' && mobileKnights(g) && p.devCards.length > 4 &&
          (phase !== 'action' || !base.watch.trim(g,p,action.indices))) return reject('Choose progress cards to return.');
      if (type === 'END_TURN' && defenseGame(g)) {
        delete p.freight;
        delete p.docks;
        for (const v of g.vertices) if (v.knight?.playerId === id) {
          v.knight.promoted = false;
          delete v.knight.activated;
        }
      }
      if (type==='END_TURN' && g.wagonPending) {
        if (phase!=='action') return invalid();
        if (wagonSites(g).length) {
          openCouncil(g);
          break;
        }
        g.wagonPending = false;
      }
      if (type === 'END_TURN' && fleet && atFort(p)) {
        if (phase !== 'action') return invalid();
        battle(g,p,random);
        if (hasWon(g,p)) break;
      }
      if (type === 'END_TURN' && clothEnd(g)) {
        if (phase !== 'action') return invalid();
        finishCloth(g);
        break;
      }
      if (type === 'END_TURN' && g.settings.paired) {
        if (g.phase !== 'action') return invalid();
        endPair(g,p);
        break;
      }
      if (defenseGame(g) && type === 'DISCARD_CARDS') return invalid();
      if (type === 'BUILD_CITY' && mobileKnights(g)) {
        if (!base.watch.upgradeSites(g,p).includes(v)) return reject('Choose a marked settlement first.');
        delete v.rebuild;
      }
      if ((defenseGame(g) || g.scenario === 'voyage') &&
          (type === 'BUY_DEV_CARD' || type.startsWith('PLAY_'))) return invalid();
      // Existing phase checks, development deck, trades, discard and special building order.
      // Only our reducer can decide a scenario with a second victory condition.
      // Suppress the publisher's point-only check for this call, including city upgrades.
      const conditional = cargo || coast || g.scenario==='rivers' || g.scenario==='fishing' || fleet || g.settings?.routes === 'wonders';
      if (conditional) g.settings.victoryPoints = Number.MAX_SAFE_INTEGER;
      // CN3081 p.9 and CN3083 p.3. Let the publisher validate the hand
      // and carry out just this card. Keep the outstanding roll across
      // free ships, island discoveries, port choices and checkpoints.
      if (phase==='roll' && (g.settings.routes && g.settings.boardSetup || traderBaseCards(g)) &&
          ['PLAY_MONOPOLY','PLAY_YEAR_OF_PLENTY','PLAY_ROAD_BUILDING'].includes(type)) {
        g.phase = 'action';
        g.beforeRoll = true;
      }
      const result = type === 'BUY_DEV_CARD' ? base.buy(g, deck, id, action) : base.play(action, id, g);
      if (!result.valid) return result;
      g = result.newState;
      if (conditional) g.settings.victoryPoints = state.settings.victoryPoints;
      newDeck = result.newDeck ?? deck;
      if (type === 'END_TURN') {
        if (g.scenario === 'voyage') for (const e of g.edges) {
          if (e.ship?.playerId === id) Object.assign(e.ship, {left:4, boosted:false, stopped:false});
        }
        g.newShips = [];
        g.movedShip = false;
      }
    }
  }
  if (explorer && !Object.keys(g.missions).length && g.phase==='move_robber') g.phase = 'action';
  if (g.beforeRoll && !g.freeRoadsRemaining && g.phase === 'action') {
    delete g.beforeRoll;
    g.phase = 'roll';
  }
  if (coast && (type==='BUILD_SETTLEMENT' || type==='BUILD_CITY')) coast.invade(g,random);
  if (g.scenario==='merchant-trains' && ['BUILD_SETTLEMENT','BUILD_CITY'].includes(type)) {
    trainScore(g);
    if (phase==='action' && wagonSites(g).length) g.wagonPending = true;
  }
  if (g.scenario === 'harbors' && ['PLACE_INITIAL_SETTLEMENT', 'BUILD_SETTLEMENT', 'BUILD_CITY'].includes(type))
    updatePorts(g);
  if (g.status === 'playing' && !g.council && g.phase !== 'special_building' && g.phase !== 'fish_choice' && !g.retreat && !g.raidChoices && !g.progressChoice &&
      hasWon(g,byId(g, g.currentPlayerId))) {
    g.status = 'finished';
    g.winnerId = g.currentPlayerId;
    record(g, g.winnerId, 'won the game');
  }
  // Keep the publisher's log window. No turn or round limit.
  g.log = g.log.slice(-200);
  return { valid: true, newState: g, newDeck };
}

// The remaining universal choices (city, cards and ports) are checked by mayEnd.
export function scenarioIdle(g, p) {
  if (!['twin-isles', 'far-shores', 'new-shores', 'four-islands', 'fog-islands', 'through-desert',
    'forgotten-tribe','cloth-trade','pirate-islands','wonders','new-world','fishing','merchant-trains','rivers','barbarian-attack','harbors', 'friendly'].includes(g.scenario)) return false;
  if (g.council || g.wagonPending) return false;
  if (g.scenario==='barbarian-attack' && (g.phase!=='action' || g.edges.some((e) => e.guard===p.id))) return false;
  if (g.scenario==='rivers' || g.scenario==='barbarian-attack') {
    // A port can still buy gold when the resource bank is completely empty.
    const stock = goods.some((k) => g.bank[k]);
    if (bridgeSites(g,p).length || (stock ? p.coins>=2 && g.goldBuys<2 : goods.some((k) => p.resources[k]>=2)))
      return false;
  }
  if (g.scenario==='fishing' && (g.phase!=='action' || bootTargets(g,p).length ||
      Object.keys(fishPrices).some((k) => fishAction(g,p,k)))) return false;
  if (g.settings?.routes === 'fleet' && (g.phase !== 'action' || atFort(p))) return false;
  if (g.phase === 'place_port' || clothEnd(g)) return false;
  if (g.settings?.routes === 'wonders' && (p.wonder ? canPay(p,wonders[p.wonder].cost) :
      Object.keys(wonders).some((key) => canClaim(g,p,key)))) return false;
  if (p.settlementsBuilt < 5 && canPay(p, costs.settlement) && g.vertices.some((v) => canSettle(g, p.id, v)))
    return false;
  if (p.roadsBuilt < 15 && canPay(p, costs.road) && g.edges.some((e) => canLink(g, p.id, e, 'road'))) return false;
  if (p.shipsBuilt < 15 && canPay(p, costs.ship) && g.edges.some((e) => canLink(g, p.id, e, 'ship'))) return false;
  return !g.edges.some((e) => openShip(g, p.id, e) && g.edges.some((to) => canLink(g, p.id, to, 'ship', e.id)));
}
