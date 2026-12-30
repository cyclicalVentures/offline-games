import { expect, it } from 'vitest';
import { draw, scenarioMap } from '../src/library/scenarios/map.js';
import { canRaid, goods, score, scenarioPlay, victims } from '../src/library/scenarios/rules.js';

function table(scenario, count = 3) {
  const players = Array.from({length:count}, (_, i) => ({
    id:String(i), devCards:[], devCardsBoughtThisTurn:[], roadsBuilt:0, settlementsBuilt:2,
    citiesBuilt:0, islands:[], resources:Object.fromEntries(goods.map((r) => [r, 3])),
  }));
  return { ...scenarioMap(count, 83, false), scenario, players, turnOrder:players.map((p) => p.id),
    status:'playing', phase:'action', currentPlayerId:'0', settings:{victoryPoints:11, gameMode:'online'},
    pirate:null, private:{seed:8}, log:[], bank:Object.fromEntries(goods.map((r) => [r, 8])) };
}

it.each([3,4,5,6])('has a connected land graph and spaced ports for %i seats', (n) => {
  const g = table('harbors', n);
  expect(g.hexes).toHaveLength(n > 4 ? 30 : 19);
  expect(g.edges.every((e) => !e.sea.length && e.land.length)).toBe(true);
  expect(g.vertices.filter((v) => v.harbor)).toHaveLength(n > 4 ? 22 : 18);
  expect(g.hexes.every((t) => t.island === 0)).toBe(true);
});

it('counts port buildings on settlement and upgrade, retains ties and transfers on a strict lead', () => {
  let g = table('harbors');
  const ports = g.edges.filter((e) => e.port).map((e) => e.vertexIds[0]);
  const [a,b,c,d] = ports;
  const other = (n) => g.vertices[n];
  for (const [v, playerId] of [[a,'0'],[b,'0'],[c,'1'],[d,'1']])
    other(v).building = {playerId,type:'settlement'};
  function upgrade(id, vertexId) {
    g.currentPlayerId = id;
    const base = {play: (a,p,g) => {
      g.vertices[a.vertexId].building.type='city';
      g.players[+p].citiesBuilt++;
      g.players[+p].settlementsBuilt--;
      return {valid:true,newState:g};
    }};
    g = scenarioPlay(base, draw, {type:'BUILD_CITY',vertexId}, id, g).newState;
  }
  upgrade('0',a);
  expect(score(g.players[0])).toBe(5);
  expect(g.players[0].portPoints).toBe(3);
  upgrade('1',c);
  expect(score(g.players[1])).toBe(3);
  expect(score(g.players[0])).toBe(5);
  upgrade('1',d);
  expect(score(g.players[1])).toBe(6);
  expect(score(g.players[0])).toBe(3);
  expect(g.players[1].strongestPorts).toBe(true);
  const v = other(ports.find((id) => !other(id).building && !other(id).adjacentVertexIds.some((i) => other(i).building)));
  g.edges[v.adjacentEdgeIds[0]].road = {playerId:'1'};
  g.players[1].citiesBuilt = 4;
  g = scenarioPlay({},draw,{type:'BUILD_SETTLEMENT',vertexId:v.id},'1',g).newState;
  expect(g.players[1].portPoints).toBe(5);
  expect(g.winnerId).toBe('1');
});

it('protects visible two-point players from both a seven and a knight, even with a hidden point', () => {
  const g = table('friendly');
  const v = g.vertices.find((v)=>v.adjacentHexIds.some((i)=>!g.hexes[i].hasRobber));
  const target = v.adjacentHexIds.find((i)=>!g.hexes[i].hasRobber);
  v.building = {playerId:'1',type:'settlement'};
  g.players[1].devCards = ['victory_point'];
  g.players[0].devCards = ['knight'];
  const move = { type:'PLAY_KNIGHT', hexId:target, stealFromPlayerId:'1' };
  expect(canRaid(g,target)).toBe(false);
  expect(scenarioPlay({},draw,move,'0',g).valid).toBe(false);
  g.phase='move_robber';
  move.type='MOVE_ROBBER';
  expect(scenarioPlay({},draw,move,'0',g).valid).toBe(false);
  g.players[1].settlementsBuilt++;
  expect(canRaid(g,target)).toBe(true);
  expect(scenarioPlay({},draw,move,'0',g).valid).toBe(true);
});

it('falls back to the desert with no theft from protected players when no normal move exists', () => {
  const g = table('friendly');
  const desert = g.hexes.find((h) => h.hasRobber);
  for (const v of g.vertices) v.building={playerId:'1',type:'settlement'};
  expect(canRaid(g,desert.id)).toBe(true);
  expect(victims(g,'0',desert.id)).toEqual([]);
  g.phase='move_robber';
  const move = { type:'MOVE_ROBBER',hexId:desert.id };
  expect(scenarioPlay({},draw,{...move,stealFromPlayerId:'1'},'0',g).valid).toBe(false);
  const next = scenarioPlay({},draw,move,'0',g).newState;
  expect(next.phase).toBe('action');
  expect(next.players[1].resources).toEqual(g.players[1].resources);
});
