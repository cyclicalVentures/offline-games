import { describe, expect, it, vi } from 'vitest';
import { installActions, scenarioMessage } from '../src/library/scenarios/store.js';

function gameStore(gameMode = 'online') {
  let state = {
    gameMode, gameState:{turn:1}, devCardDeckOrder:['a','b'], activeHumanPlayerId:'p1',
    awaitingDevicePass:false, localPlayerId:'p1', error:'local message',
  };
  return {getState:() => state, setState:(changes) => { state = {...state,...changes}; }};
}

describe('Catan source store extensions', () => {
  it('uses the same reducer for the local host and bound guest and publishes after saving', () => {
    const store = gameStore();
    const manager = {callbacks:{},broadcastGameState:vi.fn((game) => {
      expect(store.getState().gameState).toBe(game);
      expect(store.getState().devCardDeckOrder).toHaveLength(3-game.turn);
    })};
    const reduce = vi.fn((action,id,game,deck) => ({
      valid:true, newState:{turn:game.turn+1, id}, newDeck:deck.slice(1),
    }));
    installActions(store, manager, reduce, () => {throw Error('unexpected pass');});
    const action = {type:'BUY_DEV_CARD'};
    expect(manager.callbacks.onGuestAction('p2',action)).toEqual({valid:true});
    expect(reduce).toHaveBeenCalledWith(action,'p2',{turn:1},['a','b']);
    expect(store.getState().error).toBe('local message');
    expect(store.getState().dispatchAction('p1',action)).toEqual({valid:true});
    expect(reduce).toHaveBeenCalledWith(action,'p1',{turn:2,id:'p2'},['b']);
    expect(store.getState().error).toBeNull();
    expect(manager.broadcastGameState).toHaveBeenCalledTimes(2);
  });
  it('rejects an invalid guest move without changing the host or publishing', () => {
    const store = gameStore();
    const manager = {callbacks:{},broadcastGameState:vi.fn()};
    const rejection = {valid:false,error:'Wait'};
    installActions(store, manager, () => rejection, vi.fn());
    const before = store.getState();
    expect(manager.callbacks.onGuestAction('p2',{type:'END_TURN'})).toEqual(rejection);
    expect(store.getState()).toBe(before);
    expect(manager.broadcastGameState).not.toHaveBeenCalled();
    before.dispatchAction('p1',{type:'BUILD_SHIP'});
    expect(store.getState().error).toBe('Wait');
  });
  it('hands off a shared device only when the required seat changes', () => {
    const store = gameStore('hotseat');
    installActions(store, null, (action) => ({valid:true,newState:action}), (g) => g.required);
    const {dispatchAction} = store.getState();
    dispatchAction('p1',{required:'p1'});
    expect(store.getState().awaitingDevicePass).toBe(false);
    dispatchAction('p1',{required:'p3'});
    expect(store.getState()).toMatchObject({activeHumanPlayerId:'p3',awaitingDevicePass:true});
  });
  it.each([['JOIN_ACCEPTED','gameState'],['GAME_STATE','state']])(
    'strips private maps, randomness and piles from %s without modifying the source',
    (type,key) => {
      const privateData = {seed:8,piles:['secret'],chart:{a:'gold'}};
      const board = {players:[{id:'p1',count:8},{id:'p2',count:5}], private:privateData};
      const filtered = {players:[{id:'p1',hiddenResourceCount:4},{id:'p2'}],private:privateData};
      const message = {to:'p2',payload:{type,[key]:filtered}};
      const result = scenarioMessage(message,board,{count:(player) => player.count});
      expect(result.payload[key]).toEqual({players:[{id:'p1',hiddenResourceCount:8},{id:'p2'}]});
      expect(JSON.stringify(result)).not.toContain('secret');
      expect(filtered.private).toBe(privateData);
      expect(filtered.players[0].hiddenResourceCount).toBe(4);
      expect(board.private).toBe(privateData);
    });
});

it.each([['JOIN_ACCEPTED','gameState'],['GAME_STATE','state']])(
  'only reveals inspected goods to the authorized seat on %s', (type,key) => {
    const game={private:{dockResource:'wood'},players:[
      {id:'p',resources:{coin:1},devCards:['forge']},{id:'q',resources:{ore:2},devCards:['levy']},
      {id:'r',resources:{paper:1},devCards:[]},
    ],progressChoice:{kind:'dues',id:'p',targetId:'q'}};
    const view=(seat) => {
      const filtered={...game,players:game.players.map((p) => p.id===seat ? p :
        {id:p.id,resources:{},devCards:[],hiddenResourceCount:0})};
      return scenarioMessage({payload:{type,[key]:filtered}},game,{count:() => 1}).payload[key];
    };
    expect(view('p').inspection).toEqual({ore:2});
    expect(view('p').private).toBeUndefined();
    expect(JSON.stringify(view('p'))).not.toContain('levy');
    for (const seat of ['q','r','unknown']) expect(view(seat).inspection).toBeUndefined();
    game.progressChoice.kind='intel';
    expect(view('p').inspection).toEqual(['levy']);
    expect(view('p').players[1].resources).toEqual({});
    expect(view('r').inspection).toBeUndefined();
    expect(view('q').inspection).toBeUndefined();
    delete game.progressChoice;
    expect(view('p').inspection).toBeUndefined();
  });
