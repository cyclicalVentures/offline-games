// Runs in the Catan frame. The publisher owns turn order, bot turns and dice.
// A shared phone's current human can differ from its original local player.
export function rollSeat(state, mode, clientId, phase = 'roll') {
  const game = state.gameState;
  if (
    state.isLobby ||
    state.awaitingDevicePass ||
    state.error ||
    game?.status !== 'playing' ||
    game.phase !== phase ||
    game.winnerId ||
    game.pendingTradeOffer ||
    game.pendingDiscarders?.length ||
    game.specialBuildPhaseActive
  )
    return;
  const seat = state.gameMode === 'hotseat' ? state.activeHumanPlayerId : state.localPlayerId;
  if (!seat || seat !== game.currentPlayerId) return;
  const player = game.players.find((p) => p.id === seat);
  if (!player || player.isBot) return;
  // A progress card can replace this roll. Keep the preference for later turns.
  if (phase === 'roll' && ['knights','cities-knights'].includes(game.scenario) && player.devCards?.includes('forecast')) return;
  if (phase === 'roll' && game.settings?.routes && game.settings.boardSetup && !player.devCardPlayedThisTurn &&
      player.devCards?.some((key,i) => key !== 'victory_point' && !player.devCardsBoughtThisTurn?.includes(i))) return;
  if (mode === 'local') {
    if (!state.onlineRole && ['hotseat', 'solo'].includes(state.gameMode)) return seat;
  } else if (
    (mode === 'join' || mode === 'host') &&
    state.gameMode === 'online' &&
    seat === clientId &&
    player.isConnected &&
    state.onlineRole === (mode === 'join' ? 'guest' : 'host') &&
    player.isHost === (mode === 'host')
  )
    return seat;
}

// Use the pinned UI only as a visibility guard. In particular, selecting a
// Knight leaves phase === 'roll' while the player chooses a robber target.
function rollButton(root) {
  if (document.hidden || root.dataset.ogRoll || !root.querySelector('.board-svg-root')) return;
  if (root.querySelector('.fixed.inset-0:not(.pointer-events-none), .fixed.inset-x-2, .robber-targets'))
    return;
  return root.querySelector('footer button.gold-btn.animate-soft-glow:enabled') ?? undefined;
}

export function watchAutoRoll(store, mode, clientId) {
  const root = document.getElementById('root');
  let revision = 0,
    submitted = 0,
    timer,
    button;
  const cancel = () => {
    clearTimeout(timer);
    button?.removeAttribute('data-auto-roll');
    button = undefined;
  };
  function refresh() {
    if (!revision || revision === submitted) return;
    const seat = rollSeat(store.getState(), mode, clientId);
    const next = seat ? rollButton(root) : undefined;
    if (next === button) return;
    cancel();
    if (!next) return;
    button = next;
    button.setAttribute('data-auto-roll', '');
    timer = setTimeout(() => {
      cancel();
      if (rollSeat(store.getState(), mode, clientId) !== seat || rollButton(root) !== next) return refresh();
      // Latch before dispatch. A guest keeps seeing the roll phase until
      // the host replies. Only TableLink may retry its saved request.
      submitted = revision;
      store.getState().dispatchAction(seat, { type: 'ROLL_DICE' });
    }, 1800);
  }
  const observer = new MutationObserver(refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pagehide', cancel);
  store.subscribe(refresh);
  return (value) => {
    if (revision === value) return;
    cancel();
    revision = value;
    observer.disconnect();
    if (revision) {
      observer.observe(root, { childList: true, subtree: true, attributeFilter: ['data-og-roll'] });
      refresh();
    }
  };
}
