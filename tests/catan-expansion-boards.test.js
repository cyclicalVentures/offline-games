import {expect,it} from 'vitest';
import {boardOptions,scenarioMap} from '../src/library/scenarios/map.js';
import {openingOrder} from '../src/library/scenarios/store.js';

it('breaks ties among only the highest opening rolls and keeps the clockwise seats',()=>{
  const dice=[3,1,6,5,5,6,3,2,3,4, 1,2,3,4], log=[];
  const seats=['a','b','c','d','e'];
  expect(openingOrder(seats,() => dice.shift(),log)).toEqual(['c','d','e','a','b']);
  expect(log.map((e) => e.playerId)).toEqual([...seats,'b','c']);
  expect(dice).toHaveLength(0);
});

const board=(n,seed,kind='variable')=>scenarioMap(n,seed,false,false,'cities',kind);
it('uses the large printed board with both deserts and the two wool ports',()=>{
  const g=board(5,31,'fixed');
  expect(board(6,14,'fixed')).toEqual(g);
  expect(g.hexes.filter((h) => h.type==='desert').map((h) => h.id)).toEqual([2,12]);
  expect(g.hexes.map((h) => h.numberToken ?? 0)).toEqual([
     10,6,0,6,2,9,11,3,11,5,10,4,0,5,4,6,3,8,12,10,2,4,11,8,3,9,5,9,12,8]);
  expect(g.edges.filter((e) => e.port).map((e) => [e.land[0],e.port])).toEqual([
    [0,'generic'],[1,'wool'],[6,'generic'],[7,'ore'],[12,'generic'],[17,'generic'],
    [22,'brick'],[23,'wheat'],[27,'generic'],[28,'wood'],[29,'wool']]);
});
it.each([5,6])('withholds unconfirmed %i-seat deals and keeps the verified fixed board',(n)=>{
  expect(boardOptions('cities',n)).toEqual(['fixed']);
  expect(boardOptions('shores',n)).toEqual([]);
  expect(boardOptions('fleet',n)).toEqual([]);
  expect(board(n,123,'variable')).toEqual(board(n,0,'fixed'));
});
it.each([3,4])('uses the small spiral and keeps frame-piece ports together at %i seats',(n)=>{
  expect(boardOptions('cities',n)).toEqual(['variable']);
  expect(boardOptions('fleet',n)).toEqual(['fixed']);
  const route=[2,1,0,3,7,12,16,17,18,15,11,6,5,4,8,13,14,10,9];
  const discs=[5,2,6,3,8,10,9,12,11,4,8,10,9,4,5,6,3,11];
  const positions=new Set();
  for(let seed=0;seed<32;seed++) {
    const g=board(n,seed);
    expect(route.map((i) => g.hexes[i].numberToken).filter(Boolean)).toEqual(discs);
    expect(g.edges.every((e) => !e.frame && !e.sea.length)).toBe(true);
    expect(g.vertices.filter((v) => v.harbor)).toHaveLength(18);
    const ports=g.edges.filter((e) => e.port);
    expect(ports.filter((e) => e.port==='wool')).toHaveLength(1);
    expect(ports.every((e) => e.land.length===1 && e.vertexIds.every((j) => g.vertices[j].harbor.type===e.port))).toBe(true);
    positions.add(g.hexes.map((h) => h.type).join());
  }
  expect(positions.size).toBe(32);
});
