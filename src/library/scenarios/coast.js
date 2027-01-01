// Coastal knights occupy edges independently of roads. They never enter
// either the road traversal or the Cities & Knights intersection rules.
export function coastDefense() {
  const supply = {castle:14,deploy:4,capture:4,divert:4};
  const names = {castle:'Castle guard',deploy:'Field guard',capture:'Capture',divert:'Diversion'};
  const shore = (g) => g.hexes.filter((h) => h.coastOrder).sort((a,b) => a.coastOrder-b.coastOrder);
  const guards = (g,id) => g.edges.filter((e) => e.guard===id);
  const die = (g,random) => 1+random(g.private,6);
  const player = (g,id) => g.players.find((p) => p.id===id);
  function report(g,text) {
    g.coastReport = text;
    g.log.push({playerId:g.currentPlayerId,timestamp:Date.now(),text});
  }
  function prepare(g,shuffle) {
    g.reserve = (g.players.length>4 ? 48 : 36)-2;
    g.goldBuys = 0;
    g.private.spent = [];
    for (const p of g.players) Object.assign(p,{coins:0,prisoners:0,occupiedPoints:0});
    const deck = shuffle(g.private,Object.entries(supply).flatMap(([k,n]) => Array(n).fill(k)));
    g.devCardDeckCount = deck.length;
    return deck;
  }
  function occupation(g) {
    for (const p of g.players) p.occupiedPoints = 0;
    for (const v of g.vertices) {
      if (!v.building) continue;
      v.occupied = v.adjacentHexIds.every((i) => g.hexes[i].raiders===3);
      if (v.occupied) {
        player(g,v.building.playerId).occupiedPoints += v.building.type==='city' ? 2 : 1;
        if (v.harbor) {
          v.closedPort = v.harbor;
          v.harbor = null;
        }
      } else if (v.closedPort) {
        v.harbor = v.closedPort;
        delete v.closedPort;
      }
    }
  }
  // Sample from the remaining two-dice outcomes. This has the distribution
  // of rerolling sevens and duplicate sums without an unbounded retry loop.
  function invade(g,random) {
    const coast = shore(g);
    const rolled = [];
    while (rolled.length<3 && g.reserve) {
      const bag = [];
      for (let n=2;n<=12;n++) if (n!==7 && !rolled.includes(n))
        for (let i=0;i<6-Math.abs(7-n);i++) bag.push(n);
      const n = bag[random(g.private,bag.length)];
      rolled.push(n);
      for (const h of coast) if (g.reserve && h.numberToken===n && h.raiders<3) {
        ++h.raiders;
        --g.reserve;
      }
    }
    occupation(g);
    report(g,rolled.length ? 'Raid rolls · '+rolled.join(' · ') : 'No raiders in reserve');
  }
  function choices(g,p) {
    const card = g.coastCard;
    if (!card) return [];
    if (card.key==='castle' || card.key==='deploy') {
      if (guards(g,p.id).length>=6) return [];
      return g.edges.filter((e) => !e.guard && (card.key==='deploy' || e.castle));
    }
    const coast = shore(g);
    if (card.key==='capture') return coast.filter((h) => h.raiders);
    if (card.from.length<card.need) return coast.filter((h) => h.raiders && !card.from.includes(h.id));
    return coast.filter((h) => h.raiders<3 && !card.from.includes(h.id) && !card.to.includes(h.id));
  }
  function complete(g) {
    delete g.coastCard;
    g.phase = 'action';
  }
  function buy(g,p,order,shuffle) {
    if (!order?.length || g.phase!=='action') return null;
    let deck = [...order], key;
    do {
      key = deck.pop();
      if (!Object.hasOwn(supply,key)) return null;
      g.private.spent.push(key);
      if (!deck.length) {
        deck = shuffle(g.private,g.private.spent);
        g.private.spent = [];
      }
    } while (key==='capture' && !shore(g).some((h) => h.raiders));
    g.devCardDeckCount = deck.length;
    g.coastCard = {key};
    g.phase = 'coast_card';
    if (key==='divert') {
      p.coins += 2;
      const need = Math.min(2,shore(g).filter((h) => h.raiders).length);
      Object.assign(g.coastCard,{need,from:[],to:[]});
    }
    if (!choices(g,p).length) {
      report(g,names[key]+' · No available site');
      complete(g);
    } else report(g,names[key]);
    return deck;
  }
  function choose(g,p,target) {
    const site = choices(g,p).find((s) => s.id===target);
    if (!site) return false;
    const card = g.coastCard;
    if (card.key==='capture') {
      --site.raiders;
      ++p.prisoners;
      occupation(g);
    } else if (card.key==='divert') {
      if (card.from.length<card.need) card.from.push(target);
      else card.to.push(target);
      if (card.to.length<2 && choices(g,p).length) return true;
      // With too few free coasts a diversion can move only one unit.
      for (const [i,dest] of card.to.entries()) {
        if (i<card.need) --g.hexes[card.from[i]].raiders;
        else if (g.reserve) --g.reserve;
        else continue;
        ++g.hexes[dest].raiders;
      }
      occupation(g);
    } else site.guard = p.id;
    report(g,names[card.key]+(card.key==='divert' ? ' · +2 gold' : ' · Resolved'));
    complete(g);
    return true;
  }
  // A knight can pass occupied edges but can only stop on an open one.
  function moves(g,p,start) {
    const routes = new Map();
    if (start?.guard!==p.id || start.marched) return routes;
    const seen = new Set([start.id]), queue = [[start,0]];
    for (const [edge,n] of queue) {
      if (n>=(p.resources.wheat ? 5 : 3)) continue;
      for (const i of edge.vertexIds) for (const index of g.vertices[i].adjacentEdgeIds) {
        if (seen.has(index)) continue;
        seen.add(index);
        const next = g.edges[index];
        queue.push([next,n+1]);
        if (!next.castle && !next.guard) routes.set(index,n+1);
      }
    }
    return routes;
  }
  const movable = (g,p) => guards(g,p.id).filter((e) => moves(g,p,e).size);
  function march(g,p,a) {
    if (!Number.isInteger(a.from)) return false;
    const e = g.edges[a.from], n = moves(g,p,e).get(a.edgeId);
    if (!n) return false;
    if (n>3) {
      --p.resources.wheat;
      ++g.bank.wheat;
    }
    delete e.guard;
    Object.assign(g.edges[a.edgeId],{guard:p.id,marched:true});
    report(g,'Knight moved '+n+(n>3 ? ' · Spent 1 wheat' : ''));
    return true;
  }
  // Roll again only within each tied group.
  function ranking(g,ids,random) {
    if (ids.length<2) return ids;
    const ranked = new Map();
    for (const id of ids) {
      const sum = die(g,random)+die(g,random);
      if (!ranked.has(sum)) ranked.set(sum,[]);
      ranked.get(sum).push(id);
    }
    return [...ranked.keys()].sort((a,b) => b-a).flatMap((n) => ranking(g,ranked.get(n),random));
  }
  function prisoners(g,n,edges,random) {
    const ids = [...new Set(edges.map((e) => e.guard))];
    if (ids.length===1) {
      player(g,ids[0]).prisoners += n;
      return;
    }
    if (ids.length>n) {
      ranking(g,ids,random).forEach((id,i) => {
        if (i<n) ++player(g,id).prisoners;
        else player(g,id).coins += 3;
      });
      return;
    }
    for (const id of ids) ++player(g,id).prisoners;
    // Only three prisoners and two distinct owners can leave an extra.
    if (n>ids.length) {
      const strength = ids.map((id) => edges.filter((e) => e.guard===id).length);
      if (strength[0]===strength[1]) {
        const [first,second] = ranking(g,ids,random);
        ++player(g,first).prisoners;
        player(g,second).coins += 3;
      } else ++player(g,ids[Number(strength[1]>strength[0])]).prisoners;
    }
  }
  function axis(g,e) {
    const [a,b] = e.vertexIds.map((k) => g.vertices[k]);
    // CN3089 p. 18. The castle's NW/SE sides lose on 1 or 6,
    // NE/SW on 2 or 5, and vertical sides on 3 or 4. Old boards
    // used a different castle orientation and keep their loss axes.
    const printed = g.settings?.tradersEdition===2025;
    if (a.x===b.x) return printed ? 3 : 1;
    if ((a.x-b.x)*(a.y-b.y)>0) return 2;
    return printed ? 1 : 3;
  }
  function resolve(g,random) {
    const freed = [];
    for (const h of shore(g)) {
      if (!h.raiders) continue;
      const edges = g.edges.filter((e) => e.guard && e.land.includes(h.id));
      if (edges.length<=h.raiders) continue;
      prisoners(g,h.raiders,edges,random);
      const roll = die(g,random);
      const losses = edges.filter((e) => axis(g,e)===Math.min(roll,7-roll));
      for (const e of losses) {
        player(g,e.guard).coins += 3;
        delete e.guard;
      }
      report(g,'Coast '+h.numberToken+' · '+h.raiders+' captured · Rolled '+roll+' · Lost '+losses.length);
      freed.push(h.numberToken);
      h.raiders = 0;
    }
    for (const e of g.edges) delete e.marched;
    occupation(g);
    if (freed.length) g.coastReport = 'Freed coast · '+freed.join(' · ');
    g.phase = 'action';
  }
  return {prepare,invade,occupation,buy,choose,choices,moves,movable,march,resolve,guards,axis,names};
}
