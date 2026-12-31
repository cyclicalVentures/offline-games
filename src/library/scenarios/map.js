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

export function scenarioMap(count, seed, ocean = true, voyage = false, routes) {
  const stream = { seed };
  const big = count > 4;
  const chart = seaCharts[routes]?.[big ? 5 : Math.max(3, count)];
  const { rows, numbers, terrain } = big ? largeCoast : smallCoast;
  const [f, p, w] = shuffled(stream, ['forest', 'pasture', 'field']);
  const [m, b] = shuffled(stream, ['mountain', 'hill']);
  const types = chart ? chartTerrain
    : { f, p, w, m, b, d: 'desert', g: 'gold' };
  const across = !chart && draw(stream, 2) ? -1 : 1;
  const down = !chart && draw(stream, 2) ? -1 : 1;
  const invert = !chart && draw(stream, 2);
  const offset = chart ? chart.rows[0].length % 2 : Number(big);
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
      if (island !== null) corner.island = island;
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
  if (chart) {
    dealChart(chart, stream, add, hexes, vertices, edges);
    return { hexes, vertices, edges };
  }
  const radius = Math.floor(rows.length / 2);
  let tile = 0;
  rows.forEach((width, i) => {
    for (let x = 1 - width; x < width; x += 2)
      add(x, i - radius, 0, terrain[tile], numbers[tile++]);
  });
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
  return { hexes, vertices, edges };
}

// 2025 scenarios 1–3. Each row records water (.), mainland (0) or a
// distinct island. Ports use row, column and clockwise side from east.
// Extension layouts prescribe the outlying tiles in row order.
const seaCharts = {
  shores: {
    3: {
      rows: ['11..','...22','.00.2.','000.2','0000..','000.3','00.3'],
      ports: [[2,1,3],[2,2,0],[4,0,4],[4,0,2],[6,0,3],[6,1,2],[6,1,0],[4,3,5]],
      main: { terrain:'bbfffmmppppwww', numbers:[2,3,4,5,5,6,6,8,8,9,10,10,11,11] },
      islands: { terrain:'bbggmmpw', numbers:[3,4,4,5,8,9,10,12] },
    },
    4: {
      rows: ['11.2.','....22','.000.2.','0000.2','00000..','0000.3','000.3'],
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
      ports: [[2,0,4],[1,1,1],[1,4,5],[2,4,2],[4,0,5],[4,0,2],[5,1,1],[5,3,4],[4,5,1]],
      islands: { terrain:'bbbbffffmmmmppppwwww', numbers:[2,3,3,4,4,5,5,5,6,6,8,8,9,9,9,10,10,11,11,12] },
    },
    4: {
      rows: ['1.22','1.222','11.22.','..2..','33..44','333.4','33.4'],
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
      ports: [[0,3,5],[0,4,0],[2,6,5],[3,5,0],[3,0,2],[4,1,2],[5,2,1],[6,1,3]],
      islands: { terrain:'bbffffmmppppww', numbers:[3,4,5,5,6,6,8,8,9,9,10,11,11,12] },
      hidden: { terrain:'..ggbbfpwwmm', numbers:[3,3,4,5,6,8,9,10,11,12] },
    },
    4: {
      rows: ['?.111','??.111','..?..11','2.??.1','22.??.1','22.??.','22.??'],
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
};

// The map seed is public. Use only the host's private stream for discovery.
export function prepareFog(g) {
  const supplies = seaCharts.fog[Math.min(5,g.players.length)].hidden;
  g.private.fog = {
    tiles:shuffled(g.private,supplies.terrain).map((code) => chartTerrain[code]),
    numbers:shuffled(g.private,supplies.numbers),
  };
}

function dealChart(chart, stream, add, hexes, vertices, edges) {
  const main = [], islands = [];
  const grid = chart.rows.map((row, r) => [...row].map((mark, col) => {
    const island = mark === '.' || mark === '?' ? null : Number(mark);
    const site = { island, x:2*col+1-row.length, r, code:mark };
    if (island !== null) (island ? islands : main).push(site);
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
    if (!choose(0)) throw Error('No valid red disc placement');
    for (const site of sites) site.number = (selected.has(site) ? hot : rest).pop();
    const woodOrWool = (k) => protect && (k === 'f' || k === 'p');
    const terrain = shuffled(stream,pool.terrain).filter((k) => k !== 'd');
    const preferred = terrain.filter(woodOrWool);
    const other = terrain.filter((k) => !woodOrWool(k));
    for (const site of shuffled(stream,sites)) {
      if (!site.number) site.code = 'd';
      else if (preferred.length && site.number >= 4 && site.number <= 10) site.code = preferred.pop();
      else site.code = other.pop();
    }
  }
  if (main.length) deal(main,chart.main,false);
  if (chart.fixed) chart.fixed.split(' ').forEach((token,i) => {
    islands[i].code = token[0];
    islands[i].number = Number(token.slice(1));
  });
  else deal(islands,chart.islands,!chart.main && !chart.hidden);
  for (const row of grid) for (const site of row)
    site.sides = add(site.x, site.r-3, site.island, site.code, site.number);
  if (!hexes.some((h) => h.hasRobber))
    hexes.find((h) => h.numberToken === 12 && (!chart.robberOn || h.type === chart.robberOn)).hasRobber = true;
  for (const e of edges) if (e.land.length === 1 && !e.sea.length && !e.fog) e.frame = true;
  const ports = ['wood','wool','wheat','brick','ore'];
  if (chart.ports.length === 11) ports.push('wool');
  while (ports.length < chart.ports.length) ports.push('generic');
  (chart.portTypes ?? shuffled(stream,ports)).forEach((type,i) => {
    const [r,c,d] = chart.ports[i];
    const e = grid[r][c].sides[d];
    e.port = type;
    for (const v of e.vertexIds) vertices[v].harbor = { type };
  });
}
