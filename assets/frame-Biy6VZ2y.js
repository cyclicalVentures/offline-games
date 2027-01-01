var e={code:`// Integer lattice for point-up hexes. A step is sqrt(3)/2 horizontally and 1/2 vertically.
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
  const types = chart || cargo || cities || routes?.traders ? chartTerrain
    : { f, p, w, m, b, d: 'desert', g: 'gold' };
  const mirror = !chart && !cargo && !cities && !routes?.traders;
  const across = mirror && draw(stream, 2) ? -1 : 1;
  const down = mirror && draw(stream, 2) ? -1 : 1;
  const invert = !chart && !cargo && !cities && !routes?.traders && draw(stream, 2);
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
  if (routes?.traders) return routes.deal(stream,draw,shuffled,add,hexes,vertices,edges,options);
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
  ports.forEach((type, i) => {
    const e = perimeter[Math.floor((i * perimeter.length) / ports.length)];
    for (const v of e.vertexIds) vertices[v].harbor = { type };
    e.port = type;
  });
  return {hexes,vertices,edges};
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

// CN3081 pp. 3, 11 and CN3082 pp. 1, 4. Hexes are indexed by row from
// the top left. Follow the illustrated inward spiral from the NE corner.
const islandSpiral = [2,1,0,3,7,12,16,17,18,15,11,6,5,4,8,13,14,10,9];
const extendedSpiral = [2,1,0,3,7,12,18,23,27,28,29,26,22,17,11,6,5,4,8,13,19,24,25,21,16,10,9,14,20,15];
const islandDiscs = [5,2,6,3,8,10,9,12,11,4,8,10,9,4,5,6,3,11];

// The extension shows the quantities and the backs, but no key relating
// the two. Require a full set in printed order. Never infer an ordering.
export function readTraderDiscs(input) {
  if (typeof input!=='string' || input.length>150) return null;
  const fields = input.trim().split(/[\\s,]+/);
  if (fields.length!==28 || fields.some(n=>!/^([2-689]|1[012])$/.test(n))) return null;
  const discs = fields.map(Number);
  for (const face of [2,3,4,5,6,8,9,10,11,12])
    if (discs.filter(n=>n===face).length!==(face===2 || face===12 ? 2 : 3)) return null;
  return discs;
}

// Follow the outside edges clockwise, starting at the NW side of hex 0.
// Each long piece spans five edges. Keep its piers together when shuffling.
function traderFrame(big,first,edges,vertices,shuffle,fishing) {
  const coast = edges.filter(e=>e.land.length===1);
  const rim = [first];
  while (rim.length<coast.length)
    rim.push(coast.find(e=>e.vertexIds[0]===rim.at(-1).vertexIds[1]));
  const dock = (offset,type) => {
    const edge = rim[offset];
    edge.port = type;
    for (const id of edge.vertexIds) vertices[id].harbor = {type};
  };
  const slots = big ? [0,5,12,19,24,31] : [0,5,10,15,20,25];
  const inserts = [10,17,29,36];
  const pieces = [['generic'],['wood'],['ore'],['generic','brick'],['generic','wheat'],['generic','wool']];
  let frame,extra;
  if (fishing) {
    // Match the six (eight with inserts) highlighted notches. Shuffle
    // within each frame shape so the piers and notches travel together.
    const twoPorts = big ? [1,4,5] : [0,2,4];
    const singles = shuffle(pieces.slice(0,3)), doubles = shuffle(pieces.slice(3));
    frame = slots.map((_,i)=>(twoPorts.includes(i) ? doubles : singles).pop());
    const piers = shuffle(['generic','wool']);
    extra = big ? [null,piers[0],null,piers[1]] : [];
  } else {
    // A short piece with a pier cannot share a corner with the next port.
    do {
      frame = shuffle(pieces);
      extra = big ? shuffle(['generic','wool',null,null]) : [];
    } while (extra.some((type,i)=>type && frame[slots.indexOf((inserts[i]+2)%rim.length)].length===2));
  }
  frame.forEach(([a,b],i)=>{
    const start = slots[i];
    dock(start+(b ? 0 : 2),a);
    if (b) dock(start+3,b);
  });
  extra.forEach((type,i)=>{ if (type) dock(inserts[i]+1,type); });
  if (!fishing) return;
  // Each ground occupies two consecutive edges and pays all three sites.
  const numbers = shuffle(big ? [4,5,5,6,8,9,9,10] : [4,5,6,8,9,10]);
  const notches = big ? [3,6,10,15,22,25,29,32] : [1,8,11,18,21,28];
  return notches.map((i,k)=>{
    const [outer,joint] = rim[i].vertexIds;
    const ids = [outer,joint,rim[i+1].vertexIds[1]];
    const number = numbers[k];
    for (const id of ids) vertices[id].ground = number;
    return {ids,number};
  });
}

// CN3089 pp. 11–12 and CN3090 p. 6. An outlet is a bridge site even at
// the coast. Sides run clockwise from east, independent of the frame.
function riverTiles(big,draw) {
  const courses = big ? [
    [[13,19,24,28],'mbpd',2],
    [[8,4,1],'mbd',4],
    [[15,16,17],'mpp',5],
  ] : [
    [[3,8,13,17],'mbpd',2],
    [[5,10,15],'mbd',0],
  ];
  const robber = courses[draw(2)][0].at(-1);
  const fixed = {};
  courses.forEach(([path,types,mouth],index)=>{
    path.forEach((id,i)=>{
      fixed[id] = {code:types[i],river:index+1,hasRobber:id===robber,next:path[i+1],mouth};
    });
  });
  return {fixed,remaining:big ? 'ffffffwwwwwwpppbbbmm' : 'ffffwwwwppbm'};
}

function mainlandTiles(big,fixed) {
  return {fixed,remaining:big ? 'ffffffppppppwwwwwwbbbbbmmmmm' : 'ffffppppwwwwbbbmmm'};
}

// Both standalone variants in CN3089 p. 4 retain the entire base
// island, including the deserts. Use CN3081 p. 11 and CN3082 p. 4.
function variantTiles(big) {
  const tiles = mainlandTiles(big,{});
  tiles.remaining += big ? 'dd' : 'd';
  return tiles;
}

// CN3089 p. 9 and CN3090 p. 5. Choose the lakes without replacement
// before dealing any terrain or discs. No interior position is excluded.
function fishingTiles(big,shuffle) {
  const inside = shuffle(big ? [4,5,8,9,10,13,14,15,16,19,20,21,24,25] : [4,5,8,9,10,13,14]);
  const fixed = {[inside[0]]:{code:'d',lake:[2,3,11,12]}};
  if (big) fixed[inside[1]] = {code:'d',lake:[4,10]};
  return mainlandTiles(big,fixed);
}

// CN3089 pp. 13–14 and CN3090 p. 7. Both printed extension sites face
// the same way. Start on the radial edges at NW, NE and south.
function wateringHoles(big) {
  const ids = big ? [8,21] : [9];
  return mainlandTiles(big,Object.fromEntries(ids.map(id=>[id,{code:'d',watering:true}])));
}
function markWateringHole(h,sides,vertices,edges) {
  h.watering = true;
  for (const i of [4,0,2]) {
    const corner = sides[i].vertexIds.find(v=>sides[(i+5)%6].vertexIds.includes(v));
    const v = vertices[corner];
    v.spoke = v.adjacentEdgeIds.find(k=>!edges[k].land.includes(h.id));
  }
}

// CN3089 pp. 15, 18 and CN3090 pp. 8–9. Both setup diagrams give the
// faces directly. The extension's attack example illustrates a roll,
// while the setup diagram fixes the two castles on the central row.
function attackDeal(big) {
  const rows = big ? [
    [12,9,3], [4,5,10,8], [5,11,6,3,'d'], ['c',8,10,4,6,'c'],
    ['d',3,8,11,9], [6,4,9,10], [2,5,11],
  ] : [
    [3,8,'d'], [9,4,5,10], [12,6,10,8,11], [4,9,3,5], ['c',6,2],
  ];
  // Numbered coasts only, clockwise from the 4 or the western 5.
  const coast = big ? [7,3,0,1,2,6,22,26,29,28,27,23] : [12,7,3,0,1,6,11,15,18,17];
  return (stream,random,shuffled,add,hexes,vertices,edges) => {
    const shuffle = values=>shuffled(stream,values);
    const outer = shuffle(big ? 'bbbfffppwwmm' : 'bbffpppwwm');
    const inner = shuffle(big ? 'bbffpppwwwwmmm' : 'bfpwwmm');
    let first;
    rows.forEach((row,r)=>row.forEach((face,c)=>{
      const id = hexes.length;
      const order = coast.indexOf(id)+1;
      const number = typeof face==='number' ? face : null;
      const terrain = number ? (order ? outer : inner).pop() : 'd';
      const sides = add(2*c+1-row.length,r-Math.floor(rows.length/2),0,terrain,number);
      if (!id) first = sides[4];
      const tile = hexes[id];
      tile.hasRobber = false;
      if (face==='c') {
        tile.castle = true;
        for (const side of sides) side.castle = true;
      } else if (order) {
        tile.coastOrder = order;
        tile.raiders = Number(number===2 || number===12);
      }
    }));
    traderFrame(big,first,edges,vertices,shuffle,false);
    return {hexes,vertices,edges};
  };
}

// Returns only a setup recipe. The game saves the resulting graph, so
// resuming a table never reruns setup or asks for any discs.
export function traderSetup(mode,count,backs) {
  const big = count>4;
  if (mode==='barbarian-attack')
    return {traders:mode,needsDiscs:false,ready:true,deal:attackDeal(big)};
  const rivers = mode==='rivers';
  const fishing = mode==='fishing';
  const variant = mode==='friendly' || mode==='harbors';
  if (!rivers && !fishing && !variant && mode!=='merchant-trains') throw new RangeError('Unknown island setup');
  const discs = big ? readTraderDiscs(backs) : rivers ? islandDiscs.filter(n=>n!==2) : islandDiscs;
  function deal(stream,random,shuffled,add,hexes,vertices,edges,options) {
    const shuffle = values=>shuffled(stream,values);
    const {fixed,remaining} = rivers ? riverTiles(big,n=>random(stream,n)) :
      fishing ? fishingTiles(big,shuffle) : variant ? variantTiles(big) : wateringHoles(big);
    const pool = shuffle(remaining);
    const sides = [];
    const rows = big ? [3,4,5,6,5,4,3] : [3,4,5,4,3];
    rows.forEach((width,r)=>{
      for (let c=0;c<width;c++) {
        const id = hexes.length, tile = fixed[id];
        sides.push(add(2*c+1-width,r-Math.floor(rows.length/2),0,tile?.code ?? pool.pop()));
        hexes[id].hasRobber = !!tile?.hasRobber;
      }
    });
    if (variant) {
      const deserts = hexes.filter(h=>h.type==='desert');
      const start = deserts.find(h=>h.id===options?.robber) ?? deserts[0];
      start.hasRobber = true;
    }
    for (const [key,tile] of Object.entries(fixed)) {
      const h = hexes[key];
      if (tile.lake) {
        h.lake = tile.lake;
        continue;
      }
      if (tile.watering) {
        markWateringHole(h,sides[key],vertices,edges);
        continue;
      }
      const outlet = tile.next==null ? sides[key][tile.mouth] : sides[key].find(e=>e.land.includes(tile.next));
      outlet.crossing = true;
      Object.assign(h,{river:tile.river,outlet:outlet.id});
    }
    // An incomplete 5–6 preview has no numbers. Creation checks ready.
    let next = 0;
    for (const id of big ? extendedSpiral : islandSpiral) {
      const h = hexes[id];
      if (!discs || h.type==='desert') continue;
      h.numberToken = discs[next++];
      if (rivers && !big && h.numberToken===12) h.dual = true;
    }
    const grounds = traderFrame(big,sides[0][4],edges,vertices,shuffle,fishing);
    return grounds ? {hexes,vertices,edges,grounds} : {hexes,vertices,edges};
  }
  return {traders:mode,needsDiscs:big,chooseDesert:variant && big,ready:!!discs,deal};
}

// Rules and highlights share these predicates. Actions carry only IDs and choices.
// The host looks up the seat, turn, prices, targets, payouts and score on its board.
export const goods = ['wood', 'brick', 'wool', 'wheat', 'ore'];
export const costs = {
  road: { wood: 1, brick: 1 },
  bridge: { wood: 1, brick: 2 },
  ship: { wood: 1, wool: 1 },
  settlement: { wood: 1, brick: 1, wheat: 1, wool: 1 },
  city: { wheat: 2, ore: 3 },
  card: { wheat: 1, wool: 1, ore: 1 },
};
export const byId = (g, id) => g.players.find((p) => p.id === id);
export const canPay = (p, cost) => Object.entries(cost).every(([k, n]) => p.resources[k] >= n);
export const visiblePoints = (p) => p.settlementsBuilt + 2 * p.citiesBuilt + (p.hasLongestRoad ? 2 : 0)
  + (p.hasLargestArmy ? 2 : 0) + (p.islandValue ?? 2) * p.islands.length + (p.strongestPorts ? 2 : 0)
  + (p.defenses ?? 0) + 2 * (p.metropolises ?? 0) + (p.progressPoints ?? 0)
  + (Number.isInteger(p.merchant) ? 1 : 0) + (p.catches?.length ?? 0) + (p.seaPoints ?? 0)
  + Math.floor((p.fabric ?? 0) / 2) + (p.trainPoints ?? 0) + (p.wealthPoints ?? 0)
  + Math.floor((p.prisoners ?? 0)/2) - (p.occupiedPoints ?? 0)
  + (p.missionPoints ?? 0) + (p.deliveries ?? 0) + Number(p.wagon?.level===5);
export const score = (p) => visiblePoints(p) + (p.finalCardPoints ?? p.devCards.filter((card) => card === 'victory_point').length);

// CN3081 pp. 6, 9. These 2025 islands use the base development deck.
// Attack and the cargo campaign each have their own card timing.
export function traderBaseCards(g) {
  return g.settings?.tradersEdition===2025 &&
    ['friendly','harbors','fishing','rivers','merchant-trains'].includes(g.scenario);
}

function updatePorts(g) {
  let holder = g.players.find((p) => p.strongestPorts);
  for (const p of g.players) p.portPoints = 0;
  for (const v of g.vertices) {
    if (!v.harbor || !v.building) continue;
    byId(g, v.building.playerId).portPoints += v.building.type === 'city' ? 2 : 1;
  }
  for (const p of g.players) {
    if (p.portPoints > (holder?.portPoints ?? 2)) holder = p;
  }
  for (const p of g.players) p.strongestPorts = holder === p;
}

const mobileKnights = (g) => g.scenario === 'knights' || g.scenario === 'cities-knights';
const defenseGame = (g) => g.scenario === 'watch' || mobileKnights(g);

export function actor(g) {
  if (g.council) return g.council.queue[0];
  if (g.phase === 'fish_choice') return g.haul[0].id;
  if (g.phase === 'fleet_choice') return g.defenders[0];
  if (g.phase === 'progress_choice') return g.progressChoice.id;
  if (g.phase === 'raid_choice') return g.raidChoices[0].id;
  if (g.phase === 'retreat') return g.retreat.knight.playerId;
  if (g.phase === 'special_building') return g.specialBuildOrder[g.specialBuildIndex];
  if (g.phase === 'gold') return g.gold[0];
  if (g.phase === 'discard') return g.pendingDiscarders[0];
  if (g.settings.gameMode === 'hotseat' && g.pendingTradeOffer) {
    const offer = g.pendingTradeOffer;
    return g.turnOrder.find((id) => id !== offer.fromPlayerId && !offer.rejectedByPlayerIds.includes(id))
      ?? g.currentPlayerId;
  }
  return g.currentPlayerId;
}

export function newIsland(g, p, v) {
  return !['fog','fleet'].includes(g.settings?.routes) && v.island > 0 && !p.homeIslands?.includes(v.island) && !p.islands.includes(v.island);
}
export const conquered = (g,ids) => g.scenario==='barbarian-attack' && ids.some((i) => g.hexes[i].raiders===3);
function expeditionLocked(g,id,indices) {
  return indices.some((i) => {
    const h = g.hexes[i];
    return (h.type==='gold' && !h.numberToken) || (h.farm && !h.crew.includes(id));
  });
}
export function canSettle(g, id, v) {
  if (g.vessels && expeditionLocked(g,id,v.adjacentHexIds)) return false;
  if (v.blocked || v.plaza || conquered(g,v.adjacentHexIds)) return false;
  if (v.island === null || v.building || v.knight || v.adjacentVertexIds.some((i) => g.vertices[i].building)) return false;
  if (g.settings?.routes === 'fleet' && v.island !== 0) {
    const p = byId(g,id);
    return v.id === p.beach && p.line.length >= p.beachDistance;
  }
  if (['tribe','cloth'].includes(g.settings?.routes) && !v.adjacentHexIds.some((i) => g.hexes[i].numberToken)) return false;
  if (g.vessels && g.phase==='initial_settlement' && g.initialPlacementRound===1 &&
      (!v.launchSite || !v.adjacentEdgeIds.some((i) => g.edges[i].sea.length && g.edges[i].vertexIds.every((j) =>
        g.vertices[j].adjacentHexIds.every((k) => g.hexes[k].type!=='fog'))))) return false;
  if ((g.vessels || g.scenario === 'voyage') && v.adjacentHexIds.some((i) => g.hexes[i].type === 'fog')) return false;
  if (g.phase === 'initial_settlement' && (v.wonderSite || v.reserved)) return false;
  if (g.phase === 'initial_settlement' && g.settings?.routes === 'fog') return v.island > 0;
  if (g.phase === 'initial_settlement') return (v.island === 0 || ['archipelago','world'].includes(g.settings?.routes)) &&
    (g.scenario !== 'voyage' || g.initialPlacementRound === 2 || v.adjacentEdgeIds.some((i) => g.edges[i].sea.length));
  return v.adjacentEdgeIds.some((i) => g.edges[i].road?.playerId === id ||
    (g.scenario !== 'voyage' && g.edges[i].ship?.playerId === id));
}
export function canLink(g, id, edge, kind, removed) {
  if (!edge || edge.blocked || edge.road || edge.ship || conquered(g,edge.land)) return false;
  if (g.vessels && (kind!=='road' || edge.fog?.length || expeditionLocked(g,id,edge.land))) return false;
  if (kind==='bridge') {
    if (g.scenario!=='rivers' || !edge.crossing || g.phase!=='action' || g.freeRoadsRemaining) return false;
    kind = 'road';
  } else if (edge.crossing) return false;
  if (kind === 'road' ? !edge.land.length : (!edge.sea.length && !edge.frame) || edge.sea.includes(g.pirate)) return false;
  if (g.settings?.routes === 'fleet' && !mainCoast(g,edge)) {
    if (kind !== 'ship') return false;
    const p = byId(g,id);
    return !!fleetRoute(g,p,edge,removed);
  }
  if (g.scenario === 'voyage' && kind === 'road' && edge.land.every((i) => g.hexes[i].type === 'fog')) return false;
  if (g.phase === 'initial_road') return edge.vertexIds.includes(g.startVertex) &&
    (g.scenario !== 'voyage' || kind === (g.initialPlacementRound === 1 ? 'ship' : 'road'));
  if (g.scenario === 'voyage' && kind === 'ship') return byId(g, id).shipsBuilt < 3 &&
    edge.vertexIds.some((i) => g.vertices[i].island === 0 && g.vertices[i].building?.playerId === id);
  return edge.vertexIds.some((i) => {
    const v = g.vertices[i];
    if (g.vessels && v.neutral) return false;
    if (v.building) return v.building.playerId === id;
    if (v.knight && v.knight.playerId !== id) return false;
    return v.adjacentEdgeIds.some((j) => j !== removed && g.edges[j][kind]?.playerId === id);
  });
}
export function openShip(g, id, edge) {
  if (g.scenario === 'voyage' || g.phase !== 'action' || g.pendingTradeOffer || g.freeRoadsRemaining ||
      g.currentPlayerId !== id || g.movedShip || edge?.ship?.playerId !== id ||
      g.newShips.includes(edge.id) || edge.sea.includes(g.pirate)) return false;
  if (g.settings?.routes === 'fleet') {
    const p = byId(g,id);
    if (p.line.includes(edge.id) && (p.line.at(-1) !== edge.id || !p.layers ||
        p.launch == null && (edge.ship.warship || edge.id === p.line[0]))) return false;
  }
  // An opponent can cut the scoring trail without opening a physical end.
  // Follow our ships through such a junction even when routeLength stops there.
  const owns = (i) => g.vertices[i].building?.playerId === id || g.vertices[i].village?.partners.includes(id);
  const links = (i) => g.vertices[i].adjacentEdgeIds.filter((j) =>
    j !== edge.id && g.edges[j].ship?.playerId === id).map((j) =>
    g.edges[j].vertexIds.find((v) => v !== i));
  if (edge.vertexIds.some((i) => !owns(i) && !links(i).length)) return true;

  // A loop without a building can open anywhere. With one building,
  // it can open only beside that building. Search around the other side
  // of the loop without passing through a friendly building.
  function walk(i, path, goal) {
    if (path.has(i)) return false;
    const next = new Set(path).add(i);
    return goal(i,next) || (!owns(i) && links(i).some((j) => walk(j,next,goal)));
  }
  const [a,b] = edge.vertexIds;
  if (!links(a).some((j) => walk(j,new Set([a]),(k) => k === b))) return false;
  // Even a circular link stays closed if it lies on a simple path between
  // two buildings outside the loop. Each end must reach a distinct building
  // without reusing a junction from the other end's path.
  return !walk(a,new Set([b]),(i,path) => {
    if (!owns(i)) return false;
    path.delete(b);
    return walk(b,path,owns);
  });
}

// A trail may visit a junction again but cannot reuse a segment. An opponent
// interrupts the trail. Changing transport requires a building of your own.
export function routeLength(g, id) {
  let best = 0;
  const used = new Set();
  function visit(i, previous, length=0) {
    best = Math.max(best, length);
    const v = g.vertices[i];
    if (previous && (v.building ?? v.knight) && (v.building ?? v.knight).playerId !== id) return;
    for (const j of v.adjacentEdgeIds) {
      const e = g.edges[j];
      if (used.has(j) || (e.road ?? e.ship)?.playerId !== id || (e.ship && g.scenario === 'voyage')) continue;
      const kind = e.road ? 'road' : 'ship';
      if (previous && previous !== kind && !v.building) continue;
      used.add(j);
      visit(e.vertexIds[0] === i ? e.vertexIds[1] : e.vertexIds[0], kind, length + (e.road && e.wagon ? 2 : 1));
      used.delete(j);
    }
  }
  for (const v of g.vertices) visit(v.id);
  return best;
}
export function awardRoutes(g) {
  if (g.vessels || g.scenario==='trade-wagons' || ['cloth','fleet'].includes(g.settings?.routes)) return;
  for (const p of g.players) p.route = routeLength(g, p.id);
  const length = Math.max(...g.players.map((p) => p.route));
  const leaders = g.players.filter((p) => p.route === length && length >= 5);
  const winner = leaders.length === 1 ? leaders[0] : leaders.find((p) => p.id === g.longestRoadPlayerId);
  g.longestRoadPlayerId = winner?.id ?? null;
  g.longestRoadLength = length;
  for (const p of g.players) p.hasLongestRoad = p === winner;
}

export function victims(g, id, target) {
  const owners = target === null ? [] : g.hexes[target].type === 'sea'
    ? g.edges.filter((e) => e.sea.includes(target)).map((e) => e.ship?.playerId)
    : g.vertices.filter((v) => v.adjacentHexIds.includes(target)).map((v) => v.building?.playerId);
  return g.players.filter((p) => p.id !== id && owners.includes(p.id) &&
    (g.scenario !== 'friendly' || visiblePoints(p) > 2));
}
export function canRaid(g, target) {
  if (g.settings?.routes === 'fleet') return false;
  if (g.settings?.routes === 'wonders' && (target === null || g.hexes[target]?.type === 'sea')) return false;
  if (g.settings?.routes === 'cloth' && (target === null || g.hexes[target]?.type === 'sea') &&
      !g.vertices.some((v) => v.village?.partners.includes(g.currentPlayerId))) return false;
  if (target === null) return (g.scenario === 'twin-isles' || g.scenario === 'voyage' || !!g.settings?.routes) &&
    g.pirate !== null;
  const tile = Number.isInteger(target) && g.hexes[target];
  if (!tile || tile.type === 'fog') return false;
  if (['tribe','cloth'].includes(g.settings?.routes) && tile.type !== 'sea' && !tile.numberToken) return false;
  if (g.scenario === 'voyage') return tile.type === 'sea' && target !== g.pirate;
  if (g.scenario !== 'friendly') return !tile.hasRobber && target !== g.pirate;
  // Only public points count, even on the host. A blocked desert can be
  // selected (or retained) only if there is nowhere else to go.
  const allowed = (h) => !h.hasRobber && !g.vertices.some((v) => v.building &&
    v.adjacentHexIds.includes(h.id) && visiblePoints(byId(g, v.building.playerId)) <= 2);
  return allowed(tile) || (tile.type === 'desert' && !g.hexes.some(allowed));
}

const yieldType = { forest: 'wood', hill: 'brick', field: 'wheat', mountain: 'ore', pasture: 'wool' };
const reject = (error) => ({ valid: false, error });
function record(g, id, text) {
  g.log.push({ timestamp: Date.now(), playerId: id, text });
}
function transfer(g, p, key, n) {
  g.bank[key] -= n;
  p.resources[key] += n;
}
function pay(g, p, cost) {
  for (const [key, n] of Object.entries(cost)) transfer(g, p, key, -n);
}
function advanceSetup(g) {
  g.startVertex = null;
  g.initialPlacementIndex += g.initialPlacementRound === 2 ? -1 : 1;
  if (g.initialPlacementIndex === g.turnOrder.length && g.initialPlacementRound === 1) {
    g.initialPlacementRound = 2;
    --g.initialPlacementIndex;
  }
  if (g.initialPlacementIndex < 0 && g.settings?.routes === 'cloth') {
    g.initialPlacementRound = 3;
    g.initialPlacementIndex = 0;
  }
  if (g.initialPlacementIndex < 0 || g.initialPlacementIndex === g.turnOrder.length) {
    g.phase = 'roll';
    g.status = 'playing';
    g.currentPlayerId = g.turnOrder[0];
  } else {
    g.phase = 'initial_settlement';
    g.currentPlayerId = g.turnOrder[g.initialPlacementIndex];
  }
}

// The paired action is a new turn for purchases, cards and ship movement.
// Keep the roller on the board so a handoff or reload can advance from it.
function endPair(g, p) {
  p.devCardPlayedThisTurn = false;
  p.devCardsBoughtThisTurn = [];
  g.movedShip = false;
  g.newShips = [];
  g.lastDiceRoll = null;
  const nextRoll = g.pairLead != null;
  const lead = g.turnOrder.indexOf(g.pairLead ?? p.id);
  g.pairLead = nextRoll ? null : p.id;
  g.settings.maritimeOnly = !nextRoll;
  g.currentPlayerId = g.turnOrder[(lead + (nextRoll ? 1 : 3)) % g.turnOrder.length];
  g.phase = nextRoll ? 'roll' : 'action';
  record(g, p.id, nextRoll ? 'finished the paired turn' : 'passed to the second player');
}
function goldPhase(g) {
  g.phase = g.gold.length && goods.some((k) => g.bank[k]) ? 'gold' : 'action';
  if (g.phase !== 'gold') g.gold = [];
}

// Each route reaches at most one new tile. Only revealed sides contribute
// to the road and shipping graphs. The host draws a disc only for production.
function discover(g,p,edge) {
  if (g.settings?.routes !== 'fog') return;
  const index = edge.vertexIds.flatMap((i) => g.vertices[i].adjacentHexIds)
    .find((i) => g.hexes[i].type === 'fog');
  if (index == null) return;
  const h = g.hexes[index];
  h.type = g.private.fog.tiles.pop();
  const sea = h.type === 'sea';
  if (!sea) h.island = 0;
  for (const side of g.edges) {
    if (!side.fog?.includes(index)) continue;
    side.fog = side.fog.filter((i) => i !== index);
    if (!side.fog.length) delete side.fog;
    side[sea ? 'sea' : 'land'].push(index);
    if (!sea) {
      if (side.land.length === 1 && !side.sea.length && !side.fog) side.frame = true;
      for (const i of side.vertexIds) g.vertices[i].island ??= 0;
    }
  }
  const resource = yieldType[h.type];
  let label = h.type;
  if (resource || h.type === 'gold') {
    h.numberToken = g.private.fog.numbers.pop();
    if (h.type === 'gold') {
      g.gold.push(p.id);
      goldPhase(g);
    } else if (g.bank[resource]) {
      transfer(g,p,resource,1);
      label += ' · +1 ' + resource;
    }
  }
  g.discovery = {index,label};
  record(g,p.id,'discovered ' + label);
}
// Face-down coastal cards come out of the host deck at setup. The board
// contains only the public marker until the winning ship reaches that edge.
export function prepareTribe(g,deck) {
  g.private.coastalCards = {};
  for (const e of g.edges) if (e.reward === 'card') g.private.coastalCards[e.id] = deck.pop();
  g.devCardDeckCount = deck.length;
  for (const p of g.players) Object.assign(p,{seaPoints:0,heldPorts:[]});
}
export function prepareWorld(g,shuffle) {
  const ports = goods.concat(Array(5).fill('generic'));
  if (g.players.length > 4) ports.push('wool');
  g.private.portStack = shuffle(g.private,ports);
  g.phase = 'place_port';
  g.portDraw = g.private.portStack.pop();
  for (const p of g.players) p.islandValue = 1;
}
export function portSites(g,id) {
  return g.edges.filter((e) => e.land.length === 1 && !e.port &&
    e.vertexIds.every((i) => !g.vertices[i].harbor) &&
    (g.settings?.routes === 'world' || e.vertexIds.some((i) => g.vertices[i].building?.playerId === id)));
}
function offerPort(g,p) {
  if (p.heldPorts?.length && portSites(g,p.id).length) g.phase = 'place_port';
}
function claimCoast(g,p,edge) {
  const reward = edge.reward;
  if (!reward || g.settings?.routes !== 'tribe') return;
  delete edge.reward;
  if (reward === 'point') {
    ++p.seaPoints;
    record(g,p.id,'collected 1 point');
  } else if (reward === 'card') {
    p.devCardsBoughtThisTurn.push(p.devCards.length);
    p.devCards.push(g.private.coastalCards[edge.id]);
    delete g.private.coastalCards[edge.id];
    record(g,p.id,'collected a development card');
  } else {
    p.heldPorts.push(reward);
    offerPort(g,p);
    record(g,p.id,'collected a ' + (reward === 'generic' ? '3:1' : reward) + ' port');
  }
}

function visitVillages(g,p,edge) {
  if (g.settings?.routes !== 'cloth') return;
  for (const i of edge.vertexIds) {
    const village = g.vertices[i].village;
    if (!village || village.partners.includes(p.id)) continue;
    // Every accepted ship extends an existing line or starts at a building.
    // A later interruption can never reopen the route to this village.
    village.partners.push(p.id);
    if (village.left) {
      --village.left;
      ++p.fabric;
      record(g,p.id,'opened village trade and received cloth');
    } else record(g,p.id,'reached an empty village');
  }
}
function produceCloth(g,total) {
  for (const {village} of g.vertices) {
    if (!village?.left || village.number !== total) continue;
    // A village with stock at the start of this payout may use the reserve
    // for shortages. Later rolls of an empty village cannot use it.
    const start = g.turnOrder.indexOf(g.currentPlayerId);
    for (let k=0; k<g.turnOrder.length; ++k) {
      const id = g.turnOrder[(start+k)%g.turnOrder.length];
      if (!village.partners.includes(id)) continue;
      if (village.left) --village.left;
      else if (g.clothSupply) --g.clothSupply;
      else break;
      ++byId(g,id).fabric;
      record(g,id,'received cloth from village ' + total);
    }
  }
}
export function clothEnd(g) {
  return g.settings?.routes === 'cloth' && g.vertices.filter((v) => v.village?.left === 0).length >= 5;
}
function finishCloth(g) {
  const highest = Math.max(...g.players.map(score));
  const leaders = g.players.filter((p) => score(p) === highest);
  const most = Math.max(...leaders.map((p) => p.fabric));
  g.winnerIds = leaders.filter((p) => p.fabric === most).map((p) => p.id);
  g.winnerId = g.winnerIds[0];
  g.status = 'finished';
  record(g,g.currentPlayerId,'ended the game with five or more empty villages');
}
// Search the two sea legs independently. Preserve all equally short choices,
// then require a move to extend a single prefix, even after a lost battle.
const mainCoast = (g,e) => e.land.some((i) => g.hexes[i].island === 0);
function fleetLeg(g,start,goal,stations,owner) {
  const paths = new Map([[start,[[]]]]);
  for (const [i,prefixes] of paths) {
    if (i === goal) return prefixes;
    for (const j of g.vertices[i].adjacentEdgeIds) {
      const e = g.edges[j];
      if (!e.sea.length && !e.frame) continue;
      if (owner == null ? mainCoast(g,e) : e.road || e.ship && e.ship.playerId !== owner) continue;
      const to = e.vertexIds.find((k) => k !== i);
      if (to !== goal && stations.has(to)) continue;
      if (!paths.has(to)) paths.set(to,[]);
      const next = paths.get(to);
      if (!next.length || next[0].length === prefixes[0].length + 1)
        for (const path of prefixes) next.push([...path,j]);
    }
  }
  return [];
}

// CN3083 pp. 16–17. A coastal route can remain on the mainland while
// a different building launches the western line. Once it leaves shore,
// only its next edge is legal. Old saves have no launch vertex.
function fleetRoute(g,p,edge,removed) {
  const line = p.line.at(-1) === removed && removed != null ? p.line.slice(0,-1) : p.line;
  const initial = g.phase === 'initial_road';
  if (!initial && p.courses.some((path) => path[line.length] === edge.id && line.every((j,i) => path[i] === j)))
    return {line:[...line,edge.id]};
  if (p.launch == null || !p.layers || mainCoast(g,edge) || line.some((i) => !mainCoast(g,g.edges[i]))) return;
  if (!edge.vertexIds.some((i) => {
    const v = g.vertices[i];
    return v.island === 0 && (v.building?.playerId === p.id || v.adjacentEdgeIds.some((j) =>
      j!==edge.id && j!==removed && g.edges[j].ship?.playerId === p.id));
  })) return;
  const reserved = new Set(g.players.flatMap((q) => [q.beach,q.fort]));
  for (const v of g.vertices) if (v.building) reserved.add(v.id);
  const last = fleetLeg(g,p.beach,p.fort,reserved);
  for (const v of g.vertices) {
    if (v.island !== 0 || v.building?.playerId !== p.id || initial && g.startVertex !== v.id) continue;
    const first = fleetLeg(g,v.id,p.beach,reserved,p.id);
    for (const path of first) {
      const index = path.indexOf(edge.id);
      if (index < 0 || initial && index !== 0) continue;
      const prefix = path.slice(0,index);
      if (prefix.some((i) => i === removed || g.edges[i].ship?.playerId !== p.id || !mainCoast(g,g.edges[i]))) continue;
      const courses = first.filter((a) => a[index]===edge.id && prefix.every((j,i) => a[i]===j))
        .flatMap((a) => last.map((b) => [...a,...b])).filter((a) => new Set(a).size === a.length);
      if (courses.length) return {launch:v.id,line:[...prefix,edge.id],courses,beachDistance:path.length};
    }
  }
}
export function prepareFleet(g,deck) {
  const stations = g.vertices.filter((v) => v.station);
  const reserved = new Set(stations.filter((v) => g.players[v.station.index])
    .flatMap((v) => [v.id,v.station.beach,v.station.fort]));
  for (const v of stations) {
    const {index,ship,beach,fort} = v.station;
    const p = g.players[index];
    if (!p) continue;
    const start = g.edges[ship].vertexIds.find((i) => i !== v.id);
    const first = fleetLeg(g,start,beach,reserved);
    const last = fleetLeg(g,beach,fort,reserved);
    const courses = first.flatMap((a) => last.map((b) => [ship,...a,...b]));
    Object.assign(p,{beach,fort,courses,line:[ship],launch:v.id,beachDistance:first[0].length+1,layers:3,
      settlementsBuilt:1,shipsBuilt:1});
    v.building = {type:'settlement',playerId:p.id};
    g.edges[ship].ship = {playerId:p.id};
  }
  g.patrol = g.hexes.filter((h) => h.patrol != null).sort((a,b) => a.patrol-b.patrol).map((h) => h.id);
  for (let i=deck.length-1;i>=0;i--) if (deck[i] === 'victory_point') {
    if (g.players.length === 3) deck.splice(i,1);
    else if (g.players.length === 4) deck[i] = 'knight';
  }
  g.devCardDeckCount = deck.length;
}
export const navy = (g,p) => g.edges.filter((e) => e.ship?.playerId === p.id && e.ship.warship).length;
export const assault = (g,p) => p.line.filter((i) => g.edges[i].ship.warship).length;
export const atFort = (p) => p.layers > 0 && p.line.length === p.courses[0].length;
function deployShip(g,p,edge) {
  if (g.settings?.routes !== 'fleet') return;
  const route = fleetRoute(g,p,edge);
  if (route) Object.assign(p,route);
}
function randomCard(g,p,random) {
  const hand = goods.flatMap((k) => Array(p.resources[k]).fill(k));
  return hand.length ? hand[random(g.private,hand.length)] : null;
}
function sailPatrol(g,id,strength,random) {
  const next = (g.hexes[g.pirate].patrol + strength) % g.patrol.length;
  g.pirate = g.patrol[next];
  g.defenders = [];
  record(g,id,'fleet advanced ' + strength);
  if (g.hexes[g.pirate].safe) return;
  const seats = new Set(g.vertices.filter((v) => v.building && v.adjacentHexIds.includes(g.pirate))
    .map((v) => v.building.playerId));
  const start = g.turnOrder.indexOf(id);
  for (let i=0;i<g.players.length;i++) {
    const p = byId(g,g.turnOrder[(start+i)%g.players.length]);
    if (!seats.has(p.id)) continue;
    const force = navy(g,p);
    if (force > strength) g.defenders.push(p.id);
    if (force < strength) {
      let lost = 0;
      while (lost < 1 + p.citiesBuilt) {
        const key = randomCard(g,p,random);
        if (!key) break;
        transfer(g,p,key,-1);
        ++lost;
      }
      record(g,p.id,'lost ' + lost + ' to the fleet');
    }
  }
}
function battle(g,p,random) {
  const strength = random(g.private,6)+1;
  const margin = assault(g,p)-strength;
  let result;
  if (margin > 0) {
    --p.layers;
    result = p.layers + ' defenses left';
    if (!p.layers) {
      g.vertices[p.fort].building = {type:'settlement',playerId:p.id};
      ++p.settlementsBuilt;
      if (g.players.every((q) => !q.layers)) g.pirate = null;
      result = 'settlement recovered';
    }
  } else {
    const lost = margin ? 2 : 1;
    for (let i=0;i<lost;i++) {
      g.edges[p.line.pop()].ship = null;
      --p.shipsBuilt;
    }
    result = 'lost ' + lost + (lost === 1 ? ' ship' : ' ships');
  }
  record(g,p.id,'attacked fortress · rolled ' + strength + ' · ' + result);
}

// Keep public gold separate from the resource hand, including during a
// pending trade. The robber, discards, production and Monopoly see cards only.
function wealth(g) {
  const coins = g.players.map((p) => p.coins);
  const low = Math.min(...coins), high = Math.max(...coins);
  const leader = coins.filter((n) => n===high).length===1;
  for (const p of g.players) p.wealthPoints = p.coins===low ? -2 : leader && p.coins===high ? 1 : 0;
}
function riverIncome(g,p,amount) {
  p.coins += amount;
  wealth(g);
  record(g,p.id,'earned '+amount+' gold');
}
export function bridgeSites(g,p) {
  if (g.scenario!=='rivers' || p.bridgesBuilt>=3 || !canPay(p,costs.bridge) || g.pendingTradeOffer ||
      g.currentPlayerId!==p.id) return [];
  return g.edges.filter((e) => canLink(g,p.id,e,'bridge'));
}
function funds(p,k) {
  return k==='gold' ? p.coins : p.resources[k];
}
function covers(p,items) {
  return Object.entries(items).every(([k,n]) => n<=funds(p,k));
}
export function riverTerms(g,p,{offer,request},rates) {
  const valid = (items) => items && typeof items==='object' && !Array.isArray(items) &&
    Object.keys(items).length>0 && Object.entries(items).every(([k,n]) =>
      (goods.includes(k) || k==='gold') && Number.isSafeInteger(n) && n>0);
  if (g.phase!=='action' || g.currentPlayerId!==p.id || g.freeRoadsRemaining || g.pendingTradeOffer ||
      !valid(offer) || !valid(request) || !covers(p,offer) || Object.keys(offer).some((k) => k in request)) return {};
  const bank = (offer.gold ?? 0)/2+g.goldBuys<=2 && Object.entries(offer).every(([k,n]) => n%rates[k]===0) &&
    Object.entries(request).every(([k,n]) => k==='gold' || n<=g.bank[k]) &&
    Object.entries(offer).reduce((sum,[k,n]) => sum+n/rates[k],0)===Object.values(request).reduce((a,b) => a+b,0);
  return {bank,players:g.pairLead==null && !g.settings.maritimeOnly};
}
function riverTrade(g,p,a,rates) {
  const change = (player,key,n) => {
    if (key==='gold') player.coins += n;
    else player.resources[key] += n;
  };
  const exchange = (from,to,items) => {
    for (const [k,n] of Object.entries(items)) {
      if (from) change(from,k,-n);
      else if (k!=='gold') g.bank[k]-=n;
      if (to) change(to,k,n);
      else if (k!=='gold') g.bank[k]+=n;
    }
  };
  const pending = g.pendingTradeOffer;
  if (pending) {
    if (a.offerId!==pending.id) return false;
    const giver = byId(g,pending.fromPlayerId);
    if (a.type==='CANCEL_TRADE' && p===giver) {
      g.pendingTradeOffer = null;
      record(g,p.id,'withdrew the offer');
    } else if (a.type==='REJECT_TRADE' && p!==giver) {
      pending.rejectedByPlayerIds.push(p.id);
      if (pending.rejectedByPlayerIds.length===g.players.length-1) g.pendingTradeOffer = null;
      record(g,p.id,'declined the offer');
    } else if (a.type==='ACCEPT_TRADE' && p!==giver && covers(p,pending.request) && covers(giver,pending.offer)) {
      exchange(giver,p,pending.offer);
      exchange(p,giver,pending.request);
      g.pendingTradeOffer = null;
      record(g,p.id,'accepted the offer');
    } else return false;
  } else {
    if (a.type!=='OFFER_TRADE' && a.type!=='BANK_TRADE') return false;
    const allowed = riverTerms(g,p,a,{...rates(p.id,g.vertices),gold:2});
    if (a.type==='BANK_TRADE' && allowed.bank) {
      exchange(p,null,a.offer);
      exchange(null,p,a.request);
      g.goldBuys += (a.offer.gold ?? 0)/2;
      record(g,p.id,'traded with the bank');
    } else if (a.type==='OFFER_TRADE' && allowed.players) {
      g.tradeNumber = (g.tradeNumber ?? 0)+1;
      g.pendingTradeOffer = {id:'river_'+g.tradeNumber,fromPlayerId:p.id,offer:{...a.offer},
        request:{...a.request},rejectedByPlayerIds:[]};
      record(g,p.id,'proposed a trade');
    } else return false;
  }
  if (g.scenario==='rivers') wealth(g);
  return true;
}

// A wagon points away from the watering hole. Only an unused start or a
// tip without an outgoing wagon can extend. Roads and buildings can coexist
// with a train. Meeting a second train never creates a second outgoing leg.
export function wagonSites(g) {
  if (!g.wagons) return [];
  const sites = new Map();
  for (const v of g.vertices) {
    const sides = v.adjacentEdgeIds.map((j) => g.edges[j]);
    if (sides.some((e) => e.wagon?.from===v.id)) continue;
    const tip = sides.some((e) => e.wagon?.to===v.id);
    for (const e of sides) if (!e.wagon && (tip || e.id===v.spoke) && !sites.has(e.id))
      sites.set(e.id,{edgeId:e.id,from:v.id,to:e.vertexIds.find((j) => j!==v.id)});
  }
  return [...sites.values()];
}
function trainScore(g) {
  for (const p of g.players) p.trainPoints = 0;
  for (const v of g.vertices) if (v.building && v.adjacentEdgeIds.filter((i) => g.edges[i].wagon).length>=2)
    ++byId(g,v.building.playerId).trainPoints;
}
function openCouncil(g) {
  const start = g.turnOrder.indexOf(g.currentPlayerId);
  g.council = {queue:[...g.turnOrder.slice(start),...g.turnOrder.slice(0,start)],bids:[]};
  g.wagonPending = false;
  g.phase = 'train_bid';
}
function chooseWagon(g,id) {
  g.council.queue = [id];
  g.phase = 'train_place';
}
function placeWagon(g,site) {
  g.edges[site.edgeId].wagon = {from:site.from,to:site.to};
  --g.wagons;
  for (const bid of g.council.bids) {
    g.bank.wheat += bid.wheat;
    g.bank.wool += bid.wool;
  }
  delete g.council;
  g.phase = 'action';
  trainScore(g);
  awardRoutes(g);
  record(g,g.currentPlayerId,'added a wagon · ' + g.wagons + ' left');
}
function trainDecision(g,p,a) {
  const {queue,bids} = g.council;
  if (g.phase==='train_bid') {
    const {wool,wheat} = a;
    if (a.type!=='TRAIN_BID' || ![wheat,wool].every((n) => Number.isInteger(n) && n>=0) ||
        !canPay(p,{wool,wheat})) return false;
    p.resources.wool -= wool;
    p.resources.wheat -= wheat;
    bids.push({id:p.id,wool,wheat,votes:wool+wheat});
    record(g,p.id,wool+wheat ? 'bid '+wool+' wool and '+wheat+' wheat' : 'passed on the wagon');
    queue.shift();
    if (queue.length) return true;
    const total = bids.reduce((n,b) => n+b.votes,0);
    const majority = bids.find((b) => 2*b.votes>total);
    if (majority || !total) chooseWagon(g,majority?.id ?? g.currentPlayerId);
    else {
      g.phase = 'train_vote';
      g.council.queue = bids.filter((b) => b.votes>0).map((b) => b.id);
    }
    return true;
  }
  const sites = wagonSites(g);
  const site = sites.find((s) => s.edgeId===a.edgeId);
  if (!site) return false;
  if (g.phase==='train_place' && a.type==='TRAIN_PLACE') {
    placeWagon(g,site);
    return true;
  }
  if (g.phase!=='train_vote' || a.type!=='TRAIN_VOTE') return false;
  bids.find((b) => b.id===p.id).edgeId = site.edgeId;
  queue.shift();
  if (queue.length) return true;
  const totals = sites.map((s) => bids.reduce((sum,b) => sum + (b.edgeId===s.edgeId ? b.votes : 0),0));
  const top = Math.max(...totals);
  if (totals.filter((n) => n===top).length===1) placeWagon(g,sites[totals.indexOf(top)]);
  else {
    const high = Math.max(...bids.map((b) => b.votes));
    const leaders = bids.filter((b) => b.votes===high);
    chooseWagon(g,leaders.length===1 ? leaders[0].id : g.currentPlayerId);
  }
  return true;
}

export const fishPrices = {remove:2,steal:3,take:4,road:5,card:7};
export function prepareFishing(g) {
  const big = g.players.length>4;
  g.settings.paired = big;
  g.private.bag = [0,...(big ? [15,15,13] : [11,10,8]).flatMap((n,i) => Array(n).fill(i+1))];
  g.fishDiscard = [];
  g.boot = null;
  g.haul = [];
  for (const p of g.players) p.fish = [];
}
function drawFish(g,p,random) {
  if (!g.private.bag.length) {
    g.private.bag = g.fishDiscard;
    g.fishDiscard = [];
  }
  if (!g.private.bag.length) return;
  const [value] = g.private.bag.splice(random(g.private,g.private.bag.length),1);
  if (!value) {
    g.boot = p.id;
    record(g,p.id,'drew the old boot');
  } else p.fish.push(value);
}
function collectFish(g,random) {
  while (g.haul.length) {
    const claim = g.haul[0], p = byId(g,claim.id);
    if (!claim.count) { g.haul.shift(); continue; }
    if (p.fish.length===7) {
      g.phase = 'fish_choice';
      return;
    }
    drawFish(g,p,random);
    --claim.count;
  }
  g.phase = 'action';
}
function fishProduction(g,total,random) {
  const start = g.turnOrder.indexOf(g.currentPlayerId);
  for (let i=0;i<g.turnOrder.length;i++) {
    const id = g.turnOrder[(start+i)%g.turnOrder.length];
    let count = 0;
    for (const v of g.vertices) {
      if (v.building?.playerId!==id) continue;
      const lakes = v.adjacentHexIds.filter((j) => !g.hexes[j].hasRobber && g.hexes[j].lake?.includes(total));
      count += (Number(v.ground===total)+lakes.length)*(v.building.type==='city' ? 2 : 1);
    }
    if (count) g.haul.push({id,count});
  }
  collectFish(g,random);
}
export function bootTargets(g,p) {
  return g.boot===p.id ? g.players.filter((q) => q!==p && visiblePoints(q)>=visiblePoints(p)) : [];
}
export function fishAction(g,p,key) {
  // CN3089 p. 10 allows spending on your turn. Keep the original action
  // window for saved custom games, and never interrupt a pending choice.
  const beforeRoll = g.settings.tradersEdition===2025 && g.phase==='roll';
  if (g.scenario!=='fishing' || !(beforeRoll || g.phase==='action') || g.pendingTradeOffer || g.freeRoadsRemaining ||
      g.currentPlayerId!==p.id || !Object.hasOwn(fishPrices,key) ||
      p.fish.reduce((n,x) => n+x,0)<fishPrices[key]) return false;
  if (key==='remove') return g.hexes.some((h) => h.hasRobber);
  if (key==='steal') return g.players.some((q) => q!==p &&
    (q.hiddenResourceCount ?? Object.values(q.resources).reduce((n,x) => n+x,0))>0);
  if (key==='take') return goods.some((k) => g.bank[k]);
  if (key==='road') return p.roadsBuilt<15 && g.edges.some((e) => canLink(g,p.id,e,'road'));
  return g.devCardDeckCount>0;
}
// Choose a low-waste payment for one tap. A player can change the selection
// to make space for a future draw. The host validates the actual indices.
export function fishPayment(hand,price) {
  let best = [], least = Infinity;
  for (let mask=1;mask < (1<<hand.length);mask++) {
    const picks = hand.map((_,i) => i).filter((i) => mask & (1<<i));
    const sum = picks.reduce((n,i) => n+hand[i],0);
    if (sum>=price && (sum<least || sum===least && picks.length<best.length)) {
      best = picks;
      least = sum;
    }
  }
  return best;
}
function spendFish(g,p,action,deck,random) {
  const {key,picks,resource,targetId,edgeId} = action;
  if (typeof key!=='string' || !fishAction(g,p,key) || !Array.isArray(picks) ||
      picks.length>p.fish.length || new Set(picks).size!==picks.length ||
      !picks.every((i) => Number.isInteger(i) && i>=0 && i<p.fish.length)) return false;
  const spent = picks.map((i) => p.fish[i]);
  if (spent.reduce((n,x) => n+x,0)<fishPrices[key]) return false;
  if (key==='remove') {
    for (const h of g.hexes) h.hasRobber = false;
  } else if (key==='steal') {
    const q = byId(g,targetId);
    if (!q || q===p) return false;
    const k = randomCard(g,q,random);
    if (!k) return false;
    --q.resources[k];
    ++p.resources[k];
  } else if (key==='take') {
    if (!goods.includes(resource) || !g.bank[resource]) return false;
    transfer(g,p,resource,1);
  } else if (key==='road') {
    if (!Number.isInteger(edgeId) || !canLink(g,p.id,g.edges[edgeId],'road')) return false;
    g.edges[edgeId].road = {playerId:p.id};
    ++p.roadsBuilt;
    awardRoutes(g);
  } else {
    if (!deck?.length) return false;
    p.devCardsBoughtThisTurn.push(p.devCards.length);
    p.devCards.push(deck.pop());
    g.devCardDeckCount = deck.length;
  }
  p.fish = p.fish.filter((_,i) => !picks.includes(i));
  g.fishDiscard.push(...spent);
  record(g,p.id,'spent fish to ' + ({remove:'send the robber away',steal:'steal a card',take:'take a resource',
    road:'build a road',card:'buy a card'})[key]);
  return true;
}

function roll(g, id, base, random, chosen) {
  if (g.scenario==='trade-wagons') chosen = base.cargo.production(g,random);
  const [a,b] = chosen ?? [random(g.private, 6) + 1, random(g.private, 6) + 1];
  g.lastDiceRoll = [a, b];
  record(g, id, 'rolled a ' + (a + b));
  if (defenseGame(g)) return base.watch.event(g,a,b,random,hasWon);
  if (g.settings?.routes === 'fleet' && g.pirate !== null) {
    sailPatrol(g,id,Math.min(a,b),random);
    if (g.defenders.length && goods.some((k) => g.bank[k])) {
      g.phase = 'fleet_choice';
      return;
    }
    g.defenders = [];
  }
  afterPatrol(g,id,base,random);
}
function afterPatrol(g,id,base,random) {
  const [a,b] = g.lastDiceRoll;
  if (a + b === 7) {
    g.pendingDiscarders = g.turnOrder.filter((seat) =>
      Object.values(byId(g, seat).resources).reduce((n, x) => n + x, 0) > 7);
    g.phase = g.pendingDiscarders.length ? 'discard' : 'move_robber';
    return;
  }
  // Classic handles shortages and produces the existing dice animation's receipts.
  // Gold is chosen from the remaining bank, clockwise from the roller.
  const tiles = g.hexes;
  g.hexes = tiles.filter((h) => h.type !== 'gold');
  if (g.vessels) g.hexes = g.hexes.map((h) => h.numbers?.includes(a+b) ? {...h,numberToken:a+b} : h);
  if (g.scenario==='barbarian-attack') g.hexes = g.hexes.filter((h) => h.raiders!==3);
  if (g.scenario==='rivers' && a+b===2)
    g.hexes = g.hexes.map((h) => h.dual ? {...h,numberToken:2} : h);
  const hand = (p) => goods.reduce((n,k) => n+p.resources[k],0);
  const before = g.vessels && g.players.map(hand);
  base.distribute(a + b, g);
  g.hexes = tiles;
  if (g.vessels) {
    g.players.forEach((p,i) => { if (hand(p)===before[i]) ++p.coins; });
    for (const v of g.vertices) if (v.building) {
      for (const i of v.adjacentHexIds) if (tiles[i].type==='gold' && tiles[i].numberToken===a+b)
        byId(g,v.building.playerId).coins+=2;
    }
    g.phase = 'action';
    return;
  }
  if (g.settings?.routes === 'cloth') produceCloth(g,a+b);
  for (let i = 0; i < g.turnOrder.length; i++) {
    const seat = g.turnOrder[(g.turnOrder.indexOf(id) + i) % g.turnOrder.length];
    for (const v of g.vertices) {
      if (v.building?.playerId !== seat) continue;
      for (const index of v.adjacentHexIds) {
        const h = tiles[index];
        if (h.type !== 'gold' || h.hasRobber || h.numberToken !== a + b) continue;
        g.gold.push(seat);
        if (v.building.type === 'city') g.gold.push(seat);
      }
    }
  }
  goldPhase(g);
  if (g.scenario==='fishing') fishProduction(g,a+b,random);
}
function raid(g, p, action, random) {
  const { hexId, stealFromPlayerId, type } = action;
  if (!canRaid(g, hexId)) return reject('Pick another tile.');
  const eligible = victims(g, p.id, hexId);
  const victim = eligible.find((v) => v.id === stealFromPlayerId);
  if (eligible.length ? !victim : stealFromPlayerId != null) return reject('Choose an adjacent rival.');
  const canTakeCloth = g.settings?.routes === 'cloth' && g.hexes[hexId]?.type === 'sea' && victim?.fabric > 0;
  if (action.stealCloth && !canTakeCloth) return reject('Choose a rival ship with cloth.');
  if (type === 'PLAY_KNIGHT') {
    const i = p.devCards.findIndex((c, i) => c === 'knight' && !p.devCardsBoughtThisTurn.includes(i));
    if (i < 0 || p.devCardPlayedThisTurn) return reject('No knight available.');
    p.devCards.splice(i, 1);
    p.devCardsBoughtThisTurn = p.devCardsBoughtThisTurn.map((j) => j > i ? j - 1 : j);
    p.devCardPlayedThisTurn = true;
    if (++p.knightsPlayed >= 3 && p.knightsPlayed > g.largestArmyCount) {
      g.largestArmyCount = p.knightsPlayed;
      g.largestArmyPlayerId = p.id;
      for (const other of g.players) other.hasLargestArmy = other === p;
    }
  } else g.phase = 'action';
  const pirate = hexId === null || g.hexes[hexId].type === 'sea';
  if (pirate) g.pirate = hexId;
  else for (const h of g.hexes) h.hasRobber = h.id === hexId;
  record(g, p.id, (type === 'PLAY_KNIGHT' ? 'played a knight and ' : '') +
    (pirate ? 'moved the pirate' : 'moved the robber'));
  if (victim) {
    const hand = Object.keys(g.bank).flatMap((k) => Array(victim.resources[k]).fill(k));
    if (canTakeCloth && (action.stealCloth || !hand.length)) {
      --victim.fabric;
      ++p.fabric;
      record(g,p.id,'took cloth from a rival ship');
    } else if (hand.length) {
      const k = hand[random(g.private, hand.length)];
      --victim.resources[k];
      ++p.resources[k];
      record(g, p.id, 'stole a card');
    }
  }
}

// A claim is independent of the first payment. Once a player has claimed a
// wonder, losing the original route or qualifying points cannot revoke it.
export const wonders = {
  bridge: {name:'Great Bridge',requires:'Build at B',cost:{wood:3,wool:1,wheat:1}},
  wall: {name:'Great Wall',requires:'Build at W',cost:{brick:3,wood:1,wheat:1}},
  theater: {name:'Grand Theater',requires:'Two cities',cost:{brick:1,wood:1,wool:3}},
  castle: {name:'Grand Castle',requires:'A city and 6 points',cost:{brick:1,wheat:1,ore:3}},
  monument: {name:'Grand Monument',requires:'A port city and a route of 5+',cost:{wheat:3,ore:2}},
  lighthouse: {name:'Lighthouse',requires:'Build at L',cost:{wood:3,wool:1,wheat:1},extended:true},
  library: {name:'Great Library',requires:'Two cities',cost:{brick:1,wood:1,wool:3},extended:true},
};
export function canClaim(g,p,key) {
  if (g.settings?.routes !== 'wonders' || p.wonder || !Object.hasOwn(wonders,key) ||
      (wonders[key].extended && g.players.length < 5) || g.players.some((q) => q.wonder === key)) return false;
  if (key === 'castle') return p.citiesBuilt > 0 && score(p) >= 6;
  if (key === 'theater' || key === 'library') return p.citiesBuilt >= 2;
  if (key === 'monument') return g.vertices.some((v) =>
    v.harbor && v.building?.type === 'city' && v.building.playerId === p.id) && routeLength(g,p.id) >= 5;
  return g.vertices.some((v) => v.wonderSite === key && v.building?.playerId === p.id);
}
function hasWon(g,p) {
  const enough = score(p) >= g.settings.victoryPoints + Number(g.boot===p.id);
  if (g.settings?.routes === 'fleet') return !p.layers && enough;
  if (g.settings?.routes === 'wonders')
    return p.wonderLevel === 4 || (enough && p.wonderLevel > 0 &&
      g.players.every((q) => q === p || q.wonderLevel < p.wonderLevel));
  return enough;
}

export function scenarioPlay(base, random, action, id, state, deck) {
  if (typeof action?.type !== 'string') return reject('Unknown action.');
  const { type, vertexId, edgeId, from } = action;
  const setup = state.status === 'initial_placement', phase = state.phase;
  const reply = type === 'ACCEPT_TRADE' || type === 'REJECT_TRADE';
  if ((!setup && state.status !== 'playing') || !byId(state, id)) return reject('No active seat.');
  const explorer = state.vessels ? base.explorer : null;
  if (state.vessels && (!explorer || !['PLACE_INITIAL_SETTLEMENT','BUILD_ROAD','BUILD_SETTLEMENT','EXPLORE',
    'ROLL_DICE','DISCARD_CARDS','END_TURN','BANK_TRADE','OFFER_TRADE','ACCEPT_TRADE','REJECT_TRADE','CANCEL_TRADE'].includes(type)))
    return reject('Choose an expedition action.');
  if (setup && !(explorer && phase==='initial_ship' && type==='EXPLORE') && !(phase === 'place_port' && type === 'PLACE_PORT') && !(phase === 'gold' && type === 'TAKE_GOLD') &&
      !['PLACE_INITIAL_SETTLEMENT','BUILD_ROAD','BUILD_SHIP'].includes(type))
    return reject('Finish placing the starting pieces.');
  const fleet = state.settings?.routes === 'fleet';
  const coast = state.scenario==='barbarian-attack' ? base.coast : null;
  const cargo = state.scenario==='trade-wagons' ? base.cargo : null;
  if (cargo) {
    if (type.startsWith('PLAY_')) return reject('Choose a wagon scenario card.');
    if (phase.startsWith('wagon_') || phase==='move_robber') {
      const done = type==='END_TURN' && ['wagon_move','wagon_stop'].includes(phase);
      if (!done && type!=='WAGON') return reject('Finish the wagon decision first.');
    }
  }
  if (phase==='coast_card' && type!=='COAST_PICK') return reject('Finish playing the card first.');
  if (phase==='march_guards' && !['MARCH_GUARD','END_TURN'].includes(type)) return reject('Finish moving knights first.');
  if (state.council && !['TRAIN_BID','TRAIN_VOTE','TRAIN_PLACE'].includes(type)) return reject('Resolve the wagon first.');
  if (phase === 'fish_choice' && type !== 'FISH_SWAP') return reject('Keep or replace a token.');
  if (state.scenario==='fishing' && type==='OFFER_TRADE' &&
      [action.offer,action.request].some((o) => Object.keys(o ?? {}).some((k) => !goods.includes(k))))
    return reject('Only resources can be traded.');
  if (phase === 'fleet_choice' && type !== 'FLEET_REWARD') return reject('Choose the fleet reward first.');
  if ((fleet || coast) && phase === 'move_robber' && type !== 'FLEET_STEAL') return reject('Resolve the seven first.');
  if (phase === 'raid_choice' && type !== 'WATCH') return reject('Resolve the raid first.');
  if (phase === 'progress_choice' && type !== 'WATCH') return reject('Resolve the progress card first.');
  if (phase === 'retreat' && (type !== 'WATCH' || action.kind !== 'retreat'))
    return reject('Relocate the displaced knight first.');
  if (state.pairLead != null && type === 'OFFER_TRADE') return reject('Bank trades only for the second player.');
  if (state.pendingTradeOffer) {
    if (!reply && type !== 'CANCEL_TRADE') return reject('Finish the trade first.');
    if (reply && state.pendingTradeOffer.rejectedByPlayerIds.includes(id)) return reject('Already declined.');
  }
  if (id !== actor(state) && !(reply && state.settings.gameMode === 'online')) return reject('Wait for your turn.');
  if (phase === 'place_port' && type !== 'PLACE_PORT') return reject('Place a port first.');
  if (state.freeRoadsRemaining && phase !== 'gold' && phase !== 'place_port' &&
      !['BUILD_ROAD', 'BUILD_SHIP', 'SKIP_ROUTES'].includes(type))
    return reject('Finish your free routes first.');
  if (phase === 'gold' && type !== 'TAKE_GOLD' && type !== 'PASS_SCIENCE') return reject('Choose a resource first.');
  const build = phase === 'action' || phase === 'special_building';
  const invalid = () => reject('That move is unavailable.');
  let g = structuredClone(state);
  delete g.discovery;
  const p = byId(g, id), e = Number.isInteger(edgeId) && g.edges[edgeId], v = Number.isInteger(vertexId) && g.vertices[vertexId];
  g.lastDistribution = null;
  let newDeck = deck;
  switch (type) {
    case 'EXPLORE':
      if (!explorer || !(setup ? phase==='initial_ship' && action.kind==='launch' && explorer.setup(g,p,action) :
          explorer.play(g,p,action,random))) return invalid();
      break;
    case 'WAGON':
      if (!cargo || !cargo.play(g,p,action,random,hasWon)) return invalid();
      break;
    case 'COAST_PICK':
      if (!coast || phase!=='coast_card' || !coast.choose(g,p,action.target)) return invalid();
      break;
    case 'MARCH_GUARD':
      if (!coast || phase!=='march_guards' || !coast.march(g,p,action)) return invalid();
      break;
    case 'TRAIN_BID':
    case 'TRAIN_VOTE':
    case 'TRAIN_PLACE':
      if (g.scenario!=='merchant-trains' || !g.council || !trainDecision(g,p,action)) return invalid();
      // Resolution may give the active player the winning point. Check that
      // before the regular turn handoff, even if a rival cast the last vote.
      if (!g.council && !hasWon(g,byId(g,g.currentPlayerId)))
        return scenarioPlay(base,random,{type:'END_TURN'},g.currentPlayerId,g,newDeck);
      break;
    case 'FISH_SWAP':
      if (g.scenario!=='fishing' || phase!=='fish_choice' || p.fish.length!==7) return invalid();
      if (action.index!==null) {
        if (!Number.isInteger(action.index) || action.index<0 || action.index>=p.fish.length) return invalid();
        g.fishDiscard.push(...p.fish.splice(action.index,1));
        drawFish(g,p,random);
      }
      g.haul.shift();
      collectFish(g,random);
      break;
    case 'PASS_BOOT':
      if (g.scenario!=='fishing' || !['roll','action'].includes(phase) ||
          !bootTargets(g,p).some((q) => q.id===action.targetId)) return invalid();
      g.boot = action.targetId;
      record(g,id,'passed the old boot to ' + byId(g,g.boot).name);
      break;
    case 'SPEND_FISH':
      if (g.scenario!=='fishing') return invalid();
      if (action.key==='card') newDeck = [...(deck ?? [])];
      if (!spendFish(g,p,action,newDeck,random)) return invalid();
      break;
    case 'FLEET_REWARD':
      if (!fleet || phase !== 'fleet_choice' || !goods.includes(action.resource) || !g.bank[action.resource])
        return invalid();
      transfer(g,p,action.resource,1);
      record(g,id,'defended against the fleet and took a resource');
      g.defenders.shift();
      if (!g.defenders.length || !goods.some((k) => g.bank[k])) {
        g.defenders = [];
        afterPatrol(g,g.currentPlayerId,base,random);
      }
      break;
    case 'FLEET_STEAL': {
      if ((!fleet && !coast) || phase !== 'move_robber' || action.targetId === id) return invalid();
      if (coast && action.targetId===null && g.players.some((q) => q!==p && goods.some((k) => q.resources[k]))) return invalid();
      if (action.targetId !== null) {
        const other = byId(g,action.targetId);
        if (!other) return invalid();
        const k = randomCard(g,other,random);
        if (!k) return invalid();
        --other.resources[k];
        ++p.resources[k];
      }
      record(g,id,action.targetId === null ? 'passed on the seven' : 'stole a card');
      g.phase = 'action';
      break;
    }
    case 'CLAIM_WONDER':
      if (phase !== 'action' || typeof action.key !== 'string' || !canClaim(g,p,action.key)) return invalid();
      p.wonder = action.key;
      record(g,id,'claimed ' + wonders[p.wonder].name);
      break;
    case 'BUILD_WONDER': {
      if (phase !== 'action' || g.settings?.routes !== 'wonders' || !p.wonder || p.wonderLevel >= 4) return invalid();
      const project = wonders[p.wonder];
      if (!canPay(p,project.cost)) return invalid();
      pay(g,p,project.cost);
      ++p.wonderLevel;
      record(g,id,'built ' + project.name + ' · level ' + p.wonderLevel);
      break;
    }
    case 'PLACE_PORT': {
      const draft = setup && g.settings?.routes === 'world';
      if (phase !== 'place_port' || !portSites(g,id).includes(e)) return invalid();
      if (draft) {
        if (!g.portDraw || g.portDraw !== action.port) return invalid();
      } else {
        if (g.settings?.routes !== 'tribe' || !p.heldPorts.includes(action.port)) return invalid();
        p.heldPorts.splice(p.heldPorts.indexOf(action.port),1);
      }
      e.port = action.port;
      for (const i of e.vertexIds) g.vertices[i].harbor = {type:e.port};
      record(g,id,'placed a ' + (e.port === 'generic' ? '3:1' : e.port) + ' port');
      if (draft) {
        const next = g.private.portStack.pop();
        if (next) {
          g.portDraw = next;
          g.currentPlayerId = g.turnOrder[(g.turnOrder.indexOf(id)+1) % g.turnOrder.length];
        } else {
          delete g.portDraw;
          g.currentPlayerId = g.turnOrder[0];
          g.phase = 'initial_settlement';
        }
      } else {
        g.phase = 'action';
        offerPort(g,p);
      }
      break;
    }
    case 'SAIL':
      if (g.scenario !== 'voyage' || !base.voyage.play(g,p,action)) return invalid();
      if (action.kind === 'land') awardRoutes(g);
      break;
    case 'WATCH':
      if (!defenseGame(g) || !base.watch.play(g,p,action,random,visiblePoints,canLink,hasWon)) return invalid();
      if (action.kind === 'progress' && action.key === 'forecast') roll(g,id,base,random,action.dice);
      if (['recruit','march','retreat','surrender','enlist'].includes(action.kind) ||
          (action.kind === 'progress' && ['reroute','oust'].includes(action.key))) awardRoutes(g);
      break;
    case 'ROLL_DICE':
      if (phase !== 'roll') return invalid();
      roll(g, id, base, random);
      break;
    case 'PASS_SCIENCE':
      if (!mobileKnights(g) || phase !== 'gold' || p.levels.paper < 3) return invalid();
      g.gold.shift();
      record(g,id,'passed on Science');
      goldPhase(g);
      break;
    case 'TAKE_GOLD':
      if (phase !== 'gold' || !goods.includes(action.resource) || !g.bank[action.resource]) return invalid();
      transfer(g, p, action.resource, 1);
      g.gold.shift();
      record(g, id, 'took ' + action.resource + (defenseGame(g) ? ' from science' : ' from gold'));
      goldPhase(g);
      if (setup && g.phase !== 'gold') advanceSetup(g);
      break;
    case 'MOVE_ROBBER':
    case 'PLAY_KNIGHT': {
      if (type === 'PLAY_KNIGHT' && g.scenario === 'voyage') return invalid();
      if (type === 'PLAY_KNIGHT' ? !['roll', 'action'].includes(phase) : phase !== 'move_robber') return invalid();
      if (fleet && type === 'PLAY_KNIGHT') {
        const ship = p.line.map((i) => g.edges[i].ship).find((s) => !s.warship);
        const i = p.devCards.findIndex((key,j) => key === 'knight' && !p.devCardsBoughtThisTurn.includes(j));
        if (p.devCardPlayedThisTurn || !ship || i<0) return invalid();
        p.devCards.splice(i,1);
        p.devCardsBoughtThisTurn = p.devCardsBoughtThisTurn.map((j) => j>i ? j-1 : j);
        p.devCardPlayedThisTurn = true;
        ship.warship = true;
        record(g,id,'armed a ship · strength ' + navy(g,p));
        break;
      }
      const problem = raid(g, p, action, random);
      if (problem) return problem;
      break;
    }
    case 'PLACE_INITIAL_SETTLEMENT':
    case 'BUILD_SETTLEMENT':
      if ((setup ? phase !== 'initial_settlement' : !build) || setup !== (type === 'PLACE_INITIAL_SETTLEMENT') ||
          !v || !canSettle(g, id, v) || p.settlementsBuilt >= (p.layers ? 4 : 5)) return invalid();
      if (setup && explorer) {
        explorer.setup(g,p,action);
        break;
      }
      if (setup) {
        g.startVertex = v.id;
        g.phase = 'initial_road';
        if (g.initialPlacementRound === (g.settings?.routes === 'cloth' ? 3 : 2)) {
          if (g.scenario==='fishing' && (v.ground || v.adjacentHexIds.some((i) => g.hexes[i].lake))) drawFish(g,p,random);
          for (const i of v.adjacentHexIds) {
            if (g.settings?.routes === 'world' && g.hexes[i].type === 'gold') g.gold.push(id);
            const resource = yieldType[g.hexes[i].type];
            if (resource && g.bank[resource]) transfer(g, p, resource, 1);
          }
        }
      } else {
        if (!canPay(p, costs.settlement)) return invalid();
        pay(g, p, costs.settlement);
      }
      if (setup && (cargo || coast || defenseGame(g)) && g.initialPlacementRound === 2) {
        if (cargo) p.wagon.at = v.id;
        ++p.citiesBuilt;
        v.building = { playerId: id, type: 'city' };
        record(g, id, 'founded a city');
      } else {
        ++p.settlementsBuilt;
        v.building = { playerId: id, type: 'settlement' };
        record(g, id, 'built a settlement');
      }
      if (g.scenario==='rivers' && v.adjacentHexIds.some((i) => g.hexes[i].river)) riverIncome(g,p,1);
      if (setup && ['archipelago','world'].includes(g.settings?.routes)) {
        p.homeIslands ??= [];
        if (!p.homeIslands.includes(v.island)) p.homeIslands.push(v.island);
      } else if (newIsland(g,p,v)) {
        p.islands.push(v.island);
        record(g, id, g.settings?.routes === 'desert' ? 'settled a new region (+2)' : 'reached a new island (+' + (p.islandValue ?? 2) + ')');
      }
      if (!setup && g.settings?.routes === 'tribe') offerPort(g,p);
      awardRoutes(g);
      break;
    case 'BUILD_BRIDGE':
      if (!bridgeSites(g,p).includes(e)) return invalid();
      pay(g,p,costs.bridge);
      e.road = {playerId:id,bridge:true};
      ++p.bridgesBuilt;
      riverIncome(g,p,3);
      awardRoutes(g);
      break;
    case 'BUILD_SHIP':
    case 'BUILD_ROAD': {
      const kind = type === 'BUILD_SHIP' ? 'ship' : 'road';
      const counter = kind === 'ship' ? 'shipsBuilt' : 'roadsBuilt';
      if ((!build && phase !== 'initial_road' && !(cargo && phase==='roll' && g.freeRoadsRemaining)) || p[counter] >= 15 || !canLink(g, id, e, kind)) return invalid();
      if (setup && explorer) {
        explorer.setup(g,p,action);
        break;
      }
      if (!setup && g.freeRoadsRemaining) --g.freeRoadsRemaining;
      else if (!setup) {
        if (!canPay(p, costs[kind])) return invalid();
        pay(g, p, costs[kind]);
      }
      e[kind] = { playerId: id };
      ++p[counter];
      if (kind === 'ship' && g.scenario === 'voyage') {
        Object.assign(e.ship, {left:4, cargo:setup ? 'settler' : null, boosted:false, stopped:false});
      } else if (kind === 'ship' && phase === 'action') g.newShips.push(edgeId);
      record(g, id, 'built a ' + kind);
      if (g.scenario==='rivers' && e.land.some((i) => g.hexes[i].river)) riverIncome(g,p,1);
      discover(g,p,e);
      if (kind === 'ship') {
        deployShip(g,p,e);
        claimCoast(g,p,e);
        visitVillages(g,p,e);
      }
      if (setup && g.gold.length && g.settings?.routes === 'world') goldPhase(g);
      if (setup && g.phase !== 'gold') advanceSetup(g);
      awardRoutes(g);
      break;
    }
    case 'MOVE_SHIP':
      if (!Number.isInteger(from) || !openShip(g, id, g.edges[from]) || !canLink(g, id, e, 'ship', from))
        return invalid();
      if (fleet && p.line.at(-1) === from) p.line.pop();
      e.ship = fleet ? g.edges[from].ship : { playerId: id };
      g.edges[from].ship = null;
      deployShip(g,p,e);
      g.movedShip = true;
      record(g, id, 'moved a ship');
      discover(g,p,e);
      claimCoast(g,p,e);
      visitVillages(g,p,e);
      awardRoutes(g);
      break;
    case 'SKIP_ROUTES':
      if (!g.freeRoadsRemaining) return invalid();
      g.freeRoadsRemaining = 0;
      record(g, id, 'finished building routes');
      break;
    default: {
      if (!['DISCARD_CARDS','BUY_DEV_CARD','PLAY_MONOPOLY','PLAY_ROAD_BUILDING','PLAY_YEAR_OF_PLENTY',
        'BUILD_CITY','BANK_TRADE','OFFER_TRADE','ACCEPT_TRADE','REJECT_TRADE','CANCEL_TRADE',
        'END_TURN','PASS_SPECIAL_BUILD'].includes(type)) return invalid();
      if (coast) {
        if (type.startsWith('PLAY_')) return invalid();
        if (type==='BUILD_CITY' && (!v || conquered(g,v.adjacentHexIds))) return invalid();
        if (type==='BUY_DEV_CARD') {
          if (phase!=='action' || !canPay(p,costs.card)) return invalid();
          newDeck = coast.buy(g,p,deck,base.shuffle);
          if (!newDeck) return invalid();
          pay(g,p,costs.card);
          break;
        }
        if (type==='END_TURN') {
          if (phase!=='action' && phase!=='march_guards') return invalid();
          const movable = coast.movable(g,p);
          if (phase==='action' && movable.length) {
            g.phase = 'march_guards';
            break;
          }
          if (movable.some((e) => e.castle)) return reject('Move the castle knights first.');
          coast.resolve(g,random);
          if (hasWon(g,p)) break;
        }
      }
      if (cargo) {
        if (type==='BUY_DEV_CARD') {
          if (phase!=='action' || !deck?.length || !canPay(p,costs.card)) return invalid();
          pay(g,p,costs.card);
          newDeck = [...deck];
          p.devCardsBoughtThisTurn.push(p.devCards.length);
          p.devCards.push(newDeck.pop());
          g.devCardDeckCount = newDeck.length;
          record(g,id,'bought a development card');
          break;
        }
        if (type==='END_TURN') {
          if (!['action','wagon_move','wagon_stop'].includes(phase)) return invalid();
          if (!cargo.finish(g,p)) break;
        }
      }
      if (explorer && type==='END_TURN') {
        if (phase==='action') {
          explorer.begin(g,p);
          break;
        }
        if (phase!=='movement') return invalid();
        explorer.resolve(g,p,random);
        if (hasWon(g,p)) break;
        g.goldSales = 0;
        g.phase = 'action';
        g.underway = null;
      }
      if (g.scenario==='rivers' || coast || cargo || explorer) {
        if (type==='END_TURN') g.goldBuys = 0;
        if (['BANK_TRADE','OFFER_TRADE','ACCEPT_TRADE','REJECT_TRADE','CANCEL_TRADE'].includes(type)) {
          if (!riverTrade(g,p,action,explorer?.rates ?? base.rates)) return invalid();
          break;
        }
      }
      if (mobileKnights(g) && (type === 'BANK_TRADE' || type === 'OFFER_TRADE')) {
        if (!base.watch.trade(g,p,action,base.rates)) return invalid();
        break;
      }
      if (type === 'END_TURN' && mobileKnights(g) && p.devCards.length > 4 &&
          (phase !== 'action' || !base.watch.trim(g,p,action.indices))) return reject('Choose progress cards to return.');
      if (type === 'END_TURN' && defenseGame(g)) {
        delete p.freight;
        delete p.docks;
        for (const v of g.vertices) if (v.knight?.playerId === id) {
          v.knight.promoted = false;
          delete v.knight.activated;
        }
      }
      if (type==='END_TURN' && g.wagonPending) {
        if (phase!=='action') return invalid();
        if (wagonSites(g).length) {
          openCouncil(g);
          break;
        }
        g.wagonPending = false;
      }
      if (type === 'END_TURN' && fleet && atFort(p)) {
        if (phase !== 'action') return invalid();
        battle(g,p,random);
        if (hasWon(g,p)) break;
      }
      if (type === 'END_TURN' && clothEnd(g)) {
        if (phase !== 'action') return invalid();
        finishCloth(g);
        break;
      }
      if (type === 'END_TURN' && g.settings.paired) {
        if (g.phase !== 'action') return invalid();
        endPair(g,p);
        break;
      }
      if (defenseGame(g) && type === 'DISCARD_CARDS') return invalid();
      if (type === 'BUILD_CITY' && mobileKnights(g)) {
        if (!base.watch.upgradeSites(g,p).includes(v)) return reject('Choose a marked settlement first.');
        delete v.rebuild;
      }
      if ((defenseGame(g) || g.scenario === 'voyage') &&
          (type === 'BUY_DEV_CARD' || type.startsWith('PLAY_'))) return invalid();
      // Existing phase checks, development deck, trades, discard and special building order.
      // Only our reducer can decide a scenario with a second victory condition.
      // Suppress the publisher's point-only check for this call, including city upgrades.
      const conditional = cargo || coast || g.scenario==='rivers' || g.scenario==='fishing' || fleet || g.settings?.routes === 'wonders';
      if (conditional) g.settings.victoryPoints = Number.MAX_SAFE_INTEGER;
      // CN3081 p.9 and CN3083 p.3. Let the publisher validate the hand
      // and carry out just this card. Keep the outstanding roll across
      // free ships, island discoveries, port choices and checkpoints.
      if (phase==='roll' && (g.settings.routes && g.settings.boardSetup || traderBaseCards(g)) &&
          ['PLAY_MONOPOLY','PLAY_YEAR_OF_PLENTY','PLAY_ROAD_BUILDING'].includes(type)) {
        g.phase = 'action';
        g.beforeRoll = true;
      }
      const result = type === 'BUY_DEV_CARD' ? base.buy(g, deck, id, action) : base.play(action, id, g);
      if (!result.valid) return result;
      g = result.newState;
      if (conditional) g.settings.victoryPoints = state.settings.victoryPoints;
      newDeck = result.newDeck ?? deck;
      if (type === 'END_TURN') {
        if (g.scenario === 'voyage') for (const e of g.edges) {
          if (e.ship?.playerId === id) Object.assign(e.ship, {left:4, boosted:false, stopped:false});
        }
        g.newShips = [];
        g.movedShip = false;
      }
    }
  }
  if (explorer && !Object.keys(g.missions).length && g.phase==='move_robber') g.phase = 'action';
  if (g.beforeRoll && !g.freeRoadsRemaining && g.phase === 'action') {
    delete g.beforeRoll;
    g.phase = 'roll';
  }
  if (coast && (type==='BUILD_SETTLEMENT' || type==='BUILD_CITY')) coast.invade(g,random);
  if (g.scenario==='merchant-trains' && ['BUILD_SETTLEMENT','BUILD_CITY'].includes(type)) {
    trainScore(g);
    if (phase==='action' && wagonSites(g).length) g.wagonPending = true;
  }
  if (g.scenario === 'harbors' && ['PLACE_INITIAL_SETTLEMENT', 'BUILD_SETTLEMENT', 'BUILD_CITY'].includes(type))
    updatePorts(g);
  if (g.status === 'playing' && !g.council && g.phase !== 'special_building' && g.phase !== 'fish_choice' && !g.retreat && !g.raidChoices && !g.progressChoice &&
      hasWon(g,byId(g, g.currentPlayerId))) {
    g.status = 'finished';
    g.winnerId = g.currentPlayerId;
    record(g, g.winnerId, 'won the game');
  }
  // Keep the publisher's log window. No turn or round limit.
  g.log = g.log.slice(-200);
  return { valid: true, newState: g, newDeck };
}

// The remaining universal choices (city, cards and ports) are checked by mayEnd.
export function scenarioIdle(g, p) {
  if (!['twin-isles', 'far-shores', 'new-shores', 'four-islands', 'fog-islands', 'through-desert',
    'forgotten-tribe','cloth-trade','pirate-islands','wonders','new-world','fishing','merchant-trains','rivers','barbarian-attack','harbors', 'friendly'].includes(g.scenario)) return false;
  if (g.council || g.wagonPending) return false;
  if (g.scenario==='barbarian-attack' && (g.phase!=='action' || g.edges.some((e) => e.guard===p.id))) return false;
  if (g.scenario==='rivers' || g.scenario==='barbarian-attack') {
    // A port can still buy gold when the resource bank is completely empty.
    const stock = goods.some((k) => g.bank[k]);
    if (bridgeSites(g,p).length || (stock ? p.coins>=2 && g.goldBuys<2 : goods.some((k) => p.resources[k]>=2)))
      return false;
  }
  if (g.scenario==='fishing' && (g.phase!=='action' || bootTargets(g,p).length ||
      Object.keys(fishPrices).some((k) => fishAction(g,p,k)))) return false;
  if (g.settings?.routes === 'fleet' && (g.phase !== 'action' || atFort(p))) return false;
  if (g.phase === 'place_port' || clothEnd(g)) return false;
  if (g.settings?.routes === 'wonders' && (p.wonder ? canPay(p,wonders[p.wonder].cost) :
      Object.keys(wonders).some((key) => canClaim(g,p,key)))) return false;
  if (p.settlementsBuilt < 5 && canPay(p, costs.settlement) && g.vertices.some((v) => canSettle(g, p.id, v)))
    return false;
  if (p.roadsBuilt < 15 && canPay(p, costs.road) && g.edges.some((e) => canLink(g, p.id, e, 'road'))) return false;
  if (p.shipsBuilt < 15 && canPay(p, costs.ship) && g.edges.some((e) => canLink(g, p.id, e, 'ship'))) return false;
  return !g.edges.some((e) => openShip(g, p.id, e) && g.edges.some((to) => canLink(g, p.id, to, 'ship', e.id)));
}

// Chart coordinates are row, column, then clockwise side from east.
// A corner is shared by that side and the next side. The frame includes
// a producing pasture on the west and a sea space on the east.
// CN3085 Mission Guide pp. 4–5. The app's seat palette starts red, blue.
const opening = [
  {town:[5,0,0],road:[6,0,5],harbor:[0,1,1],ship:[0,1,1],hand:['ore','brick','wood']},
  {town:[0,0,1],road:[0,0,1],harbor:[5,1,0],ship:[6,1,5],hand:['ore','wheat','wool']},
  {town:[3,1,2],road:[3,1,2],harbor:[3,2,1],ship:[3,2,1],hand:['wool','ore','wheat']},
  {town:[2,0,2],road:[2,0,2],harbor:[2,1,0],ship:[3,2,5],hand:['wool','brick']},
];
const homeNumbers = [[11,9],[3,8],[4,10],[6,12,8],[10,4],[11,6],[3,5]];

export function expeditionChart(key,big,variable=false) {
  if (Object.hasOwn(distances,key)) return missionBoard(key,big,variable);
  if (key!=='land' || big) return null;
  return {
    expedition:true, starts:opening, pool:'', numbers:homeNumbers,
    rows:['mf..PP','wp..PPP','bp..P.PP','pmf......','wp..G.GG','fb..GGG','mf..GG'],
    offsets:[0,-1,-2,-3,-2,-1,0], harbors:[], anchors:[], tracks:{},
    parrot:{sea:2,gold:0}, goose:{sea:2,gold:0},
  };
}
// Scenario maps use a left-aligned home island, a central sailing lane,
// and mirrored exploration areas. Only the island terrain marked * is
// shuffled. The coast printed on the frame always supplies pasture 6.
// CN3085 missions pp. 8, 14, 16 and rulebook pp. 3–7.
// CN3086 pp. 4–7 inserts two more rows and changes the blind pools.
const extendedNumbers = [[2,9],[11,8],[4,10],[10,3,8],[6,5,4,5],[3,10,6],[8,4],[11,6],[12,9]];
const distances = {
  lairs:['..PPP','..PPPP','..PP.PP'],
  fish:['..PPP','..PPPP','..PP.PP'],
  spice:['..PPPP','..PPPPP','..PP.P.P'],
  full:['..PPPPP','..PPPPPP','..PP.P.PP'],
};
const extendedDistances = {
  lairs:['..P.P','..PPPP','..PPPPP','..P.P.P'],
  fish:['..P.PP','..PPPPP','..PPP..P','..P.PP.P'],
  spice:['..P.PP','..PPPPP','..PPP..P','..P.PP.P'],
  full:['..P.P.P','..PPPPPP','..PPPPPPP','..P.P.P.P'],
};
const rewards = [0,1,1,2,2,2,3,3];
const spiceRewards = [0,1,1,2,2,3,3];

// CN3085 p. 8 prints this island for Pirate Lairs. The optional
// shuffle on p. 9 leaves the frame pasture and every number in place.
const lairIsland = ['pf','wp','bm','pmf','wp','fm','bf'];
function missionBoard(key,big,variable) {
  const numbers = big ? extendedNumbers : homeNumbers;
  const zone = (big ? extendedDistances : distances)[key];
  const depth = zone.length;
  const width = zone[0].length+2+depth;
  const docks = key!=='lairs';
  const gold = key!=='spice';
  const spices = key==='spice' || key==='full';
  const harbors = [], anchors = [];
  const rows = numbers.map((tokens,i) => {
    const j = Math.min(i,2*depth-i);
    const home = key==='lairs' && !big && !variable ? lairIsland[i] :
      j===depth ? 'p'+'*'.repeat(tokens.length-1) : '*'.repeat(tokens.length);
    harbors.push([i,tokens.length-1,5],[i,tokens.length-1,0]);
    if (i!==depth) return home+(i<depth ? zone[j] : zone[j].replaceAll('P','G'));
    if (docks) anchors.push([i,home.length,4],[i,home.length,1]);
    return (home+(docks?'C':'')).padEnd(width,'.');
  });
  const tracks = {};
  if (gold) tracks.lairs = rewards;
  if (docks) tracks.fish = rewards;
  if (spices) tracks.spice = spiceRewards;
  function blind(north) {
    const sea = key==='fish'?0:key==='lairs'&&!big?2:1;
    const fewer = !big && key==='fish';
    return {
      sea,gold:gold ? big?4:fewer&&!north?2:3 : 0,
      shoals:north?[1,2,3]:[4,5,6],fish:docks ? fewer&&north?2:3 : 0,
      farms:spices?['swift','gold',north?5:4]:[],
    };
  }
  return {
    expedition:true,rows,numbers,harbors,anchors,tracks,
    lairCount:gold ? big?8:6 : 0,
    offsets:rows.map((_,i) => Math.abs(i-depth)-depth),
    pool:big?'bbbfffffpppppwwwmmmmm':'bbffffpppwwmmm',
    parrot:blind(true),goose:blind(false),
  };
}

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
    const values = input.trim().split(/[\\s,]+/);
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

// The 2025 game and Knight Patrol use moving knights. City Watch keeps
// stationary pieces. Legacy saves keep their original progress packs.
export function watchRules(official = false) {
  const mobile = (g) => g.scenario === 'knights' || g.scenario === 'cities-knights';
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
  const commerce = {
    pier: ['Dock trades', 'Once per rival this turn, offer a resource for a commodity they choose.', 2],
    dues: ['Collect dues', 'Look at a higher scorer’s hand and take two goods.', 2],
    merchant: ['Merchant', 'Claim 1 point and a 2:1 rate on a nearby tile until someone takes the merchant.', 6],
    freight: ['Freight', 'Pick one good to trade at 2:1 for this turn.', 2],
    levy: ['Resource levy', 'Take up to two of one resource from each rival.', 4],
    tariff: ['Commodity levy', 'Take one matching commodity from each rival who has it.', 2],
  };
  const packs = {paper:science,cloth:commerce};
  const log = (g, playerId, text) => g.log.push({ timestamp:Date.now(), playerId, text });
  const count = (p) => Object.values(p.resources).reduce((a,b) => a+b, 0);
  const knights = (g,p) => g.vertices.filter((v) => v.knight?.playerId === p.id);
  const strength = (g,p) => knights(g,p).reduce((n,v) => n + (v.knight.active ? v.knight.rank : 0), 0);
  const cities = (g,p) => g.vertices.filter((v) => v.building?.playerId === p.id && v.building.type === 'city');
  const readyCities = (g,p) => cities(g,p).filter((v) => !v.metro);
  const force = (g) => g.players.reduce((n,p) => n + strength(g,p), 0);
  const threat = (g) => g.players.reduce((n,p) => n + p.citiesBuilt, 0);
  const politics = councilRules({knights,count,clockwise,activate,displace,recruitSites,take,log});
  packs.coin = politics.cards;
  const cardInfo = (key) => science[key] ?? commerce[key] ?? politics.cards[key] ?? effects[key];
  if (official) {
    const titles = {
      forecast:'Alchemy', hoist:'Crane', stonework:'Engineering', exchange:'Invention', harvest:'Irrigation',
      clinic:'Medicine', quarry:'Mining', paving:'Road Building', forge:'Smithing', press:'Printing',
      pier:'Commercial Harbor', dues:'Guild Dues', freight:'Merchant Fleet', levy:'Resource Monopoly', tariff:'Trade Monopoly',
      reroute:'Diplomacy', muster:'Encouragement', intel:'Espionage', oust:'Intrigue', losses:'Sabotage',
      collection:'Taxation', defection:'Treason', charter:'Constitution', gifts:'Wedding',
    };
    for (const [key,title] of Object.entries(titles)) cardInfo(key)[0] = title;
    science.exchange[1] = 'Swap two discs other than 2, 6, 8 and 12. Leave the robber in place.';
  }
  function give(g,p,key,n) {
    p.resources[key] += n;
    g.bank[key] -= n;
  }
  function pricesForTrade(g,p,harborRates) {
    const rates = harborRates(p.id,g.vertices);
    const port = g.vertices.some((v) => v.building?.playerId === p.id && v.harbor?.type === 'generic');
    const price = p.levels.cloth >= 3 ? 2 : port ? 3 : 4;
    for (const key of materials) rates[key] = price;
    const specialty = terrain[g.hexes[p.merchant]?.type];
    if (specialty) rates[specialty] = 2;
    for (const k of p.freight ?? []) rates[k] = 2;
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
      g.bank[key] = g.players.length > 4 ? (mobile(g) ? 18 : 15) : 12;
      g.private.piles[key] = [];
    }
    if (mobile(g)) {
      g.progressStock = {};
      for (const [track,pack] of Object.entries(packs)) {
        const cards = Object.entries(pack).flatMap(([key,entry]) => Array(entry[2]).fill(key));
        g.private.piles[track] = shuffle(g.private,cards);
        g.progressStock[track] = cards.length;
      }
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
    const track = materials.find((k) => decks[k].includes(key) || Object.hasOwn(packs[k] ?? {},key));
    if (mobile(g)) {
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
    if (card === 'press' || card === 'charter') {
      p.progressPoints = (p.progressPoints ?? 0) + 1;
      log(g,p.id,'earned ' + cardInfo(card)[0] + ' (+1)');
      return;
    }
    p.devCards.push(card);
    log(g,p.id,'drew a progress card');
  }
  function pillage(g,p,city) {
    // With no spare settlement this site still uses the player's city
    // piece. It produces and scores as a settlement until rebuilt.
    if (mobile(g) && p.settlementsBuilt >= 5) city.rebuild = true;
    city.building.type = 'settlement';
    delete city.wall;
    ++p.settlementsBuilt;
    --p.citiesBuilt;
    log(g,p.id,city.rebuild ? 'lost a city · Rebuild the marked site first' : 'lost a city to a raid');
  }
  function upgradeSites(g,p) {
    const owned = g.vertices.filter((v) => v.building?.playerId === p.id && v.building.type === 'settlement');
    const rebuilds = owned.filter((v) => v.rebuild);
    return rebuilds.length ? rebuilds : owned;
  }
  function attack(g,random) {
    const choices = [];
    g.fleet = 0;
    if (++g.attacks === 1) g.hexes.find((h) => h.type === 'desert').hasRobber = true;
    const defense = force(g), enemy = threat(g);
    if (defense >= enemy && (g.scenario === 'cities-knights' || enemy > 0 || (mobile(g) && defense > 0))) {
      const top = Math.max(...g.players.map((p) => strength(g,p)));
      const leaders = g.players.filter((p) => strength(g,p) === top);
      if (leaders.length === 1) {
        ++leaders[0].defenses;
        log(g,leaders[0].id,'led the defense (+1)');
      } else if (mobile(g)) {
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
        if (mobile(g) && sites.length > 1) choices.push({id:p.id,kind:'pillage'});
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
  function event(g,a,b,random,won) {
    const face = random(g.private,6);
    if (face < 3) {
      g.event = ++g.fleet === 7 ? attack(g,random) : 'Fleet advances';
    } else {
      const key = materials[face-3];
      g.event = tracks[key] + ' · ' + a;
      const recipients = mobile(g) ? clockwise(g).map((id) => g.players.find((p) => p.id === id)) : g.players;
      for (const p of recipients) {
        if (!p.levels[key] || a > p.levels[key]+1) continue;
        progress(g,p,key,random);
        if (g.scenario === 'cities-knights' && p.id === g.currentPlayerId && won(g,p)) break;
        if (mobile(g) && p.id !== g.currentPlayerId && p.devCards.length > 4)
          (g.raidChoices ??= []).push({id:p.id,kind:'return_progress'});
      }
    }
    log(g,g.currentPlayerId,g.event);
    // A public VP can end the roller's turn before production or discards.
    if (g.scenario === 'cities-knights' && won(g,g.players.find((p) => p.id === g.currentPlayerId))) return;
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
  function resolveRaid(g,p,{kind,key,vertexId,indices},random,won) {
    const next = g.raidChoices?.[0];
    if (next?.id !== p.id || kind !== next.kind) return false;
    if (kind === 'reward') {
      if (!materials.includes(key) || g.progressStock?.[key] === 0) return false;
      progress(g,p,key,random);
      if (g.scenario === 'cities-knights' && p.id === g.currentPlayerId && won(g,p)) {
        delete g.raidChoices;
        g.phase = 'action';
        return true;
      }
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
    if (!mobile(g)) return [];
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
  function displace(g,to,displaced) {
    if (destinations(g,to.id,displaced,true).length) {
      g.retreat = {from:to.id,knight:displaced};
      g.phase = 'retreat';
    } else log(g,displaced.playerId,'returned a stranded knight to supply');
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
      if (displaced) displace(g,to,displaced);
    }
    return true;
  }
  function activate(g,k) {
    if (k.active) return;
    k.active = true;
    if (mobile(g)) k.activated = true;
  }
  const prices = {
    recruit: {wool:1,ore:1}, promote:{wool:1,ore:1}, activate:{wheat:1}, wall:{brick:2},
  };
  function recruitSites(g,p) {
    return g.vertices.filter((v) => !v.building && !v.knight &&
      v.adjacentEdgeIds.some((i) => g.edges[i].road?.playerId === p.id));
  }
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
    return room(1) ? recruitSites(g,p) : [];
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
      const choose = mobile(g) && gain && (sites.length > 1 || vertexId != null);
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
      upgradeSites(g,p) : [];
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
    if (!mobile(g) || !g.progressStock || g.currentPlayerId !== p.id) return false;
    if (key === 'forecast') return g.phase === 'roll' && Array.isArray(dice) && dice.length === 2 &&
      [dice[0],dice[1]].every((n) => Number.isInteger(n) && n >= 1 && n <= 6);
    if (g.phase !== 'action') return false;
    if (key === 'hoist') return improve(g,p,track,true,vertexId,1);
    if (key === 'harvest' || key === 'quarry') {
      const resource = key === 'harvest' ? 'wheat' : 'ore';
      const amount = yieldAmount(g,p,resource);
      if (g.scenario === 'cities-knights' && !amount) return false;
      give(g,p,resource,amount);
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
        delete v.rebuild;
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
  function merchantTiles(g,p) {
    const touching = new Set(g.vertices.filter((v) => v.building?.playerId === p.id).flatMap((v) => v.adjacentHexIds));
    return g.hexes.filter((h) => touching.has(h.id) && (terrain[h.type] || h.type === 'desert'));
  }
  function higherScores(g,p,points) {
    return g.players.filter((q) => points(q) > points(p));
  }
  function take(p,q,key,n) {
    q.resources[key] -= n;
    p.resources[key] += n;
  }
  function useCommerce(g,p,{key,resource,hexId,targetId},points) {
    if (g.phase !== 'action' || g.currentPlayerId !== p.id || g.progressStock?.cloth == null) return false;
    if (key === 'merchant') {
      if (!merchantTiles(g,p).some((h) => h.id === hexId)) return false;
      for (const q of g.players) delete q.merchant;
      p.merchant = hexId;
    } else if (key === 'dues') {
      const other = higherScores(g,p,points).find((q) => q.id === targetId);
      if (!other) return false;
      if (count(other)) {
        g.progressChoice = {kind:key,id:p.id,targetId};
        g.phase = 'progress_choice';
      }
    } else if (key === 'pier') {
      if (g.pairLead != null || g.settings.maritimeOnly) return false;
      // Multiple copies grant separate opportunities. They can be used in
      // any order, interleaved with building and other cards on this turn.
      p.docks ??= {};
      for (const q of g.players) if (q !== p) p.docks[q.id] = (p.docks[q.id] ?? 0)+1;
    } else {
      if (typeof resource !== 'string' || !Object.hasOwn(g.bank,resource)) return false;
      if (key === 'freight') {
        (p.freight ??= []).push(resource);
      } else {
        if (materials.includes(resource) !== (key === 'tariff')) return false;
        for (const q of g.players) if (q !== p)
          take(p,q,resource,Math.min(key === 'levy' ? 2 : 1,q.resources[resource]));
        log(g,p.id,'called for ' + resource);
      }
    }
    return true;
  }
  function offerDock(g,p,{resource,targetId}) {
    const other = g.players.find((q) => q.id === targetId);
    if (g.currentPlayerId !== p.id || !other || other === p || !p.docks?.[targetId] ||
        g.pairLead != null || g.settings.maritimeOnly || typeof resource !== 'string' ||
        !Object.hasOwn(g.bank,resource) || materials.includes(resource) || !p.resources[resource]) return false;
    --p.docks[targetId];
    if (materials.some((k) => other.resources[k])) {
      // The offered resource stays face down until the recipient chooses.
      g.private.dockResource = resource;
      g.progressChoice = {kind:'dock_reply',id:other.id};
      g.phase = 'progress_choice';
    } else log(g,other.id,'had no commodity to exchange');
    return true;
  }
  function resolveProgress(g,p,action) {
    const {kind,cards,resource} = action;
    const choice = g.progressChoice;
    if (choice?.id !== p.id || choice.kind !== kind) return false;
    if (kind === 'dues') {
      const q = g.players.find((q) => q.id === choice.targetId);
      if (!Array.isArray(cards) || cards.length !== Math.min(2,count(q))) return false;
      for (const k of cards) {
        if (typeof k !== 'string' || !Object.hasOwn(g.bank,k) || !q.resources[k]) return false;
        take(p,q,k,1);
      }
    } else if (kind === 'dock_reply') {
      const q = g.players.find((q) => q.id === g.currentPlayerId);
      const offered = g.private.dockResource;
      if (!materials.includes(resource) || !p.resources[resource] || !q.resources[offered]) return false;
      take(p,q,offered,1);
      take(q,p,resource,1);
      delete g.private.dockResource;
      log(g,p.id,'exchanged goods at the dock');
    } else return politics.resolve(g,p,action);
    delete g.progressChoice;
    g.phase = 'action';
    return true;
  }
  function play(g,p,action,random,points,canLink,won) {
    const { kind, key, resource, vertexId, cards } = action;
    if (typeof kind !== 'string') return false;
    if (g.phase === 'progress_choice') return resolveProgress(g,p,action);
    if (g.phase === 'raid_choice') return resolveRaid(g,p,action,random,won);
    if (['retreat','march','chase'].includes(kind)) return maneuver(g,p,action);
    if (kind === 'progress' && typeof key === 'string' && materials.some((k) => Object.hasOwn(packs[k],key))) {
      const i = p.devCards.indexOf(key);
      if (i === -1 || !mobile(g)) return false;
      if (g.scenario === 'cities-knights' && key === 'paving' &&
          (p.roadsBuilt >= 15 || !g.edges.some((e) => canLink(g,p.id,e,'road')))) return false;
      const applied = Object.hasOwn(science,key) ? useScience(g,p,action) :
        Object.hasOwn(commerce,key) ? useCommerce(g,p,action,points) : politics.play(g,p,action,random,points,canLink);
      if (!applied) return false;
      putBack(g,p,i);
      log(g,p.id,'played ' + cardInfo(key)[0]);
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
    else if (kind === 'dock') return offerDock(g,p,action);
    else if (kind === 'market') {
      if (g.scenario === 'cities-knights') return false;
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
  return { materials, tracks, effects, cardInfo, scienceTargets, yieldAmount, merchantTiles, higherScores, politics, recruitSites,
    trim, trade, pricesForTrade,
    terms, prepare, event, strength, force, threat, sites, targets, readyCities, upgradeSites, metroClaim, improve, play, count };
}

// Politics can change the acting seat without changing whose turn it is.
// Keep only public targets and the remaining seat order in progressChoice.
function councilRules({knights,count,clockwise,activate,displace,recruitSites,take,log}) {
  const cards = {
    reroute: ['Roadworks', 'Remove an open road. If it’s yours, you may rebuild it elsewhere.', 2],
    muster: ['Muster', 'Activate every resting knight for free.', 2],
    intel: ['Spyglass', 'See a rival’s progress cards. You may take one.', 3],
    oust: ['Expel', 'Displace a rival knight touching one of your roads.', 2],
    losses: ['Setback', 'Rivals tied with you or ahead discard half their goods, rounded down.', 2],
    collection: ['Sweep', 'Move the robber and steal one random good from each neighboring rival.', 2],
    defection: ['Defection', 'A rival removes a knight. Place one of equal or lower rank in the same active state.', 2],
    charter: ['Charter', 'Score a public point immediately.', 1],
    gifts: ['Celebration', 'Each rival ahead of you gives you two goods of their choice if able.', 2],
  };
  const seat = (g,id) => g.players.find((q) => q.id === id);
  function rivals(g,p,key) {
    return g.players.filter((q) => q !== p && (key === 'intel' ?
      (q.hiddenDevCardCount ?? q.devCards.length) > 0 : knights(g,q).length > 0));
  }
  function openRoads(g) {
    return g.edges.filter((e) => e.road && e.vertexIds.some((i) => {
      const v = g.vertices[i], owner = e.road.playerId;
      // A rival interrupting the route does not turn a through-road into
      // an open end. A knight at the end must retain its connection.
      return v.building?.playerId !== owner && v.knight?.playerId !== owner &&
        !v.adjacentEdgeIds.some((j) => j !== e.id && g.edges[j].road?.playerId === owner);
    }));
  }
  function expellable(g,p) {
    return g.vertices.filter((v) => v.knight && v.knight.playerId !== p.id &&
      v.adjacentEdgeIds.some((i) => g.edges[i].road?.playerId === p.id));
  }
  function ranks(g,p,limit) {
    return [1,2,3].filter((n) => n <= limit && knights(g,p).filter((v) => v.knight.rank === n).length < 2);
  }
  function required(p,kind) {
    return kind === 'gifts' ? Math.min(2,count(p)) : Math.floor(count(p)/2);
  }
  function prompt(g,choice) {
    g.progressChoice = choice;
    g.phase = 'progress_choice';
    return true;
  }
  function play(g,p,{key,edgeId,to,vertexId,hexId,targetId},random,points,canLink) {
    if (g.phase !== 'action' || p.id !== g.currentPlayerId || g.progressStock?.coin == null) return false;
    if (key === 'reroute') {
      const e = openRoads(g).find((e) => e.id === edgeId);
      if (!e) return false;
      const owner = seat(g,e.road.playerId);
      if (to != null) {
        if (owner !== p || !Number.isInteger(to) || !canLink(g,p.id,g.edges[to],'road',edgeId)) return false;
        g.edges[to].road = e.road;
      } else --owner.roadsBuilt;
      e.road = null;
    } else if (key === 'muster') {
      const troops = knights(g,p);
      if (!troops.some((v) => !v.knight.active)) return false;
      for (const v of troops) activate(g,v.knight);
    } else if (key === 'intel' || key === 'defection') {
      if (!rivals(g,p,key).some((q) => q.id === targetId)) return false;
      return prompt(g,key === 'intel' ? {kind:key,id:p.id,targetId} : {kind:'surrender',id:targetId});
    } else if (key === 'oust') {
      const v = expellable(g,p).find((v) => v.id === vertexId);
      if (!v) return false;
      const knight = v.knight;
      delete v.knight;
      displace(g,v,knight);
    } else if (key === 'losses' || key === 'gifts') {
      const remaining = clockwise(g).slice(1).filter((id) => {
        const q = seat(g,id);
        return (key === 'losses' ? points(q) >= points(p) : points(q) > points(p)) && required(q,key);
      });
      if (remaining.length) return prompt(g,{kind:key,id:remaining.shift(),remaining});
    } else if (key === 'collection') {
      const tile = Number.isInteger(hexId) && g.hexes[hexId];
      if (!g.attacks || !tile || tile.hasRobber || tile.type === 'sea') return false;
      for (const h of g.hexes) h.hasRobber = h === tile;
      const adjacent = new Set(g.vertices.filter((v) => v.building && v.adjacentHexIds.includes(hexId))
        .map((v) => v.building.playerId));
      for (const id of clockwise(g).slice(1)) {
        if (!adjacent.has(id)) continue;
        const q = seat(g,id);
        const hand = Object.keys(g.bank).flatMap((k) => Array(q.resources[k]).fill(k));
        if (hand.length) take(p,q,hand[random(g.private,hand.length)],1);
      }
    } else return false;
    return true;
  }
  function resolve(g,p,{kind,index,cards,vertexId,rank,pass}) {
    const choice = g.progressChoice;
    const owner = seat(g,g.currentPlayerId);
    if (kind === 'intel') {
      const q = seat(g,choice.targetId);
      if (pass !== true) {
        if (!Number.isInteger(index) || index < 0 || index >= q.devCards.length) return false;
        p.devCards.push(...q.devCards.splice(index,1));
      }
    } else if (kind === 'gifts' || kind === 'losses') {
      if (!cards || typeof cards !== 'object' || Array.isArray(cards)) return false;
      const entries = Object.entries(cards);
      if (entries.some(([k,n]) => !Object.hasOwn(g.bank,k) || !Number.isInteger(n) || n < 0 || n > p.resources[k]) ||
          entries.reduce((s,[,n]) => s+n,0) !== required(p,kind)) return false;
      for (const [k,n] of entries) {
        if (kind === 'gifts') take(owner,p,k,n);
        else { p.resources[k] -= n; g.bank[k] += n; }
      }
      log(g,p.id,kind === 'gifts' ? 'contributed goods' : 'discarded goods');
      if (choice.remaining.length) {
        choice.id = choice.remaining.shift();
        return true;
      }
    } else if (kind === 'surrender') {
      const v = knights(g,p).find((v) => v.id === vertexId);
      if (!v) return false;
      const {rank,active} = v.knight;
      delete v.knight;
      log(g,p.id,'returned a knight');
      if (ranks(g,owner,rank).length && recruitSites(g,owner).length)
        return prompt(g,{kind:'enlist',id:owner.id,rank,active});
    } else if (kind === 'enlist') {
      if (pass !== true) {
        const v = recruitSites(g,p).find((v) => v.id === vertexId);
        if (!v || !ranks(g,p,choice.rank).includes(rank)) return false;
        v.knight = {playerId:p.id,rank,active:choice.active};
        log(g,p.id,'placed a rank ' + rank + ' knight');
      }
    } else return false;
    delete g.progressChoice;
    g.phase = 'action';
    return true;
  }
  return {cards,play,resolve,openRoads,expellable,rivals,ranks,required};
}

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
  } : {'cities-knights':'cities','trade-wagons':'cargo'}[scenario.id] ?? scenario.routes;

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

// Bindings for the exact publisher release in publisher.json, private to its opaque
// frame. The module mounts its root during import, so select its component before
// that call. Only custom tables receive this prelude and the additional bindings.
const scenarioEntry = \`
  $_ = function ScenarioRoot() {
    const view = Oe(s => s.scenarioView);
    return view ? R.createElement(view) : null;
  };
\`;
const scenarioBindings = \`
  export function installScenario(create) {
    const api = {
      React: R, Board: Fy, Tile: eC, Harbor: lC, Hand: b_, Cards: v_, Dice: x_, Pass: O_,
      BuildMenu: k_, Crown: $n, Package: Tg, WifiOff: mo, Users: ho, Messages: Ld, Help: xg,
      Trade: hg, Discard: E_, Card: N_, Log: Pb, Chat: __, Bank: Rb, icons: rr, tileSize: Jt,
      player: j5, specs: zn, play: Fk, buy: T5, distribute: vk, center: Tl, colors: jt, rates: vl
    };
    const table = create(api);
    sC = ({onVertexClick}) => onVertexClick();
    eC = table.Tile;
    Oe.getState().initLobby();
    Oe.setState({scenarioView: table.App});
  }
\`;

function scenarioTable(api, store, scenario, mode, start) {
  const { createElement: h, useMemo, useState, useEffect, Fragment } = api.React;
  const local = mode === 'local', onlineHost = mode === 'host';
  const {watch, voyage, ocean} = api;
  const fishing = scenario.id === 'fishing';
  const trains = scenario.id === 'merchant-trains';
  const rivers = scenario.id === 'rivers';
  const traders = scenario.family === 'Traders & Barbarians';
  const cities = scenario.id === 'cities-knights';
  const patrol = cities || scenario.id === 'knights';
  const coast = api.coast;
  const cargo = api.cargo;
  const explorer = api.explorer;
  const coins = !!explorer || rivers || !!coast || !!cargo;
  const market = patrol || coins;
  const archipelago = scenario.routes === 'archipelago';
  const fog = scenario.routes === 'fog';
  const desert = scenario.routes === 'desert';
  const tribe = scenario.routes === 'tribe';
  const cloth = scenario.routes === 'cloth';
  const world = scenario.routes === 'world';
  const monuments = scenario.routes === 'wonders';
  const pirates = scenario.routes === 'fleet';
  const chart = pirates || monuments || world || archipelago || fog || desert || tribe || cloth || scenario.routes === 'shores';
  const portName = (type) => type === 'generic' ? '3:1' : type + ' 2:1';
  const titleFor = (seats) => archipelago && seats > 4 ? 'Six Islands' : scenario.name;
  const button = (text, onClick, props = {}) => h('button', { type: 'button', className: 'sc-btn', onClick, ...props }, text);
  const primary = (label, click, disabled = false) =>
    button(label, click, { disabled, className: 'sc-btn sc-main gold-btn font-outfit' });
  const dot = (p) => h('i', { style: { background: p.color }, className: 'sc-dot' });
  const size = api.tileSize;
  const center = (hex) => api.center(hex.q, hex.r);
  const location = (v) => [v.x * size, v.y * size];

  function Lobby() {
    const { onlineLobby: lobby, localPlayerId, updateOnlineProfile, updateOnlineSettings } = store();
    const [seed, setSeed] = useState(mapSeed);
    const [backs, setBacks] = useState('');
    const [setup, setSetup] = useState('fixed');
    const [localOptions, setOptions] = useState({});
    const [edit, editTile] = useState(null);
    const [count, setCount] = useState(3);
    const [names, setNames] = useState(Array(6).fill(''));
    const seats = local ? names.slice(0, count).map((name, i) => ({
      name: name.trim() || 'Player ' + (i + 1), color: api.colors[i].hex, isBot: false,
    })) : lobby?.players ?? [];
    const roster = pirates ? fleetRoster(seats,api.colors) : seats;
    const [variable,setVariable] = useState(false);
    const choice = explorer && roster.length<=4 && !!api.layout.alternate;
    const mixed = choice && (local ? variable : !!lobby?.settings.variableIsland);
    const layout = useMemo(()=>api.boardFor(roster.length,mixed,backs),[roster.length,mixed,backs]);
    const tokens = explorer && (local || onlineHost) ? layout?.lairCount : 0;
    const values = tokens ? explorer.readLairs(layout,backs) : [];
    const value = local ? seed : lobby?.settings.mapSeed;
    const options = boardOptions(api.layout,roster.length);
    const requested = local ? setup : lobby?.settings.boardSetup;
    const boardSetup = options.includes(requested) ? requested : options[0];
    const choices = local ? localOptions : lobby?.settings.boardChoices ?? {};
    const changeChoices = (boardChoices) => local ? setOptions(boardChoices) : updateOnlineSettings({boardChoices});
    const changeSetup = (boardSetup) => local ? setSetup(boardSetup) : updateOnlineSettings({boardSetup});
    const preview = useMemo(() => {
      const board = {
        pirate:null, ...scenarioMap(roster.length, value, ocean, !!voyage, layout, boardSetup, choices), players: [], status: 'lobby', turnOrder: [],
      };
      voyage?.prepare(board, shuffled);
      return board;
    }, [roster.length, value, layout, boardSetup, choices]);
    if (!local && !lobby?.settings.scenario) return null;
    const me = roster.find((p) => p.id === localPlayerId);
    const problem = world && worldProblem(preview,roster.length > 4);
    const ready = options.length > 0 && !problem && canStartScenario(scenario,roster) && (local || roster.every((p) => p.isConnected && p.isReady));
    const fixed = boardSetup === 'fixed';
    const starts = layout?.chooseDesert ? preview.hexes.filter(h=>h.type==='desert') :
      robberStarts(api.layout,roster.length,boardSetup,preview.hexes);
    const shuffle = (local || onlineHost) && !layout?.starts && !(cities && fixed) &&
      !(chart && fixed && (fog || archipelago && roster.length<5 ||
        scenario.routes==='shores' || desert && roster.length<5 || tribe && roster.length>4)) &&
      button(mixed?'Printed':'Shuffle', () => {
        if (local) {
          if (choice) setVariable(!mixed);
          if (chart || layout?.chooseDesert) setOptions({});
          setSeed(mapSeed());
        } else updateOnlineSettings({mapSeed:mapSeed(),...(chart ? {boardChoices:{}} : {}),...(choice ? {variableIsland:!mixed} : {})});
      }, {className:'sc-btn sc-shuffle'});
    const editing = world && edit != null && preview.hexes[edit];
    const tiles = world && worldTiles(preview.hexes);
    function replaceTile(token) {
      changeChoices({tiles:tiles.map((t,i) => i === edit ? token : t)});
    }
    function swapTile(index) {
      if (index !== edit) {
        [tiles[index],tiles[edit]] = [tiles[edit],tiles[index]];
        changeChoices({tiles});
      }
      editTile(null);
    }
    return h('div', { className: 'sc-lobby glass-dark rounded-2xl' },
      h('div', { className: 'sc-heading' },
        h('div', null, h('small', null, scenario.family +
          (explorer ? layout.lairCount ? ' · 2025 · Printed tokens' : ' · 2025' : cargo || layout?.traders ? ' · 2025 · Variable setup' : chart || cities ? ' · 2025 · ' + (fixed ? 'Fixed terrain' : 'Variable setup') :
            scenario.routes ? ' · 2025 · Custom map' : ocean || watch ? ' · Custom' : ' · Variant')),
          h('h1', null, titleFor(roster.length))),
        h('strong', null, scenario.target + ' points', (chart || explorer) && shuffle)),
      h('p', null, scenario.hint),
      scenario.pending && h('small',null,scenario.pending),
      (chart || cities) && options.length > 1 && h('div', {className:'sc-row'},
        ...['fixed','variable'].map((key) => button(key === 'fixed' ? 'Fixed' : 'Variable', () => changeSetup(key),
          {key,disabled:!local && !onlineHost,'aria-pressed':key === 'fixed' ? fixed : !fixed}))),
      chart && !fixed && options.includes('printedPorts') && button(boardSetup === 'printedPorts' ? 'Ports as shown' : 'Random ports',
        () => changeSetup(boardSetup === 'printedPorts' ? 'variable' : 'printedPorts'),{disabled:!local && !onlineHost}),
      starts.length > 1 && h('div',{className:'sc-row'},cloth ? 'Robber on 12' : layout?.chooseDesert ? 'Robber on desert' : 'Robber',
        ...starts.map((site,i) => button(String(i+1),() => changeChoices({...choices,robber:site.id}),
          {key:site.id,disabled:!local && !onlineHost,'aria-pressed':site.hasRobber}))),
      (scenario.routes || patrol || traders || explorer) && roster.length > 4 && h('small',null,explorer ?
        'Paired turns · The third player after the roller can build, trade with the bank and sail without a second roll.' : 'Paired turns · The third player after the roller also gets an action turn with bank trades only.'),
      h('div', { className: 'sc-preview' },
        h(api.Board, { gameState: preview, compact: true, showZoomControls: false,
          onVertexClick: () => h(Fragment,null,pieces(preview),world && (local || onlineHost) &&
            preview.hexes.map((tile) => {
              const {x,y} = center(tile);
              return target(x,y,'Adjust tile '+tile.id,() => editing ? swapTile(tile.id) : editTile(tile.id),
                size*.78,tile.id!==edit);
            })) }),
        !chart && !explorer && shuffle),
      world && (local || onlineHost) && (editing ? h(Fragment,null,
        h('small',null,'Tap a second tile to swap, or change this '+editing.type+' here.'),
        h('div',{className:'sc-row'},
          h('select',{className:'sc-btn','aria-label':'Terrain',value:tiles[edit][0],
            onChange:(e) => replaceTile(e.target.value+('.d'.includes(e.target.value) ? '' : editing.numberToken ?? 2))},
            ...Object.entries(chartTerrain).filter(([key]) => key!=='?').map(([key,type]) => h('option',{key,value:key},type))),
          editing.numberToken && h('select',{className:'sc-btn','aria-label':'Number',value:editing.numberToken,
            onChange:(e) => replaceTile(tiles[edit][0]+e.target.value)},
            ...[2,3,4,5,6,8,9,10,11,12].map((n) => h('option',{key:n,value:n},n))),
          button('Done',() => editTile(null)))) :
        h('small',null,'Tap the map to swap or change tiles by agreement. Shuffle resets changes.')),
      problem && h('p',{role:'alert'},problem),
      local ? h('div', { className: 'sc-row' }, 'Players',
        (explorer ? api.layout.extended ? [2,3,4,5,6] : [2,3,4] : [3,4,5,6]).map((n) => button(n, () => setCount(n), {
          key: n, 'aria-pressed': n === count, disabled: n > (scenario.maxPlayers ?? 6),
        }))) :
        h('b', null, roster.length + (explorer ? ' of 2–4 players' : ' of 3–4 players')),
      explorer && roster.length===2 && h('small',null,layout.starts ?
        'Two neutral colors block sites and roads. Only your ships sail.' :
        'Each of you places a neutral harbor and settlement after placing your own.'),
      h('div', { className: 'sc-roster' }, roster.map((p, i) => h('label', { key: i }, dot(p),
        local ? h('input', { value: names[i], placeholder: p.name, 'aria-label': 'Player ' + (i + 1), maxLength: 16,
          onChange: (event) => setNames(names.map((n, j) => i === j ? event.target.value : n)) }) :
          h('span', null, p.name, h('small', null, !p.isConnected ? 'Away' : p.isHost ? 'Host' : p.isReady ? 'Ready' : 'Waiting'))))),
      !!tokens && h('label',{className:'sc-tokens'},
        h('b',null,'Lair tokens · '+tokens+' numbers'),
        h('small',null,'Enter the printed backs in any order, separated by spaces. The game shuffles them.'),
        h('input',{'aria-label':'Lair numbers',type:'text',autoComplete:'off',spellCheck:false,
          value:backs,onChange:(event) => setBacks(event.target.value),'aria-invalid':!!backs && !values}),
        !!backs && !values && h('small',null,'Use '+tokens+' dice totals from 2 to 12, excluding 7.')),
      layout?.needsDiscs && h('label',{className:'sc-tokens'},
        h('b',null,'5–6 player number discs'),
        h('small',null,'Arrange the printed discs A through Y, then Za, Zb, Zc. Enter all 28 face values in that order, separated by spaces.'),
        h('input',{'aria-label':'Extension disc numbers',type:'text',autoComplete:'off',spellCheck:false,maxLength:150,
          value:backs,onChange:event=>setBacks(event.target.value),'aria-invalid':!!backs && !layout.ready}),
        !!backs && !layout.ready && h('small',null,'Use two each of 2 and 12, and three each of 3, 4, 5, 6, 8, 9, 10 and 11.')),
      local || onlineHost ? primary('Start game', () => start(roster, value, backs, mixed, boardSetup, choices), !ready || !values || layout?.ready===false) :
        primary(me?.isReady ? 'Unready' : 'Ready', () => updateOnlineProfile({ isReady: !me.isReady })));
  }

  function Tile(props) {
    if (props.type==='spice') return h(api.Tile,{...props,type:'pasture',numberToken:null});
    if (!['sea','gold','fog'].includes(props.type)) return h(api.Tile, props);
    const gold = props.type === 'gold';
    const points = [[0,-1],[.866,-.5],[.866,.5],[0,1],[-.866,.5],[-.866,-.5]]
      .map(([x,y]) => [x * size, y * size].join(',')).join(' ');
    if (props.type === 'fog') return h('g', { className:'hex-tile', transform:'translate(' + props.cx + ' ' + props.cy + ')' },
      h('polygon', {points,fill:'#7994ac',stroke:'#bad6e3',strokeWidth:2}),
      h('path',{d:'M-21 -14H-5Q9 -14 9 -24T-8 -32M-32 0H26M-22 14H8Q24 14 24 27T9 34',
        stroke:'#e1f5fc',strokeWidth:6,fill:'none',strokeLinecap:'round'}));
    return h('g', { className: 'hex-tile', transform: 'translate(' + props.cx + ' ' + props.cy + ')' },
      h('polygon', { points, fill: gold ? '#cd852b' : '#176790', stroke: gold ? '#ffd778' : '#398bab', strokeWidth: 2 }),
      gold ? h(Fragment, null,
        h('path', { fill: '#ffdb52', stroke: '#894802', strokeWidth: 2, d: 'M-31 -4l12-18 9 1 10-15 12 17 8-3 13 20z' }),
        h('path', { fill: '#fff1a5', d: 'M-19 -21l8 10-18 5zm19-13 10 16-16 2zM19-20l12 17-13-5z' }),
        props.numberToken != null && h('circle', { cy: 18, r: 17, fill: props.isDiceMatch ? '#fff59b' : '#ffedc0' }),
        h('text', { y: 24, textAnchor: 'middle', fill: '#35230c', fontSize: 18, fontWeight: 800 }, props.numberToken),
        props.hasRobber && h('path', { d: 'M-13 0l6-19a9 9 0 1 1 14 0l6 19z', fill: '#142332', stroke: '#fff', strokeWidth: 2 })) :
        h('path', { fill: 'none', stroke: '#56aace', strokeWidth: 2.5, d: 'M-27 0q6 6 12 0t12 0t12 0M-2 13q6 6 12 0t12 0' }));
  }

  function boat(x, y, color, pirate = false) {
    return h('g', { pointerEvents: 'none', transform: 'translate(' + x + ' ' + y + ') scale(' + (pirate ? 1.46 : 1) + ')' },
      h('path', { d: 'M-19 5h38l-7 10h-23zM-3 4v-24L-16 2zM0-19L16 2H0z',
        stroke: pirate ? '#ff9a85' : '#122239', strokeWidth: 3, fill: color, strokeLinejoin: 'round' }),
      h('path', { d: pirate ? 'M-6 -10L6 0M6 -10L-6 0' : 'M-12 8h24', strokeWidth: 2.5, stroke: '#fff' }));
  }

  function edgeCenter(g, e) {
    const [[x, y], [u, v]] = e.vertexIds.map((i) => location(g.vertices[i]));
    return [(x + u) / 2, (y + v) / 2];
  }

  function marker(g,e) {
    const [x,y] = edgeCenter(g,e);
    const kind = e.reward, card = kind === 'card', point = kind === 'point';
    const label = card ? 'Development card' : point ? '1 point' : portName(kind) + ' port';
    return h('g',{key:e.id,transform:'translate('+x+' '+y+')','data-reward':kind,role:'img','aria-label':label},
      h('title',null,label),
      h('circle',{r:21,stroke:'#fff3cd',strokeWidth:3,fill:card ? '#7742aa' : point ? '#994914' : '#135584'}),
      card ? h('path',{d:'M-9 -13h18v26H-9Z M0 -7l5 7-5 7-5-7z',fill:'#ffdf95',fillRule:'evenodd'}) :
        point || kind === 'generic' ?
          h('text',{y:7,textAnchor:'middle',fontSize:20,fontWeight:900,fill:'#fff4b8'},point ? '+1' : '3:1') :
          h('g',{transform:'scale(1.45) translate(-10 -10)',color:'#fff'},api.icons[kind]));
  }

  function shipPosition(g,s) {
    const [x,y] = edgeCenter(g,g.edges[s.at]);
    const peer = g.vessels.find((t) => t!==s && t.at===s.at);
    return [x+(peer ? s.id<peer.id ? -17 : 17 : 0),y];
  }

  function pieces(g,id) {
    if (explorer) return h('g',{pointerEvents:'none'},
      g.hexes.filter((t) => t.council || t.crew || t.shoal || t.numbers).map((t) => {
        const {x,y} = center(t), title = t.council ? 'Dock' : t.shoal ? 'Fish '+t.shoal :
          t.farm ? t.farm==='gold'?'Gold':t.farm==='swift'?'+1 MP':'Die '+t.farm :
            t.numbers ? t.numbers.join('/') : !t.numberToken ? 'Lair' : '';
        return h('g',{key:t.id,transform:'translate('+x+' '+y+')','data-mission':t.id},
          title && h('rect',{x:-34,y:-20,rx:10,width:68,height:32,fill:t.fish?'#046658':'#142945',stroke:'#fff2b9',strokeWidth:2}),
          title && h('text',{y:3,fontSize:19,fontWeight:900,textAnchor:'middle',fill:'#fff6cc'},title),
          t.fish && h('path',{d:'M-19 28Q-3 11 11 26L21 19V37L11 30Q-3 45 -19 28Z',fill:'#fffbc1',stroke:'#0e3845',strokeWidth:2}),
          t.crew?.map((key,i) => h('circle',{key:i,cx:(i-(t.crew.length-1)/2)*14,cy:t.numberToken?-24:28,
            r:7,fill:byId(g,key).color,stroke:'#fff4df',strokeWidth:2})));
      }),
      g.vertices.filter((v) => v.anchor).map((v) => {
        const [x,y] = location(v);
        return h('g',{key:v.id,transform:'translate('+x+' '+y+')','data-anchor':v.id},
          h('circle',{r:16,fill:'#ffdc8c'}),
          h('path',{d:'M-11 2Q0 19 11 2M0 10V-12M-7 -6H7',fill:'none',stroke:'#132c4c',strokeWidth:4}));
      }),
      g.pirate!=null && boat(center(g.hexes[g.pirate]).x,center(g.hexes[g.pirate]).y,byId(g,g.pirateOwner).color,true),
      g.hexes.filter((t) => t.type==='fog').map((t) => {
        const {x,y} = center(t);
        return h('circle',{key:t.id,cx:x+26,cy:y-22,r:7,fill:t.region==='parrot'?'#82ffe6':'#ffd596'});
      }),
      g.discovery && h('circle',{cx:center(g.hexes[g.discovery.index]).x,cy:center(g.hexes[g.discovery.index]).y,
        r:size*.71,stroke:'#ffdd76',strokeWidth:4,strokeDasharray:'12 5',fill:'none','data-discovery':g.discovery.index}),
      g.edges.filter((e) => e.neutral!=null).map((e) => {
        const [[x1,y1],[x2,y2]] = e.vertexIds.map((i) => location(g.vertices[i]));
        const line = {x1,y1,x2,y2,strokeLinecap:'round'};
        return h('g',{key:e.id,'data-neutral':'road','aria-label':'Neutral road'},
          h('line',{...line,stroke:'#17263d',strokeWidth:13}),
          h('line',{...line,stroke:api.colors[e.neutral].hex,strokeWidth:8}));
      }),
      g.vertices.filter((v) => v.neutral).map((v) => {
        const [x,y] = location(v), {color,harbor} = v.neutral;
        return h('g',{key:v.id,'data-neutral':harbor?'harbor':'settlement',transform:'translate('+x+' '+y+')',
          'aria-label':harbor?'Neutral harbor':'Neutral settlement'},
          harbor && h('circle',{r:21,stroke:'#fff2c5',strokeWidth:4,fill:'#153350'}),
          h('path',{d:'M-14 -3L0 -16L14 -3V12H-14Z',fill:api.colors[color].hex,stroke:'#17263d',strokeWidth:3}),
          h('path',{d:'M-6 -5L6 7M6 -5L-6 7',fill:'none',stroke:'#17263d',strokeWidth:3}));
      }),
      g.vertices.filter((v) => v.dock).map((v) => {
        const [x,y] = location(v);
        return h('g',{key:v.id,'data-harbor':v.id,transform:'translate('+x+' '+y+')'},
          h('circle',{r:21,stroke:'#fff2c5',strokeWidth:4,fill:'none'}),
          h('path',{d:'M-14 13Q0 31 14 13M0 20V4M-6 8H6',stroke:'#153350',strokeWidth:5,fill:'none'}),
          v.dock.length>0 && h('circle',{cx:16,cy:-15,r:9,fill:'#ffeb94',stroke:'#182a47',strokeWidth:2}));
      }),
      g.vessels?.map((s) => {
        const [x,y] = shipPosition(g,s);
        return h('g',{key:s.id,'data-vessel':s.id},
          boat(x,y,byId(g,s.playerId).color),
          s.load.length>0 && h('circle',{cx:x+13,cy:y-10,r:7,stroke:'#17293e',strokeWidth:2,fill:'#ffeb94'}));
      }));
    if (watch) return h('g', { pointerEvents: 'none' },
      g.players.filter((p) => Number.isInteger(p.merchant)).map((p) => {
        const {x,y} = center(g.hexes[p.merchant]);
        return h('g',{key:'merchant',transform:'translate(' + (x+19) + ' ' + (y-19) + ')','data-merchant':p.id},
          h('circle',{r:16,fill:p.color,stroke:'#ffda72',strokeWidth:3}),
          h('path',{d:'M-10 -3l4-6h12l4 6zM-8 0h16v8H-8z',fill:'#152438'}),
          h('path',{d:'M-4 3h8',fill:'none',stroke:'#fff4a5',strokeWidth:3}));
      }),
      g.vertices.filter((v) => v.knight || v.metro || v.wall || v.rebuild).map((v) => {
        const [x,y] = location(v), k = v.knight;
        return h('g', { key:v.id, transform:'translate(' + x + ' ' + y + ')' },
          k && h('path', {d:'M-19 -15L0 -22L19 -15V2Q19 15 0 23Q-19 15 -19 2Z',
            fill:byId(g,k.playerId).color, stroke:k.active ? '#ffec78' : '#152438', strokeWidth:5}),
          k && h('text', {textAnchor:'middle', y:7, fontSize:22, fontWeight:900, fill:'#101522'}, k.rank),
          v.wall && h('path',{d:'M-20 8v10h40V8', stroke:'#fff4dc', strokeWidth:5, fill:'none'}),
          v.rebuild && h('circle',{'data-rebuild':v.id,r:21,stroke:'#ffda72',strokeWidth:5,
            strokeDasharray:'9 4',fill:'none'}),
          v.metro && h('path',{d:'M-14 -17l-4-14 11 6 7-12 7 12 11-6-4 14z', fill:'#ffe279', stroke:'#483c12',strokeWidth:2}));
      }));
    if (cargo) return h('g',{pointerEvents:'none'},
      g.edges.filter((e) => e.spokePath && !e.road).map((e) => {
        const [[x1,y1],[x2,y2]] = e.vertexIds.map((i) => location(g.vertices[i]));
        return h('line',{key:'spoke'+e.id,x1,y1,x2,y2,stroke:'#795636',strokeWidth:6,strokeDasharray:'9 4'});
      }),
      g.hexes.filter((t) => t.plaza).map((t) => {
        const {x,y} = center(t);
        return h('g',{key:t.id,transform:'translate('+x+' '+y+')','data-plaza':t.plaza,role:'img','aria-label':t.plaza},
          h('circle',{r:28,stroke:'#ffebae',strokeWidth:4,fill:{quarry:'#67574d',castle:'#703246',glassworks:'#13606e'}[t.plaza]}),
          h('text',{textAnchor:'middle',y:10,fontSize:30,fontWeight:900,fill:'#fff'},t.plaza[0].toUpperCase()));
      }),
      g.edges.filter((e) => e.blocked || e.bandit).map((e) => {
        const [x,y] = edgeCenter(g,e);
        return h('g',{key:'block'+e.id,transform:'translate('+x+' '+y+')','data-bandit':e.bandit},
          e.blocked ? h('path',{d:'M-8 -8L8 8M8 -8L-8 8',stroke:'#6f2825',strokeWidth:6}) :
            h(Fragment,null,h('path',{d:'M-15 14l7-19a10 10 0 1 1 16 0l7 19z',stroke:'#ffb988',fill:'#4d1721',strokeWidth:3}),
              h('path',{d:'M-6 -11H6',stroke:'#fff',strokeWidth:3})));
      }),
      g.players.filter((p) => p.wagon?.at!=null).map((p) => {
        const [x,y] = location(g.vertices[p.wagon.at]);
        const stack = g.players.filter((q) => q.wagon.at===p.wagon.at);
        const offset = (stack.indexOf(p)-(stack.length-1)/2)*17;
        const dy = g.vertices[p.wagon.at].plaza ? 24 : -18;
        return h('g',{key:p.id,'data-cart':p.id,transform:'translate('+(x+offset)+' '+(y+dy)+')'},
          h('path',{d:'M-16 -9H14L9 8H-12Z',fill:p.color,stroke:'#fff2c9',strokeWidth:3}),
          p.wagon.load && h('rect',{x:-8,y:-17,width:14,height:12,fill:'#e9a23b',stroke:'#442817',strokeWidth:2}),
          ...[-8,7].map((cx) => h('circle',{key:cx,cx,cy:10,r:5,fill:'#0e273a',stroke:'#ffdb88',strokeWidth:2})));
      }));
    if (coast) return h('g',{pointerEvents:'none'},
      g.hexes.filter((t) => t.castle || t.raiders).map((t) => {
        const {x,y} = center(t);
        if (t.castle) {
          const printed = g.status==='lobby' || g.settings?.tradersEdition===2025;
          return h('g',{key:t.id,transform:'translate('+x+' '+y+')','data-castle':t.id},
            h('g',{transform:printed ? 'scale(.6)' : undefined},
              h('path',{d:'M-31 22V-22H-20V-12H-10V-27H10V-12H20V-22H31V22H8V9a8 8 0 0 0-16 0v13Z',
                fill:'#e0cfbb',stroke:'#332731',strokeWidth:5,strokeLinejoin:'round'}),
              h('path',{d:'M0 -25v-17l22 6-22 4',stroke:'#7a2e27',fill:'#df5940',strokeWidth:3})),
            printed && [3,6,5,4,1,2].map((die,i)=>{
              const a = i*Math.PI/3, cx = 34*Math.cos(a), cy = 34*Math.sin(a);
              return h('g',{key:die,'data-loss-die':die},
                h('circle',{cx,cy,r:10,fill:['','#64297a','#14503d','#693913'][Math.min(die,7-die)]}),
                h('text',{x:cx,y:cy+5,textAnchor:'middle',fontSize:15,fontWeight:900,fill:'#fff'},die));
            }));
        }
        return h('g',{key:t.id,transform:'translate('+x+' '+y+')','data-raiders':t.raiders,role:'img',
          'aria-label':t.raiders+' raiders · '+t.numberToken},
          t.raiders===3 && h('circle',{r:size*.73,fill:'#350a1299',stroke:'#ff5c48',strokeWidth:4}),
          h('rect',{x:-22,y:-32,width:44,height:28,rx:9,fill:'#651820',stroke:'#ffe8b6',strokeWidth:2}),
          h('path',{d:'M-14 -24l11 12m-11 0 11-12',stroke:'#fff2ca',strokeWidth:4}),
          h('text',{x:9,y:-11,textAnchor:'middle',fontSize:21,fontWeight:900,fill:'#fff'},t.raiders),
          t.raiders===3 && h('text',{y:25,textAnchor:'middle',fontWeight:900,fontSize:20,fill:'#fff'},t.numberToken));
      }),
      g.edges.filter((e) => e.guard).map((e) => {
        const [x,y] = edgeCenter(g,e);
        return h('g',{key:'guard'+e.id,transform:'translate('+x+' '+y+')','data-guard':e.id},
          h('path',{d:'M-15 -12L0 -18L15 -12V0Q15 11 0 19Q-15 11 -15 0Z',
            fill:byId(g,e.guard).color,stroke:e.marched ? '#342526' : '#fff3c7',strokeWidth:4}),
          h('path',{d:'M0 -10V9M-8 -4H8',stroke:'#14203a',strokeWidth:4}));
      }),
      g.vertices.filter((v) => v.occupied).map((v) => {
        const [x,y] = location(v);
        return h('path',{key:'occupied'+v.id,transform:'translate('+x+' '+y+')',d:'M-14 -14L14 14M14 -14L-14 14',
          stroke:'#eb4330',strokeWidth:7,'data-occupied':v.id});
      }));
    if (rivers) return h('g',{pointerEvents:'none'},
      g.hexes.filter((t) => t.river).map((t) => {
        const {x,y} = center(t);
        const out = edgeCenter(g,g.edges[t.outlet]);
        const prev = g.edges.find((e) => e.crossing && e.id!==t.outlet && e.land.includes(t.id));
        const [u,w] = prev ? edgeCenter(g,prev) : [x,y-19];
        // Bend around the number disc when the river uses a lower edge.
        const bend = (a,b) => (x+(a-x)*(b>y+1 ? 1.7 : .55))+' '+(y-10);
        const d = 'M'+u+' '+w+' Q'+bend(u,w)+' '+x+' '+(y-9)+' Q'+bend(...out)+' '+out.join(' ');
        return h('g',{key:t.id,'data-river':t.river},
          h('path',{d,stroke:'#134359',strokeWidth:11,fill:'none'}),
          h('path',{d,stroke:'#5ad9f4',strokeWidth:6,fill:'none'}),
          t.hasRobber && h('path',{transform:'translate('+x+' '+y+')',d:'M-14 3l6-19a10 10 0 1 1 16 0l6 19z',
            fill:'#142332',stroke:'#fff',strokeWidth:2}),
          t.type==='desert' && h('g',{transform:'translate('+x+' '+(y+26)+')','aria-label':'Swamp',role:'img'},
            h('ellipse',{rx:28,ry:13,fill:'#2c6657',stroke:'#c3ef95',strokeWidth:2}),
            h('path',{d:'M-18 3h36M-10 -4h20',stroke:'#86d6cb',strokeWidth:3})));
      }),
      g.edges.filter((e) => e.crossing).map((e) => {
        const [x,y] = edgeCenter(g,e),[u,w] = location(g.vertices[e.vertexIds[0]]);
        return h('g',{key:'bridge'+e.id,'data-crossing':e.id,'data-bridge':e.road?.playerId,
          transform:'translate('+x+' '+y+') rotate('+Math.atan2(w-y,u-x)*180/Math.PI+')'},
          h('rect',{x:-19,y:-9,width:38,height:18,rx:3,fill:e.road ? byId(g,e.road.playerId).color : '#174559',
            stroke:e.road ? '#291908' : '#ffefb6',strokeWidth:3,strokeDasharray:e.road ? null : '6 3'}),
          h('path',{d:'M-10 -7v14M0 -7v14M10 -7v14',stroke:'#ffefb6',strokeWidth:2}));
      }),
      g.hexes.filter((t) => t.dual).map((t) => {
        const {x,y} = center(t);
        return h('g',{key:'dual',transform:'translate('+x+' '+(y+(t.hasRobber?25:19))+') scale('+(t.hasRobber ? .8 : 1)+')'},
          h('ellipse',{rx:26,ry:18,fill:'#fff2cc',stroke:'#745524',strokeWidth:2}),
          h('text',{y:6,textAnchor:'middle',fontWeight:900,fontSize:17,fill:'#332007'},'2/12'));
      }));
    if (trains) return h('g',{pointerEvents:'none'},
      g.hexes.filter((t) => t.watering).map((t) => {
        const {x,y} = center(t);
        return h('g',{key:'hole'+t.id,transform:'translate('+x+' '+y+')','data-water':t.id,role:'img',
          'aria-label':t.hasRobber ? 'Watering hole · Robber' : 'Watering hole'},
          h('ellipse',{rx:39,ry:26,fill:t.hasRobber ? '#28304a' : '#0e859d',stroke:'#5d632f',strokeWidth:7}),
          h('path',{d:'M-26 -3Q-18 -10 -8 -3T11 -3T29 -3 M-18 7Q-10 1 0 7T20 7',fill:'none',stroke:'#c4fbff',strokeWidth:3}),
          t.hasRobber && h('text',{textAnchor:'middle',y:8,fontSize:18,fontWeight:900,fill:'#fff'},'Robber'));
      }),
      g.vertices.filter((v) => v.spoke!=null && !g.edges[v.spoke].wagon).map((v) => {
        const [x,y] = location(v),[u,w] = edgeCenter(g,g.edges[v.spoke]);
        return h('path',{key:'spoke'+v.id,transform:'translate('+u+' '+w+') rotate('+Math.atan2(w-y,u-x)*180/Math.PI+')',
          d:'M-9 -11L7 0L-9 11',stroke:'#ffe3a0',strokeWidth:6,fill:'none'});
      }),
      g.edges.filter((e) => e.wagon).map((e) => {
        const [x,y] = edgeCenter(g,e),[u,w] = location(g.vertices[e.wagon.to]);
        return h('g',{key:e.id,'data-wagon':e.id,transform:'translate('+x+' '+y+') rotate('+Math.atan2(w-y,u-x)*180/Math.PI+')'},
          h('path',{d:'M-16 -10H5L19 0L5 10H-16Z',fill:'#ffe19a',stroke:'#4e2b14',strokeWidth:3}),
          h('path',{d:'M-10 -5H3V5H-10Z',fill:'#ae571e'}),
          ...[-10,5].map((cx) => h('circle',{key:cx,cx,cy:10,r:5,fill:'#302015'})));
      }));
    if (fishing) return h('g',{pointerEvents:'none'},
      g.hexes.filter((h) => h.lake).map((lake) => {
        const {x,y} = center(lake);
        return h('g',{key:'lake'+lake.id,transform:'translate('+x+' '+y+')','data-lake':lake.id,
          role:'img','aria-label':'Lake '+lake.lake.join(', ')+(lake.hasRobber ? ' · blocked' : '')},
          h('circle',{r:46,fill:lake.hasRobber ? '#233240' : '#087594',stroke:'#8feafa',strokeWidth:4}),
          h('path',{d:'M-21 -16Q-11 -32 8 -20L19 -28V-7L8 -14Q-8 -2 -21 -16Z',fill:'#ffdf90'}),
          h('text',{textAnchor:'middle',y:7,fill:'white',fontWeight:900,fontSize:19},lake.lake.slice(0,2).join(' · ')),
          h('text',{textAnchor:'middle',y:27,fill:'#fff',fontWeight:900,fontSize:18},
            lake.hasRobber ? 'Blocked' : lake.lake.slice(2).join(' · ')));
      }),
      g.grounds.map(({ids,number}) => {
        const [[a,b],[x,y],[c,d]] = ids.map((i) => location(g.vertices[i]));
        const u = x+((a+c)/2-x)*1.30, v = y+((b+d)/2-y)*1.30;
        return h('g',{key:'ground'+ids[1],role:'img','aria-label':'Fishing ground '+number,'data-ground':number},
          h('path',{d:'M'+a+' '+b+'L'+x+' '+y+'L'+c+' '+d,fill:'none',stroke:'#51edff',strokeWidth:8}),
          h('circle',{cx:u,cy:v,r:22,fill:'#00698a',stroke:'#84f4ff',strokeWidth:3}),
          h('text',{x:u,y:v+9,textAnchor:'middle',fontSize:25,fontWeight:900,fill:'white'},number));
      }));
    if (!ocean) return null;
    return h('g', { pointerEvents: 'none' },
      pirates && g.patrol?.map((hex,i) => {
        if (g.pirate === null || g.pirate === hex) return null;
        const a = center(g.hexes[hex]), b = center(g.hexes[g.patrol[(i+1)%g.patrol.length]]);
        const angle = Math.atan2(b.y-a.y,b.x-a.x) * 180 / Math.PI;
        return h('g',{key:'fleet'+i,transform:'translate('+a.x+' '+a.y+')'},
          h('path',{d:'M-8 -9L6 0L-8 9',fill:'none',stroke:'#a4eaff',strokeWidth:5,
            transform:'rotate('+angle+')',opacity:.8}),
          g.hexes[hex].safe && h('text',{x:-16,y:7,fill:'white',fontSize:20},'!'));
      }),
      pirates && g.players.flatMap((p) => [p.beach,p.fort].map((i) => {
        if (g.vertices[i].building) return null;
        const beach = i === p.beach, [x,y] = location(g.vertices[i]);
        return h('g',{key:'goal'+i,transform:'translate('+x+' '+y+')',role:'img',
          'data-goal':i,'aria-label':p.name+(beach ? ' beachhead' : ' fortress · '+p.layers)},
          beach ? h('circle',{r:15,stroke:'white',strokeWidth:3,fill:p.color}) :
            h('path',{d:'M-17 16V-17h9v7h5v-7h6v7h5v-7h9v33Z',stroke:'#fff2ce',strokeWidth:2,fill:p.color}),
          h('text',{y:9,textAnchor:'middle',fontSize:20,fontWeight:900,stroke:'#172230',strokeWidth:4,
            paintOrder:'stroke',fill:'white'},beach ? 'B' : p.layers));
      })),
      monuments && g.vertices.filter((v) => !v.building && (v.wonderSite ||
        (v.reserved && g.status === 'initial_placement'))).map((v) => {
        const [x,y] = location(v);
        return h('g',{key:v.id,transform:'translate('+x+' '+y+')','data-wonder-site':v.wonderSite,
          role:'img','aria-label':v.reserved ? 'Reserved during setup' : wonders[v.wonderSite].name},
          h('circle',{r:v.reserved ? 12 : 17,stroke:'#fff3c9',strokeWidth:2,fill:v.reserved ? '#792529' : '#203369'}),
          h('text',{y:7,textAnchor:'middle',fontSize:21,fontWeight:900,fill:'#fff4bf'},v.reserved ? '×' : v.wonderSite[0].toUpperCase()));
      }),
      tribe && g.edges.filter((e) => e.reward).map((e) => marker(g,e)),
      cloth && g.vertices.filter((v) => v.village).map((v) => {
        const [x,y] = location(v), {number,left,partners} = v.village;
        const linked = partners.includes(id);
        return h('g',{key:v.id,transform:'translate('+x+' '+y+')','data-village':v.id,role:'img',
          'aria-label':'Village '+number+' · '+left+' cloth'+(linked ? ' · Trading' : '')},
          h('rect',{x:-23,y:-26,width:46,height:52,rx:14,fill:left ? '#212036' : '#384353',
            stroke:linked ? '#53ffbf' : '#ffde8a',strokeWidth:linked ? 6 : 3}),
          h('text',{textAnchor:'middle',y:-3,fontSize:23,fontWeight:900,fill:'#fff'},number),
          h('path',{d:'M-16 4h14l-2 12h-14z M-14 8h10',fill:'#d793cb',stroke:'#ffd1f6',strokeWidth:2}),
          h('text',{x:8,textAnchor:'middle',y:19,fontSize:21,fontWeight:800,fill:'#ffd1f6'},left));
      }),
      g.discovery && h('circle',{cx:center(g.hexes[g.discovery.index]).x,cy:center(g.hexes[g.discovery.index]).y,
        r:size*.71,stroke:'#ffdd76',strokeWidth:4,strokeDasharray:'12 5',fill:'none','data-discovery':g.discovery.index}),
      voyage && g.hexes.filter((t) => t.shoal).map((t) => {
        const { x,y } = center(t);
        return h('g',{key:t.id,transform:'translate(' + x + ' ' + y + ')'},
          h('path',{d:'M-30 0Q-13 -25 13 -5L27 -16V16L13 5Q-13 25 -30 0Z',fill:'#ffbf74',stroke:'#403140',strokeWidth:3}),
          h('circle',{cx:-16,r:3,fill:'#142a35'}));
      }),
      // Board already draws frame ports. Only inland sea edges need an overlay.
      g.edges.filter((e) => e.port && e.sea.length).map((e) => {
        const [[x1, y1], [x2, y2]] = e.vertexIds.map((i) => location(g.vertices[i]));
        const { x, y } = center(g.hexes[e.sea[0]]);
        return h(api.Harbor, { key: e.id, x1, y1, x2, y2, hx: x, hy: y, harborType: e.port });
      }),
      g.edges.filter((e) => e.ship).map((e) => {
        const [x,y] = edgeCenter(g,e);
        return h('g', { key: e.id, 'data-ship': e.id }, boat(x,y,byId(g, e.ship.playerId).color),
          e.ship.warship && h('path',{d:'M-11 -4L12 11M-11 11L12 -4',transform:'translate('+x+' '+y+')',
            stroke:'#fff5a6',strokeWidth:5,'data-warship':e.id}),
          voyage && e.ship.cargo !== null && h('circle',{cx:x+13,cy:y-10,r:7,stroke:'#17293e',strokeWidth:2,
            fill:e.ship.cargo === 'settler' ? '#fff5c0' : '#ffab50'}));
      }),
      g.pirate !== null && boat(center(g.hexes[g.pirate]).x, center(g.hexes[g.pirate]).y, '#171a2a', true));
  }

  const target = (x, y, label, onClick, radius = 21, piece = false, bonus = false) =>
    h('g', { key: label, className: piece ? 'sc-piece' : 'sc-target', role: 'button', 'aria-label': label, tabIndex: 0,
      onClick, onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') onClick(); },
      transform: 'translate(' + x + ' ' + y + ')' },
      !piece && h('circle', { r: radius - 5, fill: '#ffee9850', stroke: '#fff4a5', strokeWidth: 3 }),
      bonus && h('text',{textAnchor:'middle', y:9, fontSize:26, fontWeight:800, fill:'#ffec88',
        stroke:'#392811',strokeWidth:5,paintOrder:'stroke', 'data-island-bonus':true}, world || monuments ? '+1' : '+2'),
      h('circle', { r: radius, fill: 'transparent' }));

  function panel(title, close, ...children) {
    return h('div', { className: 'sc-cover fixed inset-0' },
      h('section', { className: 'sc-panel', role: 'dialog', 'aria-label': title },
        h('div', { className: 'sc-heading' }, h('h2', null, title), close && button('Done', close)), ...children));
  }

  // MobilePlayerStrip and App command bar adapted from Catan Web (MIT,
  // Dillen Lim, public/licenses/catan-web.txt). Use real scenario scores,
  // including bonuses, without adding private cards to an opponent's total.
  function PlayerStrip({game, active, points, onOpenDrawer}) {
    return h('div', {className:'sc-scores no-scrollbar',role:'region','aria-label':'Players'},
      game.players.map((p) => {
        const count = p.hiddenResourceCount ?? Object.values(p.resources).reduce((sum,n) => sum+n,0);
        return button(h(Fragment, null, dot(p),
          h('span', {className:'font-outfit truncate'}, p.name),
          !local && !p.isConnected && h(api.WifiOff,{size:10,className:'text-red-300'}),
          h('span',{className:'text-amber-300 font-mono'},h(api.Crown,{size:10}),points(p)),
          h('span',{className: (count > 7 ? 'text-red-300' : 'text-sky-200/90') + ' font-mono'},
            h(api.Package,{size:10}),count)), onOpenDrawer,
        {key:p.id, title:p.name, className:'sc-seat rounded-full', 'aria-current':p.id === active.id ? 'true' : undefined,
          'aria-label':p.name + ', ' + points(p) + ' points, ' + count + ' cards'});
      }));
  }

  function Table({ gameState: g, me: id }) {
    const { error, dispatchAction, dismissError, unreadChatCount } = store();
    const [tool, choose] = useState(null);
    const [from, moveFrom] = useState(null);
    const [victim, pick] = useState(null);
    const [card, play] = useState(null);
    const [show, open] = useState(null);
    const legacySea = chart && (!g.settings.boardSetup || !boardOptions(api.layout,g.players.length).length);
    const player = byId(g, id), active = byId(g, actor(g)), mine = active.id === id;
    const { phase } = g;
    const port = phase === 'place_port';
    const held = port ? (world ? [g.portDraw] : [...new Set(active.heldPorts)]) : [];
    const selectedPort = held.includes(tool) ? tool : held[0];
    const free = phase === 'gold' || port ? 0 : g.freeRoadsRemaining;
    const decision = g.raidChoices?.[0]?.kind;
    const reply = g.progressChoice?.kind;
    const ranks = mine && reply === 'enlist' ? watch.politics.ranks(g,player,g.progressChoice.rank) : [];
    const rank = ranks.includes(from) ? from : ranks.at(-1);
    const metro = tool?.startsWith('metro:') ? tool.slice(6) : null;
    const forecast = mine && patrol && phase === 'roll' && player.devCards.includes('forecast');
    const initial = phase === 'initial_road', special = phase === 'special_building';
    const build = (phase === 'action' || special) && !g.pendingTradeOffer;
    const direct = patrol && mine && phase === 'action' && !tool && !free && !g.pendingTradeOffer;
    const marching = phase==='march_guards';
    const guards = marching && mine ? coast.movable(g,player) : [];
    const mustMarch = guards.some((e) => e.castle);
    const sevenTargets = (pirates || coast) && phase==='move_robber' ? g.players.filter((p) =>
      p.id!==id && (p.hiddenResourceCount ?? Object.values(p.resources).reduce((a,b) => a+b,0))) : [];
    const raiding = cargo && ['move_robber','wagon_raid','wagon_divert'].includes(phase);
    const driving = phase==='wagon_move';
    const stopped = phase==='wagon_stop';
    const travel = driving && mine ? cargo.options(g,player) : [];
    const wagon = cargo && cargo.levels[player.wagon.level];
    const raid = !explorer && !pirates && !coast && !cargo && (phase === 'move_robber' || tool === 'knight');
    const attack = pirates && atFort(player);
    const arm = pirates && mine && !free && !tool && (build || phase === 'roll') &&
      !player.devCardPlayedThisTurn && player.devCards.some((c,i) =>
        c === 'knight' && !player.devCardsBoughtThisTurn.includes(i)) && assault(g,player)<player.line.length;
    const cancel = () => { choose(null); moveFrom(null); pick(null); };
    useEffect(cancel, [phase, id, active.id]);
    const send = (action) => {
      const result = dispatchAction(id, action);
      if (result.valid) { cancel(); play(null); open(null); }
      return result;
    };
    const travelAction = (kind,data) => send({type:'WAGON',kind,...data});
    const progress = (key,choice) => send({type:'WATCH',kind:'progress',key,...choice});
    const select = (kind,source = null) => { open(null); choose(kind); moveFrom(source); };
    const targets = (kind) => g.edges.filter((e) => canLink(g, id, e, kind, from));
    const ships = ocean && player.shipsBuilt < 15 ? targets('ship') : [];
    const roads = player.roadsBuilt < 15 ? targets('road') : [];
    const bridges = rivers ? bridgeSites(g,player) : [];
    const movable = mine && build && !free && ocean && !voyage && !g.movedShip && g.edges.filter((e) =>
      openShip(g, id, e) && g.edges.some((to) => canLink(g, id, to, 'ship', e.id)));
    const fleet = voyage && mine && build && !special ? g.edges.filter((e) =>
      e.ship?.playerId === id && !e.sea.includes(g.pirate)) : [];
    const sailing = fleet.find((e) => e.id === from);
    const options = sailing && voyage.options(g, player, sailing);
    const sail = (kind, choice) => send({ type:'SAIL', kind, from, ...choice });
    const placing = phase === 'initial_settlement' ? 'settlement' :
      initial || free ? tool === 'ship' || !roads.length ? 'ship' : 'road' : tool;
    const vertices = g.vertices.filter((v) => canSettle(g, id, v));
    const cities = patrol ? watch.upgradeSites(g,player) :
      g.vertices.filter((v) => v.building?.type === 'settlement' && v.building.playerId === id && !conquered(g,v.adjacentHexIds));
    const rebuilding = patrol && cities.some((v) => v.rebuild);
    const hit = (hexId, stealFromPlayerId, stealCloth) => send({
      type: tool === 'knight' ? 'PLAY_KNIGHT' : 'MOVE_ROBBER', hexId, stealFromPlayerId, stealCloth,
    });
    const chooseTile = (hexId) => {
      const rivals = victims(g, id, hexId);
      if (rivals.length > 1 || (cloth && g.hexes[hexId].type === 'sea' && rivals.some((p) => p.fabric)))
        pick({ hexId, rivals });
      else hit(hexId, rivals[0]?.id);
    };
    const journey = (kind,data) => send({type:'EXPLORE',kind,...data});
    const moving = phase==='movement';
    const vessels = explorer ? explorer.fleet(g,player) : [];
    const available = moving && mine ? vessels.filter((s) => !s.done) : [];
    const vessel = available.find((s) => s.id===from) ?? available.find((s) => s.id===g.underway) ?? available[0];
    const landings = vessel ? explorer.sites(g,player,vessel) : [];
    const transfers = vessel ? explorer.exchanges(g,player,vessel) : [];
    const attacking = explorer && ['move_robber','pirate_chase'].includes(phase);
    const missions = explorer && Object.keys(g.missions).length>0;
    const pathways = vessel ? explorer.moves(g,vessel) : [];
    const calls = vessel ? explorer.missionActions(g,player,vessel) : [];
    const taskNames = {landCrew:'Send crew',recover:'Pick up crew',ally:'Join village',spice:'Load spice',
      catch:'Load fish',deliverFish:'Deliver fish',deliverSpice:'Deliver spice'};
    const actOn = (kind) => {
      const choices = calls.filter((t) => t.kind===kind);
      if (choices.length===1) journey(kind,{ship:vessel.id,hexId:choices[0].hexId});
      else select(kind,vessel.id);
    };
    const optionsFor = (kind) => {
      if (kind==='road') return roads;
      if (kind==='settlement') return player.settlementsBuilt<5 ? vertices : [];
      if (kind==='launch') return vessels.length===3 ? vessels : explorer.launches(g,player);
      if (kind==='harbor') return explorer.harbors(g,player);
      return explorer.stores(g,player,kind);
    };
    function expeditionBuild(kind,label) {
      const price = explorer.prices[kind] ?? costs[kind];
      const icons = Object.entries(price).flatMap(([k,n]) => Array.from({length:n},(_,i) =>
        h(Fragment,{key:k+i},api.icons[k])));
      return button(h(Fragment,null,label,h('span',{className:'sc-price'},icons)),
        () => kind==='launch' && vessels.length===3 ? open('replace') : select(kind),
        {className:'sc-btn sc-plan','aria-label':label,disabled:!canPay(player,price) || !optionsFor(kind).length});
    }
    function highlights() {
      if (!mine || g.pendingTradeOffer || g.status === 'finished') return null;
      if (explorer) {
        if (attacking) return explorer.raids(g).map((t) => {
          const {x,y} = center(t);
          return target(x,y,'Pirate '+t.id,() => {
            const victims = explorer.victims(g,player,t.id);
            if (victims.length) open({rob:t.id});
            else journey('pirate',{hexId:t.id});
          },42);
        });
        if (phase==='initial_ship' || tool==='launch')
          return explorer.launches(g,player,vessels.find((s) => s.id===from)).map((e) =>
            target(...edgeCenter(g,e),'Launch '+e.id,() => journey('launch',{edgeId:e.id,replace:from}),26));
        if (tool==='harbor') return explorer.harbors(g,player).map((v) =>
          target(...location(v),'Harbor '+v.id,() => journey('harbor',{vertexId:v.id}),26));
        if (tool==='settler' || tool==='crew') {
          const stores = explorer.stores(g,player,tool);
          const spots = stores.filter((t,i) => stores.findIndex((x) => x.ship===t.ship && x.vertexId===t.vertexId)===i);
          return spots.map((t) => {
            const spot = t.ship ? shipPosition(g,vessels.find((s) => s.id===t.ship)) : location(g.vertices[t.vertexId]);
            return target(...spot,'Place '+tool+(t.ship ? ' aboard '+t.ship : ' at '+t.vertexId),() =>
              t.drop ? open({replace:stores.filter((x) => x.ship===t.ship && x.vertexId===t.vertexId)}) : journey(tool,t),22);
          });
        }
        if (vessel) {
          if (Object.hasOwn(taskNames,tool)) return calls.filter((t) => t.kind===tool).map((t) => {
            const {x,y} = center(g.hexes[t.hexId]);
            return target(x,y,taskNames[tool]+' '+t.hexId,() => journey(tool,{hexId:t.hexId,ship:vessel.id}),42);
          });
          if (tool==='settle') return landings.map((v) =>
            target(...location(v),tool+' '+v.id,() => journey(tool,{ship:vessel.id,vertexId:v.id}),28));
          const [x,y] = shipPosition(g,vessel);
          return h('g',null,h('circle',{cx:x,cy:y,r:25,fill:'none',stroke:'#ffe97e',strokeWidth:4}),
            pathways.filter((t,i) => pathways.findIndex((x) => x.edgeId===t.edgeId)===i).map((path) => {
              const [cx,cy] = edgeCenter(g,g.edges[path.edgeId]);
              return h('g',{key:path.edgeId},
                target(cx,cy,(path.index!=null?'Explore ':'Sail ')+path.edgeId,() =>
                  path.fee ? open({tribute:path.edgeId}) : journey('sail',{ship:vessel.id,edgeId:path.edgeId}),24),
                h('text',{x:cx,y:cy+8,fontSize:22,fontWeight:900,textAnchor:'middle',fill:'#fffbdc',
                  stroke:'#17344b',strokeWidth:5,paintOrder:'stroke',pointerEvents:'none'},
                  (path.index!=null?'?':path.mp)+(path.fee?'g':'')));
            }));
        }
      }
      if (raiding) {
        const origin = phase==='wagon_divert' ? g.trip.drive : from;
        return g.edges.filter((e) => !e.blocked && (origin==null ? e.bandit : !e.bandit)).map((e) =>
          target(...edgeCenter(g,e),(origin==null ? 'Choose raider ' : 'Place raider ')+e.id,
            () => origin==null ? moveFrom(e.id) : travelAction('raid',{from:origin,edgeId:e.id}),25));
      }
      if (driving) return travel.map((path) => {
        const [x,y] = location(g.vertices[path.to]);
        const label = path.canMove ? path.full+(path.toll ? 'g' : '')+(path.boost ? 'w' : '') : 'Roll';
        return h('g',{key:path.edgeId},target(x,y,'Travel '+path.edgeId,() =>
          path.drive || path.toll || path.boost ? open({path}) : travelAction('step',{edgeId:path.edgeId}),27),
          h('text',{x,y:y+8,textAnchor:'middle',fill:'#fff9d8',fontWeight:900,stroke:'#432b16',strokeWidth:5,
            paintOrder:'stroke',fontSize:21,pointerEvents:'none'},label));
      });
      if (phase==='coast_card') return coast.choices(g,player).map((s) => {
        const at = s.vertexIds ? edgeCenter(g,s) : [center(s).x,center(s).y];
        return target(...at,'Card site '+s.id,() => send({type:'COAST_PICK',target:s.id}),s.vertexIds ? 27 : 44);
      });
      if (marching) {
        if (from===null) return guards.map((e) => target(...edgeCenter(g,e),'March knight '+e.id,() => moveFrom(e.id),29));
        return [...coast.moves(g,player,g.edges[from])].map(([edgeId,steps]) => {
          const [x,y] = edgeCenter(g,g.edges[edgeId]);
          return h('g',{key:edgeId},target(x,y,'March to '+edgeId,() => send({type:'MARCH_GUARD',from,edgeId}),26),
            steps>3 && h('text',{x,y:y+7,textAnchor:'middle',fontSize:23,fill:'#ffdd6f',fontWeight:900,stroke:'#3c2017',
              strokeWidth:5,paintOrder:'stroke',pointerEvents:'none'},'W'));
        });
      }
      if (g.council) return phase==='train_bid' ? null : wagonSites(g).map(({edgeId}) => {
        const [x,y] = edgeCenter(g,g.edges[edgeId]);
        const n = g.council.bids.reduce((sum,b) => sum+(b.edgeId===edgeId ? b.votes : 0),0);
        return h('g',{key:edgeId},target(x,y,'Wagon at '+edgeId,() =>
          send({type:phase==='train_vote' ? 'TRAIN_VOTE' : 'TRAIN_PLACE',edgeId}),31),
          !!n && h('text',{x,y:y+8,textAnchor:'middle',fontWeight:900,fontSize:24,fill:'#fff',stroke:'#4a2418',
            strokeWidth:5,paintOrder:'stroke',pointerEvents:'none'},n));
      });
      if (port) return portSites(g,id).map((e) => target(...edgeCenter(g,e),'Port at '+e.id,
        () => send({type:'PLACE_PORT',port:selectedPort,edgeId:e.id}),29));
      if (direct) {
        const own = (v) => v.knight?.playerId === id || (v.building?.playerId === id && v.building.type === 'city');
        return g.vertices.filter(own).map((v) =>
          target(...location(v),(v.knight ? 'Rank ' + v.knight.rank + ' knight at ' : 'City at ') + v.id,
            () => open({site:v.id}),v.adjacentVertexIds.some((i) => own(g.vertices[i])) ? size/2 : 42,true));
      }
      if (patrol && tool === 'merchant') return watch.merchantTiles(g,player).map((v) => {
        const {x,y} = center(v);
        return target(x,y,'Merchant on ' + v.type + ' ' + v.id,() => progress('merchant',{hexId:v.id}),43);
      });
      if (tool === 'reroute') {
        if (from != null) return targets('road').map((e) => target(...edgeCenter(g,e),'Relocate road to ' + e.id,
          () => progress(tool,{edgeId:from,to:e.id})));
        return watch.politics.openRoads(g).map((e) => {
          const own = e.road.playerId === id;
          return target(...edgeCenter(g,e),(own ? 'My road ' : 'Remove rival road ') + e.id,
            () => own ? moveFrom(e.id) : progress(tool,{edgeId:e.id}));
        });
      }
      if (tool === 'collection') return g.hexes.filter((v) => !v.hasRobber).map((v) => {
        const {x,y} = center(v);
        return target(x,y,'Sweep tile ' + v.id,() => progress(tool,{hexId:v.id}),43);
      });
      if (tool === 'oust') return watch.politics.expellable(g,player).map((v) =>
        target(...location(v),'Expel knight ' + v.id,() => progress(tool,{vertexId:v.id}),28));
      if (reply === 'surrender') return g.vertices.filter((v) => v.knight?.playerId === id).map((v) =>
        target(...location(v),'Return knight ' + v.id,() => send({type:'WATCH',kind:reply,vertexId:v.id}),28));
      if (reply === 'enlist') return watch.recruitSites(g,player).map((v) =>
        target(...location(v),'Enlist at ' + v.id,() => send({type:'WATCH',kind:reply,rank,vertexId:v.id}),28));
      if (tool === 'sail' && !sailing)
        return fleet.map((e) => target(...edgeCenter(g,e), 'Choose ship ' + e.id, () => moveFrom(e.id), 28));
      if (tool === 'sail' && sailing) return [...options.routes.keys()].map((edgeId) => {
        const e = g.edges[edgeId];
        const label = voyage.fog(g,e).length ? 'Explore ' : 'Sail to ';
        return target(...edgeCenter(g,e), label + edgeId, () => sail('move', {edgeId}));
      });
      if (tool === 'land' && sailing) return options.sites.map((v) =>
        target(...location(v), 'Outpost ' + v.id, () => sail('land', { vertexId:v.id }), 28));
      if (patrol && (decision === 'pillage' || metro || tool === 'hoist')) {
        return watch.readyCities(g,player).map((v) => target(...location(v),
          (metro || tool === 'hoist' ? 'Metropolis at ' : 'Downgrade city ') + v.id,
          () => tool === 'hoist' ? progress(tool,{track:from,vertexId:v.id}) :
            send({type:'WATCH',kind:metro ? 'improve' : 'pillage',key:metro,vertexId:v.id}),29));
      }
      if (patrol && build && ['clinic','stonework','exchange','forge'].includes(tool)) {
        return watch.scienceTargets(g,player,tool,from).map((v) => {
          if (tool === 'exchange') {
            const {x,y} = center(v);
            return target(x,y,'Swap ' + v.numberToken + ' on tile ' + v.id,() => from == null ?
              moveFrom(v.id) : progress(tool,{first:from,second:v.id}),46);
          }
          if (tool === 'forge') return target(...location(v),'Forge ' + v.id,() => {
            if (from != null) return progress(tool,{first:from,second:v.id});
            if (watch.scienceTargets(g,player,tool,v.id).length) moveFrom(v.id);
            else progress(tool,{first:v.id});
          },29);
          return target(...location(v),(tool === 'clinic' ? 'Upgrade settlement ' : 'Add wall ') + v.id,
            () => progress(tool,{vertexId:v.id}),29);
        });
      }
      if (patrol && (phase === 'retreat' || tool === 'march' || tool === 'chase')) {
        const kind = phase === 'retreat' ? 'retreat' : tool;
        const start = kind === 'march' && from === null;
        return watch.targets(g,player,kind,from).map((v) => {
          const label = start ? 'Choose knight' : kind === 'chase' ? 'Drive away robber' :
            kind === 'retreat' ? 'Retreat to' : v.knight ? 'Displace at' : 'March to';
          return target(...location(v), label + ' ' + v.id,
            () => start ? moveFrom(v.id) : send({type:'WATCH',kind,from,vertexId:v.id}),27);
        });
      }
      if (watch && build && tool) {
        const sites = watch.sites(g, player, tool);
        if (sites.length) return sites.map((v) => target(...location(v), tool + ' ' + v.id,
          () => send({ type:'WATCH', kind:tool, vertexId:v.id }), 27));
      }
      if (raid) return h('g', { className: 'robber-targets' }, g.hexes.filter((t) => canRaid(g, t.id)).map((t) => {
        const { x, y } = center(t);
        return target(x, y, (t.type === 'sea' ? 'Pirate ' : 'Robber ') + t.id, () => chooseTile(t.id), 45);
      }));
      if (tool==='bridge') return bridges.map((e) => target(...edgeCenter(g,e),'Bridge at '+e.id,
        () => send({type:'BUILD_BRIDGE',edgeId:e.id}),30));
      if (tool==='fishRoad') return roads.map((e) => target(...edgeCenter(g,e),'Fishing road '+e.id,
        () => send({type:'SPEND_FISH',key:'road',picks:from,edgeId:e.id}),29));
      if (placing === 'settlement' || placing === 'city')
        return (placing === 'city' ? cities : vertices).map((v) =>
          target(...location(v), placing + ' ' + v.id, () => send({
            type: phase === 'initial_settlement' ? 'PLACE_INITIAL_SETTLEMENT' :
              placing === 'city' ? 'BUILD_CITY' : 'BUILD_SETTLEMENT', vertexId: v.id,
          }), 26, false, ocean && !voyage && build && placing === 'settlement' && newIsland(g,player,v)));
      if (placing === 'move' && from === null)
        return movable && movable.map((e) => target(...edgeCenter(g, e), 'Move ship ' + e.id, () => moveFrom(e.id)));
      if (['road', 'ship', 'move'].includes(placing)) {
        const edges = placing === 'move' ? targets('ship') : placing === 'road' ? roads : ships;
        return edges.map((e) => target(...edgeCenter(g, e), placing + ' ' + e.id, () => send({
          type: placing === 'move' ? 'MOVE_SHIP' : placing === 'road' ? 'BUILD_ROAD' : 'BUILD_SHIP',
          edgeId: e.id, from,
        })));
      }
    }
    function routeButton(kind) {
      const ship = kind === 'ship';
      const title = ship ? 'Ship' : 'Road';
      const pressed = kind === placing;
      const paid = !initial && !free;
      return button(h(Fragment,null,
        ship && h('svg',{width:18,height:16,viewBox:'-24 -24 48 48','aria-hidden':true},boat(0,0,player.color)),
        title, paid && h('span',{className:'sc-price'},api.icons.wood,api.icons.wool)),
        () => choose(pressed ? null : kind),
        {disabled: !(ship ? ships : roads).length || (paid && !canPay(player,costs[kind])),
          'aria-pressed':pressed, 'aria-label':title, title:paid ? 'Ship · 1 wood, 1 wool' : title});
    }
    function place(kind) {
      const sites = {road:roads,settlement:vertices,city:cities};
      if (kind && !sites[kind].length) return store.setState({error:'No open place for this piece.'});
      choose(kind);
    }
    let prompt = special ? 'Special build' : g.pairLead ? 'Second turn · Bank only' : 'Build or trade';
    if (phase === 'roll') prompt = forecast ? 'Roll or choose both dice' : 'Roll';
    if (phase === 'initial_settlement') prompt = 'Place a settlement · ' + g.initialPlacementRound + '/2';
    if (phase === 'initial_settlement' && (archipelago || world))
      prompt = g.initialPlacementRound === 1 ? 'Choose a home island' : 'Same island or a second home';
    if (phase === 'initial_settlement' && fog) prompt = 'Settle either island · ' + g.initialPlacementRound + '/2';
    if (phase === 'initial_settlement' && (desert || tribe)) prompt = 'Settle the mainland · ' + g.initialPlacementRound + '/2';
    if (phase === 'initial_settlement' && pirates) prompt = 'Mainland · One ship already launched';
    if (phase === 'initial_settlement' && monuments) prompt = 'Mainland · Save marked sites for later';
    if (phase === 'initial_settlement' && cloth) prompt = 'Large islands · ' + g.initialPlacementRound + '/3' +
      (g.initialPlacementRound === 3 ? ' · Collect resources' : '');
    if (phase === 'initial_settlement' && (watch || coast || cargo) && g.initialPlacementRound === 2) prompt = 'Place your city · 2/2';
    if (phase === 'initial_settlement' && voyage && g.initialPlacementRound === 1) prompt = 'Choose a coastal start';
    if (initial) prompt = ships.length ? 'Start with a road or ship' : 'Place a road';
    if (initial && voyage && ships.length) prompt = 'Launch your settler ship';
    if (tool==='bridge') prompt = 'Choose a crossing · Earn 3 gold';
    if (phase==='train_bid') prompt = 'Bid for the next wagon';
    if (phase==='train_vote') prompt = 'Choose one site for all your votes';
    if (phase==='train_place') prompt = 'Choose the wagon site';
    if (trains && build && !tool && !free && g.wagonPending) prompt = 'End your turn to vote on a wagon';
    if (phase === 'fish_choice') prompt = 'Keep seven tokens or replace one';
    if (phase === 'discard') prompt = 'Discard';
    if (phase === 'fleet_choice') prompt = 'Fleet repelled · Take a resource';
    if (raiding) prompt = phase==='wagon_divert' ? g.trip.result+' · Move the raider away' :
      from===null ? 'Choose a raider' : 'Choose an open edge';
    if (driving) prompt = (g.trip.result ? g.trip.result+' · ' : '')+g.trip.left+' MP · '+(travel.length ? 'Choose a step' : 'No steps left');
    if (stopped) prompt = 'Plaza reached · Journey complete';
    if (phase==='wagon_deliver') prompt = 'Delivery available';
    if (coast && phase==='move_robber') prompt = 'Seven · Take one card';
    if (marching) prompt = from!==null ? 'Choose a site · W costs 1 wheat' :
      mustMarch ? 'Move each knight off the castle' : guards.length ? 'Move a knight or resolve battles' : 'Resolve battles';
    if (coast && phase==='coast_card') {
      const c = g.coastCard;
      prompt = {castle:'Place a knight at a castle',deploy:'Place a knight on any open edge',
        capture:'Choose a raider to capture',divert:c.from?.length<c.need ?
          'Choose a raider to move · '+(c.from?.length+1)+'/'+c.need : 'Choose a new coast · '+(c.to?.length+1)+'/2'}[c.key];
    }
    if (pirates && phase === 'move_robber') prompt = 'Seven · Take one card or pass';
    if (pirates && build && !tool && !free) prompt = 'Warships ' + navy(g,active) + ' · ' +
      (active.layers ? 'Fort ' + active.layers + '/3 · ' + (atFort(active) ? 'Attack ready' :
        active.line.length < active.beachDistance ? 'Sail to B' : 'Head for the fort') : 'Fort reclaimed · 10 to win');
    if (phase === 'gold') prompt = 'Choose a resource';
    if (port) prompt = 'Place ' + portName(selectedPort) + ' port' + (world ? ' · Leave one edge free' : '');
    if (raid) prompt = voyage ? 'Move pirate' : monuments ? 'Move robber' : cloth && !g.vertices.some((v) => v.village?.partners.includes(active.id))
      ? 'Move robber · Reach a village to use the pirate' : ocean ? 'Move robber or pirate' : 'Move robber';
    if (free) prompt = 'Free routes · ' + free + ' left';
    if (build && tool && !free && !raid) prompt = tool === 'move'
      ? from === null ? 'Pick an open ship' : 'Pick its new edge' : 'Place ' + tool;
    if (tool === 'fishRoad') prompt = 'Place your fishing road';
    if (tool === 'sail') prompt = !sailing ? 'Choose a ship' :
      (sailing.ship.cargo === 'settler' ? 'Settler' : sailing.ship.cargo === null ? 'Empty' : 'Fish') +
        ' · ' + sailing.ship.left + ' moves';
    if (metro) prompt = 'Choose a city for ' + watch.tracks[metro];
    if (tool === 'hoist') prompt = 'Choose a city for ' + watch.tracks[from];
    if (tool === 'clinic') prompt = 'Choose a settlement · 1 wheat + 2 ore';
    if (rebuilding && (tool === 'city' || tool === 'clinic')) prompt = 'Rebuild a marked settlement first';
    if (tool === 'stonework') prompt = 'Choose a city for a free wall';
    if (tool === 'exchange') prompt = from == null ? 'Choose the first number' :
      'Swap ' + g.hexes[from].numberToken + ' with another number';
    if (tool === 'forge') prompt = from == null ? 'Choose a knight to promote' : 'Promote a second knight or finish';
    if (tool === 'merchant') prompt = 'Place the merchant beside your building';
    if (tool === 'reroute') prompt = from == null ? 'Choose an open road' : 'Rebuild for free or remove the road';
    if (tool === 'oust') prompt = 'Choose a rival knight beside your road';
    if (tool === 'collection') prompt = 'Move the robber · Steal from each rival here';
    if (reply) prompt = {dues:'Choose goods',dock_reply:'Choose a commodity',gifts:'Give goods',losses:'Discard goods',
      intel:'Inspect progress cards',surrender:'Choose your knight to return',
      enlist:'Place a new ' + (g.progressChoice.active ? 'active' : 'inactive') + ' knight'}[reply];
    if (decision) prompt = decision === 'pillage' ? 'Choose a city to downgrade' : 'Choose a progress track';
    if (decision === 'return_progress') prompt = 'Return excess progress cards';
    if (phase === 'retreat') prompt = 'Place the displaced knight';
    if (tool === 'march') prompt = from === null ? 'Choose an active knight' : 'Move or displace a weaker knight';
    if (tool === 'chase') prompt = 'Choose a knight beside the robber';
    if (tool === 'land') prompt = 'Place your outpost';
    if (explorer) {
      if (phase==='initial_settlement') prompt = g.initialPlacementRound===1 ? 'Choose a harbor' : 'Settle the home island';
      if (g.neutralPlacement) prompt = g.initialPlacementRound===1 ? 'Place a neutral harbor' : 'Place a neutral settlement';
      if (phase==='initial_ship') prompt = 'Launch your settler ship';
      if (moving) prompt = vessel ? 'Sail · '+vessel.mp+' MP · '+(vessel.load.join(' + ')||'Empty') : 'Sailing';
      if (attacking) prompt = 'Choose a new pirate hex';
      if (moving && g.fishRoll) prompt += ' · Fish '+g.fishRoll;
      if (moving && !vessel && mine) prompt = 'No ships left';
      if (g.discovery) prompt = 'Found '+g.discovery.label;
      if (tool) prompt = taskNames[tool] ?? {crew:'Place your crew',launch:'Launch beside your harbor',harbor:'Upgrade a coastal settlement',
        settler:'Choose a harbor or ship',transfer:'Choose a harbor',settle:'Land your settler'}[tool] ?? prompt;
    }
    if (g.pendingTradeOffer) prompt = 'Trade offer';
    if (mine && build && !tool && !free && !special && g.lastDiceRoll)
      prompt += ' · ' + (g.lastDiceRoll[0] + g.lastDiceRoll[1]);
    if (cloth && build && !tool && !free)
      prompt = clothEnd(g) ? 'Five villages empty · Score at turn end' : prompt + ' · ' + player.fabric + ' cloth';
    const close = () => open(null);
    const props = { state: g, myPlayerId: id };
    const cardProps = phase==='roll' && (chart && g.settings.boardSetup || traderBaseCards(g)) ?
      {...props,state:{...g,phase:'action'}} : props;
    // The publisher's supply counter counts physical pieces. A pillaged
    // site marked for rebuilding doesn't consume a sixth settlement.
    const inventory = pirates && player.layers ? {...g,players:g.players.map((p) => p === player ?
      {...p,settlementsBuilt:p.settlementsBuilt+1} : p)} : rebuilding ? {...g,players:g.players.map((p) => p === player ?
      {...p,settlementsBuilt:p.settlementsBuilt-cities.length} : p)} : g;
    const points = (p) => p.id === id || g.status === 'finished' ? score(p) : visiblePoints(p);
    const summary = g.players.map((p) => h('div', { key: p.id, className: 'sc-summary' },
      h('strong', null, dot(p), p.name, ' · ', points(p), ' pts'),
      h('small', null, p.settlementsBuilt + ' settlements · ' + p.citiesBuilt + (explorer ? ' harbors · '+p.shipsBuilt+'/3 ships · '+p.coins+' gold' : ' cities') +
        (missions ? ' · Missions +'+p.missionPoints+' · '+Object.entries(p.marks).map(([k,n]) =>
          k+' '+n+(g.missions[k].leader===p.id?' ★':'')).join(' · ') : '') +
        (cargo || explorer ? '' : pirates ? ' · Warships ' + navy(g,p) + ' · Fort ' + p.layers + '/3' : cloth ? ' · Cloth ' + p.fabric + ' (+' + Math.floor(p.fabric/2) + ')' : ' · Route ' + p.route) +
        (p.hasLongestRoad ? ' (+2)' : '') + (watch || voyage || pirates || coast || explorer ? '' : ' · Knights ' + p.knightsPlayed + (p.hasLargestArmy ? ' (+2)' : '')) +
        (cargo ? ' · '+p.coins+' gold · Wagon '+p.wagon.level+' · Cargo '+(p.wagon.load ?? 'empty')+' · Delivered '+p.deliveries : '') +
        (coast ? ' · '+p.coins+' gold · Knights '+coast.guards(g,p.id).length+'/6 · Prisoners '+p.prisoners+
          ' · Occupied −'+p.occupiedPoints : '') +
        (rivers ? ' · '+p.coins+' gold · Wealth '+(p.wealthPoints>0 ? '+1' : p.wealthPoints)+' · Bridges '+p.bridgesBuilt+'/3' : '') +
        (trains ? ' · Trains +' + (p.trainPoints ?? 0) : '') +
        (fishing ? ' · Fish tokens ' + (p.fishCount ?? p.fish.length) + (g.boot===p.id ? ' · Boot · Needs 11' : '') : '') +
        (p.wonder ? ' · ' + wonders[p.wonder].name + ' ' + p.wonderLevel + '/4' : '') +
        (tribe ? ' · Tokens +' + p.seaPoints + (p.heldPorts.length ? ' · Ports in hand ' + p.heldPorts.map(portName).join(', ') : '') : '') +
        (ocean ? (fog || tribe || cloth || pirates ? '' : (desert ? ' · Regions +' : ' · Islands +') + (p.islandValue ?? 2) * p.islands.length) + ' · Ships ' + p.shipsBuilt +
          (voyage ? '/3 · Fish +' + p.catches.length : '/15') : '') +
        (g.scenario === 'harbors' ? ' · Ports ' + (p.portPoints ?? 0) + (p.strongestPorts ? ' (+2)' : '') : '') +
        ' · Hand ' + (p.hiddenResourceCount ?? Object.values(p.resources).reduce((a,b) => a+b, 0)) +
        (voyage || coast || explorer ? '' : ' · Cards ' + (p.hiddenDevCardCount ?? p.devCards.length)) +
        (watch ? ' · Strength ' + watch.strength(g,p) + ' · Defense +' + p.defenses + ' · Metropolis +' + 2*p.metropolises : '') +
        (p.progressPoints ? ' · Progress +' + p.progressPoints : '') +
        (Number.isInteger(p.merchant) ? ' · Merchant +1' : ''))));
    if (g.status === 'finished') return panel(g.winnerIds?.length > 1 ?
      g.winnerIds.map((key) => byId(g,key).name).join(' & ') + ' tie' : byId(g, g.winnerId).name + ' wins', null, ...summary);
    return h('div', { className: 'sc-game', 'data-patrol':patrol || undefined, 'data-market':market || undefined },
      h('header', null,
        h('div', {className:'glass-dark rounded-2xl sc-heading'},
          button(h(Fragment,null,dot(player),h('span',{className:'truncate'},player.name),h(api.Users,{size:14})),
            () => open('score'), {title:'Players and log'}),
          !local && button(h(Fragment,null,h(api.Messages,{size:15}),unreadChatCount ? '•' : null),
            () => open('chat'),{'aria-label':'Chat'}),
          button(h(Fragment,null,monuments ? 'Wonders · ' + player.wonderLevel + '/4' : (legacySea ? 'Legacy · ' : '') + titleFor(g.players.length) + ' · ' + (fishing && g.boot===id ? 11 : scenario.target),h(api.Help,{size:14})),() => open('rules'))),
        h('div', {className:'sc-phase rounded-xl','aria-live':'polite','data-mine':mine},
          g.discovery && !tool && phase === 'action' && !free ? 'Found ' + g.discovery.label :
            mine ? prompt : active.name + ' · ' + prompt),
        h(PlayerStrip,{game:g,active,points,onOpenDrawer:() => open('score')})),
      watch && h('div', { className:'sc-fleet' }, h('b',null,'Fleet ' + g.fleet + '/7'),
        h('span',null,g.event ?? scenario.name), h('b',null,'Guard ' + watch.force(g) + '/' + watch.threat(g))),
      h('main', { 'data-chart':chart || traders || !!explorer || undefined, 'data-trader-cards':traderBaseCards(g) || undefined },
        h(api.Board, { gameState: g, myPlayerId: id, knightMode: tool === 'knight',
        onVertexClick: () => h(Fragment, null, pieces(g,id), highlights()) })),
      h('footer', {className:'glass-dark rounded-2xl'},
        h('div', { className: 'sc-row' }, h(api.Hand, props),
          explorer && h('small',null,player.coins+' gold'),
          voyage && !tool && fleet.length > 0 && primary('Sail', () => {
            choose('sail');
            if (fleet.length === 1) moveFrom(fleet[0].id);
          }),
          patrol && player.devCards.length > 0 && button(h(Fragment,null,
            h('svg',{width:17,height:20,viewBox:'0 0 18 21',fill:'none',stroke:'currentColor',strokeWidth:1.6,'aria-hidden':true},
              h('rect',{x:5,y:1,width:12,height:16,rx:2}),h('path',{d:'M2 5v13q0 2 2 2h9M8 6h6M8 10h4'})),
            player.devCards.length),() => open('progress'),
            {className:'sc-btn sc-cards','aria-label':'Progress cards · ' + player.devCards.length,disabled:!!tool}),
          watch ?
          button(patrol ? 'Knights' : 'Watch · ' + player.devCards.length, () => open('watch'),
            { className:'sc-btn sc-main sc-watch',disabled:!!tool }) : cargo ?
            player.devCards.length>0 && button('Cards '+player.devCards.length,() => open('journeyCards'),
              {className:'sc-btn sc-cards',disabled:!!tool}) : !voyage && !explorer && h(api.Cards, { ...cardProps,
          onPlayDevCard: (c) => c === 'knight' ? pirates ? open('arm') : choose('knight') : play(c) })),
        h('div', { className: 'sc-row sc-actions' },
          (phase === 'action' && !free && (!voyage || !tool || g.pendingTradeOffer)) &&
            (market ? mine && !tool && !g.pendingTradeOffer &&
              button(g.pairLead ? 'Bank' : 'Trade',() => open('market'),{className:'sc-btn sc-trade'}) :
              g.pairLead ? mine && !tool && button('Bank', () => open('bank')) : h(api.Trade, { ...props, onDispatch: send })),
          mine && !explorer && (initial || free > 0) && h(Fragment, null, (!voyage || roads.length > 0) && routeButton('road'),
            ocean && (!voyage || ships.length > 0) && routeButton('ship'),
            free > 0 && button('Done', () => send({ type: 'SKIP_ROUTES' }))),
          mine && raid && canRaid(g,null) && button('Pirate off map', () => hit(null)),
          explorer && mine && build && !tool && h(Fragment,null,
            expeditionBuild('road','Road'),expeditionBuild('settlement','Town'),expeditionBuild('harbor','Harbor')),
          explorer && mine && moving && !tool && h(Fragment,null,
            landings.length>0 && primary('Settle',() => select('settle',vessel.id)),
            transfers.length>0 && button('Cargo',() => open('manifests')),
            vessel && !vessel.stopped && !vessel.boost && button(h(Fragment,null,'+2 MP',api.icons.wool),
              () => journey('boost',{ship:vessel.id}),{disabled:!player.resources.wool,'aria-label':'Extra moves'}),
            button('Finish turn',() => send({type:'END_TURN'}))),
          mine && !explorer && build && !tool && !free && h('div',{className:'sc-build','data-deck':!watch && !voyage},
            h(api.BuildMenu,{...props,state:inventory,onDispatch:send,onSetPlacementMode:place,placementMode:null})),
          tool === 'sail' && options && h(Fragment,null,
            options.sites.length > 0 && primary('Settle island', () => choose('land')),
            options.load && button('Load settler', () => sail('load')),
            options.fish !== undefined && primary('Fish', () => sail('fish')),
            options.deliver && primary('Deliver', () => sail('deliver')),
            options.boost && button('+2 · wool', () => sail('boost'))),
          g.council && phase!=='train_bid' && h('small',null,
            g.council.bids.map((b) => byId(g,b.id).name+' '+b.votes).join(' · ')),
          forecast && primary(watch.cardInfo('forecast')[0],() => open('forecast')),
          tool === 'forge' && from != null && primary('Promote one',() => progress('forge',{first:from})),
          tool === 'reroute' && from != null && button('Remove only',() => progress(tool,{edgeId:from})),
          mine && reply === 'enlist' && h(Fragment,null,
            ...ranks.map((n) => button('Rank ' + n,() => moveFrom(n),{key:n,'aria-pressed':rank === n})),
            button('Skip',() => send({type:'WATCH',kind:reply,pass:true}))),
          mine && port && held.length > 1 && held.map((key) => button(portName(key),() => choose(key),
            {key,'aria-pressed':key === selectedPort})),
          mine && tool && !port && !initial && !free && button('Cancel', cancel),
          marching && mine && (from!==null ? button('Back',() => moveFrom(null)) :
            primary('Resolve battles',() => send({type:'END_TURN'}),mustMarch)),
          raiding && mine && from!==null && button('Back',() => moveFrom(null)),
          (driving || stopped) && mine && primary(g.extraJourney ? 'Travel again' : 'Finish turn',() => send({type:'END_TURN'})),
          (!mine || !build || !tool) && !(fishing && (show==='fish' || tool==='fishRoad')) &&
            !(card && phase==='roll' && traderBaseCards(g)) &&
            !moving && !attacking && phase!=='initial_ship' && !raiding && !g.trip && !marching && !g.coastCard && !g.council && !port && !initial && !free && !raid && !reply &&
            h(api.Dice, { ...props, onRoll: () => send({ type: 'ROLL_DICE' }) }),
          arm && phase === 'roll' && button('Arm ship',() => open('arm')),
          mine && !explorer && build && !tool && !free && button(attack ? 'Attack' : cargo ? 'Drive' : special ? 'Pass' : 'End', () =>
            attack ? open('attack') :
            patrol && player.devCards.length > 4 ? open('return') : send({ type: special ? 'PASS_SPECIAL_BUILD' : 'END_TURN' }),
            { className:'sc-end rounded-xl font-outfit uppercase tracking-wider ' +
                (special ? 'bg-amber-500 text-slate-950' : 'bg-red-600/90 text-white'),
              title:special ? 'Pass' : 'End Turn', 'data-end-turn': special ? undefined : '' })),
        explorer && mine && build && !tool && h('div',{className:'sc-row'},
          expeditionBuild('launch','Ship'),expeditionBuild('settler','Settler'),
          missions && expeditionBuild('crew','Crew'),primary('Sail',() => send({type:'END_TURN'}))),
        missions && mine && moving && !tool && h('div',{className:'sc-row sc-missions'},
          [...new Set(calls.map((t) => t.kind))].map((key) =>
            button(taskNames[key],() => actOn(key),{key,className:'sc-btn sc-main'})),
          g.missions.fish && !g.fishRoll && button('Roll fish',() => journey('fishRoll')),
          explorer.ready(g,player).length>0 && button('Chase pirate',() => journey('chase'))),
        explorer && mine && moving && available.length>1 && !tool && h('div',{className:'sc-row'},
          available.map((s) => button('Ship '+(vessels.indexOf(s)+1)+' · '+s.mp,() => moveFrom(s.id),
            {key:s.id,'aria-pressed':vessel===s}))),
        cargo && mine && (build || driving || stopped) && !tool && !free && h('div',{className:'sc-row'},
          h('small',null,player.coins+' gold · '+(player.wagon.load ? player.wagon.load+' → '+cargo.destination[player.wagon.load] : 'Empty')),
          button('Wagon '+player.wagon.level,() => open('wagon'),{'aria-label':'Wagon details'})),
        coast && mine && build && !tool && h('div',{className:'sc-row'},
          h('small',null,player.coins+' gold · '+player.prisoners+' captured'),
          g.coastReport && h('small',null,g.coastReport)),
        rivers && mine && build && !tool && !free && h('div',{className:'sc-row'},
          h('small',null,player.coins+' gold'+(player.wealthPoints ? player.wealthPoints>0 ? ' · +1 VP' : ' · −2 VP' : '')),
          button(h(Fragment,null,'Bridge',h('span',{className:'sc-price'},api.icons.brick,api.icons.brick,api.icons.wood)),
            () => choose('bridge'),{disabled:!bridges.length,'aria-label':'Build bridge',title:'Bridge · 2 brick, 1 wood'})),
        fishing && mine && (build || phase==='roll') && !tool && !free &&
          h('div',{className:'sc-row'},button('Fish · ' + player.fish.reduce((n,x) => n+x,0) +
            (g.boot===id ? ' · Boot' : ''),() => open('fish'),{'aria-label':'Fish actions'})),
        mine && ocean && build && !tool && !free && h('div',{className:'sc-row sc-shipping'},
          routeButton('ship'), !!movable?.length && button('Move ship', () => choose('move')),
          arm && button('Arm ship',() => open('arm')),
          monuments && button(player.wonder ? 'Level ' + (player.wonderLevel+1) : 'Wonders', () => open('wonders'),
            {className:'sc-btn' + ((player.wonder ? canPay(player,wonders[player.wonder].cost) :
              Object.keys(wonders).some((k) => canClaim(g,player,k))) ? ' sc-main gold-btn' : '')}))),
      explorer && Array.isArray(show?.replace) && panel('Make room',close,
        ...show.replace.map((t) => button('Return '+t.drop,() => journey(tool,t),{key:t.drop}))),
      explorer && vessel && show?.tribute!=null && panel('Pirate tribute',close,
        h('p',null,'One gold covers this ship for the rest of your turn.'),
        ...pathways.filter((t) => t.edgeId===show.tribute).map((t) => button(
          t.mp+' MP · '+(t.fee?'Pay 1 gold':'No tribute'),() => journey('sail',{ship:vessel.id,edgeId:t.edgeId,fee:t.fee}),
          {key:t.mp}))),
      explorer && vessel && show==='manifests' && panel('Transfer cargo',close,
        h('small',null,'Choose what stays on your ship. Transfers cost no movement.'),
        ...transfers.map((t) => button('Ship · '+(t.ship.join(' + ')||'empty')+' / Harbor · '+(t.dock.join(' + ')||'empty'),
          () => journey('transfer',{ship:vessel.id,vertexId:t.vertexId,manifest:t.manifest}),{key:t.vertexId+t.manifest}))),
      attacking && show?.rob!=null && panel('Take from a ship',close,
        ...explorer.victims(g,player,show.rob).flatMap((q) => {
          const cards = q.hiddenResourceCount ?? Object.values(q.resources).reduce((a,b) => a+b,0);
          const take = (takeGold) => journey('pirate',{hexId:show.rob,targetId:q.id,takeGold});
          return [button(q.name+(cards?' · Card':q.coins?' · 1 gold':' · Empty'),() => take(!cards),{key:q.id}),
            !cards && q.coins>0 && button('Leave '+q.name+'’s gold',() => take(false),{key:'pass'+q.id})];
        })),
      explorer && show==='replace' && panel('Replace ship',close,
        h('p',null,'Choose which ship and cargo to return when you launch.'),
        ...vessels.map((s,i) => button('Ship '+(i+1)+' · '+(s.load.join(' + ') || 'Empty'),() => select('launch',s.id),
          {key:s.id,disabled:!explorer.launches(g,player,s).length}))),
      cargo && show==='wagon' && panel('Wagon '+player.wagon.level,close,
        h('p',null,wagon.mp+' MP · '+wagon.gold+' gold per delivery · '+player.deliveries+' delivered'),
        h('small',null,wagon.die===null ? 'Upgrade to drive off raiders.' :
          'Drive off a raider on '+(wagon.die===6 ? '6' : wagon.die+'–6')+'.'),
        h('small',null,'Q Quarry · G Glassworks · C Castle'),
        ...Object.entries(g.stock).map(([k,n]) => h('small',{key:k},k+' · '+n+' loads left')),
        cargo.upgrade(player) ? h(Fragment,null,
          h('p',null,cargo.upgrade(player).wood+' wood · 1 wool · 1 ore'),
          primary('Upgrade wagon',() => travelAction('upgrade'),!build || !canPay(player,cargo.upgrade(player)))) :
          h('p',null,'Fully upgraded · +1 point')),
      cargo && show==='journeyCards' && panel('Cards',close,
        ...player.devCards.map((key,index) => button(cargo.names[key],() => travelAction('card',{index}),
          {key:index,disabled:!cargo.playable(g,player,index)}))),
      cargo && mine && phase==='wagon_deliver' && panel('Delivery',null,
        h('p',null,'Deliver '+player.wagon.load+' for 1 point and '+wagon.gold+' gold, then take a new load if available.'),
        primary('Deliver load',() => travelAction('deliver',{accept:true})),
        button('Keep load',() => travelAction('deliver',{accept:false}))),
      cargo && show?.path && panel('Travel',close,
        show.path.toll && h('small',null,'Pay 1 gold to '+byId(g,show.path.toll).name+' if you cross.'),
        show.path.canMove && primary('Move · '+show.path.full+' MP'+(show.path.boost ? ' · 1 wheat' : ''),
          () => travelAction('step',{edgeId:show.path.edgeId})),
        show.path.drive && h(Fragment,null,
          h('small',null,'Roll '+(wagon.die===6 ? '6' : wagon.die+'–6')+' to move the raider. '+
            (cargo.legacy(g) ? 'Success moves you along this path.'+(show.path.full-2>g.trip.left ? ' This uses 1 wheat.' : '') :
              'Your wagon stays here. Choose your next step after the roll.')),
          button('Drive off raider',() => travelAction('drive',{edgeId:show.path.edgeId})))),
      trains && mine && phase==='train_bid' && h(BidPanel,{key:id,g,p:player,send}),
      fishing && mine && show==='fish' && h(FishPanel,{g,p:player,send,close,select}),
      fishing && mine && phase==='fish_choice' && panel('Replace a token',null,
        h('small',null,'Your hand is full. Replace one token with a blind draw or keep all seven.'),
        h('div',{className:'sc-row'},...player.fish.map((value,i) =>
          button(value,() => send({type:'FISH_SWAP',index:i}),{key:i,'aria-label':'Replace token '+(i+1)}))),
        primary('Keep seven',() => send({type:'FISH_SWAP',index:null}))),
      pirates && show === 'arm' && panel('Arm ship',close,
        h('p',null,'Spend a knight to arm the first ordinary ship from home. Your fleet strength rises by one.'),
        primary('Use knight',() => send({type:'PLAY_KNIGHT'}),!arm)),
      pirates && show === 'attack' && panel('Attack fortress',close,
        h('p',null,'You have ' + assault(g,player) + ' warships in this line. Beat one die to remove a defense. A tie costs one ship and a loss costs two. This ends your turn.'),
        primary('Attack and end',() => send({type:'END_TURN'}))),
      pirates && mine && phase === 'fleet_choice' && panel('Fleet reward',null,
        ...goods.map((key) => button(h(Fragment,null,api.icons[key],key),
          () => send({type:'FLEET_REWARD',resource:key}),{key,disabled:!g.bank[key]}))),
      (pirates || coast) && mine && phase === 'move_robber' && panel('Seven · Take a card',null,
        ...sevenTargets.map((p) => button(h(Fragment,null,dot(p),p.name),() =>
          send({type:'FLEET_STEAL',targetId:p.id}),{key:p.id})),
        (pirates || !sevenTargets.length) && button('Pass',() => send({type:'FLEET_STEAL',targetId:null}))),
      monuments && show === 'wonders' && panel('Wonders',close,
        h('small',null,'Finish level 4, or lead in levels with 10 points. Each level costs the same.'),
        ...Object.entries(wonders).filter(([key,w]) => player.wonder ?
          key === player.wonder : !w.extended || g.players.length > 4).map(([key,w]) => {
          const owner = g.players.find((p) => p.wonder === key);
          const cost = Object.entries(w.cost).map(([k,n]) => n+' '+k).join(' · ');
          return h('div',{className:'sc-summary',key},
            h('div',{className:'sc-heading'},h('b',null,w.name),
              owner === player ? primary('Build level '+(player.wonderLevel+1),() => send({type:'BUILD_WONDER'}),!canPay(player,w.cost)) :
                owner ? h('small',null,dot(owner),owner.name+' · '+owner.wonderLevel+'/4') :
                  button('Claim',() => send({type:'CLAIM_WONDER',key}),
                    {'aria-label':'Claim '+w.name,disabled:!canClaim(g,player,key)})),
            !owner && h('small',null,w.requires), h('small',null,cost));
        })),
      market && (show === 'market' || g.pendingTradeOffer) &&
        h(Market,{g,p:player,send,close,open}),
      patrol && show === 'dock' && player.docks && h(Dock,{g,p:player,send,close}),
      patrol && mine && ['dues','dock_reply','intel'].includes(reply) && h(ProgressChoice,{g,p:player,send}),
      mine && ['losses','gifts'].includes(reply) && h(WatchDiscard,{key:id,p:player,send,kind:reply}),
      patrol && mine && (decision === 'return_progress' || show === 'return') &&
        h(ReturnProgress,{p:player,send,close:decision ? null : close}),
      mine && decision === 'reward' && panel('Tied defense · Choose a track',null,
        ...watch.materials.map((key) => button(watch.tracks[key],() => send({type:'WATCH',kind:'reward',key}),
          {key,disabled:g.progressStock?.[key] === 0}))),
      mine && phase === 'discard' && (watch ? h(WatchDiscard,{p:player,send}) :
        h(api.Discard, { ...props, onDiscard: (cards) => send({ type: 'DISCARD_CARDS', cards }) })),
      mine && phase === 'gold' && panel(patrol ? 'Science III · Choose a resource' :
        g.discovery ? 'Found gold · Choose a resource' : 'Choose a resource · ' + g.gold.filter((key) => key === id).length, null,
        ...goods.map((key) => button(h(Fragment, null, api.icons[key], key),
          () => send({ type: 'TAKE_GOLD', resource: key }), { disabled: !g.bank[key], key })),
        patrol && button('Pass',() => send({type:'PASS_SCIENCE'}))),
      victim && panel('Steal from', () => pick(null), ...victim.rivals.map((r) =>
        cloth && g.hexes[victim.hexId].type === 'sea' && r.fabric ?
          h('div',{key:r.id,className:'sc-row'},r.name,
            button('Cloth',() => hit(victim.hexId,r.id,true)),
            button('Resource',() => hit(victim.hexId,r.id),{disabled:!(r.hiddenResourceCount ??
              Object.values(r.resources).some(Boolean))})) :
          button(r.name, () => hit(victim.hexId, r.id), { key: r.id }))),
      card && h(api.Card, { ...cardProps, cardType: card, onConfirm: send, onClose: () => play(null) }),
      show === 'score' && panel('Players · ' + scenario.target + ' points', close, ...summary,
        coast && h('small',null,g.reserve+' raiders in reserve'),
        trains && h('small',null,g.wagons + ' wagons left'),
        cloth && h('small',null,g.clothSupply + ' cloth in reserve · ' +
          g.vertices.filter((v) => v.village?.left === 0).length + ' empty villages'),
        h(api.Bank, { state: g }), h('div', { className: 'sc-log' }, h(api.Log, { log: g.log, players: g.players }))),
      (show === 'watch' || (direct && show?.site != null)) && h(WatchPanel, {
        g,p:player,close,send,select,site:g.vertices[show?.site],
      }),
      patrol && show === 'progress' && h(ProgressPanel,{g,p:player,close,open,select,progress}),
      patrol && ['dues','defection','intel'].includes(show) && panel(watch.cardInfo(show)[0],close,
        ...(show === 'dues' ? watch.higherScores(g,player,visiblePoints) : watch.politics.rivals(g,player,show))
          .map((q) => button(h(Fragment,null,dot(q),q.name,' · ' + visiblePoints(q) + ' points'),
            () => progress(show,{targetId:q.id}),{key:q.id}))),
      patrol && ['levy','tariff','freight'].includes(show) && panel(watch.cardInfo(show)[0],close,
        h('div',{className:'sc-roster'},
          (show === 'levy' ? goods : show === 'tariff' ? watch.materials : Object.keys(g.bank)).map((resource) =>
            button(h(Fragment,null,api.icons[resource],resource),() => progress(show,{resource}),{key:resource})))),
      forecast && show === 'forecast' && h(SetDice,{progress,close}),
      show === 'hoist' && panel(watch.cardInfo('hoist')[0] + ' · Save one',close,
        ...watch.scienceTargets(g,player,'hoist').map((track) => {
          const claim = watch.metroClaim(g,player,track);
          return button(watch.tracks[track] + ' ' + claim.level + ' · ' + (claim.level-1) + ' ' + track,
            () => claim.gain && claim.sites.length > 1 ? select('hoist',track) : progress('hoist',{track}),{key:track});
        })),
      show === 'bank' && h(BankTrade, {g,p:player,close,send}),
      show === 'rules' && panel(titleFor(g.players.length), close, h('p', null, scenario.hint),
        g.settings.paired && h('p',null,'After the roller, the third player clockwise can build, ' +
          (explorer ? 'sail' : 'play cards') +
          (ocean ? ', move a ship' : '') + ' and trade with the bank. Then the dice pass to the roller’s left.'),
        watch && h(Fragment,null,
          patrol && h('p',null,'Active knights can act from your next turn. Follow your roads to an empty junction or a weaker rival. An adjacent knight can drive the robber away. Acting spends activation.'),
          patrol && h('p',null,'If displaced, retreat along your roads. If no space is free, the knight returns to supply. Even inactive knights break enemy roads.'),
          patrol && h('p',null,'A raid with all five settlements in use leaves a gold ring. Rebuild a ringed settlement before upgrading any other.'),
          h('p',null,'Cities on forest, pasture and mountain give paper, cloth and coin alongside the usual resource. ',
            patrol ? 'Use Trade to exchange them.' : 'Trade commodities at the bank in Watch.'),
          patrol && g.progressStock?.coin != null && h('p',null,
            'Each track has 18 cards. ' + watch.cardInfo('forecast')[0] + ' pauses Auto roll. The merchant gives a point and a 2:1 rate. Some cards pass control to a rival for a private choice.'),
          patrol && g.progressStock?.cloth != null && g.progressStock?.coin == null && h('p',null,
            'Science and Trade each have 18 cards. Set dice pauses Auto roll. The merchant gives its owner a point and a 2:1 rate on that tile’s resource. Politics uses custom pairs.'),
          patrol && g.progressStock?.cloth == null && h('p',null,g.progressStock ?
            'Science has 18 cards. Set dice pauses Auto roll until you choose. Trade and Politics use custom pairs.' :
            'This saved game uses six custom progress effects.'),
          h('p',null,'Fleet faces advance the raid. At 7, match the city count with active strength. A sole leader gains 1 point. Tied leaders draw progress. On defeat, the weakest exposed players each lose a city. Knights then rest.'),
          h('p',null,'Other faces draw progress when the first die is within your track range. Level 4 claims a protected metropolis worth 2 extra points. Level 5 can take it. ',
            patrol ? 'Choose a city when several qualify. Tied defenders choose their own tracks.' : 'The first eligible city is chosen automatically.')),
        explorer && h(Fragment,null,
          g.players.length===2 && h('p',null,'Crossed houses are neutral. Keep the usual distance. They take no turns and collect nothing.'),
          h('p',null,'Harbors score 2 and produce like settlements. A roll other than seven that gives you no resources pays 1 gold. Trade 3 matching resources for a resource or gold. Buy a resource for 2 gold up to twice per turn.'),
          h('p',null,'Sail ends building. Numbers show movement costs. A ? reveals fog and stops the ship. Gain 2 gold for sea or one resource for land. Spend wool for 2 more moves once per ship. Acting with another ship ends the first ship’s journey.'),
          h('p',null,'A yellow dot marks cargo. Load or unload at a harbor for free. Settle beside your ship even after discovery. You return both ship and settler. No route award or development cards.')),
        missions && h(Fragment,null,
          h('p',null,'The pirate steals from a ship on its hex. A g on a move means tribute. An unmoved ship touching the pirate can try to chase it away on a six.'),
          g.missions.lairs && h('p',null,'Land 3 crew to capture a lair at the end of sailing. Contributors get 2 gold and advance. The best roll plus crew advances again and returns one crew.'),
          g.missions.fish && h('p',null,'Roll once while sailing to put fish on a matching open shoal. Load with an empty ship. Deliver at a gold anchor.'),
          g.missions.spice && h('p',null,'Leave a crew at each farm to unlock its perk and one spice. Deliver at an anchor. Gain movement, chase on the marked die or sell a resource for gold.'),
          h('p',null,'The first to the leading space earns 1 bonus point. Mission points by step'),
          ...Object.entries(g.missions).map(([key,t]) => h('small',{key},key+' · '+t.points.join(' → ')))),
        voyage && h(Fragment,null,
          h('p',null,'Each ship can move 4 edges per turn. Spend 1 wool once per ship for 2 extra moves. Reaching fog reveals land and stops that ship. Gold gives a resource of your choice.'),
          h('p',null,'Your first ship carries a settler. Sail beside an island and choose Settle island. Load another at your mainland building for the cost of a settlement.'),
          h('p',null,'Sail an empty ship to a fish tile, then deliver to your mainland building. Each shoal scores once per player.'),
          h('p',null,'Seven moves the pirate, freezing nearby ships. Only roads count for longest route. This custom game has no development cards.')),
        cargo && h(Fragment,null,
          h('p',null,'Q Quarry · G Glassworks · C Castle. Choose Drive after building. Each step costs 2 MP, or 1 on a road. Pay a rival 1 gold for using their road. A raider adds 2 MP.'),
          h('p',null,'A g marks a toll. A w spends 1 wheat for two extra MP, once per turn. Enter a plaza to stop and collect or deliver a load. A second journey can leave immediately.'),
          h('p',null,'Use Wagon to upgrade. Level 5 earns 1 point. Try each adjacent raider once per turn. Levels 2–5 succeed on 6, 5–6, 4–6 and 3–6 respectively.'),
          h('p',null,cargo.legacy(g) ? 'Legacy table · Driving off a raider also crosses its edge.' :
            'Drive off a raider to move it without stealing. You decide whether to cross. Play Swift Journey before choosing Drive to move twice.'),
          h('p',null,'A seven or knight moves a raider. On a rival road take one card. No Longest Route. Spend two gold for a resource up to twice per turn.')),
        coast && h(Fragment,null,
          h('p',null,'Three raiders block production and new builds on that tile. Buildings surrounded by conquered land lose their points and port until freed. A seven lets you take one card after discards.'),
          h('p',null,'Development cards resolve immediately. Place a knight, capture a raider or redirect two raiders for 2 gold. Trade 2 gold for a resource up to twice per turn.'),
          h('p',null,'Tap End to march. Leave the castle this turn. Move each knight up to three edges, or five for 1 wheat. Outnumber the raiders to take prisoners.'),
          h('p',null,g.settings.tradersEdition===2025 ?
            'Check clockwise from the '+(g.players.length>4 ? '5 above the west castle.' : '4 above the castle.')+
            ' After a victory, the die picks a castle side. Knights on parallel edges of the freed tile return for 3 gold each.' :
            'This saved board keeps its custom castles. Check clockwise from the southwest castle. A roll of 1 or 6 removes knights on vertical sides. Each loss pays 3 gold.')),
        rivers && h(Fragment,null,
          h('p',null,'Earn 1 gold for each settlement or road on a river tile, including setup. Only bridges cross the water. Each costs two brick and one wood, earns 3 gold and adds one link to your route. You have three.'),
          h('p',null,'Use Trade to buy a resource for 2 gold up to twice per turn. Trade at your port rate to get gold. Gold is safe from the robber and discards.'),
          h('p',null,(g.settings.tradersEdition ? 'Rivers follow the 2025 setup. ' : 'Saved custom river courses. ') +
            (g.players.length>4 ? 'Each paired player gets their own two purchases.' : 'The 2/12 tile pays on either roll.'))),
        trains && h(Fragment,null,
          h('p',null,g.settings.tradersEdition ? 'Each watering hole has three starts pointing northwest, northeast and south. The robber enters on a seven or a knight.' : 'Use the starts on this saved custom board.'),
          h('p',null,'New settlements and cities earn one wagon per turn. Bid once, clockwise. Spend one wheat or wool per vote. A majority chooses the site. Otherwise each bidder backs one site with all their votes.'),
          h('p',null,'The top site wins. Tied sites give the choice to the highest bidder, then to the active player if bids tie too. Every bid goes to the bank.'),
          h('p',null,'Extend the front of a train. Trains merge when they meet and cannot branch. A road under a wagon counts twice for Longest Route. A building between wagons earns one extra point.')),
        fishing && h(Fragment,null,
          h('p',null,g.settings.tradersEdition ? 'Your second settlement draws one token if it touches a lake or fishing ground. You can spend fish before rolling or during your action phase.' : 'This saved board keeps its original fishing sites and action timing.'),
          h('p',null,'Blue edges mark three fishing sites. Lakes pay on every number shown. Draw a token per settlement or two per city. A robber on a lake stops all its numbers.'),
          h('p',null,'Keep up to seven tokens. Fish stay private and cannot be traded or stolen. Spend one payment at a time. Extra fish in that payment are lost.'),
          h('p',null,'Pass the boot to a player with at least your visible points. Only the boot holder needs an extra point to win.')),
        pirates && h(Fragment,null,
          h('p',null,(player.launch == null ? 'Legacy game · Extend the starting ship.' : 'Launch from any of your coastal buildings.') +
            ' Follow one shortest line to B, then your fort. You can settle B. Other routes stay on the mainland coast. One settlement is held at the fort.'),
          h('p',null,'The lower die moves the fleet before production. If it reaches your building, beat that die with warships to take a resource. Lose and return one random card plus one per city. A tie is safe.'),
          h('p',null,'A seven allows a theft after discards. There is no robber, Longest Route or Largest Army. Point cards are removed at three seats and become knights ' +
            (player.launch == null ? 'with more players.' : 'at four seats.')),
          h('p',null,'Reaching the fort turns End into Attack. Beat the die three times to regain the settlement. A tie sinks one ship, a loss two.'),
          g.settings.paired && h('p',null,'The fleet skips attacks on the ! tile.')),
        ocean && !voyage && !pirates && h(Fragment, null,
          fog && h('p',null,'Building a road, launching a ship or moving one can uncover fog. Only productive land draws a number. Settling a new island gives no extra points.'),
          monuments && h('p',null,'B marks a bridge site and W marks the wall. Larger maps add L for the lighthouse. You can settle these and × sites after setup. Each new small island adds 1 point. Claiming is free. Build as many levels per turn as you can pay for.'),
          world && h('p',null,'Place the port shown on a highlighted coast or outer edge. Ports are public. Your first two settlements mark your home islands. Only new islands show +1.'),
          desert && h('p',null,'Roads can run between desert tiles. A settlement must touch land beyond the desert to earn the crossing bonus. Look for +2 when placing it.'),
          tribe && h(Fragment,null,
            h('p',null,'Build or move a ship onto a marker. Gold +1 scores a point. A purple card stays private and waits a turn to play. Victory points count immediately.'),
            h('p',null,'Blue markers give ports. A resource icon means 2:1. Place beside your coastal building, leaving an edge between ports. If no site fits, keep it until one opens.'),
            h('p',null,'The robber can move only to numbered land.')),
          cloth && h(Fragment,null,
            h('p',null,'Only the third settlement gives starting resources. Village badges show the roll above the cloth left. A green rim means you trade there.'),
            h('p',null,'Ships linking your building to a village stay put. You can extend the line. Trading at any village unlocks the pirate, who can take cloth or a card.'),
            h('p',null,'There is no Longest Route. At five empty villages, finish the turn and compare points. More cloth breaks a tie.')),
          h('p', null, 'A coastal start can take a ship. Change between road and ship at your own building.' +
            (cloth ? '' : ' Both count for longest route.')),
          monuments ? h('p',null,'Only the robber moves on a seven. You can relocate one open ship per turn, starting the turn after you build it.') :
          h('p', null, 'Move one open end per turn. New ships wait a turn. A pirate freezes ships and blocks new launches on its tile. Use a seven or a knight to move it.'),
          !archipelago && !tribe && !cloth && (!world || g.players.length > 4) && h('p', null, 'Gold pays a resource you choose, twice for a city.'))),
      show === 'chat' && h(api.Chat, { isOpen: true, onClose: close }),
      error && button(error + ' ×', dismissError, { className: 'sc-btn sc-error' }));
  }

  function BidPanel({g,p,send}) {
    const [wool,setWool] = useState(0), [wheat,setWheat] = useState(0);
    const bid = (key,n,set) => h('div',{className:'sc-heading'},
      h('b',null,api.icons[key],key+' · '+n+' of '+p.resources[key]),
      h('div',{className:'sc-row'},
        button('−',() => set(n-1),{disabled:!n,'aria-label':'Remove '+key}),
        button('+',() => set(n+1),{disabled:n>=p.resources[key],'aria-label':'Bid '+key})));
    const total = wool+wheat;
    return panel('Wagon bid',null,
      h('small',null,'One vote per card. All bids go to the bank. A majority picks the site.'),
      ...g.council.bids.map((b) => h('small',{key:b.id},dot(byId(g,b.id)),byId(g,b.id).name+' · '+b.wool+' wool · '+b.wheat+' wheat')),
      bid('wool',wool,setWool),bid('wheat',wheat,setWheat),
      primary(total ? 'Bid '+total : 'Pass',() => send({type:'TRAIN_BID',wool,wheat})));
  }

  function FishPanel({g,p,send,close,select}) {
    const [kind,setKind] = useState(null);
    const [picks,setPicks] = useState([]);
    const labels = {remove:'Remove robber',steal:'Steal a resource',take:'Choose a resource',road:'Build a road',card:'Buy a card'};
    const total = p.fish.reduce((n,x) => n+x,0);
    const spent = picks.reduce((n,i) => n+p.fish[i],0);
    const amount = fishPrices[kind];
    const pay = (choice) => send({type:'SPEND_FISH',key:kind,picks,...choice});
    const eligible = bootTargets(g,p);
    return panel(kind ? labels[kind] : 'Fish · '+total,close,
      h('small',null,kind ? 'Pay '+amount+' · Selected '+spent + (spent>amount ? ' · Lose '+(spent-amount) : '') :
        'Your tokens · ' + p.fish.length + '/7'),
      p.fish.length>0 && h('div',{className:'sc-row'},...p.fish.map((value,i) =>
        button(value,() => setPicks(picks.includes(i) ? picks.filter((j) => j!==i) : [...picks,i]),
          {key:i,disabled:!kind,'aria-label':'Fish token '+(i+1),'aria-pressed':picks.includes(i),
            style:{minWidth:0,padding:'4px',flex:1}}))),
      !kind && g.boot===p.id && h(Fragment,null,
        h('small',null,eligible.length ? 'Pass the boot to' : 'Boot · No eligible rival yet'),
        ...eligible.map((q) => button(h(Fragment,null,dot(q),q.name),
          () => send({type:'PASS_BOOT',targetId:q.id}),{key:q.id,'aria-label':'Give boot to '+q.name}))),
      !kind && Object.keys(labels).map((key) => button(fishPrices[key]+' · '+labels[key],() => {
        setPicks(fishPayment(p.fish,fishPrices[key]));
        setKind(key);
      },{key,disabled:!fishAction(g,p,key)})),
      kind==='steal' && g.players.filter((q) => q.id!==p.id).map((q) => button(h(Fragment,null,dot(q),q.name),
        () => pay({targetId:q.id}),{key:q.id,disabled:spent<amount ||
          !(q.hiddenResourceCount ?? Object.values(q.resources).reduce((n,x) => n+x,0))})),
      kind==='take' && goods.map((k) => button(h(Fragment,null,api.icons[k],k),
        () => pay({resource:k}),{key:k,disabled:spent<amount || !g.bank[k]})),
      ['remove','card','road'].includes(kind) && primary(kind==='road' ? 'Place road' : labels[kind],
        () => kind==='road' ? select('fishRoad',picks) : pay({}),spent<amount),
      kind && button('Back',() => { setKind(null); setPicks([]); }),
      !kind && h('small',null,'Spent tokens · '+(g.fishDiscard.join(' · ') || 'None')));
  }

  // A shared market for the resource hand and the extra goods in this scenario.
  function Market({g,p,send,close,open}) {
    const [offer, give] = useState({});
    const [request, take] = useState({});
    const pending = g.pendingTradeOffer;
    const summary = (bundle) => Object.entries(bundle).map(([k,n]) => n + ' ' + k).join(', ');
    if (pending) {
      if (pending.rejectedByPlayerIds.includes(p.id)) return null;
      const mine = pending.fromPlayerId === p.id;
      const reply = (type) => send({type,offerId:pending.id});
      return panel(mine ? 'Your offer' : byId(g,pending.fromPlayerId).name + ' offers',null,
        h('p',null,summary(pending.offer) + ' for ' + summary(pending.request)),
        mine ? button('Cancel offer',() => reply('CANCEL_TRADE')) :
          h('div',{className:'sc-row'},
            button('Decline',() => reply('REJECT_TRADE')),
            primary('Accept',() => reply('ACCEPT_TRADE'),!(coins ? covers(p,pending.request) : canPay(p,pending.request)))));
    }
    const rates = coins ? {...(explorer?.rates() ?? api.rates(p.id,g.vertices)),gold:2} : watch.pricesForTrade(g,p,api.rates);
    const {bank,players} = (coins ? riverTerms : watch.terms)(g,p,{offer,request},rates);
    function row(label,chosen,other,set,offering) {
      const update = (key,n) => {
        const next = {...chosen};
        if (!n) delete next[key];
        else next[key]=n;
        set(next);
      };
      return h('div',{className:'sc-market'},
        h('b',null,label),
        ...(coins ? [...goods,'gold'] : Object.keys(g.bank)).map((k) => {
          const n = chosen[k] ?? 0;
          const available = offering ? funds(p,k) : g.bank[k];
          return h('div',{key:k},
            button(h(Fragment,null,k,h('small',null,offering ? available + ' · ' + rates[k] + ':1' : k==='gold' ? 'Bank' : available + ' in bank')),
              () => update(k,n+1), {'aria-label':label + ' ' + k,disabled:!!other[k] || (offering && n >= available)}),
            n > 0 && button(n + ' −',() => update(k,n-1),{'aria-label':'Remove '+label+' '+k}));
        }));
    }
    return panel(g.pairLead ? 'Bank trade' : 'Bank & Player Trade',close,
      coins && h('small',null,'2 gold buys one card · '+(2-g.goldBuys)+' purchases left'),
      explorer && explorer.benefit(g,p,'gold')>g.goldSales && h('div',{className:'sc-roster'},
        ...goods.filter((k) => p.resources[k]).map((k) => button('Sell '+k+' for 1 gold',() =>
          send({type:'EXPLORE',kind:'sell',resource:k}),{key:k}))),
      p.docks && Object.values(p.docks).some(Boolean) && button(watch.cardInfo('pier')[0],() => open('dock')),
      row('Give',offer,request,give,true),row('Get',request,offer,take,false),
      h('p',null,(summary(offer) || 'Give') + ' → ' + (summary(request) || 'Get')),
      h('div',{className:'sc-row'},
        button('Trade with bank',()=>send({type:'BANK_TRADE',offer,request}),{disabled:!bank}),
        !g.pairLead && primary('Offer to players',()=>send({type:'OFFER_TRADE',offer,request}),!players)));
  }

  function Dock({g,p,send,close}) {
    const [targetId,pick] = useState(null);
    return panel(watch.cardInfo('pier')[0],close,
      h('small',null,'Choose a rival and give one resource face down. They choose the commodity. Return here from Trade.'),
      h('div',{className:'sc-roster'},g.players.filter((q) => p.docks[q.id]).map((q) =>
        button(h(Fragment,null,dot(q),q.name),() => pick(q.id),{key:q.id,'aria-pressed':targetId === q.id}))),
      targetId && h('div',{className:'sc-roster'},goods.map((resource) =>
        button(h(Fragment,null,api.icons[resource],'Give ' + resource),() => send({type:'WATCH',kind:'dock',resource,targetId}),
          {key:resource,disabled:!p.resources[resource]}))));
  }

  function ProgressChoice({g,p,send}) {
    const [cards,choose] = useState([]);
    const {kind,targetId} = g.progressChoice;
    if (kind === 'dock_reply') return panel('Dock exchange',null,
      h('small',null,byId(g,g.currentPlayerId).name + ' offers a resource face down. Choose your payment.'),
      ...watch.materials.filter((k) => p.resources[k]).map((resource) =>
        button('Give ' + resource,() => send({type:'WATCH',kind,resource}),{key:resource})));
    const q = byId(g,targetId);
    if (kind === 'intel') return panel(watch.cardInfo('intel')[0] + ' · ' + q.name,null,
      h('small',null,'Choose a progress card to take.'),
      ...(g.inspection ?? q.devCards).map((card,index) => button(watch.cardInfo(card)[0],
        () => send({type:'WATCH',kind,index}),{key:index})),
      button('Pass',() => send({type:'WATCH',kind,pass:true})));
    const hand = g.inspection ?? q.resources;
    const needed = Math.min(2,Object.values(hand).reduce((sum,n) => sum+n,0));
    return panel(watch.cardInfo('dues')[0] + ' · ' + q.name,null,
      h('small',null,'Choose ' + needed + ' from this hand. Tap a selected good below to undo.'),
      h('div',{className:'sc-roster'},Object.entries(hand).filter(([,n]) => n).map(([k,n]) => {
        const left = n-cards.filter((x) => x === k).length;
        return button(k + ' · ' + left,() => choose([...cards,k]),{key:k,disabled:!left || cards.length === needed});
      })),
      cards.length > 0 && h('div',{className:'sc-roster'},cards.map((k,i) =>
        button(k + ' ×',() => choose(cards.filter((_,j) => j !== i)),{key:i}))),
      primary('Take goods',() => send({type:'WATCH',kind,cards}),cards.length !== needed));
  }

  function BankTrade({g,p,close,send}) {
    const rates = api.rates(p.id,g.vertices);
    const [offer,set] = useState(null);
    return panel('Bank trade',close,
      h('div',{className:'sc-row'},goods.map((k) => button(rates[k] + ' ' + k, () => set(k),
        {key:k,disabled:p.resources[k] < rates[k],'aria-pressed':offer === k}))),
      offer && h('div',{className:'sc-roster'},goods.filter((k) => k !== offer).map((k) =>
        button('Get ' + k, () => send({type:'BANK_TRADE',offer:{[offer]:rates[offer]},request:{[k]:1}}),
          {key:k, disabled:!g.bank[k]}))));
  }

  function SetDice({progress,close}) {
    const [dice,set] = useState([null,null]);
    const total = dice.every(Boolean) ? dice[0]+dice[1] : null;
    return panel(watch.cardInfo('forecast')[0],close,
      ...['Red · Progress','White'].map((label,i) => h('div',{key:i},label,
        h('div',{className:'sc-dice'},[1,2,3,4,5,6].map((n) =>
          button(n,() => set(i ? [dice[0],n] : [n,dice[1]]),
            {key:n,'aria-pressed':dice[i] === n,'aria-label':(i ? 'White ' : 'Red ') + n}))))),
      h('small',null,'The event die still rolls. Red determines who draws progress.'),
      primary(total ? 'Play · ' + total : 'Choose both dice',() => progress('forecast',{dice}),!total));
  }

  function ProgressPanel({g,p,close,open,select,progress}) {
    const mine = p.id === g.currentPlayerId && !g.pendingTradeOffer && !g.freeRoadsRemaining;
    return panel('Progress',close,
      ...p.devCards.map((key,i) => {
        const [title,description] = watch.cardInfo(key);
        const resource = key === 'harvest' ? 'wheat' : key === 'quarry' ? 'ore' : null;
        const enabled = mine && (key === 'forecast' ? g.phase === 'roll' : g.phase === 'action');
        const placed = ['clinic','stonework','exchange','forge','hoist'].includes(key);
        const allowed = cities && resource ? watch.yieldAmount(g,p,resource)>0 :
          cities && key==='paving' ? p.roadsBuilt<15 && g.edges.some((e) => canLink(g,p.id,e,'road')) :
          ['defection','intel'].includes(key) ? watch.politics.rivals(g,p,key).length > 0 :
          key === 'collection' ? g.attacks > 0 :
          key === 'muster' ? watch.sites(g,p,'activate',true).length > 0 :
          key === 'reroute' ? watch.politics.openRoads(g).length > 0 :
          key === 'oust' ? watch.politics.expellable(g,p).length > 0 :
          key === 'dues' ? watch.higherScores(g,p,visiblePoints).length > 0 :
          key === 'merchant' ? watch.merchantTiles(g,p).length > 0 :
          key === 'pier' ? g.pairLead == null && !g.settings.maritimeOnly :
          placed ? watch.scienceTargets(g,p,key).length > 0 :
          key === 'paving' ? p.roadsBuilt < 15 : legacyPlayable(g,p,key);
        const play = () => {
          if (['forecast','hoist','levy','tariff','freight','dues','intel','defection'].includes(key)) open(key);
          else if (placed || ['merchant','reroute','oust','collection'].includes(key)) select(key);
          else if (key === 'pier') { if (progress(key).valid) open('dock'); }
          else progress(key);
        };
        return button(h(Fragment,null,h('strong',null,title,
          resource && ' · +' + watch.yieldAmount(g,p,resource) + ' ' + resource),
          h('small',null,description)),play,
          {key:i,className:'sc-btn sc-progress',disabled:!enabled || !allowed,'aria-label':title});
      }),
      h('small',null,'Keep up to four. Extra cards go back at the end of your turn.'));
  }

  function legacyPlayable(g,p,key) {
    const gain = watch.effects[key]?.[2];
    return gain ? !!g.bank[gain] : key !== 'rally' ||
      g.vertices.some((v) => v.knight?.playerId === p.id && !v.knight.active);
  }

  function ReturnProgress({p,send,close}) {
    const [indices,select] = useState([]);
    const needed = p.devCards.length - 4;
    return panel('Return ' + needed + ' · Keep four',close,
      ...p.devCards.map((card,i) => {
        const chosen = indices.includes(i);
        return button(watch.cardInfo(card)[0],() => select(chosen ? indices.filter((j) => j !== i) : [...indices,i]),
          {key:i,'aria-pressed':chosen,disabled:!chosen && indices.length >= needed});
      }),
      primary(close ? 'Return and end' : 'Return cards',() =>
        send(close ? {type:'END_TURN',indices} : {type:'WATCH',kind:'return_progress',indices}),
        indices.length !== needed));
  }

  function WatchDiscard({p,send,kind = 'discard'}) {
    const [cards, set] = useState({});
    const total = Object.values(cards).reduce((a,b) => a+b, 0);
    const required = watch.politics.required(p,kind);
    const label = kind === 'gifts' ? 'Give' : 'Discard';
    return panel(label + ' ' + total + ' / ' + required, null,
      ...Object.entries(p.resources).filter(([,n]) => n > 0).map(([key,n]) => {
        const chosen = cards[key] || 0;
        const change = (step) => set({...cards,[key]:chosen+step});
        return h('div', { key, className:'sc-row' },
          button('−', () => change(-1), { disabled:!chosen,'aria-label':'Remove ' + key }),
          key + ' · ' + chosen + ' / ' + n,
          button('+', () => change(1), { disabled:chosen >= n || total === required,'aria-label':'Add ' + key }));
      }),
      primary(label, () => send({type:'WATCH',kind,cards}), total !== required));
  }

  function WatchPanel({ g,p,close,send,select,site }) {
    const canAct = p.id === actor(g) && g.phase === 'action' && !g.pendingTradeOffer && !g.freeRoadsRemaining;
    const [offer, set] = useState(null);
    const exchange = p.levels.cloth >= 3 ? 2 : 4;
    const action = (kind, rest) => send({type:'WATCH',kind,...rest});
    const knight = site?.knight;
    const city = site?.building;
    const tasks = {recruit:'Recruit · wool + ore', activate:'Activate · wheat',
      promote:'Promote · wool + ore', wall:'Wall · 2 brick', march:'Move knight', chase:'Chase robber'};
    const controls = (kinds) => kinds.map((kind) => {
      const options = ['march','chase'].includes(kind) ? watch.targets(g,p,kind) : watch.sites(g,p,kind);
      const run = () => {
        if (!site || kind === 'march') select(kind,site?.id);
        else action(kind,{vertexId:site.id});
      };
      return button(tasks[kind],run,{key:kind,disabled:!canAct || !(site ? options.includes(site) : options.length)});
    });
    const perks = {paper:'Blank roll choice',cloth:'2 for 1 market',coin:'Rank 3 knights'};
    const title = knight ? 'Knight · Rank ' + knight.rank : city ?
      site.metro ? watch.tracks[site.metro] + ' metropolis' : 'City' : scenario.name;
    return panel(title,close,
      !site && h('div', {className:'sc-fleet'}, h('span',null,'Fleet ' + g.fleet + '/7'),
        h('span',null,'Guard ' + watch.force(g) + '/' + watch.threat(g)), h('span',null,'Yours ' + watch.strength(g,p))),
      knight && h('small',null,!knight.active ? 'Inactive · Spend wheat to defend.' : knight.activated ?
        'Defending now · Move from your next turn.' : 'Active · Moving or chasing spends activation.'),
      city && (site.wall ? h('small',null,'Wall · Protects two more cards.') : controls(['wall'])),
      !city && h('div',{className:'sc-roster'},
        controls(knight ? ['activate','promote'] : ['recruit','activate','promote','wall']),
        patrol && controls(['march','chase'])),
      !site && patrol && h('small',null,'Tap your knight or city on the board for its actions. Activate now to defend and move from your next turn.'),
      !site && h('small',null,'Recruit beside a road. A gold rim means active. Each wall protects two extra cards.'),
      !site && h('b',null,'Improvements'),
      !knight && watch.materials.map((key) => {
        const level = p.levels[key];
        const raise = () => {
          const claim = watch.metroClaim(g,p,key);
          if (patrol && claim.gain && claim.sites.includes(site)) action('improve',{key,vertexId:site.id});
          else if (patrol && claim.gain && (site || claim.sites.length > 1)) select('metro:' + key);
          else action('improve',{key});
        };
        return h('div', {key,className:'sc-row'},
          h('div',null,watch.tracks[key] + ' ' + level + ' · ' + p.resources[key] + ' ' + key,
            h('small',{className:'sc-perk'}, (level >= 3 ? '✓ ' : 'III · ') + perks[key])),
          button(level < 5 ? 'Raise · ' + (level+1) : 'Max', raise,
            { disabled:!canAct || !watch.improve(g,p,key,false), 'aria-label':'Improve ' + key }));
      }),
      !site && h('small',null,'Each matching event draws progress on a first die of 1 through your level + 1. Requires level 1.'),
      !patrol && p.devCards.length > 0 && h('b',null,'Progress'),
      !patrol && p.devCards.map((card,i) => {
        const [title,description] = watch.effects[card];
        return button(title + ' · ' + description, () => action('progress',{key:card}),
          {key:i,disabled:!canAct || !legacyPlayable(g,p,card)});
      }),
      !patrol && h('b',null,'Market · ' + exchange + ' for 1'),
      !patrol && h('div',{className:'sc-row'},watch.materials.map((key) => button(key, () => set(key === offer ? null : key),
        {key,disabled:!canAct || p.resources[key] < exchange,'aria-pressed':offer === key}))),
      offer && h('div',{className:'sc-roster'},Object.keys(g.bank).filter((k) => k !== offer).map((resource) =>
        button('Get ' + resource, () => action('market',{key:offer,resource}),
          {key:resource,disabled:!canAct || !g.bank[resource]}))));
  }

  function App() {
    const state = store(), g = state.gameState;
    if (!g) return h(Lobby);
    const id = local ? state.activeHumanPlayerId : state.localPlayerId;
    if (state.awaitingDevicePass && g.status !== 'finished')
      return h(api.Pass, { player: byId(g, id), onConfirm: state.confirmHotseatSwitch });
    return h(Table, { gameState: g, me: id });
  }
  return { App, Tile };
}
`,styles:`.sc-game, .sc-lobby, .sc-panel {
  color: #f1f5f9;
  font-size: 15px;
  line-height: 1.3;
  font-weight: 600;
  background: #0f172a;
  -webkit-tap-highlight-color: transparent;
}
.sc-game, .sc-lobby {
  display: flex;
  flex-direction: column;
  height: 100dvh;
  max-width: 980px;
  margin: auto;
  padding: 6px;
  gap: 6px;
}
.sc-lobby {
  max-width: 520px;
  overflow-y: auto;
  padding: 16px;
  gap: 14px;
}
.sc-lobby h1, .sc-panel h2 {
  font-size: 22px;
  font-weight: 800;
}
.sc-lobby small, .sc-summary small { color: #cbd5e1 }
.sc-lobby strong, .sc-heading b { color: #ffdc85 }
.sc-lobby p, .sc-panel p { color: #e2e8f0; font-weight: 500 }
.sc-preview { flex: 1 0 160px; position: relative; min-height: 0 }
.sc-preview > div:first-child { position: absolute; inset: 0 }
.sc-row, .sc-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
}
.sc-btn, .sc-seat {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  touch-action: manipulation;
}
.sc-btn {
  min-height: 44px;
  padding: 6px 10px;
  gap: 5px;
  border-radius: 12px;
  border: 1px solid #fde68a33;
  background: #020617a6;
  color: #fef3c7;
  font-size: 14px;
  font-weight: 700;
}
.sc-btn:active, .sc-seat:active { transform: scale(.97) }
.sc-btn:disabled { opacity: .45; cursor: default }
.sc-btn[aria-pressed=true] {
  background: #0ea5e933;
  border-color: #38bdf8;
  color: #e0f2fe;
}
.sc-main { font-weight: 900; text-transform: uppercase }
.sc-lobby .sc-main { font-size: 17px; min-height: 50px; flex-shrink: 0 }
.sc-lobby .sc-row .sc-btn { flex: 1 }
.sc-preview .sc-shuffle { position: absolute; bottom: 5px; right: 5px }
.sc-heading strong:has(.sc-shuffle) { display: grid; gap: 4px; text-align: center; white-space: nowrap }
.sc-roster {
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(2,minmax(0,1fr));
}
.sc-roster label {
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 44px;
  padding: 6px 10px;
  background: #020617a6;
  border: 1px solid #fde68a30;
  border-radius: 10px;
}
.sc-roster label span { overflow-wrap: anywhere }
.sc-roster input { min-width: 0; width: 100%; background: transparent; font-size: 16px }
.sc-roster input::placeholder { color: #d3e6e7 }
.sc-roster small { display: block }
.sc-dot {
  display: inline-block;
  flex: 0 0 11px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px #ffffff70;
}
.sc-game main { flex: 1; min-height: 0 }
/* Keep zoom controls below the open development card menu on narrow screens. */
main[data-trader-cards] { isolation: isolate }
/* The outer coast on these charts is playable, including the bottom-right corner. */
main[data-chart] > div { flex-direction: column }
main[data-chart] #catan-board-svg { min-height: 0; min-width: 0 }
main[data-chart] .board-zoom-controls { position: static; flex: none; flex-direction: row; margin: 3px }
@media (orientation: landscape) {
  main[data-chart] > div { flex-direction: row }
  main[data-chart] .board-zoom-controls { flex-direction: column }
}
.sc-game header { display: grid; gap: 4px; min-width: 0 }
.sc-game .sc-heading { min-width: 0; gap: 4px; padding: 4px 8px }
.sc-heading .sc-btn { min-height: 32px; padding: 4px 7px; font-size: 12px }
.sc-heading .sc-btn:first-child { min-width: 0; margin-right: auto; border-radius: 999px }
.sc-heading .sc-btn:not(:first-child), .sc-heading svg { flex: none }
.sc-phase {
  padding: 4px 7px;
  border: 1px solid #fde68a44;
  color: #fef3c7;
  font-size: 12px;
  font-weight: 700;
  text-align: center;
  overflow-wrap: break-word;
}
.sc-phase[data-mine=true], .sc-seat[aria-current] { border-color: #34d399a8; color: #d1fae5; background: #10b9811a }
.sc-scores { display: flex; gap: 4px; overflow-x: auto; min-width: 0; padding: 2px 0 }
.sc-seat {
  flex: 1 0 auto;
  gap: 4px;
  padding: 4px 6px;
  font-size: 11px;
  font-weight: 700;
  color: #fef3c7;
  background: #020617a6;
  border: 1px solid #fde68a26;
}
.sc-seat > span { display: inline-flex; align-items: center; gap: 2px; font-size: 10px; line-height: 1 }
.sc-seat .truncate { display: block; max-width: 66px; font-size: 11px }
.sc-seat .sc-dot { flex-basis: 10px; height: 10px }
.sc-game footer { display: grid; gap: 6px; padding: 6px 8px; grid-template-columns: minmax(0,1fr) }
.sc-game footer .sc-row { min-width: 0; justify-content: center; gap: 4px }
.sc-game footer .sc-btn { flex: 1; min-width: 0; min-height: 42px; padding: 3px; font-size: 12px; gap: 4px }
.sc-end { flex: none; padding: 8px; min-height: 42px; border: 1px solid #f8717166; font-size: 11px; font-weight: 900 }
.sc-build, .sc-build > div { flex: 1; min-width: 0; width: 100% }
.sc-build > div > button { flex: 1; min-width: 0; min-height: 42px }
.sc-build[data-deck=false] > div > button:last-child { display: none }
.sc-price { display: inline-flex; gap: 2px }
.sc-price svg { width: 13px; height: 13px }
.sc-cover {
  background: #021623c9;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  z-index: 80;
}
.sc-panel {
  width: min(100%, 440px);
  max-height: 100%;
  overflow: auto;
  border-radius: 20px;
  padding: 16px;
  display: grid;
  gap: 12px;
  border: 1px solid #7196a5;
}
.sc-summary { display: grid; gap: 3px; overflow-wrap: anywhere }
.sc-summary i { margin-right: 8px }
.sc-log { height: 170px; display: flex; overflow: auto }
.sc-error { position: fixed; z-index: 130; top: 8px; left: 4%; max-width: 92%; background: #8e2b38 }
.sc-target, .sc-piece { cursor: pointer }
.sc-piece:focus-visible circle, .sc-piece:active circle { stroke: #fff4a5; stroke-width: 3 }
.sc-target:hover circle:first-child, .sc-target:focus circle:first-child { fill: #ffe987bd }
.sc-game .hex-tile text { font-size: 17px }
@media (max-width: 355px) {
  .sc-game footer { padding: 5px 4px }
  .sc-game footer .sc-row { gap: 2px }
  .sc-build > div > button { padding-inline: 2px }
  .sc-end { padding-inline: 5px }
}
@media (max-height: 440px) and (orientation: landscape) {
  .sc-game { display: grid; grid-template-columns: minmax(0,1fr) 48%; grid-template-rows: 1fr auto }
  .sc-game main { grid-area: 1 / 1 / 3 / 2 }
  .sc-game header { align-content: start }
  .sc-game footer { min-width: 0; overflow: auto; padding: 4px; gap: 3px; max-height: 54dvh }
  .sc-actions { flex-wrap: wrap }
  .sc-build { min-width: 150px }
  .sc-game footer .sc-btn { min-height: 36px }
}
.sc-fleet {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  padding: 5px 10px;
  background: #1e293b;
  color: #aae5dc;
  border-radius: 9px;
}
.sc-game footer .sc-watch { flex: 0 0 78px }
.sc-game footer .sc-cards { flex: 0 0 44px; color: #a7f3d0; border-color: #34d39980; background: #064e3b66 }
.sc-game footer .sc-cards + .sc-watch { flex-basis: 62px; font-size: 11px }
.sc-progress { display: grid; justify-content: stretch; text-align: left; gap: 3px; padding: 10px 12px }
.sc-progress small { color: #cbd5e1; font-size: 13px }
.sc-dice { display: grid; grid-template-columns: repeat(6,minmax(0,1fr)); gap: 3px; margin-top: 6px }
.sc-dice .sc-btn { font-size: 18px; padding: 0 }
.sc-dice [aria-pressed=true] { background: #fef3c7; color: #0f172a }
.sc-dice [aria-label^=Red][aria-pressed=true] { background: #be123c; color: white }
@media (max-height: 440px) and (orientation: landscape) {
  /* The action prompt already shows the roll. Give this space to the
     publisher's build menu when it shares the short half-width footer. */
  [data-market] .sc-build ~ div { display: none }
  [data-market] .sc-actions:has(.sc-build) { flex-wrap: nowrap }
  [data-market] .sc-build { min-width: 0 }
  [data-market] .sc-build button { padding-inline: 2px }
  [data-market] footer .sc-row { gap: 2px }
  [data-patrol] .sc-panel:has(.sc-dice,.sc-progress,.sc-perk) { padding: 8px 12px; gap: 4px }
  [data-patrol] .sc-panel > div:has(> .sc-dice) {
    display: grid; grid-template-columns: 116px minmax(0,1fr); align-items: center; font-size: 13px
  }
  [data-patrol] .sc-panel:has(.sc-progress) { grid-template-columns: repeat(2,minmax(0,1fr)); width: min(100%,600px) }
  [data-patrol] .sc-panel:has(.sc-progress) > :is(.sc-heading,small) { grid-column: 1/-1 }
  [data-patrol] .sc-progress { padding: 6px 10px }
}
.sc-perk { display: block; color: #abdedc }
.sc-panel small { font-weight: 500; line-height: 1.35 }
.sc-panel .sc-roster .sc-btn { font-size: 13px }
@media (max-height: 440px) and (orientation: landscape) {
  .sc-game:has(.sc-fleet) { grid-template-rows: 1fr auto auto }
  .sc-game:has(.sc-fleet) main { grid-row: 1 / 4 }
}

.sc-game footer .sc-trade { flex: 0 0 42px; text-transform: uppercase; font-size: 10px }
.sc-market { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 4px }
.sc-market > b { grid-column: 1/-1 }
.sc-market > div { display: grid; gap: 2px }
.sc-market .sc-btn { flex-direction: column; font-size: 13px; padding: 2px; gap: 1px }
.sc-market .sc-btn + button { color: #fde68a; min-height: 32px }
.sc-market small { font-size: 10px }

.sc-game footer .sc-plan { flex-direction: column; gap: 2px; line-height: 1.15 }
.sc-plan .sc-price { gap: 1px }
.sc-plan .sc-price svg { width: 12px; height: 12px }
.sc-missions { flex-wrap: wrap }
.sc-missions:empty { display: none }
.sc-game footer .sc-missions .sc-btn { flex: 1 0 80px }

.sc-tokens { display: grid; gap: 5px; min-width: 0 }
.sc-tokens input { width: 100%; min-height: 42px; min-width: 0; padding: 6px 12px; border-radius: 10px;
  background: #061a30; border: 1px solid #a7d6f255; color: #f1f5f9; font-size: 16px }
.sc-tokens input[aria-invalid=true] { border-color: #f6ad55 }
`};export{e as scenarioFrame};