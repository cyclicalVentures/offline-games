import { afterEach, expect, it, vi } from 'vitest';
import { mayEnd, watchAutoEnd } from '../src/library/auto-end.js';
import { rollSeat } from '../src/library/auto-roll.js';
import { scenarioMap } from '../src/library/scenarios/map.js';
import { goods, scenarioIdle } from '../src/library/scenarios/rules.js';

const hand = (n) => Object.fromEntries(goods.map((k) => [k, n]));
const rules = {
  afford: (cost, p) => Object.keys(cost).every((k) => p.resources[k] >= cost[k]),
  city: () => true, road: () => true, settlement: () => true, robber: () => true,
  playable: (p, card) => p.devCards.findIndex((c,i) => c === card && !p.devCardsBoughtThisTurn.includes(i)),
  rates: () => hand(4), scenarioIdle,
};
function game() {
  return {
    status: 'playing', phase: 'action', lastDiceRoll: [2, 4], currentPlayerId: 'me',
    vertices: [{id:0}], edges: [{id:0}], hexes: [{id:0}], bank: hand(19), devCardDeckCount: 10,
    players: [{ id: 'me', isConnected: true, isBot: false, isHost: false, resources: hand(0), roadsBuilt: 0,
      settlementsBuilt: 0, citiesBuilt: 0, shipsBuilt: 0, devCards: [], devCardsBoughtThisTurn: [] }],
  };
}
const idle = (g, options = {}) => mayEnd(g, 'me', { ...rules, ...options });

it('allows only a live human action phase after a completed roll', () => {
  expect(idle(game())).toBe(true);
  for (const change of [
    { status:'finished' }, { status:'initial_placement' }, { winnerId:'me' }, { currentPlayerId:'other' },
    { phase:'discard' }, { phase:'move_robber' }, { phase:'move_pirate' }, { phase:'roll' },
    { phase:'special_building' }, { phase:'gold' }, { phase:'initial_road' }, { lastDiceRoll:null },
    { specialBuildPhaseActive:true }, { pendingDiscarders:['me'] }, { pendingTradeOffer:{} },
    { freeRoadsRemaining:1 }, { gold:['other'] }, { scenario:'unknown' },
  ]) expect(idle({ ...game(), ...change }), JSON.stringify(change)).toBe(false);
  for (const change of [{isBot:true},{isConnected:false},{hiddenResourceCount:0}]) {
    const g = game();
    Object.assign(g.players[0], change);
    expect(idle(g)).toBe(false);
  }
});
it.each([
  ['road', {wood:1, brick:1}, 'roadsBuilt', 15],
  ['settlement', {wood:1,brick:1,wool:1,wheat:1}, 'settlementsBuilt',5],
  ['city', {ore:3,wheat:2},'citiesBuilt',4],
])('keeps the turn for an affordable legal %s with pieces left', (kind, cost, key, max) => {
  const g = game(), p = g.players[0];
  Object.assign(p.resources, cost);
  if (kind === 'settlement') p.roadsBuilt = 15;
  expect(idle(g)).toBe(false);
  expect(idle(g,{ [kind]:()=>false })).toBe(true);
  p[key] = max;
  expect(idle(g)).toBe(true);
});
it('checks a development purchase against deck supply', () => {
  const g = game();
  Object.assign(g.players[0].resources,{wool:1,wheat:1,ore:1});
  expect(idle(g)).toBe(false);
  g.devCardDeckCount = 0;
  expect(idle(g)).toBe(true);
});
it.each(['knight','road_building','year_of_plenty','monopoly'])('waits for playable %s', (card) => {
  const g = game(), p = g.players[0];
  p.devCards = ['victory_point',card];
  expect(idle(g)).toBe(false);
  p.devCardsBoughtThisTurn = [1];
  expect(idle(g)).toBe(true);
  p.devCards.unshift(card);
  p.devCardsBoughtThisTurn = [2];
  expect(idle(g)).toBe(false);
  p.devCardPlayedThisTurn = true;
  expect(idle(g)).toBe(true);
});
it('skips unavailable year of plenty and checks all bank and harbor ratios', () => {
  const g = game(), p = g.players[0];
  p.devCards = ['year_of_plenty'];
  g.bank = hand(0);
  g.bank.brick = 1;
  expect(idle(g)).toBe(true);
  for (const n of [4,3,2]) {
    const rates = () => ({ ...hand(4), ore:n });
    p.resources.ore = n;
    expect(idle(g,{ rates })).toBe(false);
    p.resources.ore--;
    expect(idle(g,{ rates })).toBe(true);
  }
});
it('checks paid ships, legal open-end moves with an empty hand and pirate blocks', () => {
  const g = Object.assign(game(),scenarioMap(3,13),{scenario:'twin-isles',newShips:[],pirate:null});
  const p = g.players[0];
  const v = g.vertices.find((v) => v.island === 0 && v.adjacentEdgeIds.some((i) => g.edges[i].sea.length));
  v.building = { type:'settlement',playerId:p.id };
  Object.assign(p.resources,{wood:1,wool:1});
  expect(idle(g)).toBe(false);
  p.resources = hand(0);
  expect(idle(g)).toBe(true);
  const e = g.edges[v.adjacentEdgeIds.find((i) => g.edges[i].sea.length)];
  e.ship = { playerId:p.id };
  expect(idle(g)).toBe(false);
  g.pirate = e.sea[0];
  expect(idle(g)).toBe(true);
  g.pirate = null;
  g.newShips = [e.id];
  expect(idle(g)).toBe(true);
  g.newShips = [];
  g.movedShip = true;
  expect(idle(g)).toBe(true);
});

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
function setup() {
  vi.useFakeTimers();
  const listeners = {};
  const keep = {};
  const root = { dataset: {}, covered: false, querySelector(s) {
    return s.startsWith('footer') ? { getClientRects: () => [1] } : this.covered;
  } };
  const doc = { hidden:false, body:{append(){}}, getElementById:()=>root, createElement:()=>keep,
    addEventListener:(k,fn)=>{ listeners[k]=fn; } };
  vi.stubGlobal('window',doc);
  vi.stubGlobal('document',doc);
  vi.stubGlobal('MutationObserver',class { observe(){} disconnect(){} });
  const state = { gameState:game(), onlineRole:'guest', gameMode:'online', localPlayerId:'me',
    dispatchAction:vi.fn() };
  let refresh;
  const allow = watchAutoEnd({ getState:()=>state, subscribe:(fn)=>{refresh=fn;} },'join','me',rules,rollSeat);
  return { allow, state, keep, doc, root, listeners, refresh };
}
it('waits for the roll animation, a saved revision and a visible five-second countdown, then sends once', () => {
  const {allow,state,keep,root,refresh} = setup();
  root.dataset.ogRoll='land';
  allow(3);
  vi.advanceTimersByTime(6000);
  expect(state.dispatchAction).not.toHaveBeenCalled();
  delete root.dataset.ogRoll;
  refresh();
  expect(keep.hidden).toBe(false);
  vi.advanceTimersByTime(4999);
  expect(state.dispatchAction).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(state.dispatchAction).toHaveBeenCalledWith('me',{ type:'END_TURN',autoEnd:true });
  allow(0);
  allow(3);
  refresh();
  vi.advanceTimersByTime(6000);
  expect(state.dispatchAction).toHaveBeenCalledTimes(1);
});
it('cancels on touch or typing, and waits during a trade draft even before submission', () => {
  const {allow,state,root,listeners,refresh} = setup();
  for (const [i,event] of ['pointerdown','click','keydown','input'].entries()) {
    allow(i+1);
    listeners[event]();
    refresh();
    vi.advanceTimersByTime(6000);
  }
  root.covered=true;
  allow(8);
  vi.advanceTimersByTime(6000);
  expect(state.dispatchAction).not.toHaveBeenCalled();
});
it('stops on lost link, sleep, handoff, revision change, background and a newly available move', () => {
  const {allow,state,doc,listeners} = setup();
  const wait = () => vi.advanceTimersByTime(5100);
  allow(1);
  vi.advanceTimersByTime(4100);
  allow(0);
  wait();
  allow(2);
  vi.setSystemTime(Date.now()+20000);
  wait();
  allow(3);
  doc.hidden=true;
  listeners.visibilitychange();
  doc.hidden=false;
  wait();
  allow(4);
  state.awaitingDevicePass=true;
  wait();
  state.awaitingDevicePass=false;
  allow(5);
  state.gameState = game();
  wait();
  allow(6);
  state.gameState.players[0].resources.brick=4;
  wait();
  expect(state.dispatchAction).not.toHaveBeenCalled();
});
