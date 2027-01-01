export const scenarios = {
  'twin-isles': {
    name: 'Twin Isles',
    family: 'Seafarers',
    hint: 'Sail to two gold islands. Earn 2 extra points for your first settlement on each.',
    target: 13,
  },
  'far-shores': {
    name: 'Far Shores',
    family: 'Seafarers',
    hint: 'Start on the mainland. Race to four outer islands for 2 extra points on your first settlement on each.',
    target: 14,
    routes: 'coast',
  },
  'new-shores': {
    maxPlayers: 4,
    pending: '5–6 pending verification of the disc order. Existing games can still resume.',
    name: 'New Shores',
    family: 'Seafarers',
    hint: 'Start on the mainland. Your first settlement on each smaller island earns 2 extra points.',
    target: 14,
    routes: 'shores',
  },
  'four-islands': {
    name: 'Four Islands',
    family: 'Seafarers',
    hint: 'Start on one or two home islands. Earn 2 extra points the first time you settle each other island.',
    target: 13,
    routes: 'archipelago',
  },
  'fog-islands': {
    name: 'Fog Islands',
    family: 'Seafarers',
    hint: 'Start on either island. Reach fog with a ship or road to reveal a tile. Find productive land and take a resource right away.',
    target: 12,
    routes: 'fog',
  },
  'through-desert': {
    name: 'Through the Desert',
    family: 'Seafarers',
    hint: 'Start on the mainland. Your first settlement in each region across the desert or on a small island earns 2 extra points.',
    target: 14,
    routes: 'desert',
  },
  'forgotten-tribe': {
    name: 'Forgotten Tribe',
    family: 'Seafarers',
    hint: 'Send ships to marked edges to claim a point, a card or a port. Only numbered land can be settled.',
    target: 13,
    routes: 'tribe',
  },
  'cloth-trade': {
    name: 'Cloth for Catan',
    family: 'Seafarers',
    hint: 'Start with three settlements on the large islands. Sail to a village for cloth now and on its number. Each pair scores a point.',
    target: 14,
    routes: 'cloth',
  },
  'pirate-islands': {
    maxPlayers: 4,
    pending: '5–6 pending verification of the deck. Existing games can still resume.',
    name: 'Pirate Islands',
    family: 'Seafarers',
    hint: 'Recapture your fortress and reach 10 points. Follow your color through the beachhead. Knights arm your ships against the fleet.',
    target: 10,
    routes: 'fleet',
  },
  wonders: {
    name: 'Wonders of Catan',
    family: 'Seafarers',
    hint: 'Build all four levels to win, or reach 10 points while ahead in levels. Claim one wonder when you meet its requirement.',
    target: 10,
    routes: 'wonders',
  },
  'new-world': {
    name: 'New World',
    family: 'Seafarers',
    hint: 'Take turns placing ports. Settle one or two home islands. Your first settlement on each other island earns 1 extra point.',
    target: 12,
    routes: 'world',
  },
  'cities-knights': {
    name: 'Cities & Knights',
    family: 'Cities & Knights',
    hint: 'Start with a settlement and a city. Improve your cities, play progress cards and defend the island against the barbarians.',
    target: 13,
  },
  knights: {
    name: 'Knight Patrol',
    family: 'Cities & Knights',
    hint: 'Custom scenario with mobile knights, a balanced map and its original card names.',
    target: 13,
  },
  watch: {
    name: 'City Watch',
    family: 'Cities & Knights',
    hint: 'Train a garrison, improve cities and fight off raids. Custom rules with stationary knights and six progress effects.',
    target: 13,
  },
  fishing: {
    name: 'Fishing on Catan',
    family: 'Traders & Barbarians',
    traderSetup: true,
    hint: 'Build beside blue fishing grounds or the lake. Spend fish on actions. The old boot means you need 11 points instead of 10.',
    target: 10,
  },
  rivers: {
    name: 'Rivers of Catan',
    family: 'Traders & Barbarians',
    traderSetup: true,
    hint: 'Earn gold on the riverbanks. Build bridges to cross. A sole gold leader gets 1 point. Everyone tied for least loses 2.',
    target: 10,
  },
  'merchant-trains': {
    name: 'Merchant Trains',
    family: 'Traders & Barbarians',
    traderSetup: true,
    hint: 'Build a settlement or city to trigger a wagon vote. Bid wool and wheat. A building between wagons earns an extra point.',
    target: 12,
  },
  'barbarian-attack': {
    name: 'Barbarian Attack',
    family: 'Traders & Barbarians',
    traderSetup: true,
    hint: 'Start with a settlement and a city. New buildings bring raiders. Buy cards to deploy knights. Two prisoners earn one point.',
    target: 12,
  },
  'trade-wagons': {
    name: 'Traders & Barbarians',
    family: 'Traders & Barbarians',
    maxPlayers: 4,
    pending: '5–6 pending verification of the extra development cards. Existing games can still resume.',
    hint: 'Start a wagon at your city. Pick up a load at a plaza and deliver it for gold and a point. Roads save movement but rivals charge tolls.',
    target: 13,
  },
  harbors: {
    name: 'Harbors',
    family: 'Traders & Barbarians',
    traderSetup: true,
    hint: 'Port settlements count 1, port cities 2. Reach 3 first for a 2-point bonus. A higher total takes it.',
    target: 11,
  },
  friendly: {
    name: 'Friendly Robber',
    family: 'Traders & Barbarians',
    traderSetup: true,
    hint: 'The robber avoids players with only 2 visible points. If every move is blocked, use the desert.',
    target: 10,
  },
  'land-ho': {
    name: 'Land Ho!',
    maxPlayers: 4,
    family: 'Explorers & Pirates',
    hint: 'Start with a loaded ship. Sail after trading, then land a settler or upgrade a coastal town for 2 points.',
    target: 8,
    expedition: 'land',
  },
  'pirate-lairs': {
    name: 'Pirate Lairs',
    family: 'Explorers & Pirates',
    hint: 'Bring three crew to a lair to win gold and open the field. Your ships can work with rivals to capture it.',
    target: 12,
    expedition: 'lairs',
  },
  'fish-catan': {
    name: 'Fish for Catan',
    family: 'Explorers & Pirates',
    hint: 'Capture lairs and roll for fish while sailing. Bring each haul to a gold anchor at the Council.',
    target: 15,
    expedition: 'fish',
  },
  'spices-catan': {
    name: 'Spices for Catan',
    family: 'Explorers & Pirates',
    hint: 'Leave crew at a farm to gain its perk and a spice sack. Carry fish and spices to the two gold anchors on the Council island.',
    target: 15,
    expedition: 'spice',
  },
  'explorers-pirates': {
    name: 'Explorers & Pirates',
    family: 'Explorers & Pirates',
    hint: 'Run three missions together. Split your fleet between lairs, fishing and spice farms. Deliver fish and spices at the Council anchors.',
    target: 17,
    expedition: 'full',
  },
  voyage: {
    name: 'Fog Run',
    family: 'Explorers & Pirates',
    hint: 'Sail through fog. Earn 2 extra points for your first settlement on each island and 1 for each shoal delivered home.',
    target: 12,
  },
};
export type Scenario = keyof typeof scenarios;
export const minimumSeats = (id: Scenario) => 'expedition' in scenarios[id] ? 2 : 3;
export function sharedRange(id?: Scenario) {
  const scenario = id && scenarios[id];
  return (id ? minimumSeats(id) : 3) + '–' + (scenario && 'maxPlayers' in scenario ? scenario.maxPlayers : 6);
}
export const isScenario = (key: unknown): key is Scenario =>
  typeof key === 'string' && Object.hasOwn(scenarios, key);

// Estimated time for a typical table, never a timer or a turn limit.
type Guide = { edition: string; time: string; hook: string; detail: string };
export const guides: Record<Scenario | 'classic', Guide> = {
  classic: {
    edition: 'Base game', time: '60–90',
    hook: 'Trade for the resources you lack. Race for a port or upgrade a productive settlement first.',
    detail: 'Score with settlements, cities and development cards. Longest road and largest army each add 2 points. The usual target is 10.',
  },
  'twin-isles': {
    edition: 'Custom scenario', time: '75–120',
    hook: 'Link roads and ships at your settlements. Race to claim both islands before the pirate closes your route.',
    detail: 'Move an older ship from an open end once per turn. Ships count toward longest route. Gold gives a resource of your choice. Each island adds 2 points when you first settle there.',
  },
  'far-shores': {
    edition: '2025 rules · Custom map', time: '75–120',
    hook: 'Build from one mainland toward four islands. Keep a ship free to pivot if the pirate blocks a crossing.',
    detail: 'The first settlement you build on each new island earns 2 extra points. Gold yields a resource of your choice. At 5–6 seats a second player acts after each roller and can trade only with the bank.',
  },
  'new-shores': {
    edition: '2025 · Scenario 1', time: '75–120',
    hook: 'Sail from the mainland to reach gold. A short crossing can earn you 2 extra points before a rival blocks the way.',
    detail: 'Choose a fixed or variable board for 3–4 players. Your first settlement on each small island earns the bonus. Gold lets you choose a resource. The 5–6 player disc order is unconfirmed.',
  },
  'four-islands': {
    edition: '2025 · Scenario 2', time: '75–120',
    hook: 'Spread your starts across two islands for more routes, or stay on one to leave an extra island worth 2 bonus points.',
    detail: 'Your starting islands are home. Your first settlement on each other island earns the bonus, even if another player lives there. Choose fixed or variable terrain for 3–4. At 5–6 seats play Six Islands with fixed terrain and paired turns.',
  },
  'fog-islands': {
    edition: '2025 · Scenario 3', time: '75–120',
    hook: 'Follow the fog for free resources. A new coast can open a road inland or leave your ships with open water.',
    detail: 'Each discovery draws a hidden tile. Productive land gets a number. Gold offers a resource choice. Score through normal building, routes and cards, with no island bonus. At 5–6 seats explore 18 hidden tiles with paired turns.',
  },
  'through-desert': {
    edition: '2025 · Scenario 4', time: '75–120',
    hook: 'Cross the desert by road or sail around it. Pick a route to gold before a rival claims the best spot.',
    detail: 'Each player earns 2 extra points once per new region. Roads can cross between deserts. A settlement on desert alone earns no bonus. At 5–6 seats a wider desert separates two bonus regions from home, with paired turns.',
  },
  'forgotten-tribe': {
    edition: '2025 · Scenario 5', time: '75–120',
    hook: 'Race for a hidden card or bring a port home for better trades. Move an open ship to collect another reward.',
    detail: 'At 3–4 seats, the mainland can vary. Ships claim each marked edge once. New cards wait a turn, but hidden points count immediately. Place ports beside your coastal settlements with a gap between ports. Five or six seats use paired turns.',
  },
  'cloth-trade': {
    edition: '2025 · Scenario 6', time: '90–120',
    hook: 'Connect to villages to earn cloth and unlock the pirate. Each village has just five cloth to give.',
    detail: 'Only your third start pays resources. Cloth pairs score instead of Longest Route. At five empty villages, finish the turn and compare points, then cloth. Choose fixed or variable terrain. At 5–6 seats use the fixed board with twelve villages and paired turns.',
  },
  'pirate-islands': {
    edition: '2025 · Scenario 7', time: '90–120',
    hook: 'Win three battles at your fortress and reach 10 points. Build warships before the fleet reaches your coast.',
    detail: 'Launch from a coastal building. Take a shortest route through your beachhead to your fortress. The lower die moves the fleet before production. No route or army awards. The 5–6 player deck is unconfirmed.',
  },
  wonders: {
    edition: '2025 · Scenario 8', time: '75–120',
    hook: 'Finish a wonder to win outright, or get 10 points with a clear lead in wonder levels. Claim a site before a rival does.',
    detail: 'Five wonders compete for space. Each level costs five resources. Settle small islands for 1 extra point each. The robber stays in play without a pirate. Choose fixed or variable terrain at 3–4 seats. Five or six players add two wonders and use paired turns.',
  },
  'new-world': {
    edition: '2025 · Scenario 9', time: '75–120',
    hook: 'Shape the trade routes before anyone settles. Place a port where you hope to land or where a rival can’t reach it.',
    detail: 'Shuffle the map, then adjust the islands by agreement. Leave a gap of one edge between ports. Each island beyond your starting homes offers 1 extra point. At 5–6 seats the larger map adds gold and deserts, with paired turns.',
  },
  'cities-knights': {
    edition: '2025', time: '90–120',
    hook: 'Will you use the grain to activate your knights or save it for another city?',
    detail: 'Build a settlement first, then a city in reverse order. A city produces commodities for science, trade and politics. A lone top defender earns a point. Tied leaders choose progress decks. Use the variable board for 3–4 players or the fixed board for 5–6. Five or six players use paired turns.',
  },
  knights: {
    edition: 'Custom scenario', time: '90–120',
    hook: 'March along your roads to cut a rival’s route, or leave your knight ready for the next raid.',
    detail: 'Activate with grain. Next turn, move or displace a weaker knight. Score with cities, metropolises and defense. Three tracks of 18 progress cards let you change production, claim the merchant or recruit a rival’s knight. Paired turns for 5–6.',
  },
  watch: {
    edition: 'Custom scenario', time: '90–120',
    hook: 'Spend commodities on city improvements or train knights to protect your cities from the next raid.',
    detail: 'Start with a city and a settlement. Stationary knights defend together. Lead a successful defense for 1 point or claim a metropolis for 2. Three tracks unlock six progress effects.',
  },
  fishing: {
    edition: '2025 · Scenario 1 · Variable setup', time: '60–90',
    hook: 'Save a catch for a free road or card, or spend it now to get the robber out of your way.',
    detail: 'Keep up to seven fish tokens. Pay for one action at a time. A city draws twice. Pass the old boot to a player with at least your visible points. Its owner needs 11 points. With 5–6 players, enter the 28 printed extension discs for a board with two lakes and eight grounds.',
  },
  rivers: {
    edition: '2025 · Scenario 2 · Variable setup', time: '60–90',
    hook: 'Spend gold to finish a build, or keep it to protect your lead. Bridges pay three gold and count toward Longest Route.',
    detail: 'Two rivers cross the island. One hex pays on both 2 and 12. With 5–6 players, enter the 28 printed extension discs for three rivers and separate numbers. Buy up to two resources per turn for two gold each.',
  },
  'merchant-trains': {
    edition: '2025 · Scenario 3 · Variable setup', time: '75–120',
    hook: 'Steer a wagon toward your town or double a road’s length. Pool votes with a neighbor to win a close bid.',
    detail: 'One vote round follows a turn with new buildings. Each wheat or wool buys one vote. All bids are spent. Start three trains from the center. With 5–6 players, enter the 28 printed extension discs and start from two watering holes. Each partner can trigger a vote.',
  },
  'barbarian-attack': {
    edition: '2025 · Scenario 4 · Variable setup', time: '90–120',
    hook: 'Hold the coast with a rival, then compete for prisoners. Save wheat to move a knight two extra edges.',
    detail: 'Shuffle coastal and inland terrain separately. The castles, deserts and numbers stay in place. Three raiders shut down a tile. Outnumber them at turn end to free it. With 5–6 players, rolls of 5 and 9 each threaten two tiles.',
  },
  'trade-wagons': {
    edition: '2025 · Scenario 5 · 5–6 pending', time: '90–120',
    hook: 'Build a toll road into the castle, or upgrade your wagon to earn more on every delivery.',
    detail: 'Move after building. Your wagon has 4–7 movement points. Spend one wheat for two more once per turn. Level 5 adds a point. ' + scenarios['trade-wagons'].pending,
  },
  harbors: {
    edition: '2025 · Variant · Variable setup', time: '60–90',
    hook: 'Compete for the coast. A port city can swing the lead and give you better trades.',
    detail: 'A settlement on a port counts once and a city counts twice. Reach three first for 2 points. A rival must pass your total to take the bonus. With 5–6 players, enter all 28 printed extension discs and use paired turns.',
  },
  friendly: {
    edition: '2025 · Variant · Variable setup', time: '60–90',
    hook: 'Enjoy a gentler opening. Time your third point to make the most of your protection from the robber.',
    detail: 'Players with up to 2 visible points keep the robber away from their buildings. When every move is blocked, use a desert. With 5–6 players, enter all 28 printed extension discs and use paired turns.',
  },
  'land-ho': {
    edition: '2025 · Scenario 1', time: '45–75',
    hook: 'Race into the fog or save wool for a harbor. Landing a settler costs the ship, too.',
    detail: 'Fixed opening. With two players, both unused colors block building sites and roads. Trade and build first, then sail up to three ships. Discovery stops a ship and pays a resource or gold. Harbors score 2 points each. No robber, pirate or route award.',
  },
  'pirate-lairs': {
    edition: '2025 · Printed tokens', time: '60–90',
    hook: 'Needs the printed lair numbers. Land crew with rivals and compete for the extra step in each battle.',
    detail: 'Start with the printed island or shuffle the terrain. The host enters six lair numbers, or eight for the larger shuffled board. Capture a field for gold. On a seven, take the pirate and make passing ships pay tribute.',
  },
  'fish-catan': {
    edition: '2025 · Printed tokens', time: '90–120',
    hook: 'Needs the printed lair numbers. Send an empty ship for fish or fill it with crew for a raid.',
    detail: 'Roll once while sailing to stock an open shoal. A haul fills the ship. Deliver at the Council to advance. Pirate lairs score separately. The host enters six lair numbers, or eight for 5–6.',
  },
  'spices-catan': {
    edition: '2025 · Scenario 4', time: '90–120',
    hook: 'Choose a faster fleet, extra gold or better odds against pirates. Bring spices and fish back to the Council.',
    detail: 'With two players, place two neutral harbors and settlements during setup. Use one crew per farm. Its perk lasts all game, and each farm offers you one sack. Track fish and spices separately. Get a point for leading each mission. Ties favor the first to get there. Five and six players use paired turns.',
  },
  'explorers-pirates': {
    edition: '2025 · Printed tokens', time: '120–150',
    hook: 'Needs the printed lair numbers. Race for the lead on three tracks while protecting your supply ships.',
    detail: 'Fish, spice and pirate missions each give their own lead bonus. A harbor can hold two crew, two sacks, one of each, a settler or a fish haul. The host enters six lair numbers, or eight for 5–6. Larger groups use paired turns.',
  },
  voyage: {
    edition: 'Custom scenario', time: '90–120',
    hook: 'Explore fog with a settler aboard. Found an outpost, then use the empty ship to bring fish home.',
    detail: 'Sail up to four edges per ship each turn. Fog stops the ship. Earn 2 extra points for your first outpost on each island and 1 for each shoal delivered. Only roads count for longest route.',
  },
};
