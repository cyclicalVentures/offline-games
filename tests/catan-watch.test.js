import { expect, it } from 'vitest';
import { draw, scenarioMap, shuffled } from '../src/library/scenarios/map.js';
import { actor, canLink, canSettle, goods, scenarioPlay, score, routeLength } from '../src/library/scenarios/rules.js';
import { watchRules } from '../src/library/scenarios/watch.js';
import { rollEvent } from '../src/library/roll-feedback.js';

const watch = watchRules();
function table(count = 3) {
  const players = Array.from({length:count}, (_,i) => ({
    id:String(i), resources:Object.fromEntries(goods.map((k) => [k,0])),
    settlementsBuilt:0,citiesBuilt:0,roadsBuilt:0,devCards:[],islands:[],
  }));
  const g = {
    ...scenarioMap(count,7,false), scenario:'watch', players, turnOrder:players.map((p) => p.id),
    status:'playing',currentPlayerId:'0',settings:{victoryPoints:13,gameMode:'hotseat'},
    phase:'action',private:{seed:101},bank:Object.fromEntries(goods.map((k) => [k,19])),
    log:[],gold:[],pirate:null,
  };
  watch.prepare(g,shuffled);
  return g;
}
function grant(g,k,n,id = 0) {
  g.players[id].resources[k]+=n;
  g.bank[k]-=n;
}
function city(g,i,id = 0) {
  g.vertices[i].building = {playerId:String(id),type:'city'};
  ++g.players[id].citiesBuilt;
}
const command = (kind,fields = {}) => ({ type:'WATCH',kind,...fields });
const tryMove = (g,a,id = actor(g), random = draw) => scenarioPlay({watch}, random, a, id, g);
const move = (g,a) => {
  const r = tryMove(g,a);
  expect(r.valid,r.error).toBe(true);
  return r.newState;
};
function roll(g,a,b,face) {
  const draws=[a-1,b-1,face];
  g.phase='roll';
  const result = tryMove(g,{type:'ROLL_DICE'},actor(g),() => draws.shift() ?? 0);
  expect(result.valid).toBe(true);
  return result.newState;
}
it.each([3,4,5,6])('starts each of %i players with a settlement, city and two roads', (n) => {
  let g = Object.assign(table(n),{status:'initial_placement',phase:'initial_settlement',initialPlacementRound:1,initialPlacementIndex:0});
  for(let i=0;i<2*n;i++) {
    const id = actor(g);
    const vertexId = g.vertices.find((v) => canSettle(g,id,v)).id;
    g = move(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId});
    const edgeId = g.edges.find((e) => canLink(g,id,e,'road')).id;
    g = move(JSON.parse(JSON.stringify(g)),{type:'BUILD_ROAD',edgeId});
  }
  expect(g.phase).toBe('roll');
  expect(g.players.every((p) => p.settlementsBuilt === 1 && p.citiesBuilt === 1 && p.roadsBuilt === 2 && score(p) === 3)).toBe(true);
  expect(g.hexes.some((t) => t.hasRobber)).toBe(false);
});

it.each([['forest','wood','paper'],['pasture','wool','cloth'],['mountain','ore','coin'],
  ['field','wheat','wheat'],['hill','brick','brick']])('pays %s output to cities, including receipts', (type,raw,extra) => {
  const g = table(), tile = g.hexes.find((t) => t.type === type);
  city(g,g.vertices.find((v) => v.adjacentHexIds.includes(tile.id)).id);
  const a = Math.floor(tile.numberToken/2);
  const s = roll(g,a,tile.numberToken-a,3);
  const awards = rollEvent(s).awards.filter((x) => x.index === tile.id);
  expect(awards.map((x) => x.kind)).toEqual([raw,extra]);
  for (const k of Object.keys(s.bank))
    expect(s.bank[k] + s.players[0].resources[k]).toBe(g.bank[k]);
  tile.hasRobber=true;
  expect(rollEvent(roll(g,a,tile.numberToken-a,3)).awards.some((x) => x.index === tile.id)).toBe(false);
});

it('checks cost, road, owner, activation, rank requirements and the attack reset', () => {
  let g=table();
  const e = g.edges[0], vertexId=e.vertexIds[0];
  const recruit=command('recruit',{vertexId});
  expect(tryMove(g,recruit).valid).toBe(false);
  for(const k of ['ore','wool','wheat']) grant(g,k,3);
  expect(tryMove(g,recruit).valid).toBe(false);
  g.edges[0].road={playerId:'0'};
  g=move(g,recruit);
  expect(tryMove(g,recruit).valid).toBe(false);
  expect(canSettle(g,'0',g.vertices[vertexId])).toBe(false);
  expect(watch.force(g)).toBe(0);
  const activate=command('activate',{vertexId});
  expect(tryMove(g,activate,'1').valid).toBe(false);
  g=move(g,activate);
  expect(tryMove(g,activate).valid).toBe(false);
  const promote=command('promote',{vertexId});
  g=move(g,promote);
  expect(watch.force(g)).toBe(2);
  g.vertices[vertexId].knight.promoted=false;
  expect(tryMove(g,promote).valid).toBe(false);
  g.players[0].levels.coin=3;
  g=move(g,promote);
  expect(watch.force(g)).toBe(3);
  for(let i=0;i<3;i++) city(g,10+i,i);
  g.fleet=6;
  g=roll(g,3,4,0);
  expect(g.players[0].defenses).toBe(1);
  expect(watch.force(g)).toBe(0);
  expect(g.phase).toBe('move_robber');
  expect(g.fleet).toBe(0);
  expect(g.hexes.filter((t) => t.hasRobber)).toHaveLength(1);
});

it('blocks rival routes through a knight while permitting its own road', () => {
  const g=table(), v=g.vertices.find((v) => v.adjacentEdgeIds.length===3);
  const [a,b,c]=v.adjacentEdgeIds.map((i)=>g.edges[i]);
  a.road=b.road={playerId:'1'};
  expect(routeLength(g,'1')).toBe(2);
  v.knight={playerId:'0',rank:1,active:false};
  expect(routeLength(g,'1')).toBe(1);
  expect(canLink(g,'1',c,'road')).toBe(false);
  expect(tryMove(g,command('activate',{vertexId:v.id})).valid).toBe(false);
});

it('downgrades each tied weakest exposed seat, preserves metropolises and removes walls', () => {
  const g=table();
  for(let i=0;i<3;i++) city(g,i,i);
  g.vertices[0].metro='coin';
  g.vertices[1].wall=true;
  g.fleet=6;
  const s=roll(g,3,4,0);
  expect(s.players.map((p)=>p.citiesBuilt)).toEqual([1,0,0]);
  expect(s.players.map((p)=>p.settlementsBuilt)).toEqual([0,1,1]);
  expect(s.vertices[1].wall).toBeUndefined();
});

it('awards tied defenders progress instead of points, including after restore', () => {
  const g=table();
  city(g,0); city(g,1,1);
  for(let i=0;i<2;i++) g.vertices[4+i].knight={playerId:String(i),rank:1,active:true};
  g.fleet=6;
  const s=roll(g,3,4,0);
  expect(s.players.map((p)=>p.defenses)).toEqual([0,0,0]);
  expect(s.players.map((p)=>p.devCards.length)).toEqual([1,1,0]);
  expect(roll(JSON.parse(JSON.stringify(g)),3,4,0).private).toEqual(s.private);
});

it('tracks visible wall thresholds, commodity discards and the first-attack robber gate', () => {
  let g=table();
  city(g,1);
  grant(g,'brick',2);
  grant(g,'paper',5);
  grant(g,'wood',4);
  g=move(g,command('wall',{vertexId:1}));
  expect(roll(g,3,4,0).phase).toBe('action');
  grant(g,'wood',1);
  g=roll(g,3,4,0);
  expect(g.phase).toBe('discard');
  expect(tryMove(g,{type:'DISCARD_CARDS',cards:{wood:5}}).valid).toBe(false);
  for(const cards of [{paper:6},{paper:3},{wood:6,coin:-1},{bogus:5}])
    expect(tryMove(g,command('discard',{cards})).valid).toBe(false);
  g=move(g,command('discard',{cards:{paper:5}}));
  expect(g.bank.paper).toBe(12);
  expect(g.phase).toBe('action');
});

it('requires a city, spends commodities, transfers the metropolis at level five and scores on turn', () => {
  let g=table();
  const improve=command('improve',{key:'paper'});
  grant(g,'paper',4);
  expect(tryMove(g,improve).valid).toBe(false);
  city(g,1);
  g.players[0].levels.paper=3;
  g=move(g,improve);
  expect(g.players[0].resources.paper).toBe(0);
  expect(score(g.players[0])).toBe(4);
  expect(g.vertices[1].metro).toBe('paper');
  city(g,2,1);
  g.currentPlayerId='1';
  g.players[1].levels.paper=3;
  grant(g,'paper',9,1);
  g=move(g,improve);
  expect(score(g.players[1])).toBe(2);
  g.players[1].defenses=9;
  g=move(g,improve);
  expect(g.vertices[1].metro).toBeUndefined();
  expect(g.vertices[2].metro).toBe('paper');
  expect(score(g.players[1])).toBe(13);
  expect(g.winnerId).toBe('1');
});

it('uses the first die for progress eligibility, checks ownership and applies all six effects', () => {
  const g=table();
  g.players[0].levels.paper=1;
  expect(roll(g,3,2,3).players[0].devCards).toEqual([]);
  const drawn=roll(g,2,3,3);
  expect(drawn.players[0].devCards).toHaveLength(1);
  for(const [key,[,,resource]] of Object.entries(watch.effects)) {
    const a=command('progress',{key});
    const s=table();
    expect(tryMove(s,a).valid).toBe(false);
    s.players[0].devCards.push(key);
    s.vertices[0].knight={playerId:'0',active:false,rank:1};
    const next=move(s,a);
    expect(next.players[0].devCards).toEqual([]);
    expect(resource ? next.players[0].resources[resource] : watch.force(next)).toBe(resource ? 2 : 1);
    expect(tryMove(next,a).valid).toBe(false);
  }
});
it('checks market cost and bank stock, and grants Science III choices on blank rolls', () => {
  const g=table();
  const market=command('market',{key:'paper',resource:'ore'});
  grant(g,'paper',2);
  expect(tryMove(g,market).valid).toBe(false);
  g.players[0].levels.cloth=3;
  expect(move(g,market).players[0].resources.ore).toBe(1);
  g.bank.ore=0;
  expect(tryMove(g,market).valid).toBe(false);
  g.players[0].levels.paper=3;
  const s=roll(g,2,4,1);
  expect(s.phase).toBe('gold');
  expect(move(s,{type:'TAKE_GOLD',resource:'brick'}).phase).toBe('action');
});

function patrol(n = 3) {
  const game = table(n);
  game.scenario = 'knights';
  game.settings.paired = n > 4;
  // A continuous road with a junction claimed by a second player.
  const vertices = [0,1,2,3,4,5,6,7].map((id) => ({
    id,adjacentEdgeIds:[],adjacentHexIds:[0],adjacentVertexIds:[],island:0,
  }));
  const edges = [[0,1],[1,2],[2,3],[3,4],[4,5],[2,6],[6,7]].map(([a,b],id) => {
    for (const i of [a,b]) vertices[i].adjacentEdgeIds.push(id);
    return {id,vertexIds:[a,b],land:[0],sea:[],road:{playerId:id<5?'0':'1'}};
  });
  game.vertices = vertices;
  game.edges = edges;
  vertices[0].knight = {playerId:'0',rank:2,active:true};
  vertices[2].knight = {playerId:'1',rank:1,active:true};
  return game;
}
const displace = command('march',{from:0,vertexId:2});
it.each([3,4,5,6])('gives the displaced player the saved reply in a %i-seat patrol', (n) => {
  const g = patrol(n);
  expect(routeLength(g,'0')).toBe(3);
  const r = move(g,displace);
  expect(r.phase).toBe('retreat');
  expect(r.longestRoadPlayerId).toBe('0');
  expect(r.currentPlayerId).toBe('0');
  expect(actor(r)).toBe('1');
  expect(r.vertices[2].knight).toMatchObject({active:false,rank:2});
  expect(r.vertices[0].knight).toBeUndefined();
  expect(tryMove(r, {type:'END_TURN'}, '0').valid).toBe(false);
  expect(tryMove(r, {type:'END_TURN'}, '1').valid).toBe(false);
  expect(tryMove(r, command('retreat',{vertexId:5})).valid).toBe(false);
  expect(tryMove(r, command('retreat',{vertexId:7}), '0').valid).toBe(false);
  const restored = move(JSON.parse(JSON.stringify(r)),command('retreat',{vertexId:7}));
  expect(restored.vertices[7].knight).toEqual(g.vertices[2].knight);
  expect(restored.retreat).toBeUndefined();
  expect(actor(restored)).toBe('0');
  expect(restored.phase).toBe('action');
  expect(g.vertices[0].knight.active).toBe(true);
});
it('blocks marching through opponents, displacing an equal or moving along rival roads', () => {
  const g = patrol();
  for (const vertexId of [0,3,6,7]) expect(tryMove(g,command('march',{from:0,vertexId})).valid).toBe(false);
  expect(tryMove(g,command('march',{vertexId:1})).valid).toBe(false);
  g.vertices[2].knight.rank=2;
  expect(tryMove(g,displace).valid).toBe(false);
  g.vertices[2].knight.active=false;
  expect(routeLength(g,'0')).toBe(3);
  expect(tryMove(g,displace).valid).toBe(false);
  delete g.vertices[2].knight;
  city(g,2,1);
  const pass=command('march',{from:0,vertexId:5});
  expect(tryMove(g,pass).valid).toBe(false);
  g.vertices[2].building.playerId='0';
  expect(move(g,pass).vertices[5].knight.active).toBe(false);
});
it('returns stranded pieces, preserves the older scenario and cannot chain displacements', () => {
  const g = patrol();
  g.vertices[6].knight={playerId:'2',rank:1,active:false};
  g.vertices[2].knight.rank=2;
  g.vertices[0].knight.rank=3;
  const r=move(g,displace);
  expect(r.phase).toBe('action');
  expect(r.retreat).toBeUndefined();
  expect(r.vertices.some((v) => v.knight?.playerId === '1')).toBe(false);
  g.scenario='watch';
  expect(tryMove(g,displace).valid).toBe(false);
});
it.each([5,6])('locks newly activated knights until a later turn for %i paired seats', (n) => {
  const g = patrol(n);
  g.vertices[0].knight.active=false;
  grant(g,'wheat',1);
  const activated=move(g,command('activate',{vertexId:0}));
  expect(watch.force(activated)).toBe(3);
  expect(tryMove(activated,displace).valid).toBe(false);
  const next=move(activated,{type:'END_TURN'});
  expect(next.vertices[0].knight.activated).toBeUndefined();
  expect(next.currentPlayerId).toBe('3');
  expect(next.phase).toBe('action');
  expect(tryMove(next,displace,'0').valid).toBe(false);
  expect(tryMove(next,{type:'OFFER_TRADE'}).valid).toBe(false);
  const roller=move(next,{type:'END_TURN'});
  expect(roller.currentPlayerId).toBe('1');
  expect(roller.phase).toBe('roll');
});
it('requires prior activation and adjacency to drive away the robber and spend the action', () => {
  const g=patrol();
  const chase=command('chase',{vertexId:0});
  expect(tryMove(g,chase).valid).toBe(false);
  g.hexes[0].hasRobber=true;
  g.vertices[0].knight.activated=true;
  expect(tryMove(g,chase).valid).toBe(false);
  delete g.vertices[0].knight.activated;
  const r=move(g,chase);
  expect(r.phase).toBe('move_robber');
  expect(r.vertices[0].knight.active).toBe(false);
  expect(tryMove(r,displace).valid).toBe(false);
  const after=move(r,{type:'MOVE_ROBBER',hexId:1});
  expect(after.phase).toBe('action');
  expect(after.hexes[1].hasRobber).toBe(true);
});
it('keeps victory pending until a rival has relocated', () => {
  const g=patrol();
  g.players[0].defenses=11;
  const r=move(g,displace);
  expect(r.status).toBe('playing');
  const won=move(r,command('retreat',{vertexId:6}));
  expect(won.winnerId).toBe('0');
});

it('charges a metropolis only after the owner chooses an ordinary city, including a level-five takeover', () => {
  let g=table();
  g.scenario='knights';
  city(g,0); city(g,1); city(g,2,1); city(g,3,1);
  g.vertices[1].wall=true;
  g.players[0].levels.paper=3;
  grant(g,'paper',4);
  const claim = (vertexId) => command('improve',{key:'paper',vertexId});
  for (const i of [undefined,2,200]) expect(tryMove(g,claim(i)).valid).toBe(false);
  expect(g.players[0].resources.paper).toBe(4);
  g=move(g,claim(1));
  expect(g.vertices[1]).toMatchObject({metro:'paper',wall:true});
  expect(g.players[0].metropolises).toBe(1);
  g.currentPlayerId='1';
  g.players[1].levels.paper=4;
  grant(g,'paper',5,1);
  expect(tryMove(g,claim(1)).valid).toBe(false);
  g=move(g,claim(3));
  expect(g.vertices[3].metro).toBe('paper');
  expect(g.vertices[1].metro).toBeUndefined();
  expect(g.vertices[1].wall).toBe(true);
  expect(g.players[0].metropolises).toBe(0);
  expect(g.players[1].metropolises).toBe(1);
});
it('resolves pillage before production and excludes protected cities', () => {
  const g=table();
  g.scenario='knights';
  const hex=g.hexes.find((h) => h.type==='forest');
  const sites=g.vertices.filter((v) => v.adjacentHexIds.includes(hex.id));
  const [chosen,other,metro]=sites;
  for (const v of [chosen,other,metro]) {
    city(g,v.id);
    v.adjacentHexIds=[hex.id];
  }
  metro.metro='paper';
  chosen.wall=true;
  g.fleet=6;
  const a=Math.floor(hex.numberToken/2);
  const pending=roll(g,a,hex.numberToken-a,0);
  expect(pending.phase).toBe('raid_choice');
  expect(pending.players[0].resources.wood).toBe(0);
  expect(rollEvent(pending)).toBeUndefined();
  expect(tryMove(pending,command('pillage',{vertexId:metro.id})).valid).toBe(false);
  expect(tryMove(pending,command('reward',{key:'paper'})).valid).toBe(false);
  expect(tryMove(pending,{type:'END_TURN'}).valid).toBe(false);
  const answer=command('pillage',{vertexId:chosen.id});
  const after=move(JSON.parse(JSON.stringify(pending)),answer);
  expect(after.players[0].resources).toMatchObject({wood:3,paper:2});
  expect(after.vertices[chosen.id].wall).toBeUndefined();
  expect(after.vertices[chosen.id].building.type).toBe('settlement');
  expect(rollEvent(after).awards).toHaveLength(5);
  expect(tryMove(after,answer).valid).toBe(false);
});
it('counts remaining walls after pillage on a seven, then hands the robber back to the roller', () => {
  const g=table();
  g.scenario='knights';
  g.fleet=6;
  city(g,0,2);city(g,1,2);
  grant(g,'coin',8,2);
  g.vertices[1].wall=true;
  const r=roll(g,3,4,1);
  expect(actor(r)).toBe('2');
  const lose=command('pillage',{vertexId:1});
  expect(tryMove(r,lose,'0').valid).toBe(false);
  expect(move(r,command('pillage',{vertexId:0})).phase).toBe('move_robber');
  const discard=move(r,lose);
  expect(discard.phase).toBe('discard');
  expect(actor(discard)).toBe('2');
  const next=move(discard,command('discard',{cards:{coin:4}}));
  expect(next.phase).toBe('move_robber');
  expect(actor(next)).toBe('0');
});
it.each([3,4,5,6])('queues only tied leaders in turn order and draws once for %i seats', (n) => {
  const g=table(n);
  g.scenario='knights';
  city(g,4); city(g,5);
  g.currentPlayerId='2';
  g.vertices[0].knight={playerId:'0',rank:1,active:true};
  g.vertices[1].knight={playerId:'2',rank:1,active:true};
  g.fleet=6;
  const r=roll(g,4,2,0);
  expect(watch.force(r)).toBe(0);
  expect(r.raidChoices.map((q) => q.id)).toEqual(['2','0']);
  const reward=command('reward',{key:'paper'});
  expect(tryMove(r,reward,'0').valid).toBe(false);
  expect(tryMove(r,command('reward',{key:'invalid'})).valid).toBe(false);
  const first=move(r,reward);
  expect(['orchard','timber']).toContain(first.players[2].devCards[0]);
  expect(first.players[0].devCards).toHaveLength(0);
  expect(tryMove(first,reward,'2').valid).toBe(false);
  const other=command('reward',{key:'coin'});
  const next=move(JSON.parse(JSON.stringify(first)),other);
  expect(next.private).toEqual(move(first,other).private);
  expect(next.players.map((p) => p.devCards)).toEqual(move(first,other).players.map((p) => p.devCards));
  expect(['iron','rally']).toContain(next.players[0].devCards[0]);
  expect(next.raidChoices).toBeUndefined();
  expect(next.phase).toBe('action');
  expect(actor(next)).toBe('2');
});

const rates = () => ({wood:2,ore:4,wool:4,brick:4,wheat:4});
function market(g,offer,request,type='BANK_TRADE') {
  return scenarioPlay({watch,rates},draw,{type,offer,request},actor(g),g);
}
it.each([3,4,5,6])('prices commodity trades with the player’s harbor and trade path for %i seats', (n) => {
  const g=table(n);
  g.scenario='knights';
  watch.prepare(g,shuffled);
  expect(g.bank.paper).toBe(n>4?18:12);
  grant(g,'paper',4);
  grant(g,'wood',2);
  expect(market(g,{paper:3},{wool:1}).valid).toBe(false);
  expect(market(g,{paper:4},{wool:1}).valid).toBe(true);
  g.vertices[2].harbor={type:'generic'};
  city(g,2,1);
  expect(market(g,{paper:3},{wool:1}).valid).toBe(false);
  g.vertices[2].building.playerId='0';
  expect(market(g,{paper:3},{wool:1}).valid).toBe(true);
  expect(market(g,{paper:2},{cloth:1}).valid).toBe(false);
  g.players[0].levels.cloth=3;
  const after=market(g,{paper:2,wood:2},{coin:1,wheat:1}).newState;
  expect(after.players[0].resources).toMatchObject({paper:2,wood:0,coin:1,wheat:1});
  for (const key of ['wood','paper','coin','wheat'])
    expect(after.bank[key]+after.players[0].resources[key]).toBe(g.bank[key]+g.players[0].resources[key]);
});
it('rejects malformed, overlapping, empty, inflated and out-of-stock bank trades', () => {
  const g=patrol();
  grant(g,'paper',4);
  for (const offer of [null,[],{},{paper:-4},{paper:1.5},{paper:8},{gold:4},{paper:'4'},{paper:NaN}]) {
    expect(market(g,offer,{wood:1}).valid).toBe(false);
    expect(market(g,offer,{wood:1},'OFFER_TRADE').valid).toBe(false);
  }
  for (const request of [{paper:1},{ore:0},{ore:2},{wheat:-1},{grain:1}])
    expect(market(g,{paper:4},request).valid).toBe(false);
  g.bank.ore=0;
  expect(market(g,{paper:4},{ore:1}).valid).toBe(false);
  expect(market(g,{paper:4},{ore:1},'OFFER_TRADE').valid).toBe(true);
  g.phase='roll';
  expect(market(g,{paper:4},{wood:1}).valid).toBe(false);
});
it('creates a resumable mixed offer only for the primary player', () => {
  const g=patrol(5);
  grant(g,'paper',4); grant(g,'wood',1);
  const offer={paper:1,wood:1}, request={cloth:1,ore:2};
  const result=market(g,offer,request,'OFFER_TRADE').newState;
  const saved=JSON.parse(JSON.stringify(result));
  expect(saved.pendingTradeOffer).toMatchObject({fromPlayerId:'0',offer,request,rejectedByPlayerIds:[]});
  expect(actor(saved)).toBe('1');
  expect(market(saved,{paper:4},{wheat:1}).valid).toBe(false);
  expect(g.pendingTradeOffer).toBeUndefined();
  g.pairLead='2';
  expect(market(g,offer,request,'OFFER_TRADE').valid).toBe(false);
  expect(market(g,{paper:4},{wheat:1}).valid).toBe(true);
});

it('draws from the roller clockwise, pauses for over-limit rivals and keeps their choices private', () => {
  const g=table();
  g.scenario='knights';
  g.currentPlayerId='1';
  for (const p of g.players) {
    p.levels.paper=1;
    p.devCards=['orchard','kiln','rally','iron'];
  }
  g.private.piles.paper=['timber','orchard','timber'];
  const waiting=roll(g,2,3,3);
  expect(waiting.players.map((p) => p.devCards.at(-1))).toEqual(['timber','timber','orchard']);
  expect(waiting.raidChoices).toEqual([{id:'2',kind:'return_progress'},{id:'0',kind:'return_progress'}]);
  expect(rollEvent(waiting)).toBeUndefined();
  const one=command('return_progress',{indices:[2]});
  for (const indices of [[],[-1],[5],['0'],[1,1],[0,1]]) {
    expect(tryMove(waiting,command('return_progress',{indices})).valid).toBe(false);
  }
  expect(tryMove(waiting,one,'0').valid).toBe(false);
  expect(tryMove(waiting,command('progress',{key:'orchard'})).valid).toBe(false);
  const second=move(JSON.parse(JSON.stringify(waiting)),one);
  expect(second.private.piles.coin).toEqual(['rally']);
  expect(second.players[2].devCards).toHaveLength(4);
  expect(actor(second)).toBe('0');
  expect(second.log.some((entry) => entry.text.includes('rally'))).toBe(false);
  const ready=move(second,one);
  expect(ready.players[1].devCards).toHaveLength(5);
  expect(ready.phase).toBe('action');
  expect(actor(ready)).toBe('1');
  expect(rollEvent(ready).total).toBe(5);
});
it('returns a played card to the bottom, or requires exact distinct indices before passing', () => {
  const g=patrol(5);
  g.players[0].devCards=['orchard','kiln','rally','iron','timber','flocks'];
  g.private.piles.paper=['timber'];
  for (const indices of [undefined,[0],[2,2],[1,6],[2.2,4]])
    expect(tryMove(g,{type:'END_TURN',indices}).valid).toBe(false);
  const played=move(g,command('progress',{key:'orchard'}));
  expect(played.private.piles.paper).toEqual(['orchard','timber']);
  expect(played.players[0].devCards).toHaveLength(5);
  const passed=move(played,{type:'END_TURN',indices:[2]});
  expect(passed.players[0].devCards).toEqual(['kiln','rally','timber','flocks']);
  expect(passed.private.piles.coin).toEqual(['iron']);
  expect(passed.currentPlayerId).toBe('3');
  expect(move(g,{type:'END_TURN',indices:[3,1]}).players[0].devCards).toEqual(['orchard','rally','timber','flocks']);
});
it('holds a tied defense on the same seat until the extra progress card is resolved', () => {
  const g=patrol();
  city(g,3);
  g.vertices[0].knight.rank=1;
  g.players[1].devCards=['timber','iron','kiln','flocks'];
  g.fleet=6;
  const first=move(roll(g,2,5,0),command('reward',{key:'cloth'}));
  const last=move(first,command('reward',{key:'coin'}));
  expect(actor(last)).toBe('1');
  expect(last.raidChoices).toEqual([{id:'1',kind:'return_progress'}]);
  expect(tryMove(last,command('reward',{key:'coin'})).valid).toBe(false);
  expect(move(last,command('return_progress',{indices:[4]})).phase).toBe('move_robber');
});

function newPatrol(n=3) {
  const g=table(n);
  g.scenario='knights';
  g.settings.paired=n>4;
  watch.prepare(g,shuffled);
  return g;
}
const card=(key,fields) => command('progress',{key,...fields});
function deal(g,keys,id=0,track='paper') {
  const deck=g.private.piles[track];
  for (const key of keys) {
    const i=deck.indexOf(key);
    expect(i).toBeGreaterThanOrEqual(0);
    g.players[id].devCards.push(...deck.splice(i,1));
  }
  g.progressStock[track]=deck.length;
}
it.each([3,4,5,6])('deals a finite reproducible Science pile for %i players and preserves old pairs', (n) => {
  const g=newPatrol(n);
  const deck=g.private.piles.paper;
  expect(deck).toEqual(newPatrol(n).private.piles.paper);
  expect(deck).toHaveLength(18);
  for (const k of ['forecast','hoist','exchange','harvest','clinic','quarry','paving','forge','stonework','press'])
    expect(deck.filter((v) => v===k)).toHaveLength(['stonework','press'].includes(k)?1:2);
  g.players[0].levels.paper=1;
  g.private.piles.paper=[];
  g.progressStock.paper=0;
  expect(roll(g,1,2,3).players[0].devCards).toEqual([]);
  const old=table(n);
  old.scenario='knights';
  old.players[0].levels.paper=1;
  expect(['orchard','timber']).toContain(roll(JSON.parse(JSON.stringify(old)),1,2,3).players[0].devCards[0]);
});
it('scores a public point out of turn without filling the hand or triggering an early win', () => {
  const g=newPatrol();
  deal(g,['forecast','forge','exchange','paving'],1);
  Object.assign(g.players[1],{defenses:12});
  g.players[1].levels.paper=1;
  const deck=g.private.piles.paper;
  deck.push(...deck.splice(deck.indexOf('press'),1));
  const result=roll(g,2,3,3);
  expect(score(result.players[1])).toBe(13);
  expect(result.players[1].devCards).toHaveLength(4);
  expect(result.phase).toBe('action');
  expect(result.status).toBe('playing');
  expect(result.progressStock.paper).toBe(13);
  g.currentPlayerId='1';
  expect(roll(g,2,3,3).winnerId).toBe('1');
});
it('lets the roller pick both dice once and still resolves the seeded event before production', () => {
  const g=newPatrol();
  deal(g,['forecast']);
  const pick=card('forecast',{dice:[2,4]});
  expect(tryMove(g,pick).valid).toBe(false);
  g.phase='roll';
  g.players[1].levels.paper=1;
  g.private.seed=1;
  for (const dice of [[],null,[1],[0,1],[2,3,4],[7,1],['2',3],[1,1.2],[2,NaN]])
    expect(tryMove(g,card('forecast',{dice})).valid).toBe(false);
  expect(tryMove(g,pick,'1').valid).toBe(false);
  const result=move(JSON.parse(JSON.stringify(g)),pick);
  expect(result.lastDiceRoll).toEqual([2,4]);
  expect(result.event).toBe('Science · 2');
  expect(result.players[1].devCards).toEqual([g.private.piles.paper.at(-1)]);
  expect(result.players[0].devCards).toEqual([]);
  expect(result.private.piles.paper[0]).toBe('forecast');
  expect(result.progressStock.paper).toBe(17);
  expect(rollEvent(result).total).toBe(6);
  expect(tryMove(result,pick).valid).toBe(false);
  expect(move(g,{type:'ROLL_DICE',dice:[2,4]}).lastDiceRoll).toEqual([4,1]);
  grant(g,'ore',8);
  expect(move(g,card('forecast',{dice:[3,4]})).phase).toBe('discard');
  g.pendingTradeOffer={fromPlayerId:'0',rejectedByPlayerIds:[]};
  expect(tryMove(g,pick).valid).toBe(false);
});
it('takes one discount per improvement including a free first level and a chosen metropolis', () => {
  const g=newPatrol();
  deal(g,['hoist','hoist']);
  const first=card('hoist',{track:'paper'});
  expect(tryMove(g,first).valid).toBe(false);
  city(g,0);
  city(g,1);
  const one=move(g,first);
  expect(one.players[0].levels.paper).toBe(1);
  expect(one.players[0].resources.paper).toBe(0);
  one.players[0].levels.paper=3;
  grant(one,'paper',2);
  expect(tryMove(one,{...first,vertexId:0,discount:2}).valid).toBe(false);
  grant(one,'paper',1);
  expect(tryMove(one,first).valid).toBe(false);
  const metro=move(one,{...first,vertexId:1});
  expect(metro.vertices[1].metro).toBe('paper');
  expect(metro.players[0].resources.paper).toBe(0);
  expect(metro.players[0].devCards).toEqual([]);
});
it('checks the settlement owner, city supply, exact price and free wall limit', () => {
  const g=newPatrol();
  deal(g,['clinic','stonework']);
  const upgrade=card('clinic',{vertexId:2});
  const wall=card('stonework',{vertexId:2});
  g.vertices[2].building={playerId:'0',type:'settlement'};
  g.players[0].settlementsBuilt=1;
  grant(g,'ore',2);
  expect(tryMove(g,upgrade).valid).toBe(false);
  grant(g,'wheat',1);
  expect(tryMove(g,wall).valid).toBe(false);
  const built=move(g,upgrade);
  expect(built.players[0]).toMatchObject({citiesBuilt:1,settlementsBuilt:0,resources:{wheat:0,ore:0}});
  expect(move(built,wall).vertices[2].wall).toBe(true);
  for (const i of [0,1,3]) { city(built,i); built.vertices[i].wall=true; }
  expect(tryMove(built,wall).valid).toBe(false);
  g.vertices[2].building.playerId='1';
  expect(tryMove(g,upgrade).valid).toBe(false);
  g.vertices[2].building.playerId='0';
  g.players[0].citiesBuilt=4;
  expect(tryMove(g,upgrade).valid).toBe(false);
});
it('swaps only eligible tile discs, never the robber or the terrain', () => {
  const g=newPatrol();
  deal(g,['exchange']);
  const ids=[3,9].map((n) => g.hexes.find((h) => h.numberToken===n).id);
  const [first,second]=ids;
  g.hexes[first].hasRobber=true;
  for (const h of g.hexes.filter((h) => ![3,4,5,9,10,11].includes(h.numberToken))) {
    expect(tryMove(g,card('exchange',{first,second:h.id})).valid).toBe(false);
    expect(tryMove(g,card('exchange',{first:h.id,second})).valid).toBe(false);
  }
  expect(tryMove(g,card('exchange',{first,second:first})).valid).toBe(false);
  const r=move(g,card('exchange',{first,second}));
  expect(r.hexes[first]).toEqual({...g.hexes[first],numberToken:9});
  expect(r.hexes[second]).toEqual({...g.hexes[second],numberToken:3});
  expect(r.progressStock.paper).toBe(18);
});
it.each([['quarry','mountain','ore'],['harvest','field','wheat']])('counts distinct adjacent tiles for %s and respects the bank', (key,type,resource) => {
  const g=newPatrol();
  deal(g,[key]);
  g.vertices[0].adjacentHexIds=[0,1];
  g.vertices[1].adjacentHexIds=[0,2];
  g.vertices[2].adjacentHexIds=[3];
  city(g,0);
  g.vertices[1].building={playerId:'0',type:'settlement'};
  city(g,2,1);
  for(const i of [0,1,3]) g.hexes[i].type=type;
  g.hexes[0].hasRobber=true;
  g.hexes[2].type='hill';
  for(const n of [5,2,0]) {
    g.bank[resource]=n;
    const r=move(g,card(key));
    expect(r.players[0].resources[resource]).toBe(Math.min(4,n));
    expect(r.bank[resource]).toBe(Math.max(0,n-4));
    expect(r.players[0].devCards).toEqual([]);
  }
});
it('checks supply after each free promotion, rank 3 unlock and once per knight', () => {
  const g=newPatrol();
  deal(g,['forge','forge']);
  for(const i of [0,1,2,3]) g.vertices[i].knight={playerId:'0',rank:i<2?1:2,active:i===2};
  const two=card('forge',{first:2,second:0});
  expect(tryMove(g,two).valid).toBe(false);
  g.players[0].levels.coin=3;
  expect(tryMove(g,card('forge',{first:0,second:2})).valid).toBe(false);
  expect(tryMove(g,card('forge',{first:2,second:2})).valid).toBe(false);
  const r=move(g,two);
  expect(r.vertices[2].knight).toMatchObject({rank:3,promoted:true,active:true});
  expect(r.vertices[0].knight).toMatchObject({rank:2,promoted:true,active:false});
  expect(tryMove(r,card('forge',{first:0})).valid).toBe(false);
  expect(move(r,card('forge',{first:3})).vertices[3].knight.rank).toBe(3);
});
it('restores free road placement, blocks unrelated actions and honors the last piece', () => {
  const g=newPatrol(6);
  city(g,0);
  deal(g,['paving','harvest']);
  const r=move(g,card('paving'));
  expect(r.freeRoadsRemaining).toBe(2);
  expect(tryMove(r,card('harvest')).valid).toBe(false);
  expect(tryMove(r,{type:'END_TURN'}).valid).toBe(false);
  const edgeId=r.edges.find((e) => canLink(r,'0',e,'road')).id;
  const one=move(JSON.parse(JSON.stringify(r)),{type:'BUILD_ROAD',edgeId});
  expect(one.players[0].roadsBuilt).toBe(1);
  expect(one.freeRoadsRemaining).toBe(1);
  expect(move(one,{type:'SKIP_ROUTES'}).freeRoadsRemaining).toBe(0);
  g.players[0].roadsBuilt=14;
  expect(move(g,card('paving')).freeRoadsRemaining).toBe(1);
});

it.each([3,4,5,6])('deals the finite Trade stack and pays only the chosen goods at %i seats', (n) => {
  const g=newPatrol(n);
  const deck=g.private.piles.cloth;
  expect(deck).toEqual(newPatrol(n).private.piles.cloth);
  expect(deck).toHaveLength(18);
  for (const [key,n] of Object.entries({merchant:6,levy:4,tariff:2,freight:2,dues:2,pier:2}))
    expect(deck.filter((id) => id===key)).toHaveLength(n);
  deal(g,['levy','tariff'],0,'cloth');
  for (let i=1;i<n;i++) {
    grant(g,'wood',i===1?1:3,i);
    grant(g,'paper',i===2?0:2,i);
  }
  for (const [key,resource] of [['tariff','wood'],['levy','paper'],['levy','fake'],['levy',['wood']]])
    expect(tryMove(g,card(key,{resource})).valid).toBe(false);
  const next=move(move(g,card('levy',{resource:'wood'})),card('tariff',{resource:'paper'}));
  expect(next.players[0].resources).toMatchObject({wood:2*n-3,paper:n-2});
  expect(next.players[1].resources.wood).toBe(0);
  expect(next.players[2].resources.wood).toBe(1);
  expect(next.players[1].resources.paper).toBe(1);
  expect(next.bank).toEqual(g.bank);
  expect(next.progressStock.cloth).toBe(18);
  expect(next.private.piles.cloth.slice(0,2)).toEqual(['tariff','levy']);
});
it('checks nearby merchant placement, 2:1 while blocked, ownership transfer and victory', () => {
  const g=newPatrol();
  deal(g,['merchant'],0,'cloth');
  deal(g,['merchant'],1,'cloth');
  city(g,0);
  city(g,2,1);
  const hexId=g.vertices[0].adjacentHexIds[0];
  g.hexes[hexId].type='mountain';
  g.hexes[hexId].hasRobber=true;
  const far=g.hexes.find((h) => !g.vertices[0].adjacentHexIds.includes(h.id)).id;
  expect(tryMove(g,card('merchant',{hexId:far})).valid).toBe(false);
  grant(g,'ore',2);
  const placed=move(g,card('merchant',{hexId}));
  expect(score(placed.players[0])).toBe(3);
  expect(market(placed,{ore:2},{coin:1}).valid).toBe(true);
  const other=g.vertices[2].adjacentHexIds[0];
  placed.currentPlayerId='1';
  placed.players[1].defenses=10;
  expect(watch.pricesForTrade(placed,placed.players[1],rates).ore).toBe(4);
  const won=move(placed,card('merchant',{hexId:other}));
  expect(won.winnerId).toBe('1');
  expect(score(won.players[0])).toBe(2);
  expect(watch.pricesForTrade(won,won.players[0],rates).ore).toBe(4);
});
it('allows multiple temporary rates and clears them before a second action turn', () => {
  const g=newPatrol(5);
  deal(g,['freight','freight','pier'],0,'cloth');
  grant(g,'paper',4);
  grant(g,'ore',2);
  const first=move(g,card('freight',{resource:'paper'}));
  const both=move(move(first,card('freight',{resource:'ore'})),card('pier'));
  const result=market(both,{paper:4,ore:2},{wood:3});
  expect(result.valid).toBe(true);
  const after=move(result.newState,{type:'END_TURN'});
  expect(after.players[0].freight).toBeUndefined();
  expect(after.players[0].docks).toBeUndefined();
  expect(actor(after)).toBe('3');
  deal(after,['pier'],3,'cloth');
  expect(tryMove(after,card('pier')).valid).toBe(false);
});
it('pauses for a private choice from a higher scorer and refuses forged hands, rivals and quantities', () => {
  const g=newPatrol();
  deal(g,['dues'],0,'cloth');
  grant(g,'coin',2,1);
  grant(g,'wool',1,1);
  const dues=card('dues',{targetId:'1'});
  expect(tryMove(g,dues).valid).toBe(false);
  g.players[1].defenses=1;
  const pending=move(g,dues);
  expect(actor(pending)).toBe('0');
  const collect=command('dues',{cards:['coin','wool']});
  expect(tryMove(pending,collect,'1').valid).toBe(false);
  for (const cards of [null,[],['coin'],['wool','wool'],['paper','coin'],['coin','wool','coin']])
    expect(tryMove(pending,command('dues',{cards})).valid).toBe(false);
  expect(tryMove(pending,{type:'END_TURN'}).valid).toBe(false);
  const next=move(JSON.parse(JSON.stringify(pending)),collect);
  expect(next.players[0].resources).toMatchObject({coin:1,wool:1});
  expect(next.players[1].resources).toMatchObject({coin:1,wool:0});
  expect(next.phase).toBe('action');
  expect(tryMove(next,collect).valid).toBe(false);
  expect(JSON.stringify(next.log)).not.toMatch(/coin|wool/);
  g.players[1].resources.coin=0;
  expect(move(move(g,dues),command('dues',{cards:['wool']})).players[0].resources.wool).toBe(1);
  g.players[1].resources.wool=0;
  expect(move(g,dues).phase).toBe('action');
});
it('saves a face-down offer and accepts only the recipient’s commodity, once per rival per dock card', () => {
  const g=newPatrol();
  deal(g,['pier','pier'],0,'cloth');
  grant(g,'wood',2);
  grant(g,'coin',2,1);
  const offer=command('dock',{resource:'wood',targetId:'1'});
  expect(tryMove(g,offer).valid).toBe(false);
  const ready=move(g,card('pier'));
  for(const change of [{resource:'wheat'},{resource:'coin'},{targetId:'0'},{targetId:'9'}])
    expect(tryMove(ready,{...offer,...change}).valid).toBe(false);
  const pending=move(ready,offer);
  expect(pending.progressChoice).toEqual({kind:'dock_reply',id:'1'});
  expect(actor(pending)).toBe('1');
  expect(pending.private.dockResource).toBe('wood');
  const pay=command('dock_reply',{resource:'coin'});
  expect(tryMove(pending,pay,'0').valid).toBe(false);
  expect(tryMove(pending,command('dock_reply',{resource:'paper'})).valid).toBe(false);
  expect(tryMove(pending,{type:'END_TURN'}).valid).toBe(false);
  const next=move(JSON.parse(JSON.stringify(pending)),pay);
  expect(actor(next)).toBe('0');
  expect(next.private.dockResource).toBeUndefined();
  expect(next.players[0].resources).toMatchObject({coin:1,wood:1});
  expect(next.players[1].resources).toMatchObject({coin:1,wood:1});
  expect(tryMove(next,offer).valid).toBe(false);
  const blank=move(next,{...offer,targetId:'2'});
  expect(blank.phase).toBe('action');
  expect(blank.players[0].resources.wood).toBe(1);
  expect(tryMove(blank,{...offer,targetId:'2'}).valid).toBe(false);
  expect(move(move(blank,card('pier')),offer).phase).toBe('progress_choice');
});

function council(keys,n=3) {
  const g=patrol(n);
  watch.prepare(g,shuffled);
  g.players[0].roadsBuilt=5;
  g.players[1].roadsBuilt=2;
  deal(g,keys,0,'coin');
  return g;
}
it.each([3,4,5,6])('deals 54 progress cards at %i seats, including a second automatic public point', (n) => {
  const g=newPatrol(n);
  const deck=g.private.piles.coin;
  expect(g.progressStock).toEqual({paper:18,cloth:18,coin:18});
  expect(deck).toEqual(newPatrol(n).private.piles.coin);
  for (const key of ['reroute','muster','intel','oust','losses','collection','defection','charter','gifts'])
    expect(deck.filter((v) => v===key)).toHaveLength(key==='intel'?3:key==='charter'?1:2);
  deck.push(...deck.splice(deck.indexOf('charter'),1));
  g.players[0].levels.coin=1;
  g.players[0].progressPoints=1;
  const result=roll(g,1,3,5);
  expect(score(result.players[0])).toBe(2);
  expect(result.players[0].devCards).toEqual([]);
  expect(result.progressStock.coin).toBe(17);
});
it('distinguishes a true road end from an interrupted route and resolves removal or relocation atomically', () => {
  const g=council(['reroute']);
  expect(watch.politics.openRoads(g).map((e) => e.id)).toEqual([4,6]);
  for (const fields of [{edgeId:0},{edgeId:1},{edgeId:5},{edgeId:6,to:4},{edgeId:4,to:0},{edgeId:'4'}])
    expect(tryMove(g,card('reroute',fields)).valid).toBe(false);
  const lost=move(g,card('reroute',{edgeId:6}));
  expect(lost.players[1].roadsBuilt).toBe(1);
  expect(lost.edges[6].road).toBeNull();
  g.edges[6].road=null;
  expect(tryMove(g,card('reroute',{edgeId:4,to:6})).valid).toBe(false);
  delete g.vertices[2].knight;
  g.edges[5].road=null;
  g.longestRoadPlayerId='0';
  const placed=move(g,card('reroute',{edgeId:4,to:5}));
  expect(placed.players[0].roadsBuilt).toBe(5);
  expect(placed.edges[4].road).toBeNull();
  expect(placed.edges[5].road.playerId).toBe('0');
  const gone=move(g,card('reroute',{edgeId:4}));
  expect(gone.players[0].roadsBuilt).toBe(4);
  expect(gone.longestRoadPlayerId).toBeNull();
  city(g,5);
  expect(tryMove(g,card('reroute',{edgeId:4})).valid).toBe(false);
});
it('activates resting knights without spending or locking those already ready', () => {
  const g=council(['muster']);
  expect(tryMove(g,card('muster')).valid).toBe(false);
  g.vertices[5].knight={playerId:'0',active:false,rank:1};
  const next=move(g,card('muster'));
  expect(next.vertices[5].knight).toMatchObject({activated:true,active:true});
  expect(next.vertices[0].knight.activated).toBeUndefined();
  expect(watch.targets(next,next.players[0],'march').map((v) => v.id)).toEqual([0]);
});
it('spies by index only, allows a pass, and never puts the seized card in the deck or the log', () => {
  const g=council(['intel']);
  deal(g,['forge','clinic'],1);
  for(const targetId of ['0','2','missing']) expect(tryMove(g,card('intel',{targetId})).valid).toBe(false);
  const pending=move(g,card('intel',{targetId:'1'}));
  expect(pending.progressChoice).toEqual({kind:'intel',id:'0',targetId:'1'});
  for (const index of ['0',-1,2,1.5]) expect(tryMove(pending,command('intel',{index})).valid).toBe(false);
  const claim=command('intel',{index:1});
  expect(tryMove(pending,claim,'1').valid).toBe(false);
  const next=move(JSON.parse(JSON.stringify(pending)),claim);
  expect(next.players[0].devCards).toEqual(['clinic']);
  expect(next.players[1].devCards).toEqual(['forge']);
  expect(next.progressStock.paper).toBe(16);
  expect(next.progressStock.coin).toBe(18);
  expect(JSON.stringify(next.log)).not.toContain('clinic');
  expect(move(pending,command('intel',{pass:true})).players[1].devCards).toHaveLength(2);
});
it('expels a stronger rival touching a road, then hands off a saved retreat and restores scoring', () => {
  const g=council(['oust']);
  g.vertices[2].knight.rank=3;
  g.vertices[7].knight={playerId:'1',active:false,rank:1};
  for(const vertexId of [0,1,7]) expect(tryMove(g,card('oust',{vertexId})).valid).toBe(false);
  const pending=move(g,card('oust',{vertexId:2}));
  expect(pending.vertices[2].knight).toBeUndefined();
  expect(actor(pending)).toBe('1');
  const done=move(JSON.parse(JSON.stringify(pending)),command('retreat',{vertexId:6}));
  expect(done.vertices[6].knight).toMatchObject({rank:3,active:true});
  expect(done.longestRoadPlayerId).toBe('0');
  expect(actor(done)).toBe('0');
});
it('moves a robber only after the first attack and takes one random good per distinct rival', () => {
  const g=council(['collection']);
  const sweep=card('collection',{hexId:0});
  city(g,1,1);
  city(g,3,1);
  city(g,4,2);
  grant(g,'cloth',2,1);
  grant(g,'wheat',1,2);
  grant(g,'coin',1,2);
  expect(tryMove(g,sweep).valid).toBe(false);
  g.attacks=1;
  g.hexes[1].hasRobber=true;
  expect(tryMove(g,card('collection',{hexId:1})).valid).toBe(false);
  const done=move(g,sweep);
  expect(done.hexes[0].hasRobber).toBe(true);
  expect(done.hexes[1].hasRobber).toBe(false);
  expect(done.players[0].resources.cloth).toBe(1);
  expect(watch.count(done.players[0])).toBe(2);
  expect(done.bank).toEqual(g.bank);
  expect(done.players).toEqual(move(JSON.parse(JSON.stringify(g)),sweep).players);
});
it('takes the chosen rival’s knight, then offers legal ranks and sites even without Politics III', () => {
  const g=council(['defection']);
  g.vertices[2].knight.rank=3;
  const pending=move(g,card('defection',{targetId:'1'}));
  const loss=command('surrender',{vertexId:2});
  expect(tryMove(pending,loss,'0').valid).toBe(false);
  expect(tryMove(pending,command('surrender',{vertexId:0})).valid).toBe(false);
  const ready=move(pending,loss);
  expect(actor(ready)).toBe('0');
  expect(ready.progressChoice).toMatchObject({kind:'enlist',rank:3,active:true});
  for (const fields of [{rank:4,vertexId:2},{rank:1,vertexId:7},{rank:2,vertexId:0}])
    expect(tryMove(ready,command('enlist',fields)).valid).toBe(false);
  const next=move(JSON.parse(JSON.stringify(ready)),command('enlist',{rank:3,vertexId:2}));
  expect(next.vertices[2].knight).toEqual({rank:3,playerId:'0',active:true});
  expect(next.phase).toBe('action');
  expect(move(ready,command('enlist',{pass:true})).vertices[2].knight).toBeUndefined();
  g.vertices[2].knight.rank=1;
  g.vertices[3].knight={playerId:'0',rank:1,active:false};
  g.vertices[4].knight={playerId:'0',rank:1,active:false};
  const full=move(move(g,card('defection',{targetId:'1'})),loss);
  expect(full.phase).toBe('action');
  expect(full.vertices[2].knight).toBeUndefined();
});
it.each(['gifts','losses'])('queues %s by public scores, validates privately and restores the next seat', (key) => {
  const g=newPatrol(5);
  deal(g,[key],0,'coin');
  g.players[0].defenses=g.players[1].defenses=1;
  g.players[2].defenses=g.players[4].defenses=2;
  for(const i of [1,2,3,4]) grant(g,'paper',i===4?1:3,i);
  grant(g,'ore',2,2);
  const pending=move(g,card(key));
  expect(actor(pending)).toBe(key==='gifts'?'2':'1');
  expect(tryMove(pending,command(key,{cards:{paper:5}})).valid).toBe(false);
  expect(tryMove(pending,command(key,{cards:{ore:2}}),'0').valid).toBe(false);
  expect(tryMove(pending,command('discard',{cards:{paper:1}})).valid).toBe(false);
  const decision=key==='losses'?move(pending,command(key,{cards:{paper:1}})):pending;
  expect(actor(decision)).toBe('2');
  const next=move(JSON.parse(JSON.stringify(decision)),command(key,{cards:{ore:1,paper:1}}));
  expect(next.players[2].resources).toMatchObject({ore:1,paper:2});
  if (key==='gifts') {
    expect(actor(next)).toBe('4');
    const done=move(next,command(key,{cards:{paper:1}}));
    expect(done.players[0].resources).toMatchObject({ore:1,paper:2});
    expect(done.bank).toEqual(g.bank);
    expect(actor(done)).toBe('0');
  } else {
    expect(actor(next)).toBe('0');
    expect(next.bank.paper).toBe(g.bank.paper+2);
    expect(next.bank.ore).toBe(g.bank.ore+1);
  }
});

it.each([3,4,5,6])('requires a pillaged city using a spare city piece to be rebuilt first at %i seats', (n) => {
  const g=newPatrol(n);
  deal(g,['clinic']);
  const p=g.players[0];
  for (let i=0;i<5;i++) g.vertices[i].building={type:'settlement',playerId:p.id};
  p.settlementsBuilt=5;
  city(g,12);
  g.vertices[12].wall=true;
  grant(g,'wheat',1);
  grant(g,'ore',2);
  g.fleet=6;
  const r=JSON.parse(JSON.stringify(roll(g,1,1,0)));
  expect(r.vertices[12].wall).toBeUndefined();
  expect(r.vertices[12].rebuild).toBe(true);
  expect(score(r.players[0])).toBe(6);
  expect(watch.upgradeSites(r,r.players[0]).map((v) => v.id)).toEqual([12]);
  expect(tryMove(r,{type:'BUILD_CITY',vertexId:1}).valid).toBe(false);
  expect(tryMove(r,card('clinic',{vertexId:0})).valid).toBe(false);
  const rebuilt=move(r,card('clinic',{vertexId:12}));
  expect(rebuilt.vertices[12].rebuild).toBeUndefined();
  expect(rebuilt.players[0]).toMatchObject({citiesBuilt:1,settlementsBuilt:5});
  expect(watch.upgradeSites(rebuilt,rebuilt.players[0])).toHaveLength(5);
  expect(score(rebuilt.players[0])).toBe(7);
});
it('prioritizes every marked site while allowing an ordinary loss to use a spare settlement', () => {
  const g=newPatrol();
  city(g,2);
  g.fleet=6;
  const r=roll(g,1,1,0);
  expect(r.vertices[2].rebuild).toBeUndefined();
  for(const i of [3,4]) {
    r.vertices[i].building={playerId:'0',type:'settlement'};
    r.vertices[i].rebuild=true;
  }
  r.vertices[5].building={playerId:'1',type:'settlement'};
  expect(watch.upgradeSites(r,r.players[0]).map((v) => v.id)).toEqual([3,4]);
  expect(watch.upgradeSites(r,r.players[1]).map((v) => v.id)).toEqual([5]);
});
it('allows only the Science III owner to skip a blank roll, keeps stock intact and advances one seat', () => {
  const g=newPatrol();
  g.currentPlayerId='1';
  for(const p of g.players) p.levels.paper=3;
  const skip={type:'PASS_SCIENCE'};
  expect(tryMove(g,skip).valid).toBe(false);
  const wait=roll(g,3,3,0);
  expect(wait.gold).toEqual(['1','2','0']);
  expect(tryMove(wait,skip,'0').valid).toBe(false);
  expect(tryMove({...wait,scenario:'far-shores'},skip).valid).toBe(false);
  const passed=move(JSON.parse(JSON.stringify(wait)),skip);
  expect(passed.bank).toEqual(wait.bank);
  expect(passed.players).toEqual(wait.players);
  expect(actor(passed)).toBe('2');
  const paid=move(passed,{type:'TAKE_GOLD',resource:'wood'});
  expect(paid.players[2].resources.wood).toBe(1);
  expect(move(paid,skip).phase).toBe('action');
  expect(roll(g,3,4,0).gold).toEqual([]);
});

function citiesTable(n=3) {
  const g=table(n);
  Object.assign(g,scenarioMap(n,24,false,false,'cities',n>4?'fixed':'variable'),{scenario:'cities-knights'});
  g.settings.paired=n>4;
  watchRules(true).prepare(g,shuffled);
  return g;
}
it.each([3,4,5,6])('keeps all 54 progress cards in separate 2025 stacks at %i seats', (n) => {
  const g=citiesTable(n), rules=watchRules(true);
  expect(g.progressStock).toEqual({paper:18,cloth:18,coin:18});
  for (const [key,pile] of Object.entries(g.private.piles)) {
    expect(g.bank[key]).toBe(n>4 ? 18 : 12);
    for (const card of new Set(pile)) expect(pile.filter((k) => k===card)).toHaveLength(rules.cardInfo(card)[2]);
  }
  expect(rules.cardInfo('forecast')[0]).toBe('Alchemy');
  expect(watch.cardInfo('forecast')[0]).toBe('Set dice');
  expect(rules.cardInfo('defection')[0]).toBe('Treason');
  expect(g.hexes.some((h) => h.hasRobber)).toBe(false);
});
it.each([['paper','press',3],['coin','charter',5]])('ends on a winning %s draw before further draws or discards',(key,card,face) => {
  const g=citiesTable(5);
  g.players[0].defenses=12;
  for(const p of g.players) p.levels[key]=3;
  grant(g,'wool',9);
  const deck=g.private.piles[key];
  deck.push(...deck.splice(deck.indexOf(card),1));
  const end=roll(g,3,4,face);
  expect(end).toMatchObject({status:'finished',winnerId:'0',progressStock:{[key]:17}});
  expect(end.players.every((p) => !p.devCards.length)).toBe(true);
  expect(end.pendingDiscarders ?? []).toEqual([]);
});
it('resolves tied rewards clockwise after losing the last city and stops at a public winning VP',()=>{
  const g=citiesTable();
  g.fleet=6;
  g.attacks=1;
  g.currentPlayerId='2';
  g.players[2].defenses=12;
  const deck=g.private.piles.paper;
  deck.push(...deck.splice(deck.indexOf('press'),1));
  const held=roll(g,3,4,0);
  expect(held.raidChoices.map((c) => c.id)).toEqual(['2','0','1']);
  const end=move(JSON.parse(JSON.stringify(held)),command('reward',{key:'paper'}));
  expect(end).toMatchObject({status:'finished',winnerId:'2',progressStock:{paper:17}});
  expect(end.raidChoices).toBeUndefined();
  expect(actor(end)).toBe('2');
});
it('ends a successful solo defense before seven and only wins on the scoring player’s turn',()=>{
  const g=citiesTable(6);
  city(g,2);
  g.players[0].defenses=10;
  g.vertices[3].knight={playerId:'0',rank:1,active:true};
  g.fleet=6;
  grant(g,'wheat',8);
  const win=roll(g,3,4,0);
  expect(win).toMatchObject({winnerId:'0',status:'finished'});
  expect(win.pendingDiscarders ?? []).toEqual([]);
  g.currentPlayerId='3';
  const wait=roll(g,2,4,0);
  expect(wait.status).toBe('playing');
  expect(move(wait,{type:'END_TURN'})).toMatchObject({pairLead:'3',winnerId:'0',status:'finished'});
});
it('retains an active Treason knight and forbids wasting a knowingly unproductive Mining card',()=>{
  const g=council(['defection']);
  g.scenario='cities-knights';
  deal(g,['quarry']);
  expect(tryMove(g,card('quarry')).valid).toBe(false);
  const pending=move(g,card('defection',{targetId:'1'}));
  const ready=move(pending,command('surrender',{vertexId:2}));
  const next=move(ready,command('enlist',{rank:1,vertexId:2}));
  expect(next.vertices[2].knight).toEqual({playerId:'0',rank:1,active:true});
  expect(watch.targets(next,next.players[0],'march').some((v) => v.id===2)).toBe(true);
});
