// Fog Run uses moving cargo vessels. They never extend roads or count towards a
// connected route. Ship location, cargo and remaining movement are one record.
export function voyageRules() {
  const yields = { forest:'wood', pasture:'wool', field:'wheat', hill:'brick', mountain:'ore' };
  const loadCost = ['wood','brick','wool','wheat'];
  const corners = (g,e) => e.vertexIds.map((i) => g.vertices[i]);
  const fog = (g,e) => [...new Set(corners(g,e).flatMap((v) => v.adjacentHexIds))]
    .filter((i) => g.hexes[i].type === 'fog');
  const atPort = (g,e,id) => corners(g,e).some((v) => v.island === 0 && v.building?.playerId === id);
  function prepare(g, shuffle) {
    const supply = g.hexes.filter((h) => h.island > 0);
    // Shuffle independently of the public map seed. The lobby has no chart.
    if (g.private) {
      const hidden = shuffle(g.private,supply.map(({type,numberToken}) => ({type,numberToken})));
      g.private.chart = Object.fromEntries(supply.map((h,i) => [h.id,hidden[i]]));
    }
    for (const h of supply) {
      h.type = 'fog';
      h.numberToken = null;
    }
    for (const h of g.hexes) h.hasRobber = false;
    for (const side of [-1,1]) {
      const sea = g.hexes.filter((h) => h.type === 'sea');
      const last = Math.max(...sea.map((h) => side*h.r));
      const shoal = sea.filter((h) => side*h.r === last)
        .sort((a,b) => Math.abs(2*a.q+a.r)-Math.abs(2*b.q+b.r))[0];
      shoal.shoal = true;
    }
    for (const p of g.players) p.catches = [];
  }
  function routes(g,e) {
    const distances = new Map();
    if (!e?.ship || e.sea.includes(g.pirate)) return distances;
    // Breadth first search stops where a voyage would uncover new land.
    const todo = [[e,0]];
    for (const [at,n] of todo) {
      if (n >= e.ship.left) continue;
      for (const v of corners(g,at)) for (const i of v.adjacentEdgeIds) {
        const next = g.edges[i];
        if (distances.has(i) || next.ship || next.road || !next.sea.length || next.sea.includes(g.pirate)) continue;
        distances.set(i,n+1);
        if (!fog(g,next).length) todo.push([next,n+1]);
      }
    }
    return distances;
  }
  function options(g,p,e) {
    const ship = e?.ship;
    if (!ship || ship.playerId !== p.id || g.phase !== 'action' || g.currentPlayerId !== p.id ||
        g.pendingTradeOffer || e.sea.includes(g.pirate)) return {};
    const home = atPort(g,e,p.id);
    const cargo = ship.cargo;
    return {
      sites: cargo === 'settler' && p.settlementsBuilt < 5 ? corners(g,e).filter((v) =>
        v.island > 0 && !v.building && !v.adjacentVertexIds.some((i) => g.vertices[i].building)) : [],
      load: home && cargo === null && loadCost.every((k) => p.resources[k] > 0) &&
        g.edges.filter((x) => x.ship?.playerId === p.id && x.ship.cargo === 'settler').length < 2,
      fish: cargo === null ? e.sea.find((i) => g.hexes[i].shoal && !p.catches.includes(i) &&
        !g.edges.some((x) => x.ship?.playerId === p.id && x.ship.cargo === i)) : undefined,
      deliver: home && Number.isInteger(cargo),
      boost: !ship.boosted && !ship.stopped && p.resources.wool > 0,
      routes: routes(g,e),
    };
  }
  function play(g,p,action) {
    const {kind,from,edgeId} = action;
    if (!Number.isInteger(from)) return false;
    const e = g.edges[from], allowed = options(g,p,e);
    if (!allowed.routes) return false;
    const ship = e.ship;
    let message;
    if (kind === 'move' && allowed.routes.has(edgeId)) {
      ship.left -= allowed.routes.get(edgeId);
      e.ship = null;
      const next = g.edges[edgeId];
      next.ship = ship;
      message = 'sailed';
      for (const i of fog(g,next)) {
        const tile = Object.assign(g.hexes[i],g.private.chart[i]);
        delete g.private.chart[i];
        ship.left = 0;
        ship.stopped = true;
        message = 'charted new land';
        const k = yields[tile.type];
        if (k && g.bank[k]) { p.resources[k]++; g.bank[k]--; }
        if (tile.type === 'gold' && Object.values(g.bank).some((n) => n > 0)) {
          g.gold.push(p.id);
          g.phase = 'gold';
        }
      }
    } else if (kind === 'load' && allowed.load) {
      for (const k of loadCost) { --p.resources[k]; ++g.bank[k]; }
      ship.cargo = 'settler';
      message = 'embarked settlers';
    } else if (kind === 'land') {
      const site = allowed.sites.find((v) => v.id === action.vertexId);
      if (!site) return false;
      site.building = {playerId:p.id,type:'settlement'};
      ++p.settlementsBuilt;
      if (!p.islands.includes(site.island)) p.islands.push(site.island);
      ship.cargo = null;
      message = 'founded an outpost';
    } else if (kind === 'fish' && allowed.fish !== undefined) {
      ship.cargo = allowed.fish;
      message = 'loaded fish';
    } else if (kind === 'deliver' && allowed.deliver) {
      p.catches.push(ship.cargo);
      ship.cargo = null;
      message = 'delivered a catch (+1)';
    } else if (kind === 'boost' && allowed.boost) {
      --p.resources.wool;
      ++g.bank.wool;
      ship.left += 2;
      ship.boosted = true;
      message = 'raised an extra sail';
    } else return false;
    g.log.push({timestamp:Date.now(),playerId:p.id,text:message});
    return true;
  }
  return { prepare, options, play, routes, fog };
}
