import { afterEach, expect, it, vi } from 'vitest';
import { rollSeat, watchAutoRoll } from '../src/library/auto-roll.js';

const playing = () => ({
  isLobby: false,
  gameMode: 'online',
  onlineRole: 'guest',
  localPlayerId: 'guest',
  activeHumanPlayerId: 'guest',
  awaitingDevicePass: false,
  gameState: {
    status: 'playing',
    phase: 'roll',
    currentPlayerId: 'guest',
    // The pinned publisher leaves these dice in place on the next turn.
    lastDiceRoll: [3, 4],
    players: [
      { id: 'host', isHost: true, isConnected: true, isBot: false },
      { id: 'guest', isHost: false, isConnected: true, isBot: false },
    ],
  },
});

it('requires the local network role, identity and active human seat', () => {
  const s = playing();
  expect(rollSeat(s, 'join', 'guest')).toBe('guest');
  expect(rollSeat(s, 'join', 'host')).toBeUndefined();
  expect(rollSeat(s, 'host', 'guest')).toBeUndefined();
  expect(rollSeat(s, 'local', 'guest')).toBeUndefined();
  s.gameState.currentPlayerId = 'host';
  expect(rollSeat(s, 'join', 'guest')).toBeUndefined();
  s.localPlayerId = 'host';
  s.onlineRole = 'host';
  expect(rollSeat(s, 'host', 'host')).toBe('host');
  s.gameState.players[0].isConnected = false;
  expect(rollSeat(s, 'host', 'host')).toBeUndefined();
});

it('waits for a manual choice only when the current Patrol player can set dice', () => {
  const s = playing();
  s.gameState.players[1].devCards = ['forecast'];
  expect(rollSeat(s,'join','guest')).toBe('guest');
  s.gameState.scenario = 'knights';
  expect(rollSeat(s,'join','guest')).toBeUndefined();
  expect(rollSeat({...s,gameMode:'hotseat',onlineRole:null},'local')).toBeUndefined();
  s.gameState.players[0].devCards = ['forecast'];
  s.gameState.players[1].devCards = ['forge'];
  expect(rollSeat(s,'join','guest')).toBe('guest');
});

it('uses the newly revealed shared seat and never plays for a bot', () => {
  const s = { ...playing(), gameMode: 'hotseat', localPlayerId: 'host', onlineRole: null };
  expect(rollSeat(s, 'local')).toBe('guest');
  expect(rollSeat({ ...s, awaitingDevicePass: true }, 'local')).toBeUndefined();
  expect(rollSeat({ ...s, activeHumanPlayerId: 'host' }, 'local')).toBeUndefined();
  s.gameMode = 'solo';
  expect(rollSeat(s, 'local')).toBeUndefined();
  s.gameState.currentPlayerId = 'host';
  expect(rollSeat(s, 'local')).toBe('host');
  s.gameState.players[0].isBot = true;
  expect(rollSeat(s, 'local')).toBeUndefined();
});

it('excludes setup, trade, robber, special building, lobbies and finished games', () => {
  for (const game of [
    { status: 'initial_placement' },
    { status: 'finished' },
    { winnerId: 'guest' },
    { phase: 'initial_road' },
    { phase: 'action' },
    { phase: 'discard' },
    { phase: 'move_robber' },
    { phase: 'special_building' },
    { specialBuildPhaseActive: true },
    { pendingTradeOffer: {} },
    { pendingDiscarders: ['guest'] },
  ]) {
    const s = playing();
    Object.assign(s.gameState, game);
    expect(rollSeat(s, 'join', 'guest')).toBeUndefined();
  }
  expect(rollSeat({ ...playing(), isLobby: true }, 'join', 'guest')).toBeUndefined();
  expect(rollSeat({ ...playing(), gameState: null }, 'join', 'guest')).toBeUndefined();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('cancels immediately and submits once per confirmed revision, even with repeated views', () => {
  vi.useFakeTimers();
  const state = { ...playing(), dispatchAction: vi.fn() };
  const button = { setAttribute: vi.fn(), removeAttribute: vi.fn() };
  const root = { dataset: {}, querySelector: (selector) => (selector.startsWith('.fixed') ? null : button) };
  const doc = { hidden: false, addEventListener: vi.fn(), getElementById: () => root };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', { addEventListener: vi.fn() });
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  let refresh;
  const allow = watchAutoRoll(
    {
      getState: () => state,
      subscribe: (fn) => {
        refresh = fn;
      },
    },
    'join',
    'guest',
  );
  allow(12);
  vi.advanceTimersByTime(1300);
  expect(state.dispatchAction).not.toHaveBeenCalled();
  allow(0);
  vi.advanceTimersByTime(2000);
  expect(state.dispatchAction).not.toHaveBeenCalled();
  allow(12);
  doc.hidden = true;
  vi.advanceTimersByTime(2000);
  expect(state.dispatchAction).not.toHaveBeenCalled();
  doc.hidden = false;
  refresh();
  vi.advanceTimersByTime(1200);
  allow(12);
  refresh();
  vi.advanceTimersByTime(600);
  expect(state.dispatchAction).toHaveBeenCalledWith('guest', { type: 'ROLL_DICE' });
  allow(0);
  allow(12);
  refresh();
  vi.advanceTimersByTime(5000);
  expect(state.dispatchAction).toHaveBeenCalledTimes(1);
  allow(15);
  state.gameState.phase = 'action';
  vi.advanceTimersByTime(2000);
  expect(state.dispatchAction).toHaveBeenCalledTimes(1);
  state.gameState.phase = 'roll';
  allow(18);
  vi.advanceTimersByTime(2000);
  expect(state.dispatchAction).toHaveBeenCalledTimes(2);
});

it('waits for Alchemy or a playable Seafarers card while leaving legacy and bought cards alone',()=>{
  const s=playing();
  const p=s.gameState.players[1];
  s.gameState.scenario='cities-knights';
  p.devCards=['forecast'];
  expect(rollSeat(s,'join','guest')).toBeUndefined();
  s.gameState.scenario='new-shores';
  s.gameState.settings={routes:'shores'};
  p.devCards=['knight'];
  expect(rollSeat(s,'join','guest')).toBe('guest');
  s.gameState.settings.boardSetup='fixed';
  for (const card of ['knight','road_building','monopoly','year_of_plenty']) {
    p.devCards=[card];
    expect(rollSeat(s,'join','guest')).toBeUndefined();
  }
  p.devCards=['knight','victory_point'];
  p.devCardsBoughtThisTurn=[0];
  expect(rollSeat(s,'join','guest')).toBe('guest');
  p.devCardsBoughtThisTurn=[];
  p.devCardPlayedThisTurn=true;
  expect(rollSeat(s,'join','guest')).toBe('guest');
});
