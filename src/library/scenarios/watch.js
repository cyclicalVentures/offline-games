// City Watch and Knight Patrol share defense, industry and production.
// Only Knight Patrol allows active pieces to travel and displace rivals.
export function watchRules() {
  const materials = ['paper', 'cloth', 'coin'];
  const tracks = { paper: 'Science', cloth: 'Trade', coin: 'Politics' };
  const products = { wood: 'paper', wool: 'cloth', ore: 'coin' };
  const terrain = { forest: 'wood', hill: 'brick', field: 'wheat', mountain: 'ore', pasture: 'wool' };
  const effects = {
    orchard: ['Orchard', 'Take up to 2 wheat', 'wheat'],
    timber: ['Timber yard', 'Take up to 2 wood', 'wood'],
    kiln: ['Kiln', 'Take up to 2 brick', 'brick'],
    flocks: ['Flocks', 'Take up to 2 wool', 'wool'],
    iron: ['Ironworks', 'Take up to 2 ore', 'ore'],
    rally: ['Rally', 'Activate all your knights'],
  };
  const decks = { paper: ['orchard','timber'], cloth: ['kiln','flocks'], coin: ['iron','rally'] };
  // New games deal from a finite pile. A saved game without progressStock
  // continues with its original shuffled pairs, including its random stream.
  const science = {
    forecast: ['Set dice', 'Choose both numbers before rolling. The event stays random.', 2],
    hoist: ['Lift', 'Raise one track for one fewer commodity.', 2],
    stonework: ['Rampart', 'Add a free wall to a city.', 1],
    exchange: ['Swap numbers', 'Pick two discs. The robber stays put.', 2],
    harvest: ['Harvest', 'Take 2 wheat per field touching your buildings.', 2],
    clinic: ['Clinic', 'Build a city for 1 wheat and 2 ore.', 2],
    quarry: ['Quarry', 'Take 2 ore per mountain touching your buildings.', 2],
    paving: ['Pavers', 'Build up to two free roads.', 2],
    forge: ['Forge', 'Promote up to two knights for free.', 2],
    press: ['Press', 'Score a public point immediately.', 1],
  };
  const cardInfo = (key) => science[key] ?? effects[key];
  const log = (g, playerId, text) => g.log.push({ timestamp:Date.now(), playerId, text });
  const count = (p) => Object.values(p.resources).reduce((a,b) => a+b, 0);
  const knights = (g,p) => g.vertices.filter((v) => v.knight?.playerId === p.id);
  const strength = (g,p) => knights(g,p).reduce((n,v) => n + (v.knight.active ? v.knight.rank : 0), 0);
  const cities = (g,p) => g.vertices.filter((v) => v.building?.playerId === p.id && v.building.type === 'city');
  const readyCities = (g,p) => cities(g,p).filter((v) => !v.metro);
  const force = (g) => g.players.reduce((n,p) => n + strength(g,p), 0);
  const threat = (g) => g.players.reduce((n,p) => n + p.citiesBuilt, 0);
  function give(g,p,key,n) {
    p.resources[key] += n;
    g.bank[key] -= n;
  }
  function pricesForTrade(g,p,harborRates) {
    const rates = harborRates(p.id,g.vertices);
    const port = g.vertices.some((v) => v.building?.playerId === p.id && v.harbor?.type === 'generic');
    const price = p.levels.cloth >= 3 ? 2 : port ? 3 : 4;
    for (const key of materials) rates[key] = price;
    return rates;
  }
  function terms(g,p,{offer,request},rates) {
    const valid = (bundle) => bundle && typeof bundle === 'object' && !Array.isArray(bundle) &&
      Object.keys(bundle).length > 0 && Object.entries(bundle).every(([k,n]) =>
        Object.hasOwn(g.bank,k) && Number.isSafeInteger(n) && n > 0);
    if (g.phase !== 'action' || g.currentPlayerId !== p.id || g.pendingTradeOffer ||
        !valid(offer) || !valid(request) ||
        Object.entries(offer).some(([k,n]) => n > p.resources[k] || Object.hasOwn(request,k))) return {};
    const bank = Object.entries(offer).every(([k,n]) => n % rates[k] === 0) &&
      Object.entries(request).every(([k,n]) => n <= g.bank[k]) &&
      Object.entries(offer).reduce((sum,[k,n]) => sum + n / rates[k],0) ===
        Object.values(request).reduce((sum,n) => sum+n,0);
    return {bank,players:!g.settings.maritimeOnly && g.pairLead == null};
  }
  function trade(g,p,action,harborRates) {
    const {offer,request} = action;
    const allowed = terms(g,p,action,pricesForTrade(g,p,harborRates));
    if (action.type === 'BANK_TRADE' && allowed.bank) {
      for (const [k,n] of Object.entries(offer)) give(g,p,k,-n);
      for (const [k,n] of Object.entries(request)) give(g,p,k,n);
      log(g,p.id,'traded with the bank');
    } else if (action.type === 'OFFER_TRADE' && allowed.players) {
      // Use the room's normal offer shape, so settlement and cancellation
      // run through the publisher's existing player and offer ID checks.
      g.tradeNumber = (g.tradeNumber ?? 0)+1;
      g.pendingTradeOffer = {id:'market_'+g.tradeNumber,fromPlayerId:p.id,offer:{...offer},
        request:{...request},rejectedByPlayerIds:[]};
      log(g,p.id,'proposed a trade');
    } else return false;
    return true;
  }
  function prepare(g,shuffle) {
    g.fleet = 0;
    g.attacks = 0;
    g.event = null;
    g.private.piles = {};
    for (const h of g.hexes) h.hasRobber = false;
    for (const key of materials) {
      g.bank[key] = g.players.length > 4 ? (g.scenario === 'knights' ? 18 : 15) : 12;
      g.private.piles[key] = [];
    }
    if (g.scenario === 'knights') {
      const cards = Object.entries(science).flatMap(([key,entry]) => Array(entry[2]).fill(key));
      g.private.piles.paper = shuffle(g.private,cards);
      g.progressStock = {paper:cards.length};
    }
    for (const p of g.players) {
      p.defenses = p.metropolises = 0;
      p.levels = {};
      for (const key of materials) p.levels[key] = p.resources[key] = 0;
    }
  }
  // Index choices keep card identities out of the public queue and log.
  // The array's final element is the top card.
  function putBack(g,p,index) {
    const key = p.devCards[index];
    const track = Object.hasOwn(science,key) ? 'paper' : materials.find((k) => decks[k].includes(key));
    if (g.scenario === 'knights') {
      const pile = g.private.piles[track];
      pile.unshift(key);
      if (g.progressStock?.[track] != null) g.progressStock[track] = pile.length;
    }
    p.devCards.splice(index,1);
  }
  function trim(g,p,indices) {
    if (!Array.isArray(indices) || p.devCards.length <= 4 || indices.length !== p.devCards.length-4 ||
        new Set(indices).size !== indices.length ||
        indices.some((i) => !Number.isInteger(i) || i < 0 || i >= p.devCards.length)) return false;
    for (const i of [...indices].sort((a,b) => b-a)) putBack(g,p,i);
    log(g,p.id,'returned progress cards');
    return true;
  }
  function clockwise(g) {
    const offset = g.turnOrder.indexOf(g.currentPlayerId);
    return [...g.turnOrder.slice(offset), ...g.turnOrder.slice(0,offset)];
  }
  function progress(g,p,key,random) {
    const pile = g.private.piles[key];
    if (!pile.length) {
      if (g.progressStock?.[key] != null) return;
      pile.push(...decks[key]);
      if (random(g.private,2)) pile.reverse();
    }
    const card = pile.pop();
    if (g.progressStock?.[key] != null) g.progressStock[key] = pile.length;
    if (card === 'press') {
      p.progressPoints = (p.progressPoints ?? 0) + 1;
      log(g,p.id,'built a press (+1)');
      return;
    }
    p.devCards.push(card);
    log(g,p.id,'drew a progress card');
  }
  function pillage(g,p,city) {
    city.building.type = 'settlement';
    delete city.wall;
    ++p.settlementsBuilt;
    --p.citiesBuilt;
    log(g,p.id,'lost a city to a raid');
  }
  function attack(g,random) {
    const choices = [];
    g.fleet = 0;
    if (++g.attacks === 1) g.hexes.find((h) => h.type === 'desert').hasRobber = true;
    const defense = force(g), enemy = threat(g);
    if (defense >= enemy && (enemy > 0 || (g.scenario === 'knights' && defense > 0))) {
      const top = Math.max(...g.players.map((p) => strength(g,p)));
      const leaders = g.players.filter((p) => strength(g,p) === top);
      if (leaders.length === 1) {
        ++leaders[0].defenses;
        log(g,leaders[0].id,'led the defense (+1)');
      } else if (g.scenario === 'knights') {
        for (const p of leaders) choices.push({id:p.id,kind:'reward'});
      } else {
        for (const p of leaders) progress(g,p,materials[random(g.private,3)],random);
      }
    } else if (defense < enemy) {
      const exposed = g.players.filter((p) => readyCities(g,p).length);
      const low = Math.min(...exposed.map((p) => strength(g,p)));
      for (const p of exposed) {
        if (strength(g,p) !== low) continue;
        const sites = readyCities(g,p);
        if (g.scenario === 'knights' && sites.length > 1) choices.push({id:p.id,kind:'pillage'});
        else pillage(g,p,sites[0]);
      }
    }
    if (choices.length) {
      const order = clockwise(g);
      g.raidChoices = choices.sort((a,b) => order.indexOf(a.id) - order.indexOf(b.id));
    }
    for (const v of g.vertices) if (v.knight) v.knight.active = false;
    return (defense >= enemy ? 'Held' : 'Raided') + ' · ' + defense + ' vs ' + enemy;
  }
  function produce(g,sum) {
    const demands = [];
    for (const v of g.vertices) {
      if (!v.building) continue;
      for (const i of v.adjacentHexIds) {
        const tile = g.hexes[i];
        if (tile.numberToken !== sum || tile.hasRobber) continue;
        const resource = terrain[tile.type];
        const add = (key) => demands.push({playerId:v.building.playerId, resource:key, amount:1, hexId:i});
        add(resource);
        if (v.building.type === 'city') add(products[resource] ?? resource);
      }
    }
    const gains = [];
    for (const key of Object.keys(g.bank)) {
      const requests = demands.filter((item) => item.resource === key);
      if (requests.length > g.bank[key] && new Set(requests.map((r) => r.playerId)).size > 1) continue;
      for (const item of requests) {
        if (!g.bank[key]) break;
        give(g,g.players.find((p) => p.id === item.playerId),key,1);
        gains.push(item);
      }
    }
    g.lastDistribution = gains.length ? {id:String(Date.now()), resources:gains} : null;
    // Science III guarantees a choice on a blank production roll.
    const start = g.turnOrder.indexOf(g.currentPlayerId);
    for (let i=0; i<g.players.length; i++) {
      const id = g.turnOrder[(start+i) % g.turnOrder.length];
      if (g.players.find((p) => p.id === id).levels.paper >= 3 && !gains.some((r) => r.playerId === id))
        g.gold.push(id);
    }
    if (!Object.values(terrain).some((key) => g.bank[key])) g.gold = [];
    g.phase = g.gold.length ? 'gold' : 'action';
  }
  function event(g,a,b,random) {
    const face = random(g.private,6);
    if (face < 3) {
      g.event = ++g.fleet === 7 ? attack(g,random) : 'Fleet advances';
    } else {
      const key = materials[face-3];
      g.event = tracks[key] + ' · ' + a;
      const recipients = g.scenario === 'knights' ? clockwise(g).map((id) => g.players.find((p) => p.id === id)) : g.players;
      for (const p of recipients) {
        if (!p.levels[key] || a > p.levels[key]+1) continue;
        progress(g,p,key,random);
        if (g.scenario === 'knights' && p.id !== g.currentPlayerId && p.devCards.length > 4)
          (g.raidChoices ??= []).push({id:p.id,kind:'return_progress'});
      }
    }
    log(g,g.currentPlayerId,g.event);
    if (g.raidChoices) {
      g.phase = 'raid_choice';
      return;
    }
    afterEvent(g,a+b);
  }
  function afterEvent(g,sum) {
    if (sum !== 7) return produce(g,sum);
    g.pendingDiscarders = g.players.filter((p) => count(p) > 7 + 2*cities(g,p).filter((v) => v.wall).length)
      .map((p) => p.id);
    g.phase = g.pendingDiscarders.length ? 'discard' : g.attacks ? 'move_robber' : 'action';
  }
  // The triggering roll stays on the board. Resolve all losses/rewards
  // before counting production and wall protection for that same roll.
  function resolveRaid(g,p,{kind,key,vertexId,indices},random) {
    const next = g.raidChoices?.[0];
    if (next?.id !== p.id || kind !== next.kind) return false;
    if (kind === 'reward') {
      if (!materials.includes(key) || g.progressStock?.[key] === 0) return false;
      progress(g,p,key,random);
      if (p.id !== g.currentPlayerId && p.devCards.length > 4) {
        next.kind = 'return_progress';
        return true;
      }
    } else if (kind === 'return_progress') {
      if (!trim(g,p,indices)) return false;
    } else if (kind === 'pillage') {
      const city = readyCities(g,p).find((v) => v.id === vertexId);
      if (!city) return false;
      pillage(g,p,city);
    } else return false;
    g.raidChoices.shift();
    if (!g.raidChoices.length) {
      delete g.raidChoices;
      afterEvent(g,g.lastDiceRoll[0]+g.lastDiceRoll[1]);
    }
    return true;
  }
  // Follow only this player's continuous roads. You can pass friendly pieces.
  // A foreign piece ends a path, even when its knight is inactive.
  function destinations(g, origin, knight, retreat = false) {
    const seen = new Set([origin]), available = [];
    for (const id of seen) for (const edgeId of g.vertices[id].adjacentEdgeIds) {
      const edge = g.edges[edgeId];
      if (edge.road?.playerId !== knight.playerId) continue;
      const next = edge.vertexIds.find((i) => i !== id);
      if (seen.has(next)) continue;
      const site = g.vertices[next];
      const piece = site.knight ?? site.building;
      if (piece && piece.playerId !== knight.playerId) {
        if (!retreat && site.knight?.rank < knight.rank && !available.includes(site)) available.push(site);
        continue;
      }
      seen.add(next);
      if (!piece) available.push(site);
    }
    return available;
  }
  function targets(g,p,kind,from) {
    if (g.scenario !== 'knights') return [];
    if (kind === 'retreat') {
      const held = g.retreat;
      return g.phase === 'retreat' && held?.knight.playerId === p.id ?
        destinations(g,held.from,held.knight,true) : [];
    }
    if (g.phase !== 'action' || g.currentPlayerId !== p.id) return [];
    const ready = knights(g,p).filter((v) => v.knight.active && !v.knight.activated);
    if (kind === 'chase')
      return ready.filter((v) => v.adjacentHexIds.some((i) => g.hexes[i].hasRobber));
    if (kind !== 'march') return [];
    if (from == null) return ready.filter((v) => destinations(g,v.id,v.knight).length);
    const start = ready.find((v) => v.id === from);
    return start ? destinations(g,from,start.knight) : [];
  }
  function maneuver(g,p,{kind,from,vertexId}) {
    if (kind === 'march' && !Number.isInteger(from)) return false;
    const to = targets(g,p,kind,from).find((v) => v.id === vertexId);
    if (!to) return false;
    if (kind === 'retreat') {
      to.knight = g.retreat.knight;
      delete g.retreat;
      g.phase = 'action';
      log(g,p.id,'relocated a displaced knight');
    } else if (kind === 'chase') {
      to.knight.active = false;
      g.phase = 'move_robber';
      log(g,p.id,'drove the robber away');
    } else {
      const displaced = to.knight;
      to.knight = g.vertices[from].knight;
      delete g.vertices[from].knight;
      to.knight.active = false;
      log(g,p.id,displaced ? 'displaced a knight' : 'moved a knight');
      if (displaced) {
        if (destinations(g,to.id,displaced,true).length) {
          g.retreat = {from:to.id,knight:displaced};
          g.phase = 'retreat';
        } else log(g,displaced.playerId,'returned a stranded knight to supply');
      }
    }
    return true;
  }
  function activate(g,k) {
    if (k.active) return;
    k.active = true;
    if (g.scenario === 'knights') k.activated = true;
  }
  const prices = {
    recruit: {wool:1,ore:1}, promote:{wool:1,ore:1}, activate:{wheat:1}, wall:{brick:2},
  };
  function sites(g,p,kind,free = false) {
    if (!Object.hasOwn(prices,kind) || (!free && !Object.entries(prices[kind]).every(([k,n]) => p.resources[k] >= n))) return [];
    const troops = knights(g,p);
    const room = (rank) => troops.filter((v) => v.knight.rank === rank).length < 2;
    if (kind === 'activate') return troops.filter((v) => !v.knight.active);
    if (kind === 'promote') return troops.filter(({knight:k}) =>
      !k.promoted && k.rank < (p.levels.coin >= 3 ? 3 : 2) && room(k.rank + 1));
    if (kind === 'wall') {
      const owned = cities(g,p);
      return owned.filter((v) => v.wall).length < 3 ? owned.filter((v) => !v.wall) : [];
    }
    return room(1) ? g.vertices.filter((v) => !v.building && !v.knight &&
      v.adjacentEdgeIds.some((i) => g.edges[i].road?.playerId === p.id)) : [];
  }
  function metroClaim(g,p,key) {
    const level = p.levels[key]+1;
    const holder = g.vertices.find((v) => v.metro === key);
    const owner = holder && g.players.find((q) => q.id === holder.building.playerId);
    const gain = level >= 4 && (!owner || owner !== p && level > owner.levels[key]);
    return {level,holder,owner,gain,sites:readyCities(g,p)};
  }
  function improve(g,p,key,apply,vertexId,discount = 0) {
    if (!materials.includes(key)) return false;
    const {level,holder,owner,gain,sites} = metroClaim(g,p,key);
    if (!p.citiesBuilt || level > 5 || p.resources[key] < level-discount) return false;
    if (level >= 4 && !sites.length && owner !== p) return false;
    if (apply) {
      const choose = g.scenario === 'knights' && gain && (sites.length > 1 || vertexId != null);
      const city = choose ? sites.find((v) => v.id === vertexId) : sites[0];
      if (gain && !city) return false;
      give(g,p,key,discount-level);
      p.levels[key] = level;
      if (gain) {
        if (holder) {
          delete holder.metro;
          --owner.metropolises;
        }
        city.metro = key;
        ++p.metropolises;
        log(g,p.id,'claimed a metropolis (+2)');
      }
      log(g,p.id,'improved ' + tracks[key] + ' to ' + level);
    }
    return true;
  }
  // Both the board and the host preview the second promotion after the
  // first one has returned its lower rank to supply. Commit both together.
  function scienceTargets(g,p,key,first) {
    if (key === 'hoist') return materials.filter((k) => improve(g,p,k,false,null,1));
    if (key === 'stonework') return sites(g,p,'wall',true);
    if (key === 'clinic') return p.citiesBuilt < 4 && p.resources.wheat >= 1 && p.resources.ore >= 2 ?
      g.vertices.filter((v) => v.building?.playerId === p.id && v.building.type === 'settlement') : [];
    if (key === 'exchange') return g.hexes.filter((h) => h.id !== first && [3,4,5,9,10,11].includes(h.numberToken));
    if (key === 'forge') {
      const available = sites(g,p,'promote',true);
      if (first == null) return available;
      const v = available.find((v) => v.id === first);
      if (!v) return [];
      const vertices = [...g.vertices];
      vertices[first] = {...v,knight:{...v.knight,rank:v.knight.rank+1,promoted:true}};
      return sites({...g,vertices},p,'promote',true);
    }
    return [];
  }
  function yieldAmount(g,p,resource) {
    const tiles = new Set(g.vertices.filter((v) => v.building?.playerId === p.id).flatMap((v) => v.adjacentHexIds));
    const matches = [...tiles].filter((i) => terrain[g.hexes[i].type] === resource);
    return Math.min(2*matches.length,g.bank[resource]);
  }
  function useScience(g,p,{key,dice,track,vertexId,first,second}) {
    if (g.scenario !== 'knights' || !g.progressStock || g.currentPlayerId !== p.id) return false;
    if (key === 'forecast') return g.phase === 'roll' && Array.isArray(dice) && dice.length === 2 &&
      [dice[0],dice[1]].every((n) => Number.isInteger(n) && n >= 1 && n <= 6);
    if (g.phase !== 'action') return false;
    if (key === 'hoist') return improve(g,p,track,true,vertexId,1);
    if (key === 'harvest' || key === 'quarry') {
      const resource = key === 'harvest' ? 'wheat' : 'ore';
      give(g,p,resource,yieldAmount(g,p,resource));
    } else if (key === 'paving') {
      g.freeRoadsRemaining = Math.min(2,15-p.roadsBuilt);
    } else if (key === 'stonework' || key === 'clinic') {
      const v = scienceTargets(g,p,key).find((v) => v.id === vertexId);
      if (!v) return false;
      if (key === 'stonework') v.wall = true;
      else {
        give(g,p,'wheat',-1);
        give(g,p,'ore',-2);
        v.building.type = 'city';
        --p.settlementsBuilt;
        ++p.citiesBuilt;
      }
    } else if (key === 'forge' || key === 'exchange') {
      const a = scienceTargets(g,p,key).find((v) => v.id === first);
      if (!a) return false;
      const b = scienceTargets(g,p,key,first).find((v) => v.id === second);
      if (key === 'exchange') {
        if (!b) return false;
        [a.numberToken,b.numberToken] = [b.numberToken,a.numberToken];
      } else {
        if (second != null && !b) return false;
        for (const v of b ? [a,b] : [a]) {
          ++v.knight.rank;
          v.knight.promoted = true;
        }
      }
    } else return false;
    return true;
  }
  function play(g,p,action,random) {
    const { kind, key, resource, vertexId, cards } = action;
    if (typeof kind !== 'string') return false;
    if (g.phase === 'raid_choice') return resolveRaid(g,p,action,random);
    if (['retreat','march','chase'].includes(kind)) return maneuver(g,p,action);
    if (kind === 'progress' && typeof key === 'string' && Object.hasOwn(science,key)) {
      const i = p.devCards.indexOf(key);
      if (i === -1 || !useScience(g,p,action)) return false;
      putBack(g,p,i);
      log(g,p.id,'played ' + science[key][0]);
      return true;
    }
    if (kind === 'discard') {
      if (g.phase !== 'discard' || !cards || typeof cards !== 'object' || Array.isArray(cards)) return false;
      const entries = Object.entries(cards);
      if (entries.some(([k,n]) => !Object.hasOwn(g.bank,k) || !Number.isInteger(n) || n < 0 || n > p.resources[k]) ||
          entries.reduce((sum,[,n]) => sum+n, 0) !== Math.floor(count(p)/2)) return false;
      for (const [k,n] of entries) give(g,p,k,-n);
      g.pendingDiscarders.shift();
      if (!g.pendingDiscarders.length) g.phase = g.attacks ? 'move_robber' : 'action';
    } else if (g.phase !== 'action') return false;
    else if (kind === 'improve') return improve(g,p,key,true,vertexId);
    else if (kind === 'market') {
      if (!materials.includes(key) || !Object.hasOwn(g.bank,resource) || key === resource || !g.bank[resource]) return false;
      const cost = p.levels.cloth >= 3 ? 2 : 4;
      if (p.resources[key] < cost) return false;
      give(g,p,key,-cost);
      give(g,p,resource,1);
    } else if (kind === 'progress') {
      if (!p.devCards.includes(key) || !Object.hasOwn(effects,key)) return false;
      const gain = effects[key][2];
      if (gain) {
        if (!g.bank[gain]) return false;
        give(g,p,gain,Math.min(2,g.bank[gain]));
      } else {
        if (!knights(g,p).some((v) => !v.knight.active)) return false;
        for (const v of knights(g,p)) activate(g,v.knight);
      }
      putBack(g,p,p.devCards.indexOf(key));
    } else {
      const v = sites(g,p,kind).find((v) => v.id === vertexId);
      if (!v) return false;
      for (const [k,n] of Object.entries(prices[kind])) give(g,p,k,-n);
      if (kind === 'recruit') v.knight = { playerId:p.id, rank:1, active:false };
      if (kind === 'activate') activate(g,v.knight);
      if (kind === 'promote') { ++v.knight.rank; v.knight.promoted = true; }
      if (kind === 'wall') v.wall = true;
    }
    log(g,p.id,kind === 'progress' ? 'played ' + effects[key][0] : kind);
    return true;
  }
  return { materials, tracks, effects, cardInfo, scienceTargets, yieldAmount, trim, trade, pricesForTrade,
    terms, prepare, event, strength, force, threat, sites, targets, readyCities, metroClaim, improve, play, count };
}
