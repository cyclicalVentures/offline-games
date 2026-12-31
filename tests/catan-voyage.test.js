import { expect, it } from 'vitest';
import { draw, scenarioMap, shuffled } from '../src/library/scenarios/map.js';
import { voyageRules } from '../src/library/scenarios/expedition.js';
import {
  actor, canLink, canRaid, canSettle, goods, routeLength, scenarioIdle, scenarioPlay, score,
} from '../src/library/scenarios/rules.js';

const voyage = voyageRules();
const resources = (n) => Object.fromEntries(goods.map((k) => [k,n]));
function table(count = 3, seed = 17) {
  const players = Array.from({length:count}, (_,i) => ({
    id: String(i), resources: resources(0), devCards: [], settlementsBuilt:0, citiesBuilt:0,
    shipsBuilt:0, roadsBuilt:0, islands:[],
  }));
  const game = {
    ...scenarioMap(count,seed,true,true), scenario:'voyage', players, turnOrder:players.map((p) => p.id),
    currentPlayerId:'0', phase:'initial_settlement', initialPlacementIndex:0, initialPlacementRound:1,
    status:'initial_placement', settings:{victoryPoints:12,gameMode:'hotseat'},
    private:{seed:76}, log:[], bank:resources(count > 4 ? 24 : 19), newShips:[], pirate:null, gold:[],
  };
  voyage.prepare(game,shuffled);
  return game;
}
const api = {
  voyage, distribute: () => {},
  play: (a,_,g) => ({ valid:a.type === 'END_TURN', newState:g }),
};
const sail = (kind,from,rest) => ({ type:'SAIL', kind, from, ...rest });
const attempt = (g,action,seat = actor(g)) => scenarioPlay(api,draw,action,seat,g,[]);
function apply(g,action) {
  const r = attempt(g,action);
  expect(r.valid, JSON.stringify(action) + ' ' + r.error).toBe(true);
  return r.newState;
}
const resume = (g) => JSON.parse(JSON.stringify(g));
function start(count, seed) {
  let g = table(count, seed);
  for (let i = 0; i < count*2; i++) {
    const kind = i < count ? 'ship' : 'road';
    const site = g.vertices.find((v) => canSettle(g,actor(g),v));
    g = apply(g,{type:'PLACE_INITIAL_SETTLEMENT',vertexId:site.id});
    const edge = g.edges.find((e) => canLink(g,actor(g),e,kind));
    const type = kind === 'ship' ? 'BUILD_SHIP' : 'BUILD_ROAD';
    expect(g.edges.some((e) => canLink(g,actor(g),e,kind === 'ship' ? 'road' : 'ship'))).toBe(false);
    g = apply(resume(g),{type,edgeId:edge.id});
  }
  expect(g.phase).toBe('roll');
  expect(g.players.every((p) => p.shipsBuilt === 1 && p.roadsBuilt === 1 && score(p) === 2)).toBe(true);
  return scenarioPlay(api,()=>1,{type:'ROLL_DICE'},actor(g),g,[]).newState;
}
const own = (g) => g.edges.find((e) => e.ship?.playerId === '0');
const explore = (g,e) => [...voyage.routes(g,e).keys()].find((i) => voyage.fog(g,g.edges[i]).length);

it.each([3,4,5,6])('connects all coasts and both shoals for %i, with the chart kept off the public map', (n) => {
  for (let seed = 0; seed < 20; seed++) {
    const g = table(n,seed);
    const preview = {...scenarioMap(n,seed,true,true),players:[]};
    voyage.prepare(preview, shuffled);
    expect(preview.hexes).toEqual(g.hexes);
    expect(g.private.chart).toEqual(table(n,seed).private.chart);
    expect(g.hexes.filter((h) => h.shoal)).toHaveLength(2);
    expect(g.hexes.every((h) => Number.isInteger(h.q) && !h.hasRobber &&
      (!(h.island > 0) || (h.type === 'fog' && !h.numberToken)))).toBe(true);
    const sea = g.edges.filter((e) => e.sea.length);
    const reached = new Set([sea[0]]);
    for (const e of reached) for (const i of e.vertexIds) for (const j of g.vertices[i].adjacentEdgeIds) {
      if (g.edges[j].sea.length) reached.add(g.edges[j]);
    }
    expect(reached.size).toBe(sea.length);
    expect(g.vertices.filter((v) => canSettle(g,'0',v)).every((v) =>
      v.island === 0 && v.adjacentEdgeIds.some((i) => reached.has(g.edges[i])))).toBe(true);
  }
  let g = start(n,17);
  const e = own(g);
  expect(e.ship).toMatchObject({cargo:'settler',left:4});
  expect(routeLength(g,'0')).toBe(1);
  expect(scenarioIdle(g,g.players[0])).toBe(false);
  const edgeId = explore(g,e);
  const action = sail('move',e.id,{edgeId});
  const reveals = voyage.fog(g,g.edges[edgeId]);
  expect(reveals.length).toBeGreaterThan(0);
  const next = apply(resume(g),action);
  expect(apply(g,action).private).toEqual(next.private);
  for (const i of reveals) {
    expect(next.hexes[i]).toMatchObject(g.private.chart[i]);
    expect(next.private.chart[i]).toBeUndefined();
  }
  g = next;
  while (g.phase === 'gold') g = apply(g,{type:'TAKE_GOLD',resource:'brick'});
  expect(own(g).ship).toMatchObject({left:0,stopped:true});
  g.players[0].resources.wool = 1;
  expect(attempt(g,sail('boost',edgeId)).valid).toBe(false);
  const v = voyage.options(g,g.players[0],own(g)).sites[0];
  expect(canSettle(g,'0',v)).toBe(false);
  expect(attempt(g,sail('land',edgeId,{vertexId:-1})).valid).toBe(false);
  g = apply(resume(g),sail('land',edgeId,{vertexId:v.id}));
  expect(own(g).ship.cargo).toBeNull();
  expect(score(g.players[0])).toBe(5);
  expect(attempt(g,sail('land',edgeId,{vertexId:v.id})).valid).toBe(false);
  g = apply(g,{type:'END_TURN'});
  expect(own(g).ship).toMatchObject({left:4,boosted:false,stopped:false});
});

it('enforces ownership, movement budget, pirate, mandatory actions and the once per ship wool boost', () => {
  let g = start(3,42);
  const e = own(g);
  const routes = voyage.routes(g,e);
  const edgeId = [...routes.keys()][0];
  const a = sail('move',e.id,{edgeId});
  expect(attempt(g,a,'1').valid).toBe(false);
  expect(attempt(g,{...a,from:g.edges.find((x) => x.ship?.playerId === '1').id}).valid).toBe(false);
  expect(attempt(g,{...a,type:'MOVE_SHIP'}).valid).toBe(false);
  expect(attempt(g,{...a,edgeId:g.edges.find((x) => x.sea.length && !x.ship && !routes.has(x.id)).id}).valid).toBe(false);
  expect(attempt(g,{...a,edgeId:g.edges.find((x) => !x.sea.length).id}).valid).toBe(false);
  for (const phase of ['roll','move_robber','special_building'])
    expect(attempt({...g,phase,specialBuildOrder:['0'],specialBuildIndex:0},a).valid).toBe(false);
  expect(attempt({...g,pendingTradeOffer:{fromPlayerId:'0',rejectedByPlayerIds:[]}},a).valid).toBe(false);
  expect(attempt(g,{type:'BUY_DEV_CARD'}).valid).toBe(false);
  expect(canRaid(g,0)).toBe(false);
  const hexId = e.sea[0];
  g = apply({...g,phase:'move_robber'},{type:'MOVE_ROBBER',hexId});
  expect(attempt(g,a).valid).toBe(false);
  g.pirate = g.edges[edgeId].sea[0];
  expect(attempt(g,a).valid).toBe(false);
  g = apply({...g,phase:'move_robber'},{type:'MOVE_ROBBER',hexId:null});
  g.players[0].resources.wool = 2;
  g = apply(g,sail('boost',e.id));
  expect(own(g).ship.left).toBe(6);
  expect(g.players[0].resources.wool).toBe(1);
  expect(attempt(g,sail('boost',e.id)).valid).toBe(false);
  g = apply(g,a);
  expect(own(g).ship.left).toBe(6-routes.get(edgeId));
  expect(attempt(g,a).valid).toBe(false);
});

it('charges for launching and loading, requires a home port and tracks cargo per ship', () => {
  let g = start(3,4);
  const edgeId = g.edges.find((e) => canLink(g,'0',e,'ship')).id;
  g.players[0].resources = resources(0);
  const build = {type:'BUILD_SHIP',edgeId};
  expect(attempt(g,build).valid).toBe(false);
  g.players[0].resources = resources(3);
  g = apply(g,build);
  expect(g.players[0].resources.wood).toBe(2);
  expect(g.players[0].resources.wool).toBe(2);
  expect(g.edges[edgeId].ship.cargo).toBeNull();
  g = apply(g,sail('load',edgeId));
  expect(g.players[0].resources).toEqual({wood:1,wool:1,wheat:2,brick:2,ore:3});
  expect(g.edges[edgeId].ship.cargo).toBe('settler');
  expect(attempt(g,sail('load',edgeId)).valid).toBe(false);
  const far = g.edges.find((e) => e.sea.length && e.vertexIds.every((i) => g.vertices[i].island === null));
  expect(attempt(g,{...build,edgeId:far.id}).valid).toBe(false);
});

it('sails an empty ship to a shoal and back, scoring only on delivery and only once', () => {
  let g = start(3,17);
  const home = own(g).id;
  own(g).ship.cargo = null;
  const destination = g.hexes.find((h) => h.shoal).id;
  // Plan a path on the saved graph. Each step still goes through the real host
  // reducer, including fog reveals, gold choices and movement resets.
  function travel(done) {
    const queue = [[own(g),[]]], seen = new Set();
    for (const [at,path] of queue) {
      if (seen.has(at.id)) continue;
      seen.add(at.id);
      if (done(at)) {
        for (const edgeId of path) {
          if (!own(g).ship.left) g = apply(g,{type:'END_TURN'});
          g = apply(g,sail('move',own(g).id,{edgeId}));
          while (g.phase === 'gold') g = apply(g,{type:'TAKE_GOLD',resource:'ore'});
        }
        return;
      }
      for (const i of at.vertexIds) for (const j of g.vertices[i].adjacentEdgeIds) {
        const next = g.edges[j];
        if (!next.road && !next.ship && next.sea.length) queue.push([next,[...path,j]]);
      }
    }
    throw Error('Missing sea route');
  }
  const shoal = (e) => e.sea.includes(destination);
  travel(shoal);
  expect(attempt(g,sail('load',own(g).id)).valid).toBe(false);
  g = apply(g,sail('fish',own(g).id));
  expect(own(g).ship.cargo).toBe(destination);
  expect(attempt(g,sail('deliver',own(g).id)).valid).toBe(false);
  travel((e) => e.id === home);
  const winner = resume(g);
  Object.assign(winner.players[0],{citiesBuilt:3, settlementsBuilt:1, islands:[1,2]});
  expect(score(winner.players[0])).toBe(11);
  expect(apply(winner,sail('deliver',home)).winnerId).toBe('0');
  g = apply(resume(g),sail('deliver',home));
  expect(score(g.players[0])).toBe(3);
  expect(g.players[0].catches).toEqual([destination]);
  expect(attempt(g,sail('deliver',home)).valid).toBe(false);
  travel(shoal);
  expect(attempt(g,sail('fish',own(g).id)).valid).toBe(false);
});
