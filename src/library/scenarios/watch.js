// City Watch is a standalone defense scenario. Stationary knights, automatic
// selection of cities and six original progress effects keep handoffs short.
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
  function prepare(g) {
    g.fleet = 0;
    g.attacks = 0;
    g.event = null;
    g.private.piles = {};
    for (const h of g.hexes) h.hasRobber = false;
    for (const key of materials) {
      g.bank[key] = g.players.length > 4 ? 15 : 12;
      g.private.piles[key] = [];
    }
    for (const p of g.players) {
      p.defenses = p.metropolises = 0;
      p.levels = {};
      for (const key of materials) p.levels[key] = p.resources[key] = 0;
    }
  }
  function progress(g,p,key,random) {
    const pile = g.private.piles[key];
    if (!pile.length) {
      pile.push(...decks[key]);
      if (random(g.private,2)) pile.reverse();
    }
    p.devCards.push(pile.pop());
    log(g,p.id,'drew a progress card');
  }
  function attack(g,random) {
    g.fleet = 0;
    if (++g.attacks === 1) g.hexes.find((h) => h.type === 'desert').hasRobber = true;
    const defense = force(g), enemy = threat(g);
    if (defense >= enemy && enemy > 0) {
      const top = Math.max(...g.players.map((p) => strength(g,p)));
      const leaders = g.players.filter((p) => strength(g,p) === top);
      if (leaders.length === 1) {
        ++leaders[0].defenses;
        log(g,leaders[0].id,'led the defense (+1)');
      } else {
        for (const p of leaders) progress(g,p,materials[random(g.private,3)],random);
      }
    } else if (defense < enemy) {
      const exposed = g.players.filter((p) => readyCities(g,p).length);
      const low = Math.min(...exposed.map((p) => strength(g,p)));
      for (const p of exposed) {
        if (strength(g,p) !== low) continue;
        const city = readyCities(g,p)[0];
        city.building.type = 'settlement';
        delete city.wall;
        ++p.settlementsBuilt;
        --p.citiesBuilt;
        log(g,p.id,'lost a city to a raid');
      }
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
      for (const p of g.players)
        if (p.levels[key] && a <= p.levels[key]+1) progress(g,p,key,random);
    }
    log(g,g.currentPlayerId,g.event);
    if (a+b !== 7) return produce(g,a+b);
    g.pendingDiscarders = g.players.filter((p) => count(p) > 7 + 2*cities(g,p).filter((v) => v.wall).length)
      .map((p) => p.id);
    g.phase = g.pendingDiscarders.length ? 'discard' : g.attacks ? 'move_robber' : 'action';
  }
  const prices = {
    recruit: {wool:1,ore:1}, promote:{wool:1,ore:1}, activate:{wheat:1}, wall:{brick:2},
  };
  function sites(g,p,kind) {
    if (!Object.hasOwn(prices,kind) || !Object.entries(prices[kind]).every(([k,n]) => p.resources[k] >= n)) return [];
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
  function improve(g,p,key,apply) {
    if (!materials.includes(key)) return false;
    const level = p.levels[key]+1;
    if (!p.citiesBuilt || level > 5 || p.resources[key] < level) return false;
    const holder = g.vertices.find((v) => v.metro === key);
    const owner = holder && g.players.find((q) => q.id === holder.building.playerId);
    const gain = level >= 4 && (!owner || owner !== p && level > owner.levels[key]);
    const city = readyCities(g,p)[0];
    if (level >= 4 && !city && owner !== p) return false;
    if (apply) {
      give(g,p,key,-level);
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
  function play(g,p,action) {
    const { kind, key, resource, vertexId, cards } = action;
    if (typeof kind !== 'string') return false;
    if (kind === 'discard') {
      if (g.phase !== 'discard' || !cards || typeof cards !== 'object' || Array.isArray(cards)) return false;
      const entries = Object.entries(cards);
      if (entries.some(([k,n]) => !Object.hasOwn(g.bank,k) || !Number.isInteger(n) || n < 0 || n > p.resources[k]) ||
          entries.reduce((sum,[,n]) => sum+n, 0) !== Math.floor(count(p)/2)) return false;
      for (const [k,n] of entries) give(g,p,k,-n);
      g.pendingDiscarders.shift();
      if (!g.pendingDiscarders.length) g.phase = g.attacks ? 'move_robber' : 'action';
    } else if (g.phase !== 'action') return false;
    else if (kind === 'improve') return improve(g,p,key,true);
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
        for (const v of knights(g,p)) v.knight.active = true;
      }
      p.devCards.splice(p.devCards.indexOf(key),1);
    } else {
      const v = sites(g,p,kind).find((v) => v.id === vertexId);
      if (!v) return false;
      for (const [k,n] of Object.entries(prices[kind])) give(g,p,k,-n);
      if (kind === 'recruit') v.knight = { playerId:p.id, rank:1, active:false };
      if (kind === 'activate') v.knight.active = true;
      if (kind === 'promote') { ++v.knight.rank; v.knight.promoted = true; }
      if (kind === 'wall') v.wall = true;
    }
    log(g,p.id,kind === 'progress' ? 'played ' + effects[key][0] : kind);
    return true;
  }
  return { materials, tracks, effects, prepare, event, strength, force, threat, sites, improve, play, count };
}
