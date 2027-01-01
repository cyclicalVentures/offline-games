// A commodity travels in the public wagon. Keep the order of the three
// pickup stacks in the same host-only stream as the dice.
export function cargoRules() {
  const offers = {castle:['tools','sand'],glassworks:['glass','tools'],quarry:['marble','sand']};
  const destination = {tools:'quarry',sand:'glassworks',glass:'castle',marble:'castle'};
  const names = {knight:'Knight',road_building:'Road Building',swift:'Swift Journey',victory_point:'Victory Point'};
  // CN3089 p.22. Each price buys the indicated level. Null means no die roll.
  const levels = [null,
    {mp:4, die:null, gold:1},
    {mp:5, die:6, gold:2, price:{wood:1,wool:1,ore:1}},
    {mp:6, die:5, gold:3, price:{wood:1,wool:1,ore:1}},
    {mp:7, die:4, gold:4, price:{wood:2,wool:1,ore:1}},
    {mp:7, die:3, gold:5, price:{wood:2,wool:1,ore:1}},
  ];
  const upgrade = (p) => levels[p.wagon.level+1]?.price ?? null;
  // A checkpoint owns its graph and pending decisions. Only new tables get this marker.
  const legacy = (g) => g.settings.cargoEdition == null;
  function opening(players,stream,random) {
    // Only ties for first roll again. Keep everyone else in seating order.
    let tied = players;
    const log = [];
    while (tied.length>1) {
      const totals = tied.map((p) => {
        const total = random(stream,6)+random(stream,6)+2;
        log.push({playerId:p.id,timestamp:Date.now(),text:'opening roll · '+total});
        return total;
      });
      const high = Math.max(...totals);
      tied = tied.filter((_,i) => totals[i]===high);
    }
    const first = players.indexOf(tied[0]);
    return {order:[...players.slice(first),...players.slice(0,first)].map((p) => p.id),log};
  }
  function production(g,random) {
    if (legacy(g) && g.players.length<5) {
      const pair = random(g.private,34)+1;
      return [1+Math.floor(pair/6),1+pair%6];
    }
    for (;;) {
      const a = random(g.private,6)+1, b = random(g.private,6)+1;
      if (g.players.length>4 || (a+b!==2 && a+b!==12)) return [a,b];
      log(g,{id:g.currentPlayerId},'rerolled '+(a+b));
    }
  }
  function prepare(g,shuffle) {
    // CN3090 doesn't specify the extra card counts. Never synthesize an
    // extension deck. Resuming uses the stored deck without calling prepare.
    if (g.players.length>4) throw new RangeError('5–6 cargo setup pending card verification.');
    g.settings.cargoEdition = 2025;
    g.private.stacks = {};
    g.stock = {};
    for (const [key,items] of Object.entries(offers)) {
      const tokens = items.flatMap((item) => Array(6).fill(item));
      g.private.stacks[key] = shuffle(g.private,tokens);
      g.stock[key] = tokens.length;
    }
    g.goldBuys = 0;
    for (const p of g.players) Object.assign(p,{coins:5,deliveries:0,wagon:{at:null,level:1,load:null}});
    const deck = shuffle(g.private,Object.entries({knight:16,road_building:3,swift:3,victory_point:3})
      .flatMap(([key,n]) => Array(n).fill(key)));
    g.devCardDeckCount = deck.length;
    return deck;
  }
  function log(g,p,text) {
    g.log.push({playerId:p.id,timestamp:Date.now(),text});
  }
  function start(g,p) {
    g.trip = {left:levels[p.wagon.level].mp,boosted:!legacy(g) && !!g.trip?.boosted,tried:g.trip?.tried ?? []};
    g.phase = 'wagon_move';
  }
  function finish(g,p) {
    if (g.phase==='action') {
      start(g,p);
      return false;
    }
    if (g.extraJourney) {
      delete g.extraJourney;
      start(g,p);
      log(g,p,'started a second journey');
      return false;
    }
    delete g.trip;
    g.phase = 'action';
    return true;
  }
  function options(g,p) {
    if (g.phase!=='wagon_move' || p.id!==g.currentPlayerId) return [];
    const w = p.wagon, trip = g.trip, from = g.vertices[w.at];
    const budget = trip.left+(!trip.boosted && p.resources.wheat ? 2 : 0);
    const paths = [];
    for (const i of from.adjacentEdgeIds) {
      const e = g.edges[i];
      if (e.blocked) continue;
      const owner = e.road?.playerId;
      const toll = owner && owner!==p.id ? owner : null;
      const cost = owner ? 1 : 2, full = cost+(e.bandit ? 2 : 0);
      const canPay = !toll || p.coins>0;
      const canMove = canPay && budget>=full;
      // Driving off a neighbor and crossing its edge are separate choices (p.23).
      const drive = !!e.bandit && levels[w.level].die!==null && !trip.tried.includes(e.bandit) &&
        (!legacy(g) || (canPay && budget>=cost));
      if (canMove || drive) paths.push({edgeId:i,to:e.vertexIds.find((j) => j!==w.at),
        toll,drive,canMove,boost:full>trip.left,full});
    }
    return paths;
  }
  function pickup(g,p,plaza) {
    const stack = g.private.stacks[plaza];
    if (!p.wagon.load && stack.length) {
      p.wagon.load = stack.pop();
      --g.stock[plaza];
      log(g,p,'loaded '+p.wagon.load);
    }
    g.phase = 'wagon_stop';
  }
  function step(g,p,path) {
    if (!path?.canMove) return false;
    if (path.boost) {
      --p.resources.wheat;
      ++g.bank.wheat;
      g.trip.left+=2;
      g.trip.boosted = true;
    }
    if (path.toll) {
      --p.coins;
      ++g.players.find((q) => q.id===path.toll).coins;
    }
    g.trip.left-=path.full;
    p.wagon.at = path.to;
    const {plaza} = g.vertices[path.to];
    log(g,p,'moved '+path.full+' MP'+(path.toll ? ' · Paid 1 gold' : '')+(path.boost ? ' · Spent 1 wheat' : ''));
    if (plaza) {
      g.trip.left = 0;
      if (destination[p.wagon.load]===plaza) g.phase = 'wagon_deliver';
      else pickup(g,p,plaza);
    }
    return true;
  }
  function relocate(g,p,a,random) {
    const drive = g.phase==='wagon_divert';
    if (!drive && g.phase!=='move_robber' && g.phase!=='wagon_raid') return false;
    if (!Number.isInteger(a.from) || !Number.isInteger(a.edgeId) || (drive && a.from!==g.trip.drive)) return false;
    const old = g.edges[a.from], next = g.edges[a.edgeId];
    if (!old?.bandit || !next || next.bandit || next.blocked) return false;
    next.bandit = old.bandit;
    delete old.bandit;
    if (drive) {
      delete g.trip.drive;
      g.phase = 'wagon_move';
      if (legacy(g)) return step(g,p,options(g,p).find((o) => o.edgeId===old.id));
      log(g,p,'drove off a raider');
      return true;
    }
    const owner = g.players.find((q) => q.id===next.road?.playerId && q!==p);
    if (owner) {
      const cards = Object.entries(owner.resources).flatMap(([k,n]) => Array(n).fill(k));
      if (cards.length) {
        const k = cards[random(g.private,cards.length)];
        --owner.resources[k];
        ++p.resources[k];
      }
    }
    g.phase = g.returnTo ?? 'action';
    delete g.returnTo;
    log(g,p,'moved a raider');
    return true;
  }
  function playable(g,p,i) {
    const key = p.devCards[i];
    if (!Number.isInteger(i) || !key || key==='victory_point' || p.devCardPlayedThisTurn ||
      p.devCardsBoughtThisTurn.includes(i) || p.id!==g.currentPlayerId || g.pendingTradeOffer || g.freeRoadsRemaining)
      return false;
    return g.phase==='action' || g.phase==='roll' ||
      (legacy(g) && key==='swift' && ['wagon_move','wagon_stop'].includes(g.phase));
  }
  function use(g,p,i) {
    if (!playable(g,p,i)) return false;
    const [key] = p.devCards.splice(i,1);
    p.devCardsBoughtThisTurn = p.devCardsBoughtThisTurn.map((j) => j>i ? j-1 : j);
    p.devCardPlayedThisTurn = true;
    if (key==='swift') g.extraJourney = true;
    else if (key==='road_building') g.freeRoadsRemaining = 2;
    else if (key==='knight') {
      g.returnTo = g.phase;
      g.phase = 'wagon_raid';
      if (++p.knightsPlayed>=3 && p.knightsPlayed>g.largestArmyCount) {
        g.largestArmyCount = p.knightsPlayed;
        g.largestArmyPlayerId = p.id;
        for (const q of g.players) q.hasLargestArmy = p===q;
      }
    } else return false;
    log(g,p,'played '+names[key]);
    return true;
  }
  function play(g,p,a,random,hasWon) {
    const w = p.wagon;
    if (a.kind==='card') return use(g,p,a.index);
    if (a.kind==='raid') return relocate(g,p,a,random);
    if (a.kind==='upgrade') {
      const cost = upgrade(p);
      if (g.phase!=='action' || !cost || Object.entries(cost).some(([k,n]) => p.resources[k]<n)) return false;
      for (const [k,n] of Object.entries(cost)) {
        p.resources[k]-=n;
        g.bank[k]+=n;
      }
      log(g,p,'upgraded wagon · Level '+(++w.level));
      return true;
    }
    if (a.kind==='deliver') {
      const {plaza} = g.vertices[w.at];
      if (g.phase!=='wagon_deliver' || typeof a.accept!=='boolean' || !plaza || destination[w.load]!==plaza) return false;
      if (a.accept) {
        ++p.deliveries;
        const {gold} = levels[w.level];
        p.coins+=gold;
        log(g,p,'delivered '+w.load+' · +1 point · +'+gold+' gold');
        w.load = null;
        // A winning delivery ends the game before the next draw (CN3089 p.24).
        if (!legacy(g) && hasWon(g,p)) {
          g.phase = 'wagon_stop';
          return true;
        }
      }
      pickup(g,p,plaza);
      return true;
    }
    const path = options(g,p).find((o) => o.edgeId===a.edgeId);
    if (a.kind==='step') return step(g,p,path);
    if (a.kind!=='drive' || !path?.drive) return false;
    g.trip.tried.push(g.edges[a.edgeId].bandit);
    const roll = random(g.private,6)+1;
    g.trip.result = 'Rolled '+roll;
    if (roll>=levels[w.level].die) {
      g.trip.drive = a.edgeId;
      g.phase = 'wagon_divert';
    } else g.trip.result+=' · Raider stays';
    log(g,p,g.trip.result);
    return true;
  }
  return {opening,production,prepare,options,play,start,finish,playable,upgrade,levels,legacy,names,destination};
}
