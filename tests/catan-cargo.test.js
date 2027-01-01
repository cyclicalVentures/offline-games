import {it,expect} from 'vitest';
import {draw,shuffled,scenarioMap} from '../src/library/scenarios/map.js';
import {cargoRules} from '../src/library/scenarios/cargo.js';
import {canLink,canSettle,goods,scenarioPlay,scenarioIdle,score,visiblePoints,awardRoutes} from '../src/library/scenarios/rules.js';
import {scenarioMessage,canStartScenario} from '../src/library/scenarios/store.js';
import {scenarios,sharedRange} from '../src/library/scenarios/catalog.ts';
import {loadTable,newTable,saveHost} from '../src/library/saves.ts';

const cargo=cargoRules();
const items=(n)=>Object.fromEntries(goods.map(k=>[k,n]));
// Reproduce the old table data only in tests. The counts in a saved deck
// must survive a resume regardless of the current new-game restrictions.
function savedExtension(g) {
  g.settings.cargoEdition=2025;
  g.goldBuys=0;
  g.stock={castle:18,glassworks:18,quarry:18};
  g.private.stacks={};
  for (const [k,types] of Object.entries({castle:['tools','sand'],glassworks:['glass','tools'],quarry:['marble','sand']}))
    g.private.stacks[k]=shuffled(g.private,types.flatMap(type=>Array(9).fill(type)));
  for (const p of g.players) Object.assign(p,{coins:5,deliveries:0,wagon:{at:null,level:1,load:null}});
  g.devCardDeckCount=37;
  return shuffled(g.private,[...Array(22).fill('knight'),...Array(6).fill('swift'),
    ...Array(6).fill('road_building'),...Array(3).fill('victory_point')]);
}
const base={cargo,rates:()=>items(4),distribute:()=>{},play:(a,id,g)=>{
  if (a.type!=='END_TURN') return {valid:false};
  g.phase='roll';g.currentPlayerId='b';
  return {valid:true,newState:g};
}};
function game(n=3,seed=47) {
  const turnOrder=[...'abcdef'].slice(0,n);
  const g={...scenarioMap(n,seed,false,false,'cargo'),log:[],private:{seed},scenario:'trade-wagons',status:'playing',
    phase:'action',currentPlayerId:'a',turnOrder,settings:{gameMode:'online',victoryPoints:13,paired:n>4},
    bank:items(19),gold:[],pirate:null,largestArmyCount:0,newShips:[],initialPlacementRound:1,initialPlacementIndex:0,
    players:turnOrder.map(id=>({id,devCards:[],devCardsBoughtThisTurn:[],resources:items(0),islands:[],
      roadsBuilt:0,shipsBuilt:0,settlementsBuilt:0,citiesBuilt:0,knightsPlayed:0}))};
  const deck=n>4?savedExtension(g):cargo.prepare(g,shuffled);
  return {g,deck};
}
it('limits new cargo games at creation while keeping all other scenario limits and old decks',()=>{
  const mode=scenarios['trade-wagons'];
  expect(sharedRange('trade-wagons')).toBe('3–4');
  expect(mode.pending).toContain('5–6 pending');
  for (const [id,scenario] of Object.entries(scenarios)) {
    const min=['land-ho','pirate-lairs','fish-catan','spices-catan','explorers-pirates'].includes(id)?2:3;
    const max=['trade-wagons','land-ho','new-shores','pirate-islands'].includes(id)?4:6;
    expect(sharedRange(id)).toBe(min+'–'+max);
    for (const n of [1,2,3,4,5,6,7]) {
      const seats=Array.from({length:n},()=>({isBot:false}));
      expect(canStartScenario(scenario,seats)).toBe(n>=min && n<=max);
    }
  }
  for (const n of [5,6]) {
    const {g,deck}=game(n);
    const before=structuredClone(g);
    expect(()=>cargo.prepare(g,shuffled)).toThrow(/pending/);
    expect(g).toEqual(before);
    const result=attempt(JSON.parse(JSON.stringify(g)),{type:'END_TURN'},draw,'a',deck);
    expect(result.newState.phase).toBe('wagon_move');
    expect(result.newDeck).toEqual(deck);
  }
});
const attempt=(g,a,random=draw,id='a',deck=[])=>scenarioPlay(base,random,{type:'WAGON',...a},id,g,deck);
function move(g,a,random,id) {
  const result=attempt(g,a,random,id);
  expect(result.valid,JSON.stringify(a)+' '+(result.error??'')).toBe(true);
  return result.newState;
}
function trip(n=3) {
  const {g}=game(n);
  const site=g.vertices.find(v=>v.plaza==='quarry');
  const path=g.edges[site.adjacentEdgeIds[0]];
  const p=g.players[0];
  p.wagon.at=path.vertexIds.find(i=>i!==site.id);
  cargo.start(g,p);
  return {g,site,path,p};
}
it.each([5,6])('loads a former %i-player table and saves its pending delivery using the original deck',n=>{
  const {g,deck}=game(n);
  const table={...newTable('local','',''),scenario:g.scenario};
  const data=new Map();
  const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
  delete g.settings.cargoEdition;
  g.settings.gameMode='hotseat';
  g.roomCode='LOCAL';
  g.phase='wagon_deliver';
  for (const player of g.players) player.name=player.id;
  const p=g.players[0];
  const [load]=g.private.stacks.castle.splice(g.private.stacks.castle.indexOf('tools'),1);
  --g.stock.castle;
  Object.assign(p.wagon,{at:g.hexes.find(h=>h.plaza==='quarry').center,load});
  saveHost(table,{gameState:g,devCardDeckOrder:deck,gameMode:'hotseat',onlineRole:null,onlineLobby:null,
    localPlayerId:p.id,activeHumanPlayerId:p.id,chatMessages:[]},undefined,storage);
  const restored=loadTable(table.id,storage);
  const result=attempt(restored.state.gameState,{kind:'deliver',accept:true},draw,p.id,restored.state.devCardDeckOrder);
  expect(result.valid).toBe(true);
  saveHost(restored,{...restored.state,gameState:result.newState,devCardDeckOrder:result.newDeck},undefined,storage);
  const saved=loadTable(table.id,storage);
  expect(saved.state.devCardDeckOrder).toEqual(deck);
  expect(saved.state.gameState.hexes).toEqual(g.hexes);
  expect(saved.state.gameState.players).toHaveLength(n);
  expect(saved.state.gameState.players[0].deliveries).toBe(1);
  expect(saved.state.gameState.stock.quarry).toBe(17);
});
const end={type:'END_TURN'};
function dice(...faces) {
  return (_,n)=>{
    expect(n).toBe(6);
    expect(faces.length).toBeGreaterThan(0);
    return faces.shift()-1;
  };
}
it('breaks a high opening tie by rolling again and preserves the seating order',()=>{
  const {g}=game(5);
  const opening=cargo.opening(g.players,g.private,dice(1,6, 5,6, 3,4, 6,5, 3,3, 1,1, 6,6));
  expect(opening.order).toEqual(['d','e','a','b','c']);
  expect(opening.log.map(entry=>entry.playerId)).toEqual([...'abcdebd']);
});

it('deals the normal discs counterclockwise from a free corner, skipping three fixed sites and B and H',()=>{
  const corners=new Set(),deals=new Set();
  for (let seed=0;seed<36;seed++) {
    const {g}=game(4,seed);
    expect(g.hexes.filter(h=>h.plaza).map(h=>[h.id,h.plaza])).toEqual([[2,'quarry'],[7,'castle'],[18,'glassworks']]);
    expect(g.edges.filter(e=>e.bandit).map(e=>e.land)).toEqual([[1,5],[8,12],[14,15]]);
    const land=g.hexes.filter(h=>!h.plaza);
    expect(land.map(h=>h.type).sort()).toEqual([
      'field','field','field','forest','forest','forest','forest','hill','hill','hill',
      'mountain','mountain','mountain','pasture','pasture','pasture']);
    deals.add(land.map(h=>h.type).join());
    const first=[0,11,16].find(i=>g.hexes[i].numberToken===5);
    corners.add(first);
    const order={
      0:[0,3,12,16,17,15,11,6,1,4,8,13,14,10,5,9],
      11:[11,6,1,0,3,12,16,17,15,10,5,4,8,13,14,9],
      16:[16,17,15,11,6,1,0,3,12,13,14,10,5,4,8,9],
    }[first];
    expect(order.map(i=>g.hexes[i].numberToken)).toEqual([5,6,3,8,10,9,11,4,8,10,9,4,5,6,3,11]);
  }
  expect(corners.size).toBe(3);
  expect(deals.size).toBeGreaterThan(1);
});

it.each([5,6])('matches the seven rows, ports and path orientations on the %i-seat board',n=>{
  const {g}=game(n);
  expect(g.hexes.map(h=>h.plaza??h.numberToken??h.type)).toEqual([
    'quarry',6,10,'glassworks',
    4,'desert',3,12,8,
    3,5,10,5,9,11,
    'glassworks',8,12,'castle',2,6,'quarry',
    11,9,4,9,5,3,
    6,2,11,'desert',4,
    'quarry',10,8,'glassworks',
  ]);
  expect(g.edges.filter(e=>e.bandit).map(e=>e.land)).toEqual([[2,7],[16,22],[31,32]]);
  expect(g.edges.filter(e=>e.blocked).map(e=>e.land[0])).toEqual([0,0,0,36,36,36]);
  expect(g.hexes.filter(h=>h.plaza).map(h=>g.vertices[h.center].adjacentEdgeIds.length)).toEqual([4,6,6,6,6,6,4]);
  const ports=g.edges.filter(e=>e.port).map(e=>{
    const h=g.hexes[e.land[0]], [u,v]=e.vertexIds.map(i=>g.vertices[i]);
    const angle=Math.atan2((u.y+v.y)/2-h.r*1.5,(u.x+v.x)/2-(h.q+h.r/2)*Math.sqrt(3));
    expect(e.vertexIds.some(i=>!g.vertices[i].blocked)).toBe(true);
    return [h.id,(6+Math.round(angle*3/Math.PI))%6,e.port];
  });
  expect(ports).toEqual([[0,3,'generic'],[1,4,'ore'],[3,5,'generic'],[4,3,'wheat'],[8,0,'wool'],
    [15,3,'generic'],[27,0,'generic'],[28,3,'brick'],[33,2,'generic'],[35,1,'wood'],[36,0,'wool']]);
  expect(['field','forest','pasture','hill','mountain'].map(type=>g.hexes.filter(h=>h.type===type).length))
    .toEqual([6,6,6,5,5]);
});

it.each([3,4,5,6])('connects all %i-seat plazas and active intersections with the right terrain, delivery and deck pools',(n)=>{
  const big=n>4;
  for (let seed=0;seed<32;seed++) {
    const {g,deck}=game(n,seed);
    const plazas=g.vertices.filter(v=>v.plaza);
    expect(plazas).toHaveLength(big?7:3);
    expect(plazas.filter(v=>v.adjacentEdgeIds.length===4)).toHaveLength(big?2:3);
    expect(g.edges.filter(e=>e.blocked)).toHaveLength(big?6:9);
    expect(g.edges.filter(e=>e.bandit)).toHaveLength(3);
    expect(g.vertices.filter(v=>v.harbor)).toHaveLength(big?22:18);
    expect(g.edges.filter(e=>e.port).every(e=>e.vertexIds.some(i=>!g.vertices[i].blocked))).toBe(true);
    expect(g.hexes.filter(h=>h.numberToken)).toHaveLength(big?28:16);
    expect(g.hexes.some(h=>h.hasRobber)).toBe(false);
    expect(g.edges.some(e=>e.land.length===2&&e.land.every(i=>[6,8].includes(g.hexes[i].numberToken)))).toBe(false);
    for (const e of g.edges.filter(e=>e.blocked)) expect(canLink(g,'a',e,'road')).toBe(false);
    for (const v of g.vertices.filter(v=>v.blocked||v.plaza)) expect(canSettle({...g,phase:'initial_settlement'},'a',v)).toBe(false);
    const visited=new Set([plazas[0].id]);
    for (const i of visited) for (const j of g.vertices[i].adjacentEdgeIds) {
      if (!g.edges[j].blocked) for (const id of g.edges[j].vertexIds) visited.add(id);
    }
    expect(visited.size).toBe(g.vertices.filter(v=>!v.blocked).length);
    expect(deck).toHaveLength(big?37:25);
    expect(['knight','swift','road_building','victory_point'].map(k=>deck.filter(c=>c===k).length)).toEqual(big?[22,6,6,3]:[16,3,3,3]);
    for (const [key,stack] of Object.entries(g.private.stacks)) {
      expect(stack).toHaveLength(big?18:12);
      expect(new Set(stack).size).toBe(2);
      expect(stack.every(k=>cargo.destination[k]!==key)).toBe(true);
      expect(stack.filter(k=>k===stack[0])).toHaveLength(big?9:6);
    }
    const again=game(n,seed);
    expect(again.g.hexes).toEqual(g.hexes);
    expect(again.g.private).toEqual(g.private);
    expect(again.deck).toEqual(deck);
  }
});

it.each([3,4,5,6])('places each of %i wagons at its own opening city with five gold',n=>{
  let {g}=game(n);
  g.phase='initial_settlement';g.status='initial_placement';
  for (let i=0;i<2*n;i++) {
    const id=g.currentPlayerId;
    const v=g.vertices.find(v=>canSettle(g,id,v));
    g=move(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:v.id},draw,id);
    const p=g.players.find(q=>q.id===id);
    expect(p.wagon.at).toBe(i<n?null:v.id);
    const production=v.adjacentHexIds.filter(i=>g.hexes[i].numberToken).length;
    expect(Object.values(p.resources).reduce((sum,n)=>sum+n,0)).toBe(i<n?0:production);
    expect(p.coins).toBe(5);
    const e=g.edges.find(e=>canLink(g,id,e,'road'));
    g=move(g,{type:'BUILD_ROAD',edgeId:e.id},draw,id);
  }
  expect(g.phase).toBe('roll');
  expect(g.players.every(p=>p.settlementsBuilt===1&&p.citiesBuilt===1)).toBe(true);
});

it('removes exactly the two extreme outcomes in small games and keeps both for extended production',()=>{
  const small=game().g;
  small.phase='roll';
  const pairs=new Set();
  for (let i=1;i<35;i++) {
    const after=move(small,{type:'ROLL_DICE'},dice(1,1,6,6,Math.floor(i/6)+1,i%6+1));
    expect(after.log.slice(0,2).map(e=>e.text)).toEqual(['rerolled 2','rerolled 12']);
    pairs.add(after.lastDiceRoll.join(''));
  }
  expect(pairs.size).toBe(34);
  expect(pairs.has('11')||pairs.has('66')).toBe(false);
  for (const n of [0,5]) {
    const {g}=game(5);
    const roll=move({...g,phase:'roll'},{type:'ROLL_DICE'},()=>n);
    expect(roll.lastDiceRoll).toEqual([n+1,n+1]);
  }
});

it('requires paid upgrades, honors cargo movement values and gives the final upgrade one point',()=>{
  let {g}=game();
  expect(attempt(g,{kind:'upgrade'}).valid).toBe(false);
  Object.assign(g.players[0].resources,{wool:4,ore:4,wood:6});
  for (let i=2;i<=5;i++) {
    const before=structuredClone(g.players[0].resources);
    g=move(g,{kind:'upgrade'});
    expect(g.players[0].wagon.level).toBe(i);
    expect(goods.map(k=>before[k]-g.players[0].resources[k])).toEqual([i<=3?1:2,0,1,0,1]);
    expect(move(g,end).trip.left).toBe([0,4,5,6,7,7][i]);
    expect(score(g.players[0])).toBe(Number(i===5));
  }
  expect(g.players[0].resources).toEqual(items(0));
  expect(attempt(g,{kind:'upgrade'}).valid).toBe(false);
  expect(g.players[0].coins).toBe(5);
  expect(scenarioIdle(g,g.players[0])).toBe(false);
});

it('allows a spoke road but never a center settlement or Longest Route',()=>{
  const {g,p,site,path}=trip();
  g.phase='action';delete g.trip;
  p.resources=items(1);
  g.vertices[p.wagon.at].building={playerId:'a',type:'city'};
  const paid=move(g,{type:'BUILD_ROAD',edgeId:path.id});
  expect(paid.edges[path.id].road.playerId).toBe('a');
  expect(canSettle(paid,'a',paid.vertices[site.id])).toBe(false);
  for (const e of paid.edges) e.road={playerId:'a'};
  awardRoutes(paid);
  expect(paid.players[0].hasLongestRoad).toBeFalsy();
});

it('charges tolls once, restores the delivery choice and immediately loads the next commodity',()=>{
  const {g,p,path,site}=trip();
  p.wagon.level=3;p.wagon.load='tools';
  path.road={playerId:'b'};
  const step={kind:'step',edgeId:path.id};
  p.coins=0;
  expect(attempt(g,step).valid).toBe(false);
  p.coins=1;
  const arriving=move(g,step);
  expect(arriving.phase).toBe('wagon_deliver');
  expect(arriving.players[0].wagon.at).toBe(site.id);
  expect(arriving.players[0].coins).toBe(0);
  expect(arriving.players[1].coins).toBe(6);
  expect(attempt(arriving,step).valid).toBe(false);
  expect(attempt(arriving,end).valid).toBe(false);
  const saved=JSON.parse(JSON.stringify(arriving));
  const kept=move(saved,{kind:'deliver',accept:false});
  expect(kept.players[0].wagon.load).toBe('tools');
  expect(kept.stock.quarry).toBe(12);
  const delivered=move(saved,{kind:'deliver',accept:true});
  expect(delivered.players[0].wagon.load).toBe(g.private.stacks.quarry.at(-1));
  expect(delivered.players[0].coins).toBe(3);
  expect(delivered.stock.quarry).toBe(11);
  expect(delivered.phase).toBe('wagon_stop');
  expect(score(delivered.players[0])).toBe(1);
  expect(attempt(delivered,{kind:'deliver',accept:true}).valid).toBe(false);
  expect(move(delivered,end).currentPlayerId).toBe('b');
  const view=scenarioMessage({payload:{type:'JOIN_ACCEPTED',gameState:delivered}},delivered).payload.gameState;
  expect(view.private).toBeUndefined();
  expect(view.players[0].wagon.load).toBe(delivered.players[0].wagon.load);
});

it('stops with an empty wagon at a depleted stack, permits a second journey and keeps paired turns separate',()=>{
  const {g,path,p}=trip(6);
  g.private.stacks.quarry=[];g.stock.quarry=0;
  p.devCards=['swift'];
  g.phase='action';delete g.trip;
  const card=move(g,{kind:'card',index:0});
  const stop=move(move(card,end),{kind:'step',edgeId:path.id});
  expect(stop.players[0].wagon.load).toBeNull();
  expect(stop.phase).toBe('wagon_stop');
  const extra=move(stop,end);
  expect(extra.phase).toBe('wagon_move');
  expect(extra.trip.left).toBe(4);
  expect(extra.extraJourney).toBeUndefined();
  const second=move(extra,end);
  expect(second.currentPlayerId).toBe('d');
  expect(second.phase).toBe('action');
  expect(second.trip).toBeUndefined();
  expect(second.players[0].devCardPlayedThisTurn).toBe(false);
  expect(move(move(second,end,draw,'d'),end,draw,'d').currentPlayerId).toBe('b');
});

it('charges wheat only for the step needing extra points and limits it to once per turn',()=>{
  const {g,p}=trip();
  const path=cargo.options(g,p).find(o=>!g.vertices[o.to].plaza);
  const step={kind:'step',edgeId:path.edgeId};
  g.trip.left=0;
  expect(attempt(g,step).valid).toBe(false);
  p.resources.wheat=2;
  const after=move(g,step);
  expect(after.trip).toMatchObject({boosted:true,left:0});
  expect(after.players[0].resources.wheat).toBe(1);
  expect(attempt(after,step).valid).toBe(false);
  expect(attempt(after,{kind:'upgrade'}).valid).toBe(false);
  expect(attempt(after,{type:'BUY_DEV_CARD'}).valid).toBe(false);
});

it.each([5,6])('gives player two an independent bank allowance and a winning turn with %i players',n=>{
  const {g}=game(n);
  const buy={type:'BANK_TRADE',offer:{gold:4},request:{ore:2}};
  const spent=move(g,buy);
  expect(spent.goldBuys).toBe(2);
  const pair=move(move(spent,end),end);
  expect(pair).toMatchObject({pairLead:'a',currentPlayerId:'d',goldBuys:0,phase:'action'});
  expect(attempt(pair,{...buy,type:'OFFER_TRADE'},draw,'d').valid).toBe(false);
  expect(attempt(pair,{type:'ROLL_DICE'},draw,'d').valid).toBe(false);
  const bought=move(pair,buy,draw,'d');
  const p=bought.players[3];
  expect(p.coins).toBe(1);
  expect(p.resources.ore).toBe(2);
  p.coins+=4;
  expect(attempt(bought,buy,draw,'d').valid).toBe(false);
  const site=bought.vertices.find(v=>v.plaza==='castle');
  const edge=bought.edges[site.adjacentEdgeIds[0]];
  Object.assign(p,{citiesBuilt:3,settlementsBuilt:2,deliveries:4});
  Object.assign(p.wagon,{at:edge.vertexIds[1],load:'marble'});
  const moving=move(bought,end,draw,'d');
  const arrived=move(moving,{kind:'step',edgeId:edge.id},draw,'d');
  const won=move(arrived,{kind:'deliver',accept:true},draw,'d');
  expect(won).toMatchObject({winnerId:'d',status:'finished',currentPlayerId:'d'});
  expect(attempt(won,end,draw,'d').valid).toBe(false);
});

it.each([1,2,3,4,5])('checks every die face and every delivery for wagon level %i',level=>{
  const {g,p}=trip();
  p.wagon.level=level;
  const raider=g.edges.find(e=>e.bandit);
  p.wagon.at=raider.vertexIds[0];
  cargo.start(g,p);
  const attempts=[];
  for (let face=1;face<=6;face++) {
    const result=attempt(g,{kind:'drive',edgeId:raider.id},dice(face));
    expect(result.valid).toBe(level>1);
    if (result.newState?.phase==='wagon_divert') attempts.push(face);
  }
  expect(attempts).toEqual([[],[6],[5,6],[4,5,6],[3,4,5,6]][level-1]);
  for (const [load,plaza] of Object.entries({marble:'castle',glass:'castle',tools:'quarry',sand:'glassworks'})) {
    const site=g.vertices.find(v=>v.plaza===plaza);
    const path=g.edges[site.adjacentEdgeIds[0]];
    p.wagon.at=path.vertexIds.find(i=>i!==site.id);
    p.wagon.load=load;
    const arrived=move(g,{kind:'step',edgeId:path.id});
    expect(arrived.phase).toBe('wagon_deliver');
    expect(arrived.trip.left).toBe(0);
    const delivered=move(arrived,{kind:'deliver',accept:true});
    expect(delivered.players[0].coins).toBe(5+level);
    expect(delivered.players[0].deliveries).toBe(1);
    expect(delivered.stock[plaza]).toBe(11);
    expect(delivered.players[0].wagon.load).toBe(g.private.stacks[plaza].at(-1));
  }
});

it('uses one stack for all three sites of a kind and stops with a mismatched load intact',()=>{
  const {g,p}=trip(6);
  for (const kind of ['quarry','glassworks']) {
    let next=g;
    for (const site of g.vertices.filter(v=>v.plaza===kind)) {
      const path=g.edges[site.adjacentEdgeIds[0]];
      const at=path.vertexIds.find(i=>i!==site.id);
      const step={kind:'step',edgeId:path.id};
      Object.assign(p.wagon,{at,load:'glass'});
      const stop=move(g,step);
      expect(stop.phase).toBe('wagon_stop');
      expect(stop.stock[kind]).toBe(18);
      expect(stop.players[0].wagon.load).toBe('glass');
      const top=next.private.stacks[kind].at(-1);
      Object.assign(next.players[0].wagon,{at,load:null});
      cargo.start(next,next.players[0]);
      next=move(next,step);
      expect(next.players[0].wagon.load).toBe(top);
    }
    expect(next.stock[kind]).toBe(15);
  }
});

it('keeps the wheat and raider limits across both Swift Journey moves, including after recovery',()=>{
  const {g,p,path}=trip();
  p.wagon.level=2;
  p.devCards=['swift'];
  p.resources.wheat=2;
  expect(attempt(g,{kind:'card',index:0}).valid).toBe(false);
  g.phase='action';delete g.trip;
  const first=move(move(g,{kind:'card',index:0}),end);
  first.trip.left=0;
  delete first.edges.find(e=>e.bandit===1).bandit;
  first.edges[path.id].bandit=1;
  const rolled=move(first,{kind:'drive',edgeId:path.id},dice(6));
  const raid={kind:'raid',from:path.id,edgeId:first.edges.find(e=>!e.bandit&&!e.blocked).id};
  const clear=move(rolled,raid);
  const stopped=move(clear,{kind:'step',edgeId:path.id});
  expect(stopped.trip.boosted).toBe(true);
  const extra=move(JSON.parse(JSON.stringify(stopped)),end);
  expect(extra.trip).toEqual({left:5,boosted:true,tried:[1]});
  extra.trip.left=0;
  expect(attempt(extra,{kind:'step',edgeId:path.id}).valid).toBe(false);
  expect(extra.players[0].resources.wheat).toBe(1);
});

it('allows an adjacent drive without paying for a crossing and tracks the piece after relocation',()=>{
  const {g,p}=trip();
  const old=g.edges.find(e=>e.bandit===2);
  old.road={playerId:'b'};
  p.wagon.level=5;
  p.wagon.at=old.vertexIds[0];
  p.coins=0;
  const next=g.vertices[p.wagon.at].adjacentEdgeIds.find(i=>!g.edges[i].bandit);
  const rolling=move(g,{kind:'drive',edgeId:old.id},dice(3));
  const moved=move(JSON.parse(JSON.stringify(rolling)),{kind:'raid',from:old.id,edgeId:next});
  expect(moved.players[0].wagon.at).toBe(p.wagon.at);
  expect(moved.players[1].coins).toBe(5);
  expect(attempt(moved,{kind:'drive',edgeId:next}).valid).toBe(false);
  expect(attempt(moved,{kind:'step',edgeId:old.id}).valid).toBe(false);
});

it('resumes a pre-2025-marker diversion with the original crossing and old board IDs',()=>{
  const {g,p,path,site}=trip();
  delete g.settings.cargoEdition;
  p.wagon.level=2;
  delete g.edges.find(e=>e.bandit===1).bandit;
  path.bandit=1;
  path.road={playerId:'b'};
  g.phase='wagon_divert';
  Object.assign(g.trip,{drive:path.id,tried:[1],result:'Rolled 6'});
  const restored=JSON.parse(JSON.stringify(g));
  const next=move(restored,{kind:'raid',from:path.id,edgeId:g.edges.find(e=>!e.blocked&&!e.bandit).id});
  expect(next.phase).toBe('wagon_stop');
  expect(next.players[0].wagon.at).toBe(site.id);
  expect(next.players[1].coins).toBe(6);
  expect(next.stock.quarry).toBe(11);
  expect(next.settings.cargoEdition).toBeUndefined();
});

it('keeps each raider attempt unique and leaves the route open after a successful roll without theft',()=>{
  const {g,p,path}=trip();
  g.edges.find(e=>e.bandit===1).bandit=undefined;
  path.bandit=1;
  const drive={kind:'drive',edgeId:path.id};
  expect(cargo.options(g,p).find(o=>o.edgeId===path.id).full).toBe(4);
  expect(attempt(g,drive).valid).toBe(false);
  p.wagon.level=2;
  const miss=move(g,drive,()=>4);
  expect(attempt(miss,drive).valid).toBe(false);
  expect(miss.trip.tried).toEqual([1]);
  const forced=move(g,drive,()=>5);
  expect(forced.phase).toBe('wagon_divert');
  expect(attempt(forced,end).valid).toBe(false);
  const dest=forced.edges.find(e=>!e.blocked&&!e.bandit);
  dest.road={playerId:'b'};
  forced.players[1].resources.brick=1;
  const raid={kind:'raid',from:path.id,edgeId:dest.id};
  expect(attempt(forced,{...raid,from:'1'}).valid).toBe(false);
  const result=move(forced,raid);
  expect(result.edges[dest.id].bandit).toBe(1);
  expect(result.players[1].resources.brick).toBe(1);
  expect(result.players[0].wagon.at).toBe(p.wagon.at);
  expect(result.trip.left).toBe(g.trip.left);
  expect(result.phase).toBe('wagon_move');
  expect(move(result,{kind:'step',edgeId:path.id}).phase).toBe('wagon_stop');
});

it('moves one raider after seven and steals from the owner of its destination road, never the gold',()=>{
  const {g}=game();
  g.phase='roll';
  const seven=move(g,{type:'ROLL_DICE'},dice(2,5));
  expect(seven.lastDiceRoll).toEqual([2,5]);
  expect(seven.phase).toBe('move_robber');
  const from=g.edges.find(e=>e.bandit).id;
  const target=seven.edges.find(e=>!e.blocked&&!e.bandit);
  target.road={playerId:'b'};
  seven.players[1].resources.ore=1;
  const a={kind:'raid',from,edgeId:target.id};
  expect(attempt(seven,end).valid).toBe(false);
  expect(attempt(seven,{type:'MOVE_ROBBER',hexId:3}).valid).toBe(false);
  expect(attempt(seven,{...a,edgeId:from}).valid).toBe(false);
  expect(attempt(seven,{...a,edgeId:g.edges.find(e=>e.blocked).id}).valid).toBe(false);
  expect(attempt(seven,a,draw,'b').valid).toBe(false);
  const after=move(JSON.parse(JSON.stringify(seven)),a);
  expect(after.players[1].coins).toBe(5);
  expect(after.players[0].resources.ore).toBe(1);
  expect(after.edges.filter(e=>e.bandit)).toHaveLength(3);
  expect(after.phase).toBe('action');
  expect(attempt(after,a).valid).toBe(false);
});

it('plays a knight before the roll and awards Largest Army, allowing only one development play',()=>{
  const {g}=game();
  Object.assign(g.players[0],{devCards:['knight','swift'],knightsPlayed:2});
  g.phase='roll';
  const card=move(g,{kind:'card',index:0});
  expect(card.phase).toBe('wagon_raid');
  expect(card.players[0].hasLargestArmy).toBe(true);
  const from=card.edges.find(e=>e.bandit).id;
  const after=move(card,{kind:'raid',from,edgeId:card.edges.find(e=>!e.blocked&&!e.bandit).id});
  expect(after.phase).toBe('roll');
  expect(attempt(after,{kind:'card',index:0}).valid).toBe(false);
  expect(attempt(after,{type:'PLAY_KNIGHT',hexId:0}).valid).toBe(false);
});

it('buys privately and forbids playing a new card while allowing an existing free road card',()=>{
  const {g}=game();
  g.players[0].devCards=['road_building'];
  g.players[0].resources=items(1);
  const {newState:paid,newDeck}=attempt(g,{type:'BUY_DEV_CARD'},draw,'a',['knight','swift']);
  expect(newDeck).toEqual(['knight']);
  expect(paid.players[0].devCards).toEqual(['road_building','swift']);
  expect(attempt(paid,{kind:'card',index:1}).valid).toBe(false);
  const built=move(paid,{kind:'card',index:0});
  expect(built.players[0].devCardsBoughtThisTurn).toEqual([0]);
  expect(built.freeRoadsRemaining).toBe(2);
  expect(attempt(built,end).valid).toBe(false);
  const e=built.edges.find(e=>e.bandit);
  built.vertices[e.vertexIds[0]].building={playerId:'a',type:'city'};
  const next=move(built,{type:'BUILD_ROAD',edgeId:e.id});
  expect(next.freeRoadsRemaining).toBe(1);
  expect(next.edges[e.id].bandit).toBe(e.bandit);
  expect(next.players[0].resources.wood).toBe(1);
});

it('finishes at thirteen on the delivery decision including a private point and the last upgrade',()=>{
  const {g,p,path}=trip();
  Object.assign(p,{deliveries:3,settlementsBuilt:1,citiesBuilt:3,devCards:['victory_point']});
  p.wagon.level=5;p.wagon.load='tools';
  expect(score(p)).toBe(12);
  expect(visiblePoints(p)).toBe(11);
  const arrive=move(g,{kind:'step',edgeId:path.id});
  expect(arrive.status).toBe('playing');
  const won=move(arrive,{kind:'deliver',accept:true});
  expect(won.players[0].coins).toBe(10);
  expect(won.players[0].wagon.load).toBeNull();
  expect(won.private.stacks).toEqual(arrive.private.stacks);
  expect(won.stock).toEqual(arrive.stock);
  expect(won.winnerId).toBe('a');
  expect(won.status).toBe('finished');
  const final=scenarioMessage({payload:{type:'GAME_STATE',state:won}},won).payload.state;
  expect(final.players[0].devCards).toEqual([]);
  expect(final.private).toBeUndefined();
  expect(score(final.players[0])).toBe(13);
});
