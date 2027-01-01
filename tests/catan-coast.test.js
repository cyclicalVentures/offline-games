import {it,expect} from 'vitest';
import {draw,shuffled,scenarioMap} from '../src/library/scenarios/map.js';
import {traderSetup} from '../src/library/scenarios/traders-setup.js';
import {coastDefense} from '../src/library/scenarios/coast.js';
import {canLink,canSettle,goods,scenarioIdle,scenarioPlay,score} from '../src/library/scenarios/rules.js';
import {scenarioMessage} from '../src/library/scenarios/store.js';

const coast=coastDefense();
const hand = (n) => Object.fromEntries(goods.map((k) => [k,n]));
const base={
  coast,shuffle:shuffled,rates:()=>hand(4),
  play:(a,id,g) => {
    if (a.type==='BUILD_CITY') {
      const v=g.vertices[a.vertexId];
      v.building.type='city';
      ++g.players[0].citiesBuilt;
      --g.players[0].settlementsBuilt;
    } else if (a.type==='END_TURN') {
      g.currentPlayerId='b';
      g.phase='roll';
    } else return {valid:false};
    return {valid:true,newState:g};
  },
};
function table(n=3,seed=15) {
  const turnOrder=[...'abcdef'].slice(0,n);
  const g={...scenarioMap(n,seed,false,false,traderSetup('barbarian-attack',n)),bank:hand(19),log:[],private:{seed},
    status:'playing',phase:'action',scenario:'barbarian-attack',settings:{tradersEdition:2025,victoryPoints:12,gameMode:'online',paired:n>4},
    turnOrder,currentPlayerId:'a',pirate:null,gold:[],newShips:[],initialPlacementRound:1,initialPlacementIndex:0,
    players:turnOrder.map((id) => ({id,resources:hand(0),devCards:[],devCardsBoughtThisTurn:[],islands:[],
      settlementsBuilt:0,citiesBuilt:0,shipsBuilt:0,roadsBuilt:0}))};
  const deck=coast.prepare(g,shuffled);
  return {g,deck};
}
const play = (g,a,id=g.currentPlayerId,deck=[],rand=draw) => scenarioPlay(base,rand,a,id,g,deck);
function move(g,a,id,deck,rand) {
  const result=play(g,a,id,deck,rand);
  expect(result.valid,a.type+' '+(result.error??'')).toBe(true);
  return result.newState;
}
const ring=(g,h)=>g.edges.filter((e)=>e.land.includes(h.id));
const shore=(g,number)=>g.hexes.find((h)=>h.coastOrder && h.numberToken===number);
const sequence=(...xs)=>()=>{ if(!xs.length) throw Error('Unexpected draw'); return xs.shift(); };
function drawCard(g,deck,key) {
  const cards=[...deck];
  const i=cards.indexOf(key);
  expect(i).toBeGreaterThanOrEqual(0);
  cards.push(...cards.splice(i,1));
  const res=play(g,{type:'BUY_DEV_CARD'},'a',cards);
  expect(res.valid).toBe(true);
  return res;
}

it.each([3,4,5,6])('defends both rings and matches the %i-seat tile, token and development pools',(n)=>{
  const big=n>4;
  expect(traderSetup('barbarian-attack',n)).toMatchObject({ready:true,needsDiscs:false});
  for (let seed=0;seed<32;seed++) {
    const {g,deck}=table(n,seed);
    const rim=g.hexes.filter((h)=>h.coastOrder).sort((x,y)=>x.coastOrder-y.coastOrder);
    expect(rim.map(h=>h.numberToken)).toEqual(big ?
      [5,4,12,9,3,8,9,10,11,5,2,6] : [4,12,9,3,8,10,11,5,2,6]);
    expect(g.hexes.map(h=>h.numberToken)).toEqual(big ?
      [12,9,3,4,5,10,8,5,11,6,3,null,null,8,10,4,6,null,null,3,8,11,9,6,4,9,10,2,5,11] :
      [3,8,null,9,4,5,10,12,6,10,8,11,4,9,3,5,null,6,2]);
    expect(rim.map((h)=>h.numberToken).sort((a,b)=>a-b)).toEqual(big?[2,3,4,5,5,6,8,9,9,10,11,12]:[2,3,4,5,6,8,9,10,11,12]);
    const types=(hs)=>hs.map(h=>({hill:'b',field:'w',mountain:'m',forest:'f',pasture:'p'})[h.type]).sort().join('');
    expect(types(rim)).toBe(big?'bbbfffmmppww':'bbffmpppww');
    expect(types(g.hexes.filter(h=>h.numberToken&&!h.coastOrder))).toBe(big?'bbffmmmpppwwww':'bfmmpww');
    expect(g.hexes.filter(h=>h.castle).map(h=>h.id)).toEqual(big?[12,17]:[16]);
    expect(g.hexes.filter(h=>!h.castle&&h.type==='desert').map(h=>h.id)).toEqual(big?[11,18]:[2]);
    expect(g.edges.filter(e=>e.port)).toHaveLength(big?11:9);
    expect(g.edges.filter(e=>e.port==='wool')).toHaveLength(big?2:1);
    expect(g.vertices.filter(v=>v.harbor)).toHaveLength(big?22:18);
    expect(g.edges.filter(e=>e.castle)).toHaveLength(big?12:6);
    expect(g.hexes.filter(h=>h.hasRobber)).toHaveLength(0);
    expect(rim.filter(h=>h.raiders).map(h=>h.numberToken).sort((a,b)=>a-b)).toEqual([2,12]);
    expect(g.edges.some(e=>e.land.length===2 && e.land.every(i=>[6,8].includes(g.hexes[i].numberToken)))).toBe(false);
    expect(g.reserve).toBe(big?46:34);
    expect(deck).toHaveLength(26);
    expect(['castle','deploy','capture','divert'].map(k=>deck.filter(c=>c===k).length)).toEqual([14,4,4,4]);
    expect(table(n,seed).g).toEqual(g);
  }
});

it.each([3,6])('shuffles all five terrain types across both pools independently of pips at %i seats',n=>{
  const sites = table(n).g.hexes.map(()=>new Set());
  for(let seed=0;seed<128;seed++) {
    const {g}=table(n,seed);
    for(const h of g.hexes) sites[h.id].add(h.type);
  }
  for(const h of table(n).g.hexes) expect(sites[h.id].size).toBe(h.numberToken?5:1);
});

it.each([3,4,5,6])('completes the %i-seat snake with one card per adjacent resource, no opening raid',(n)=>{
  let {g}=table(n);
  g.phase='initial_settlement';g.status='initial_placement';
  for (let i=0;i<2*n;i++) {
    const id=g.currentPlayerId;
    const v=g.vertices.find(v=>canSettle(g,id,v));
    g=move(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:v.id});
    const p=g.players.find(p=>p.id===id);
    expect(p.citiesBuilt).toBe(i>=n?1:0);
    expect(Object.values(p.resources).reduce((a,b)=>a+b,0)).toBe(i>=n?v.adjacentHexIds.filter(j=>g.hexes[j].numberToken).length:0);
    const road=g.edges.find(e=>canLink(g,id,e,'road'));
    g=move(g,{type:'BUILD_ROAD',edgeId:road.id});
  }
  expect(g.phase).toBe('roll');
  expect(g.players.every(p=>p.citiesBuilt===1 && p.settlementsBuilt===1)).toBe(true);
  expect(g.reserve).toBe(n>4?46:34);
});

it('lands on distinct weighted outcomes after each building, including both 5s and 9s, until reserves run out',()=>{
  const {g}=table(6);
  const dice=sequence(6,16,0);
  const v=g.vertices.find(v=>v.adjacentHexIds.length===3);
  g.edges[v.adjacentEdgeIds[0]].road={playerId:'a'};
  g.players[0].resources=hand(1);
  const after=move(g,{type:'BUILD_SETTLEMENT',vertexId:v.id},'a',[],dice);
  expect(after.coastReport).toBe('Raid rolls · 5 · 9 · 2');
  expect(after.reserve).toBe(41);
  expect(after.hexes.filter(h=>h.coastOrder && [5,9].includes(h.numberToken)).every(h=>h.raiders===1)).toBe(true);
  expect(after.hexes.filter(h=>!h.coastOrder).some(h=>h.raiders)).toBe(false);
  after.reserve=1;
  const city=move(after,{type:'BUILD_CITY',vertexId:v.id},'a',[],sequence(6));
  expect(city.reserve).toBe(0);
  expect(city.hexes.filter(h=>h.numberToken===5 && h.raiders===2)).toHaveLength(1);
});

it('blocks production, new building and a captured port until a prisoner restores the coast',()=>{
  const {g,deck}=table();
  const port=g.vertices.find(v=>v.harbor && v.adjacentHexIds.length===1 && g.hexes[v.adjacentHexIds[0]].coastOrder);
  const h=g.hexes[port.adjacentHexIds[0]];
  h.raiders=3;
  const original=port.harbor;
  port.building={playerId:'a',type:'settlement'};
  Object.assign(g.players[0],{settlementsBuilt:1,resources:hand(1)});
  coast.occupation(g);
  expect(port.harbor).toBeNull();
  expect(score(g.players[0])).toBe(0);
  const e=ring(g,h)[0];
  expect(canLink(g,'a',e,'road')).toBe(false);
  expect(play(g,{type:'BUILD_CITY',vertexId:port.id}).valid).toBe(false);
  expect(canSettle({...g,phase:'initial_settlement'},'a',g.vertices.find(v=>v.adjacentHexIds.includes(h.id)&&!v.building))).toBe(false);
  const rolled=scenarioPlay({...base,distribute:(_,state)=>expect(state.hexes.some(t=>t.id===h.id)).toBe(false)},
    ()=>0,{type:'ROLL_DICE'},'a',{...g,phase:'roll'},deck).newState;
  expect(rolled.hexes).toEqual(g.hexes);
  const card=drawCard(g,deck,'capture').newState;
  expect(play(card,{type:'END_TURN'}).valid).toBe(false);
  const free=move(card,{type:'COAST_PICK',target:h.id});
  expect(free.vertices[port.id].harbor).toEqual(original);
  expect(free.hexes[h.id].raiders).toBe(2);
  expect(free.players[0].prisoners).toBe(1);
  expect(score(free.players[0])).toBe(1);
});

it('plays two immediate deployments, protects the deck, caps each army at six and recycles the discard',()=>{
  const {g,deck}=table();
  const p=g.players[0];
  expect(play(g,{type:'BUY_DEV_CARD'},'a',deck).valid).toBe(false);
  p.resources=hand(3);
  const first=drawCard(g,deck,'castle');
  const saved=JSON.parse(JSON.stringify(first.newState));
  expect(saved.players[0].resources).toMatchObject({wheat:2,ore:2,wool:2});
  expect(saved.players[0].devCards).toEqual([]);
  expect(saved.devCardDeckCount).toBe(25);
  const remote=scenarioMessage({payload:{type:'GAME_STATE',state:saved}},saved).payload.state;
  expect(remote.private).toBeUndefined();
  expect(remote.coastCard.key).toBe('castle');
  const at=g.edges.find(e=>e.castle).id;
  const away=g.edges.find(e=>!e.castle).id;
  expect(play(saved,{type:'COAST_PICK',target:away}).valid).toBe(false);
  expect(play(saved,{type:'COAST_PICK',target:at},'b').valid).toBe(false);
  expect(scenarioIdle(saved,saved.players[0])).toBe(false);
  const placed=move(saved,{type:'COAST_PICK',target:at});
  const second=drawCard(placed,first.newDeck,'deploy');
  expect(play(second.newState,{type:'COAST_PICK',target:at}).valid).toBe(false);
  const done=move(second.newState,{type:'COAST_PICK',target:away});
  expect(coast.guards(done,'a')).toHaveLength(2);
  for (const e of done.edges.filter(e=>!e.guard).slice(0,4)) e.guard='a';
  const rest=second.newDeck.filter(k=>k!=='castle');
  done.private.spent.push(...rest,...Array(12).fill('castle'));
  const recycle=drawCard(done,['castle'],'castle');
  expect(recycle.newDeck).toHaveLength(26);
  expect(recycle.newState.phase).toBe('action');
  expect(coast.guards(recycle.newState,'a')).toHaveLength(6);
  expect(recycle.newState.private.spent).toEqual([]);
});

it('redraws a capture without targets and diverts from distinct coasts with reserve fallback',()=>{
  const {g}=table();
  g.players[0].resources=hand(1);
  for (const h of g.hexes) if (h.raiders) h.raiders=0;
  const res=play(g,{type:'BUY_DEV_CARD'},'a',['castle','divert','capture']);
  expect(res.newDeck).toEqual(['castle']);
  expect(res.newState.coastCard.need).toBe(0);
  const a=shore(g,2),b=shore(g,12);
  const partial=move(res.newState,{type:'COAST_PICK',target:a.id});
  expect(play(partial,{type:'COAST_PICK',target:a.id}).valid).toBe(false);
  const after=move(partial,{type:'COAST_PICK',target:b.id});
  expect(after.reserve).toBe(g.reserve-2);
  expect(after.players[0].coins).toBe(2);
  expect(after.players[0].wealthPoints).toBeUndefined();
  expect(after.phase).toBe('action');
});

it('persists every diversion selection, liberates the origin and conquers the destination',()=>{
  const {g,deck}=table();
  g.players[0].resources=hand(1);
  shore(g,2).raiders=3;
  shore(g,5).raiders=2;
  let state=drawCard(g,deck,'divert').newState;
  for (const n of [2,12,5,8]) {
    const target=shore(g,n).id;
    state=move(JSON.parse(JSON.stringify(state)),{type:'COAST_PICK',target});
    expect(play(state,{type:'COAST_PICK',target}).valid).toBe(false);
  }
  expect([2,12,5,8].map(n=>shore(state,n).raiders)).toEqual([2,0,3,1]);
  expect(state.reserve).toBe(g.reserve);
});

it('enforces the movement phase, open destinations and one wheat per long march despite intervening pieces',()=>{
  const {g}=table(5);
  const start=g.edges.find(e=>e.castle);
  const p=g.players[0];
  start.guard='a';
  p.resources.wheat=1;
  for (const i of start.vertexIds) {
    const v=g.vertices[i];
    v.building={playerId:'b',type:'city'};
    for (const k of v.adjacentEdgeIds) if (k!==start.id) {
      g.edges[k].road={playerId:'b'};
      g.edges[k].guard='b';
    }
  }
  const routes=coast.moves(g,p,start);
  expect([...routes.keys()].every(i=>!g.edges[i].guard&&!g.edges[i].castle)).toBe(true);
  const dest=[...routes].find(([,n])=>n===5)[0];
  const a={type:'MARCH_GUARD',from:start.id,edgeId:dest};
  expect(play(g,a).valid).toBe(false);
  const march=move(g,{type:'END_TURN'});
  expect(march.phase).toBe('march_guards');
  expect(play(march,{type:'END_TURN'}).valid).toBe(false);
  expect(play(march,{type:'BUY_DEV_CARD'}).valid).toBe(false);
  expect(play(march,{...a,edgeId:start.id}).valid).toBe(false);
  expect(play(march,a,'b').valid).toBe(false);
  march.players[0].resources.wheat=0;
  expect(play(march,a).valid).toBe(false);
  march.players[0].resources.wheat=1;
  const landed=move(JSON.parse(JSON.stringify(march)),a);
  expect(landed.players[0].resources.wheat).toBe(0);
  expect(landed.bank.wheat).toBe(g.bank.wheat+1);
  expect(landed.edges[dest]).toMatchObject({guard:'a',marched:true});
  expect(play(landed,{...a,from:dest,edgeId:dest+1}).valid).toBe(false);
  expect(coast.moves(landed,landed.players[0],landed.edges[dest]).size).toBe(0);
  const paired=move(landed,{type:'END_TURN'});
  expect(paired.currentPlayerId).toBe('d');
  expect(paired.phase).toBe('action');
  expect(paired.edges.some(e=>e.marched)).toBe(false);
  expect(move(paired,{type:'END_TURN'}).currentPlayerId).toBe('b');
});

it('runs seven without a robber, respects the mandatory target and excludes coins',()=>{
  const {g}=table();
  g.phase='roll';
  g.players[1].coins=8;
  g.players[2].resources.wood=1;
  const seven=move(g,{type:'ROLL_DICE'},'a',[],sequence(2,3));
  expect(seven.phase).toBe('move_robber');
  expect(play(seven,{type:'MOVE_ROBBER',hexId:0}).valid).toBe(false);
  for (const targetId of ['a','b',null]) expect(play(seven,{type:'FLEET_STEAL',targetId}).valid).toBe(false);
  const after=move(seven,{type:'FLEET_STEAL',targetId:'c'});
  expect(after.players[0].resources.wood).toBe(1);
  expect(after.players[1].coins).toBe(8);
  expect(after.hexes.some(h=>h.hasRobber)).toBe(false);
  const none=move({...after,phase:'move_robber'},{type:'FLEET_STEAL',targetId:null});
  expect(none.phase).toBe('action');
  g.players[1].resources.ore=8;
  expect(move(g,{type:'ROLL_DICE'},'a',[],sequence(2,3)).phase).toBe('discard');
});

it('settles bank gold without a river wealth modifier and allows two purchases per paired player',()=>{
  const {g}=table(6);
  g.players[0].coins=6;
  const buy={type:'BANK_TRADE',offer:{gold:4},request:{wheat:2}};
  const traded=move(g,buy);
  expect(traded.players[0].resources.wheat).toBe(2);
  expect(traded.players[0].coins).toBe(2);
  expect(traded.players[0].wealthPoints).toBeUndefined();
  expect(play(traded,{...buy,offer:{gold:2},request:{wheat:1}}).valid).toBe(false);
  const paired=move(traded,{type:'END_TURN'});
  expect(paired.goldBuys).toBe(0);
  paired.players[3].coins=4;
  expect(move(paired,buy).players[3].resources.wheat).toBe(2);
});

function conflict(strength,owners) {
  const {g}=table();
  for (const h of g.hexes) if (h.coastOrder) h.raiders=0;
  const tile=shore(g,4);
  tile.raiders=strength;
  const edges=ring(g,tile);
  for (const [i,id] of [...owners].entries()) edges[i].guard=id;
  g.phase='march_guards';
  return {g,tile,edges};
}
it.each([1,2,3,4,5,6])('removes knights in exactly one of three directions for a loss die of %i',(die)=>{
  const {g,tile,edges}=conflict(3,'aaaaaa');
  coast.resolve(g,sequence(die-1));
  expect(tile.raiders).toBe(0);
  expect(g.players[0].prisoners).toBe(3);
  expect(score(g.players[0])).toBe(1);
  expect(g.players[0].coins).toBe(6);
  const fallen=edges.filter(e=>!e.guard);
  expect(fallen).toHaveLength(2);
  expect(fallen.every(e=>coast.axis(g,e)===Math.min(die,7-die))).toBe(true);
  for (const e of fallen) {
    const [a,b] = e.vertexIds.map(i=>g.vertices[i]);
    expect(Math.sign((a.x-b.x)*(a.y-b.y))||0).toBe([-1,1,0,0,1,-1][die-1]);
  }
});

it.each([3,6])('keeps the old loss orientation for unmarked saved games with %i players',n=>{
  const {g}=table(n);
  delete g.settings.tradersEdition;
  for (const e of g.edges) {
    const [a,b] = e.vertexIds.map(i=>g.vertices[i]);
    expect(coast.axis(g,e)).toBe(a.x===b.x?1:(a.x-b.x)*(a.y-b.y)>0?2:3);
  }
});

it('requires a strict win and awards a spare prisoner to the stronger contingent',()=>{
  const tie=conflict(2,'ab');
  coast.resolve(tie.g,sequence());
  expect(tie.tile.raiders).toBe(2);
  expect(tie.g.players.every(p=>!p.prisoners)).toBe(true);
  const {g}=conflict(3,'abbb');
  coast.resolve(g,sequence(1));
  expect(g.players.map(p=>p.prisoners)).toEqual([1,2,0]);
});

it('rerolls tied groups, compensates players missing a prisoner and shares extra prisoners fairly',()=>{
  const {g,edges}=conflict(2,'abc');
  const losses=edges.filter(e=>e.guard&&coast.axis(g,e)===1).map(e=>e.guard);
  coast.resolve(g,sequence(2,2,2,2,0,0,2,3,4,4,0));
  expect(g.players.map(p=>p.prisoners)).toEqual([1,1,0]);
  expect(g.players.map(p=>p.coins-(losses.includes(p.id)?3:0))).toEqual([0,0,3]);
  const extra=conflict(3,'aabb');
  const fallen=extra.edges.filter(e=>e.guard&&coast.axis(extra.g,e)===2).map(e=>e.guard);
  coast.resolve(extra.g,sequence(0,0,5,5,1));
  expect(extra.g.players.map(p=>p.prisoners)).toEqual([1,2,0]);
  expect(extra.g.players.map(p=>p.coins-3*fallen.filter(id=>id===p.id).length)).toEqual([3,0,0]);
});

it('removes defeated knights before the next clockwise battle and leaves surviving defenders in place',()=>{
  const {g,tile}=conflict(1,'');
  const next=shore(g,12);
  next.raiders=1;
  const shared=ring(g,tile).find(e=>e.land.includes(next.id));
  const direction=coast.axis(g,shared);
  for (const h of [tile,next]) ring(g,h).find(e=>coast.axis(g,e)!==direction).guard='a';
  shared.guard='a';
  coast.resolve(g,sequence(direction-1));
  expect(tile.raiders).toBe(0);
  expect(next.raiders).toBe(1);
  expect(g.players[0]).toMatchObject({prisoners:1,coins:3});
  expect(coast.guards(g,'a')).toHaveLength(2);
});

it('checks a prisoner win before passing the turn, and only counts complete pairs',()=>{
  const {g}=conflict(1,'');
  const h=shore(g,4);
  for (const e of ring(g,h).filter(e=>!e.castle).slice(0,2)) e.guard='a';
  Object.assign(g.players[0],{citiesBuilt:4,settlementsBuilt:3,prisoners:1});
  expect(score(g.players[0])).toBe(11);
  const won=move(g,{type:'END_TURN'});
  expect(score(won.players[0])).toBe(12);
  expect(won.winnerId).toBe('a');
  expect(won.status).toBe('finished');
});
