var e={code:`// Integer lattice for point-up hexes. A step is sqrt(3)/2 horizontally and 1/2 vertically.
// The two mainland templates balance production by resource and keep high rolls apart.
const smallCoast = {
  rows: [3, 4, 5, 4, 3],
  terrain: 'mfpwbwmbpfpfdwbwfmp',
  numbers: [9, 10, 12, 2, 5, 8, 11, 9, 6, 4, 5, 3, 0, 11, 3, 6, 8, 10, 4],
};
const largeCoast = {
  rows: [3, 4, 5, 6, 5, 4, 3],
  terrain: 'pbwmfmdbpdfwwfbmpfmpwfwwfpbpbm',
  numbers: [10, 2, 6, 12, 6, 11, 0, 5, 3, 0, 8, 5, 3, 2, 6, 9, 3, 9, 8, 4, 10, 4, 11, 10, 12, 8, 9, 5, 11, 4],
};

// Mulberry32. Board generation and the host's private draws use separate state.
export function draw(stream, size) {
  let n = (stream.seed = (stream.seed + 0x6d2b79f5) >>> 0);
  n = Math.imul(n ^ (n >>> 15), n | 1);
  n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
  return Math.floor((((n ^ (n >>> 14)) >>> 0) / 4294967296) * size);
}
export function shuffled(stream, values) {
  const out = [...values];
  for (let i = out.length - 1; i > 0; --i) {
    const j = draw(stream, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function scenarioMap(count, seed, ocean = true) {
  const stream = { seed };
  const big = count > 4;
  const { rows, numbers, terrain } = big ? largeCoast : smallCoast;
  const [f, p, w] = shuffled(stream, ['forest', 'pasture', 'field']);
  const [m, b] = shuffled(stream, ['mountain', 'hill']);
  const types = { f, p, w, m, b, d: 'desert', g: 'gold' };
  const across = draw(stream, 2) ? -1 : 1;
  const down = draw(stream, 2) ? -1 : 1;
  const invert = draw(stream, 2);
  const hexes = [], vertices = [], edges = [];
  const corners = new Map(), links = new Map();
  const add = (x, y, island, code, number) => {
    const id = hexes.length, r = down * y;
    const q = (across * x + Number(big) - r) / 2;
    const type = types[code] ?? 'sea';
    const numberToken = number ? (invert ? 14 - number : number) : null;
    const hasRobber = type === 'desert' && !hexes.some((h) => h.hasRobber);
    hexes.push({ id, q, r, type, island, numberToken, hasRobber });
    const ring = [[1,-1], [1,1], [0,2], [-1,1], [-1,-1], [0,-2]].map(([dx, dy]) => {
      const u = 2 * q + r + dx, v = 3 * r + dy, key = u + '/' + v;
      if (!corners.has(key)) {
        const corner = {
          id: vertices.length, x: u * Math.sqrt(3) / 2, y: v / 2, building: null, harbor: null,
          adjacentHexIds: [], adjacentEdgeIds: [], adjacentVertexIds: [], island: null,
        };
        vertices.push(corner);
        corners.set(key, corner);
      }
      const corner = corners.get(key);
      corner.adjacentHexIds.push(id);
      if (island !== null) corner.island = island;
      return corner;
    });
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const key = Math.min(a.id, b.id) + '/' + Math.max(a.id, b.id);
      if (!links.has(key)) {
        const edge = { id: edges.length, vertexIds: [a.id, b.id], road: null, ship: null, land: [], sea: [] };
        a.adjacentEdgeIds.push(edge.id);
        b.adjacentEdgeIds.push(edge.id);
        a.adjacentVertexIds.push(b.id);
        b.adjacentVertexIds.push(a.id);
        edges.push(edge);
        links.set(key, edge);
      }
      links.get(key)[island === null ? 'sea' : 'land'].push(id);
    });
  };
  const radius = Math.floor(rows.length / 2);
  let tile = 0;
  rows.forEach((width, i) => {
    for (let x = 1 - width; x < width; x += 2)
      add(x, i - radius, 0, terrain[tile], numbers[tile++]);
  });
  if (ocean) {
    const shores = shuffled(stream, big ? ['fmgwb', 'bwgpm'] : ['fgb', 'pgw']);
    shores.forEach((coast, i) => {
      const sign = i ? 1 : -1;
      const tokens = big ? [4, 9, 5, 10, 11] : [4, 5, 9];
      [...coast].forEach((code, j) =>
        add(2 * j - coast.length + 1, sign * (radius + 2), i + 1, code, i ? 14 - tokens[j] : tokens[j]));
    });
    // A one-tile sea belt covers every mainland beach and both crossings.
    const occupied = new Set(hexes.map(({ q, r }) => q + '/' + r));
    for (const { q, r } of hexes.slice(0, terrain.length)) {
      for (const [a, b] of [[1,0], [0,1], [-1,1], [-1,0], [0,-1], [1,-1]]) {
        const key = (q + a) + '/' + (r + b);
        if (occupied.has(key)) continue;
        occupied.add(key);
        add((2 * (q + a) + r + b - Number(big)) * across, (r + b) * down, null);
      }
    }
  }

  const coast = edges.filter((e) => e.land.length === 1 && hexes[e.land[0]].island === 0);
  const ports = shuffled(stream, ['wood', 'wool', 'wheat', 'brick', 'ore', ...Array(big ? 6 : 4).fill('generic')]);
  // Follow the actual perimeter, including the short edges at concave corners.
  const perimeter = [coast[draw(stream, coast.length)]];
  while (perimeter.length < coast.length) {
    const prev = perimeter[perimeter.length - 1];
    perimeter.push(coast.find((e) => !perimeter.includes(e) && e.vertexIds.some((v) => prev.vertexIds.includes(v))));
  }
  ports.forEach((type, i) => {
    const e = perimeter[Math.floor((i * perimeter.length) / ports.length)];
    for (const v of e.vertexIds) vertices[v].harbor = { type };
    e.port = type;
  });
  return { hexes, vertices, edges };
}

// Rules and highlights share these predicates. Actions carry only IDs and choices.
// The host looks up the seat, turn, prices, targets, payouts and score on its board.
export const goods = ['wood', 'brick', 'wool', 'wheat', 'ore'];
export const costs = {
  road: { wood: 1, brick: 1 },
  ship: { wood: 1, wool: 1 },
  settlement: { wood: 1, brick: 1, wheat: 1, wool: 1 },
  city: { wheat: 2, ore: 3 },
  card: { wheat: 1, wool: 1, ore: 1 },
};
export const byId = (g, id) => g.players.find((p) => p.id === id);
export const canPay = (p, cost) => Object.entries(cost).every(([k, n]) => p.resources[k] >= n);
const visiblePoints = (p) => p.settlementsBuilt + 2 * p.citiesBuilt + (p.hasLongestRoad ? 2 : 0)
  + (p.hasLargestArmy ? 2 : 0) + 2 * p.islands.length + (p.strongestPorts ? 2 : 0);
export const score = (p) => visiblePoints(p) + p.devCards.filter((card) => card === 'victory_point').length;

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

export function actor(g) {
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

export function canSettle(g, id, v) {
  if (v.island === null || v.building || v.adjacentVertexIds.some((i) => g.vertices[i].building)) return false;
  if (g.phase === 'initial_settlement') return v.island === 0;
  return v.adjacentEdgeIds.some((i) => (g.edges[i].road ?? g.edges[i].ship)?.playerId === id);
}
export function canLink(g, id, edge, kind, removed) {
  if (!edge || edge.road || edge.ship) return false;
  if (kind === 'road' ? !edge.land.length : !edge.sea.length || edge.sea.includes(g.pirate)) return false;
  if (g.phase === 'initial_road') return edge.vertexIds.includes(g.startVertex);
  return edge.vertexIds.some((i) => {
    const v = g.vertices[i];
    if (v.building) return v.building.playerId === id;
    return v.adjacentEdgeIds.some((j) => j !== removed && g.edges[j][kind]?.playerId === id);
  });
}
export function openShip(g, id, edge) {
  if (g.phase !== 'action' || g.movedShip || edge?.ship?.playerId !== id ||
      g.newShips.includes(edge.id) || edge.sea.includes(g.pirate)) return false;
  return edge.vertexIds.some((i) => {
    const v = g.vertices[i];
    return v.building?.playerId !== id &&
      !v.adjacentEdgeIds.some((j) => j !== edge.id && g.edges[j].ship?.playerId === id);
  });
}

// A trail may visit a junction again but cannot reuse a segment. An opponent
// interrupts the trail. Changing transport requires a building of your own.
export function routeLength(g, id) {
  let best = 0;
  const used = new Set();
  function visit(i, previous) {
    best = Math.max(best, used.size);
    const v = g.vertices[i];
    if (previous && v.building && v.building.playerId !== id) return;
    for (const j of v.adjacentEdgeIds) {
      const e = g.edges[j];
      if (used.has(j) || (e.road ?? e.ship)?.playerId !== id) continue;
      const kind = e.road ? 'road' : 'ship';
      if (previous && previous !== kind && !v.building) continue;
      used.add(j);
      visit(e.vertexIds[0] === i ? e.vertexIds[1] : e.vertexIds[0], kind);
      used.delete(j);
    }
  }
  for (const v of g.vertices) visit(v.id);
  return best;
}
export function awardRoutes(g) {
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
  if (target === null) return g.scenario === 'twin-isles' && g.pirate !== null;
  const tile = Number.isInteger(target) && g.hexes[target];
  if (!tile) return false;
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
  g.initialPlacementIndex += g.initialPlacementRound === 1 ? 1 : -1;
  if (g.initialPlacementIndex === g.turnOrder.length) {
    g.initialPlacementRound = 2;
    --g.initialPlacementIndex;
  }
  if (g.initialPlacementIndex < 0) {
    g.phase = 'roll';
    g.status = 'playing';
    g.currentPlayerId = g.turnOrder[0];
  } else {
    g.phase = 'initial_settlement';
    g.currentPlayerId = g.turnOrder[g.initialPlacementIndex];
  }
}
function goldPhase(g) {
  g.phase = g.gold.length && goods.some((k) => g.bank[k]) ? 'gold' : 'action';
  if (g.phase !== 'gold') g.gold = [];
}
function roll(g, id, base, random) {
  const a = random(g.private, 6) + 1, b = random(g.private, 6) + 1;
  g.lastDiceRoll = [a, b];
  record(g, id, 'rolled a ' + (a + b));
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
  base.distribute(a + b, g);
  g.hexes = tiles;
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
}
function raid(g, p, action, random) {
  const { hexId, stealFromPlayerId, type } = action;
  if (!canRaid(g, hexId)) return reject('Pick another tile.');
  const eligible = victims(g, p.id, hexId);
  const victim = eligible.find((v) => v.id === stealFromPlayerId);
  if (eligible.length ? !victim : stealFromPlayerId != null) return reject('Choose an adjacent rival.');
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
    const hand = goods.flatMap((k) => Array(victim.resources[k]).fill(k));
    if (hand.length) {
      const k = hand[random(g.private, hand.length)];
      --victim.resources[k];
      ++p.resources[k];
      record(g, p.id, 'stole a card');
    }
  }
}

export function scenarioPlay(base, random, action, id, state, deck) {
  const { type, vertexId, edgeId, from } = action;
  const setup = state.status === 'initial_placement', phase = state.phase;
  const reply = type === 'ACCEPT_TRADE' || type === 'REJECT_TRADE';
  if ((!setup && state.status !== 'playing') || !byId(state, id)) return reject('No active seat.');
  if (state.pendingTradeOffer) {
    if (!reply && type !== 'CANCEL_TRADE') return reject('Finish the trade first.');
    if (reply && state.pendingTradeOffer.rejectedByPlayerIds.includes(id)) return reject('Already declined.');
  }
  if (id !== actor(state) && !(reply && state.settings.gameMode === 'online')) return reject('Wait for your turn.');
  if (state.freeRoadsRemaining && !['BUILD_ROAD', 'BUILD_SHIP', 'SKIP_ROUTES'].includes(type))
    return reject('Finish your free routes first.');
  const build = phase === 'action' || phase === 'special_building';
  const invalid = () => reject('That move is unavailable.');
  let g = structuredClone(state);
  const p = byId(g, id), e = Number.isInteger(edgeId) && g.edges[edgeId], v = Number.isInteger(vertexId) && g.vertices[vertexId];
  g.lastDistribution = null;
  let newDeck = deck;
  switch (type) {
    case 'ROLL_DICE':
      if (phase !== 'roll') return invalid();
      roll(g, id, base, random);
      break;
    case 'TAKE_GOLD':
      if (phase !== 'gold' || !goods.includes(action.resource) || !g.bank[action.resource]) return invalid();
      transfer(g, p, action.resource, 1);
      g.gold.shift();
      record(g, id, 'took ' + action.resource + ' from gold');
      goldPhase(g);
      break;
    case 'MOVE_ROBBER':
    case 'PLAY_KNIGHT': {
      if (type === 'PLAY_KNIGHT' ? !['roll', 'action'].includes(phase) : phase !== 'move_robber') return invalid();
      const problem = raid(g, p, action, random);
      if (problem) return problem;
      break;
    }
    case 'PLACE_INITIAL_SETTLEMENT':
    case 'BUILD_SETTLEMENT':
      if ((setup ? phase !== 'initial_settlement' : !build) || setup !== (type === 'PLACE_INITIAL_SETTLEMENT') ||
          !v || !canSettle(g, id, v) || p.settlementsBuilt >= 5) return invalid();
      if (setup) {
        g.startVertex = v.id;
        g.phase = 'initial_road';
        if (g.initialPlacementRound === 2) {
          for (const i of v.adjacentHexIds) {
            const resource = yieldType[g.hexes[i].type];
            if (resource && g.bank[resource]) transfer(g, p, resource, 1);
          }
        }
      } else {
        if (!canPay(p, costs.settlement)) return invalid();
        pay(g, p, costs.settlement);
      }
      ++p.settlementsBuilt;
      v.building = { playerId: id, type: 'settlement' };
      record(g, id, 'built a settlement');
      if (v.island && !p.islands.includes(v.island)) {
        p.islands.push(v.island);
        record(g, id, 'reached a new island (+2)');
      }
      awardRoutes(g);
      break;
    case 'BUILD_SHIP':
    case 'BUILD_ROAD': {
      const kind = type === 'BUILD_SHIP' ? 'ship' : 'road';
      const counter = kind === 'ship' ? 'shipsBuilt' : 'roadsBuilt';
      if ((!build && phase !== 'initial_road') || p[counter] >= 15 || !canLink(g, id, e, kind)) return invalid();
      if (setup) advanceSetup(g);
      else if (g.freeRoadsRemaining) --g.freeRoadsRemaining;
      else {
        if (!canPay(p, costs[kind])) return invalid();
        pay(g, p, costs[kind]);
      }
      e[kind] = { playerId: id };
      ++p[counter];
      if (kind === 'ship' && phase === 'action') g.newShips.push(edgeId);
      record(g, id, 'built a ' + kind);
      awardRoutes(g);
      break;
    }
    case 'MOVE_SHIP':
      if (!Number.isInteger(from) || !openShip(g, id, g.edges[from]) || !canLink(g, id, e, 'ship', from))
        return invalid();
      g.edges[from].ship = null;
      e.ship = { playerId: id };
      g.movedShip = true;
      record(g, id, 'moved a ship');
      awardRoutes(g);
      break;
    case 'SKIP_ROUTES':
      if (!g.freeRoadsRemaining) return invalid();
      g.freeRoadsRemaining = 0;
      record(g, id, 'finished building routes');
      break;
    default: {
      // Existing phase checks, development deck, trades, discard and special building order.
      const result = type === 'BUY_DEV_CARD' ? base.buy(g, deck, id, action) : base.play(action, id, g);
      if (!result.valid) return result;
      g = result.newState;
      newDeck = result.newDeck ?? deck;
      if (type === 'END_TURN') {
        g.newShips = [];
        g.movedShip = false;
      }
    }
  }
  if (g.scenario === 'harbors' && ['PLACE_INITIAL_SETTLEMENT', 'BUILD_SETTLEMENT', 'BUILD_CITY'].includes(type))
    updatePorts(g);
  if (g.status === 'playing' && g.phase !== 'special_building' &&
      score(byId(g, g.currentPlayerId)) >= g.settings.victoryPoints) {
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
  if (!['twin-isles', 'harbors', 'friendly'].includes(g.scenario)) return false;
  if (p.settlementsBuilt < 5 && canPay(p, costs.settlement) && g.vertices.some((v) => canSettle(g, p.id, v)))
    return false;
  if (p.roadsBuilt < 15 && canPay(p, costs.road) && g.edges.some((e) => canLink(g, p.id, e, 'road'))) return false;
  if (p.shipsBuilt < 15 && canPay(p, costs.ship) && g.edges.some((e) => canLink(g, p.id, e, 'ship'))) return false;
  return !g.edges.some((e) => openShip(g, p.id, e) && g.edges.some((to) => canLink(g, p.id, to, 'ship', e.id)));
}

// Bindings for the exact publisher release in publisher.json, private to its opaque
// frame. The module mounts its root during import, so select its component before
// that call. Only custom tables receive this prelude and the additional bindings.
const scenarioEntry = \`
  $_ = function ScenarioRoot() {
    const view = Oe(s => s.scenarioView);
    return view ? R.createElement(view) : null;
  };
\`;
const scenarioBindings = \`
  export function installScenario(create) {
    const api = {
      React: R, Board: Fy, Tile: eC, Harbor: lC, Hand: b_, Cards: v_, Dice: x_, Pass: O_,
      Trade: hg, Discard: E_, Card: N_, Log: Pb, Chat: __, Bank: Rb, icons: rr, tileSize: Jt,
      player: j5, specs: zn, play: Fk, buy: T5, distribute: vk, center: Tl, colors: jt
    };
    const table = create(api);
    Fk = (action, seat, game) => table.reduce(action, seat, game);
    T5 = (game, deck, seat, action) => table.reduce(action, seat, game, deck);
    Om = table.actor;
    const filter = Im;
    Im = (game, seat) => {
      const view = filter(game, seat);
      delete view.private;
      return view;
    };
    sC = ({onVertexClick}) => onVertexClick();
    eC = table.Tile;
    Oe.getState().initLobby();
    Oe.setState({scenarioView: table.App});
  }
\`;

function mapSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

function scenarioTable(api, store, host, scenario, mode) {
  const { createElement: h, useMemo, useState, useEffect, Fragment } = api.React;
  const local = mode === 'local', onlineHost = mode === 'host';
  const ocean = scenario.id === 'twin-isles';
  const button = (text, onClick, props = {}) => h('button', { type: 'button', className: 'sc-btn', onClick, ...props }, text);
  const primary = (label, click, disabled = false) =>
    button(label, click, { disabled, className: 'sc-btn sc-main' });
  const dot = (p) => h('i', { style: { background: p.color }, className: 'sc-dot' });
  const size = api.tileSize;
  const center = (hex) => api.center(hex.q, hex.r);
  const location = (v) => [v.x * size, v.y * size];

  function start(roster, seed) {
    if (roster.length < 3 || roster.length > 6 || roster.some((p) => p.isBot)) return;
    const expansionMode = roster.length > 4 ? '5-6' : 'base';
    const specs = api.specs(expansionMode);
    const players = roster.map((person, i) => ({
      ...api.player(person, i), isHost: local ? i === 0 : person.isHost, shipsBuilt: 0, route: 0, islands: [],
    }));
    const stream = { seed: mapSeed() };
    const order = shuffled(stream, players.map((p) => p.id));
    const deck = shuffled(stream, Object.entries(specs.devCards).flatMap(([card, n]) => Array(n).fill(card)));
    const gameMode = local ? 'hotseat' : 'online';
    const gameState = {
      ...scenarioMap(players.length, seed, ocean),
      scenario: scenario.id, private: stream, players, turnOrder: order, currentPlayerId: order[0],
      settings: { gameMode, expansionMode, victoryPoints: scenario.target, mapSeed: seed },
      status: 'initial_placement', initialPlacementRound: 1, initialPlacementIndex: 0, phase: 'initial_settlement',
      roomCode: local ? 'LOCAL' : host().lobby.roomCode, winnerId: null,
      bank: Object.fromEntries(goods.map((k) => [k, specs.bankPerResource])),
      devCardDeckCount: deck.length, freeRoadsRemaining: 0, longestRoadPlayerId: null, longestRoadLength: 0,
      largestArmyPlayerId: null, largestArmyCount: 0, lastDiceRoll: null, lastDistribution: null,
      pendingDiscarders: [], pendingTradeOffer: null, log: [],
      specialBuildPhaseActive: false, specialBuildOrder: [], specialBuildIndex: 0,
      pirate: null, newShips: [], movedShip: false, gold: [], startVertex: null,
    };
    const localPlayerId = local ? players[0].id : store.getState().localPlayerId;
    store.setState({
      gameState, gameMode, devCardDeckOrder: deck, isLobby: false, localPlayerId,
      activeHumanPlayerId: local ? order[0] : localPlayerId, awaitingDevicePass: false, error: null,
    });
    if (onlineHost) {
      host().setStatus('playing');
      host().broadcastGameState(gameState);
    }
  }

  function Lobby() {
    const { onlineLobby: lobby, localPlayerId, updateOnlineProfile, updateOnlineSettings } = store();
    const [seed, setSeed] = useState(mapSeed);
    const [count, setCount] = useState(3);
    const [names, setNames] = useState(Array(6).fill(''));
    const roster = local ? names.slice(0, count).map((name, i) => ({
      name: name.trim() || 'Player ' + (i + 1), color: api.colors[i].hex, isBot: false,
    })) : lobby?.players ?? [];
    const value = local ? seed : lobby?.settings.mapSeed;
    const preview = useMemo(() => ({
      ...scenarioMap(roster.length, value, ocean), players: [], status: 'lobby', turnOrder: [], pirate: null,
    }), [roster.length, value]);
    if (!local && !lobby?.settings.scenario) return null;
    const me = roster.find((p) => p.id === localPlayerId);
    const ready = local || roster.length >= 3 && roster.every((p) => p.isConnected && p.isReady);
    return h('div', { className: 'sc-lobby' },
      h('div', { className: 'sc-heading' },
        h('div', null, h('small', null, scenario.family + (ocean ? ' · Custom' : ' · Variant')), h('h1', null, scenario.name)),
        h('strong', null, scenario.target + ' points')),
      h('p', null, scenario.hint),
      h('div', { className: 'sc-preview' },
        h(api.Board, { gameState: preview, compact: true, showZoomControls: false,
          onVertexClick: () => pieces(preview) }),
        (local || onlineHost) && button('Shuffle', () => local ? setSeed(mapSeed()) :
          updateOnlineSettings({ mapSeed: mapSeed() }), { className: 'sc-btn sc-shuffle' })),
      local ? h('div', { className: 'sc-row' }, 'Players',
        [3,4,5,6].map((n) => button(n, () => setCount(n), { key: n, 'aria-pressed': n === count }))) :
        h('b', null, roster.length + ' of 3–4 players'),
      h('div', { className: 'sc-roster' }, roster.map((p, i) => h('label', { key: i }, dot(p),
        local ? h('input', { value: names[i], placeholder: p.name, 'aria-label': 'Player ' + (i + 1), maxLength: 16,
          onChange: (event) => setNames(names.map((n, j) => i === j ? event.target.value : n)) }) :
          h('span', null, p.name, h('small', null, !p.isConnected ? 'Away' : p.isHost ? 'Host' : p.isReady ? 'Ready' : 'Waiting'))))),
      local || onlineHost ? primary('Start game', () => start(roster, value), !ready) :
        primary(me?.isReady ? 'Unready' : 'Ready', () => updateOnlineProfile({ isReady: !me.isReady })));
  }

  function Tile(props) {
    if (props.type !== 'sea' && props.type !== 'gold') return h(api.Tile, props);
    const gold = props.type === 'gold';
    const points = [[0,-1],[.866,-.5],[.866,.5],[0,1],[-.866,.5],[-.866,-.5]]
      .map(([x,y]) => [x * size, y * size].join(',')).join(' ');
    return h('g', { className: 'hex-tile', transform: 'translate(' + props.cx + ' ' + props.cy + ')' },
      h('polygon', { points, fill: gold ? '#cd852b' : '#176790', stroke: gold ? '#ffd778' : '#398bab', strokeWidth: 2 }),
      gold ? h(Fragment, null,
        h('path', { fill: '#ffdb52', stroke: '#894802', strokeWidth: 2, d: 'M-31 -4l12-18 9 1 10-15 12 17 8-3 13 20z' }),
        h('path', { fill: '#fff1a5', d: 'M-19 -21l8 10-18 5zm19-13 10 16-16 2zM19-20l12 17-13-5z' }),
        h('circle', { cy: 18, r: 17, fill: props.isDiceMatch ? '#fff59b' : '#ffedc0' }),
        h('text', { y: 24, textAnchor: 'middle', fill: '#35230c', fontSize: 18, fontWeight: 800 }, props.numberToken),
        props.hasRobber && h('path', { d: 'M-13 0l6-19a9 9 0 1 1 14 0l6 19z', fill: '#142332', stroke: '#fff', strokeWidth: 2 })) :
        h('path', { fill: 'none', stroke: '#56aace', strokeWidth: 2.5, d: 'M-27 0q6 6 12 0t12 0t12 0M-2 13q6 6 12 0t12 0' }));
  }

  function boat(x, y, color, pirate = false) {
    return h('g', { pointerEvents: 'none', transform: 'translate(' + x + ' ' + y + ') scale(' + (pirate ? 1.46 : 1) + ')' },
      h('path', { d: 'M-19 5h38l-7 10h-23zM-3 4v-24L-16 2zM0-19L16 2H0z',
        stroke: pirate ? '#ff9a85' : '#122239', strokeWidth: 3, fill: color, strokeLinejoin: 'round' }),
      h('path', { d: pirate ? 'M-6 -10L6 0M6 -10L-6 0' : 'M-12 8h24', strokeWidth: 2.5, stroke: '#fff' }));
  }

  function edgeCenter(g, e) {
    const [[x, y], [u, v]] = e.vertexIds.map((i) => location(g.vertices[i]));
    return [(x + u) / 2, (y + v) / 2];
  }

  function pieces(g) {
    if (!ocean) return null;
    return h('g', { pointerEvents: 'none' },
      g.edges.filter((e) => e.port).map((e) => {
        const [[x1, y1], [x2, y2]] = e.vertexIds.map((i) => location(g.vertices[i]));
        const { x, y } = center(g.hexes[e.sea[0]]);
        return h(api.Harbor, { key: e.id, x1, y1, x2, y2, hx: x, hy: y, harborType: e.port });
      }),
      g.edges.filter((e) => e.ship).map((e) =>
        h('g', { key: e.id, 'data-ship': e.id }, boat(...edgeCenter(g, e), byId(g, e.ship.playerId).color))),
      g.pirate !== null && boat(center(g.hexes[g.pirate]).x, center(g.hexes[g.pirate]).y, '#171a2a', true));
  }

  const target = (x, y, label, onClick, radius = 21) =>
    h('g', { key: label, className: 'sc-target', role: 'button', 'aria-label': label, tabIndex: 0,
      onClick, onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') onClick(); },
      transform: 'translate(' + x + ' ' + y + ')' },
      h('circle', { r: radius - 5, fill: '#ffee9850', stroke: '#fff4a5', strokeWidth: 3 }),
      h('circle', { r: radius, fill: 'transparent' }));

  function panel(title, close, ...children) {
    return h('div', { className: 'sc-cover fixed inset-0' },
      h('section', { className: 'sc-panel', role: 'dialog', 'aria-label': title },
        h('div', { className: 'sc-heading' }, h('h2', null, title), close && button('Done', close)), ...children));
  }

  function Table({ gameState: g, me: id }) {
    const { error, dispatchAction, dismissError, unreadChatCount } = store();
    const [tool, choose] = useState(null);
    const [from, moveFrom] = useState(null);
    const [victim, pick] = useState(null);
    const [card, play] = useState(null);
    const [show, open] = useState(null);
    const player = byId(g, id), active = byId(g, actor(g)), mine = active.id === id;
    const { phase, freeRoadsRemaining: free } = g;
    const initial = phase === 'initial_road', special = phase === 'special_building';
    const build = (phase === 'action' || special) && !g.pendingTradeOffer;
    const raid = phase === 'move_robber' || tool === 'knight';
    const cancel = () => { choose(null); moveFrom(null); pick(null); };
    useEffect(cancel, [phase, id, active.id]);
    const send = (action) => {
      const result = dispatchAction(id, action);
      if (result.valid) { cancel(); play(null); }
      return result;
    };
    const targets = (kind) => g.edges.filter((e) => canLink(g, id, e, kind, from));
    const ships = ocean && player.shipsBuilt < 15 ? targets('ship') : [];
    const roads = player.roadsBuilt < 15 ? targets('road') : [];
    const movable = mine && build && !free && ocean && !g.movedShip && g.edges.filter((e) =>
      openShip(g, id, e) && g.edges.some((to) => canLink(g, id, to, 'ship', e.id)));
    const placing = phase === 'initial_settlement' ? 'settlement' :
      initial || free ? tool === 'ship' || !roads.length ? 'ship' : 'road' : tool;
    const vertices = g.vertices.filter((v) => canSettle(g, id, v));
    const cities = g.vertices.filter((v) => v.building?.type === 'settlement' && v.building.playerId === id);
    const hit = (hexId, stealFromPlayerId) => send({
      type: tool === 'knight' ? 'PLAY_KNIGHT' : 'MOVE_ROBBER', hexId, stealFromPlayerId,
    });
    const chooseTile = (hexId) => {
      const rivals = victims(g, id, hexId);
      if (rivals.length > 1) pick({ hexId, rivals });
      else hit(hexId, rivals[0]?.id);
    };
    function highlights() {
      if (!mine || g.pendingTradeOffer || g.status === 'finished') return null;
      if (raid) return h('g', { className: 'robber-targets' }, g.hexes.filter((t) => canRaid(g, t.id)).map((t) => {
        const { x, y } = center(t);
        return target(x, y, (t.type === 'sea' ? 'Pirate ' : 'Robber ') + t.id, () => chooseTile(t.id), 45);
      }));
      if (placing === 'settlement' || placing === 'city')
        return (placing === 'city' ? cities : vertices).map((v) =>
          target(...location(v), placing + ' ' + v.id, () => send({
            type: phase === 'initial_settlement' ? 'PLACE_INITIAL_SETTLEMENT' :
              placing === 'city' ? 'BUILD_CITY' : 'BUILD_SETTLEMENT', vertexId: v.id,
          }), 26));
      if (placing === 'move' && from === null)
        return movable && movable.map((e) => target(...edgeCenter(g, e), 'Move ship ' + e.id, () => moveFrom(e.id)));
      if (['road', 'ship', 'move'].includes(placing)) {
        const edges = placing === 'move' ? targets('ship') : placing === 'road' ? roads : ships;
        return edges.map((e) => target(...edgeCenter(g, e), placing + ' ' + e.id, () => send({
          type: placing === 'move' ? 'MOVE_SHIP' : placing === 'road' ? 'BUILD_ROAD' : 'BUILD_SHIP',
          edgeId: e.id, from,
        })));
      }
    }
    const labels = { road: 'Road', ship: 'Ship', settlement: 'Settle', city: 'City', card: 'Card' };
    const possible = { road: roads.length, ship: ships.length, settlement: player.settlementsBuilt < 5 && vertices.length,
      city: player.citiesBuilt < 4 && cities.length, card: g.devCardDeckCount };
    function buildChoice(kind) {
      const price = initial || free ? {} : costs[kind];
      const title = labels[kind];
      const pressed = kind === placing;
      const cost = Object.entries(price);
      return button(h(Fragment, null, title, cost.length > 0 && h('span', { className: 'sc-price' },
        cost.map(([k, n]) => h('span', { key: k }, n > 1 ? n : null, api.icons[k])))),
        () => kind === 'card' ? send({ type: 'BUY_DEV_CARD' }) : choose(pressed ? null : kind),
        { key: kind, disabled: !possible[kind] || !canPay(player, price), 'aria-pressed': pressed,
          'aria-label': title, title: title + ' · ' + cost.map(([k,n]) => n + ' ' + k).join(', ') });
    }
    let prompt = special ? 'Special build' : 'Build or trade';
    if (phase === 'roll') prompt = 'Roll';
    if (phase === 'initial_settlement') prompt = 'Place a settlement · ' + g.initialPlacementRound + '/2';
    if (initial) prompt = ships.length ? 'Start with a road or ship' : 'Place a road';
    if (phase === 'discard') prompt = 'Discard';
    if (phase === 'gold') prompt = 'Choose a resource';
    if (raid) prompt = ocean ? 'Move robber or pirate' : 'Move robber';
    if (free) prompt = 'Free routes · ' + free + ' left';
    if (build && tool && !free && !raid) prompt = tool === 'move'
      ? from === null ? 'Pick an open ship' : 'Pick its new edge' : 'Place ' + tool;
    if (g.pendingTradeOffer) prompt = 'Trade offer';
    if (mine && build && !tool && !free && !special && g.lastDiceRoll)
      prompt += ' · ' + (g.lastDiceRoll[0] + g.lastDiceRoll[1]);
    const close = () => open(null);
    const props = { state: g, myPlayerId: id };
    const summary = g.players.map((p) => h('div', { key: p.id, className: 'sc-summary' },
      h('strong', null, dot(p), p.name, ' · ', score(p), ' pts'),
      h('small', null, p.settlementsBuilt + ' settlements · ' + p.citiesBuilt + ' cities · Route ' + p.route +
        (p.hasLongestRoad ? ' (+2)' : '') + ' · Knights ' + p.knightsPlayed + (p.hasLargestArmy ? ' (+2)' : '') +
        (ocean ? ' · Islands +' + 2 * p.islands.length + ' · Ships ' + p.shipsBuilt + '/15' : '') +
        (g.scenario === 'harbors' ? ' · Ports ' + (p.portPoints ?? 0) + (p.strongestPorts ? ' (+2)' : '') : '') +
        ' · Hand ' + (p.hiddenResourceCount ?? Object.values(p.resources).reduce((a,b) => a+b, 0)) +
        ' · Cards ' + (p.hiddenDevCardCount ?? p.devCards.length))));
    if (g.status === 'finished') return panel(byId(g, g.winnerId).name + ' wins', null, ...summary);
    return h('div', { className: 'sc-game' },
      h('header', null,
        h('div', { className: 'sc-scores' }, g.turnOrder.map((seat) => {
          const p = byId(g, seat);
          const label = p.name.replace(/^Player (\\d+)$/, 'P$1');
          return button(h(Fragment, null, dot(p), h('span', null, label), p.strongestPorts && '⚓', score(p)), () => open('score'),
            { key: seat, title: p.name, className: 'sc-seat', 'aria-current': seat === active.id ? 'true' : undefined });
        })),
        h('div', { className: 'sc-heading' },
          h('b', { 'aria-live': 'polite' }, mine ? prompt : active.name + ' · ' + prompt),
          !local && button(unreadChatCount ? 'Chat •' : 'Chat', () => open('chat')),
          button(scenario.name + ' · ' + scenario.target, () => open('rules')))),
      h('main', null, h(api.Board, { gameState: g, myPlayerId: id, knightMode: tool === 'knight',
        onVertexClick: () => h(Fragment, null, pieces(g), highlights()) })),
      h('footer', null,
        h('div', { className: 'sc-row' }, h(api.Hand, props), h(api.Cards, { ...props,
          onPlayDevCard: (c) => c === 'knight' ? choose('knight') : play(c) })),
        h('div', { className: 'sc-row' },
          (phase === 'action' && !free) && h(api.Trade, { ...props, onDispatch: send }),
          mine && (initial || free > 0) && h(Fragment, null, buildChoice('road'), ocean && buildChoice('ship'),
            free > 0 && button('Done', () => send({ type: 'SKIP_ROUTES' }))),
          mine && raid && g.pirate !== null && button('Pirate off map', () => hit(null)),
          mine && build && !tool && !free && h(Fragment, null,
            Object.keys(labels).filter((k) => ocean || k !== 'ship').map(buildChoice)),
          mine && tool && !initial && !free && button('Cancel', cancel),
          (!mine || !build || !tool) && !initial && !free && !raid &&
            h(api.Dice, { ...props, onRoll: () => send({ type: 'ROLL_DICE' }) }),
          mine && build && !tool && !free && button(special ? 'Pass' : 'End', () =>
            send({ type: special ? 'PASS_SPECIAL_BUILD' : 'END_TURN' }),
            { className: 'sc-btn sc-main', 'data-end-turn': special ? undefined : '' })),
        mine && build && !tool && !free && !!movable?.length && button('Move ship', () => choose('move'))),
      mine && phase === 'discard' && h(api.Discard, { ...props, onDiscard: (cards) => send({ type: 'DISCARD_CARDS', cards }) }),
      mine && phase === 'gold' && panel('Choose a resource · ' + g.gold.filter((key) => key === id).length, null,
        ...goods.map((key) => button(h(Fragment, null, api.icons[key], key),
          () => send({ type: 'TAKE_GOLD', resource: key }), { disabled: !g.bank[key], key }))),
      victim && panel('Steal from', () => pick(null), ...victim.rivals.map((r) =>
        button(r.name, () => hit(victim.hexId, r.id), { key: r.id }))),
      card && h(api.Card, { ...props, cardType: card, onConfirm: send, onClose: () => play(null) }),
      show === 'score' && panel('Players · ' + scenario.target + ' points', close, ...summary,
        h(api.Bank, { state: g }), h('div', { className: 'sc-log' }, h(api.Log, { log: g.log, players: g.players }))),
      show === 'rules' && panel(scenario.name, close, h('p', null, scenario.hint),
        ocean && h(Fragment, null,
          h('p', null, 'Start on the mainland. A coastal start can take a ship. Change between road and ship at your own building. Both count for longest route.'),
          h('p', null, 'Move one open end per turn. New ships wait a turn. A pirate freezes ships and blocks new launches on its tile. Use a seven or a knight to move it.'),
          h('p', null, 'Gold pays a resource you choose, twice for a city.'))),
      show === 'chat' && h(api.Chat, { isOpen: true, onClose: close }),
      error && button(error + ' ×', dismissError, { className: 'sc-btn sc-error' }));
  }

  function App() {
    const state = store(), g = state.gameState;
    if (!g) return h(Lobby);
    const id = local ? state.activeHumanPlayerId : state.localPlayerId;
    if (state.awaitingDevicePass && g.status !== 'finished')
      return h(api.Pass, { player: byId(g, id), onConfirm: state.confirmHotseatSwitch });
    return h(Table, { gameState: g, me: id });
  }
  return { App, Tile, actor, reduce: (...args) => scenarioPlay(api, draw, ...args) };
}
`,styles:`.sc-game, .sc-lobby, .sc-panel {
  color: #fff5d7;
  font: 600 15px/1.3 system-ui, sans-serif;
  background: #0b2435;
  -webkit-tap-highlight-color: transparent;
}
.sc-game, .sc-lobby {
  display: flex;
  flex-direction: column;
  height: 100dvh;
  max-width: 980px;
  margin: auto;
  padding: 6px;
  gap: 6px;
}
.sc-lobby {
  max-width: 520px;
  overflow-y: auto;
  padding: 16px;
  gap: 14px;
}
.sc-lobby h1, .sc-panel h2 {
  font-size: 22px;
  font-weight: 800;
}
.sc-lobby small, .sc-summary small { color: #a7d7dc }
.sc-lobby strong, .sc-heading b { color: #ffdc85 }
.sc-lobby p, .sc-panel p { color: #d5e8ec; font-weight: 500 }
.sc-preview { flex: 1 0 160px; position: relative; min-height: 0 }
.sc-preview > div:first-child { position: absolute; inset: 0 }
.sc-row, .sc-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
}
.sc-btn, .sc-seat {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 44px;
  padding: 6px 10px;
  border: 1px solid #ffffff30;
  border-radius: 12px;
  background: linear-gradient(#26556b, #173d53);
  box-shadow: inset 0 -2px #06213366;
  font: 700 14px system-ui;
  color: #fff3cd;
  cursor: pointer;
  touch-action: manipulation;
}
.sc-btn:active, .sc-seat:active { transform: scale(.97) }
.sc-btn:disabled { opacity: .43; cursor: default }
.sc-main, .sc-btn[aria-pressed=true] {
  background: linear-gradient(#ffe091, #f6b857);
  border-color: #ffe2a5;
  color: #162f3b;
  font-weight: 800;
}
.sc-lobby .sc-main { font-size: 17px; min-height: 50px; flex-shrink: 0 }
.sc-lobby .sc-row .sc-btn { flex: 1 }
.sc-lobby .sc-shuffle { position: absolute; bottom: 5px; right: 5px }
.sc-roster {
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(2,minmax(0,1fr));
}
.sc-roster label {
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 44px;
  padding: 6px 10px;
  background: #122f46;
  border-radius: 10px;
}
.sc-roster label span { overflow-wrap: anywhere }
.sc-roster input { min-width: 0; width: 100%; background: transparent; font-size: 16px }
.sc-roster input::placeholder { color: #d3e6e7 }
.sc-roster small { display: block }
.sc-dot {
  display: inline-block;
  flex: 0 0 11px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px #ffffff70;
}
.sc-game main { flex: 1; min-height: 0 }
.sc-game .sc-heading { font-size: 13px; min-height: 38px; gap: 4px }
.sc-heading b { flex: 1; overflow-wrap: anywhere }
.sc-heading .sc-btn { min-height: 36px; padding: 4px 7px; font-size: 12px }
.sc-scores { display: flex; gap: 4px; overflow-x: auto }
.sc-seat { flex: 1; min-width: 60px; min-height: 35px; padding: 4px 6px; font-size: 12px }
.sc-seat span { white-space: nowrap; text-overflow: ellipsis; overflow: hidden }
.sc-seat[aria-current] { border-color: #ffe196; background: #604627 }
.sc-game footer { display: grid; gap: 5px; justify-items: stretch }
.sc-game footer > .sc-row { min-width: 0; justify-content: center }
.sc-game footer .sc-btn { flex: 1; min-width: 0; padding: 3px; flex-direction: column; font-size: 12px; gap: 3px }
.sc-game .sc-price, .sc-game .sc-price span { display: inline-flex; align-items: center; font-size: 10px }
.sc-price svg { width: 13px; height: 13px }
.sc-cover {
  background: #021623c9;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  z-index: 80;
}
.sc-panel {
  width: min(100%, 440px);
  max-height: 100%;
  overflow: auto;
  border-radius: 20px;
  padding: 16px;
  display: grid;
  gap: 12px;
  border: 1px solid #7196a5;
}
.sc-summary { display: grid; gap: 3px; overflow-wrap: anywhere }
.sc-summary i { margin-right: 8px }
.sc-log { height: 170px; display: flex; overflow: auto }
.sc-error { position: fixed; z-index: 130; top: 8px; left: 4%; max-width: 92%; background: #8e2b38 }
.sc-target { cursor: pointer }
.sc-target:hover circle:first-child, .sc-target:focus circle:first-child { fill: #ffe987bd }
.sc-game .hex-tile text { font-size: 17px }
@media (max-width: 520px) {
  .sc-game footer .sc-row { gap: 3px }
  .sc-game footer .sc-row:has(.sc-price) > :nth-last-child(2):not(.sc-btn) { display: none }
}
@media (max-width: 370px) {
  .sc-price svg { width: 10px; height: 12px }
  .sc-game footer .sc-btn { padding: 1px; font-size: 11px }
}
@media (max-height: 440px) and (orientation: landscape) {
  .sc-game { display: grid; grid-template-columns: minmax(0,1fr) 48%; grid-template-rows: 1fr auto }
  .sc-game main { grid-area: 1 / 1 / 3 / 2 }
  .sc-game header, .sc-game footer { min-width: 0 }
}
`};export{e as scenarioFrame};