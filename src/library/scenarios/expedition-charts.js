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
