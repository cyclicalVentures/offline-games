import {expect, it} from 'vitest';
import {boardOptions, scenarioMap, worldProblem, worldTiles} from '../src/library/scenarios/map.js';

const board = (routes, seats, setup, seed = 0) => scenarioMap(seats,seed,true,false,routes,setup);
const ports = (g) => g.edges.filter((e) => e.port).map((e) => [e.id,e.port]);
const main = (g) => g.hexes.filter((h) => h.island === 0);
const inventory = (hexes) => [hexes.map((h) => h.type).sort(),hexes.map((h) => h.numberToken).sort()];

// CN3083 pp. 4–11. Check the fixed and variable pools separately for
// each region, and distinguish a printed port from a shuffled port.
it.each([
  ['shores',3,0,'hill',10,'wheat'],['shores',4,26,'desert',14,'ore'],
  ['archipelago',3,31,'pasture',5,'ore'],['archipelago',4,7,'field',8,'wood'],
  ['fog',3,38,'pasture',4,'wool'],['fog',4,10,'hill',17,'brick'],
  ['desert',3,5,'desert',6,'wood'],['desert',4,6,'desert',2,'brick'],
])('offers the %s printed setup and matching variable inventory at %i seats', (route,n,robber,type,coast,port) => {
  const fixed = board(route,n,'fixed');
  expect(boardOptions(route,n)[0]).toBe('fixed');
  expect(board(route,n,'fixed',31)).toEqual(fixed);
  expect(fixed.hexes.filter((h) => h.hasRobber)).toMatchObject([{id:robber,type}]);
  expect(fixed.edges.some((e) => e.land.includes(coast) && e.port===port)).toBe(true);
  expect(fixed.pirate).toBeNull();
  const variable = board(route,n,'variable');
  expect(variable.hexes).not.toEqual(fixed.hexes);
  expect(inventory(main(variable))).toEqual(inventory(main(fixed)));
  expect(inventory(variable.hexes)).toEqual(inventory(fixed.hexes));
  if (boardOptions(route,n).includes('printedPorts')) {
    const mixed = board(route,n,'printedPorts');
    expect(mixed.hexes).toEqual(variable.hexes);
    expect(ports(mixed)).toEqual(ports(fixed));
  }
});
it('allows red neighbours in the two Fog Islands areas while keeping the extension fixed', () => {
  const boards = Array.from({length:24},(_,i) => board('fog',4,'variable',i));
  expect(boards.some((g) => g.edges.some((e) => e.land.length===2 &&
    e.land.every((i) => [6,8].includes(g.hexes[i].numberToken))))).toBe(true);
  expect(boardOptions('fog',5)).toEqual(['fixed']);
  expect(board('fog',5,'fixed',2)).toEqual(board('fog',6,'fixed',100));
});
it('starts the extended desert pirate between the gold and field islands', () => {
  const g = board('desert',5,'fixed');
  expect(g.hexes[g.pirate]).toMatchObject({type:'sea',r:3});
  expect(g.hexes[g.pirate-1].type).toBe('gold');
  expect(g.hexes[g.pirate+1].type).toBe('field');
});

it.each(['tribe','cloth','wonders'])('shuffles only the permitted %s mainland', (route) => {
  const printed = board(route,4,'fixed');
  const offshore = (g) => g.hexes.filter((h) => h.island!==0).map(({hasRobber,...rest}) => rest);
  expect(boardOptions(route,4)).toContain('variable');
  expect(boardOptions(route,5)).toEqual(['fixed']);
  for (let seed=0;seed<32;seed++) {
    const g = board(route,4,'variable',seed);
    expect(inventory(main(g))).toEqual(inventory(main(printed)));
    expect(main(g)).not.toEqual(main(printed));
    expect(offshore(g)).toEqual(offshore(printed));
    expect(g.pirate).toBe(printed.pirate);
    if (route==='tribe') {
      for (const i of [5,11,17]) expect([5,6,8,9]).not.toContain(main(g)[i].numberToken);
      expect(g.edges.filter((e) => e.reward).map((e) => e.id)).toEqual(printed.edges.filter((e) => e.reward).map((e) => e.id));
    } else if (route==='wonders') {
      for (const i of [6,12]) expect([6,8]).not.toContain(main(g)[i].numberToken);
      expect(main(g).filter((h) => h.type==='desert').map((h) => h.id)).toEqual([11,19,26]);
    } else expect(g.vertices.filter((v) => v.village)).toEqual(printed.vertices.filter((v) => v.village));
    const choices = g.hexes.filter((h) => route==='cloth' ? h.numberToken===12 : h.type==='desert');
    expect(choices.length).toBeGreaterThan(1);
    const robber = choices.at(-1).id;
    const other = scenarioMap(4,seed,true,false,route,'variable',{robber});
    expect(other.hexes.filter((h) => h.hasRobber).map((h) => h.id)).toEqual([robber]);
  }
});

it('keeps single-island New World deals and re-labels islands after agreed edits', () => {
  const g = board('world',6,'variable',3);
  expect(new Set(g.hexes.map((h) => h.island))).toEqual(new Set([1,null]));
  const tiles = worldTiles(g.hexes);
  const edited = () => scenarioMap(6,3,true,false,'world','variable',{tiles});
  expect(edited()).toEqual(g);
  tiles.fill('.');
  expect(worldProblem(edited(),true)).toMatch(/coastline/);
  for (const id of [0,2,4,6,17,19,21,23]) tiles[id]='f5';
  expect(worldProblem(edited(),true)).toBeUndefined();
  expect(edited().hexes[2].island).not.toBe(edited().hexes[0].island);
  tiles[1]='g6';
  expect(worldProblem(edited(),true)).toMatch(/gold/);
  tiles[0]='f6';
  tiles[1]='p8';
  expect(worldProblem(edited(),true)).toMatch(/Separate/);
  tiles[1]='d';
  expect(edited().hexes[2].island).toBe(edited().hexes[0].island);
});
