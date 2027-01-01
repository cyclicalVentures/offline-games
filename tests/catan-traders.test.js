import { expect, it } from 'vitest';
import { draw, scenarioMap } from '../src/library/scenarios/map.js';
import { traderSetup } from '../src/library/scenarios/traders-setup.js';
import { canRaid, goods, score, scenarioPlay, traderBaseCards, victims } from '../src/library/scenarios/rules.js';

// An inventory for testing transcription only. It is not a face/back key.
const inventory = [2,3,4,5,6,8,9,10,11,12].flatMap(n=>Array(n===2||n===12?2:3).fill(n));
const island = (mode,n,seed,robber)=>scenarioMap(n,seed,false,false,
  traderSetup(mode,n,inventory.join(' ')),undefined,{robber});

function table(scenario, count = 3) {
  const players = Array.from({length:count}, (_, i) => ({
    id:String(i), devCards:[], devCardsBoughtThisTurn:[], roadsBuilt:0, settlementsBuilt:2,
    citiesBuilt:0, islands:[], resources:Object.fromEntries(goods.map((r) => [r, 3])),
  }));
  return { ...island(scenario,count,83), scenario, players, turnOrder:players.map((p) => p.id),
    status:'playing', phase:'action', currentPlayerId:'0', settings:{victoryPoints:11, gameMode:'online'},
    pirate:null, private:{seed:8}, log:[], bank:Object.fromEntries(goods.map((r) => [r, 8])) };
}

it.each(['friendly','harbors'])('deals the full variable mainland and skips every desert for %s',mode=>{
  for(const n of [3,4,5,6]) {
    const big=n>4;
    const route=big ? [2,1,0,3,7,12,18,23,27,28,29,26,22,17,11,6,5,4,8,13,19,24,25,21,16,10,9,14,20,15] :
      [2,1,0,3,7,12,16,17,18,15,11,6,5,4,8,13,14,10,9];
    expect(traderSetup(mode,n).ready).toBe(!big);
    expect(traderSetup(mode,n,'7').ready).toBe(!big);
    const positions=new Set();
    for(let seed=0;seed<32;seed++) {
      const g=island(mode,n,seed);
      const deserts=g.hexes.filter(h=>h.type==='desert');
      expect(g.hexes.filter(h=>h.hasRobber)).toEqual([deserts[0]]);
      expect(deserts.every(h=>h.numberToken===null)).toBe(true);
      expect(['forest','hill','pasture','field','mountain','desert'].map(t=>g.hexes.filter(h=>h.type===t).length))
        .toEqual(big?[6,5,6,6,5,2]:[4,3,4,4,3,1]);
      expect(route.map(i=>g.hexes[i].numberToken).filter(Boolean)).toEqual(big ?
        inventory : [5,2,6,3,8,10,9,12,11,4,8,10,9,4,5,6,3,11]);
      expect(g.edges.filter(e=>e.port==='wool')).toHaveLength(big?2:1);
      if (big) {
        const other=island(mode,n,seed,deserts[1].id);
        expect(other.hexes.filter(h=>h.hasRobber).map(h=>h.id)).toEqual([deserts[1].id]);
        expect(other.edges).toEqual(g.edges);
        expect(island(mode,n,seed,g.hexes.find(h=>h.numberToken).id)).toEqual(g);
      }
      positions.add(g.hexes.map(h=>h.type).join());
    }
    expect(positions.size).toBe(32);
  }
});

it.each([3,4,5,6])('has a connected land graph and spaced ports for %i seats', (n) => {
  const g = table('harbors', n);
  expect(g.hexes).toHaveLength(n > 4 ? 30 : 19);
  expect(g.edges.every((e) => !e.sea.length && e.land.length)).toBe(true);
  expect(g.vertices.filter((v) => v.harbor)).toHaveLength(n > 4 ? 22 : 18);
  expect(g.hexes.every((t) => t.island === 0)).toBe(true);
});

it.each(['friendly','harbors','rivers','fishing','merchant-trains'])('keeps the roll outstanding for base cards in %s',mode=>{
  const base={
    buy:g=>({valid:g.phase==='action'}),
    play:(a,id,g)=>{
      if(g.phase!=='action' || g.players[0].devCardPlayedThisTurn) return {valid:false};
      g.players[0].devCardPlayedThisTurn=true;
      if(a.type==='PLAY_ROAD_BUILDING') g.freeRoadsRemaining=2;
      return {valid:true,newState:g};
    },
  };
  const play=(g,type,id='0')=>scenarioPlay(base,draw,{type},id,g,[]);
  for (const count of [3,6]) {
    const g={...table(mode,count),phase:'roll'};
    expect(play(g,'PLAY_MONOPOLY').valid).toBe(false);
    g.settings.tradersEdition=2025;
    expect(play(g,'BUY_DEV_CARD').valid).toBe(false);
    expect(play(g,'PLAY_YEAR_OF_PLENTY','1').valid).toBe(false);
    for(const type of ['PLAY_MONOPOLY','PLAY_YEAR_OF_PLENTY','PLAY_ROAD_BUILDING']) {
      let next=play(g,type).newState;
      if(type==='PLAY_ROAD_BUILDING') {
        expect(next.freeRoadsRemaining).toBe(2);
        expect(play(next,'ROLL_DICE').valid).toBe(false);
        expect(play(next,'END_TURN').valid).toBe(false);
        next=play(JSON.parse(JSON.stringify(next)),'SKIP_ROUTES').newState;
      }
      expect(next.phase).toBe('roll');
      expect(next.beforeRoll).toBeUndefined();
      expect(next.players[0].devCardPlayedThisTurn).toBe(true);
      expect(play(next,'PLAY_MONOPOLY').valid).toBe(false);
      expect(next.settings.victoryPoints).toBe(g.settings.victoryPoints);
    }
  }
});

it('keeps the timing of special decks and older custom games',()=>{
  for (const scenario of ['trade-wagons','barbarian-attack','cities-knights','new-shores'])
    expect(traderBaseCards({scenario,settings:{tradersEdition:2025}})).toBe(false);
  expect(traderBaseCards(table('fishing'))).toBe(false);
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
