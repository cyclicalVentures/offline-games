import { expect, it } from 'vitest';
import { draw, scenarioMap } from '../src/library/scenarios/map.js';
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
  watch.prepare(g);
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
