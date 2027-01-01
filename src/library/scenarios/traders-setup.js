// CN3081 pp. 3, 11 and CN3082 pp. 1, 4. Hexes are indexed by row from
// the top left. Follow the illustrated inward spiral from the NE corner.
const islandSpiral = [2,1,0,3,7,12,16,17,18,15,11,6,5,4,8,13,14,10,9];
const extendedSpiral = [2,1,0,3,7,12,18,23,27,28,29,26,22,17,11,6,5,4,8,13,19,24,25,21,16,10,9,14,20,15];
const islandDiscs = [5,2,6,3,8,10,9,12,11,4,8,10,9,4,5,6,3,11];

// The extension shows the quantities and the backs, but no key relating
// the two. Require a full set in printed order. Never infer an ordering.
export function readTraderDiscs(input) {
  if (typeof input!=='string' || input.length>150) return null;
  const fields = input.trim().split(/[\s,]+/);
  if (fields.length!==28 || fields.some(n=>!/^([2-689]|1[012])$/.test(n))) return null;
  const discs = fields.map(Number);
  for (const face of [2,3,4,5,6,8,9,10,11,12])
    if (discs.filter(n=>n===face).length!==(face===2 || face===12 ? 2 : 3)) return null;
  return discs;
}

// Follow the outside edges clockwise, starting at the NW side of hex 0.
// Each long piece spans five edges. Keep its piers together when shuffling.
function traderFrame(big,first,edges,vertices,shuffle) {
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
  do {
    frame = shuffle(pieces);
    extra = big ? shuffle(['generic','wool',null,null]) : [];
    // A short piece with a pier cannot share a corner with the next port.
  } while (extra.some((type,i)=>type && frame[slots.indexOf((inserts[i]+2)%rim.length)].length===2));
  frame.forEach(([a,b],i)=>{
    const start = slots[i];
    dock(start+(b ? 0 : 2),a);
    if (b) dock(start+3,b);
  });
  extra.forEach((type,i)=>{ if (type) dock(inserts[i]+1,type); });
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

// Returns only a setup recipe. The game saves the resulting graph, so
// resuming a table never reruns setup or asks for any discs.
export function traderSetup(mode,count,backs) {
  const big = count>4;
  const discs = big ? readTraderDiscs(backs) : islandDiscs.filter(n=>n!==2);
  function deal(stream,random,shuffled,add,hexes,vertices,edges) {
    const shuffle = values=>shuffled(stream,values);
    const {fixed,remaining} = riverTiles(big,n=>random(stream,n));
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
    for (const [key,tile] of Object.entries(fixed)) {
      const h = hexes[key];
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
      if (!big && h.numberToken===12) h.dual = true;
    }
    traderFrame(big,sides[0][4],edges,vertices,shuffle);
    return {hexes,vertices,edges};
  }
  return {traders:mode,needsDiscs:big,ready:!!discs,deal};
}
