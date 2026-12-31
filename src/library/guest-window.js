// Runs inside an opaque-origin frame. The only outside capability it receives
// is a MessagePort. Use the application's existing local-tabs lobby.
window.addEventListener('message', async function connect(event) {
  if (event.source !== parent || event.ports.length !== 1) return;
  window.removeEventListener('message', connect);
  const port = event.ports[0];
  const { script, css, name, mode, room, clientId, saved, scenario } = event.data;
  const storage = (entries) => {
    const store = new Map(Object.entries(entries));
    return {
      get length() {
        return store.size;
      },
      getItem(key) {
        return store.get(key) ?? null;
      },
      setItem(key, value) {
        store.set(key, String(value));
      },
      removeItem(key) {
        store.delete(key);
      },
      clear() {
        store.clear();
      },
      key(index) {
        return Array.from(store.keys())[index] ?? null;
      },
    };
  };
  const wait = async (read) => {
    for (let i = 0; i < 180; ++i) {
      const value = read();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    throw new Error('The local lobby did not open.');
  };
  const click = async (label) => {
    const button = await wait(() =>
      [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label && !b.disabled),
    );
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 60));
  };
  try {
    const channels = new Set();
    let activeRequest, replayTo, autoRoll, autoEnd, legal, rules;
    let boardVersion = 0,
      connectionOnly = false;
    class LocalTabs extends EventTarget {
      constructor(name) {
        super();
        this.name = room ? 'catan-web-bc-' + room : name;
        channels.add(this);
        port.postMessage({ type: 'open', name: this.name });
      }
      postMessage(data) {
        if (replayTo && data.to !== replayTo) return;
        // A manual guest move can precede the parent's pending-action write.
        if (mode === 'join' && data.payload?.type === 'PLAYER_ACTION') {
          autoRoll(0);
          autoEnd(0);
        }
        if (scenario && mode === 'host') data = rules.outgoing(data);
        if (channels.has(this)) port.postMessage({ type: 'send', name: this.name, data });
      }
      close() {
        channels.delete(this);
        port.postMessage({ type: 'closed', name: this.name });
      }
    }
    Object.defineProperties(window, {
      localStorage: {
        value: storage({ catan_lang: 'en', catan_sound_muted: 'true', catan_online_nickname: name }),
      },
      sessionStorage: { value: storage({ 'catan-web-online-client-id': clientId }) },
      BroadcastChannel: { value: LocalTabs },
      RTCPeerConnection: { value: undefined },
      webkitRTCPeerConnection: { value: undefined },
      AudioContext: { value: undefined },
      webkitAudioContext: { value: undefined },
    });
    const style = document.createElement('style');
    style.textContent = new TextDecoder().decode(css);
    document.head.appendChild(style);
    // These bindings are specific to the pinned, verified release. Keep the
    // store and the live host controller entirely inside the opaque frame.
    const bridge = `
      export {Oe as tableStore};
      export const tableHost = () => rt;
      export const legalActions = {
        afford: Ze, city: $d, settlement: qi, road: os, playable: Cl, robber: bl, rates: vl
      };
    `;
    const parts = scenario ? [scenarioEntry, script, bridge, scenarioBindings] : [script, bridge];
    const moduleUrl = URL.createObjectURL(new Blob(parts, { type: 'text/javascript' }));
    let store, host;
    try {
      const pkg = await import(moduleUrl);
      store = pkg.tableStore;
      host = pkg.tableHost;
      legal = pkg.legalActions;
      if (scenario) legal.scenarioIdle = scenarioIdle;
      if (scenario) pkg.installScenario((api) => {
        rules = scenarioStore(api, store, host, scenario, mode);
        return scenarioTable(api, store, scenario, mode, rules.start);
      });
    } finally {
      URL.revokeObjectURL(moduleUrl);
    }
    await wait(() => store.getState().previewBoard);
    autoRoll = watchAutoRoll(store, mode, clientId);
    autoEnd = watchAutoEnd(store, mode, clientId, legal, rollSeat);
    const snapshot = () => {
      const {
        gameState,
        devCardDeckOrder,
        gameMode,
        localPlayerId,
        onlineRole,
        onlineLobby,
        activeHumanPlayerId,
        awaitingDevicePass,
        chatMessages,
      } = store.getState();
      return {
        gameState,
        devCardDeckOrder,
        gameMode,
        localPlayerId,
        onlineRole,
        onlineLobby,
        activeHumanPlayerId,
        awaitingDevicePass,
        chatMessages,
        expansion: host()?.manualExpansionMode,
      };
    };
    const save = (flush = false) => {
      const state = snapshot();
      if (state.gameState || state.onlineLobby)
        port.postMessage({ type: 'snapshot', state, flush, request: activeRequest, boardVersion });
      else if (flush) port.postMessage({ type: 'empty' });
    };
    port.onmessage = ({ data: m }) => {
      if (m.type === 'auto-roll') {
        autoRoll(m.revision);
        autoEnd(m.endRevision || 0);
        return;
      }
      if (m.type === 'flush') return save(true);
      if (m.type === 'offline' && host()?.lobby) {
        const member = host().lobby.players.find((p) => p.id === m.client && !p.isHost && !p.isBot);
        if (member) {
          const previous = host().clientIdToPeer.get(member.id);
          host().peerToClientId.delete(previous);
          host().clientIdToPeer.delete(member.id);
          host().transport.peers.delete(previous);
          member.isConnected = false;
          connectionOnly = true;
          try {
            host().callbacks.onPlayerConnectionChange(member.id, false);
          } finally {
            connectionOnly = false;
          }
          host().emitLobby();
          const game = store.getState().gameState;
          if (game) host().broadcastGameState(game);
        }
        return;
      }
      for (const tab of channels) {
        if (tab.name !== m.name) continue;
        const msg = new MessageEvent('message', { data: m.data });
        try {
          connectionOnly = m.data.payload?.type === 'JOIN_REQUEST';
          if (mode === 'host' && m.request) {
            // The publisher dispatches synchronously. A replay must only
            // serialize the caller's private view, never invoke the reducer.
            if (m.result === 'repeat') {
              replayTo = m.data.peerId;
              host().broadcastGameState(store.getState().gameState);
              return;
            }
            // Also catch a local move between the parent receiving this
            // command and the frame handling its MessagePort event.
            const action = m.data.payload.action;
            if (m.result !== 'apply' || m.boardVersion !== boardVersion ||
                (action.type === 'END_TURN' && action.autoEnd &&
                  !mayEnd(store.getState().gameState, m.request.client, legal))) {
              host().transport.sendToPeer(m.data.peerId, {
                type: 'ACTION_ERROR',
                actionType: m.data.payload.action.type,
                message: 'The board changed. Check your move and try again.',
              });
              return;
            }
            activeRequest = m.request;
          }
          tab.onmessage?.(msg);
          tab.dispatchEvent(msg);
        } finally {
          activeRequest = replayTo = undefined;
          connectionOnly = false;
        }
        if (mode === 'join' && m.data.payload?.type === 'ACTION_ERROR')
          port.postMessage({ type: 'rejected', token: m.token, actionId: m.actionId });
        if (
          mode === 'join' &&
          ['JOIN_ACCEPTED', 'GAME_STATE', 'LOBBY_STATE'].includes(m.data.payload?.type)
        ) {
          const state = snapshot(),
            p = m.data.payload;
          const matches =
            state.localPlayerId === clientId &&
            (p.type === 'GAME_STATE'
              ? state.gameState === p.state
              : state.onlineLobby === p.lobby &&
                (p.type !== 'JOIN_ACCEPTED' || state.gameState === p.gameState));
          if (!matches)
            return port.postMessage({
              type: 'error',
              text: 'The game did not apply the expected seat or board.',
            });
          // The publisher announces a start/rematch before sending the private
          // board. Never checkpoint the previous board at the new revision.
          if (p.type === 'LOBBY_STATE' && p.lobby.status === 'playing') continue;
          port.postMessage({
            type: 'applied',
            state,
            revision: m.revision,
            actionId: m.actionId,
            token: m.token,
            accepted: p.type === 'JOIN_ACCEPTED',
          });
        }
      }
    };
    if (mode === 'local') {
      if (!saved && !scenario) await click('Hotseat (Local)');
    } else if (mode === 'host') {
      const result = await store.getState().createOnlineRoom({ hostName: name, transportKind: 'broadcast' });
      if (!result.valid) throw Error(result.error);
      if (scenario && !saved) store.getState().updateOnlineSettings({ scenario: scenario.id, mapSeed: mapSeed() });
    } else {
      const result = await store
        .getState()
        .joinOnlineRoom({ roomCode: room, playerName: name, transportKind: 'broadcast' });
      if (!result.valid) throw Error(result.error);
    }
    rules?.connect();
    if (saved && mode !== 'join') {
      const {
        gameState,
        onlineLobby,
        gameMode,
        devCardDeckOrder,
        localPlayerId,
        activeHumanPlayerId,
        awaitingDevicePass,
        onlineRole,
        chatMessages,
      } = saved;
      if (mode === 'host') {
        if (gameState) onlineLobby.status = 'playing';
        for (const list of [onlineLobby.players, gameState?.players ?? []])
          for (const p of list) if (!p.isBot && !p.isHost) p.isConnected = false;
        host().lobby = structuredClone(onlineLobby);
        host().manualExpansionMode = !!saved.expansion;
        host().chatHistory = chatMessages.slice();
      }
      store.setState({
        gameState,
        onlineLobby,
        gameMode,
        devCardDeckOrder,
        localPlayerId,
        activeHumanPlayerId,
        awaitingDevicePass,
        onlineRole,
        chatMessages,
        roomCode: room || null,
        isLobby: !gameState,
        previewBoard: onlineLobby?.previewBoard ?? store.getState().previewBoard,
      });
      if (store.getState().gameState !== gameState || store.getState().localPlayerId !== localPlayerId)
        throw Error('Could not restore the saved table.');
    }
    if (mode !== 'join') {
      // Synchronous subscription precedes the publisher's outgoing GAME_STATE.
      store.subscribe((now, prev) => {
        // Join and disconnect callbacks clone the game to mark presence.
        // They do not invalidate a move based on the same board.
        if (!connectionOnly && now.gameState !== prev.gameState) boardVersion++;
        if (prev.gameState && !now.gameState && mode === 'local') return port.postMessage({ type: 'closed' });
        if (
          now.gameState !== prev.gameState ||
          now.onlineLobby !== prev.onlineLobby ||
          now.chatMessages !== prev.chatMessages ||
          now.awaitingDevicePass !== prev.awaitingDevicePass
        )
          save();
      });
      save();
    }
    port.postMessage({ type: 'started' });
  } catch (err) {
    port.postMessage({ type: 'error', text: err.message });
  }
});
