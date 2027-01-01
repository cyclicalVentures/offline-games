import {it,expect} from 'vitest';
import {scenarioMap,draw,shuffled} from '../src/library/scenarios/map.js';
import {expeditionChart} from '../src/library/scenarios/expedition-charts.js';
import {explorerRules} from '../src/library/scenarios/explorers.js';
import {scenarioPlay,canSettle,canLink,actor,goods,score,scenarioIdle,awardRoutes} from '../src/library/scenarios/rules.js';
import {scenarioMessage} from '../src/library/scenarios/store.js';
import {rollEvent} from '../src/library/roll-feedback.js';

const ex=explorerRules();
const items=(n)=>Object.fromEntries(goods.map((k)=>[k,n]));
const base={explorer:ex,distribute:()=>{},play:(a,id,g)=>{
  if(a.type==='END_TURN' && g.phase==='action'){
    g.currentPlayerId='b';
    g.phase='roll';
  }else if(a.type==='DISCARD_CARDS' && g.phase==='discard'){
    g.pendingDiscarders.shift();
    if(!g.pendingDiscarders.length)g.phase='move_robber';
  }else return {valid:false};
  return {valid:true,newState:g};
}};
// A synthetic graph for isolated rule tests. No scenario uses these
// rows, arbitrary test track values or forced dice in the game.
function fixture(n,missions=[]) {
  const big = n>4, rows = big ?
    ['**...PPP.','**...PPP.','***...PP.','***..PPP.','***......','**...GGG.','**...GGG.','**...GGG.','**....GG.'] :
    ['**..PP.','**.PPP.','**.PPP.','**.....','**.GGG.','**.GGG.','**..GG.'];
  const region = {sea:2,gold:0};
  return {expedition:true,rows,offsets:rows.map((_,i)=>i%2),harbors:[],anchors:[],
    numbers:rows.map(row=>[...row].map((c,i)=>c==='*'?3+i:null)),pool:big?'bbbfffffpppppwwwmmmmm':'bbffffpppwwmmm',
    tracks:Object.fromEntries(missions.map(k=>[k,[0,0,1,2,2,3,4]])),lairs:[3,9],
    parrot:region,goose:region};
}
function table(n=3,seed=9,missions=[],config=fixture(n,missions)) {
  const turnOrder=[...'abcdef'].slice(0,n);
  const g={...scenarioMap(n,seed,false,false,config),log:[],private:{seed},scenario:'land-ho',status:'initial_placement',
    phase:'initial_settlement',currentPlayerId:'a',turnOrder,settings:{gameMode:'online',victoryPoints:8},
    bank:items(n>4?24:19),gold:[],pirate:null,newShips:[],initialPlacementRound:1,initialPlacementIndex:0,devCardDeckCount:0,
    players:turnOrder.map(id=>({id,devCards:[],devCardsBoughtThisTurn:[],resources:items(0),islands:[],
      roadsBuilt:0,shipsBuilt:0,settlementsBuilt:0,citiesBuilt:0,knightsPlayed:0}))};
  if (!config.harbors.length && !config.starts) for (const v of g.vertices) v.launchSite=v.island===0 && v.adjacentEdgeIds.some(i=>g.edges[i].sea.length);
  ex.prepare(g,shuffled,config);
  return g;
}
const attempt=(g,a,id=actor(g),random=draw,api=base)=>scenarioPlay(api,random,{type:'EXPLORE',...a},id,g,[]);
function act(g,a,...args) {
  const result=attempt(g,a,...args);
  expect(result.valid,JSON.stringify(a)+' '+(result.error??'')).toBe(true);
  return result.newState;
}
const end={type:'END_TURN'},roll={type:'ROLL_DICE'};
function open(n=3,seed=9,missions=[],config) {
  let g=table(n,seed,missions,config);
  const stream={seed};
  const pick=(list)=>list[draw(stream,list.length)];
  const order=[];
  for(let i=0;i<n*4;i++){
    const id=actor(g),p=g.players.find((q)=>q.id===id);
    order.push(id);
    if(g.phase==='initial_settlement') {
      const v=pick(g.vertices.filter((v)=>canSettle(g,id,v)));
      g=act(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:v.id});
    }else if(g.phase==='initial_road') {
      const e=pick(g.edges.filter((e)=>canLink(g,id,e,'road')));
      expect(g.vertices[g.startVertex].dock).toBeUndefined();
      g=act(g,{type:'BUILD_ROAD',edgeId:e.id});
    }else {
      const e=pick(ex.launches(g,p));
      g=act(g,{kind:'launch',edgeId:e.id});
    }
  }
  expect(order.join('')).toBe([...g.turnOrder,...g.turnOrder.slice().reverse(),...g.turnOrder.flatMap(id=>[id,id])].join(''));
  expect(g.phase).toBe('roll');
  return g;
}
function ready(n=3,missions=[]) {
  const g=open(n,9,missions);
  g.phase='action';
  g.players[0].resources=items(4);
  return g;
}
it.each([3,4,5,6])('opens the %i-player expedition with separate balanced home and fog regions',(n)=>{
  for(let seed=0;seed<12;seed++){
    const g=open(n,seed);
    expect(table(n,seed).hexes).toEqual(g.hexes);
    expect(g.hexes.filter(h=>h.island===0)).toHaveLength(n>4?21:14);
    expect(g.edges.some(e=>e.land.length===2&&e.land.every(i=>[6,8].includes(g.hexes[i].numberToken)))).toBe(false);
    expect(g.vertices.some(v=>v.harbor)).toBe(false);
    for(const region of ['goose','parrot']){
      const {tiles,discs}=g.private.zones[region];
      expect(tiles).toHaveLength(n>4?11:8);
      expect(discs).toHaveLength(tiles.length-2);
      expect(g.hexes.filter(h=>h.region===region)).toHaveLength(tiles.length);
    }
    expect(g.settings.paired).toBe(n>4);
    for(const p of g.players){
      expect(score(p)).toBe(3);
      expect(p.coins).toBe(2);
      expect(ex.fleet(g,p)).toMatchObject([{load:['settler']}]);
      expect(g.vertices.filter(v=>v.dock && v.building.playerId===p.id)).toHaveLength(1);
      expect(g.edges.filter(e=>e.road?.playerId===p.id)).toHaveLength(1);
      const site=g.vertices.find(v=>!v.dock && v.building?.playerId===p.id);
      expect(Object.values(p.resources).reduce((a,b)=>a+b,0)).toBe(site.adjacentHexIds.filter(i=>g.hexes[i].island===0).length);
    }
  }
});
it('keeps fog and disc orders private on admission, broadcast and saved discovery',()=>{
  const g=open();
  expect(g.hexes.filter(h=>h.type==='fog').every(h=>h.numberToken===null && h.island===null)).toBe(true);
  for(const [type,key] of [['JOIN_ACCEPTED','gameState'],['GAME_STATE','state']]){
    const view=scenarioMessage({payload:{type,[key]:g}},g).payload[key];
    expect(view.private).toBeUndefined();
    expect(view.vessels).toEqual(g.vessels);
    expect(view.hexes).toEqual(g.hexes);
  }
  expect(g.private.zones.parrot.discs).toHaveLength(6);
});
it('produces once at a harbor and gives gold only for a missed non-seven',()=>{
  const g=open();
  const h=g.vertices.find(v=>v.dock&&v.building.playerId==='a');
  expect(h.building.type).toBe('settlement');
  const granted=act(g,roll,'a',()=>1,{...base,distribute:(n,g)=>{++g.players[0].resources.wool;}});
  expect(granted.players.map(p=>p.coins)).toEqual([2,3,3]);
  const seven=()=>{let i=0;return ()=>i++?4:1;};
  const clear=act(g,roll,'a',seven());
  expect(clear.phase).toBe('action');
  expect(rollEvent(clear).note).toBe('No robber or pirate');
  expect(clear.players.map(p=>p.coins)).toEqual([2,2,2]);
  g.players[1].resources.ore=9;
  const waiting=act(g,roll,'a',seven());
  expect(actor(waiting)).toBe('b');
  expect(attempt(waiting,end).valid).toBe(false);
  expect(act(waiting,{type:'DISCARD_CARDS'}).phase).toBe('action');
});
it('trades three for one or two gold for one card twice, with no wealth score',()=>{
  let g=ready();
  const trade={type:'BANK_TRADE',offer:{gold:2},request:{wood:1}};
  g.players[0].coins=6;
  g=act(g,{type:'BANK_TRADE',offer:{wool:3},request:{gold:1}});
  expect(g.players[0].coins).toBe(7);
  g=act(act(g,trade),trade);
  expect(g.players[0].resources.wood).toBe(6);
  expect(attempt(g,trade).valid).toBe(false);
  expect(score(g.players[0])).toBe(3);
  g=act(g,{type:'OFFER_TRADE',offer:{gold:1},request:{wool:1}});
  expect(attempt(g,end).valid).toBe(false);
  g=act(g,{type:'CANCEL_TRADE',offerId:g.pendingTradeOffer.id});
  g=act(g,end);
  expect(g.phase).toBe('movement');
  expect(attempt(g,trade).valid).toBe(false);
  expect(act(g,end).goldBuys).toBe(0);
});
it('forbids deck, robber, city, route moves and out-of-phase requests',()=>{
  const g=ready(),s=g.vessels[0];
  expect(scenarioIdle(g,g.players[0])).toBe(false);
  for(const type of ['BUY_DEV_CARD','BUILD_SHIP','BUILD_CITY','SAIL','MOVE_SHIP','PLAY_KNIGHT','MOVE_ROBBER','ROLL_DICE'])
    expect(attempt(g,{type,ship:s.id,edgeId:s.at,vertexId:0}).valid).toBe(false);
  expect(attempt(g,{kind:'sail',ship:s.id,edgeId:s.at}).valid).toBe(false);
  const going=act(g,end);
  expect(attempt(going,{kind:'boost',ship:g.vessels[1].id}).valid).toBe(false);
  expect(attempt(going,{kind:'boost',ship:s.id},'b').valid).toBe(false);
  expect(attempt(going,{type:'BUILD_ROAD',edgeId:g.edges.find(e=>canLink(g,'a',e,'road')).id}).valid).toBe(false);
  expect(attempt(going,{kind:'launch',edgeId:ex.launches(g,g.players[0])[0].id}).valid).toBe(false);
  for(const e of g.edges) e.road={playerId:'a'};
  awardRoutes(g);
  expect(score(g.players[0])).toBe(3);
});

const missions=['lairs','fish','spice'];
function atSea(n=3) {
  const g=act(ready(n,missions),end);
  g.settings.victoryPoints=17;
  const s=g.vessels[0];
  const h=ex.raids(g).find(h=>h.r===0);
  const e=g.edges.find(e=>e.sea.length===2 && e.sea.includes(h.id));
  s.at=e.id;
  s.load=[];
  return {g,s,h,e,p:g.players[0]};
}
function explore(tile) {
  const {g,s}=atSea();
  const near=i=>g.vertices[i].adjacentHexIds.some(j=>g.hexes[j].type==='fog');
  const e=g.edges.find(e=>e.sea.length===2&&e.vertexIds.some(near));
  s.at=g.edges.find(x=>x.sea.length===2&&!x.vertexIds.some(near)&&x.vertexIds.some(i=>e.vertexIds.includes(i))).id;
  s.load=['settler'];
  const option=ex.moves(g,s).find(t=>t.edgeId===e.id);
  const pile=g.private.zones[g.hexes[option.index].region];
  pile.tiles[pile.tiles.length-1]=tile;
  const a={kind:'sail',ship:s.id,edgeId:e.id};
  const next=act(g,a);
  return {g:next,s:next.vessels[0],h:next.hexes[option.index],before:g,a};
}
it('sails into fog, saves the reveal, stops even with wool and lands the settler for the eighth point',()=>{
  const {g,s,h,before,a}=explore('hill');
  expect(g.discovery.index).toBe(h.id);
  expect(s.mp).toBe(0);
  expect(h.type).toBe('hill');
  expect(g.private.zones[h.region].discs).toHaveLength(5);
  expect(g.players[0].resources.brick).toBe(before.players[0].resources.brick+1);
  const replay=act(JSON.parse(JSON.stringify(before)),a);
  expect(replay.hexes).toEqual(g.hexes);
  expect(replay.private).toEqual(g.private);
  expect(ex.moves(g,s)).toEqual([]);
  expect(attempt(g,{kind:'boost',ship:s.id}).valid).toBe(false);
  const v=ex.sites(g,g.players[0],s)[0];
  expect(v).toBeDefined();
  g.settings.victoryPoints=8;
  g.players[0].citiesBuilt=3;
  const won=act(g,{kind:'settle',ship:s.id,vertexId:v.id});
  expect(won.winnerId).toBe('a');
  expect(won.players[0].shipsBuilt).toBe(0);
  expect(won.vertices[v.id].building.playerId).toBe('a');
  expect(won.vessels.some(t=>t.id===s.id)).toBe(false);
});
it.each(['sea','gold',{shoal:3},{farm:'gold'}])('gives gold and keeps the disc stack intact for %j',tile=>{
  const {g,h,before}=explore(tile);
  expect(g.players[0].coins).toBe(before.players[0].coins+2);
  expect(g.private.zones[h.region].discs).toHaveLength(6);
  expect(h.numberToken).toBeNull();
  if(tile==='gold'){
    expect(g.private.lairs[h.id]).toBeDefined();
    expect(ex.sites(g,g.players[0],g.vessels[0])).toEqual([]);
    expect(g.edges.filter(e=>e.land.includes(h.id)).some(e=>canLink(g,'a',e,'road'))).toBe(false);
  }
  if(tile.farm)expect(h.sacks).toBe(3);
});
it('passes through occupied lanes, forbids a third ship, and coexists with a coast road',()=>{
  const {g,s}=atSea();
  const options=ex.moves(g,s);
  const dest=options.find(t=>t.mp===1&&t.index==null).edgeId;
  g.edges[dest].road={playerId:'c'};
  g.vessels[1].at=dest;
  expect(ex.moves(g,s).some(t=>t.edgeId===dest)).toBe(true);
  g.vessels[2].at=dest;
  expect(ex.moves(g,s).some(t=>t.edgeId===dest)).toBe(false);
  expect(ex.moves(g,s).filter(t=>t.mp>1)).toEqual(options.filter(t=>t.mp>1));
  expect(attempt(g,{kind:'sail',ship:s.id,edgeId:dest}).valid).toBe(false);
});
it('buys a second ship, moves only one at a time and pays wool once per ship',()=>{
  let g=ready(),p=g.players[0];
  const e=ex.launches(g,p)[0];
  expect(attempt(g,{kind:'launch',edgeId:g.vessels[0].at}).valid).toBe(false);
  g=act(g,{kind:'launch',edgeId:e.id});
  expect(g.players[0].resources.wood).toBe(3);
  expect(g.players[0].resources.wool).toBe(3);
  const [s,t]=ex.fleet(g,p);
  g=act(g,end);
  g=act(g,{kind:'boost',ship:s.id});
  expect(g.vessels[0].mp).toBe(6);
  expect(attempt(g,{kind:'boost',ship:s.id}).valid).toBe(false);
  const option=ex.moves(g,g.vessels[0])[0];
  g=act(g,{kind:'boost',ship:t.id});
  expect(attempt(g,{kind:'sail',ship:s.id,edgeId:option.edgeId}).valid).toBe(false);
});
it('requires a replacement at three ships and returns discarded fish to supply',()=>{
  const g=ready(3,missions),p=g.players[0],e=ex.launches(g,p)[0];
  const s=g.vessels[0];
  g.vessels.push({...s,id:4},{...s,id:5});
  g.nextVessel=5;
  p.shipsBuilt=3;
  s.load=['fish']; --g.fishSupply;
  const a={kind:'launch',edgeId:e.id};
  expect(attempt(g,a).valid).toBe(false);
  expect(attempt(g,{...a,replace:g.vessels[1].id}).valid).toBe(false);
  const out=act(g,{...a,replace:s.id});
  expect(out.fishSupply).toBe(6);
  expect(ex.fleet(out,p)).toHaveLength(3);
  expect(out.players[0].shipsBuilt).toBe(3);
});
it('requires a coastal town, two wool and two ore for a harbor that reclaims the settlement',()=>{
  const g=ready();
  const p=g.players[0];
  const v=g.vertices.find(v=>v.island===0&&!v.building&&v.adjacentEdgeIds.some(i=>g.edges[i].sea.length));
  v.building={playerId:'a',type:'settlement'};
  ++p.settlementsBuilt;
  const a={kind:'harbor',vertexId:v.id};
  const out=act(g,a);
  expect(out.players[0]).toMatchObject({settlementsBuilt:1,citiesBuilt:2,resources:{wool:2,ore:2}});
  expect(out.vertices[v.id].dock).toEqual([]);
  expect(attempt(out,a).valid).toBe(false);
  p.citiesBuilt=4;
  expect(attempt(g,a).valid).toBe(false);
  p.citiesBuilt=1;
  p.resources.ore=1;
  expect(attempt(g,a).valid).toBe(false);
});
it('places only two settlers, pays for crews, checks space and swaps both cargo slots at a harbor',()=>{
  let g=ready(3,missions);
  const v=g.vertices.find(v=>v.dock && v.building.playerId==='a'),s=g.vessels[0];
  const settler={kind:'settler',vertexId:v.id};
  expect(act(g,settler).vertices[v.id].dock).toEqual(['settler']);
  expect(ex.stores(act(g,settler),g.players[0],'settler')).toEqual([]);
  const crew={kind:'crew',vertexId:v.id};
  g=act(act(g,crew),crew);
  expect(g.players[0].resources).toMatchObject({ore:2,wool:2});
  expect(attempt(g,crew).valid).toBe(false);
  expect(act(g,{...crew,drop:'crew'}).vertices[v.id].dock).toEqual(['crew','crew']);
  g=act(g,end);
  const swap={kind:'transfer',ship:s.id,vertexId:v.id};
  expect(attempt(g,{...swap,manifest:'crew'}).valid).toBe(false);
  g=act(g,{...swap,manifest:'crew,crew'});
  expect(g.vertices[v.id].dock).toEqual(['settler']);
  expect(g.vessels[0]).toMatchObject({mp:4,load:['crew','crew']});
});
it('moves the pirate only off the starting coast, targets adjacent ships and replaces a shoal haul',()=>{
  const {g,h,e}=atSea();
  g.phase='move_robber';
  Object.assign(h,{shoal:2,fish:true});
  --g.fishSupply;
  g.vessels[1].at=e.id;
  g.players[1].resources=items(0);
  const a={kind:'pirate',hexId:h.id,targetId:'b',takeGold:true};
  expect(attempt(g,{...a,hexId:g.edges.find(e=>e.land.length&&e.sea.length).sea[0]}).valid).toBe(false);
  expect(attempt(g,{...a,targetId:'c'}).valid).toBe(false);
  const out=act(g,a);
  expect(out.players.map(p=>p.coins)).toEqual([3,1,2]);
  expect(out.hexes[h.id].fish).toBe(false);
  expect(out).toMatchObject({pirate:h.id,pirateOwner:'a',phase:'action',fishSupply:6});
  g.players[1].resources.brick=1;
  const cards=act(g,a);
  expect(cards.players[1].resources.brick).toBe(0);
  expect(cards.players[1].coins).toBe(2);
});
it('collects tribute only once, blocks unpaid exits, and offers a chase only to unmoved ships',()=>{
  const {g,h,s,p}=atSea();
  g.pirate=h.id;
  g.pirateOwner='b';
  const chase={kind:'chase'};
  const won=act(g,chase,'a',()=>5);
  expect(won.phase).toBe('pirate_chase');
  expect(attempt(won,end).valid).toBe(false);
  const next=ex.raids(won).find(t=>!ex.victims(won,p,t.id).length);
  expect(act(won,{kind:'pirate',hexId:next.id}).phase).toBe('movement');
  const lost=act(g,chase,'a',()=>0);
  expect(attempt(lost,chase).valid).toBe(false);
  const dest=ex.moves(g,s).find(x=>x.mp===1&&x.index==null);
  expect(dest.fee).toBe(true);
  const a={kind:'sail',ship:s.id,edgeId:dest.edgeId};
  expect(attempt(g,a).valid).toBe(false);
  const paid=act(g,{...a,fee:true});
  expect(paid.players[0].coins).toBe(1);
  expect(ex.moves(paid,paid.vessels[0]).every(x=>!x.fee)).toBe(true);
  expect(attempt(paid,chase).valid).toBe(false);
  p.coins=0;
  expect(ex.moves(g,s)).toEqual([]);
});
it('waits for movement end to resolve the third crew, breaks a tied total by force and recovers survivors',()=>{
  const {g,s,h}=atSea();
  Object.assign(h,{type:'gold',crew:['b','a'],numberToken:null});
  s.load=['crew'];
  g.private.lairs[h.id]=9;
  const captured=act(g,{kind:'landCrew',ship:s.id,hexId:h.id});
  expect(captured.captures).toEqual([h.id]);
  expect(captured.hexes[h.id].numberToken).toBeNull();
  expect(captured.players[0].coins).toBe(2);
  expect(attempt(captured,{kind:'recover',ship:s.id,hexId:h.id}).valid).toBe(false);
  const dice=[3,4];
  const paid=act(JSON.parse(JSON.stringify(captured)),end,'a',()=>dice.shift());
  expect(paid.hexes[h.id]).toMatchObject({numberToken:9,crew:['b','a']});
  expect(paid.players.map(p=>p.coins)).toEqual([4,4,2]);
  expect(paid.players.map(p=>p.marks.lairs)).toEqual([2,1,0]);
  expect(paid.missions.lairs.leader).toBe('a');
  expect(paid.players[0].missionPoints).toBe(2);
  expect(paid.private.lairs).toEqual({});
  paid.phase='action';paid.currentPlayerId='a';
  const pickup=act(act(paid,end),{kind:'recover',hexId:h.id,ship:s.id});
  expect(pickup.vessels[0].load).toEqual(['crew']);
});
it('rerolls tied crew leaders and pays the field plus compensation on a missed resource roll',()=>{
  const {g,h,e}=atSea();
  Object.assign(h,{type:'gold',crew:['b','a','c']});
  g.private.lairs[h.id]=9;
  g.captures=[h.id];
  const dice=[3,3,0,2,4];
  const out=act(g,end,'a',()=>dice.shift());
  expect(out.missions.lairs.leader).toBe('b');
  expect(out.hexes[h.id].crew).toEqual(['a','c']);
  out.vertices[e.vertexIds[0]].building={playerId:'c',type:'settlement'};
  const production=[3,4];
  const next=act(out,roll,'b',()=>production.shift());
  expect(next.players[2].coins).toBe(7);
});

it.each([3,4,5,6])('spawns and delivers exactly one haul per attempt at %i seats, including after a save',(n)=>{
  const {g,s,e,h}=atSea(n);
  const supply=n>4?8:6;
  h.shoal=3;
  s.mp=0;
  const fish={kind:'fishRoll'};
  const stocked=act(g,fish,'a',()=>2);
  expect(stocked.fishSupply).toBe(supply-1);
  expect(stocked.hexes[h.id].fish).toBe(true);
  expect(attempt(JSON.parse(JSON.stringify(stocked)),fish).valid).toBe(false);
  const take={kind:'catch',ship:s.id,hexId:h.id};
  const loaded=act(stocked,take);
  expect(loaded.vessels[0].load).toEqual(['fish']);
  expect(attempt(loaded,take).valid).toBe(false);
  const delivery={kind:'deliverFish',ship:s.id};
  expect(attempt(loaded,delivery).valid).toBe(false);
  loaded.vertices[e.vertexIds[0]].anchor=true;
  const out=act(loaded,delivery);
  expect(out.fishSupply).toBe(supply);
  expect(out.players[0].marks.fish).toBe(1);
  expect(out.players[0].missionPoints).toBe(1);
  expect(out.vessels[0].load).toEqual([]);
  expect(attempt(out,delivery).valid).toBe(false);
});
it('prevents spawning on an occupied shoal, a pirate or an exhausted supply',()=>{
  const {g,h}=atSea();
  h.shoal=5;
  const roll=()=>act(g,{kind:'fishRoll'},'a',()=>4);
  g.pirate=h.id;
  expect(roll().fishSupply).toBe(6);
  g.pirate=null;
  h.fish=true;
  expect(roll().fishSupply).toBe(6);
  h.fish=false;
  g.fishSupply=0;
  expect(roll().hexes[h.id].fish).toBe(false);
});
it('leaves crew at an allied farm, grants extra movement immediately, and delivers one sack per farm',()=>{
  const {g,h,s,e}=atSea();
  Object.assign(h,{type:'spice',farm:'swift',crew:[],supplied:[],sacks:3});
  s.load=['crew','crew'];
  const ally={kind:'ally',ship:s.id,hexId:h.id},take={...ally,kind:'spice'};
  expect(attempt(g,take).valid).toBe(false);
  const allied=act(g,ally);
  expect(allied.vessels[0].mp).toBe(5);
  expect(allied.hexes[h.id].crew).toEqual(['a']);
  expect(attempt(allied,ally).valid).toBe(false);
  expect(attempt(allied,{...ally,kind:'recover'}).valid).toBe(false);
  const full=act(allied,take);
  expect(full.vessels[0].load).toEqual(['crew','spice']);
  expect(full.hexes[h.id].sacks).toBe(2);
  const deliver={kind:'deliverSpice',ship:s.id};
  expect(attempt(full,deliver).valid).toBe(false);
  full.vertices[e.vertexIds[0]].anchor=true;
  const done=act(full,deliver);
  expect(done.players[0].marks).toEqual({lairs:0,fish:0,spice:1});
  expect(attempt(done,take).valid).toBe(false);
});
it('separates spice sales from normal gold trades and honors the printed anti-pirate die',()=>{
  const {g,h,s}=atSea();
  g.pirate=h.id;g.pirateOwner='b';
  const [a,b,c]=g.hexes.filter(t=>t.id!==h.id);
  Object.assign(a,{farm:'gold',crew:['a']});
  Object.assign(b,{farm:'gold',crew:['a']});
  Object.assign(c,{farm:4,crew:['a']});
  expect(act(g,{kind:'chase'},'a',()=>3).phase).toBe('pirate_chase');
  expect(act(g,{kind:'chase'},'a',()=>4).phase).toBe('movement');
  const sale={kind:'sell',resource:'wood'};
  expect(attempt(g,sale).valid).toBe(false);
  g.phase='action';
  const sold=act(act(g,sale),sale);
  expect(sold.goldBuys).toBe(0);
  expect(sold.players[0].coins).toBe(4);
  expect(attempt(sold,sale).valid).toBe(false);
  expect(act(act(sold,end),end).goldSales).toBe(0);
});
it('keeps a mission bonus with the first player to a tied space and transfers only on a strict lead',()=>{
  const {g,s,e}=atSea();
  g.missions.spice.leader='b';
  g.players[1].marks.spice=1;
  g.players[1].missionPoints=1;
  g.vertices[e.vertexIds[0]].anchor=true;
  s.load=['spice','spice'];
  const delivery={kind:'deliverSpice',ship:s.id};
  const tie=act(g,delivery);
  expect(tie.missions.spice.leader).toBe('b');
  expect(tie.players.map(p=>p.missionPoints)).toEqual([0,1,0]);
  const ahead=act(tie,delivery);
  expect(ahead.missions.spice.leader).toBe('a');
  expect(ahead.players.map(p=>p.missionPoints)).toEqual([2,0,0]);
});
it.each([5,6])('gives the second player both actions and sailing but no domestic trade at %i seats',n=>{
  const g=ready(n,missions);
  const second=act(act(g,end),end);
  expect(second).toMatchObject({currentPlayerId:'d',phase:'action',pairLead:'a'});
  expect(attempt(second,{type:'OFFER_TRADE',offer:{gold:1},request:{ore:1}}).valid).toBe(false);
  const paid=act(second,{type:'BANK_TRADE',offer:{gold:2},request:{wool:1}});
  const sailing=act(paid,end);
  expect(sailing.phase).toBe('movement');
  expect(ex.fleet(sailing,second.players[3])[0].mp).toBe(4);
  expect(act(sailing,end)).toMatchObject({currentPlayerId:'b',phase:'roll',pairLead:null});
});

it.each([3,4])('uses the printed Land Ho opening, hands and inventory for %i seats',(n)=>{
  const def=expeditionChart('land',false);
  const g=table(n,18,[],def);
  expect(g.status).toBe('playing');
  expect(g.phase).toBe('roll');
  expect(g.hexes.filter(h=>h.island===0).map(h=>h.numberToken)).toEqual([11,9,3,8,4,10,6,12,8,10,4,11,6,3,5]);
  expect(g.hexes.filter(h=>h.type==='sea'&&!h.frameSea)).toHaveLength(19);
  expect(g.hexes.filter(h=>h.frameSea)).toHaveLength(1);
  expect(g.hexes.filter(h=>h.region==='goose')).toHaveLength(8);
  expect(g.hexes.filter(h=>h.region==='parrot')).toHaveLength(8);
  expect(g.hexes).toEqual(table(n,0,[],def).hexes);
  expect(g.vessels).toHaveLength(n);
  expect(g.starts).toBeUndefined();
  expect(expeditionChart('land',true)).toBeNull();
  const hands=[['ore','brick','wood'],['ore','wheat','wool'],['wool','ore','wheat'],['wool','brick']];
  const resource={hill:'brick',forest:'wood',pasture:'wool',field:'wheat',mountain:'ore'};
  for(const [i,p] of g.players.entries()) {
    const town=g.vertices.find(v=>v.building?.playerId===p.id&&!v.dock);
    const harbor=g.vertices.find(v=>v.building?.playerId===p.id&&v.dock);
    expect(town.adjacentHexIds.map(j=>resource[g.hexes[j].type]).sort()).toEqual(hands[i].sort());
    expect(goods.filter(k=>p.resources[k]).sort()).toEqual(hands[i].sort());
    expect(town.adjacentEdgeIds.some(j=>g.edges[j].road?.playerId===p.id)).toBe(true);
    expect(g.vessels[i].load).toEqual(['settler']);
    expect(harbor.adjacentEdgeIds).toContain(g.vessels[i].at);
    expect(g.edges[g.vessels[i].at].sea.length).toBeGreaterThan(0);
    expect(score(p)).toBe(3);
    const sailing=act({...g,phase:'action',currentPlayerId:p.id},end);
    expect(ex.moves(sailing,sailing.vessels[i]).some(t=>t.index!=null)).toBe(true);
  }
  for(const k of goods) expect(g.bank[k]+g.players.reduce((n,p)=>n+p.resources[k],0)).toBe(19);
});
it('rolls off a tie for first before preserving clockwise order',()=>{
  const dice=[0,0,4,5,5,4,0,0,2,2];
  expect(ex.turnOrder(table().players,{},()=>dice.shift())).toEqual(['c','a','b']);
});

it.each([3,4,5,6])('matches the %i-seat Spices terrain, tracks, anchors, dice and clockwise opening',n=>{
  const big=n>4, config=expeditionChart('spice',big);
  for (const seed of [8,29,511]) {
    const g=open(n,seed,[],config);
    expect(g.hexes.filter(h=>h.council)).toHaveLength(1);
    expect(g.hexes.filter(h=>h.frameSea)).toHaveLength(1);
    expect(g.hexes.filter(h=>h.type==='sea'&&!h.council&&!h.frameSea)).toHaveLength(big?32:22);
    expect(g.hexes.filter(h=>h.type==='fog')).toHaveLength(big?32:26);
    expect(g.hexes.filter(h=>h.numberToken).map(h=>h.numberToken)).toEqual(big?
      [2,9,11,8,4,10,10,3,8,6,5,4,5,3,10,6,8,4,11,6,12,9]:[11,9,3,8,4,10,6,12,8,10,4,11,6,3,5]);
    expect(g.vertices.filter(v=>v.launchSite)).toHaveLength(big?18:14);
    expect(g.vertices.filter(v=>v.anchor)).toHaveLength(2);
    expect(g.vertices.filter(v=>v.dock).every(v=>v.launchSite)).toBe(true);
    expect(g.fishSupply).toBe(big?8:6);
    expect(g.missions.spice.points).toEqual([0,1,1,2,2,3,3]);
    expect(g.missions.fish.points).toEqual([0,1,1,2,2,2,3,3]);
    expect(g.missions.lairs).toBeUndefined();
    expect(ex.raids(g).some(h=>h.council||h.frameSea)).toBe(false);
    for (const zone of ['parrot','goose']) {
      const north=zone==='parrot', {tiles,discs}=g.private.zones[zone];
      expect(tiles.filter(t=>t.shoal).map(t=>t.shoal).sort()).toEqual(north?[1,2,3]:[4,5,6]);
      expect(tiles.filter(t=>t.farm).map(t=>t.farm).sort()).toEqual([north?5:4,'gold','swift']);
      expect(tiles).toHaveLength(big?16:13);
      expect(tiles).not.toContain('gold');
      expect(discs).toHaveLength(big?9:6);
    }
  }
});
it('prevents settlement and road placement at a spice farm without a personal alliance',()=>{
  const {g,s,h}=explore({farm:'gold'});
  const p=g.players[0],edge=g.edges.find(e=>e.land.includes(h.id));
  const corner=g.vertices[edge.vertexIds[0]];
  corner.building={playerId:p.id,type:'settlement'};
  expect(canLink(g,p.id,edge,'road')).toBe(false);
  h.crew.push('b');
  expect(canLink(g,p.id,edge,'road')).toBe(false);
  h.crew.push('a');
  expect(canLink(g,p.id,edge,'road')).toBe(true);
  corner.building=null;
  expect(ex.sites(g,p,s).length).toBeGreaterThan(0);
  h.crew.pop();
  expect(ex.sites(g,p,s)).toEqual([]);
});
it('ends Spices immediately on fifteen during the second movement phase',()=>{
  const {g,p,s,e}=atSea(6);
  g.settings.victoryPoints=15;
  g.pairLead='d';
  g.missions.spice.points=expeditionChart('spice',true).tracks.spice;
  p.settlementsBuilt=5;
  p.citiesBuilt=4;
  s.load=['spice'];
  g.vertices[e.vertexIds[0]].anchor=true;
  const result=act(g,{kind:'deliverSpice',ship:s.id});
  expect(result.status).toBe('finished');
  expect(result.winnerId).toBe('a');
  expect(score(result.players[0])).toBe(15);
});

it('keeps Land Ho neutral colors on their printed roads and vertices, outside the seats and economy',()=>{
  const config=expeditionChart('land',false);
  const g=table(2,19,[],config);
  const {starts}=scenarioMap(2,19,false,false,config);
  expect(g.turnOrder).toEqual(['a','b']);
  expect(g.vessels.map(s=>s.playerId)).toEqual(['a','b']);
  expect(g.players.map(score)).toEqual([3,3]);
  expect(g.players[0].resources).toEqual({brick:1,wood:1,ore:1,wool:0,wheat:0});
  expect(g.players[1].resources).toEqual({brick:0,wood:0,ore:1,wool:1,wheat:1});
  expect(g.bank).toEqual({brick:18,wood:18,ore:17,wool:18,wheat:18});
  expect(g.vertices.filter(v=>v.building)).toHaveLength(4);
  expect(g.vertices.filter(v=>v.dock)).toHaveLength(2);
  for(const i of [2,3]) {
    const {town,harbor,road}=starts[i];
    expect(g.edges[road].neutral).toBe(i);
    expect(canLink(g,'a',g.edges[road],'road')).toBe(false);
    for(const j of [town,harbor]) {
      const v=g.vertices[j];
      expect(v.neutral).toEqual({color:i,harbor:j===harbor});
      expect(v.building).toBeFalsy();
      expect(v.dock).toBeUndefined();
      for(const k of [j,...v.adjacentVertexIds]) {
        expect(g.vertices[k].blocked).toBe(true);
        expect(canSettle({...g,phase:'initial_settlement',initialPlacementRound:2},'a',g.vertices[k])).toBe(false);
        const ship={load:['settler'],at:g.vertices[k].adjacentEdgeIds[0]};
        expect(ex.sites(g,g.players[0],ship).map(t=>t.id)).not.toContain(k);
      }
      const [incoming,outgoing]=v.adjacentEdgeIds.filter(k=>!g.edges[k].blocked && g.edges[k].land.length);
      if(outgoing!=null) {
        g.edges[incoming].road={playerId:'a'};
        expect(canLink(g,'a',g.edges[outgoing],'road')).toBe(false);
        g.edges[incoming].road=null;
      }
    }
  }
  const restored=JSON.parse(JSON.stringify(g));
  expect(attempt(restored,roll,'neutral').valid).toBe(false);
  const result=act(restored,roll,'a',()=>2,{...base,distribute:(sum,board)=>{
    for(const v of board.vertices) if(v.building) expect(board.turnOrder).toContain(v.building.playerId);
  }});
  expect(result.players.map(p=>p.coins)).toEqual([3,3]);
  expect(result.players.map(score)).toEqual([3,3]);
  expect(table(3,19,[],config).vertices.some(v=>v.neutral)).toBe(false);
});

function duel(config) {
  let g=table(2,17,[],config);
  const steps=[['a',1],['b',1],['a',1,true],['b',1,true],['b',2],['a',2],['b',2,true],['a',2,true]];
  for(const [id,round,neutral=false] of steps) {
    expect(actor(g)).toBe(id);
    expect(g.initialPlacementRound).toBe(round);
    expect(!!g.neutralPlacement).toBe(neutral);
    const v=g.vertices.find(v=>canSettle(g,id,v));
    const action={type:'PLACE_INITIAL_SETTLEMENT',vertexId:v.id};
    expect(attempt(g,action,id==='a'?'b':'a').valid).toBe(false);
    g=act(JSON.parse(JSON.stringify(g)),action);
    if(neutral) expect(g.vertices[v.id].neutral).toEqual({color:id==='a'?2:3,harbor:round===1});
    expect(g.bank).toEqual(items(19));
  }
  expect(g.vertices.filter(v=>v.neutral)).toHaveLength(4);
  expect(g.vertices.filter(v=>v.neutral?.harbor).every(v=>v.launchSite)).toBe(true);
  for(const id of ['a','b']) {
    const p=g.players.find(p=>p.id===id);
    expect(actor(g)).toBe(id);
    const e=g.edges.find(e=>canLink(g,id,e,'road'));
    g=act(g,{type:'BUILD_ROAD',edgeId:e.id});
    expect(g.bank).toEqual(items(19));
    g=act(g,{kind:'launch',edgeId:ex.launches(g,p)[0].id});
  }
  expect(g.phase).toBe('roll');
  expect(g.players.map(score)).toEqual([3,3]);
  for(const p of g.players) {
    const town=g.vertices.find(v=>v.building?.playerId===p.id && !v.dock);
    expect(Object.values(p.resources).reduce((n,c)=>n+c,0)).toBe(town.adjacentHexIds.filter(i=>g.hexes[i].island===0).length);
  }
  expect(g.edges.filter(e=>e.road)).toHaveLength(2);
  expect(g.edges.some(e=>e.neutral)).toBe(false);
  expect(g.vessels).toHaveLength(2);
  return g;
}
it('rotates two-player Spices neutral placements separately and pays only real towns after both ships',()=>{
  duel(expeditionChart('spice',false));
});
it('finishes a legacy variable opening without granting the starting resources twice',()=>{
  const config=expeditionChart('spice',false);
  let g=table(3,88,[],config);
  delete g.dealOnLaunch;
  while(g.phase==='initial_settlement')
    g=act(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:g.vertices.find(v=>canSettle(g,actor(g),v)).id});
  const bank={...g.bank};
  expect(bank).not.toEqual(items(19));
  for(const p of g.players) {
    g=act(g,{type:'BUILD_ROAD',edgeId:g.edges.find(e=>canLink(g,p.id,e,'road')).id});
    g=act(g,{kind:'launch',edgeId:ex.launches(g,p)[0].id});
  }
  expect(g.phase).toBe('roll');
  expect(g.bank).toEqual(bank);
});

// The printed component inventory lists counts, not the complete distribution.
// Only tests repeat the illustrated value to make token disclosure observable.
function checkedBoard(key,n) {
  const def=expeditionChart(key,n>4);
  return {...def,lairs:ex.readLairs(def,Array(def.lairCount).fill(3).join(' '))};
}
it('takes exactly the host token count in any order without exposing the private shuffle',()=>{
  const config=expeditionChart('lairs',false);
  expect(ex.readLairs(config,' 11,10,2, 12 3  9 ')).toEqual([2,3,9,10,11,12]);
  for(const values of [null,undefined,{},'',3,'3 3 3 3 3','3 3 3 3 3 3 3','3 3 3 3 3 1',
      '3 3 3 3 3 13','3 3 3 3 3 7','3 3 3 3 3 2.5','3 3 3 3 3 0x02'])
    expect(ex.readLairs(config,values)).toBeNull();
  expect(ex.readLairs(expeditionChart('fish',true),'2 3 4 5 6 8')).toBeNull();
  for(const key of ['spice','land']) expect(ex.readLairs(expeditionChart(key,false))).toEqual([]);
  const shuffle=(values)=>table(3,52,[],{...config,lairs:ex.readLairs(config,values)}).private;
  expect(shuffle('11 10 2 12 3 9')).toEqual(shuffle('2 3 9 10 11 12'));
  expect(shuffle('2 3 9 10 11 12').tokens).not.toEqual([2,3,9,10,11,12]);
});

const campaigns=[
  ['lairs','pirate-lairs',12,[20,28],[11,14],['lairs']],
  ['fish','fish-catan',15,[19,32],[11,16],['lairs','fish']],
  ['full','explorers-pirates',17,[23,33],[16,20],['lairs','fish','spice']],
];
for(const [key,id,target,seas,fog,tracks] of campaigns) {
  it.each([2,3,4,5,6])(id+' opens with the right home, hidden inventories and missions for %i seats',n=>{
    const config=checkedBoard(key,n), big=n>4, b=Number(big);
    const g=n===2?duel(config):open(n,37,[],config);
    const council=key!=='lairs';
    expect(g.hexes.filter(h=>h.type==='sea'&&!h.council&&!h.frameSea)).toHaveLength(seas[b]);
    expect(g.hexes.filter(h=>h.frameSea)).toHaveLength(1);
    expect(g.hexes.filter(h=>h.council)).toHaveLength(Number(council));
    expect(g.hexes.filter(h=>h.island===0)).toHaveLength(big?22:15);
    expect(g.hexes.filter(h=>h.numberToken).map(h=>h.numberToken)).toEqual(big?
      [2,9,11,8,4,10,10,3,8,6,5,4,5,3,10,6,8,4,11,6,12,9]:[11,9,3,8,4,10,6,12,8,10,4,11,6,3,5]);
    expect(g.vertices.filter(v=>v.launchSite)).toHaveLength(big?18:14);
    expect(g.vertices.filter(v=>v.anchor)).toHaveLength(council?2:0);
    expect(g.vertices.filter(v=>v.dock).every(v=>v.launchSite)).toBe(true);
    expect(g.private.tokens).toHaveLength(big?8:6);
    expect(g.private.lairs).toEqual({});
    expect(g.fishSupply).toBe(council?(big?8:6):undefined);
    expect(Object.keys(g.missions)).toEqual(tracks);
    for(const t of tracks) {
      expect(g.missions[t].leader).toBeNull();
      expect(g.missions[t].points).toEqual(t==='spice'?[0,1,1,2,2,3,3]:[0,1,1,2,2,2,3,3]);
    }
    for(const zone of ['parrot','goose']) {
      const north=zone==='parrot', {tiles,discs}=g.private.zones[zone];
      const reduced=key==='fish'&&!big;
      expect(g.hexes.filter(h=>h.region===zone)).toHaveLength(fog[b]);
      expect(tiles).toHaveLength(fog[b]);
      expect(discs).toHaveLength(big?9:6);
      expect(tiles.filter(t=>t==='gold')).toHaveLength(big?4:reduced&&!north?2:3);
      expect(tiles.filter(t=>t==='sea')).toHaveLength(key==='fish'?0:key==='lairs'&&!big?2:1);
      const shoals=tiles.filter(t=>t.shoal).map(t=>t.shoal);
      expect(new Set(shoals).size).toBe(!council?0:reduced&&north?2:3);
      expect(shoals.every(n=>(north?[1,2,3]:[4,5,6]).includes(n))).toBe(true);
      expect(tiles.filter(t=>t.farm).map(t=>t.farm).sort()).toEqual(key==='full'?[north?5:4,'gold','swift']:[]);
    }
    const repeat=table(n,n===2?17:37,[],config);
    expect(repeat.private).toEqual(g.private);
    expect(g.settings.paired).toBe(big);
    expect(g.vessels).toHaveLength(n);
    for(const p of g.players) {
      expect(score(p)).toBe(3);
      const start=act({...g,scenario:id,currentPlayerId:p.id,phase:'action'},end);
      expect(ex.moves(start,ex.fleet(start,p)[0]).length).toBeGreaterThan(0);
    }
  });
  it.each([3,6])(id+' resolves a private capture exactly once at '+target+' points for %i seats',n=>{
    const config=checkedBoard(key,n);
    const start=open(n,18,[],config);
    start.settings.victoryPoints=target;
    Object.assign(start,{phase:'action',scenario:id,pairLead:n>4?'d':null});
    let g=act(start,end);
    const s=g.vessels[0],ship=s.id;
    const near=i=>g.vertices[i].adjacentHexIds.some(j=>g.hexes[j].type==='fog');
    const e=g.edges.find(e=>e.sea.length===2&&e.vertexIds.some(near));
    s.at=g.edges.find(x=>x.sea.length===2&&!x.vertexIds.some(near)&&x.vertexIds.some(i=>e.vertexIds.includes(i))).id;
    s.load=['crew','crew'];
    const path=ex.moves(g,s).find(t=>t.edgeId===e.id),hexId=path.index;
    const pile=g.private.zones[g.hexes[hexId].region].tiles;
    pile.push(pile.splice(pile.indexOf('gold'),1)[0]);
    g=act(g,{kind:'sail',ship,edgeId:e.id});
    expect(g.private.lairs[hexId]).toBe(3);
    expect(g.private.tokens).toHaveLength(n>4?7:5);
    const send={kind:'landCrew',hexId,ship};
    expect(attempt(g,send,'b').valid).toBe(false);
    g=act(act(g,send),send);
    expect(attempt(g,send).valid).toBe(false);
    expect(g.hexes[hexId].crew).toEqual(['a','a']);
    // A second ship of this player brings the third crew to the same hex.
    g.vessels.push({...g.vessels[0],id:++g.nextVessel,load:['crew']});
    const p=g.players[0];
    p.shipsBuilt++;
    p.settlementsBuilt=key==='lairs'?2:5;
    p.citiesBuilt=4;
    if (key==='full') {
      p.marks.fish=1;
      p.missionPoints=2;
      g.missions.fish.leader=p.id;
    }
    g=act(g,{...send,ship:g.nextVessel});
    expect(g.captures).toEqual([hexId]);
    expect(score(g.players[0])).toBe(target-2);
    for(const [type,field] of [['JOIN_ACCEPTED','gameState'],['GAME_STATE','state']]) {
      const view=scenarioMessage({payload:{type,[field]:g}},g).payload[field];
      expect(view.private).toBeUndefined();
      expect(view.hexes[hexId].numberToken).toBeNull();
    }
    const result=act(JSON.parse(JSON.stringify(g)),end);
    expect(result).toMatchObject({winnerId:'a',status:'finished',captures:[]});
    expect(result.hexes[hexId]).toMatchObject({numberToken:3,crew:['a','a']});
    expect(result.players[0].coins).toBe(p.coins+2);
    expect(result.players[0].marks.lairs).toBe(2);
    expect(result.private.lairs).toEqual({});
    expect(score(result.players[0])).toBe(target);
    expect(attempt(result,end).valid).toBe(false);
  });
}

it('opens Pirate Lairs on the printed island and can shuffle only the indicated terrain',()=>{
  const shown=expeditionChart('lairs',false);
  const varied=expeditionChart('lairs',false,true);
  const land=(config,seed)=>scenarioMap(3,seed,false,false,config).hexes.filter(h=>h.island===0);
  const printed=land(shown,1);
  expect(printed.map(h=>h.type)).toEqual(['pasture','forest','field','pasture','hill','mountain',
    'pasture','mountain','forest','field','pasture','forest','mountain','hill','forest']);
  expect(printed).toEqual(land(shown,111));
  const other=land(varied,111);
  expect(other).not.toEqual(printed);
  expect(other[6]).toEqual(printed[6]);
  expect(other.map(h=>h.numberToken)).toEqual(printed.map(h=>h.numberToken));
  expect(other.map(h=>h.type).sort()).toEqual(printed.map(h=>h.type).sort());
  expect(expeditionChart('lairs',true)).toEqual(expeditionChart('lairs',true,true));
});
