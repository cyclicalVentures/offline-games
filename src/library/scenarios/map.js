// Integer lattice for point-up hexes. A step is sqrt(3)/2 horizontally and 1/2 vertically.
// The two mainland templates balance production by resource and keep high rolls apart.
const smallCoast = {
  rows: [3, 4, 5, 4, 3],
  terrain: 'mfpwbwmbpfpfdwbwfmp',
  numbers: [9, 10, 12, 2, 5, 8, 11, 9, 6, 4, 5, 3, 0, 11, 3, 6, 8, 10, 4],
};
const largeCoast = {
  rows: [3, 4, 5, 6, 5, 4, 3],
  terrain: 'pbwmfmdbpdfwwfbmpfmpwfwwfpbpbm',
  numbers: [10, 2, 6, 12, 6, 11, 0, 5, 3, 0, 8, 5, 3, 2, 6, 9, 3, 9, 8, 4, 10, 4, 11, 10, 12, 8, 9, 5, 11, 4],
};

// Mulberry32. Board generation and the host's private draws use separate state.
export function draw(stream, size) {
  let n = (stream.seed = (stream.seed + 0x6d2b79f5) >>> 0);
  n = Math.imul(n ^ (n >>> 15), n | 1);
  n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
  return Math.floor((((n ^ (n >>> 14)) >>> 0) / 4294967296) * size);
}
export function shuffled(stream, values) {
  const out = [...values];
  for (let i = out.length - 1; i > 0; --i) {
    const j = draw(stream, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const chartTerrain = { f:'forest', p:'pasture', w:'field', m:'mountain', b:'hill', d:'desert',
  g:'gold', '.':'sea', '?':'fog' };

// CN3081 p.11 shows both sides of the small spiral. CN3082 p.2
// supplies the complete large fixed board. Only those deals are offered.
function cityMainland(stream,big) {
  if (big) return {rows:largeCoast.rows,terrain:'bpd'+'bwmb'+'fmfwp'+'dpwmpw'+'fmpbf'+'fwfw'+'bpm',
    numbers:[10,6,0, 6,2,9,11, 3,11,5,10,4, 0,5,4,6,3,8, 12,10,2,4,11, 8,3,9,5, 9,12,8]};
  const spiral = [2,1,0,3,7,12,16,17,18,15,11,6, 5,4,8,13,14,10, 9];
  const discs = [5,2,6,3,8,10,9,12,11,4,8,10,9,4,5,6,3,11];
  const terrain = shuffled(stream,smallCoast.terrain);
  const numbers = [];
  let letter = 0;
  for (const i of spiral) numbers[i] = terrain[i] === 'd' ? 0 : discs[letter++];
  return {rows:smallCoast.rows,terrain,numbers};
}

function cityFrame(stream,big,vertices,coast) {
  // Walk clockwise from the north-west edge. The two ports printed on
  // one frame piece travel together, including when adding the inserts.
  const high = Math.min(...vertices.map((v) => v.y));
  const start = vertices.filter((v) => v.y === high).sort((a,b) => a.x-b.x)[0];
  let v = start.id;
  const ring = [];
  for (let i=0;i<coast.length;i++) {
    const edge = coast.find((e) => e.vertexIds[0] === v);
    ring.push(edge);
    v = edge.vertexIds[1];
  }
  const port = (index,type) => {
    const edge = ring[(index+ring.length-1)%ring.length];
    edge.port = type;
    for (const j of edge.vertexIds) vertices[j].harbor = {type};
  };
  const sides = ['wool','generic','brick','wood','wheat','ore'];
  const double = (type) => ['wool','brick','wheat'].includes(type);
  const order = big ? sides : shuffled(stream,sides);
  const extra = [null,'wool','generic',null];
  let pos = 0;
  for (const [i,type] of order.entries()) {
    if (double(type)) {
      port(pos,'generic');
      port(pos+3,type);
    } else port(pos+2,type);
    pos += 5;
    if (big && i%3 !== 0) {
      const small = extra.shift();
      if (small) port(pos+1,small);
      pos += 2;
    }
  }
}

// The lobby and the host use the same choices. In scenarios 2 and 3,
// shuffling the terrain does not oblige the players to shuffle the ports.
export function boardOptions(routes, count) {
  if (count > 4 && ['shores','fleet'].includes(routes)) return [];
  if (routes === 'cities') return count > 4 ? ['fixed'] : ['variable'];
  if (routes === 'world') return ['variable'];
  if (count > 4) return ['fixed'];
  if (routes === 'archipelago' || routes === 'fog') return ['fixed','variable','printedPorts'];
  if (['shores','desert','cloth','tribe','wonders'].includes(routes)) return ['fixed','variable'];
  return ['fixed'];
}

export function scenarioMap(count, seed, ocean = true, voyage = false, routes, setup, options = {}) {
  const stream = { seed };
  const big = count > 4;
  const expedition = routes?.expedition;
  const charts = seaCharts[routes];
  let chart = expedition ? routes : routes === 'world' ? worldChart(stream,big,options.tiles) : charts?.[big ? 5 : Math.max(3, count)] ?? charts?.[3];
  if (chart?.preset) {
    if (setup === 'fixed') chart = {...chart,...chart.preset};
    else if (setup === 'printedPorts') chart = {...chart,portTypes:chart.preset.portTypes};
  }
  if (!big && setup === 'variable' && ['cloth','tribe','wonders'].includes(routes))
    chart = {...chart,shuffleMain:routes};
  const cities = routes === 'cities';
  const cargo = routes==='cargo';
  const { rows, numbers, terrain } = cities ? cityMainland(stream,big) : big ? largeCoast : smallCoast;
  const [f, p, w] = shuffled(stream, ['forest', 'pasture', 'field']);
  const [m, b] = shuffled(stream, ['mountain', 'hill']);
  const types = chart || cargo || cities ? chartTerrain
    : { f, p, w, m, b, d: 'desert', g: 'gold' };
  const mirror = !chart && routes!=='attack' && !cargo && !cities;
  const across = mirror && draw(stream, 2) ? -1 : 1;
  const down = mirror && draw(stream, 2) ? -1 : 1;
  const invert = !chart && !cargo && !cities && draw(stream, 2);
  const offset = expedition ? 0 : chart ? chart.rows[0].length % 2 : Number(big && !cargo);
  const hexes = [], vertices = [], edges = [];
  const corners = new Map(), links = new Map();
  const add = (x, y, island, code, number) => {
    const id = hexes.length, r = down * y;
    const q = (across * x + offset - r) / 2;
    const type = types[code] ?? 'sea';
    const numberToken = number ? (invert ? 14 - number : number) : null;
    const hasRobber = type === 'desert' && !hexes.some((h) => h.hasRobber);
    hexes.push({ id, q, r, type, island, numberToken, hasRobber });
    const ring = [[1,-1], [1,1], [0,2], [-1,1], [-1,-1], [0,-2]].map(([dx, dy]) => {
      const u = 2 * q + r + dx, v = 3 * r + dy, key = u + '/' + v;
      if (!corners.has(key)) {
        const corner = {
          id: vertices.length, x: u * Math.sqrt(3) / 2, y: v / 2, building: null, harbor: null,
          adjacentHexIds: [], adjacentEdgeIds: [], adjacentVertexIds: [], island: null,
        };
        vertices.push(corner);
        corners.set(key, corner);
      }
      const corner = corners.get(key);
      corner.adjacentHexIds.push(id);
      // A boundary belongs to the productive region beside the desert.
      if (island !== null && (island >= 0 || corner.island === null)) corner.island = island;
      return corner;
    });
    return ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const key = Math.min(a.id, b.id) + '/' + Math.max(a.id, b.id);
      if (!links.has(key)) {
        const edge = { id: edges.length, vertexIds: [a.id, b.id], road: null, ship: null, land: [], sea: [] };
        a.adjacentEdgeIds.push(edge.id);
        b.adjacentEdgeIds.push(edge.id);
        a.adjacentVertexIds.push(b.id);
        b.adjacentVertexIds.push(a.id);
        edges.push(edge);
        links.set(key, edge);
      }
      const edge = links.get(key);
      if (type === 'fog') (edge.fog ??= []).push(id);
      else edge[island === null ? 'sea' : 'land'].push(id);
      return edge;
    });
  };
  if (expedition) {
    const opening = explorerMap(chart,stream,add,hexes,vertices);
    return {hexes,vertices,edges,...opening};
  }
  if (chart) {
    const pirate = dealChart(chart, stream, add, hexes, vertices, edges);
    const starts = robberStarts(routes, count, setup, hexes);
    if (starts.some((h) => h.id === options.robber))
      for (const h of hexes) h.hasRobber = h.id === options.robber;
    return { hexes, vertices, edges, pirate };
  }
  if (cargo) return cargoMap(stream,big,add,hexes,vertices,edges);
  const radius = Math.floor(rows.length / 2);
  let tile = 0;
  rows.forEach((width, i) => {
    for (let x = 1 - width; x < width; x += 2)
      add(x, i - radius, 0, terrain[tile], numbers[tile++]);
  });
  if (cities) {
    for (const h of hexes) h.hasRobber = false;
    cityFrame(stream,big,vertices,edges.filter((e) => e.land.length === 1));
    return {hexes,vertices,edges};
  }
  if (routes === 'coast') {
    // Two pairs of islands. The empty central column makes a passage through
    // each pair. Alternate their resources so both sides have access to gold.
    const coasts = [ ...shuffled(stream, big ? ['gmp','wfb'] : ['gm','wf']),
      ...shuffled(stream, big ? ['gwb','mpf'] : ['gb','mp']) ];
    const tokens = [[5,10,4],[9,4,11],[9,4,10],[5,10,3]];
    coasts.forEach((land,i) => {
      const sign = i % 2 ? 1 : -1;
      [...land].forEach((code,j) => add(sign * (2 + 2*j), (i < 2 ? -1 : 1) * (radius+2),
        i+1, code, tokens[i][j]));
    });
  } else if (ocean) {
    const shores = shuffled(stream, big ? ['fmgwb', 'bwgpm'] : ['fgb', 'pgw']);
    shores.forEach((coast, i) => {
      const sign = i ? 1 : -1;
      const tokens = big ? [4, 9, 5, 10, 11] : [4, 5, 9];
      [...coast].forEach((code, j) =>
        add(2 * j - coast.length + 1 + (voyage ? sign : 0), sign * (radius + 2 + Number(voyage)),
          i + 1, code, i ? 14 - tokens[j] : tokens[j]));
    });
  }
  if (ocean) {
    // Cargo ships and the larger sea boards also use the outer coast.
    const occupied = new Set(hexes.map(({ q, r }) => q + '/' + r));
    for (const { q, r } of hexes.slice(0, voyage || routes ? hexes.length : terrain.length)) {
      for (const [a, b] of [[1,0], [0,1], [-1,1], [-1,0], [0,-1], [1,-1]]) {
        const key = (q + a) + '/' + (r + b);
        if (occupied.has(key)) continue;
        occupied.add(key);
        add((2 * (q + a) + r + b - Number(big)) * across, (r + b) * down, null);
      }
    }
  }

  const coast = edges.filter((e) => e.land.length === 1 && hexes[e.land[0]].island === 0);
  const ports = shuffled(stream, ['wood', 'wool', 'wheat', 'brick', 'ore', ...Array(big ? 6 : 4).fill('generic')]);
  // Follow the actual perimeter, including the short edges at concave corners.
  const perimeter = [coast[draw(stream, coast.length)]];
  while (perimeter.length < coast.length) {
    const prev = perimeter[perimeter.length - 1];
    perimeter.push(coast.find((e) => !perimeter.includes(e) && e.vertexIds.some((v) => prev.vertexIds.includes(v))));
  }
  if (routes === 'attack') attackMap(stream,big,hexes,edges);
  if (routes === 'rivers') {
    riverMap(stream,big,hexes,edges);
    const offset = perimeter.findIndex((_,k) => ports.every((_,i) =>
      !perimeter[(k+Math.floor(i*perimeter.length/ports.length))%perimeter.length].crossing));
    if (offset>0) perimeter.push(...perimeter.splice(0,offset));
  }
  if (routes === 'wagons') {
    // Move the blank spaces to the center, or two opposite inland sites.
    // Orient the two triangles in opposite directions on the larger board.
    const holes = big ? [9,21] : [9];
    const blanks = hexes.filter((h) => h.type==='desert' && !holes.includes(h.id));
    for (const [i,id] of holes.entries()) {
      const h = hexes[id];
      if (h.type!=='desert') Object.assign(blanks.pop(),{type:h.type,numberToken:h.numberToken,hasRobber:false});
      Object.assign(h,{type:'desert',numberToken:null,hasRobber:false,watering:true});
      const ring = vertices.filter((v) => v.adjacentHexIds.includes(id));
      const x = (h.q+h.r/2)*Math.sqrt(3), y = h.r*1.5;
      ring.sort((a,b) => Math.atan2(a.y-y,a.x-x)-Math.atan2(b.y-y,b.x-x));
      for (let j=i;j<6;j+=2) {
        const v = ring[j];
        v.spoke = v.adjacentEdgeIds.find((k) => !edges[k].land.includes(id));
      }
    }
  }
  const fishing = routes === 'fish' ? fishingCoast(stream,perimeter,ports.length,hexes,vertices,big) : null;
  ports.forEach((type, i) => {
    const e = fishing ? fishing.docks[i] : perimeter[Math.floor((i * perimeter.length) / ports.length)];
    for (const v of e.vertexIds) vertices[v].harbor = { type };
    e.port = type;
  });
  return fishing ? {hexes,vertices,edges,grounds:fishing.grounds} : {hexes,vertices,edges};
}

// CN3089 p.21, CN3090 pp.10–11. Row-major hex IDs, sides clockwise from east.
// Only numbered sites receive random terrain. The extension fixes every disc.
function cargoMap(stream,big,add,hexes,vertices,edges) {
  const rows = big ? [
    ['q',6,10,'g'],
    [4,'d',3,12,8],
    [3,5,10,5,9,11],
    ['g',8,12,'c',2,6,'q'],
    [11,9,4,9,5,3],
    [6,2,11,'d',4],
    ['q',10,8,'g'],
  ] : [
    [0,0,'q'],
    [0,0,0,0],
    ['c',0,0,0,0],
    [0,0,0,0],
    [0,0,'g'],
  ];
  const terrain = shuffled(stream,big ? 'ffffffppppppwwwwwwmmmmmbbbbb' : 'ffffpppwwwmmmbbb');
  const plazas = {q:'quarry',g:'glassworks',c:'castle'};
  const sides = [];
  rows.forEach((row,r) => row.forEach((site,c) => {
    const id = hexes.length, land = typeof site==='number';
    sides.push(add(2*c+1-row.length,r-Math.floor(rows.length/2),0,land ? terrain.pop() : 'd',land && site));
    hexes[id].hasRobber = false;
    if (plazas[site]) hexes[id].plaza = plazas[site];
  }));

  function port(id,side,type) {
    const e = sides[id][side];
    e.port = type;
    for (const j of e.vertexIds) vertices[j].harbor = {type};
  }
  if (big) {
    // Two ports abut X-marked edges. Their connected ends remain usable.
    for (const [id,side,type] of [
      [0,3,'generic'],[1,4,'ore'],[3,5,'generic'],[8,0,'wool'],[27,0,'generic'],
      [36,0,'wool'],[35,1,'wood'],[33,2,'generic'],[28,3,'brick'],[15,3,'generic'],[4,3,'wheat'],
    ]) port(id,side,type);
  } else {
    // CN3081 p.11. Work inward counterclockwise from a free corner, omitting B and H.
    const start = draw(stream,3);
    const spiral = [];
    for (const ring of [[0,3,12,16,17,15,11,6,1],[4,8,13,14,10,5],[9]]) {
      const offset = Math.floor(ring.length*start/3);
      spiral.push(...ring.slice(offset),...ring.slice(0,offset));
    }
    [5,6,3,8,10,9,11,4,8,10,9,4,5,6,3,11].forEach((n,i) => hexes[spiral[i]].numberToken = n);
    // Shuffle the one-port and two-port frame pieces in their p.21 slots.
    // Swapping these groups would put a port between two isolated corners.
    const single = shuffled(stream,['wood','ore','generic']);
    const double = shuffled(stream,['brick','wheat','wool']);
    for (const [id,side] of [[6,5],[17,1],[3,3]]) port(id,side,single.pop());
    for (const [id,side] of [[0,4],[11,0],[16,2]]) port(id,side,'generic');
    for (const [id,side] of [[1,5],[15,1],[12,3]]) port(id,side,double.pop());
  }

  const raiders = big ? [[2,1],[16,2],[31,0]] : [[1,1],[8,2],[14,0]];
  raiders.forEach(([id,side],i) => sides[id][side].bandit = i+1);
  // Only the two original tiles in the extension have blocked sides. The
  // four other coastal plazas retain all six paths, including at the shore.
  const limited = big ? [0,36] : [2,7,18];
  for (const h of hexes.filter((h) => h.plaza)) {
    const node = {id:vertices.length,island:null,plaza:h.plaza,x:(h.q+h.r/2)*Math.sqrt(3),y:h.r*1.5,
      adjacentEdgeIds:[],adjacentVertexIds:[],adjacentHexIds:[h.id],building:null,harbor:null};
    h.center = node.id;
    if (limited.includes(h.id)) for (const e of sides[h.id]) if (e.land.length===1) e.blocked = true;
    for (const v of vertices.filter((v) => v.adjacentHexIds.includes(h.id))) {
      if (limited.includes(h.id) && v.adjacentHexIds.length===1) {
        v.blocked = true;
        continue;
      }
      const link = {id:edges.length,vertexIds:[node.id,v.id],land:[h.id],sea:[],road:null,ship:null,spokePath:true};
      node.adjacentEdgeIds.push(link.id);
      node.adjacentVertexIds.push(v.id);
      v.adjacentEdgeIds.push(link.id);
      v.adjacentVertexIds.push(node.id);
      edges.push(link);
    }
    vertices.push(node);
  }
  return {hexes,vertices,edges};
}

// The order is clockwise from the southwest castle. The two rings have
// separate resource pools, so shuffle only within a ring and pip group.
function attackMap(stream,big,hexes,edges) {
  const rim = big ? [27,23,18,12,7,3,0,1,2,6,11,17,22,26,29,28] : [16,12,7,3,0,1,2,6,11,15,18,17];
  const terrain = big ? 'dwcmwfwbppbfpbmwpfbmwmpbwfmcfd' : 'pfdwpwbpwbmfmfmpcwb';
  const discs = big ? [0,3,0,8,10,6,5,10,3,9,11,9,4,8,5,6,11,2,9,3,4,10,6,5,4,8,11,0,12,0]
    : [6,10,0,2,4,6,5,9,8,9,10,8,4,3,5,12,0,11,3];
  for (const h of hexes) {
    h.hasRobber = false;
    h.numberToken = discs[h.id] || null;
    h.type = chartTerrain[terrain[h.id]] ?? 'desert';
    if (terrain[h.id]==='c') h.castle = true;
    if (rim.includes(h.id) && h.numberToken) {
      h.coastOrder = rim.indexOf(h.id);
      h.raiders = Number(h.numberToken===2 || h.numberToken===12);
    }
  }
  for (const coast of [true,false]) for (let pips=1;pips<=5;pips++) {
    const group = hexes.filter((h) => h.numberToken && !!h.coastOrder===coast &&
      6-Math.abs(h.numberToken-7)===pips);
    const pool = shuffled(stream,group.map((h) => h.type));
    for (const h of group) h.type = pool.pop();
  }
  for (const e of edges) if (e.land.some((i) => hexes[i].castle)) e.castle = true;
}

// Original river courses on the shared mainland. Each path begins in the
// mountains. Every crossed edge, including its outlet, is a bridge site.
function riverMap(stream,big,hexes,edges) {
  const courses = big ? [[13,8,4,1],[16,21,26],[19,24,27]] : [[8,4,1,2],[10,14,17]];
  const terrain = big ? 'fdmppbwwbwpbpmbfmfwmwbffpmdpwf' : 'wpdfbwpbmfmwfmbfpdw';
  const numbers = big ? [10,0,6,12,6,11,2,5,3,9,8,5,3,2,6,9,3,9,8,4,10,4,11,10,12,8,0,5,11,4]
    : [9,10,0,12,5,8,11,9,6,4,5,3,10,11,3,6,8,0,4];
  const robber = courses[draw(stream,2)].at(-1);
  for (const [i,course] of courses.entries()) for (const [j,id] of course.entries()) {
    const tile = hexes[id];
    const next = course[j+1];
    const sides = edges.filter((e) => e.land.includes(id));
    const out = next==null ? sides.find((e) => e.land.length===1) : sides.find((e) => e.land.includes(next));
    tile.river = i+1;
    tile.outlet = out.id;
    out.crossing = true;
  }
  for (const h of hexes) {
    h.type = chartTerrain[terrain[h.id]];
    h.hasRobber = h.id===robber;
    h.numberToken = numbers[h.id] || null;
    if (!big && h.numberToken===12) h.dual = true;
  }
  // Keep the two red numbers apart and vary the resource mix without
  // changing the total production weight of any resource.
  for (let n=2;n<=6;n++) {
    const group = hexes.filter((h) => !h.dual && (h.numberToken===n || h.numberToken===14-n));
    const discs = shuffled(stream,group.map((h) => h.numberToken));
    const types = shuffled(stream,group.filter((h) => !h.river).map((h) => h.type));
    for (const h of group) {
      h.numberToken = discs.pop();
      if (!h.river) h.type = types.pop();
    }
  }
}

function fishingCoast(stream,ring,n,hexes,vertices,big) {
  // Move the desert slots inland before filling them with lakes. Swapping
  // ordinary discs leaves the existing nonadjacent red discs in place.
  const interior = shuffled(stream,hexes.filter((h) => h.type !== 'desert' && ![6,8].includes(h.numberToken) &&
    !ring.some((e) => e.land[0] === h.id)));
  hexes.filter((h) => h.type === 'desert').forEach((h,i) => {
    const lake = interior.pop();
    Object.assign(h,{type:lake.type,numberToken:lake.numberToken,hasRobber:false});
    Object.assign(lake,{type:'desert',numberToken:null,lake:i ? [4,10] : [2,3,11,12]});
  });
  // Two coastal sides meeting at an inward bend touch three fishing sites.
  // Alternate bends around the perimeter and fit ports into the remaining gaps.
  const bends = ring.map((e,i) => e.land[0] !== ring.at(i-1).land[0] ? i : -1).filter((i) => i>=0);
  const selected = bends.filter((_,i) => i%2 === 0);
  const numbers = shuffled(stream,big ? [4,5,5,6,8,9,9,10] : [4,5,6,8,9,10]);
  const gaps = [];
  const grounds = selected.map((i,k) => {
    const a = ring.at(i-1), b = ring[i];
    const joint = a.vertexIds.find((v) => b.vertexIds.includes(v));
    const ids = [a.vertexIds.find((v) => v!==joint),joint,b.vertexIds.find((v) => v!==joint)];
    const number = numbers[k];
    for (const id of ids) vertices[id].ground = number;
    const end = selected[k+1] ?? selected[0]+ring.length;
    const gap = [];
    for (let j=i+1;j<end-1;j++) gap.push(ring[j%ring.length]);
    gaps.push(gap);
    return {ids,number};
  });
  const double = shuffled(stream,gaps.filter((a) => a.length>=3)).slice(0,n-gaps.length);
  const docks = gaps.flatMap((gap) => double.includes(gap) ? [gap[0],gap.at(-1)] : [gap[Math.floor(gap.length/2)]]);
  return {grounds,docks};
}

// Random coastlines. Label connected land before dealing numbers so a
// home island means the same thing at every corner of its shore.
function worldChart(stream,big,tiles) {
  const widths = big ? [8,9,10,9,10,9,8] : [5,6,7,6,7,6,5];
  const terrain = big ? 'bfmpw'.repeat(7)+'ggggddd' : 'bbbbfffffmmmmpppppwwwww';
  const counts = big ? [2,3,4,5,5,5,5,4,4,2] : [1,3,3,3,2,2,3,3,2,1];
  const numbers = [2,3,4,5,6,8,9,10,11,12].flatMap((n,i) => Array(counts[i]).fill(n));
  if (big) numbers.push(0,0,0);
  const sites = widths.flatMap((w,r) => Array.from({length:w},(_,c) => ({x:2*c+1-w,r})));
  // Keep the first deal. Changing the island count is a table choice.
  let n = 0;
  const custom = Array.isArray(tiles) && tiles.length === sites.length &&
    tiles.every((t) => typeof t === 'string' && /^(?:[.d]|[bfmpwg](?:[2-689]|10|11|12))$/.test(t));
  const land = new Set(custom ? sites.filter((_,i) => tiles[i] !== '.') :
    shuffled(stream,sites).slice(0,terrain.length));
  function fill(a) {
    land.delete(a);
    a.land = n;
    for (const b of land) if (Math.abs(a.r-b.r) <= 1 && Math.abs(a.r-b.r)+Math.abs(a.x-b.x) === 2) fill(b);
  }
  for (const a of land) { ++n; fill(a); }
  return {
    rows:widths.map((w,r) => sites.filter((a) => a.r === r).map((a) => a.land ?? '.')),
    fixed:custom ? tiles.filter((t) => t !== '.').join(' ') : undefined,
    ports:[], portTypes:[], offBoard:true, islands:{terrain,numbers,protectGold:true},
  };
}

export function worldTiles(hexes) {
  const codes = Object.fromEntries(Object.entries(chartTerrain).map(([key,type]) => [type,key]));
  return hexes.map((h) => codes[h.type]+(h.numberToken ?? ''));
}

export function worldProblem(board,big) {
  const red = (h) => h.numberToken === 6 || h.numberToken === 8;
  if (board.hexes.some((h) => h.type === 'gold' && red(h))) return 'Move the red number off gold.';
  if (board.edges.some((e) => e.land.length === 2 && e.land.every((i) => red(board.hexes[i]))))
    return 'Separate the red numbers.';
  // Each coastal ring fits one port per pair of vertices. Its length
  // is even because the hexagonal lattice is bipartite.
  if (board.edges.filter((e) => e.land.length === 1).length < (big ? 22 : 20))
    return 'Leave enough coastline for the ports.';
}

// Each row records water (.), fog (?), mainland (0), a desert belt (d)
// or a bonus region. Ports use row, column and clockwise side from east.
// Extension layouts prescribe the outlying tiles in row order.
const seaCharts = {
  fleet: {
    3: {
      rows:['11..00','1..2.00','1..2.000','.3..000','4..5.000','4..5.00','44..00'],
      fixedMain:'w4 b5 m9 f10 f3 p8 f5 w6 b9 p12 p11 f8 p9 m5 f2 w10 b4',
      fixed:'g11 m6 b d w4 d m8 w10 d b p g3 m6',
      ports:[[0,4,4],[0,5,4],[0,5,0],[1,6,0],[3,6,0],[4,7,1],[5,6,1],[6,4,1]],
      offBoard:true, pirate:[6,3],
      patrol:[[6,3],[6,2],[5,2],[4,2],[3,2],[2,2],[1,2],[0,2],[0,3],[1,4],[2,4],[3,3],[4,4],[5,4]],
      // Starting settlement, ship side, beachhead, fortress. The short
      // roster leaves the final station unoccupied.
      stations:[
        [[0,4,1],[0,4,2],[0,1,5],[0,0,4]],
        [[3,4,1],[3,4,2],[3,1,1],[4,0,0]],
        [[6,4,4],[6,4,4],[6,1,0],[6,0,1]],
        [[3,4,4],[3,4,4],[3,1,4],[2,0,5]],
      ],
    },
    5: {
      rows:['1.2..000','....3.000','444...0000','...5.0000','666...0000','....7.000','8.9..000'],
      fixedMain:'p5 w4 b9 m3 b10 f11 f12 f6 p4 f10 w6 w4 m5 p8 p2 p10 b3 p5 w11 m9 b8 f9 w5 f4',
      fixed:'g3 m6 d g11 d m8 d g11 d m6 d g3 m8',
      ports:[[0,6,4],[0,7,4],[0,7,0],[1,8,0],[3,8,0],[5,8,0],[6,7,0],[6,6,2],[6,7,2]],
      offBoard:true, pirate:[6,3], safe:[3,2],
      patrol:[[6,3],[5,3],[4,3],[3,2],[2,3],[1,3],[0,3],[0,4],[1,5],[2,5],[3,4],[4,5],[5,5],[6,4]],
      stations:[
        [[0,5,3],[0,4,5],[0,2,5],[0,0,3]],
        [[3,5,4],[3,5,4],[2,2,0],[2,0,0]],
        [[3,5,1],[3,5,2],[4,2,5],[4,0,5]],
        [[0,5,1],[0,5,2],[0,2,1],[0,0,1]],
        [[6,5,4],[6,5,4],[6,2,4],[6,0,4]],
        [[6,5,2],[6,4,1],[6,2,0],[6,0,2]],
      ],
    },
  },
  wonders: {
    3: {
      rows:['11.2..','...2.0.','0000000.','000000.','00..0..3','.0.00.3','0.00.3'],
      fixedMain:'d m12 w6 b11 w10 p3 f9 d m3 w4 m6 p5 b4 d b8 p9 b10 f3 f8 w9 m5 p11 p2',
      fixed:'g8 b2 m10 f11 g6 f4 w5',
      ports:[[2,1,4],[2,3,4],[2,4,5],[3,0,3],[3,1,1],[5,1,3],[5,4,5],[5,4,1],[6,2,1]],
      wall:[[2,5,4],[2,5,5],[2,5,0],[2,5,1],[3,4,0]],
      bridge:[[5,1,0],[6,2,3]],
    },
    5: {
      rows:['1.0.0...','..0.0..00','.00000000.','.00000000','..00.000..','2.00.00.3','.00.00.3'],
      fixedMain:'p10 w12 b11 f11 d d b2 p5 w6 b5 w3 p8 f11 d w9 m3 f4 m6 w10 p9 b10 d ' +
        'b8 p5 b4 f8 m12 f10 m3 m9 w4 m5 f9 p2 p11',
      fixed:'g8 g6 f4 g6',
      ports:[[2,2,4],[2,3,5],[2,5,5],[2,1,3],[4,2,3],[3,3,1],[4,7,1],[5,2,3],[5,6,1],[6,1,1],[6,4,1]],
      wall:[[2,7,4],[2,7,5],[2,7,0],[3,7,5],[3,7,0]],
      bridge:[[5,3,0],[6,4,3]],
      lighthouse:[[0,2,0],[1,4,3]],
    },
  },
  shores: {
    3: {
      rows: ['11..','...22','.00.2.','000.2','0000..','000.3','00.3'],
      preset: {
        fixedMain:'w4 p6 p2 m5 f10 b8 p10 p9 f8 w11 m3 b11 w6 f5',
        fixed:'b12 g5 p4 m9 w3 g4 m8 b10',
        portTypes:['wheat','generic','ore','generic','brick','wood','generic','wool'],
      },
      ports: [[2,1,3],[2,2,0],[4,0,4],[4,0,2],[6,0,3],[6,1,2],[6,1,0],[4,3,5]],
      main: { terrain:'bbfffmmppppwww', numbers:[2,3,4,5,5,6,6,8,8,9,10,10,11,11] },
      islands: { terrain:'bbggmmpw', numbers:[3,4,4,5,8,9,10,12] },
    },
    4: {
      rows: ['11.2.','....22','.000.2.','0000.2','00000..','0000.3','000.3'],
      preset: {
        fixedMain:'p5 f6 m4 w12 b11 w3 p9 b6 f10 d w11 f5 m3 p4 b9 p8 w8 f2 m10',
        fixed:'m8 p11 g4 b5 m2 f9 g10 b3 w6',
        portTypes:['generic','ore','generic','wool','brick','generic','wood','generic','wheat'],
      },
      ports: [[2,1,3],[2,3,4],[3,3,5],[4,0,4],[4,0,2],[6,0,3],[6,1,2],[6,2,0],[4,4,1]],
      main: smallCoast,
      islands: { terrain:'bbfggmmpw', numbers:[2,3,4,5,6,8,9,10,11] },
    },
    5: {
      rows: ['1.000.3','1.0000..','1.00000.4','.000000.','2.00000.5','2.0000..','2.000.6'],
      ports: [[0,3,5],[1,2,4],[1,5,5],[2,2,3],[2,6,0],[3,1,2],[3,6,1],[5,2,2],[5,5,0],[6,2,1],[6,4,1]],
      main: largeCoast,
      fixed: 'g9 m6 m11 p8 b12 b4 w3 f2 g5 g10',
    },
  },
  archipelago: {
    3: {
      rows: ['..22','11.22','11.22.','.....','333.44','33.44','3...'],
      preset: {
        fixed:'w4 p3 m4 f9 w9 b5 p6 m10 f8 b11 w11 m8 f3 b10 b6 f5 p9 m2 w5 p12',
        portTypes:['generic','ore','generic','brick','wood','generic','wool','generic','wheat'],
      },
      ports: [[2,0,4],[1,1,1],[1,4,5],[2,4,2],[4,0,5],[4,0,2],[5,1,1],[5,3,4],[4,5,1]],
      islands: { terrain:'bbbbffffmmmmppppwwww', numbers:[2,3,3,4,4,5,5,5,6,6,8,8,9,9,9,10,10,11,11,12] },
    },
    4: {
      rows: ['1.22','1.222','11.22.','..2..','33..44','333.4','33.4'],
      preset: {
        fixed:'p8 f9 f11 b10 m3 w12 p5 w5 f3 b5 m10 f6 b4 p9 f9 p11 w6 m4 b2 m8 p10 w11 w4',
        portTypes:['wheat','generic','generic','wood','brick','wool','generic','ore','generic'],
      },
      ports: [[1,0,3],[2,0,1],[3,2,4],[1,4,1],[4,0,2],[6,0,3],[5,1,5],[4,4,5],[4,5,1]],
      islands: { terrain:'bbbbfffffmmmmpppppwwwww', numbers:[2,3,3,4,4,4,5,5,5,6,6,8,8,9,9,9,10,10,10,11,11,11,12] },
    },
    5: {
      rows: ['11.2.33','11.22.33','11.22..3.','........','.4..55.66','44.55.66','44.5.66'],
      ports: [[0,1,4],[0,3,5],[0,6,5],[1,6,2],[1,1,1],[2,1,2],[5,0,3],[6,1,5],[5,3,2],[6,5,2],[5,7,0]],
      fixed: 'p12 m4 f6 m9 p6 f8 m10 m11 b10 w3 b10 b11 w9 p3 f4 f4 ' +
        'b4 p8 f10 f5 w6 f9 w12 w5 m3 b8 p9 p5 m6 p2 b5 w2',
    },
  },
  fog: {
    3: {
      rows: ['??.11','???.11','...?.11','22.?.1','.22.?..','.22.??','.2.??'],
      preset: {
        fixed:'b6 f11 f5 w3 p8 p9 f6 p5 m4 b11 f9 m8 w10 p12',
        portTypes:['generic','wool','wheat','generic','ore','wood','brick','generic'],
      },
      ports: [[0,3,5],[0,4,0],[2,6,5],[3,5,0],[3,0,2],[4,1,2],[5,2,1],[6,1,3]],
      islands: { terrain:'bbffffmmppppww', numbers:[3,4,5,5,6,6,8,8,9,9,10,11,11,12] },
      hidden: { terrain:'..ggbbfpwwmm', numbers:[3,3,4,5,6,8,9,10,11,12] },
    },
    4: {
      rows: ['?.111','??.111','..?..11','2.??.1','22.??.1','22.??.','22.??'],
      preset: {
        fixed:'b4 w10 m3 p9 f6 b12 p10 m8 m3 w11 w6 f4 f5 b9 p8 p2 f5',
        portTypes:['wool','wheat','generic','brick','generic','wood','ore','generic','generic'],
      },
      ports: [[0,2,5],[0,3,5],[0,4,0],[2,6,5],[4,6,5],[3,0,3],[4,0,2],[6,0,3],[6,0,1]],
      islands: { terrain:'bbbffffmmmppppwww', numbers:[2,3,3,4,4,5,5,6,6,8,8,9,9,10,10,11,12] },
      hidden: { terrain:'..ggbbfpwwmm', numbers:[3,4,5,6,8,9,10,11,11,12] },
    },
    5: {
      rows: ['1.??.22','1.???.22','11.???.22','11.??.22','11.???.22','11.???.2','11.??.2'],
      ports: [[1,0,4],[0,5,5],[2,1,0],[1,6,2],[2,8,5],[3,0,3],[4,8,5],[4,8,1],[5,0,3],[5,7,3],[6,1,5]],
      robberOn:'field', portTypes: ['generic','wood','wool','wool','generic','ore','brick','wheat','generic','generic','generic'],
      fixed: 'f10 f9 w2 p6 w5 m12 w12 b4 p4 b8 m11 p5 f6 p3 w6 f3 m9 w4 b9 p8 b10 b11 m10 f8',
      hidden: { terrain:'...gggbbffppwwmmmd', numbers:[2,2,3,3,4,5,5,6,8,9,10,11,11,12] },
    },
  },
  desert: {
    3: {
      rows: ['1d.2','1d0.2','1d00..','.00.3','0000..','000.4','00.4'],
      preset: {
        fixedMain:'f4 b5 p6 m3 f10 f11 b6 w2 b9 m10 w9 f8 p8 p4',
        fixed:'g4 m8 f3 p12 w6 g5 w9 m5',
        portTypes:['wood','wheat','generic','generic','wool','ore','brick','generic'],
      },
      ports: [[1,2,5],[4,1,4],[4,3,5],[4,3,1],[4,0,2],[6,0,3],[6,0,1],[6,1,0]],
      main: { terrain:'bbbffffmmpppww', numbers:[2,3,4,4,5,6,6,8,8,9,9,10,10,11] },
      islands: { terrain:'fggmmpww', numbers:[3,4,5,5,6,8,9,12], protectGold:true },
    },
    4: {
      rows: ['1d0.2','1d00.2','1d000.2','.000..','0000.33','000...','.0.44'],
      preset: {
        fixedMain:'f5 b3 p6 m8 w10 f4 f10 b11 p9 b12 b6 w5 f8 p3 p11 m4 f9',
        fixed:'g10 m9 m11 w4 w8 b2 g5 p3 m6 w12',
        portTypes:['brick','generic','generic','wool','generic','wheat','ore','wood','generic'],
      },
      ports: [[0,2,0],[2,4,5],[2,4,1],[3,1,3],[4,3,1],[5,0,3],[5,0,1],[6,1,0],[6,1,2]],
      main: { terrain:'bbbbfffffmmppppww', numbers:[3,3,4,4,5,5,6,6,8,8,9,9,10,10,11,11,12] },
      islands: { terrain:'bggmmmpwww', numbers:[2,3,4,5,6,8,9,10,11,12], protectGold:true },
    },
    5: {
      rows: ['111.2222','11ddddd..','...0000..3','0000000..','0000000..4','00.....44','0.55.6.4'],
      pirate:[6,6],
      ports: [[2,6,0],[3,0,4],[3,2,4],[3,6,1],[4,0,4],[4,2,1],[4,4,2],[4,6,2],[5,0,3],[5,1,1],[6,0,2]],
      fixedMain: 'w2 f8 p9 f10 m4 f5 w10 b5 p10 f4 b8 p12 w3 b12 m6 b11 m3 w9 b9 m11 p6',
      fixed: 'g4 m6 b11 f12 w5 m3 b6 f5 p2 g10 m8 p11 f3 p8 w2 g4 w9',
    },
  },
  tribe: {
    3: {
      rows: ['11.222','.......','000000.3','000000.','000000.4','.......','55.666'],
      fixedMain: 'w6 f9 m11 b5 f6 m4 p10 b8 p4 w12 f5 p2 f11 w9 m3 p8 b10 w3',
      fixed: 'g m d m w p f d b b d g',
      pirate: [0,2],
      ports: [[0,0,4],[0,3,4],[2,7,5],[4,7,1],[6,0,2],[6,3,1]],
      cards: [[0,0,3],[0,5,0],[6,0,3],[6,5,0]],
      points: [[0,0,5],[0,3,5],[0,5,5],[2,7,0],[4,7,0],[6,0,1],[6,3,2],[6,5,1]],
    },
    5: {
      rows: ['11.22.33','.........','0000000000','000000000','0000000000','.........','44.55.66'],
      fixedMain: 'w3 b5 m11 p8 b4 f10 w4 b3 f8 m5 f11 p12 f5 w10 p5 b9 w2 p9 b10 f6 m4 w9 b8 f11 m3 p4 w6 f3 m6',
      fixed: 'd d g g p p d d m b w g',
      pirate: [6,2],
      ports: [[0,1,5],[0,3,4],[0,6,5],[0,7,5],[6,0,2],[6,1,1],[6,4,1],[6,6,2]],
      portTypes: ['wheat','generic','wood','generic','brick','wool','ore','generic'],
      cards: [[0,0,3],[0,4,5],[0,7,0],[6,0,3],[6,3,2],[6,7,0]],
      points: [[0,0,4],[0,1,4],[0,3,5],[0,4,4],[0,6,4],[6,1,2],[6,3,1],[6,4,2],[6,6,1],[6,7,1]],
    },
  },
  cloth: {
    3: {
      rows: ['00000','00..00','0..1...','.2..3.','...4..0','00..00','00000'],
      fixedMain: 'f4 p6 b5 p11 w8 w3 f12 f3 m9 w12 m2 b9 w2 p11 m4 p10 f6 m5 w10 b8',
      fixed: 'g d d g',
      villages: [[11,8],[10,9],[4,5],[6,3]],
      pirate: [3,5], robber:[2,0],
      ports: [[0,0,5],[0,3,4],[1,0,3],[1,5,0],[4,6,0],[5,0,3],[5,5,1],[6,1,2],[6,3,1]],
    },
    5: {
      rows: ['0000000','00....00','0..1.2..0','.3....4.','0..5.6..0','00....00','0000000'],
      fixedMain: 'f4 p6 b5 w12 b3 p11 w8 w3 f12 f3 m9 w11 p3 m8 m2 b9 w2 p11 m4 p10 f6 m5 f11 f8 w10 b6',
      fixed: 'd d g g d d',
      villages: [[2,5],[10,8],[4,9],[4,5],[6,12],[9,10]],
      pirate:[3,7], robber:[2,0],
      ports: [[0,0,5],[0,3,4],[0,5,4],[1,0,3],[1,7,0],[4,8,0],[5,0,3],[5,7,1],[6,1,2],[6,2,1],[6,5,1]],
    },
  },
};

// The map seed is public. Use only the host's private stream for discovery.
export function prepareFog(g) {
  const supplies = seaCharts.fog[Math.min(5,g.players.length)].hidden;
  g.private.fog = {
    tiles:shuffled(g.private,supplies.terrain).map((code) => chartTerrain[code]),
    numbers:shuffled(g.private,supplies.numbers),
  };
}

export function robberStarts(routes, count, setup, hexes) {
  if (routes === 'cloth' && count < 5 && setup === 'variable') return hexes.filter((h) => h.numberToken === 12);
  if (['tribe','wonders'].includes(routes) || routes === 'desert' && count > 4)
    return hexes.filter((h) => h.type === 'desert');
  return [];
}

// CN3083 pp. 13, 15 and 18. Draw only from the printed mainland.
// The desert wall, offshore islands, village numbers and rewards stay put.
function varyMainland(chart, main, stream) {
  const sites = main.filter((s) => s.code !== 'd');
  const terrain = shuffled(stream,sites.map((s) => s.code));
  const numbers = shuffled(stream,sites.map((s) => s.number));
  const tribe = chart.shuffleMain === 'tribe';
  const restricted = tribe ? [5,11,17] : chart.shuffleMain === 'wonders' ? [6,12] : [];
  const high = tribe ? [5,6,8,9] : [6,8];
  for (const site of sites) site.code = terrain.pop();
  for (const index of restricted) {
    const i = numbers.findIndex((n) => !high.includes(n));
    main[index].number = numbers.splice(i,1)[0];
  }
  for (const site of sites) if (!restricted.includes(main.indexOf(site))) site.number = numbers.pop();
}

function dealChart(chart, stream, add, hexes, vertices, edges) {
  const main = [], islands = [];
  const grid = chart.rows.map((row, r) => [...row].map((mark, col) => {
    const island = mark === '.' || mark === '?' ? null : mark === 'd' ? -1 : Number(mark);
    const site = { island, x:2*col+1-row.length, r, code:mark };
    if (island !== null && island >= 0) (island ? islands : main).push(site);
    return site;
  }));
  // Terrain and tokens are dealt separately. Choose an independent set
  // for the red discs before allocating any others, without reroll limits.
  function deal(sites, pool, protect) {
    const order = shuffled(stream, sites);
    const red = (n) => n === 6 || n === 8;
    const tokens = shuffled(stream, pool.numbers);
    const hot = tokens.filter(red), rest = tokens.filter((n) => !red(n));
    const selected = new Set();
    function choose(start) {
      if (selected.size === hot.length) return true;
      for (let i = start; i < order.length; i++) {
        const a = order[i];
        if ([...selected].some((b) => Math.abs(a.r - b.r) <= 1 &&
            Math.abs(a.x - b.x) + Math.abs(a.r - b.r) === 2)) continue;
        selected.add(a);
        if (choose(i+1)) return true;
        selected.delete(a);
      }
      return false;
    }
    if (chart.hidden || (protect && !pool.protectGold)) {
      // Only scenarios 1 and 4 require red separation here. Four Islands
      // protects forest and pasture production, Fog Islands has no filter.
      for (const site of sites) site.number = tokens.pop();
    } else {
      if (!choose(0)) throw Error('No valid red disc placement');
      for (const site of sites) site.number = (selected.has(site) ? hot : rest).pop();
    }
    const restricted = (k) => pool.protectGold ? k === 'g' : protect && (k === 'f' || k === 'p');
    const terrain = shuffled(stream,pool.terrain).filter((k) => k !== 'd');
    const preferred = terrain.filter(restricted);
    const other = terrain.filter((k) => !restricted(k));
    for (const site of shuffled(stream,sites)) {
      const eligible = pool.protectGold ? !red(site.number) : site.number >= 4 && site.number <= 10;
      if (!site.number) site.code = 'd';
      else if (preferred.length && eligible) site.code = preferred.pop();
      else site.code = other.pop();
    }
  }
  function fixed(sites, tokens) {
    tokens.split(' ').forEach((token,i) => {
      sites[i].code = token[0];
      sites[i].number = Number(token.slice(1));
    });
  }
  if (chart.fixedMain) fixed(main,chart.fixedMain);
  else if (main.length) deal(main,chart.main,false);
  if (chart.shuffleMain) varyMainland(chart,main,stream);
  if (chart.fixed != null) {
    if (islands.length) fixed(islands,chart.fixed);
  } else deal(islands,chart.islands,!chart.main && !chart.hidden);
  for (const row of grid) for (const site of row) {
    site.id = hexes.length;
    site.sides = add(site.x, site.r-3, site.island, site.code, site.number);
    if (chart.villages && site.island > 0) {
      // Each village occupies the north or south corner of an unnumbered island.
      const [top,bottom] = chart.villages[site.island-1];
      for (const [side,number] of [[4,top],[1,bottom]]) {
        const i = site.sides[side].vertexIds.find((j) => site.sides[side+1].vertexIds.includes(j));
        vertices[i].village = {number,left:5,partners:[]};
      }
    }
  }
  const belt = hexes.filter((h) => h.island === -1);
  if (chart.offBoard) {
    for (const h of hexes) h.hasRobber = false;
  } else if (chart.shuffleMain === 'cloth') {
    hexes.find((h) => h.numberToken === 12).hasRobber = true;
  } else if (chart.robber) {
    const id = grid[chart.robber[0]][chart.robber[1]].id;
    for (const h of hexes) h.hasRobber = h.id === id;
  } else if (belt.length) {
    const start = belt.length === 3 ? 1 : draw(stream,belt.length);
    belt.forEach((h,i) => { h.hasRobber = i === start; });
  } else if (!hexes.some((h) => h.hasRobber))
    hexes.find((h) => h.numberToken === 12 && (!chart.robberOn || h.type === chart.robberOn)).hasRobber = true;
  for (const e of edges) if (e.land.length === 1 && !e.sea.length && !e.fog) e.frame = true;
  const sideAt = ([r,c,d]) => grid[r][c].sides[d];
  function cornerAt([r,c,d]) {
    const a = sideAt([r,c,d]), b = sideAt([r,c,(d+1)%6]);
    return vertices[a.vertexIds.find((j) => b.vertexIds.includes(j))];
  }
  if (chart.patrol) {
    chart.patrol.forEach(([r,c],i) => { hexes[grid[r][c].id].patrol = i; });
    if (chart.safe) hexes[grid[chart.safe[0]][chart.safe[1]].id].safe = true;
    chart.stations.forEach(([start,ship,beach,fort],i) => {
      cornerAt(start).station = {index:i,ship:sideAt(ship).id,beach:cornerAt(beach).id,fort:cornerAt(fort).id};
    });
  }
  if (chart.wall) {
    // A corner is the shared endpoint of two consecutive sides.
    for (const key of ['wall','bridge','lighthouse']) for (const [r,c,d] of chart[key] ?? []) {
      const a = sideAt([r,c,d]), b = sideAt([r,c,(d+1)%6]);
      const {id:i} = cornerAt([r,c,d]);
      vertices[i].wonderSite = key;
      if (key !== 'wall') for (const j of [...a.vertexIds,...b.vertexIds])
        if (j !== i) vertices[j].reserved = true;
    }
  }
  if (chart.cards || chart.wall) {
    const deserts = hexes.filter((h) => h.type === 'desert');
    const robber = deserts[draw(stream,deserts.length)];
    for (const h of deserts) h.hasRobber = h === robber;
    for (const tile of chart.cards ?? []) sideAt(tile).reward = 'card';
    for (const tile of chart.points ?? []) sideAt(tile).reward = 'point';
  }
  const ports = ['wood','wool','wheat','brick','ore'];
  if (chart.ports.length === 11) ports.push('wool');
  while (ports.length < chart.ports.length) ports.push('generic');
  (chart.portTypes ?? shuffled(stream,ports)).forEach((type,i) => {
    const e = sideAt(chart.ports[i]);
    if (chart.cards) {
      e.reward = type;
      return;
    }
    e.port = type;
    for (const v of e.vertexIds) vertices[v].harbor = { type };
  });
  return chart.pirate ? grid[chart.pirate[0]][chart.pirate[1]].id : null;
}

// Each printed board supplies the position of every tile, starting
// harbor, and delivery point. Blind stacks are dealt separately.
function explorerMap(chart,stream,add,hexes,vertices) {
  const pool = shuffled(stream,[...chart.pool]);
  const grid = chart.rows.map((row,i) => [...row].map((code,j) => {
    if (code===' ') return null;
    const region = code==='P' ? 'parrot' : code==='G' ? 'goose' : null;
    const land = !region && code!=='.' && code!=='C';
    const type = region ? '?' : land ? (code==='*' ? pool.pop() : code) : '.';
    const n = chart.numbers[i][j];
    const ring = add(2*j+chart.offsets[i],i,land?0:null,type,Array.isArray(n)?n[0]:n);
    const h = hexes.at(-1);
    if (Array.isArray(n)) h.numbers = n;
    if (region) h.region = region;
    if (code==='C') h.council = true;
    if (i===Math.floor(chart.rows.length/2) && j===row.length-1) h.frameSea = true;
    return ring;
  }));
  const vertex = ([r,c,d]) => {
    const ring = grid[r][c];
    return vertices[ring[d].vertexIds.find((i) => ring[(d+1)%6].vertexIds.includes(i))];
  };
  for (const location of chart.harbors) vertex(location).launchSite = true;
  for (const location of chart.anchors) vertex(location).anchor = true;
  if (!chart.starts) return {};
  const edge = ([r,c,d]) => grid[r][c][d].id;
  return {starts:chart.starts.map(({town,harbor,road,ship,hand}) => ({
    town:vertex(town).id,harbor:vertex(harbor).id,road:edge(road),ship:edge(ship),hand
  }))};
}
