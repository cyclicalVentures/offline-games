// Expedition ships occupy sea lanes independently of roads, including
// shared edges. Only the host deals the two hidden regions.
export function explorerRules() {
  const resources = {forest:'wood',hill:'brick',field:'wheat',mountain:'ore',pasture:'wool'};
  const rates = () => Object.fromEntries(Object.values(resources).map((k) => [k,3]));
  const prices = {crew:{wool:1,ore:1},harbor:{ore:2,wool:2},launch:{wood:1,wool:1},settler:{wood:1,brick:1,wheat:1,wool:1}};
  const room = (load) => 2-load.reduce((n,k) => n+(k==='fish' || k==='settler' ? 2 : 1),0);
  const count = (values,key) => values.filter((k) => k===key).length;
  const seat = (g,id) => g.players.find((q) => q.id===id);
  const crewCount = (g,p) => g.hexes.reduce((n,h) => n+count(h.crew ?? [],p.id),0)+
    docks(g,p).reduce((n,v) => n+count(v.dock,'crew'),0)+fleet(g,p).reduce((n,s) => n+count(s.load,'crew'),0);
  const benefit = (g,p,key) => g.hexes.filter((h) => h.farm===key && h.crew.includes(p.id)).length;
  // Only the lead is determined by dice. The remaining seats keep their
  // clockwise order, including the third seat after the lead in paired play.
  function turnOrder(players,stream,random) {
    const ids = players.map((p) => p.id);
    let tied = ids;
    while (tied.length>1) {
      const totals = tied.map(() => random(stream,6)+random(stream,6)+2);
      const high = Math.max(...totals);
      tied = tied.filter((_,i) => totals[i]===high);
    }
    const first = ids.indexOf(tied[0]);
    return ids.slice(first).concat(ids.slice(0,first));
  }
  // The two component lists give token counts and show only one back.
  // Take the actual values as an unordered set, then shuffle privately.
  function readLairs(config,input) {
    if (!config.lairCount) return [];
    if (typeof input!=='string') return null;
    const values = input.trim().split(/[\s,]+/);
    if (values.length!==config.lairCount || !values.every((v) => /^(?:[2-689]|1[012])$/.test(v))) return null;
    return values.map(Number).sort((a,b) => a-b);
  }
  function prepare(g,shuffle,config) {
    const big = g.players.length>4;
    g.settings.paired = big;
    g.vessels = [];
    g.nextVessel = 0;
    g.goldBuys = g.goldSales = 0;
    g.private.zones = {};
    g.missions = {};
    for (const [key,points] of Object.entries(config.tracks)) {
      g.missions[key] = {points,leader:null};
    }
    if (g.missions.lairs) {
      g.private.tokens = shuffle(g.private,config.lairs);
      g.private.lairs = {};
      g.captures = [];
    }
    if (g.missions.fish) g.fishSupply = big ? 8 : 6;
    for (const region of ['parrot','goose']) {
      const north = region==='parrot';
      const tiles = ['hill','forest','pasture','field','mountain',north?'mountain':'field'];
      const discs = north ? [3,4,5,6,9,10] : [4,5,8,9,10,11];
      if (big) {
        tiles.push(...(north?['forest','field','mountain']:['hill','pasture','mountain']));
        discs.push(...(north?[2,5,9]:[3,4,10]));
      }
      const zone = config[region];
      const shoals = zone.shoals ? shuffle(g.private,zone.shoals).slice(0,zone.fish) : [];
      tiles.push(...Array(zone.sea).fill('sea'),...Array(zone.gold).fill('gold'),
        ...shoals.map((shoal) => ({shoal})),...(zone.farms ?? []).map((farm) => ({farm})));
      g.private.zones[region] = {tiles:shuffle(g.private,tiles),discs:shuffle(g.private,discs)};
    }
    for (const p of g.players) {
      p.coins = 2;
      p.marks = Object.fromEntries(Object.keys(g.missions).map((k) => [k,0]));
      p.missionPoints = 0;
    }
    // Legacy saves may have already paid for a town during placement.
    if (!g.starts) g.dealOnLaunch = true;
    if (g.starts) {
      g.starts.forEach(({town,harbor,road,ship,hand},i) => {
        const p = g.players[i];
        if (!p) {
          if (g.players.length===2) {
            obstacle(g,town,i,false);
            obstacle(g,harbor,i,true);
            Object.assign(g.edges[road],{neutral:i,blocked:true});
          }
          return;
        }
        for (const j of [town,harbor]) g.vertices[j].building = {playerId:p.id,type:'settlement'};
        g.vertices[harbor].dock = [];
        g.edges[road].road = {playerId:p.id};
        p.roadsBuilt = p.settlementsBuilt = p.citiesBuilt = 1;
        launch(g,p,g.edges[ship],true);
        for (const k of hand) {
          ++p.resources[k];
          --g.bank[k];
        }
      });
      delete g.starts;
      g.phase = 'roll';
      g.status = 'playing';
    }
  }
  // There is no player or producer behind a neutral marker. The same
  // exclusion radius applies both here and when landing from a ship.
  function obstacle(g,vertexId,color,harbor) {
    const v = g.vertices[vertexId];
    v.neutral = {color,harbor};
    v.blocked = true;
    for (const i of v.adjacentVertexIds) g.vertices[i].blocked = true;
  }
  function log(g,p,text) {
    g.log.push({playerId:p.id,timestamp:Date.now(),text});
  }
  function grant(g,p,h) {
    const key = resources[h.type];
    if (!key || !g.bank[key]) return false;
    ++p.resources[key];
    --g.bank[key];
    return true;
  }
  const fleet = (g,p) => g.vessels.filter((s) => s.playerId===p.id);
  const docks = (g,p) => g.vertices.filter((v) => v.dock && v.building.playerId===p.id);
  const unlocked = (h,id) => h.type!=='fog' && !(h.type==='gold' && !h.numberToken) &&
    (!h.farm || h.crew.includes(id));
  const coast = (g,v) => v.adjacentEdgeIds.some((i) => g.edges[i].sea.length);
  const fog = (g,e) => e.vertexIds.flatMap((i) => g.vertices[i].adjacentHexIds).find((i) => g.hexes[i].type==='fog');
  const adjacent = (g,s,v) => g.edges[s.at].vertexIds.includes(v.id);
  const touching = (g,s) => [...new Set(g.edges[s.at].vertexIds.flatMap((i) =>
    g.vertices[i].adjacentHexIds))].map((i) => g.hexes[i]);
  function launches(g,p,replace) {
    const ports = docks(g,p);
    return g.edges.filter((e) => e.sea.length && !e.fog?.length && fog(g,e)==null &&
      ports.some((v) => e.vertexIds.includes(v.id)) && !g.vessels.some((s) => s.at===e.id && s!==replace));
  }
  function launch(g,p,e,initial) {
    g.vessels.push({id:++g.nextVessel,playerId:p.id,at:e.id,load:initial?['settler']:[]});
    ++p.shipsBuilt;
    log(g,p,initial ? 'launched a settler' : 'built a ship');
  }
  // First place harbors clockwise, then towns in reverse. Each seat
  // gets a road beside its town and a loaded ship beside its harbor.
  function setup(g,p,a) {
    const seats = g.turnOrder.length;
    if (g.phase==='initial_settlement') {
      const v = g.vertices[a.vertexId];
      const first = g.initialPlacementRound===1;
      if (g.neutralPlacement) {
        obstacle(g,v.id,2+g.initialPlacementIndex,first);
        log(g,p,first ? 'placed a neutral harbor' : 'placed a neutral settlement');
      } else {
        v.building = {playerId:p.id,type:'settlement'};
        if (first) {
          ++p.citiesBuilt;
          v.dock = [];
          log(g,p,'founded a harbor');
        } else {
          ++p.settlementsBuilt;
          log(g,p,'founded a settlement');
          if (!g.dealOnLaunch) for (const i of v.adjacentHexIds) grant(g,p,g.hexes[i]);
        }
      }
      // In a duel repeat each pass for the two unused colors. Neither
      // neutral color gets a road or ship in the variable opening.
      g.initialPlacementIndex+=first ? 1 : -1;
      if (g.initialPlacementIndex===seats || g.initialPlacementIndex<0) {
        if (seats===2 && !g.neutralPlacement) {
          g.neutralPlacement = true;
          g.initialPlacementIndex = first ? 0 : seats-1;
        } else {
          delete g.neutralPlacement;
          g.initialPlacementIndex = first ? seats-1 : 0;
          if (first) g.initialPlacementRound = 2;
          else g.phase = 'initial_road';
        }
      }
    } else if (g.phase==='initial_road') {
      g.edges[a.edgeId].road = {playerId:p.id};
      ++p.roadsBuilt;
      g.phase = 'initial_ship';
      return true;
    } else if (g.phase==='initial_ship') {
      const e = launches(g,p).find((e) => e.id===a.edgeId);
      if (!e) return false;
      launch(g,p,e,true);
      if (++g.initialPlacementIndex===seats) {
        if (g.dealOnLaunch) {
          for (const v of g.vertices) if (v.building && !v.dock)
            for (const i of v.adjacentHexIds) grant(g,seat(g,v.building.playerId),g.hexes[i]);
          delete g.dealOnLaunch;
        }
        g.status = 'playing';
        g.initialPlacementIndex = 0;
        g.phase = 'roll';
      } else g.phase = 'initial_road';
    } else return false;
    g.currentPlayerId = g.turnOrder[g.initialPlacementIndex];
    if (g.phase==='initial_road') g.startVertex = g.vertices.find((v) =>
      v.building?.playerId===g.currentPlayerId && !v.dock).id;
    return true;
  }
  function harbors(g,p) {
    return p.citiesBuilt>=4 ? [] : g.vertices.filter((v) => v.building?.playerId===p.id && !v.dock && coast(g,v));
  }
  function stores(g,p,kind) {
    const ports = docks(g,p);
    const nearby = fleet(g,p).filter((s) => ports.some((v) => adjacent(g,s,v)));
    const all = [...ports.map((v) => ({vertexId:v.id,load:v.dock})),
      ...nearby.map((s) => ({ship:s.id,load:s.load}))];
    if (kind==='crew') {
      if (!Object.keys(g.missions).length || crewCount(g,p)>=9) return [];
    } else if (kind!=='settler' || [...ports.map((v) => v.dock),...fleet(g,p).map((s) => s.load)]
      .flat().filter((k) => k==='settler').length>=2) return [];
    const spots = all.filter(({load}) => room(load)>=(kind==='crew'?1:2));
    if (spots.length || all.some(({load}) => room(load)>0)) return spots.map(({load,...spot}) => spot);
    // Only a single piece may be returned. A pair of small pieces
    // cannot both be removed to make room for a settler.
    return all.filter(({load}) => kind==='crew' || load.length===1).flatMap(({load,...spot}) => [...new Set(load)].map((drop) => ({...spot,drop})));
  }
  function unload(g,load,item) {
    if (item==='fish') ++g.fishSupply;
    load.splice(load.indexOf(item),1);
  }
  function build(g,p,a) {
    if (a.kind==='sell') {
      const k = a.resource;
      if (!Object.values(resources).includes(k) || !p.resources[k] || g.goldSales>=benefit(g,p,'gold')) return false;
      --p.resources[k];
      ++g.bank[k];
      ++g.goldSales;
      ++p.coins;
      log(g,p,'sold a resource for gold');
      return true;
    }
    if (typeof a.kind!=='string' || !Object.hasOwn(prices,a.kind)) return false;
    const cost = prices[a.kind];
    if (Object.entries(cost).some(([k,n]) => p.resources[k]<n)) return false;
    if (a.kind==='harbor') {
      const v = harbors(g,p).find((v) => v.id===a.vertexId);
      if (!v) return false;
      v.dock = [];
      --p.settlementsBuilt;
      ++p.citiesBuilt;
      log(g,p,'upgraded a settlement to a harbor');
    } else if (a.kind==='launch') {
      const replace = fleet(g,p).find((s) => s.id===a.replace);
      if ((p.shipsBuilt===3)!==!!replace) return false;
      const e = launches(g,p,replace).find((e) => e.id===a.edgeId);
      if (!e) return false;
      if (replace) {
        if (replace.load.includes('fish')) ++g.fishSupply;
        g.vessels.splice(g.vessels.indexOf(replace),1);
        --p.shipsBuilt;
      }
      launch(g,p,e,false);
    } else {
      if (!stores(g,p,a.kind).some((t) => t.vertexId===a.vertexId && t.ship===a.ship && t.drop===a.drop)) return false;
      const load = a.ship ? fleet(g,p).find((s) => s.id===a.ship).load : g.vertices[a.vertexId].dock;
      if (a.drop) unload(g,load,a.drop);
      load.push(a.kind);
      log(g,p,'prepared a '+a.kind);
    }
    for (const [k,n] of Object.entries(cost)) {
      p.resources[k]-=n;
      g.bank[k]+=n;
    }
    return true;
  }
  function reveal(g,p,s,index) {
    const h = g.hexes[index], pile = g.private.zones[h.region];
    const tile = pile.tiles.pop();
    if (tile.shoal) Object.assign(h,{type:'sea',shoal:tile.shoal,fish:false});
    else if (tile.farm) Object.assign(h,{type:'spice',farm:tile.farm,sacks:g.players.length,crew:[],supplied:[]});
    else h.type = tile;
    const sea = h.type==='sea';
    for (const e of g.edges) if (e.fog?.includes(index)) {
      e.fog = e.fog.filter((i) => i!==index);
      (sea ? e.sea : e.land).push(index);
      if (!sea) for (const i of e.vertexIds) g.vertices[i].island = 0;
    }
    let label;
    if (!resources[h.type]) {
      if (!sea) h.island = 0;
      if (h.type==='gold') {
        g.private.lairs[index] = g.private.tokens.pop();
        h.crew = [];
      }
      p.coins+=2;
      label = (h.farm ? 'spice farm' : h.shoal ? 'shoal '+h.shoal : sea ? 'sea' : 'lair')+' · +2 gold';
    } else {
      h.island = 0;
      h.numberToken = pile.discs.pop();
      const paid = grant(g,p,h);
      if (!paid) p.coins+=2;
      label = h.type+' · '+h.numberToken+(paid ? ' · +1 '+resources[h.type] : ' · +2 gold');
    }
    s.stopped = true;
    s.mp = 0;
    g.discovery = {index,label};
    log(g,p,'found '+label);
  }
  // Search paths, allowing passage through full edges. Reaching fog is
  // terminal even when there would be points left to move farther.
  function moves(g,s) {
    const toll = g.pirate!=null && g.pirateOwner!==s.playerId && !s.paid;
    const key = (id,fee) => id*2+Number(fee);
    const queue = [{edgeId:s.at,mp:0,fee:false}], visited = new Set([key(s.at,false)]);
    const result = [];
    for (const step of queue) {
      const mp = step.mp+1;
      if (mp>s.mp) continue;
      const last = g.edges[step.edgeId];
      for (const v of last.vertexIds) for (const j of g.vertices[v].adjacentEdgeIds) {
        const e = g.edges[j];
        const fee = step.fee || (toll && (e.sea.includes(g.pirate) || last.sea.includes(g.pirate)));
        if (j===s.at || visited.has(key(j,fee)) || !e.sea.length || e.fog?.length ||
            (fee && !seat(g,s.playerId).coins)) continue;
        visited.add(key(j,fee));
        const option = {edgeId:j,mp,fee,index:fog(g,e)};
        if (option.index==null) queue.push(option);
        if (g.vessels.filter((t) => t.at===j).length<2) result.push(option);
      }
    }
    // A longer toll-free route remains an explicit choice. Never charge
    // when the same endpoint is reachable for free in as few steps.
    return result.filter((a) => !a.fee || !result.some((b) => b.edgeId===a.edgeId && !b.fee && b.mp<=a.mp));
  }
  function sites(g,p,s) {
    if (!s.load.includes('settler') || p.settlementsBuilt>=5) return [];
    return g.edges[s.at].vertexIds.map((i) => g.vertices[i]).filter((v) =>
      v.island!==null && !v.blocked && !v.building && !v.adjacentVertexIds.some((i) => g.vertices[i].building) &&
      v.adjacentHexIds.every((i) => unlocked(g.hexes[i],p.id)));
  }
  function exchanges(g,p,s) {
    const options = [];
    for (const v of docks(g,p).filter((v) => adjacent(g,s,v))) {
      // Enumerate the possible resulting manifests. Two slots allow a
      // two-for-one swap even with both ship and harbor completely full.
      const all = [...s.load,...v.dock].sort(), before = [...s.load].sort().join(',');
      const seen = new Set([before]);
      for (let mask=0;mask<2**all.length;mask++) {
        const ship = [], dock = [];
        all.forEach((k,i) => (mask & (1<<i) ? ship : dock).push(k));
        const manifest = ship.join(',');
        if (room(ship)<0 || room(dock)<0 || seen.has(manifest)) continue;
        seen.add(manifest);
        options.push({vertexId:v.id,manifest,ship,dock});
      }
    }
    return options;
  }
  function progress(g,p,key) {
    const m = g.missions[key];
    if (p.marks[key]>=m.points.length-1) return;
    const level = ++p.marks[key];
    p.missionPoints += m.points[level]-m.points[level-1];
    const prior = seat(g,m.leader);
    if (!prior || level>prior.marks[key]) {
      if (prior) --prior.missionPoints;
      m.leader = p.id;
      ++p.missionPoints;
    }
  }
  function resolve(g,p,random) {
    const first = g.turnOrder.indexOf(p.id);
    const order = g.turnOrder.slice(first).concat(g.turnOrder.slice(0,first));
    for (const i of g.captures ?? []) {
      const h = g.hexes[i];
      let contenders = order.filter((id) => h.crew.includes(id));
      for (const id of contenders) {
        const owner = seat(g,id);
        owner.coins+=2;
        progress(g,owner,'lairs');
        log(g,owner,'helped capture a lair · +2 gold');
      }
      while (contenders.length>1) {
        const scores = contenders.map((id) => {
          const die = random(g.private,6)+1, force = count(h.crew,id);
          log(g,seat(g,id),'rolled '+die+' with '+force+' crew');
          return {id,total:die+force,force};
        });
        const high = Math.max(...scores.map((x) => x.total));
        const leaders = scores.filter((x) => x.total===high);
        const force = Math.max(...leaders.map((x) => x.force));
        contenders = leaders.filter((x) => x.force===force).map((x) => x.id);
      }
      const hero = seat(g,contenders[0]);
      progress(g,hero,'lairs');
      h.crew.splice(h.crew.indexOf(hero.id),1);
      h.numberToken = g.private.lairs[i];
      delete g.private.lairs[i];
      log(g,hero,'won the battle · gold field '+h.numberToken);
    }
    if (g.captures) g.captures = [];
  }
  function raids(g) {
    return g.hexes.filter((h) => h.type==='sea' && h.id!==g.pirate && !h.council && !h.frameSea && !g.edges.some((e) =>
      e.sea.includes(h.id) && e.land.some((i) => !g.hexes[i].region)));
  }
  function victims(g,p,index) {
    return g.players.filter((q) => q!==p && fleet(g,q).some((s) => g.edges[s.at].sea.includes(index)));
  }
  function raid(g,p,a,random) {
    if (a.kind!=='pirate' || !raids(g).some((h) => h.id===a.hexId)) return false;
    const rivals = victims(g,p,a.hexId);
    const q = rivals.find((r) => r.id===a.targetId);
    if (rivals.length ? !q : a.targetId!=null) return false;
    const h = g.hexes[a.hexId];
    if (h.fish) {
      h.fish = false;
      ++g.fishSupply;
    }
    g.pirate = a.hexId;
    g.pirateOwner = p.id;
    log(g,p,'placed the pirate');
    if (q) {
      const cards = Object.values(resources).flatMap((k) => Array(q.resources[k]).fill(k));
      if (cards.length) {
        const k = cards[random(g.private,cards.length)];
        --q.resources[k];
        ++p.resources[k];
        log(g,p,'took a resource');
      } else if (q.coins && a.takeGold===true) {
        --q.coins;
        ++p.coins;
        log(g,p,'took 1 gold');
      }
    }
    g.phase = g.phase==='pirate_chase' ? 'movement' : 'action';
    return true;
  }
  function ready(g,p) {
    if (g.pirate==null || g.pirateOwner===p.id || g.chased) return [];
    return fleet(g,p).filter((s) => !s.moved && touching(g,s).includes(g.hexes[g.pirate]));
  }
  function missionActions(g,p,s) {
    const choices = [];
    for (const h of touching(g,s)) {
      const hexId = h.id;
      if (h.type==='gold') {
        if (!h.numberToken && h.crew.length<3 && s.load.includes('crew')) choices.push({kind:'landCrew',hexId});
        if (h.numberToken && room(s.load) && h.crew.includes(p.id)) choices.push({kind:'recover',hexId});
      }
      if (h.farm && !h.crew.includes(p.id) && s.load.includes('crew')) choices.push({kind:'ally',hexId});
      if (h.farm && h.crew.includes(p.id) && !h.supplied.includes(p.id) && h.sacks && room(s.load))
        choices.push({kind:'spice',hexId});
      if (h.fish && !s.load.length) choices.push({kind:'catch',hexId});
    }
    if (g.edges[s.at].vertexIds.some((i) => g.vertices[i].anchor)) {
      if (s.load.includes('fish')) choices.push({kind:'deliverFish'});
      if (s.load.includes('spice')) choices.push({kind:'deliverSpice'});
    }
    return choices;
  }
  function mission(g,p,s,a) {
    if (!missionActions(g,p,s).some((t) => t.kind===a.kind && t.hexId===a.hexId)) return false;
    const h = g.hexes[a.hexId];
    switch (a.kind) {
      case 'landCrew':
        unload(g,s.load,'crew');
        h.crew.push(p.id);
        if (h.crew.length===3) g.captures.push(h.id);
        log(g,p,'sent crew to a lair · '+h.crew.length+'/3');
        break;
      case 'recover':
        h.crew.splice(h.crew.indexOf(p.id),1);
        s.load.push('crew');
        log(g,p,'picked up a crew');
        break;
      case 'ally':
        unload(g,s.load,'crew');
        h.crew.push(p.id);
        if (h.farm==='swift') for (const t of fleet(g,p)) if (!t.stopped && !t.done) ++t.mp;
        log(g,p,'formed a spice alliance');
        break;
      case 'spice':
        s.load.push('spice');
        --h.sacks;
        h.supplied.push(p.id);
        log(g,p,'loaded spice');
        break;
      case 'catch':
        h.fish = false;
        s.load.push('fish');
        log(g,p,'loaded fish');
        break;
      case 'deliverFish':
        unload(g,s.load,'fish');
        progress(g,p,'fish');
        log(g,p,'delivered fish');
        break;
      case 'deliverSpice':
        unload(g,s.load,'spice');
        progress(g,p,'spice');
        log(g,p,'delivered spice');
        break;
    }
    return true;
  }
  function play(g,p,a,random) {
    if (g.phase==='move_robber' || g.phase==='pirate_chase') return raid(g,p,a,random);
    if (g.phase==='action') return build(g,p,a);
    if (g.phase!=='movement') return false;
    if (a.kind==='fishRoll' && g.missions.fish && !g.fishRoll) {
      g.fishRoll = random(g.private,6)+1;
      const h = g.hexes.find((h) => h.shoal===g.fishRoll);
      const appeared = h && !h.fish && h.id!==g.pirate && g.fishSupply>0;
      if (appeared) {
        --g.fishSupply;
        h.fish = true;
      }
      log(g,p,'rolled '+g.fishRoll+(appeared ? ' · fish appeared' : ' · no new fish'));
      return true;
    }
    if (a.kind==='chase') {
      const group = ready(g,p);
      if (!group.length) return false;
      g.chased = true;
      const dice = group.map(() => random(g.private,6)+1);
      const won = dice.some((n) => n===6 || benefit(g,p,n)>0);
      if (won) g.phase = 'pirate_chase';
      log(g,p,'rolled '+dice.join(', ')+(won ? ' · chased the pirate' : ' · pirate stayed'));
      return true;
    }
    const s = fleet(g,p).find((t) => t.id===a.ship && !t.done);
    if (!s) return false;
    const previous = g.vessels.find((t) => t.id===g.underway);
    if (previous && previous!==s) previous.done = true;
    g.underway = s.id;
    if (a.kind==='sail') {
      const path = moves(g,s).find((t) => t.edgeId===a.edgeId && t.fee===(a.fee===true));
      if (!path) return false;
      if (path.fee) {
        --p.coins;
        s.paid = true;
        log(g,p,'paid 1 gold tribute');
      }
      s.moved = true;
      s.mp-=path.mp;
      s.at = path.edgeId;
      if (path.index!=null) reveal(g,p,s,path.index);
      else log(g,p,'sailed '+path.mp+' steps');
    } else if (a.kind==='boost' && !s.boost && !s.stopped && p.resources.wool) {
      s.boost = true;
      s.mp+=2;
      --p.resources.wool;
      ++g.bank.wool;
      log(g,p,'spent wool for 2 more moves');
    } else if (a.kind==='transfer') {
      const swap = exchanges(g,p,s).find((t) => t.vertexId===a.vertexId && t.manifest===a.manifest);
      if (!swap) return false;
      s.load = swap.ship;
      g.vertices[swap.vertexId].dock = swap.dock;
      log(g,p,'transferred cargo at a harbor');
    } else if (a.kind==='settle') {
      const v = sites(g,p,s).find((v) => v.id===a.vertexId);
      if (!v) return false;
      v.building = {playerId:p.id,type:'settlement'};
      ++p.settlementsBuilt;
      --p.shipsBuilt;
      g.vessels.splice(g.vessels.indexOf(s),1);
      g.underway = null;
      log(g,p,'landed a settler');
    } else return mission(g,p,s,a);
    return true;
  }
  function begin(g,p) {
    g.phase = 'movement';
    g.underway = null;
    g.chased = false;
    g.fishRoll = null;
    const mp = 4+benefit(g,p,'swift');
    for (const s of fleet(g,p)) Object.assign(s,{mp,boost:false,done:false,stopped:false,moved:false,paid:false});
    log(g,p,'began sailing');
  }
  return {turnOrder,readLairs,prepare,prices,rates,setup,play,launches,harbors,stores,fleet,moves,sites,exchanges,begin,
    benefit,ready,raids,victims,missionActions,resolve,crewCount};
}
