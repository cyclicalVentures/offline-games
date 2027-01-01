// Adapted from Catan Web's src/store/gameStore.ts (MIT, Dillen Lim).
// The license is distributed in public/licenses/catan-web.txt. The store's
// synchronous subscription checkpoints a move before the room publishes it.
export function installActions(store, manager, reduce, nextSeat) {
  function execute(id, action, remote) {
    const current = store.getState();
    const {gameState, devCardDeckOrder, activeHumanPlayerId, localPlayerId} = current;
    const result = gameState ? reduce(action, id, gameState, devCardDeckOrder) :
      {valid: false, error: 'No active game.'};
    if (!result.valid) {
      if (!remote) store.setState({error: result.error});
      return {valid: false, error: result.error};
    }
    const shared = current.gameMode === 'hotseat';
    const next = shared ? nextSeat(result.newState) : localPlayerId;
    store.setState({
      gameState: result.newState,
      devCardDeckOrder: result.newDeck ?? devCardDeckOrder,
      activeHumanPlayerId: next,
      awaitingDevicePass: shared && (current.awaitingDevicePass || next !== activeHumanPlayerId),
      error: remote ? current.error : null,
    });
    manager?.broadcastGameState(result.newState);
    return {valid: true};
  }
  // HostRoomManager supplies the client bound to the incoming route.
  if (manager) manager.callbacks.onGuestAction = (id, action) => execute(id, action, true);
  store.setState({dispatchAction: (id, action) => execute(id, action, false)});
}

// The publisher has already filtered each player's hand. Remove the scenario
// secrets on both admission and subsequent updates before leaving the frame.
export function scenarioMessage(message, game, watch) {
  const {payload} = message;
  const field = payload?.type === 'JOIN_ACCEPTED' ? 'gameState' :
    payload?.type === 'GAME_STATE' ? 'state' : null;
  if (!field || !payload[field]) return message;
  const view = {...payload[field]};
  delete view.private;
  // Authorize inspection only on the already-filtered view for one seat.
  // A card grants access to one category of goods or cards at a time.
  delete view.inspection;
  if (view.scenario === 'fishing') view.players = view.players.map((p) =>
    view.status !== 'finished' && p.hiddenResourceCount == null ? p :
      {...p,fishCount:p.fishCount ?? p.fish.length,fish:[]});
  // The publisher unmasks every hand on completion. A scenario's final
  // screen needs only the VP adjustment and counts, including after rejoin.
  if (view.status === 'finished') {
    view.players = view.players.map((p) => ({
      ...p,
      hiddenResourceCount:p.hiddenResourceCount ?? (watch ? watch.count(p) : Object.values(p.resources).reduce((a,b) => a+b,0)),
      hiddenDevCardCount:p.hiddenDevCardCount ?? p.devCards.length,
      finalCardPoints:p.finalCardPoints ?? p.devCards.filter((key) => key === 'victory_point').length,
      resources:Object.fromEntries(Object.keys(p.resources).map((k) => [k,0])),
      devCards:[],devCardsBoughtThisTurn:[],devCardPlayedThisTurn:false,
    }));
    return {...message,payload:{...payload,[field]:view}};
  }
  const choice = game?.progressChoice;
  const viewers = view.players?.filter((p) => p.hiddenResourceCount == null);
  if (['dues','intel'].includes(choice?.kind) && viewers?.length === 1 && viewers[0].id === choice.id) {
    const rival = game.players.find((p) => p.id === choice.targetId);
    view.inspection = choice.kind === 'dues' ? {...rival.resources} : [...rival.devCards];
  }
  if (watch) view.players = view.players.map((p) => {
    if (p.hiddenResourceCount == null) return p;
    const owner = game.players.find((q) => q.id === p.id);
    return {...p, hiddenResourceCount: watch.count(owner)};
  });
  return {...message, payload: {...payload, [field]: view}};
}

function mapSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

// Apply new-table limits only at creation. Saved tables restore their own roster and deck.
export function canStartScenario(scenario,roster) {
  return roster.length>=(scenario.expedition ? 2 : 3) && roster.length<=(scenario.maxPlayers ?? 6) && !roster.some(p=>p.isBot);
}

// The starting stations omit White at three seats and Purple at five.
function fleetRoster(roster, colors) {
  const order = [0,1,3,2,4,6];
  return roster.map((person,i) => ({...person,color:colors[order[i]].hex}));
}

// Roll for the first seat without shuffling the players around the table.
// Keep the rolls in the public log and the generator in the host's save.
export function openingOrder(seats,die,log) {
  let contenders = seats;
  while (contenders.length > 1) {
    const totals = contenders.map((playerId) => {
      const total = die()+die();
      log.push({timestamp:Date.now(),playerId,text:'rolled '+total+' for first turn'});
      return total;
    });
    const high = Math.max(...totals);
    contenders = contenders.filter((_,i) => totals[i]===high);
  }
  const first = seats.indexOf(contenders[0]);
  return seats.slice(first).concat(seats.slice(0,first));
}

function scenarioStore(api, store, host, scenario, mode) {
  const local = mode === 'local', onlineHost = mode === 'host';
  const voyage = scenario.id === 'voyage' ? voyageRules() : null;
  api.voyage = voyage;
  const ocean = scenario.id === 'twin-isles' || !!scenario.routes || !!voyage;
  const cities = scenario.id === 'cities-knights';
  const watch = cities || ['watch','knights'].includes(scenario.id) ? watchRules(cities) : null;
  api.watch = watch;
  api.coast = scenario.id==='barbarian-attack' ? coastDefense() : null;
  api.shuffle = shuffled;
  api.cargo = scenario.id==='trade-wagons' ? cargoRules() : null;
  api.explorer = scenario.expedition ? explorerRules() : null;
  api.ocean = ocean;
  api.layout = api.explorer ? {
    standard:expeditionChart(scenario.expedition,false), extended:expeditionChart(scenario.expedition,true),
    alternate:scenario.expedition==='lairs' ? expeditionChart('lairs',false,true) : null,
  } : {'cities-knights':'cities',fishing:'fish','merchant-trains':'wagons','barbarian-attack':'attack','trade-wagons':'cargo'}[scenario.id] ?? scenario.routes;

  api.boardFor = (size,mixed,backs) => scenario.traderSetup ? traderSetup(scenario.id,size,backs) :
    !api.explorer ? api.layout : size>4 ? api.layout.extended :
    mixed && api.layout.alternate ? api.layout.alternate : api.layout.standard;

  function start(roster, seed, backs, mixed, boardSetup, choices) {
    if (!canStartScenario(scenario,roster)) return;
    const layout = api.boardFor(roster.length,mixed,backs);
    if (layout?.traders && !layout.ready) return;
    const expansionMode = roster.length > 4 ? '5-6' : 'base';
    const specs = api.specs(expansionMode);
    const players = roster.map((person, i) => ({
      ...api.player(person, i), isHost: local ? i === 0 : person.isHost, shipsBuilt: 0, route: 0, islands: [],
    }));
    const stream = { seed: mapSeed() };
    const opening = api.cargo?.opening(players,stream,draw);
    const chart = cities || scenario.routes && scenario.routes !== 'coast';
    const seats = players.map((p) => p.id);
    const log = opening?.log ?? [];
    const order = opening?.order ?? api.explorer?.turnOrder(players,stream,draw) ??
      (chart || layout?.traders ? openingOrder(seats,() => draw(stream,6)+1,log) : shuffled(stream,seats));
    let deck = watch || voyage || api.explorer || api.coast || api.cargo ? [] : shuffled(stream, Object.entries(specs.devCards).flatMap(([card, n]) => Array(n).fill(card)));
    const gameMode = local ? 'hotseat' : 'online';
    const lairs = api.explorer?.readLairs(layout,backs);
    if (api.explorer && !lairs) return;
    if (chart) {
      const options = boardOptions(api.layout, players.length);
      if (!options.length) return;
      if (!options.includes(boardSetup)) boardSetup = options[0];
    }
    const board = scenarioMap(players.length, seed, ocean, !!voyage, layout, boardSetup, choices);
    if (scenario.routes === 'world' && worldProblem(board,players.length>4)) return;
    const gameState = {
      pirate:null, ...board,
      scenario: scenario.id, private: stream, players, turnOrder: order, currentPlayerId: order[0],
      settings: { gameMode, expansionMode, victoryPoints: scenario.target, mapSeed: seed },
      status: 'initial_placement', initialPlacementRound: 1, initialPlacementIndex: 0, phase: 'initial_settlement',
      roomCode: local ? 'LOCAL' : host().lobby.roomCode, winnerId: null,
      bank: Object.fromEntries(goods.map((k) => [k, specs.bankPerResource])),
      devCardDeckCount: deck.length, freeRoadsRemaining: 0, longestRoadPlayerId: null, longestRoadLength: 0,
      largestArmyPlayerId: null, largestArmyCount: 0, lastDiceRoll: null, lastDistribution: null,
      pendingDiscarders: [], pendingTradeOffer: null, log,
      specialBuildPhaseActive: false, specialBuildOrder: [], specialBuildIndex: 0,
      newShips: [], movedShip: false, gold: [], startVertex: null,
    };
    if (scenario.routes) Object.assign(gameState.settings, {routes:scenario.routes, paired:players.length > 4});
    if (layout?.traders) gameState.settings.tradersEdition = 2025;
    api.explorer?.prepare(gameState,shuffled,{...layout,lairs});
    if (chart) gameState.settings.boardSetup = boardSetup;
    if (api.coast || api.cargo) {
      deck = (api.coast ?? api.cargo).prepare(gameState,shuffled);
      gameState.settings.paired = players.length>4;
    }
    if (scenario.id === 'rivers') {
      gameState.goldBuys = 0;
      for (const p of players) Object.assign(p,{coins:0,wealthPoints:-2,bridgesBuilt:0});
    }
    if (scenario.id === 'merchant-trains') gameState.wagons = players.length>4 ? 33 : 22;
    if (scenario.id === 'fishing') prepareFishing(gameState);
    if (scenario.routes === 'fleet') prepareFleet(gameState,deck);
    if (scenario.routes === 'wonders') for (const p of players) Object.assign(p,{islandValue:1,wonderLevel:0});
    if (scenario.routes === 'world') prepareWorld(gameState,shuffled);
    if (scenario.routes === 'fog') prepareFog(gameState);
    if (scenario.routes === 'tribe') prepareTribe(gameState,deck);
    if (scenario.routes === 'cloth') {
      gameState.clothSupply = 10;
      for (const p of players) p.fabric = 0;
    }
    // Only new games opt in. An older saved variant can still be partway
    // through the publisher's special building phase.
    if (cities || ['knights','harbors','friendly','merchant-trains','rivers'].includes(scenario.id)) gameState.settings.paired = players.length > 4;
    watch?.prepare(gameState, shuffled);
    voyage?.prepare(gameState, shuffled);
    const localPlayerId = local ? players[0].id : store.getState().localPlayerId;
    store.setState({
      gameState, gameMode, devCardDeckOrder: deck, isLobby: false, localPlayerId,
      activeHumanPlayerId: local ? order[0] : localPlayerId, awaitingDevicePass: false, error: null,
    });
    if (onlineHost) {
      host().setStatus('playing');
      host().broadcastGameState(gameState);
    }
  }

  function connect() {
    // A guest keeps the publisher's dispatchAction, which sends to the host
    // and never runs the reducer on a private view.
    if (mode === 'join') return;
    const reduce = (...args) => scenarioPlay(api, draw, ...args);
    installActions(store, onlineHost ? host() : null, reduce, actor);
  }
  return {
    start, connect,
    outgoing: (message) => scenarioMessage(message, store.getState().gameState, watch),
  };
}
