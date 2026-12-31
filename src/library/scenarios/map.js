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

export function scenarioMap(count, seed, ocean = true, voyage = false, routes) {
  const stream = { seed };
  const big = count > 4;
  const { rows, numbers, terrain } = big ? largeCoast : smallCoast;
  const [f, p, w] = shuffled(stream, ['forest', 'pasture', 'field']);
  const [m, b] = shuffled(stream, ['mountain', 'hill']);
  const types = { f, p, w, m, b, d: 'desert', g: 'gold' };
  const across = draw(stream, 2) ? -1 : 1;
  const down = draw(stream, 2) ? -1 : 1;
  const invert = draw(stream, 2);
  const hexes = [], vertices = [], edges = [];
  const corners = new Map(), links = new Map();
  const add = (x, y, island, code, number) => {
    const id = hexes.length, r = down * y;
    const q = (across * x + Number(big) - r) / 2;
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
    ring.forEach((a, i) => {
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
      links.get(key)[island === null ? 'sea' : 'land'].push(id);
    });
  };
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
