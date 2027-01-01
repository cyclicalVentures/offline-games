import { expect, it } from 'vitest';
import { scenarioMessage } from '../src/library/scenarios/store.js';
import { draw, prepareFog, scenarioMap, shuffled } from '../src/library/scenarios/map.js';
import { traderSetup, readTraderDiscs } from '../src/library/scenarios/traders-setup.js';
import {
  actor, awardRoutes, byId, canLink, canRaid, canSettle, goods, openShip, routeLength, scenarioIdle, scenarioPlay, score,
  clothEnd, portSites, prepareTribe, prepareWorld, visiblePoints, canClaim, wonders, prepareFleet, navy, atFort, prepareFishing, fishAction, fishPayment, bootTargets, wagonSites, bridgeSites, riverTerms,
} from '../src/library/scenarios/rules.js';

function table(count = 3, seed = 17) {
  const players = Array.from({ length: count }, (_, i) => ({
    id: String(i), resources: Object.fromEntries(goods.map((k) => [k, 0])),
    devCards: [], devCardsBoughtThisTurn: [], settlementsBuilt: 0, citiesBuilt: 0, shipsBuilt: 0,
    roadsBuilt: 0, knightsPlayed: 0, islands: [],
  }));
  return {
    ...scenarioMap(count, seed), scenario: 'twin-isles', players, turnOrder: players.map((p) => p.id),
    currentPlayerId: '0', phase: 'initial_settlement', initialPlacementIndex: 0, initialPlacementRound: 1,
    status: 'initial_placement', settings: { victoryPoints: 13, gameMode: 'hotseat' },
    private: { seed: 67 }, log: [], bank: Object.fromEntries(goods.map((k) => [k, 19])),
    newShips: [], pirate: null, gold: [], largestArmyCount: 0, freeRoadsRemaining: 0,
  };
}
const testBase = {
  play: () => ({ valid: false }),
  distribute: (_, g) => expect(g.hexes.some((h) => h.type === 'gold')).toBe(false),
};
const attempt = (g, action, id = actor(g), random = draw) => scenarioPlay(testBase, random, action, id, g);
function apply(g, action, id, random) {
  const result = attempt(g, action, id, random);
  expect(result.valid, action.type + ' ' + (result.error || '')).toBe(true);
  return result.newState;
}
const playing = () => ({ ...table(), phase: 'action', status: 'playing' });
const resource = (g, key, amount, id = '0') => {
  byId(g, id).resources[key] += amount;
  g.bank[key] -= amount;
};
const place = (g, v, id = '0', type = 'settlement') => {
  v.building = { playerId: id, type };
  ++byId(g, id)[type === 'city' ? 'citiesBuilt' : 'settlementsBuilt'];
};
const home = (g) => g.vertices.find((v) => v.island === 0 && v.adjacentEdgeIds.some((i) => g.edges[i].sea.length));

it.each([3, 4, 5, 6])('keeps the mainland balanced and both crossings reachable for %i players', (count) => {
  for (let seed = 1; seed <= 40; seed++) {
    const g = scenarioMap(count, seed);
    const pips = {};
    for (const h of g.hexes) {
      if (h.island !== 0 || !h.numberToken) continue;
      (pips[h.type] ??= []).push(6 - Math.abs(h.numberToken - 7));
    }
    expect(Object.keys(pips)).toHaveLength(5);
    for (const ns of Object.values(pips)) expect(Math.abs(ns.reduce((a,b) => a+b,0) / ns.length - 3.25)).toBeLessThan(.4);
    expect(g.hexes.filter((h) => h.hasRobber)).toHaveLength(1);
    expect(g.hexes.every((h) => Number.isInteger(h.q) && Number.isInteger(h.r))).toBe(true);
    expect(g.vertices.every((v) => v.adjacentHexIds.filter((i) => [6,8].includes(g.hexes[i].numberToken)).length <= 1)).toBe(true);
    expect(g.edges.every((e) => e.sea.length + e.land.length <= 2 && e.vertexIds.every((i) =>
      g.vertices[i].adjacentEdgeIds.includes(e.id)))).toBe(true);
    const ports = g.edges.filter((e) => e.port);
    expect(new Set(ports.map((e) => e.sea[0])).size).toBe(ports.length);
    const reached = new Set(g.vertices.filter((v) => v.island === 0));
    for (const v of reached) for (const i of v.adjacentEdgeIds) {
      const edge = g.edges[i];
      if (edge.sea.length) for (const j of edge.vertexIds) reached.add(g.vertices[j]);
    }
    for (const n of [1, 2]) expect([...reached].some((v) => v.island === n &&
      v.adjacentHexIds.some((i) => g.hexes[i].type === 'gold'))).toBe(true);
  }
  expect(scenarioMap(count, 4)).toEqual(scenarioMap(count, 4));
  expect(scenarioMap(count, 4)).not.toEqual(scenarioMap(count, 5));
});

it.each([3, 4, 5, 6])('resumes both rounds of %i-seat setup with free ships and roads', (count) => {
  let g = table(count);
  expect(attempt(g, { type: 'PLACE_INITIAL_SETTLEMENT', vertexId: g.vertices.find((v) => v.island === 1).id }).valid).toBe(false);
  const order = [...g.turnOrder, ...g.turnOrder.slice().reverse()];
  for (const [i, id] of order.entries()) {
    expect(actor(g)).toBe(id);
    const kind = i < count ? 'ship' : 'road';
    const v = g.vertices.find((v) => canSettle(g, id, v) && v.adjacentEdgeIds.some((j) =>
      kind === 'road' ? g.edges[j].land.length : g.edges[j].sea.length));
    const before = structuredClone(g);
    g = apply(g, { type: 'PLACE_INITIAL_SETTLEMENT', vertexId: v.id });
    expect(before.vertices[v.id].building).toBeNull();
    const e = g.edges.find((e) => canLink(g, id, e, kind));
    const type = kind === 'ship' ? 'BUILD_SHIP' : 'BUILD_ROAD';
    const wrong = g.edges.find((e) => !e.vertexIds.includes(v.id));
    expect(attempt(g, { type, edgeId: wrong.id }).valid).toBe(false);
    g = apply(JSON.parse(JSON.stringify(g)), { type, edgeId: e.id });
    const hand = Object.values(byId(g, id).resources).reduce((a,b) => a+b);
    expect(hand).toBe(i < count ? 0 : v.adjacentHexIds.filter((k) =>
      !['desert','sea'].includes(g.hexes[k].type)).length);
  }
  expect(g.phase).toBe('roll');
  expect(g.players.every((p) => p.shipsBuilt === 1 && p.roadsBuilt === 1 && score(p) === 2)).toBe(true);
  const roll = (s) => apply(s, { type: 'ROLL_DICE' });
  expect(roll(g).lastDiceRoll).toEqual(roll(JSON.parse(JSON.stringify(g))).lastDiceRoll);
});

it('charges ships, rejects building inland and moving a new, trapped, disconnected or second ship', () => {
  let g = playing();
  const v = home(g);
  place(g,v);
  const e = g.edges.find((e) => canLink(g, '0', e, 'ship'));
  const a = { type: 'BUILD_SHIP', edgeId: e.id };
  expect(attempt(g, a).valid).toBe(false);
  resource(g,'wood',1);
  resource(g,'wool',1);
  expect(attempt(g, a, '1').valid).toBe(false);
  expect(attempt(g, { ...a, edgeId: g.edges.find((e) => !e.sea.length).id }).valid).toBe(false);
  g = apply(g,a);
  expect(g.bank.wood).toBe(19);
  expect(g.bank.wool).toBe(19);
  expect(openShip(g,'0',g.edges[e.id])).toBe(false);
  g.newShips = [];
  expect(openShip(g,'0',g.edges[e.id])).toBe(true);
  const to = g.edges.find((x) => canLink(g, '0', x, 'ship', e.id));
  const move = { type: 'MOVE_SHIP', from: e.id, edgeId: to.id };
  const detached = g.edges.find((x) => canLink(g,'0',x,'ship') && !canLink(g,'0',x,'ship',e.id));
  expect(attempt(g, { ...move, edgeId: detached.id }).valid).toBe(false);
  g.pirate = e.sea[0];
  expect(attempt(g,move).valid).toBe(false);
  g.pirate = to.sea[0];
  expect(attempt(g,move).valid).toBe(false);
  g.pirate = null;
  g = apply(g,move);
  expect(attempt(g,{...move,from:to.id,edgeId:e.id}).valid).toBe(false);
  expect(g.players[0].shipsBuilt).toBe(1);
  g.movedShip = false;
  place(g,g.vertices[to.vertexIds.find((i) => i !== v.id)]);
  expect(openShip(g,'0',g.edges[to.id])).toBe(false);
});

it('requires a transfer building, respects interruptions and awards ties only to the incumbent', () => {
  const g = playing();
  const corners = g.vertices.filter((v) => v.adjacentHexIds.includes(g.hexes.find((t) => t.island === 0 &&
    g.edges.filter((e) => e.land.includes(t.id) && e.sea.length).length >= 2).id));
  const ring = g.edges.filter((e) => e.vertexIds.every((i) => corners.includes(g.vertices[i])));
  for (const e of ring) e[e.sea.length ? 'ship' : 'road'] = { playerId:'0' };
  expect(routeLength(g,'0')).toBeLessThan(5);
  const junction = corners.find((v) => v.adjacentEdgeIds.some((i) => g.edges[i].road) &&
    v.adjacentEdgeIds.some((i) => g.edges[i].ship));
  place(g,junction);
  awardRoutes(g);
  expect(g.players[0].route).toBe(6);
  expect(g.longestRoadPlayerId).toBe('0');
  const other = g.hexes.find((h) => h.island === 2);
  for (const e of g.edges.filter((e) => e.land.includes(other.id))) e.road = { playerId:'1' };
  awardRoutes(g);
  expect(g.longestRoadPlayerId).toBe('0');
  g.longestRoadPlayerId = null;
  awardRoutes(g);
  expect(g.longestRoadPlayerId).toBeNull();
  junction.building.playerId = '2';
  awardRoutes(g);
  expect(g.longestRoadPlayerId).toBe('1');
});

it('uses free routes for either kind, preserves the correct special seat and enforces piece limits', () => {
  let g = playing();
  place(g,home(g));
  g.freeRoadsRemaining = 2;
  for (const kind of ['ship', 'road']) {
    const edgeId = g.edges.find((e) => canLink(g,'0',e,kind)).id;
    g = apply(g, { type: 'BUILD_' + kind.toUpperCase(), edgeId });
  }
  expect(g.freeRoadsRemaining).toBe(0);
  g.phase = 'special_building';
  g.specialBuildOrder = ['1','2'];
  g.specialBuildIndex = 0;
  const v = g.vertices.find((v) => !v.building && v.island === 0 && v.adjacentEdgeIds.some((i) => g.edges[i].sea.length && !g.edges[i].ship && !g.edges[i].road));
  place(g,v,'1');
  for (const key of ['wood','wool']) resource(g,key,1,'1');
  const action = { type:'BUILD_SHIP', edgeId: g.edges.find((e) => canLink(g,'1',e,'ship')).id };
  expect(attempt(g,action,'0').valid).toBe(false);
  expect(apply(g,action).newShips).toEqual(g.newShips);
  g.players[1].shipsBuilt = 15;
  expect(attempt(g,action).valid).toBe(false);
});

it('moves the pirate on seven or with a playable knight, without stealing from land', () => {
  let g = playing();
  g.phase = 'move_robber';
  const edge = g.edges.find((e) => e.sea.length && e.land.length);
  edge.ship = {playerId:'1'};
  place(g,g.vertices[edge.vertexIds[0]],'2');
  resource(g,'ore',1,'1');
  const target = { type:'MOVE_ROBBER', hexId:edge.sea[0], stealFromPlayerId:'1' };
  expect(attempt(g,{...target,stealFromPlayerId:'2'}).valid).toBe(false);
  expect(attempt(g,{...target,stealFromPlayerId:undefined}).valid).toBe(false);
  g = apply(g,target);
  expect(g.players[0].resources.ore).toBe(1);
  expect(g.phase).toBe('action');
  expect(g.hexes.some((h) => h.hasRobber)).toBe(true);
  g.phase = 'roll';
  g.players[0].devCards = ['knight','victory_point'];
  g.players[0].devCardsBoughtThisTurn = [0];
  const knight = { type: 'PLAY_KNIGHT', hexId:null };
  expect(attempt(g,knight).valid).toBe(false);
  g.players[0].devCardsBoughtThisTurn = [1];
  g = apply(g,knight);
  expect(g.players[0].devCardsBoughtThisTurn).toEqual([0]);
  expect(g.pirate).toBeNull();
  expect(g.phase).toBe('roll');
});

it('queues city and settlement gold in order, handles shortages and resumes the exact choice', () => {
  const g = playing();
  g.phase = 'roll';
  const tile = g.hexes.find((h) => h.type === 'gold');
  const points = g.vertices.filter((v) => v.adjacentHexIds.includes(tile.id));
  place(g,points[0],'0','city');
  place(g,points[3],'2');
  const roll = () => {
    const dice = [Math.floor(tile.numberToken/2), Math.ceil(tile.numberToken/2)];
    return apply(g,{ type: 'ROLL_DICE' }, '0', () => dice.shift() - 1);
  };
  let s = roll();
  expect(s.gold).toEqual(['0','0','2']);
  const take = { type:'TAKE_GOLD', resource:'wood' };
  expect(attempt(s,take,'2').valid).toBe(false);
  expect(attempt(s,{type:'END_TURN'}).valid).toBe(false);
  s = apply(s,take);
  s = apply(JSON.parse(JSON.stringify(s)), {...take,resource:'brick'});
  expect(actor(s)).toBe('2');
  expect(apply(s,take).phase).toBe('action');
  for(const k of goods) g.bank[k] = 0;
  expect(roll().phase).toBe('action');
  g.bank.ore = 1;
  expect(attempt(roll(),take).valid).toBe(false);
  expect(apply(roll(),{...take,resource:'ore'}).gold).toEqual([]);
  g.bank.ore = 19;
  tile.hasRobber = true;
  expect(roll().phase).toBe('action');
});

it('counts the first landing once per island, forbids sea settlements and finishes at 13', () => {
  const g = playing();
  const p = g.players[0];
  for(const k of goods) resource(g,k,2);
  p.citiesBuilt = 4;
  p.settlementsBuilt = 2;
  const dest = g.vertices.find((v) => v.island === 1 && v.adjacentEdgeIds.some((i) => g.edges[i].sea.length));
  g.edges[dest.adjacentEdgeIds.find((i) => g.edges[i].sea.length)].ship = {playerId:'0'};
  const build = {type:'BUILD_SETTLEMENT', vertexId:dest.id};
  expect(attempt(g,{...build,vertexId:g.vertices.find((v) => v.island === null).id}).valid).toBe(false);
  const win = apply(g,build);
  expect(win.status).toBe('finished');
  expect(win.winnerId).toBe('0');
  expect(score(win.players[0])).toBe(13);
  expect(attempt(win,build).valid).toBe(false);
  p.islands = [1];
  expect(apply(g,build).players[0].islands).toEqual([1]);
});

function shores(count,seed) {
  const g = Object.assign(table(count,seed), scenarioMap(count,seed,true,false,'coast'));
  g.scenario = 'far-shores';
  Object.assign(g.settings, {victoryPoints:14,routes:'coast',paired:count > 4});
  return g;
}

it.each([3,4,5,6])('connects all four Far Shores islands and seeds legal starts for %i seats', (n) => {
  for (let seed=0; seed<24; seed++) {
    const g = shores(n,seed);
    const tiles = g.hexes;
    expect(new Set(tiles.map((h) => h.q + '/' + h.r)).size).toBe(tiles.length);
    expect(tiles.every((h) => Number.isInteger(h.q) && Number.isInteger(h.r))).toBe(true);
    expect(tiles.filter((h) => h.type === 'gold')).toHaveLength(2);
    expect(tiles.filter((h) => h.hasRobber)).toHaveLength(1);
    expect(g.edges.filter((e) => e.port)).toHaveLength(n <= 4 ? 9 : 11);
    const reached = new Set([home(g)]);
    for (const v of reached) for (const i of v.adjacentEdgeIds) {
      if (g.edges[i].sea.length) for (const j of g.edges[i].vertexIds) reached.add(g.vertices[j]);
    }
    for (const island of [1,2,3,4]) {
      const options = [...reached].filter((v) => v.island === island);
      expect(options.length).toBeGreaterThanOrEqual(6);
      expect(options.some((v) => canSettle(g,'0',v))).toBe(false);
    }
  }
  let g = shores(n,42);
  expect(g.hexes).toEqual(shores(n,42).hexes);
  expect(g.hexes).not.toEqual(shores(n,43).hexes);
  for (let i=0; i<n*2; i++) {
    const site = g.vertices.find((v) => canSettle(g,actor(g),v) &&
      v.adjacentEdgeIds.some((k) => g.edges[k].sea.length));
    g = apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:site.id});
    const ship = g.edges.find((e) => canLink(g,actor(g),e,'ship'));
    expect(attempt(g,{type:'PLACE_INITIAL_ROAD',edgeId:ship.id}).valid).toBe(false);
    g = apply(g,{type:'BUILD_SHIP',edgeId:ship.id});
  }
  expect(g.phase).toBe('roll');
  expect(g.players.every((p) => p.shipsBuilt === 2 && score(p) === 2)).toBe(true);
});

it.each([5,6])('rotates paired actions, clears the correct ship and card flags and resumes at %i seats', (n) => {
  let g = {...shores(n,27), status:'playing',phase:'roll'};
  for (let i=0; i<n; i++) {
    expect(g.phase).toBe('roll');
    expect(actor(g)).toBe(String(i));
    expect(attempt(g,{type:'END_TURN'}).valid).toBe(false);
    g = apply(g,{type:'ROLL_DICE'},String(i),()=>1);
    g.players[i].devCardPlayedThisTurn = true;
    g.players[i].devCardsBoughtThisTurn = [0];
    g.movedShip = true;
    g.newShips = [1];
    g = apply(g,{type:'END_TURN'});
    const second = String((i+3)%n);
    expect(actor(g)).toBe(second);
    expect(g.phase).toBe('action');
    expect(g.settings.maritimeOnly).toBe(true);
    expect(g.specialBuildPhaseActive).toBeFalsy();
    expect(g.players[i].devCardPlayedThisTurn).toBe(false);
    expect(g.players[i].devCardsBoughtThisTurn).toEqual([]);
    expect(g.newShips).toEqual([]);
    expect(g.movedShip).toBe(false);
    expect(g.lastDiceRoll).toBeNull();
    const stub = {play:(_,__,state) => ({valid:true,newState:state})};
    const request = (type) => scenarioPlay(stub,draw,{type},second,g).valid;
    expect(request('OFFER_TRADE')).toBe(false);
    expect(request('ROLL_DICE')).toBe(false);
    expect(request('BANK_TRADE')).toBe(true);
    expect(attempt(g,{type:'END_TURN'},String(i)).valid).toBe(false);
    g = apply(JSON.parse(JSON.stringify(g)),{type:'END_TURN'});
    expect(g.settings.maritimeOnly).toBe(false);
    expect(g.pairLead).toBeNull();
  }
  expect(actor(g)).toBe('0');
});

it('freezes every ship between buildings even if an opponent breaks the scoring trail', () => {
  const g = {...shores(4,57),status:'playing',phase:'action'};
  const tile = g.hexes.find((h) => h.type === 'sea' &&
    g.vertices.filter((v) => v.adjacentHexIds.includes(h.id) && v.island !== null).length >= 3);
  const corner = g.vertices.find((v) => v.adjacentHexIds.includes(tile.id) && v.island !== null &&
    v.adjacentVertexIds.filter((i) => g.vertices[i].adjacentHexIds.includes(tile.id) && g.vertices[i].island !== null).length === 2);
  const ships = corner.adjacentEdgeIds.map((i) => g.edges[i]).filter((e) => e.sea.includes(tile.id));
  for (const e of ships) {
    e.ship = {playerId:'0'};
    place(g,g.vertices[e.vertexIds.find((i) => i !== corner.id)]);
  }
  expect(routeLength(g,'0')).toBe(2);
  place(g,corner,'1');
  expect(routeLength(g,'0')).toBe(1);
  expect(ships.some((e) => openShip(g,'0',e))).toBe(false);
});

it('awards the second player the win at 14, including island bonuses, before passing the dice', () => {
  let g = {...shores(6,9), status:'playing',phase:'action'};
  g = apply(g,{type:'END_TURN'});
  const p = byId(g,'3');
  Object.assign(p,{citiesBuilt:3,settlementsBuilt:1,islands:[1,2]});
  for (const k of goods) resource(g,k,1,p.id);
  const site = g.vertices.find((v) => v.island === 3);
  const edge = site.adjacentEdgeIds.map((i) => g.edges[i]).find((e) => e.sea.length);
  edge.ship = {playerId:p.id};
  const win = apply(g,{type:'BUILD_SETTLEMENT',vertexId:site.id});
  expect(score(byId(win,'3'))).toBe(14);
  expect(win.winnerId).toBe('3');
  expect(win.status).toBe('finished');
});

function seaTable(routes,count=3,seed=123) {
  const g = Object.assign(table(count,seed),scenarioMap(count,seed,true,false,routes));
  g.scenario = {shores:'new-shores',archipelago:'four-islands',fog:'fog-islands',desert:'through-desert',tribe:'forgotten-tribe',cloth:'cloth-trade',world:'new-world',wonders:'wonders',fleet:'pirate-islands'}[routes];
  Object.assign(g.settings,{routes, paired:count>4, victoryPoints:{archipelago:13,fog:12,tribe:13,world:12,wonders:10,fleet:10}[routes] ?? 14});
  if (routes === 'world') prepareWorld(g,shuffled);
  if (routes === 'wonders') for (const p of g.players) Object.assign(p,{islandValue:1,wonderLevel:0});
  return g;
}

// Land counts are in hill, forest, mountain, pasture, field, desert, gold order.
const chartCases = [
  ['shores',3,13,[4,3,4,5,4,0,2],[14,2,4,2],8],
  ['shores',4,14,[5,5,5,5,5,1,2],[19,2,5,2],9],
  ['shores',5,16,[7,7,7,7,7,2,3],[30,3,3,1,1,1,1],11],
  ['shores',6,16,[7,7,7,7,7,2,3],[30,3,3,1,1,1,1],11],
  ['desert',3,10,[3,5,4,4,4,3,2],[14,3,2,1,2],8],
  ['desert',4,12,[5,5,5,5,5,3,2],[17,3,3,2,2],9],
  ['desert',5,20,[7,7,7,7,7,5,3],[21,5,4,1,4,2,1],11],
  ['desert',6,20,[7,7,7,7,7,5,3],[21,5,4,1,4,2,1],11],
  ['archipelago',3,15,[4,4,4,4,4,0,0],[0,4,6,6,4],9],
  ['archipelago',4,12,[4,5,4,5,5,0,0],[0,4,8,7,4],9],
  ['archipelago',5,24,[6,7,6,7,6,0,0],[0,6,5,5,5,5,6],11],
  ['archipelago',6,24,[6,7,6,7,6,0,0],[0,6,5,5,5,5,6],11],
];
it.each(chartCases)('deals %s for %i with the right frame, discs, ports and reachable coasts',
  (routes,n,water,land,sizes,portCount) => {
    const first = scenarioMap(n,0,true,false,routes);
    expect(first).toEqual(scenarioMap(n,0,true,false,routes));
    for (let seed=0; seed<20; seed++) {
      const g = scenarioMap(n,seed,true,false,routes);
      const {hexes,vertices,edges} = g;
      expect(['hill','forest','mountain','pasture','field','desert','gold','sea'].map((type) =>
        hexes.filter((t) => t.type === type).length)).toEqual([...land,water]);
      expect(sizes.map((_,i) => hexes.filter((t) => t.island === i).length)).toEqual(sizes);
      expect(hexes.every((t) => Number.isInteger(t.q) && Number.isInteger(t.r))).toBe(true);
      expect(hexes.every((t) => !!t.numberToken === !['sea','desert'].includes(t.type))).toBe(true);
      expect(hexes.filter((t) => t.hasRobber)).toHaveLength(1);
      const robber = hexes.find((t) => t.hasRobber);
      if (land[5]) expect(robber.type).toBe('desert');
      else expect(robber.numberToken).toBe(12);
      if (routes === 'archipelago' && n < 5) {
        expect(hexes.filter((t) => ['pasture','forest'].includes(t.type))
          .every((t) => t.numberToken >= 4 && t.numberToken <= 10)).toBe(true);
      }
      if (routes === 'desert') {
        const belt = hexes.filter((t) => t.island === -1);
        expect(belt.every((t) => t.type === 'desert')).toBe(true);
        expect(belt).toHaveLength(n < 5 ? 3 : 5);
        if (n < 5) expect(robber.id).toBe(belt[1].id);
        expect(hexes.filter((t) => t.type === 'gold').every((t) => ![6,8].includes(t.numberToken))).toBe(true);
        expect(vertices.every((v) => canSettle({...g,phase:'initial_settlement',settings:{routes}},'0',v) ===
          v.adjacentHexIds.some((i) => hexes[i].island === 0))).toBe(true);
      }
      if (n > 4) {
        expect(hexes.filter((t) => t.island > 0)).toEqual(first.hexes.filter((t) => t.island > 0));
        if (routes === 'archipelago') expect(robber.type).toBe('pasture');
      }
      if (routes==='desert' || routes==='shores' && n<5)
        expect(vertices.every((v) => v.adjacentHexIds.filter((i) =>
          [6,8].includes(hexes[i].numberToken)).length <= 1)).toBe(true);
      expect(vertices.every((v) => v.adjacentHexIds.every((i) =>
        hexes[i].island === null || hexes[i].island === -1 || hexes[i].island === v.island))).toBe(true);
      const ports = edges.filter((e) => e.port);
      expect(ports).toHaveLength(portCount);
      expect(ports.filter((e) => e.port === 'wool')).toHaveLength(n > 4 ? 2 : 1);
      expect(ports.every((e) => e.land.length === 1 &&
        e.vertexIds.every((i) => vertices[i].harbor.type === e.port))).toBe(true);
      expect(vertices.filter((v) => v.harbor)).toHaveLength(2 * portCount);
      const coast = new Set([vertices.find((v) => v.island !== null &&
        v.adjacentEdgeIds.some((i) => edges[i].sea.length))]);
      for (const v of coast) for (const i of v.adjacentEdgeIds) {
        const e = edges[i];
        if (e.sea.length || e.frame) for (const j of e.vertexIds) coast.add(vertices[j]);
      }
      for (const [i,n] of sizes.entries()) if (n) {
        expect([...coast].some((v) => v.island === i)).toBe(true);
      }
    }
  });

it.each(chartCases)('plays both starting rounds in %s at %i seats without awarding a bonus', (routes,n) => {
  let g = seaTable(routes,n);
  if (routes === 'shores' || routes === 'desert') {
    const vertexId = g.vertices.find((v) => v.island === 1).id;
    expect(attempt(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId}).valid).toBe(false);
  }
  for (let i=0; i<2*n; i++) {
    const id = actor(g);
    const site = g.vertices.find((v) => canSettle(g,id,v) &&
      v.adjacentEdgeIds.some((k) => g.edges[k].sea.length || g.edges[k].frame));
    g = apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:site.id});
    const edge = g.edges.find((e) => canLink(g,id,e,'ship'));
    g = apply(g,{type:'BUILD_SHIP',edgeId:edge.id});
  }
  expect(g.phase).toBe('roll');
  expect(g.players.every((p) => p.shipsBuilt === 2 && !p.islands.length && score(p) === 2)).toBe(true);
  for (const p of g.players) {
    const starts = g.vertices.filter((v) => v.building?.playerId === p.id).map((v) => v.island);
    expect(new Set(starts)).toEqual(new Set(p.homeIslands ?? [0]));
  }
  g = apply(JSON.parse(JSON.stringify(g)),{type:'ROLL_DICE'},actor(g),()=>1);
  expect(g.phase).toBe('action');
  if (n > 4) expect(actor(apply(g,{type:'END_TURN'}))).toBe('3');
});

it.each([[1,1],[1,2]])('keeps islands %i and %i home for this player only, even after restore', (one,two) => {
  let g = seaTable('archipelago');
  for (let i=0; i<6; i++) {
    const island = [one,3,4,4,3,two][i];
    const v = g.vertices.find((v) => v.island === island && canSettle(g,actor(g),v));
    g = apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:v.id});
    const e = g.edges.find((e) => canLink(g,actor(g),e,'road'));
    g = apply(g,{type:'BUILD_ROAD',edgeId:e.id});
  }
  expect(g.players[0].homeIslands).toEqual(one === two ? [one] : [one,two]);
  expect(g.players[1].homeIslands).toEqual([3]);
  expect(g.players[0].islands).toEqual([]);
  g = apply(JSON.parse(JSON.stringify(g)),{type:'ROLL_DICE'},'0',()=>1);
  for (const k of goods) resource(g,k,3);
  for (const island of [two,3,3]) {
    const v = g.vertices.find((v) => v.island === island && !v.building &&
      !v.adjacentVertexIds.some((i) => g.vertices[i].building) &&
      v.adjacentEdgeIds.some((i) => g.edges[i].sea.length && !g.edges[i].ship && !g.edges[i].road));
    const link = v.adjacentEdgeIds.map((i) => g.edges[i]).find((e) => e.sea.length && !e.ship && !e.road);
    const build = {type:'BUILD_SETTLEMENT',vertexId:v.id,island:4,bonus:50};
    expect(attempt(g,build,'1').valid).toBe(false);
    link.ship = {playerId:'0'};
    g = apply(g,build);
    expect(g.players[0].islands).toEqual(island === two ? [] : [3]);
  }
  expect(score(g.players[0])).toBe(7);
  expect(g.players[1].islands).toEqual([]);
});

it.each([['shores',14],['archipelago',13]])('awards a %s landing win at exactly %i', (routes,n) => {
  const g = {...seaTable(routes,6),status:'playing',phase:'action'};
  Object.assign(g.players[0],{citiesBuilt:3,settlementsBuilt:n-13,islands:[2,3],homeIslands:[1]});
  for (const k of goods) resource(g,k,1);
  const edge = g.edges.find((e) => e.frame && g.vertices[e.vertexIds[0]].island === 4);
  const v = g.vertices[edge.vertexIds[0]];
  expect(canLink({...g,phase:'initial_road',startVertex:v.id},'0',edge,'ship')).toBe(true);
  expect(canLink({...g,phase:'initial_road',startVertex:v.id},'0',edge,'road')).toBe(true);
  edge.ship = {playerId:'0'};
  expect(canLink(g,'0',edge,'road')).toBe(false);
  const move = {type:'BUILD_SETTLEMENT',vertexId:v.id};
  const win = apply(g,move);
  expect(score(win.players[0])).toBe(n);
  expect(win.winnerId).toBe('0');
  expect(win.status).toBe('finished');
  g.players[0].citiesBuilt--;
  g.players[0].settlementsBuilt++;
  expect(apply(g,move).status).toBe('playing');
});

function ringFixture() {
  const g = {...seaTable('archipelago'),phase:'action',status:'playing'};
  const tile = g.hexes.find((h) => h.type === 'sea' &&
    g.vertices.filter((v) => v.adjacentHexIds.includes(h.id) && v.island).length === 6);
  const ring = g.edges.filter((e) => e.sea.includes(tile.id));
  const vertices = g.vertices.filter((v) => v.adjacentHexIds.includes(tile.id));
  const spurs = g.edges.filter((e) => (e.frame || e.sea.length) && !ring.includes(e) &&
    e.vertexIds.some((i) => vertices.includes(g.vertices[i])) &&
    e.vertexIds.some((i) => !vertices.includes(g.vertices[i]) && g.vertices[i].island));
  for (const e of ring) e.ship = {playerId:'0'};
  g.players[0].shipsBuilt = 6;
  return {g,tile,ring,vertices,spurs};
}
it('opens a ship loop only beside its sole building, preserving turn and pirate restrictions', () => {
  const {g,tile,ring,vertices,spurs} = ringFixture();
  const start = vertices.find((v) => spurs[0].vertexIds.includes(v.id));
  place(g,start);
  const choices = ring.filter((e) => openShip(g,'0',e));
  expect(choices).toHaveLength(2);
  expect(choices.every((e) => e.vertexIds.includes(start.id))).toBe(true);
  const move = {type:'MOVE_SHIP',from:choices[0].id,edgeId:spurs[0].id};
  expect(attempt(g,{...move,from:ring.find((e) => !choices.includes(e)).id}).valid).toBe(false);
  g.pirate = tile.id;
  expect(attempt(g,move).valid).toBe(false);
  g.pirate = null;
  g.newShips = [move.from];
  expect(attempt(g,move).valid).toBe(false);
  g.newShips = [];
  const moved = apply(g,move);
  expect(moved.edges[move.from].ship).toBeNull();
  expect(moved.edges[move.edgeId].ship.playerId).toBe('0');
  expect(moved.movedShip).toBe(true);
  expect(moved.edges.some((e) => openShip(moved,'0',e))).toBe(false);
  place(g,vertices.find((v) => v !== start && !start.adjacentVertexIds.includes(v.id)));
  expect(ring.some((e) => openShip(g,'0',e))).toBe(false);
});

it('opens the loop but leaves the feeder in place until a second building closes the line', () => {
  const {g,ring,vertices,spurs} = ringFixture();
  const feed = (e) => {
    e.ship = {playerId:'0'};
    place(g,g.vertices[e.vertexIds.find((i) => !vertices.includes(g.vertices[i]))]);
  };
  feed(spurs[0]);
  expect(openShip(g,'0',spurs[0])).toBe(false);
  expect(ring.every((e) => openShip(g,'0',e))).toBe(true);
  const gap = ring.find((e) => !e.vertexIds.some((i) => spurs[0].vertexIds.includes(i)));
  gap.ship = null;
  expect(ring.filter((e) => openShip(g,'0',e))).toHaveLength(2);
  gap.ship = {playerId:'0'};
  feed(spurs[1]);
  expect(ring.some((e) => openShip(g,'0',e))).toBe(false);
});

function fogTable(n=3,seed=21) {
  const g = seaTable('fog',n,seed);
  prepareFog(g);
  return g;
}

const faces = ['sea','hill','forest','mountain','pasture','field','desert','gold','fog'];
const terrainCounts = (tiles) => faces.map((type) => tiles.filter((t) => t === type).length);

it.each([3,4,5,6])('uses separate public boards and private discovery supplies at %i seats', (n) => {
  const g = fogTable(n);
  const {tiles,numbers} = g.private.fog;
  expect(terrainCounts(g.hexes.map((h) => h.type))).toEqual(n===3 ? [16,2,4,2,4,2,0,0,12] :
    n===4 ? [13,3,4,3,4,3,0,0,12] : [14,5,5,4,5,5,0,0,18]);
  expect(terrainCounts(tiles)).toEqual(n<5 ? [2,2,1,2,1,2,0,2,0] : [3,2,2,3,2,2,1,3,0]);
  expect([...numbers].sort((a,b) => a-b)).toEqual(n===3 ? [3,3,4,5,6,8,9,10,11,12] :
    n===4 ? [3,4,5,6,8,9,10,11,11,12] : [2,2,3,3,4,5,5,6,8,9,10,11,11,12]);
  const robber = g.hexes.filter((h) => h.hasRobber);
  expect(robber).toHaveLength(1);
  expect(robber[0].numberToken).toBe(12);
  if (n>4) expect(robber[0].type).toBe('field');
  const ports = g.edges.filter((e) => e.port);
  expect(ports).toHaveLength(n===3 ? 8 : n===4 ? 9 : 11);
  expect(ports.every((e) => e.land.length === 1)).toBe(true);
  expect(g.vertices.filter((v) => v.harbor)).toHaveLength(ports.length * 2);
  expect(g.hexes.filter((h) => h.type === 'fog').every((h) => h.numberToken == null && h.island == null &&
    !canRaid(g,h.id) && g.edges.filter((e) => e.fog?.includes(h.id)).length === 6)).toBe(true);
  const other = fogTable(n);
  expect(other).toEqual(g);
  other.private = {seed:345};
  prepareFog(other);
  expect(other.private.fog).not.toEqual(g.private.fog);
  expect(other.hexes).toEqual(g.hexes);
  const onWater = g.edges.find((e) => e.fog?.length === 2);
  const setup = {...g,phase:'initial_road',startVertex:onWater.vertexIds[0]};
  for (const kind of ['road','ship']) expect(canLink(setup,'0',onWater,kind)).toBe(false);
});

function fogEdge(g) {
  const edge = g.edges.find((e) => e.sea.length && e.vertexIds.some((i) => g.vertices[i].island) &&
    e.vertexIds.some((i) => g.vertices[i].adjacentHexIds.some((j) => g.hexes[j].type === 'fog')));
  const origin = edge.vertexIds.find((i) => g.vertices[i].island);
  const dest = edge.vertexIds.find((i) => i !== origin);
  const tile = g.vertices[dest].adjacentHexIds.find((i) => g.hexes[i].type === 'fog');
  return {origin,dest,tile,edgeId:edge.id};
}

it.each(['gold','field','desert','sea'])('reveals %s from a starting ship and resumes exactly once', (type) => {
  let g = fogTable(6);
  const {origin,dest,tile,edgeId} = fogEdge(g);
  const stock = g.private.fog;
  const i = stock.tiles.indexOf(type);
  [stock.tiles[i],stock.tiles[17]] = [stock.tiles[17],stock.tiles[i]];
  g = apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:origin});
  const build = {type:'BUILD_SHIP',edgeId,resource:'ore',hexId:0};
  expect(attempt(g,build,'1').valid).toBe(false);
  const after = apply(JSON.parse(JSON.stringify(g)),build);
  expect(after.private.fog).toEqual(apply(g,build).private.fog);
  expect(after.private.fog.tiles).toHaveLength(17);
  expect(after.hexes[tile].type).toBe(type);
  const productive = type === 'field' || type === 'gold';
  expect(after.private.fog.numbers).toHaveLength(productive ? 13 : 14);
  expect(after.hexes[tile].numberToken).toBe(productive ? stock.numbers.at(-1) : null);
  expect(after.vertices[dest].island).toBe(type === 'sea' ? null : 0);
  expect(after.edges.filter((e) => e[type === 'sea' ? 'sea' : 'land'].includes(tile))).toHaveLength(6);
  expect(after.edges.some((e) => e.fog?.includes(tile))).toBe(false);
  expect(after.players[0].resources.wheat).toBe(Number(type === 'field'));
  expect(after.players[0].resources.ore).toBe(0);
  expect(after.hexes.filter((h) => h.hasRobber)).toHaveLength(1);
  expect(canRaid(after,tile)).toBe(true);
  g = after;
  if (type === 'gold') {
    expect(actor(g)).toBe('0');
    expect(g.phase).toBe('gold');
    const choose = {type:'TAKE_GOLD',resource:'brick'};
    for (const move of [build,{type:'SKIP_ROUTES'},{type:'END_TURN'},{type:'ROLL_DICE'}])
      expect(attempt(g,move).valid).toBe(false);
    expect(attempt(g,choose,'1').valid).toBe(false);
    g = apply(JSON.parse(JSON.stringify(g)),choose);
    expect(g.players[0].resources.brick).toBe(1);
    expect(attempt(g,choose,'0').valid).toBe(false);
  }
  expect(actor(g)).toBe('1');
  expect(g.phase).toBe('initial_settlement');
  expect(canSettle(g,'1',g.vertices[dest])).toBe(false);
  expect(g.players[0].islands).toEqual([]);
});

it('connects a revealed coast, settles it without a bonus, then interrupts free roads for a gold choice', () => {
  let g = {...fogTable(),status:'playing',phase:'action'};
  const {origin,dest,tile,edgeId} = fogEdge(g);
  const approach = g.edges.find((e) => e.vertexIds.includes(origin) && e.id !== edgeId && e.sea.length);
  place(g,g.vertices[approach.vertexIds.find((i) => i !== origin)]);
  approach.ship = {playerId:'0'};
  g.players[0].shipsBuilt = 1;
  g.private.fog.tiles = ['gold','forest'];
  g.private.fog.numbers = [5,6];
  for (const k of goods) resource(g,k,2);
  g = apply(g,{type:'BUILD_SHIP',edgeId});
  expect(g.hexes[tile]).toMatchObject({type:'forest',numberToken:6});
  // One wood paid and one wood received for discovery.
  expect(g.players[0].resources.wood).toBe(2);
  expect(g.players[0].resources.wool).toBe(1);
  expect(g.newShips).toEqual([edgeId]);
  const coastal = g.vertices[dest].adjacentEdgeIds.map((i) => g.edges[i]).find((e) => e.land.includes(tile));
  expect(canSettle(g,'0',g.vertices[dest])).toBe(true);
  expect(canLink(g,'0',coastal,'road')).toBe(false);
  g = apply(g,{type:'BUILD_SETTLEMENT',vertexId:dest});
  expect(g.players[0].islands).toEqual([]);
  expect(score(g.players[0])).toBe(2);
  g.freeRoadsRemaining = 2;
  const road = g.edges.find((e) => canLink(g,'0',e,'road') && e.vertexIds.some((i) =>
    g.vertices[i].adjacentHexIds.some((j) => g.hexes[j].type === 'fog')));
  g = apply(g,{type:'BUILD_ROAD',edgeId:road.id});
  expect(g.phase).toBe('gold');
  expect(g.freeRoadsRemaining).toBe(1);
  expect(attempt(g,{type:'SKIP_ROUTES'}).valid).toBe(false);
  expect(attempt(g,{type:'END_TURN'}).valid).toBe(false);
  g = apply(JSON.parse(JSON.stringify(g)),{type:'TAKE_GOLD',resource:'wheat'});
  expect(g.phase).toBe('action');
  expect(g.freeRoadsRemaining).toBe(1);
  expect(apply(g,{type:'SKIP_ROUTES'}).freeRoadsRemaining).toBe(0);
});

it('discovers from a moved ship once and keeps Auto-end off when that move remains legal', () => {
  let g = {...fogTable(),status:'playing',phase:'action'};
  const {origin,edgeId,tile} = fogEdge(g);
  const v = g.vertices[origin];
  place(g,v);
  const from = v.adjacentEdgeIds.find((i) => i !== edgeId && g.edges[i].sea.length);
  g.edges[from].ship = {playerId:'0'};
  g.players[0].shipsBuilt = 1;
  g.private.fog.tiles = ['field'];
  g.private.fog.numbers = [10];
  g.bank.wheat = 0;
  expect(scenarioIdle(g,g.players[0])).toBe(false);
  const move = {type:'MOVE_SHIP',from,edgeId};
  g.pirate = g.edges[edgeId].sea[0];
  expect(attempt(g,move).valid).toBe(false);
  g.pirate = null;
  g = apply(g,move);
  expect(g.hexes[tile]).toMatchObject({type:'field',numberToken:10});
  expect(g.players[0].resources.wheat).toBe(0);
  expect(g.private.fog).toEqual({tiles:[],numbers:[]});
  expect(scenarioIdle(g,g.players[0])).toBe(true);
  expect(attempt(g,{...move,edgeId:from,from:edgeId}).valid).toBe(false);
});

it.each([3,4,5,6])('finishes Fog Islands at 12 from a regular build at %i seats', (n) => {
  const g = {...fogTable(n),phase:'action',status:'playing'};
  Object.assign(g.players[0],{citiesBuilt:4,settlementsBuilt:2,devCards:['victory_point']});
  const {origin,edgeId} = fogEdge(g);
  g.edges[edgeId].ship = {playerId:'0'};
  for (const k of goods) resource(g,k,1);
  const win = apply(g,{type:'BUILD_SETTLEMENT',vertexId:origin});
  expect(score(win.players[0])).toBe(12);
  expect(win.winnerId).toBe('0');
  expect(win.status).toBe('finished');
});

it.each([3,4,5,6])('crosses between desert tiles, saves the road and scores the far side at %i seats', (n) => {
  let g = seaTable('desert',n);
  const belt = g.edges.find((e) => e.land.length === 2 &&
    e.land.every((i) => g.hexes[i].type === 'desert') && e.vertexIds.some((i) => g.vertices[i].island === 0));
  const start = belt.vertexIds.find((i) => g.vertices[i].island === 0);
  const across = belt.vertexIds.find((i) => i !== start);
  expect(g.vertices[across].island).toBeGreaterThan(0);
  expect(attempt(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:across}).valid).toBe(false);
  g = apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:start});
  expect(attempt(g,{type:'BUILD_SHIP',edgeId:belt.id}).valid).toBe(false);
  g = apply(g,{type:'BUILD_ROAD',edgeId:belt.id});
  Object.assign(g,{phase:'action',status:'playing',currentPlayerId:'0'});
  for (const k of goods) resource(g,k,2);
  expect(attempt(g,{type:'BUILD_SETTLEMENT',vertexId:across}).valid).toBe(false);
  const next = g.edges.find((e) => e.vertexIds.includes(across) && canLink(g,'0',e,'road') &&
    e.vertexIds.every((i) => g.vertices[i].island === g.vertices[across].island));
  g = apply(g,{type:'BUILD_ROAD',edgeId:next.id});
  const site = next.vertexIds.find((i) => i !== across);
  const action = {type:'BUILD_SETTLEMENT',vertexId:site,island:99};
  const landed = apply(JSON.parse(JSON.stringify(g)),action);
  expect(landed.players[0].islands).toEqual([g.vertices[across].island]);
  expect(score(landed.players[0])).toBe(4);
  expect(landed.players[0].resources.wood).toBe(0);
  expect(landed.players[0].resources.brick).toBe(0);
  const p = g.players[0];
  // Another seat's visit does not exhaust the bonus. A return by this seat does.
  g.players[1].islands = landed.players[0].islands;
  Object.assign(p,{settlementsBuilt:3,citiesBuilt:4});
  const win = apply(g,action);
  expect(score(win.players[0])).toBe(14);
  expect(win.winnerId).toBe(p.id);
  p.islands = landed.players[0].islands;
  p.citiesBuilt = 2;
  const revisit = apply(g,action);
  expect(revisit.players[0].islands).toEqual(p.islands);
  expect(score(revisit.players[0])).toBe(10);
});

it('allows a connected desert-only site after setup without a regional reward', () => {
  const g = seaTable('desert',6);
  const v = g.vertices.find((v) => v.island === -1);
  expect(canSettle(g,'0',v)).toBe(false);
  Object.assign(g,{phase:'action',status:'playing'});
  for (const k of goods) resource(g,k,1);
  const e = v.adjacentEdgeIds.map((i) => g.edges[i]).find((e) => e.land.length);
  e.road = {playerId:'0'};
  const after = apply(g,{type:'BUILD_SETTLEMENT',vertexId:v.id});
  expect(after.players[0].islands).toEqual([]);
  expect(score(after.players[0])).toBe(1);
});

function tribeTable(n=3) {
  const g = seaTable('tribe',n);
  const deck = Array.from({length:n > 4 ? 34 : 25},(_,i) => i%2 ? 'knight' : 'monopoly');
  prepareTribe(g,deck);
  return {g,deck};
}
it.each([3,4,5,6])('sets up numbered land and hidden coastal rewards at %i seats', (n) => {
  let {g,deck} = tribeTable(n);
  const big = n>4;
  expect(terrainCounts(g.hexes.map((h) => h.type))).toEqual(big ?
    [22,7,7,6,7,7,4,3,0] : [19,5,5,5,5,5,3,2,0]);
  expect(g.hexes.filter((h) => h.numberToken)).toHaveLength(big ? 29 : 18);
  expect(g.hexes[g.pirate].type).toBe('sea');
  expect(g.hexes.filter((h) => h.hasRobber).map((h) => h.type)).toEqual(['desert']);
  const markers = g.edges.filter((e) => e.reward);
  expect(markers).toHaveLength(big ? 24 : 18);
  expect(markers.every((e) => e.frame && !e.port && e.land.length === 1)).toBe(true);
  expect(markers.filter((e) => e.reward === 'point')).toHaveLength(big ? 10 : 8);
  expect(markers.filter((e) => e.reward === 'generic')).toHaveLength(big ? 3 : 1);
  expect(markers.filter((e) => goods.includes(e.reward)).map((e) => e.reward).sort()).toEqual([...goods].sort());
  const cards = markers.filter((e) => e.reward === 'card');
  expect(cards).toHaveLength(big ? 6 : 4);
  expect(Object.keys(g.private.coastalCards)).toEqual(cards.map((e) => String(e.id)));
  expect(g.devCardDeckCount).toBe(deck.length);
  expect(deck.length).toBe((big ? 34 : 25)-cards.length);
  for (const h of g.hexes) {
    if (h.type !== 'sea') expect(canRaid(g,h.id)).toBe(!!h.numberToken);
  }
  for (let i=0; i<2*n; ++i) {
    const v = g.vertices.find((v) => canSettle(g,actor(g),v));
    expect(v.island).toBe(0);
    g = apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:v.id});
    const road = g.edges.find((e) => canLink(g,actor(g),e,'road'));
    g = apply(g,{type:'BUILD_ROAD',edgeId:road.id});
  }
  expect(g.phase).toBe('roll');
  expect(g.players.every((p) => score(p) === 2 && !p.heldPorts.length)).toBe(true);
  const outer = g.vertices.find((v) => v.island > 0);
  g.edges[outer.adjacentEdgeIds[0]].ship = {playerId:'0'};
  expect(canSettle({...g,phase:'action'},'0',outer)).toBe(false);
});

function prize(g,key) {
  const e = g.edges.find((e) => e.reward === key);
  const links = e.vertexIds.flatMap((i) => g.vertices[i].adjacentEdgeIds.map((j) => g.edges[j]))
    .filter((s) => s.id !== e.id && (s.sea.length || s.frame));
  // Some port sites sit between two other prizes. Model an already collected approach.
  const link = links.find((s) => !s.reward) ?? links[0];
  delete link.reward;
  delete g.private.coastalCards[link.id];
  link.ship = {playerId:'0'};
  ++g.players[0].shipsBuilt;
  for (const k of ['wood','wool']) resource(g,k,1);
  return {type:'BUILD_SHIP',edgeId:e.id};
}
it('takes a hidden card once and applies the development-card timing and private win rules', () => {
  const {g} = tribeTable();
  Object.assign(g,{status:'playing',phase:'action'});
  const build = prize(g,'card');
  g.private.coastalCards[build.edgeId] = 'knight';
  const taken = apply(g,{...build,reward:'point',card:'victory_point'});
  expect(taken.players[0].devCards).toEqual(['knight']);
  expect(taken.players[0].devCardsBoughtThisTurn).toEqual([0]);
  expect(taken.players[0].seaPoints).toBe(0);
  expect(taken.devCardDeckCount).toBe(g.devCardDeckCount);
  expect(taken.private.coastalCards[build.edgeId]).toBeUndefined();
  expect(taken.edges[build.edgeId].reward).toBeUndefined();
  expect(attempt(taken,{type:'PLAY_KNIGHT',hexId:null}).valid).toBe(false);
  expect(taken.log.some((line) => line.text.includes('knight'))).toBe(false);
  g.private.coastalCards[build.edgeId] = 'victory_point';
  Object.assign(g.players[0],{citiesBuilt:4,settlementsBuilt:4});
  const win = apply(g,build);
  expect(win.winnerId).toBe('0');
  expect(score(win.players[0])).toBe(13);
  expect(visiblePoints(win.players[0])).toBe(12);
});

it('collects a token on relocation exactly once and finishes at 13', () => {
  const {g} = tribeTable(6);
  Object.assign(g,{status:'playing',phase:'action'});
  const {edgeId} = prize(g,'point');
  const start = home(g);
  place(g,start);
  const from = g.edges.find((e) => e.vertexIds.includes(start.id) && canLink(g,'0',e,'ship'));
  from.ship = {playerId:'0'};
  ++g.players[0].shipsBuilt;
  const move = {type:'MOVE_SHIP',from:from.id,edgeId};
  const took = apply(g,move);
  expect(took.players[0].seaPoints).toBe(1);
  expect(took.edges[edgeId].reward).toBeUndefined();
  const back = apply({...took,movedShip:false},{...move,from:edgeId,edgeId:from.id});
  expect(apply({...back,movedShip:false},move).players[0].seaPoints).toBe(1);
  Object.assign(g.players[0],{citiesBuilt:4,settlementsBuilt:4});
  expect(apply(g,move).winnerId).toBe('0');
});

it('requires a legal port before continuing a free route and preserves it through a save', () => {
  const {g} = tribeTable();
  Object.assign(g,{status:'playing',phase:'action',freeRoadsRemaining:2});
  const v = home(g);
  place(g,v);
  const build = prize(g,'generic');
  const take = apply(g,build);
  expect(take.phase).toBe('place_port');
  expect(take.players[0].heldPorts).toEqual(['generic']);
  expect(scenarioIdle(take,take.players[0])).toBe(false);
  const sites = portSites(take,'0');
  expect(sites.length).toBeGreaterThan(0);
  const placePort = {type:'PLACE_PORT',port:'generic',edgeId:sites[0].id};
  for (const a of [{type:'END_TURN'},{type:'SKIP_ROUTES'},{type:'ROLL_DICE'},build,
    {...placePort,port:'wheat'},{...placePort,edgeId:build.edgeId}]) expect(attempt(take,a).valid).toBe(false);
  expect(attempt(take,placePort,'1').valid).toBe(false);
  const after = apply(JSON.parse(JSON.stringify(take)),placePort);
  expect(after.phase).toBe('action');
  expect(after.players[0].heldPorts).toEqual([]);
  expect(after.edges[sites[0].id].port).toBe('generic');
  expect(after.vertices[v.id].harbor).toEqual({type:'generic'});
  expect(portSites(after,'0')).toEqual([]);
  expect(after.freeRoadsRemaining).toBe(1);
  expect(attempt(after,placePort).valid).toBe(false);
});

it('keeps an unusable port until a new coastal building offers space', () => {
  const {g} = tribeTable();
  Object.assign(g,{status:'playing',phase:'action'});
  const held = apply(g,prize(g,'wood'));
  expect(held.players[0].heldPorts).toEqual(['wood']);
  expect(held.phase).toBe('action');
  const v = home(held);
  held.edges[v.adjacentEdgeIds.find((i) => held.edges[i].sea.length)].ship = {playerId:'0'};
  for (const k of goods) resource(held,k,1);
  const built = apply(held,{type:'BUILD_SETTLEMENT',vertexId:v.id});
  expect(built.phase).toBe('place_port');
  const placed = apply(built,{type:'PLACE_PORT',port:'wood',edgeId:portSites(built,'0')[0].id});
  expect(placed.vertices[v.id].harbor.type).toBe('wood');
  expect(placed.players[0].heldPorts).toEqual([]);
});

function clothTable(n=3) {
  const g = seaTable('cloth',n);
  g.clothSupply = 10;
  for (const p of g.players) p.fabric = 0;
  return g;
}
it.each([3,4,5,6])('allows three placements in order at %i seats and pays only the third', (n) => {
  let g = clothTable(n);
  const villages = g.vertices.filter((v) => v.village);
  expect(villages).toHaveLength(n < 5 ? 8 : 12);
  expect(villages.every((v) => v.island > 0 && v.village.left === 5 && !canSettle(g,'0',v))).toBe(true);
  expect(terrainCounts(g.hexes.map((h) => h.type))).toEqual(n < 5 ?
    [18,3,4,4,4,5,2,2,0] : [24,4,6,5,5,6,4,2,0]);
  expect(g.hexes.filter((h) => h.hasRobber).map((h) => h.numberToken)).toEqual([n < 5 ? 12 : 11]);
  expect(g.hexes[g.pirate].type).toBe('sea');
  expect(g.edges.filter((e) => e.port)).toHaveLength(n < 5 ? 9 : 11);
  const sequence = [...g.turnOrder,...[...g.turnOrder].reverse(),...g.turnOrder];
  for (const [i,id] of sequence.entries()) {
    expect(actor(g)).toBe(id);
    const round = Math.floor(i/n)+1;
    expect(g.initialPlacementRound).toBe(round);
    const site = g.vertices.find((v) => canSettle(g,id,v));
    const expected = round === 3 ? site.adjacentHexIds.filter((j) => g.hexes[j].numberToken).length : 0;
    g = apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:site.id});
    expect(Object.values(byId(g,id).resources).reduce((a,b) => a+b,0)).toBe(expected);
    const road = g.edges.find((e) => canLink(g,id,e,'road'));
    g = apply(g,{type:'BUILD_ROAD',edgeId:road.id});
    if (i===2*n-1) g=JSON.parse(JSON.stringify(g));
  }
  expect(g.phase).toBe('roll');
  expect(actor(g)).toBe('0');
  expect(g.players.every((p) => score(p) === 3)).toBe(true);
  expect(g.vertices.filter((v) => v.building).every((v) => v.island === 0)).toBe(true);
});

function linkedCloth(n=3) {
  let g = {...clothTable(n),status:'playing',phase:'action'};
  const v = g.vertices.find((v) => v.village);
  const edge = v.adjacentEdgeIds.map((i) => g.edges[i]).find((e) =>
    e.vertexIds.some((j) => g.vertices[j].island === 0));
  const home = g.vertices[edge.vertexIds.find((i) => i !== v.id)];
  place(g,home);
  g.freeRoadsRemaining=1;
  g = apply(g,{type:'BUILD_SHIP',edgeId:edge.id});
  return {g,site:v.id,ship:edge.id};
}
it('anchors the line to a village while allowing extensions, with no second discovery payment', () => {
  const {g,site,ship} = linkedCloth();
  const v = g.vertices[site];
  expect(v.village.partners).toEqual(['0']);
  expect(v.village.left).toBe(4);
  expect(g.players[0].fabric).toBe(1);
  expect(score(g.players[0])).toBe(1);
  g.newShips = [];
  expect(openShip(g,'0',g.edges[ship])).toBe(false);
  expect(canSettle(g,'0',v)).toBe(false);
  const extension = v.adjacentEdgeIds.map((i) => g.edges[i]).find((e) => canLink(g,'0',e,'ship'));
  g.freeRoadsRemaining=1;
  const more = apply(g,{type:'BUILD_SHIP',edgeId:extension.id});
  expect(more.players[0].fabric).toBe(1);
  more.newShips = [];
  expect(openShip(more,'0',more.edges[extension.id])).toBe(true);
  const ring = more.edges.filter((e) => e.sea.includes(more.pirate));
  for (const edge of ring) edge.ship = {playerId:'0'};
  expect(routeLength(more,'0')).toBeGreaterThanOrEqual(6);
  awardRoutes(more);
  expect(more.players[0].hasLongestRoad).toBeFalsy();
});

it('pays everyone on the last village roll, draws shortages from reserve, then stops', () => {
  const {g,site} = linkedCloth();
  const v = g.vertices[site].village;
  Object.assign(v,{partners:['0','1','2'],left:1});
  const roll = (s) => {
    const dice=[Math.floor(v.number/2),Math.ceil(v.number/2)];
    return apply({...s,phase:'roll'},{type:'ROLL_DICE'},'0',()=>dice.shift()-1);
  };
  const after = roll(g);
  expect(after.players.map((p) => p.fabric)).toEqual([2,1,1]);
  expect(after.clothSupply).toBe(8);
  expect(after.vertices[site].village.left).toBe(0);
  expect(score(after.players[0])).toBe(2);
  const dry = roll(JSON.parse(JSON.stringify(after)));
  expect(dry.players.map((p) => p.fabric)).toEqual([2,1,1]);
  expect(dry.clothSupply).toBe(8);
  g.clothSupply=0;
  expect(roll(g).players.map((p) => p.fabric)).toEqual([2,0,0]);
});

it('unlocks pirate choice only for connected players and steals either cloth or one resource from an adjacent ship', () => {
  const {g,ship} = linkedCloth();
  const water = g.edges[ship].sea[0];
  const rival = g.edges.find((e) => e.sea.includes(water) && !e.ship);
  rival.ship = {playerId:'1'};
  g.phase='move_robber';
  g.players[1].fabric=2;
  resource(g,'ore',1,'1');
  const move = {type:'MOVE_ROBBER',hexId:water,stealFromPlayerId:'1'};
  const locked = {...g,currentPlayerId:'1'};
  expect(canRaid(locked,null)).toBe(false);
  expect(canRaid(locked,water)).toBe(false);
  expect(attempt(locked,{...move,stealFromPlayerId:'0'}).valid).toBe(false);
  expect(g.hexes.filter((h) => h.island > 0).every((h) => !canRaid(g,h.id))).toBe(true);
  expect(attempt(g,{...move,stealCloth:true,stealFromPlayerId:'2'}).valid).toBe(false);
  const fabric = apply(g,{...move,stealCloth:true});
  expect(fabric.players.map((p) => p.fabric)).toEqual([2,1,0]);
  expect(fabric.players[1].resources.ore).toBe(1);
  const card = apply(g,move);
  expect(card.players[0].resources.ore).toBe(1);
  expect(card.players[1].fabric).toBe(2);
  g.players[1].fabric=0;
  expect(attempt(g,{...move,stealCloth:true}).valid).toBe(false);
  expect(canRaid(g,null)).toBe(true);
});

it.each([3,6])('ends on the fifth dry village at turn end with cloth tiebreaks at %i seats', (n) => {
  const g = {...clothTable(n),phase:'action',status:'playing'};
  const villages = g.vertices.filter((v) => v.village);
  for (const v of villages.slice(0,4)) v.village.left=0;
  expect(clothEnd(g)).toBe(false);
  villages[4].village.left=0;
  expect(clothEnd(g)).toBe(true);
  expect(scenarioIdle(g,g.players[0])).toBe(false);
  Object.assign(g.players[0],{citiesBuilt:2,fabric:2});
  Object.assign(g.players[1],{citiesBuilt:1,fabric:5,devCards:['victory_point']});
  expect(score(g.players[0])).toBe(score(g.players[1]));
  const end = apply(g,{type:'END_TURN'});
  expect(end.winnerId).toBe('1');
  expect(end.status).toBe('finished');
  g.players[2].settlementsBuilt=5;
  g.players[2].devCards=['victory_point'];
  expect(apply(g,{type:'END_TURN'}).winnerId).toBe('2');
});

it('defers off-turn cloth points and awards an active player a 14-point win', () => {
  const {g,site}=linkedCloth();
  const village=g.vertices[site].village;
  const dice = () => {
    const d=[Math.floor(village.number/2),Math.ceil(village.number/2)];
    return apply({...g,phase:'roll'},{type:'ROLL_DICE'},'0',()=>d.shift()-1);
  };
  village.partners.push('1');
  Object.assign(g.players[1],{citiesBuilt:4,settlementsBuilt:5,fabric:1});
  expect(dice().status).toBe('playing');
  Object.assign(g.players[0],{citiesBuilt:4,settlementsBuilt:5});
  expect(dice().winnerId).toBe('0');
});

it.each([3,4,5,6])('deals seeded New World coasts and exact terrain and token pools for %i seats', (n) => {
  const big = n>4;
  const pool = big ? [7,7,7,7,7,3,4,21] : [4,5,4,5,5,0,0,19];
  const counts = big ? [2,3,4,5,5,5,5,4,4,2] : [1,3,3,3,2,2,3,3,2,1];
  const map = (seed) => scenarioMap(n,seed,true,false,'world');
  expect(map(1)).toEqual(map(1));
  for (let seed=0;seed<40;seed++) {
    const {hexes,vertices,edges,pirate} = map(seed);
    expect(['hill','forest','mountain','pasture','field','desert','gold','sea']
      .map((k) => hexes.filter((h) => h.type===k).length)).toEqual(pool);
    expect([2,3,4,5,6,8,9,10,11,12].map((num) => hexes.filter((h) => h.numberToken===num).length)).toEqual(counts);
    expect(pirate).toBeNull();
    expect(hexes.some((h) => h.hasRobber)).toBe(false);
    const ids = new Set(hexes.filter((h) => h.type!=='sea').map((h) => h.island));
    expect(ids.size).toBeGreaterThanOrEqual(1);
    const hot = (h) => [6,8].includes(h.numberToken);
    expect(hexes.some((h) => hot(h) && h.type==='gold')).toBe(false);
    expect(edges.some((e) => e.land.filter((i) => hot(hexes[i])).length>1)).toBe(false);
    expect(vertices.some((v) => v.adjacentHexIds.some((i) => hexes[i].island && hexes[i].island!==v.island))).toBe(false);
    for (const id of ids) {
      const tiles = hexes.filter((h) => h.island===id);
      const seen = new Set([tiles[0].id]);
      for (const i of seen) for (const e of edges) if (e.land.includes(i)) e.land.forEach((j) => seen.add(j));
      expect(seen.size).toBe(tiles.length);
    }
  }
});

function draftPorts(n,seed=123) {
  let g = seaTable('world',n,seed);
  const ports = n>4 ? 11 : 10;
  for (let i=0;i<ports;i++) {
    const id = actor(g);
    expect(id).toBe(g.turnOrder[i%n]);
    expect(g.phase).toBe('place_port');
    const sites = portSites(g,id);
    const edge = sites.find((e) => i ? e.sea.length : e.frame) ?? sites[0];
    const move = {type:'PLACE_PORT',port:g.portDraw,edgeId:edge.id};
    if (!i) {
      expect(scenarioIdle(g,byId(g,id))).toBe(false);
      expect(attempt(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:edge.vertexIds[0]}).valid).toBe(false);
      expect(attempt(g,{type:'ROLL_DICE'}).valid).toBe(false);
      expect(attempt(g,{...move,port:'other'}).valid).toBe(false);
      expect(attempt(g,move,'1').valid).toBe(false);
      for (const e of [g.edges.find((e) => e.land.length===2),g.edges.find((e) => !e.land.length)])
        expect(attempt(g,{...move,edgeId:e.id}).valid).toBe(false);
    }
    const next = apply(JSON.parse(JSON.stringify(g)),move);
    expect(next.edges[edge.id].port).toBe(g.portDraw);
    if (i<ports-1) {
      const neighbor = sites.find((e) => e!==edge && e.vertexIds.some((j) => edge.vertexIds.includes(j)));
      if (neighbor) expect(attempt(next,{type:'PLACE_PORT',edgeId:neighbor.id,port:next.portDraw}).valid).toBe(false);
    }
    g = next;
  }
  expect(g.phase).toBe('initial_settlement');
  expect(actor(g)).toBe('0');
  expect(g.portDraw).toBeUndefined();
  expect(g.private.portStack).toEqual([]);
  expect(g.vertices.filter((v) => v.harbor)).toHaveLength(2*ports);
  expect(g.edges.filter((e) => e.port).map((e) => e.port).sort())
    .toEqual([...goods,...Array(5).fill('generic'),...(n>4 ? ['wool'] : [])].sort());
  return g;
}

it.each([3,4,5,6])('restores a %i-seat port draft then opens on one or two personal home islands', (n) => {
  let g = draftPorts(n);
  const homes = g.players.map(() => new Set());
  const gold = g.hexes.find((h) => h.type==='gold');
  for (let i=0;i<n*2;i++) {
    const id = actor(g);
    const choices = g.vertices.filter((v) => canSettle(g,id,v));
    const nearGold = (v) => v.adjacentHexIds.includes(gold?.id);
    const v = gold && i===n ? choices.find(nearGold) : choices.find((v) => !nearGold(v) &&
      !v.adjacentVertexIds.some((j) => nearGold(g.vertices[j])));
    homes[Number(id)].add(v.island);
    g = apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:v.id});
    const edge = g.edges.find((e) => canLink(g,id,e,'road'));
    g = apply(g,{type:'BUILD_ROAD',edgeId:edge.id});
    if (gold && i===n) {
      expect(g.phase).toBe('gold');
      expect(actor(g)).toBe(id);
      expect(attempt(g,{type:'END_TURN'}).valid).toBe(false);
    }
    while (g.phase==='gold') g = apply(JSON.parse(JSON.stringify(g)),{type:'TAKE_GOLD',resource:'wood'});
  }
  expect(g.phase).toBe('roll');
  expect(g.players.map((p) => p.homeIslands)).toEqual(homes.map((s) => [...s]));
  expect(g.players.map(score)).toEqual(Array(n).fill(2));
});

it('gives one New World bonus per foreign island and requires twelve points', () => {
  let g = {...draftPorts(3),status:'playing',phase:'action'};
  const island = g.hexes.filter((h) => h.island).sort((a,b) =>
    g.hexes.filter((h) => h.island===b.island).length-g.hexes.filter((h) => h.island===a.island).length)[0].island;
  Object.assign(g.players[0],{citiesBuilt:3,settlementsBuilt:1,devCards:['victory_point','victory_point'],
    homeIslands:[...new Set(g.hexes.map((h) => h.island).filter((id) => id && id!==island))].slice(0,2)});
  for (const k of goods) resource(g,k,2);
  for (const points of [11,12]) {
    const v = g.vertices.find((v) => v.island===island && !v.building &&
      !v.adjacentVertexIds.some((i) => g.vertices[i].building) && v.adjacentEdgeIds.some((j) => g.edges[j].sea.length));
    g.edges[v.adjacentEdgeIds.find((j) => g.edges[j].sea.length)].ship = {playerId:'0'};
    g = apply(g,{type:'BUILD_SETTLEMENT',vertexId:v.id,bonus:10});
    expect(g.players[0].islands).toEqual([island]);
    expect(score(g.players[0])).toBe(points);
    expect(g.status).toBe(points===12 ? 'finished' : 'playing');
  }
});

it.each([3,4,5,6])('Wonders uses the fixed %i-seat board, reserved intersections, one robber and no pirate', (n) => {
  let g = seaTable('wonders',n);
  const count = (key) => g.vertices.filter((v) => v.wonderSite===key).length;
  expect(g.hexes).toHaveLength(n>4 ? 63 : 49);
  expect(g.hexes.filter((h) => h.numberToken)).toHaveLength(n>4 ? 35 : 27);
  expect(g.hexes.filter((h) => h.hasRobber).map((h) => h.type)).toEqual(['desert']);
  expect(g.vertices.filter((v) => v.harbor)).toHaveLength(n>4 ? 22 : 18);
  expect([count('wall'),count('bridge'),count('lighthouse')]).toEqual([5,2,n>4 ? 2 : 0]);
  expect(g.vertices.filter((v) => v.reserved)).toHaveLength(n>4 ? 8 : 4);
  expect(g.vertices.filter((v) => v.wonderSite || v.reserved || v.island>0)
    .some((v) => canSettle(g,'0',v))).toBe(false);
  expect(g.hexes.some((h) => h.type==='sea' && canRaid(g,h.id))).toBe(false);
  expect(canRaid(g,null)).toBe(false);
  expect(attempt(g,{type:'CLAIM_WONDER',key:'bridge'}).valid).toBe(false);
  for (let i=0;i<n*2;i++) {
    const v = g.vertices.find((v) => canSettle(g,actor(g),v));
    g = apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:v.id});
    const road = g.edges.find((e) => canLink(g,actor(g),e,'road'));
    g = apply(g,{type:'BUILD_ROAD',edgeId:road.id});
  }
  expect(g.phase).toBe('roll');
  g = apply(g,{type:'ROLL_DICE'},'0',()=>1);
  expect(g.phase).toBe('action');
  const v = g.vertices.find((v) => v.island>0);
  g.edges[v.adjacentEdgeIds[0]].ship = {playerId:'0'};
  for (const key of goods) resource(g,key,1);
  g = apply(g,{type:'BUILD_SETTLEMENT',vertexId:v.id});
  expect(score(g.players[0])).toBe(4);
});

const wonderGame = (n=3) => ({...seaTable('wonders',n),status:'playing',phase:'action'});
const projects = [
  ['bridge',{wood:3,wool:1,wheat:1}],['wall',{brick:3,wood:1,wheat:1}],
  ['castle',{brick:1,wheat:1,ore:3}],['monument',{wheat:3,ore:2}],['theater',{brick:1,wood:1,wool:3}],
  ['library',{brick:1,wood:1,wool:3}],['lighthouse',{wood:3,wool:1,wheat:1}],
];
it.each(projects)('claims %s once, charges the printed price per level and can finish below 10 VP', (key,cost) => {
  let g = wonderGame(6);
  const p = g.players[0];
  const claim = {type:'CLAIM_WONDER',key};
  expect(wonders[key].cost).toEqual(cost);
  expect(attempt(g,claim).valid).toBe(false);
  if (['bridge','wall','lighthouse'].includes(key)) {
    const v = g.vertices.find((v) => v.wonderSite===key);
    const edge = g.edges[v.adjacentEdgeIds.find((j) => g.edges[j].land.length)];
    edge.road = {playerId:'0'};
    expect(canSettle(g,'0',v)).toBe(true);
    place(g,v);
  } else if (key==='castle') {
    Object.assign(p,{citiesBuilt:1,settlementsBuilt:3});
    expect(canClaim(g,p,key)).toBe(false);
    p.settlementsBuilt++;
  } else if (key==='monument') {
    let v = g.vertices.find((v) => v.harbor);
    place(g,v,'0','city');
    expect(canClaim(g,p,key)).toBe(false);
    for (let i=0;i<5;i++) {
      const edge = g.edges[v.adjacentEdgeIds.find((j) => g.edges[j].land.length && !g.edges[j].road)];
      edge.road = {playerId:'0'};
      v = g.vertices[edge.vertexIds.find((j) => j!==v.id)];
    }
  } else p.citiesBuilt = 2;
  expect(scenarioIdle(g,p)).toBe(false);
  expect(attempt(g,claim,'1').valid).toBe(false);
  g = apply(g,claim);
  expect(g.players[0].wonderLevel).toBe(0);
  expect(attempt(g,claim).valid).toBe(false);
  expect(attempt(g,{type:'BUILD_WONDER'}).valid).toBe(false);
  if (key==='castle') g.players[0].settlementsBuilt--;
  for (let step=1;step<=4;step++) {
    for (const [k,n] of Object.entries(cost)) resource(g,k,n);
    expect(scenarioIdle(g,g.players[0])).toBe(false);
    g = apply(JSON.parse(JSON.stringify(g)),{type:'BUILD_WONDER',level:4,cost:{}});
    expect(Object.values(g.players[0].resources).every((n) => n===0)).toBe(true);
    expect(g.players[0].wonderLevel).toBe(step);
    expect(g.status).toBe(step===4 ? 'finished' : 'playing');
  }
  expect(g.winnerId).toBe('0');
});

it('keeps extension claims, turn timing, exclusive ownership and outstanding decisions authoritative', () => {
  let g = wonderGame();
  g.players[0].citiesBuilt = g.players[1].citiesBuilt = 2;
  const claim = {type:'CLAIM_WONDER',key:'theater'};
  expect(attempt(g,{...claim,key:'library'}).valid).toBe(false);
  expect(attempt(g,{...claim,key:'constructor'}).valid).toBe(false);
  expect(attempt({...g,freeRoadsRemaining:1},claim).valid).toBe(false);
  expect(attempt({...g,phase:'roll'},claim).valid).toBe(false);
  g = apply(g,claim);
  g.currentPlayerId = '1';
  expect(attempt(g,claim).valid).toBe(false);
  expect(attempt(g,{type:'BUILD_WONDER',key:'theater'}).valid).toBe(false);
});

it('requires a strict lead at 10 VP even across publisher city and development actions', () => {
  for (const type of ['BUILD_CITY','BUY_DEV_CARD']) for (const level of [0,1,2]) {
    const g = wonderGame();
    Object.assign(g.players[0],{citiesBuilt:3,settlementsBuilt:3,wonder:'theater',wonderLevel:level});
    Object.assign(g.players[1],{wonder:'wall',wonderLevel:1});
    function gain(board) {
      const neo = structuredClone(board);
      const p = neo.players[0];
      if (type==='BUILD_CITY') { ++p.citiesBuilt; --p.settlementsBuilt; }
      else p.devCards.push('victory_point');
      if (score(p)>=neo.settings.victoryPoints) {
        neo.status = 'finished';
        neo.log.push({text:'premature'});
      }
      return {valid:true,newState:neo};
    }
    const {newState:next} = scenarioPlay({play:(_a,_id,b) => gain(b),buy:gain},draw,{type},'0',g,[]);
    expect(next.settings.victoryPoints).toBe(10);
    expect(next.status).toBe(level>1 ? 'finished' : 'playing');
    expect(next.log.some((e) => e.text==='premature')).toBe(false);
    expect(score(next.players[0])).toBe(10);
  }
});

it.each([['JOIN_ACCEPTED','gameState'],['GAME_STATE','state']])('shows final points and counts without sending hands on %s', (type,field) => {
  const g = {...wonderGame(),status:'finished',winnerId:'0'};
  Object.assign(g.players[0],{devCards:['victory_point','monopoly'],devCardsBoughtThisTurn:[1],wonder:'wall',wonderLevel:4});
  resource(g,'wood',3);
  const message = {payload:{type,[field]:g}};
  const view = scenarioMessage(message,g,null).payload[field];
  expect(view.private).toBeUndefined();
  expect(view.players[0]).toMatchObject({devCards:[],devCardsBoughtThisTurn:[],hiddenResourceCount:3,
    hiddenDevCardCount:2,finalCardPoints:1,resources:{wood:0}});
  expect(score(view.players[0])).toBe(score(g.players[0]));
  expect(g.players[0].devCards).toEqual(['victory_point','monopoly']);
  expect(g.players[0].resources.wood).toBe(3);
});

function armada(n=3,deck=[]) {
  const g = seaTable('fleet',n);
  prepareFleet(g,deck);
  return g;
}
const fleetGame = (n) => ({...armada(n),phase:'action',status:'playing'});
function layShips(g,p,length=p.courses[0].length,armed=0) {
  p.line = p.courses[0].slice(0,length);
  p.shipsBuilt = length;
  p.line.forEach((i,j) => { g.edges[i].ship = {playerId:p.id,warship:j<armed}; });
}
it.each([3,4,5,6])('deals the fixed Pirate Islands %i-seat map, patrol and deck with three settlements per seat', (n) => {
  const deck = ['victory_point','knight','year_of_plenty','victory_point'];
  let g = armada(n,deck);
  const big = n>4;
  expect(deck).toEqual(n===3 ? ['knight','year_of_plenty'] : n===4 ? ['knight','knight','year_of_plenty','knight'] :
    ['victory_point','knight','year_of_plenty','victory_point']);
  expect(g.devCardDeckCount).toBe(deck.length);
  expect(['hill','forest','mountain','pasture','field','desert','gold','sea']
    .map((k) => g.hexes.filter((h) => h.type===k).length)).toEqual(big ? [4,6,7,6,5,5,4,26] : [5,5,5,5,5,3,2,19]);
  expect(g.hexes.filter((h) => h.numberToken)).toHaveLength(big ? 32 : 24);
  expect(g.edges.filter((e) => e.port)).toHaveLength(big ? 9 : 8);
  expect(g.patrol[0]).toBe(g.pirate);
  expect(g.patrol).toHaveLength(14);
  expect(g.hexes.filter((h) => h.safe)).toHaveLength(Number(big));
  g.patrol.forEach((id,i) => {
    expect(g.hexes[id].type).toBe('sea');
    expect(g.edges.some((e) => e.sea.includes(id) && e.sea.includes(g.patrol[(i+1)%14]))).toBe(true);
  });
  expect(g.hexes.some((h) => h.hasRobber || canRaid(g,h.id))).toBe(false);
  expect(g.vertices.filter((v) => v.building)).toHaveLength(n);
  expect(g.edges.filter((e) => e.ship)).toHaveLength(n);
  expect(g.vertices.some((v) => v.island!==0 && canSettle(g,'0',v))).toBe(false);
  for (let i=0;i<n*2;i++) {
    const v = g.vertices.find((v) => canSettle(g,actor(g),v));
    g = apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:v.id});
    const road = g.edges.find((e) => canLink(g,actor(g),e,'road'));
    g = apply(g,{type:'BUILD_ROAD',edgeId:road.id});
  }
  expect(g.players.map(score)).toEqual(Array(n).fill(3));
  expect(g.players.every((p) => p.shipsBuilt===1 && p.layers===3)).toBe(true);
  expect(g.phase).toBe('roll');
});

it.each([3,4,5,6])('all %i-seat convoy choices can reach their own beach and fort without overlaps or branching', (n) => {
  const g = fleetGame(n);
  const lanes = new Map();
  for (const p of g.players) {
    expect(p.courses.length).toBe(n>4 ? 1 : 2);
    for (const path of p.courses) {
      expect(path).toHaveLength(n>4 ? 10 : 9);
      expect(new Set(path).size).toBe(path.length);
      for (const edge of path) {
        expect(lanes.get(edge) ?? p.id).toBe(p.id);
        lanes.set(edge,p.id);
      }
      let game = structuredClone(g);
      game.currentPlayerId = p.id;
      game.pirate = game.patrol.find((i) => path.every((j) => !game.edges[j].sea.includes(i)));
      for (const key of ['wood','wool']) resource(game,key,path.length,p.id);
      expect(openShip(game,p.id,game.edges[path[0]])).toBe(true);
      expect(canLink(game,p.id,game.edges[path.at(-1)],'ship')).toBe(false);
      for (let step=1;step<path.length;step++) {
        const edge = game.edges[path[step]];
        expect(canLink(game,p.id,edge,'road')).toBe(false);
        game = apply(game,{type:'BUILD_SHIP',edgeId:edge.id});
        expect(canSettle(game,p.id,game.vertices[p.beach])).toBe(step+1>=p.beachDistance);
        expect(canSettle(game,p.id,game.vertices[p.fort])).toBe(false);
        expect(byId(game,p.id).line).toEqual(path.slice(0,step+1));
      }
      expect(atFort(byId(game,p.id))).toBe(true);
      expect(scenarioIdle(game,byId(game,p.id))).toBe(false);
      expect(game.players.some((q) => q.hasLongestRoad)).toBe(false);
    }
  }
});

it('launches from a different coastal building during setup, then keeps one line after reload', () => {
  let g = armada(3);
  const [printed,branch] = g.players[0].courses[0];
  g = apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:14});
  expect(canLink(g,'0',g.edges[20],'ship')).toBe(true);
  expect(canLink(g,'0',g.edges[branch],'ship')).toBe(false);
  g = apply(g,{type:'BUILD_SHIP',edgeId:20});
  expect(g.players[0]).toMatchObject({launch:14,line:[20],beachDistance:4,shipsBuilt:2});
  expect(g.edges[printed].ship.playerId).toBe('0');
  Object.assign(g,{currentPlayerId:'0',status:'playing',phase:'action'});
  for (const k of ['wood','wool']) resource(g,k,6);
  expect(attempt(g,{type:'BUILD_SHIP',edgeId:branch}).valid).toBe(false);
  for (const edgeId of [19,15,14,10,9,5]) {
    g = apply(JSON.parse(JSON.stringify(g)),{type:'BUILD_SHIP',edgeId});
    expect(atFort(g.players[0])).toBe(edgeId===5);
  }
  expect(canSettle(g,'0',g.vertices[g.players[0].beach])).toBe(true);
});

it('relocates a free armed ship, counts it for defense and preserves fixed-launch saves', () => {
  const g = fleetGame(), p = g.players[0];
  place(g,g.vertices[14]);
  g.pirate = null;
  const from = p.line[0];
  p.devCards.push('knight');
  const armed = apply(g,{type:'PLAY_KNIGHT'});
  const moved = apply(armed,{type:'MOVE_SHIP',from,edgeId:20});
  expect(moved.players[0]).toMatchObject({launch:14,line:[20],shipsBuilt:1});
  expect(moved.edges[20].ship.warship).toBe(true);
  expect(moved.edges[from].ship).toBeNull();
  expect(navy(moved,moved.players[0])).toBe(1);
  expect(openShip(moved,'0',moved.edges[20])).toBe(false);
  delete p.launch;
  expect(openShip(g,'0',g.edges[from])).toBe(false);
  expect(canLink(g,'0',g.edges[20],'ship')).toBe(false);
});

it('keeps one settlement in the fort, pays no island bonus and allows a beachhead only at the matching marker', () => {
  let g = fleetGame();
  const p = g.players[0];
  layShips(g,p,p.beachDistance);
  for (const key of goods) resource(g,key,2);
  const action = {type:'BUILD_SETTLEMENT',vertexId:p.beach};
  p.settlementsBuilt = 4;
  expect(attempt(g,action).valid).toBe(false);
  p.settlementsBuilt = 3;
  expect(attempt(g,{...action,vertexId:g.players[1].beach}).valid).toBe(false);
  g = apply(g,action);
  expect(score(g.players[0])).toBe(4);
  expect(g.players[0].islands).toEqual([]);
  expect(openShip(g,'0',g.edges[p.line.at(-1)])).toBe(false);
});

it('converts only the nearest ordinary ship using an eligible knight and never awards Largest Army', () => {
  let g = fleetGame();
  const p = g.players[0];
  layShips(g,p,4,2);
  p.devCards = ['knight','knight'];
  p.devCardsBoughtThisTurn = [0,1];
  const knight = {type:'PLAY_KNIGHT',edgeId:p.line.at(-1)};
  expect(attempt(g,knight).valid).toBe(false);
  p.devCardsBoughtThisTurn = [1];
  g = apply(g,knight);
  expect(g.edges[p.line[2]].ship.warship).toBe(true);
  expect(g.edges[p.line[3]].ship.warship).toBe(false);
  expect(g.players[0].devCardsBoughtThisTurn).toEqual([0]);
  expect(navy(g,p)).toBe(3);
  expect(g.players[0].hasLargestArmy).toBeFalsy();
  expect(attempt(g,knight).valid).toBe(false);
  expect(attempt(g,{type:'MOVE_ROBBER',hexId:0}).valid).toBe(false);
});

function patrolEncounter(n,position,id='1') {
  const g = {...fleetGame(n),phase:'roll'};
  const target = g.patrol[position];
  g.pirate = g.patrol[(position+13)%14];
  const v = g.vertices.find((v) => v.adjacentHexIds.includes(target) && !v.building);
  place(g,v,id);
  return g;
}
const dice = (...results) => () => (results.shift() ?? 1)-1;
it('moves by the lower die and discards once per attacked player before a seven, including cities', () => {
  let g = patrolEncounter(3,1);
  const second = g.vertices.find((v) => v.adjacentHexIds.includes(g.patrol[1]) && !v.building);
  place(g,second,'1','city');
  resource(g,'ore',9,'1');
  g = apply(g,{type:'ROLL_DICE'},'0',dice(6,1));
  expect(g.pirate).toBe(g.patrol[1]);
  expect(g.players[1].resources.ore).toBe(7);
  expect(g.pendingDiscarders).toEqual([]);
  expect(g.phase).toBe('move_robber');
  expect(attempt(g,{type:'FLEET_STEAL',targetId:'0'}).valid).toBe(false);
  expect(attempt(g,{type:'FLEET_STEAL',targetId:'2'}).valid).toBe(false);
  g = apply(g,{type:'FLEET_STEAL',targetId:'1'});
  expect(g.players[0].resources.ore).toBe(1);
  expect(g.phase).toBe('action');
});

it('queues the defender before production, and the chosen reward can itself require discard on seven', () => {
  for (const sum of [5,7]) {
    let g = patrolEncounter(3,1);
    layShips(g,g.players[1],3,2);
    resource(g,'wheat',7,'1');
    let calls = 0;
    const base = {distribute:(_n,game) => { calls++; expect(game.players[1].resources.wheat).toBe(8); }};
    g = scenarioPlay(base,dice(1,sum-1),{type:'ROLL_DICE'},'0',g).newState;
    expect(calls).toBe(0);
    expect(actor(g)).toBe('1');
    expect(g.phase).toBe('fleet_choice');
    expect(attempt(g,{type:'END_TURN'}).valid).toBe(false);
    const take = {type:'FLEET_REWARD',resource:'wheat'};
    expect(attempt(g,take,'0').valid).toBe(false);
    g = scenarioPlay(base,draw,take,'1',JSON.parse(JSON.stringify(g))).newState;
    expect(calls).toBe(Number(sum!==7));
    expect(g.phase).toBe(sum===7 ? 'discard' : 'action');
    if (sum===7) expect(g.pendingDiscarders).toEqual(['1']);
    expect(attempt(g,take,'1').valid).toBe(false);
  }
});

it('skips the marked extended space and breaks a fleet tie without gains or losses', () => {
  for (const pos of [1,3]) {
    const g = patrolEncounter(6,pos);
    if (pos===1) layShips(g,g.players[1],1,1);
    resource(g,'wheat',2,'1');
    const after = apply(g,{type:'ROLL_DICE'},'0',dice(1,1));
    expect(after.players[1].resources.wheat).toBe(2);
    expect(after.pirate).toBe(g.patrol[pos]);
    expect(after.phase).toBe('action');
  }
});

it.each([[1,1],[2,2],[3,2]])('attack die %i sinks %i ships from the fortress end then passes the paired turn',(die,lost) => {
  let g = fleetGame(6);
  const p = g.players[0];
  layShips(g,p,10,1);
  g = apply(g,{type:'END_TURN',die:6},'0',dice(die));
  expect(g.players[0].line).toEqual(p.line.slice(0,-lost));
  expect(g.players[0].shipsBuilt).toBe(10-lost);
  expect(p.line.slice(-lost).every((j) => !g.edges[j].ship)).toBe(true);
  expect(g.players[0].layers).toBe(3);
  expect(g.currentPlayerId).toBe('3');
});

it.each([8,9])('three wins at %i prior VP return the settlement, remove the last fleet and enforce the ten-point target', (points) => {
  let g = fleetGame(6);
  const p = g.players[0];
  p.citiesBuilt = 3;
  p.settlementsBuilt = points-6;
  for (const other of g.players.slice(1)) other.layers = 0;
  layShips(g,p,10,7);
  for (let i=1;i<=3;i++) {
    g.currentPlayerId = '0';
    g.pairLead = null;
    g = apply(JSON.parse(JSON.stringify(g)),{type:'END_TURN'},'0',dice(6));
    expect(g.players[0].layers).toBe(3-i);
    if (i<3) expect(g.vertices[p.fort].building).toBeNull();
  }
  expect(g.vertices[p.fort].building).toEqual({type:'settlement',playerId:'0'});
  expect(g.pirate).toBeNull();
  expect(score(g.players[0])).toBe(points+1);
  expect(g.status).toBe(points===9 ? 'finished' : 'playing');
});

it('blocks a ten-point fleet win until recapture, even after a publisher city purchase', () => {
  const g = fleetGame();
  Object.assign(g.players[0],{citiesBuilt:3,settlementsBuilt:3});
  const buy = (_a,_id,b) => {
    const state = structuredClone(b);
    ++state.players[0].citiesBuilt;
    --state.players[0].settlementsBuilt;
    if (score(state.players[0])>=state.settings.victoryPoints) state.status = 'finished';
    return {valid:true,newState:state};
  };
  const result = scenarioPlay({play:buy},draw,{type:'BUILD_CITY'},'0',g,[]).newState;
  expect(score(result.players[0])).toBe(10);
  expect(result.settings.victoryPoints).toBe(10);
  expect(result.status).toBe('playing');
  expect(result.players[0].layers).toBe(3);
});

it('permits a legal change of course at an open fork and keeps a moved warship armed', () => {
  const g = fleetGame();
  const p = g.players[0];
  const [a,b] = p.courses;
  const i = a.findIndex((j,k) => b[k]!==j);
  layShips(g,p,i+1);
  const change = {type:'MOVE_SHIP',from:a[i],edgeId:b[i]};
  expect(canLink(g,'0',g.edges[b[i]],'ship')).toBe(false);
  const after = apply(g,change);
  expect(after.players[0].line).toEqual(b.slice(0,i+1));
  expect(after.edges[a[i]].ship).toBeNull();
  expect(after.movedShip).toBe(true);
  g.edges[a[i]].ship.warship = true;
  expect(apply(g,change).edges[b[i]].ship.warship).toBe(true);
  delete p.launch;
  expect(attempt(g,change).valid).toBe(false);
});

it('defers a seven until all fleet rewards are taken and never pays twice after rejoin', () => {
  let g = patrolEncounter(3,1,'2');
  place(g,g.vertices.find((v) => v.adjacentHexIds.includes(g.patrol[1]) && !v.building),'1');
  for (const p of g.players.slice(1)) layShips(g,p,3,2);
  g = apply(g,{type:'ROLL_DICE'},'0',dice(1,6));
  expect(g.defenders).toEqual(['1','2']);
  const choice = {type:'FLEET_REWARD',resource:'ore'};
  g = apply(g,choice);
  expect(actor(g)).toBe('2');
  expect(attempt(g,choice,'1').valid).toBe(false);
  g = apply(JSON.parse(JSON.stringify(g)),choice);
  expect(g.players.map((p) => p.resources.ore)).toEqual([0,1,1]);
  expect(g.phase).toBe('move_robber');
  expect(apply(g,{type:'FLEET_STEAL',targetId:null}).phase).toBe('action');
});

function fishingGame(n=3,seed=78) {
  const g = {...table(n,seed),...traderIsland('fishing',n,seed),scenario:'fishing',phase:'action',status:'playing'};
  g.settings.victoryPoints = 10;
  g.settings.tradersEdition = 2025;
  prepareFishing(g);
  return g;
}
it.each([3,4,5,6])('Fishing on Catan uses inland lakes, three sites per ground and the %i-seat supply',(n) => {
  const big = n>4;
  expect(traderSetup('fishing',n).ready).toBe(!big);
  for (let seed=0;seed<32;seed++) {
    const g = fishingGame(n,seed);
    expect(g.settings.paired).toBe(big);
    expect(g.hexes.some((h) => h.hasRobber)).toBe(false);
    expect(g.hexes.flatMap((h) => h.lake ?? []).sort((a,b) => a-b)).toEqual(big ? [2,3,4,10,11,12] : [2,3,11,12]);
    expect(g.edges.some((e) => e.land.length===1 && g.hexes[e.land[0]].lake)).toBe(false);
    expect(g.edges.filter((e) => e.port)).toHaveLength(big ? 11 : 9);
    expect(g.vertices.filter((v) => v.harbor)).toHaveLength(big ? 22 : 18);
    expect(g.grounds.map(s=>g.vertices[s.ids[1]].adjacentHexIds)).toEqual(big ?
      [[1,2],[2,6],[11,17],[22,26],[27,28],[23,27],[12,18],[7,12]] :
      [[0,1],[6,11],[11,15],[16,17],[12,16],[0,3]]);
    for (const {ids} of g.grounds) for (let j=0;j<2;j++)
      expect(g.edges.some(e=>e.land.length===1 && !e.port && e.vertexIds[0]===ids[j] && e.vertexIds[1]===ids[j+1])).toBe(true);
    const spiral=big ? [2,1,0,3,7,12,18,23,27,28,29,26,22,17,11,6,5,4,8,13,19,24,25,21,16,10,9,14,20,15] :
      [2,1,0,3,7,12,16,17,18,15,11,6,5,4,8,13,14,10,9];
    expect(spiral.map(i=>g.hexes[i]).filter(h=>!h.lake).map(h=>h.numberToken)).toEqual(big ?
      discInventory.split(' ').map(Number) : [5,2,6,3,8,10,9,12,11,4,8,10,9,4,5,6,3,11]);
    expect(g.grounds.map((s) => s.number).sort((a,b) => a-b)).toEqual(big ? [4,5,5,6,8,9,9,10] : [4,5,6,8,9,10]);
    expect(new Set(g.grounds.flatMap((s) => s.ids)).size).toBe(big ? 24 : 18);
    expect(g.grounds.every((s) => s.ids.every((i) => g.vertices[i].ground===s.number))).toBe(true);
    expect([0,1,2,3].map((k) => g.private.bag.filter((t) => t===k).length)).toEqual(big ? [1,15,15,13] : [1,11,10,8]);
  }
});

it.each([3,6])('lets each lake occupy every printed inland site for %i seats',n=>{
  const inside=n>4?[4,5,8,9,10,13,14,15,16,19,20,21,24,25]:[4,5,8,9,10,13,14];
  const seen={2:new Set(),4:new Set()};
  for (let seed=0;seed<128;seed++) {
    const g=traderIsland('fishing',n,seed);
    for (const h of g.hexes.filter(h=>h.lake)) {
      seen[h.lake[0]].add(h.id);
      expect(h.numberToken).toBeNull();
    }
  }
  expect(seen[2]).toEqual(new Set(inside));
  expect(seen[4]).toEqual(new Set(n>4?inside:[]));
});

it('only pays the second starting fishing settlement and keeps the boot public', () => {
  for (const round of [1,2]) {
    const g = {...fishingGame(),status:'initial_placement',phase:'initial_settlement',initialPlacementRound:round};
    const move = {type:'PLACE_INITIAL_SETTLEMENT',vertexId:g.grounds[0].ids[1]};
    const boot = apply(g,move,'0',()=>0);
    expect(boot.boot).toBe(round===1 ? null : '0');
    expect(boot.players[0].fish).toEqual([]);
    expect(apply(g,move,'0',()=>1).players[0].fish).toEqual(round===1 ? [] : [1]);
  }
});

it('pays lake cities twice and blocks all four lake numbers until the robber is removed', () => {
  const g = {...fishingGame(),phase:'roll'};
  const lake = g.hexes.find((h) => h.lake);
  place(g,g.vertices.find((v) => v.adjacentHexIds.includes(lake.id)),'0','city');
  for (const number of lake.lake) {
    const a = Math.min(6,number-1);
    const produce = () => apply(g,{type:'ROLL_DICE'},'0',dice(a,number-a,2,2));
    expect(produce().players[0].fish).toEqual([1,1]);
    lake.hasRobber = true;
    expect(produce().players[0].fish).toEqual([]);
    lake.hasRobber = false;
  }
  g.phase = 'action';
  lake.hasRobber = true;
  g.players[0].fish = [3,1];
  const result = apply(g,{type:'SPEND_FISH',key:'remove',picks:[0]});
  expect(result.hexes[lake.id].hasRobber).toBe(false);
  expect(result.players[0].fish).toEqual([1]);
  expect(result.fishDiscard).toEqual([3]);
  expect(canRaid(result,lake.id)).toBe(true);
});

it('draws clockwise from the roller, shuffles spent tokens back and queues a single full-hand choice per seat', () => {
  let g = {...fishingGame(),phase:'roll',currentPlayerId:'2'};
  const site = g.grounds.find((s) => s.number===6);
  place(g,g.vertices[site.ids[0]],'2','city');
  place(g,g.vertices[site.ids[2]],'1','city');
  for (const p of [g.players[1],g.players[2]]) p.fish = Array(7).fill(1);
  g.private.bag = [3];
  g.fishDiscard = [2,2];
  g = apply(g,{type:'ROLL_DICE'},'2',dice(3,3));
  expect(g.phase).toBe('fish_choice');
  expect(actor(g)).toBe('2');
  expect(attempt(g,{type:'FISH_SWAP',index:7}).valid).toBe(false);
  expect(attempt(g,{type:'END_TURN'}).valid).toBe(false);
  expect(attempt(g,{type:'FISH_SWAP',index:0},'1').valid).toBe(false);
  expect(apply(g,{type:'FISH_SWAP',index:null}).players[2].fish).toEqual(Array(7).fill(1));
  g = apply(JSON.parse(JSON.stringify(g)),{type:'FISH_SWAP',index:0},'2',()=>0);
  expect(g.players[2].fish).toEqual([1,1,1,1,1,1,3]);
  expect(actor(g)).toBe('1');
  g = apply(g,{type:'FISH_SWAP',index:0},'1',()=>0);
  expect(g.players[1].fish.at(-1)).toBe(2);
  expect(g.private.bag).toEqual([2,1,1]);
  expect(g.phase).toBe('action');
  expect(actor(g)).toBe('2');
  expect(attempt(g,{type:'FISH_SWAP',index:0}).valid).toBe(false);
});

it('checks exact fish payment indices, supports overpay and rejects forged, repeated and off-turn spend', () => {
  const g = fishingGame();
  g.players[0].fish = [1,2,3];
  const take = {type:'SPEND_FISH',key:'take',resource:'wheat',picks:[0,2]};
  expect(fishPayment([1,2,3],4)).toEqual([0,2]);
  expect(scenarioIdle(g,g.players[0])).toBe(false);
  for (const picks of [[0,0,0,0],[1,1],[3],[-1],[],[0,1],['2',0]])
    expect(attempt(g,{...take,picks}).valid).toBe(false);
  expect(attempt(g,take,'1').valid).toBe(false);
  expect(attempt(g,{...take,key:'constructor'}).valid).toBe(false);
  expect(attempt(g,{...take,resource:'fish'}).valid).toBe(false);
  expect(attempt({...g,freeRoadsRemaining:1},take).valid).toBe(false);
  const before=apply({...g,phase:'roll'},take);
  expect(before.phase).toBe('roll');
  expect(before.players[0].resources.wheat).toBe(1);
  expect(attempt({...g,phase:'roll',settings:{gameMode:'hotseat'}},take).valid).toBe(false);
  for (const phase of ['discard','move_robber','fish_choice','initial_road'])
    expect(attempt({...g,phase,pendingDiscarders:['0'],haul:[{id:'0',count:1}]},take).valid).toBe(false);
  const next = apply(g,take);
  expect(next.players[0].resources.wheat).toBe(1);
  expect(next.players[0].fish).toEqual([2]);
  expect(attempt(next,take).valid).toBe(false);
  g.bank.wheat = 0;
  expect(attempt(g,take).valid).toBe(false);
  expect(attempt(g,{type:'OFFER_TRADE',offer:{fish:1},request:{wheat:1}}).valid).toBe(false);
});

it('excludes fish from seven and theft and allows a paid theft only from a rival with a card', () => {
  const g = fishingGame();
  g.players[0].fish = [3];
  g.players[1].fish = Array(7).fill(2);
  const steal = {type:'SPEND_FISH',key:'steal',picks:[0],targetId:'1'};
  expect(attempt(g,steal).valid).toBe(false);
  resource(g,'ore',1,'1');
  expect(attempt(g,{...steal,targetId:'0'}).valid).toBe(false);
  expect(apply({...g,phase:'roll'},{type:'ROLL_DICE'},'0',dice(1,6)).phase).toBe('move_robber');
  const result = apply(g,steal);
  expect(result.players[0].resources.ore).toBe(1);
  expect(result.players[1].fish).toEqual(g.players[1].fish);
});

it('lets the second paired player spend for roads and development cards with normal ownership and timing', () => {
  let g = apply(fishingGame(6),{type:'END_TURN'});
  const p = byId(g,actor(g));
  expect(p.id).toBe('3');
  p.fish = [2,3,2,2,3];
  const road = {type:'SPEND_FISH',key:'road',picks:[0,1],edgeId:0};
  expect(attempt(g,road).valid).toBe(false);
  place(g,g.vertices[g.edges[0].vertexIds[0]],p.id);
  g = apply(g,road);
  expect(g.edges[0].road.playerId).toBe(p.id);
  expect(byId(g,p.id).roadsBuilt).toBe(1);
  g.devCardDeckCount = 1;
  const deck = ['knight'];
  const card = {type:'SPEND_FISH',key:'card',picks:[0,1,2]};
  const {newState:next,newDeck} = scenarioPlay(testBase,draw,card,p.id,g,deck);
  expect(deck).toEqual(['knight']);
  expect(newDeck).toEqual([]);
  expect(byId(next,p.id).devCardsBoughtThisTurn).toEqual([0]);
  expect(attempt(next,{type:'PLAY_KNIGHT',hexId:1}).valid).toBe(false);
  expect(fishAction(next,byId(next,p.id),'card')).toBe(false);
});

it('compares public scores to pass the boot and keeps the ten or eleven point victory condition independent', () => {
  const g = fishingGame();
  g.boot = '0';
  Object.assign(g.players[0],{citiesBuilt:4,settlementsBuilt:1,devCards:['victory_point'],fish:[2,2]});
  Object.assign(g.players[1],{citiesBuilt:4,devCards:['victory_point','victory_point']});
  Object.assign(g.players[2],{citiesBuilt:4,settlementsBuilt:1});
  expect(bootTargets(g,g.players[0]).map((p) => p.id)).toEqual(['2']);
  expect(attempt(g,{type:'PASS_BOOT',targetId:'1'}).valid).toBe(false);
  expect(apply(g,{type:'PASS_BOOT',targetId:'2'}).winnerId).toBe('0');
  const take = {type:'SPEND_FISH',key:'take',picks:[0,1],resource:'wood'};
  expect(apply(g,take).status).toBe('playing');
  g.players[0].devCards.push('victory_point');
  expect(apply(g,take).winnerId).toBe('0');
});

it.each([['JOIN_ACCEPTED','gameState'],['GAME_STATE','state']])('masks all rival fish values for %s and keeps host storage intact', (type,field) => {
  const g = fishingGame();
  g.players[0].fish = [1,2,1];
  g.players[1].fish = [2,3];
  const masked = structuredClone(g);
  masked.players[0].hiddenResourceCount = 0;
  masked.players[2].hiddenResourceCount = 0;
  const view = scenarioMessage({payload:{type,[field]:masked}},g,null).payload[field];
  expect(view.players[0]).toMatchObject({fishCount:3,fish:[]});
  expect(view.players[1].fish).toEqual([2,3]);
  expect(view.private).toBeUndefined();
  expect(masked.players[0].fish).toEqual([1,2,1]);
});

it.each([['friendly',5],['harbors',6]])('resumes %s on the paired seat and keeps the older special-building path separate', (scenario,n) => {
  let g = {...table(n),scenario,status:'playing',phase:'action'};
  g.settings.paired = true;
  const legacy = structuredClone(g);
  delete legacy.settings.paired;
  g = apply(g,{type:'END_TURN'});
  expect(actor(g)).toBe('3');
  expect(g.settings.maritimeOnly).toBe(true);
  const restored = JSON.parse(JSON.stringify(g));
  expect(attempt(restored,{type:'OFFER_TRADE',offer:{wood:1},request:{ore:1}}).error).toMatch(/Bank trades/);
  expect(attempt(restored,{type:'ROLL_DICE'}).valid).toBe(false);
  const next = apply(restored,{type:'END_TURN'});
  expect(actor(next)).toBe('1');
  expect(next.phase).toBe('roll');
  expect(next.settings.maritimeOnly).toBe(false);
  const publisher = {play:(_a,_id,b) => {
    Object.assign(b,{phase:'special_building',specialBuildOrder:b.turnOrder.slice(1),specialBuildIndex:0});
    return {valid:true,newState:b};
  }};
  const old = scenarioPlay(publisher,draw,{type:'END_TURN'},'0',legacy,[]).newState;
  expect(old.phase).toBe('special_building');
  expect(actor(old)).toBe('1');
});

function trainGame(n=6,seed=99) {
  const g = {...table(n),...traderIsland('merchant-trains',n,seed),scenario:'merchant-trains',
    phase:'action',status:'playing',wagons:n>4 ? 33 : 22};
  Object.assign(g.settings,{paired:n>4,victoryPoints:12});
  return g;
}
function bidRound(g,bids) {
  g.wagonPending = true;
  g = apply(g,{type:'END_TURN'});
  const order = [...g.council.queue];
  for (const [i,id] of order.entries()) {
    expect(actor(g)).toBe(id);
    resource(g,'wheat',bids[i] ?? 0,id);
    g = apply(g,{type:'TRAIN_BID',wheat:bids[i] ?? 0,wool:0});
  }
  return g;
}
it.each([3,4,5,6])('Merchant Trains has the right %i-seat starts, clean center, connected coast and off-map robber',(n) => {
  const g = trainGame(n);
  const holes = g.hexes.filter((h) => h.watering);
  expect(holes.map(h=>h.id)).toEqual(n>4 ? [8,21] : [9]);
  expect(holes.every(h=>h.numberToken===null)).toBe(true);
  if (n<5) expect(holes[0].q===0 && holes[0].r===0).toBe(true);
  expect(g.hexes.some((h) => h.hasRobber)).toBe(false);
  expect(g.hexes.filter((h) => h.numberToken)).toHaveLength(n>4 ? 28 : 18);
  expect(g.hexes.some(h=>h.dual)).toBe(false);
  if (n<=4) expect(g.hexes.map(h=>h.numberToken)).toEqual([6,2,5,3,4,9,10,8,5,null,11,8,10,6,3,4,9,12,11]);
  else expect([2,1,0,3,7,12,18,23,27,28,29,26,22,17,11,6,5,4,13,19,24,25,16,10,9,14,20,15]
    .map(i=>g.hexes[i].numberToken)).toEqual(discInventory.split(' ').map(Number));
  expect(traderSetup('merchant-trains',n).ready).toBe(n<=4);
  expect(['forest','hill','pasture','field','mountain'].map(k=>g.hexes.filter(h=>h.type===k).length))
    .toEqual(n>4 ? [6,5,6,6,5] : [4,3,4,4,3]);
  expect(trainGame(n,7).hexes.map(h=>h.type)).not.toEqual(g.hexes.map(h=>h.type));
  const sites = wagonSites(g);
  expect(sites.map(s=>g.edges[s.edgeId].land)).toEqual(n>4 ?
    [[3,7],[4,9],[13,14],[15,20],[16,22],[25,26]] : [[4,8],[5,10],[13,14]]);
  for (const {edgeId,from} of sites) {
    expect(g.vertices[from].spoke).toBe(edgeId);
    expect(g.edges[edgeId].land.some((i) => g.hexes[i].watering)).toBe(false);
  }
});

it.each([5,6])('lets the second of %i players trigger and run an independent wagon vote',n=>{
  let g=apply(trainGame(n),{type:'END_TURN'});
  expect(actor(g)).toBe('3');
  const site=wagonSites(g)[3];
  g.edges[site.edgeId].road={playerId:'3'};
  for (const k of goods) resource(g,k,1,'3');
  g=apply(g,{type:'BUILD_SETTLEMENT',vertexId:site.from});
  expect(g.wagonPending).toBe(true);
  g=apply(g,{type:'END_TURN'});
  expect(g.council.queue).toEqual([...g.turnOrder.slice(3),...g.turnOrder.slice(0,3)]);
  while (g.phase==='train_bid') g=apply(g,{type:'TRAIN_BID',wool:0,wheat:0});
  expect(actor(g)).toBe('3');
  g=apply(JSON.parse(JSON.stringify(g)),{type:'TRAIN_PLACE',edgeId:site.edgeId});
  expect(g.wagons).toBe(32);
  expect(actor(g)).toBe('1');
  expect(g.phase).toBe('roll');
});

it('queues only one wagon for multiple builds, none during setup, and never auto-ends pending votes', () => {
  let g = trainGame();
  const [a,b] = wagonSites(g);
  const setup = {...g,status:'initial_placement',phase:'initial_settlement'};
  expect(apply(setup,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:a.from}).wagonPending).toBeUndefined();
  for (const site of [a,b]) {
    const edge = g.edges[site.edgeId];
    edge.road = {playerId:'0'};
    for (const k of goods) resource(g,k,1);
    g = apply(g,{type:'BUILD_SETTLEMENT',vertexId:site.from});
    expect(g.wagonPending).toBe(true);
  }
  expect(scenarioIdle(g,g.players[0])).toBe(false);
  g = bidRound(g,[]);
  expect(g.phase).toBe('train_place');
  g = apply(g,{type:'TRAIN_PLACE',edgeId:a.edgeId});
  expect(g.wagons).toBe(32);
  expect(g.currentPlayerId).toBe('3');
  expect(g.edges[a.edgeId].road).toBeTruthy();
  expect(g.edges[a.edgeId].wagon.from).toBe(a.from);
  expect(g.wagonPending).toBe(false);
  g = bidRound(g,[0,0,0,0,0,0]);
  expect(actor(g)).toBe('3');
  g = apply(g,{type:'TRAIN_PLACE',edgeId:b.edgeId});
  expect(g.phase).toBe('roll');
  expect(actor(g)).toBe('1');
});

it('charges bids once and pauses regular actions until a majority owner has placed the wagon', () => {
  let g = trainGame();
  const site = wagonSites(g)[1];
  g.wagonPending = true;
  resource(g,'wool',1);
  resource(g,'wheat',1,'1');
  resource(g,'wool',2,'1');
  g = apply(g,{type:'END_TURN'});
  const vote = {type:'TRAIN_BID',wool:1,wheat:0};
  expect(attempt(g,vote,'1').valid).toBe(false);
  for (const wool of [-1,0.5,2,'1']) expect(attempt(g,{...vote,wool}).valid).toBe(false);
  g = apply(g,vote);
  expect(attempt(g,vote,'0').valid).toBe(false);
  expect(attempt(g,{type:'END_TURN'}).valid).toBe(false);
  expect(attempt(g,{type:'TRAIN_PLACE',edgeId:site.edgeId}).valid).toBe(false);
  g = apply(JSON.parse(JSON.stringify(g)),{type:'TRAIN_BID',wool:2,wheat:1});
  while (g.phase==='train_bid') g = apply(g,{...vote,wool:0});
  expect(actor(g)).toBe('1');
  expect(g.phase).toBe('train_place');
  expect(attempt(g,{type:'TRAIN_PLACE',edgeId:-1}).valid).toBe(false);
  g = apply(g,{type:'TRAIN_PLACE',edgeId:site.edgeId});
  expect(g.bank.wool).toBe(19);
  expect(g.bank.wheat).toBe(19);
  expect(g.players[1].resources.wool).toBe(0);
  expect(g.council).toBeUndefined();
});

it('saves a vote between seats, pools support for one location, and disallows splitting or voting twice', () => {
  let g = bidRound(trainGame(),[2,1,1,1]);
  const [a,b] = wagonSites(g);
  const vote = (site) => ({type:'TRAIN_VOTE',edgeId:site.edgeId,votes:99});
  expect(g.phase).toBe('train_vote');
  g = apply(g,vote(a));
  expect(attempt(g,vote(b),'0').valid).toBe(false);
  g = apply(JSON.parse(JSON.stringify(g)),vote(b));
  g = apply(g,vote(b));
  g = apply(g,vote(b));
  expect(g.edges[b.edgeId].wagon).toEqual({from:b.from,to:b.to});
  expect(g.edges[a.edgeId].wagon).toBeUndefined();
  expect(g.wagons).toBe(32);
  expect(g.currentPlayerId).toBe('3');
});

it.each([[[0,2,1,1],'1'],[[0,1,1],'0']])('when sites tie on %j the largest single bidder or active seat %s chooses', (bids,id) => {
  let g = bidRound(trainGame(),bids);
  const [a,b,c] = wagonSites(g);
  for (let i=1;i<bids.length;i++) g = apply(g,{type:'TRAIN_VOTE',edgeId:i===1 ? a.edgeId : b.edgeId});
  expect(g.phase).toBe('train_place');
  expect(actor(g)).toBe(id);
  g = apply(g,{type:'TRAIN_PLACE',edgeId:c.edgeId});
  expect(g.edges[c.edgeId].wagon).toBeTruthy();
});

it('weights shared roads twice, scores buildings between wagons once, and checks 12 before the paired handoff', () => {
  let g = trainGame();
  const first = wagonSites(g)[0];
  g.edges[first.edgeId].wagon = {from:first.from,to:first.to};
  const sites = wagonSites(g);
  expect(sites.some((s) => s.from===first.from)).toBe(false);
  const next = sites.find((s) => s.from===first.to);
  const another = g.vertices[next.to].adjacentEdgeIds.find((i) => i!==next.edgeId);
  for (const i of [first.edgeId,next.edgeId,another]) g.edges[i].road = {playerId:'0'};
  place(g,g.vertices[first.to],'0','city');
  Object.assign(g.players[0],{citiesBuilt:4,settlementsBuilt:1});
  expect(routeLength(g,'0')).toBe(4);
  g = bidRound(g,[0,1]);
  expect(actor(g)).toBe('1');
  g = apply(g,{type:'TRAIN_PLACE',edgeId:next.edgeId});
  expect(g.players[0].route).toBe(5);
  expect(g.players[0].hasLongestRoad).toBe(true);
  expect(g.players[0].trainPoints).toBe(1);
  expect(score(g.players[0])).toBe(12);
  expect(g.winnerId).toBe('0');
  expect(g.status).toBe('finished');
});

it('merges two arriving trains without a branch and stops bidding when the wagon supply is empty', () => {
  const g = trainGame();
  const site = wagonSites(g)[0];
  const v = g.vertices[site.to];
  for (const i of v.adjacentEdgeIds.slice(0,2)) {
    const edge = g.edges[i];
    edge.wagon = {from:edge.vertexIds.find((j) => j!==v.id),to:v.id};
  }
  const out = wagonSites(g).filter((s) => s.from===v.id);
  expect(out).toHaveLength(1);
  g.edges[out[0].edgeId].wagon = {from:v.id,to:out[0].to};
  expect(wagonSites(g).some((s) => s.from===v.id)).toBe(false);
  g.wagons = 0;
  expect(wagonSites(g)).toEqual([]);
  g.wagonPending = true;
  expect(apply(g,{type:'END_TURN'}).currentPlayerId).toBe('3');
});

// A test inventory only. The letter-to-number association comes from the
// physical set at the table, not from a default sequence in the app.
const discInventory = '2 2 3 3 3 4 4 4 5 5 5 6 6 6 8 8 8 9 9 9 10 10 10 11 11 11 12 12';
function traderIsland(mode,count,seed,input=discInventory) {
  return scenarioMap(count,seed,false,false,traderSetup(mode,count,input));
}
function riverGame(count=3,seed=1) {
  const g = {...table(count),...traderIsland('rivers',count,seed),scenario:'rivers',goldBuys:0,
    phase:'action',status:'playing'};
  for (const p of g.players) Object.assign(p,{bridgesBuilt:0,coins:0,wealthPoints:-2});
  Object.assign(g.settings,{paired:count>4,victoryPoints:10});
  return g;
}
const rates = () => ({wool:2,wood:3,wheat:3,ore:3,brick:3});
const exchange = (g,a,id=actor(g)) => scenarioPlay({...testBase,rates},draw,a,id,g);
const purchase = (g,offer,request) => exchange(g,{type:'BANK_TRADE',offer,request});

it('requires the complete printed 5–6 inventory and never guesses a missing face',()=>{
  for (const bad of [null,[],undefined,'',discInventory.slice(2),discInventory+' 3',discInventory.replace('2','12'),
    discInventory.replace('2','7'),discInventory.replace('2','3.0'),discInventory.replace('2','X')]) {
    expect(readTraderDiscs(bad)).toBeNull();
    expect(traderSetup('rivers',5,bad).ready).toBe(false);
  }
  expect(traderIsland('rivers',6,1,'').hexes.every(h=>h.numberToken===null)).toBe(true);
  expect(traderSetup('rivers',4).ready).toBe(true);
  const reversed=discInventory.split(' ').reverse();
  const g=traderIsland('rivers',6,8,reversed.join(', '));
  expect([2,0,3,7,12,18,23,27,29,26,22,17,11,6,5,4,8,13,19,24,25,21,16,10,9,14,20,15]
    .map(i=>g.hexes[i].numberToken)).toEqual(reversed.map(Number));
});

it.each([3,4,5,6])('Rivers uses the printed courses, mouths, terrain and disc pools for %i seats',(count) => {
  const big=count>4;
  const variations=new Set();
  const starts=new Set();
  for (let seed=1;seed<=32;seed++) {
    const g=riverGame(count,seed);
    expect(g.hexes).toEqual(traderIsland('rivers',count,seed).hexes);
    variations.add(g.hexes.map(h=>h.type).join());
    expect(g.hexes.filter(h=>h.river).map(h=>[h.id,h.type])).toEqual(big ?
      [[1,'desert'],[4,'hill'],[8,'mountain'],[13,'mountain'],[15,'mountain'],[16,'pasture'],[17,'pasture'],
        [19,'hill'],[24,'pasture'],[28,'desert']] :
      [[3,'mountain'],[5,'mountain'],[8,'hill'],[10,'hill'],[13,'pasture'],[15,'desert'],[17,'desert']]);
    expect(['forest','hill','pasture','field','mountain','desert'].map(k=>g.hexes.filter(h=>h.type===k).length))
      .toEqual(big ? [6,5,6,6,5,2] : [4,3,3,4,3,2]);
    if (!big) expect(g.hexes.map(h=>h.numberToken)).toEqual([3,6,5,8,9,10,8,10,4,11,3,4,9,5,6,null,12,null,11]);
    const swamps=g.hexes.filter((h) => !h.numberToken);
    expect(swamps).toHaveLength(2);
    expect(swamps.every((h) => h.river && h.type==='desert')).toBe(true);
    expect(swamps.filter((h) => h.hasRobber)).toHaveLength(1);
    starts.add(swamps.find(h=>h.hasRobber).id);
    expect(g.hexes.filter((h) => h.dual)).toHaveLength(big?0:1);
    const discs=g.hexes.flatMap((h) => h.dual?[2,12]:h.numberToken?[h.numberToken]:[]);
    expect(discs.sort()).toEqual(scenarioMap(count,seed,false).hexes.map((h) => h.numberToken).filter(Boolean).sort());
    const water=g.edges.filter((e) => e.crossing);
    expect(water).toHaveLength(big?10:7);
    expect(water.filter(e=>e.land.length===2).map(e=>e.land)).toEqual(big ?
      [[1,4],[4,8],[13,19],[15,16],[16,17],[19,24],[24,28]] : [[3,8],[5,10],[8,13],[10,15],[13,17]]);
    for (const [id,dx,dy] of big ? [[1,-1,-1],[17,1,-1],[28,-1,1]] : [[15,1,0],[17,-1,1]]) {
      const tile=g.hexes[id],edge=g.edges[tile.outlet];
      expect(edge.land).toEqual([id]);
      const [a,b]=edge.vertexIds.map(i=>g.vertices[i]);
      expect(Math.sign((a.x+b.x)/2-(tile.q+tile.r/2)*Math.sqrt(3))).toBe(dx);
      expect(Math.sign((a.y+b.y)/2-tile.r*1.5)).toBe(dy);
    }
    expect(g.vertices.every(v=>v.adjacentEdgeIds.some(i=>!g.edges[i].crossing))).toBe(true);
    expect(g.vertices.filter(v=>v.harbor)).toHaveLength(big?22:18);
    expect(g.edges.filter(e=>e.port).map(e=>e.port).sort()).toEqual(
      [...goods,...Array(big?5:4).fill('generic'),...big?['wool']:[]].sort());
  }
  expect(variations.size).toBeGreaterThan(25);
  expect(starts.size).toBe(2);
});

it('pays gold on a starting settlement and river road and never allows a road on a crossing',() => {
  let g=riverGame();
  const cross=g.edges.find((e) => e.crossing);
  const v=g.vertices[cross.vertexIds[0]];
  const road=v.adjacentEdgeIds.find((i) => !g.edges[i].crossing && g.edges[i].land.some((j) => g.hexes[j].river));
  Object.assign(g,{phase:'initial_settlement',status:'initial_placement'});
  g=apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:v.id});
  expect(g.players[0].coins).toBe(1);
  expect(g.players.map((p) => p.wealthPoints)).toEqual([1,-2,-2]);
  expect(attempt(g,{type:'BUILD_ROAD',edgeId:cross.id}).valid).toBe(false);
  expect(attempt(g,{type:'BUILD_BRIDGE',edgeId:cross.id}).valid).toBe(false);
  g=apply(g,{type:'BUILD_ROAD',edgeId:road});
  expect(g.players[0].coins).toBe(2);
  expect(g.players[0].roadsBuilt).toBe(1);
});

it('charges two brick and one wood per bridge, enforces three pieces and connects across the river',() => {
  const g=riverGame();
  const e=g.edges.find((e) => e.crossing && e.land.length===2);
  const [v,w]=e.vertexIds.map((i) => g.vertices[i]);
  const link=v.adjacentEdgeIds.find((i) => !g.edges[i].crossing);
  resource(g,'brick',2);
  resource(g,'wood',1);
  const a={type:'BUILD_BRIDGE',edgeId:e.id};
  expect(attempt(g,a).valid).toBe(false);
  g.edges[link].road={playerId:'0'};
  g.players[0].roadsBuilt=15;
  expect(attempt(g,{...a,type:'BUILD_ROAD'}).valid).toBe(false);
  expect(attempt({...g,freeRoadsRemaining:1},a).valid).toBe(false);
  expect(attempt(g,{...a,edgeId:link}).valid).toBe(false);
  g.players[0].bridgesBuilt=3;
  expect(attempt(g,a).valid).toBe(false);
  g.players[0].bridgesBuilt=2;
  v.building={playerId:'1',type:'settlement'};
  expect(attempt(g,a).valid).toBe(false);
  v.building=null;
  expect(bridgeSites(g,g.players[0])).toContain(e);
  expect(scenarioIdle(g,g.players[0])).toBe(false);
  const after=apply(g,a);
  expect(after.players[0]).toMatchObject({coins:3,bridgesBuilt:3,route:2,roadsBuilt:15,resources:{brick:0,wood:0}});
  expect(after.bank).toMatchObject({wood:19,brick:19});
  expect(after.edges[e.id].road).toEqual({bridge:true,playerId:'0'});
  expect(attempt(after,a).valid).toBe(false);
  expect(canSettle(after,'0',after.vertices[w.id])).toBe(true);
  expect(w.adjacentEdgeIds.some((i) => canLink(after,'0',after.edges[i],'road'))).toBe(true);
  expect(scenarioIdle(after,after.players[0])).toBe(false);
});

it('pays a bank trade at port rates, limits gold purchases separately on each paired turn and blocks forged terms',() => {
  let g=riverGame(5);
  resource(g,'wool',2);
  resource(g,'wood',3);
  g.players[0].coins=4;
  expect(purchase(g,{wool:1},{gold:1}).valid).toBe(false);
  expect(purchase(g,{gold:1},{ore:1}).valid).toBe(false);
  for (const items of [{gold:-2},{gold:2.2},{gold:'2'},{gold:6},{coins:1},{}])
    expect(purchase(g,items,{ore:1}).valid).toBe(false);
  expect(purchase(g,{gold:2},{gold:1}).valid).toBe(false);
  g=purchase(g,{wool:2,wood:3},{gold:2}).newState;
  expect(g.players[0].coins).toBe(6);
  expect(g.goldBuys).toBe(0);
  expect(purchase(g,{gold:6},{wood:3}).valid).toBe(false);
  const order={offer:{gold:4},request:{ore:1,wheat:1}};
  expect(riverTerms(g,g.players[0],order,{...rates(),gold:2}).bank).toBe(true);
  g=purchase(g,order.offer,order.request).newState;
  expect(g.players[0]).toMatchObject({coins:2,resources:{ore:1,wheat:1}});
  expect(g.goldBuys).toBe(2);
  expect(purchase(g,{gold:2},{ore:1}).valid).toBe(false);
  expect(scenarioIdle(g,g.players[0])).toBe(true);
  g=apply(JSON.parse(JSON.stringify(g)),{type:'END_TURN'});
  expect(g.currentPlayerId).toBe('3');
  expect(g.goldBuys).toBe(0);
  g.players[3].coins=2;
  expect(exchange(g,{type:'OFFER_TRADE',offer:{gold:1},request:{ore:1}}).valid).toBe(false);
  expect(purchase(g,{gold:2},{ore:1}).valid).toBe(true);
  g.bank.ore=0;
  expect(purchase(g,{gold:2},{ore:1}).valid).toBe(false);
});

it('saves gold offers, allows one authenticated accepting seat and rechecks wealth on both sides',() => {
  const start=riverGame();
  start.settings.gameMode='online';
  start.players[0].coins=2;
  start.players[2].coins=1;
  resource(start,'wood',1,'2');
  const give={type:'OFFER_TRADE',offer:{gold:1},request:{wood:1}};
  const g=JSON.parse(JSON.stringify(exchange(start,give).newState));
  expect(g.players.map((p) => p.wealthPoints)).toEqual([1,-2,0]);
  const accept={type:'ACCEPT_TRADE',offerId:g.pendingTradeOffer.id};
  expect(exchange(g,accept,'0').valid).toBe(false);
  expect(exchange(g,accept,'1').valid).toBe(false);
  expect(exchange(g,{...accept,offerId:'stale'},'2').valid).toBe(false);
  expect(exchange(g,{...accept,type:'CANCEL_TRADE'},'2').valid).toBe(false);
  const refused=exchange(g,{...accept,type:'REJECT_TRADE'},'1').newState;
  expect(exchange(refused,accept,'1').valid).toBe(false);
  const settled=exchange(refused,accept,'2').newState;
  expect(settled.players.map((p) => p.coins)).toEqual([1,0,2]);
  expect(settled.players.map((p) => p.wealthPoints)).toEqual([0,-2,1]);
  expect(settled.players[0].resources.wood).toBe(1);
  expect(settled.players[2].resources.wood).toBe(0);
  expect(settled.pendingTradeOffer).toBeNull();
  expect(exchange(settled,accept,'2').valid).toBe(false);
  expect(exchange(g,{...accept,type:'CANCEL_TRADE'},'0').newState.players[0].coins).toBe(2);
});

it('keeps all tied minima poor and takes the leader bonus away on a tie, then wins at ten on a sole lead',() => {
  const g=riverGame();
  g.players[1].coins=1;
  Object.assign(g.players[0],{settlementsBuilt:1,citiesBuilt:4});
  resource(g,'wool',4);
  const first=purchase(g,{wool:2},{gold:1}).newState;
  expect(first.players.map((p) => p.wealthPoints)).toEqual([0,0,-2]);
  expect(score(first.players[0])).toBe(9);
  const won=purchase(first,{wool:2},{gold:1}).newState;
  expect(won.winnerId).toBe('0');
  expect(score(won.players[0])).toBe(10);
  const poor=purchase({...first,players:first.players.map((p) => ({...p,coins:2}))},{gold:2},{wheat:1}).newState;
  expect(poor.players.map((p) => p.wealthPoints)).toEqual([-2,0,0]);
  expect(score(poor.players[0])).toBe(7);
});

it('passes the dual token to normal production on 2 and 12 without altering the saved map',() => {
  const g=riverGame();
  g.phase='roll';
  const tile=g.hexes.find((h) => h.dual);
  for (const total of [2,12]) {
    const res=scenarioPlay({distribute:(sum,state) => {
      expect(sum).toBe(total);
      expect(state.hexes.filter((h) => h.numberToken===sum).map((h) => h.id)).toEqual([tile.id]);
    }},()=>total/2-1,{type:'ROLL_DICE'},'0',g);
    expect(res.newState.hexes).toEqual(g.hexes);
  }
});

it('never counts gold as cards on a seven or gives it to a robber',() => {
  let g=riverGame();
  g.phase='roll';
  g.players[1].coins=9;
  resource(g,'ore',1,'1');
  const h=g.hexes.find((t) => t.type!=='desert');
  place(g,g.vertices.find((v) => v.adjacentHexIds.includes(h.id)),'1');
  const dice=[0,5];
  g=apply(g,{type:'ROLL_DICE'},'0',()=>dice.shift());
  expect(g.phase).toBe('move_robber');
  g=apply(g,{type:'MOVE_ROBBER',hexId:h.id,stealFromPlayerId:'1'});
  expect(g.players[0].resources.ore).toBe(1);
  expect(g.players[1].coins).toBe(9);
  expect(g.players[0].coins).toBe(0);
});

it('retains the poor penalty through a city upgrade, never awards city gold and checks the scenario target',() => {
  const g=riverGame();
  const v=g.vertices.find((v) => v.adjacentHexIds.some((i) => g.hexes[i].river));
  place(g,v);
  g.players[0].settlementsBuilt=3;
  g.players[0].citiesBuilt=3;
  const base={play:(a,id,board) => {
    // Simulate the publisher checking building points before the scenario bonus.
    --board.players[0].settlementsBuilt;
    ++board.players[0].citiesBuilt;
    board.vertices[a.vertexId].building.type='city';
    if (board.settings.victoryPoints<=10) board.status='finished';
    return {valid:true,newState:board};
  }};
  const upgraded=scenarioPlay(base,draw,{type:'BUILD_CITY',vertexId:v.id},'0',g).newState;
  expect(upgraded.settings.victoryPoints).toBe(10);
  expect(upgraded.status).toBe('playing');
  expect(score(upgraded.players[0])).toBe(8);
  expect(upgraded.players[0].coins).toBe(0);
});

it('restores the correct shared-device responder for a gold request and closes it after every decline',() => {
  const g=riverGame(4);
  resource(g,'wheat',1);
  g.players[2].coins=4;
  let offered=exchange(g,{type:'OFFER_TRADE',offer:{wheat:1},request:{gold:2}}).newState;
  const decline={type:'REJECT_TRADE',offerId:offered.pendingTradeOffer.id};
  const accept={...decline,type:'ACCEPT_TRADE'};
  expect(actor(offered)).toBe('1');
  expect(exchange(offered,accept,'2').valid).toBe(false);
  offered=exchange(offered,decline).newState;
  expect(actor(JSON.parse(JSON.stringify(offered)))).toBe('2');
  const settled=exchange(offered,accept).newState;
  expect(settled.players.map((p) => p.coins)).toEqual([2,0,2,0]);
  expect(settled.players.map((p) => p.wealthPoints)).toEqual([0,-2,0,-2]);
  expect(settled.players[2].resources.wheat).toBe(1);
  expect(actor(settled)).toBe('0');
  const declined=exchange(exchange(offered,decline).newState,decline).newState;
  expect(declined.pendingTradeOffer).toBeNull();
  expect(actor(declined)).toBe('0');
  expect(declined.players[0].resources.wheat).toBe(1);
});

it.each(['PLAY_MONOPOLY','PLAY_YEAR_OF_PLENTY','PLAY_ROAD_BUILDING'])('preserves the outstanding roll after %s on new sea boards',(type)=>{
  const g={...seaTable('shores'),phase:'roll',status:'playing'};
  const base={buy:(next) => ({valid:next.phase==='action'}),play(a,id,next) {
    if (next.phase!=='action') return {valid:false};
    if (a.type==='PLAY_ROAD_BUILDING') next.freeRoadsRemaining=2;
    byId(next,id).devCardPlayedThisTurn=true;
    return {valid:true,newState:next};
  }};
  expect(scenarioPlay(base,draw,{type},'0',g).valid).toBe(false);
  g.settings.boardSetup='variable';
  expect(scenarioPlay(base,draw,{type:'BUY_DEV_CARD'},'0',g).valid).toBe(false);
  const result=scenarioPlay(base,draw,{type},'0',g);
  expect(result.valid).toBe(true);
  let next=result.newState;
  if (type==='PLAY_ROAD_BUILDING') {
    expect(attempt(next,{type:'ROLL_DICE'}).valid).toBe(false);
    expect(attempt(next,{type:'END_TURN'}).valid).toBe(false);
    const coast=home(next);
    place(next,coast);
    const edgeId=coast.adjacentEdgeIds.find((i) => canLink(next,'0',next.edges[i],'ship'));
    next=apply(next,{type:'BUILD_SHIP',edgeId});
    expect(next.newShips).toEqual([edgeId]);
    next=apply(JSON.parse(JSON.stringify(next)),{type:'SKIP_ROUTES'});
  }
  expect(next.phase).toBe('roll');
  expect(next.beforeRoll).toBeUndefined();
  expect(next.players[0].devCardPlayedThisTurn).toBe(true);
  expect(g.players[0].devCardPlayedThisTurn).toBeFalsy();
});

it('finishes a pre-roll gold discovery before returning to the dice',()=>{
  let g={...fogTable(),status:'playing',phase:'action',beforeRoll:true,freeRoadsRemaining:1};
  g.settings.boardSetup='fixed';
  const {origin,edgeId}=fogEdge(g);
  place(g,g.vertices[origin]);
  g.private.fog.tiles=['gold'];
  g.private.fog.numbers=[4];
  g=apply(g,{type:'BUILD_SHIP',edgeId});
  expect(g.phase).toBe('gold');
  expect(attempt(g,{type:'ROLL_DICE'}).valid).toBe(false);
  g=apply(JSON.parse(JSON.stringify(g)),{type:'TAKE_GOLD',resource:'wheat'});
  expect(g.phase).toBe('roll');
  expect(g.newShips).toEqual([edgeId]);
  expect(g.players[0].resources.wheat).toBe(1);
});
