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
