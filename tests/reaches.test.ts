import {expect,it} from 'vitest';
import {NavalGame} from '../src/games/naval/game';
import {cardOrder,isPort,isStrait,productionPerBot} from '../src/games/naval/chart';
import {CAPTAINS} from '../src/games/naval/model';
import {encodeOrder,decodeOrder,NavalAdapter} from '../src/games/naval/orders';
export function reaches(n:number,seed=5) {
  const game=new NavalGame();
  game.start(CAPTAINS.slice(0,n).map((name,slot)=>({name,slot})),{seed});
  return game;
}
it.each([2,3,4])('generates and resolves the full Reaches chart for %i captains',n=>{
  const g=reaches(n), adapter=new NavalAdapter(g);
  expect(g.chartId).toBe('reaches');expect(g.rounds).toBe(10);expect(g.sites).toHaveLength(9*n+1);
  expect(g.edges).toHaveLength(16*n-(n===2?1:0));expect(g.sites.filter(isPort)).toHaveLength(8*n);
  expect(g.edges.filter(([a,b])=>isStrait(g.sites,a,b))).toHaveLength(n);
  expect(new Set(g.sites.filter(isPort).map(s=>s.regionId)).size).toBe(2*n+1);
  for(const ship of g.ships){
    expect(g.distancesTo(ship.slot,g.sites.length-1)[ship.site]).toBe(4);
    expect(g.berths(ship.site+1)).toHaveLength(2);expect(g.berths(ship.site+2)).toHaveLength(2);
    expect(g.berths(ship.site+3)).toHaveLength(1);
    for(const k of [4,5,6,7,8]){expect(g.berths(ship.site+k)).toHaveLength(0);expect(productionPerBot(g.sites[ship.site+k])).toBe(k===4?1:2);}
  }
  for(const [a,b] of g.edges){const o={...g.idle(0),path:[a,b]};expect(decodeOrder(encodeOrder(o,g.chartId))).toEqual(o);}
  const deck=cardOrder(5,1,'reaches');expect(deck.filter(id=>id==='beacon')).toHaveLength(2);expect(deck).toHaveLength(9);
  while(!g.done){const orders=g.ships.map(s=>g.suggest(s.slot)); if(g.round===10)expect(g.objective()?.vp).toBe(12);
    adapter.simultaneous.reveal(orders.map(o=>encodeOrder(o,g.chartId)));}
  expect(g.reports).toHaveLength(10);
});
it('scores a full rival region and excludes the home bay',()=>{
 const g=reaches(3);
 while(g.objective()?.id!=='region') g.reveal(g.ships.map(s=>g.idle(s.slot)));
 for(const s of g.sites.filter(isPort))s.owner=s.regionId==='bay0'?0:s.regionId==='bay2'?1:null;
 g.reveal(g.ships.map(s=>g.idle(s.slot)));
 expect(g.reports.at(-1)?.scored).toEqual([1]);
});
