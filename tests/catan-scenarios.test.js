import { expect, it } from 'vitest';
import { draw, scenarioMap } from '../src/library/scenarios/map.js';
import {
  actor, awardRoutes, byId, canLink, canSettle, goods, openShip, routeLength, scenarioPlay, score,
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
