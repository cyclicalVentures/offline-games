// Read-only checks on the same seat, graph, prices, deck and port rates used to
// validate moves. Never simulate a roll, consume a card or inspect another hand.
export function mayEnd(game, id, rules) {
  if (!id || game?.status !== 'playing' || game.phase !== 'action' || game.currentPlayerId !== id ||
      game.winnerId || game.pendingTradeOffer || game.pendingDiscarders?.length ||
      game.specialBuildPhaseActive || game.freeRoadsRemaining || game.gold?.length ||
      game.lastDiceRoll?.length !== 2 || !game.lastDiceRoll.every((d) => Number.isInteger(d) && d >= 1 && d <= 6))
    return false;
  const p = game.players.find((p) => p.id === id);
  if (!p || p.isBot || !p.isConnected || p.hiddenResourceCount != null || !Array.isArray(p.devCards)) return false;
  const pays = (cost) => rules.afford(cost, p);
  if (p.citiesBuilt < 4 && pays({ ore: 3, wheat: 2 }) &&
      game.vertices.some((v) => rules.city(v.id, game, id))) return false;
  if (game.devCardDeckCount > 0 && pays({ wool: 1, wheat: 1, ore: 1 })) return false;
  if (game.scenario) {
    // New modes must explicitly account for all their additional choices.
    if (!rules.scenarioIdle?.(game, p)) return false;
  } else {
    if (p.roadsBuilt < 15 && pays({ wood: 1, brick: 1 }) &&
        game.edges.some((e) => rules.road(e.id, game, id))) return false;
    if (p.settlementsBuilt < 5 && pays({ wood: 1, brick: 1, wool: 1, wheat: 1 }) &&
        game.vertices.some((v) => rules.settlement(v.id, game, id))) return false;
  }
  if (!p.devCardPlayedThisTurn) {
    for (const card of p.devCards) {
      if (card === 'victory_point' || rules.playable(p, card) < 0) continue;
      if (card === 'year_of_plenty' && Object.values(game.bank).reduce((n, x) => n + x, 0) < 2) continue;
      if (card === 'knight' && !game.scenario && !game.hexes.some((h) => rules.robber(h.id, game))) continue;
      // Includes Monopoly and Road Building even at the road piece limit.
      return false;
    }
  }
  const rates = rules.rates(id, game.vertices);
  return !Object.values(game.bank).some((n) => n > 0) ||
    !Object.entries(rates).some(([k, rate]) => p.resources[k] >= rate);
}

export function watchAutoEnd(store, mode, clientId, rules, turnSeat) {
  const root = document.getElementById('root');
  const keep = document.createElement('button');
  keep.className = 'og-keep-turn';
  keep.type = 'button';
  keep.hidden = true;
  document.body.append(keep);
  let revision = 0, submitted = 0, cancelled = 0, timer, board;
  function stop() {
    clearInterval(timer);
    timer = undefined;
    keep.hidden = true;
  }
  function cancel() {
    if (timer === undefined) return;
    cancelled = revision;
    stop();
  }
  function candidate() {
    if (!revision || revision === submitted || revision === cancelled || document.hidden ||
        root.dataset.ogRoll || board !== store.getState().gameState ||
        root.querySelector('.fixed:not(.pointer-events-none), .robber-targets, [role=dialog], [aria-expanded=true]') ||
        !root.querySelector('footer button:is([title="End Turn"],[data-end-turn]):enabled')?.getClientRects().length)
      return;
    const seat = turnSeat(store.getState(), mode, clientId, 'action');
    if (seat && mayEnd(board, seat, rules)) return seat;
  }
  function refresh() {
    const seat = candidate();
    if (!seat) return stop();
    if (timer !== undefined) return;
    const started = Date.now();
    let last = started;
    const label = (seconds) => { keep.textContent = 'Ending in ' + seconds + 's · Keep turn'; };
    label(5);
    keep.hidden = false;
    timer = setInterval(() => {
      const now = Date.now();
      // A stalled tab or sleeping device must never wake up and send a move.
      if (now < last || now - last > 1500 || candidate() !== seat) return cancel();
      last = now;
      const remaining = started + 5000 - now;
      if (remaining > 0) return label(Math.ceil(remaining / 1000));
      submitted = revision;
      stop();
      store.getState().dispatchAction(seat, { type: 'END_TURN', autoEnd: true });
    }, 250);
  }
  // A touch anywhere (including opening Trade), typing or keyboard navigation
  // keeps this revision. Closing a draft does not restart a cancelled countdown.
  for (const event of ['pointerdown', 'keydown', 'input', 'click'])
    document.addEventListener(event, cancel, true);
  const suspend = () => { revision = 0; stop(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
  window.addEventListener('pagehide', suspend);
  store.subscribe(refresh);
  const observer = new MutationObserver(refresh);
  return (value) => {
    if (value === revision && board === store.getState().gameState) return;
    stop();
    observer.disconnect();
    revision = value;
    board = store.getState().gameState;
    if (revision) {
      observer.observe(root, { childList: true, subtree: true, attributeFilter: ['data-og-roll', 'disabled'] });
      refresh();
    }
  };
}
