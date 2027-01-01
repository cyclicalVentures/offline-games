import{back as e,i as t,n,r,readName as i,setupName as a,t as o}from"./library-7YMsaL3R.js";import{B as s,Ct as c,R as l,St as u,Zt as d,gt as ee,i as f,n as te,t as ne,wt as p,x as re,xt as m,z as h}from"./index-BVJypG-M.js";import{t as g}from"./game-wqHfUFQC.js";import{t as _}from"./awake-9J9OkqxL.js";import{t as v}from"./state-hash-DCtju4i2.js";import{l as ie,o as y}from"./visuals-BIJd8ZQF.js";var b={"twin-isles":{name:`Twin Isles`,family:`Seafarers`,hint:`Sail to two gold islands. Earn 2 extra points for your first settlement on each.`,target:13},"far-shores":{name:`Far Shores`,family:`Seafarers`,hint:`Start on the mainland. Race to four outer islands for 2 extra points on your first settlement on each.`,target:14,routes:`coast`},"new-shores":{maxPlayers:4,pending:`5–6 pending verification of the disc order. Existing games can still resume.`,name:`New Shores`,family:`Seafarers`,hint:`Start on the mainland. Your first settlement on each smaller island earns 2 extra points.`,target:14,routes:`shores`},"four-islands":{name:`Four Islands`,family:`Seafarers`,hint:`Start on one or two home islands. Earn 2 extra points the first time you settle each other island.`,target:13,routes:`archipelago`},"fog-islands":{name:`Fog Islands`,family:`Seafarers`,hint:`Start on either island. Reach fog with a ship or road to reveal a tile. Find productive land and take a resource right away.`,target:12,routes:`fog`},"through-desert":{name:`Through the Desert`,family:`Seafarers`,hint:`Start on the mainland. Your first settlement in each region across the desert or on a small island earns 2 extra points.`,target:14,routes:`desert`},"forgotten-tribe":{name:`Forgotten Tribe`,family:`Seafarers`,hint:`Send ships to marked edges to claim a point, a card or a port. Only numbered land can be settled.`,target:13,routes:`tribe`},"cloth-trade":{name:`Cloth for Catan`,family:`Seafarers`,hint:`Start with three settlements on the large islands. Sail to a village for cloth now and on its number. Each pair scores a point.`,target:14,routes:`cloth`},"pirate-islands":{maxPlayers:4,pending:`5–6 pending verification of the deck. Existing games can still resume.`,name:`Pirate Islands`,family:`Seafarers`,hint:`Recapture your fortress and reach 10 points. Follow your color through the beachhead. Knights arm your ships against the fleet.`,target:10,routes:`fleet`},wonders:{name:`Wonders of Catan`,family:`Seafarers`,hint:`Build all four levels to win, or reach 10 points while ahead in levels. Claim one wonder when you meet its requirement.`,target:10,routes:`wonders`},"new-world":{name:`New World`,family:`Seafarers`,hint:`Take turns placing ports. Settle one or two home islands. Your first settlement on each other island earns 1 extra point.`,target:12,routes:`world`},"cities-knights":{name:`Cities & Knights`,family:`Cities & Knights`,hint:`Start with a settlement and a city. Improve your cities, play progress cards and defend the island against the barbarians.`,target:13},knights:{name:`Knight Patrol`,family:`Cities & Knights`,hint:`Custom scenario with mobile knights, a balanced map and its original card names.`,target:13},watch:{name:`City Watch`,family:`Cities & Knights`,hint:`Train a garrison, improve cities and fight off raids. Custom rules with stationary knights and six progress effects.`,target:13},fishing:{name:`Fishing on Catan`,family:`Traders & Barbarians`,traderSetup:!0,hint:`Build beside blue fishing grounds or the lake. Spend fish on actions. The old boot means you need 11 points instead of 10.`,target:10},rivers:{name:`Rivers of Catan`,family:`Traders & Barbarians`,traderSetup:!0,hint:`Earn gold on the riverbanks. Build bridges to cross. A sole gold leader gets 1 point. Everyone tied for least loses 2.`,target:10},"merchant-trains":{name:`Merchant Trains`,family:`Traders & Barbarians`,traderSetup:!0,hint:`Build a settlement or city to trigger a wagon vote. Bid wool and wheat. A building between wagons earns an extra point.`,target:12},"barbarian-attack":{name:`Barbarian Attack`,family:`Traders & Barbarians`,traderSetup:!0,hint:`Start with a settlement and a city. New buildings bring raiders. Buy cards to deploy knights. Two prisoners earn one point.`,target:12},"trade-wagons":{name:`Traders & Barbarians`,family:`Traders & Barbarians`,maxPlayers:4,pending:`5–6 pending verification of the extra development cards. Existing games can still resume.`,hint:`Start a wagon at your city. Pick up a load at a plaza and deliver it for gold and a point. Roads save movement but rivals charge tolls.`,target:13},harbors:{name:`Harbors`,family:`Traders & Barbarians`,traderSetup:!0,hint:`Port settlements count 1, port cities 2. Reach 3 first for a 2-point bonus. A higher total takes it.`,target:11},friendly:{name:`Friendly Robber`,family:`Traders & Barbarians`,traderSetup:!0,hint:`The robber avoids players with only 2 visible points. If every move is blocked, use the desert.`,target:10},"land-ho":{name:`Land Ho!`,maxPlayers:4,family:`Explorers & Pirates`,hint:`Start with a loaded ship. Sail after trading, then land a settler or upgrade a coastal town for 2 points.`,target:8,expedition:`land`},"pirate-lairs":{name:`Pirate Lairs`,family:`Explorers & Pirates`,hint:`Bring three crew to a lair to win gold and open the field. Your ships can work with rivals to capture it.`,target:12,expedition:`lairs`},"fish-catan":{name:`Fish for Catan`,family:`Explorers & Pirates`,hint:`Capture lairs and roll for fish while sailing. Bring each haul to a gold anchor at the Council.`,target:15,expedition:`fish`},"spices-catan":{name:`Spices for Catan`,family:`Explorers & Pirates`,hint:`Leave crew at a farm to gain its perk and a spice sack. Carry fish and spices to the two gold anchors on the Council island.`,target:15,expedition:`spice`},"explorers-pirates":{name:`Explorers & Pirates`,family:`Explorers & Pirates`,hint:`Run three missions together. Split your fleet between lairs, fishing and spice farms. Deliver fish and spices at the Council anchors.`,target:17,expedition:`full`},voyage:{name:`Fog Run`,family:`Explorers & Pirates`,hint:`Sail through fog. Earn 2 extra points for your first settlement on each island and 1 for each shoal delivered home.`,target:12}},x=e=>`expedition`in b[e]?2:3;function S(e){let t=e&&b[e];return(e?x(e):3)+`–`+(t&&`maxPlayers`in t?t.maxPlayers:6)}var C=e=>typeof e==`string`&&Object.hasOwn(b,e),w={classic:{edition:`Base game`,time:`60–90`,hook:`Trade for the resources you lack. Race for a port or upgrade a productive settlement first.`,detail:`Score with settlements, cities and development cards. Longest road and largest army each add 2 points. The usual target is 10.`},"twin-isles":{edition:`Custom scenario`,time:`75–120`,hook:`Link roads and ships at your settlements. Race to claim both islands before the pirate closes your route.`,detail:`Move an older ship from an open end once per turn. Ships count toward longest route. Gold gives a resource of your choice. Each island adds 2 points when you first settle there.`},"far-shores":{edition:`2025 rules · Custom map`,time:`75–120`,hook:`Build from one mainland toward four islands. Keep a ship free to pivot if the pirate blocks a crossing.`,detail:`The first settlement you build on each new island earns 2 extra points. Gold yields a resource of your choice. At 5–6 seats a second player acts after each roller and can trade only with the bank.`},"new-shores":{edition:`2025 · Scenario 1`,time:`75–120`,hook:`Sail from the mainland to reach gold. A short crossing can earn you 2 extra points before a rival blocks the way.`,detail:`Choose a fixed or variable board for 3–4 players. Your first settlement on each small island earns the bonus. Gold lets you choose a resource. The 5–6 player disc order is unconfirmed.`},"four-islands":{edition:`2025 · Scenario 2`,time:`75–120`,hook:`Spread your starts across two islands for more routes, or stay on one to leave an extra island worth 2 bonus points.`,detail:`Your starting islands are home. Your first settlement on each other island earns the bonus, even if another player lives there. Choose fixed or variable terrain for 3–4. At 5–6 seats play Six Islands with fixed terrain and paired turns.`},"fog-islands":{edition:`2025 · Scenario 3`,time:`75–120`,hook:`Follow the fog for free resources. A new coast can open a road inland or leave your ships with open water.`,detail:`Each discovery draws a hidden tile. Productive land gets a number. Gold offers a resource choice. Score through normal building, routes and cards, with no island bonus. At 5–6 seats explore 18 hidden tiles with paired turns.`},"through-desert":{edition:`2025 · Scenario 4`,time:`75–120`,hook:`Cross the desert by road or sail around it. Pick a route to gold before a rival claims the best spot.`,detail:`Each player earns 2 extra points once per new region. Roads can cross between deserts. A settlement on desert alone earns no bonus. At 5–6 seats a wider desert separates two bonus regions from home, with paired turns.`},"forgotten-tribe":{edition:`2025 · Scenario 5`,time:`75–120`,hook:`Race for a hidden card or bring a port home for better trades. Move an open ship to collect another reward.`,detail:`At 3–4 seats, the mainland can vary. Ships claim each marked edge once. New cards wait a turn, but hidden points count immediately. Place ports beside your coastal settlements with a gap between ports. Five or six seats use paired turns.`},"cloth-trade":{edition:`2025 · Scenario 6`,time:`90–120`,hook:`Connect to villages to earn cloth and unlock the pirate. Each village has just five cloth to give.`,detail:`Only your third start pays resources. Cloth pairs score instead of Longest Route. At five empty villages, finish the turn and compare points, then cloth. Choose fixed or variable terrain. At 5–6 seats use the fixed board with twelve villages and paired turns.`},"pirate-islands":{edition:`2025 · Scenario 7`,time:`90–120`,hook:`Win three battles at your fortress and reach 10 points. Build warships before the fleet reaches your coast.`,detail:`Launch from a coastal building. Take a shortest route through your beachhead to your fortress. The lower die moves the fleet before production. No route or army awards. The 5–6 player deck is unconfirmed.`},wonders:{edition:`2025 · Scenario 8`,time:`75–120`,hook:`Finish a wonder to win outright, or get 10 points with a clear lead in wonder levels. Claim a site before a rival does.`,detail:`Five wonders compete for space. Each level costs five resources. Settle small islands for 1 extra point each. The robber stays in play without a pirate. Choose fixed or variable terrain at 3–4 seats. Five or six players add two wonders and use paired turns.`},"new-world":{edition:`2025 · Scenario 9`,time:`75–120`,hook:`Shape the trade routes before anyone settles. Place a port where you hope to land or where a rival can’t reach it.`,detail:`Shuffle the map, then adjust the islands by agreement. Leave a gap of one edge between ports. Each island beyond your starting homes offers 1 extra point. At 5–6 seats the larger map adds gold and deserts, with paired turns.`},"cities-knights":{edition:`2025`,time:`90–120`,hook:`Will you use the grain to activate your knights or save it for another city?`,detail:`Build a settlement first, then a city in reverse order. A city produces commodities for science, trade and politics. A lone top defender earns a point. Tied leaders choose progress decks. Use the variable board for 3–4 players or the fixed board for 5–6. Five or six players use paired turns.`},knights:{edition:`Custom scenario`,time:`90–120`,hook:`March along your roads to cut a rival’s route, or leave your knight ready for the next raid.`,detail:`Activate with grain. Next turn, move or displace a weaker knight. Score with cities, metropolises and defense. Three tracks of 18 progress cards let you change production, claim the merchant or recruit a rival’s knight. Paired turns for 5–6.`},watch:{edition:`Custom scenario`,time:`90–120`,hook:`Spend commodities on city improvements or train knights to protect your cities from the next raid.`,detail:`Start with a city and a settlement. Stationary knights defend together. Lead a successful defense for 1 point or claim a metropolis for 2. Three tracks unlock six progress effects.`},fishing:{edition:`2025 · Scenario 1 · Variable setup`,time:`60–90`,hook:`Save a catch for a free road or card, or spend it now to get the robber out of your way.`,detail:`Keep up to seven fish tokens. Pay for one action at a time. A city draws twice. Pass the old boot to a player with at least your visible points. Its owner needs 11 points. With 5–6 players, enter the 28 printed extension discs for a board with two lakes and eight grounds.`},rivers:{edition:`2025 · Scenario 2 · Variable setup`,time:`60–90`,hook:`Spend gold to finish a build, or keep it to protect your lead. Bridges pay three gold and count toward Longest Route.`,detail:`Two rivers cross the island. One hex pays on both 2 and 12. With 5–6 players, enter the 28 printed extension discs for three rivers and separate numbers. Buy up to two resources per turn for two gold each.`},"merchant-trains":{edition:`2025 · Scenario 3 · Variable setup`,time:`75–120`,hook:`Steer a wagon toward your town or double a road’s length. Pool votes with a neighbor to win a close bid.`,detail:`One vote round follows a turn with new buildings. Each wheat or wool buys one vote. All bids are spent. Start three trains from the center. With 5–6 players, enter the 28 printed extension discs and start from two watering holes. Each partner can trigger a vote.`},"barbarian-attack":{edition:`2025 · Scenario 4 · Variable setup`,time:`90–120`,hook:`Hold the coast with a rival, then compete for prisoners. Save wheat to move a knight two extra edges.`,detail:`Shuffle coastal and inland terrain separately. The castles, deserts and numbers stay in place. Three raiders shut down a tile. Outnumber them at turn end to free it. With 5–6 players, rolls of 5 and 9 each threaten two tiles.`},"trade-wagons":{edition:`2025 · Scenario 5 · 5–6 pending`,time:`90–120`,hook:`Build a toll road into the castle, or upgrade your wagon to earn more on every delivery.`,detail:`Move after building. Your wagon has 4–7 movement points. Spend one wheat for two more once per turn. Level 5 adds a point. `+b[`trade-wagons`].pending},harbors:{edition:`2025 · Variant · Variable setup`,time:`60–90`,hook:`Compete for the coast. A port city can swing the lead and give you better trades.`,detail:`A settlement on a port counts once and a city counts twice. Reach three first for 2 points. A rival must pass your total to take the bonus. With 5–6 players, enter all 28 printed extension discs and use paired turns.`},friendly:{edition:`2025 · Variant · Variable setup`,time:`60–90`,hook:`Enjoy a gentler opening. Time your third point to make the most of your protection from the robber.`,detail:`Players with up to 2 visible points keep the robber away from their buildings. When every move is blocked, use a desert. With 5–6 players, enter all 28 printed extension discs and use paired turns.`},"land-ho":{edition:`2025 · Scenario 1`,time:`45–75`,hook:`Race into the fog or save wool for a harbor. Landing a settler costs the ship, too.`,detail:`Fixed opening. With two players, both unused colors block building sites and roads. Trade and build first, then sail up to three ships. Discovery stops a ship and pays a resource or gold. Harbors score 2 points each. No robber, pirate or route award.`},"pirate-lairs":{edition:`2025 · Printed tokens`,time:`60–90`,hook:`Needs the printed lair numbers. Land crew with rivals and compete for the extra step in each battle.`,detail:`Start with the printed island or shuffle the terrain. The host enters six lair numbers, or eight for the larger shuffled board. Capture a field for gold. On a seven, take the pirate and make passing ships pay tribute.`},"fish-catan":{edition:`2025 · Printed tokens`,time:`90–120`,hook:`Needs the printed lair numbers. Send an empty ship for fish or fill it with crew for a raid.`,detail:`Roll once while sailing to stock an open shoal. A haul fills the ship. Deliver at the Council to advance. Pirate lairs score separately. The host enters six lair numbers, or eight for 5–6.`},"spices-catan":{edition:`2025 · Scenario 4`,time:`90–120`,hook:`Choose a faster fleet, extra gold or better odds against pirates. Bring spices and fish back to the Council.`,detail:`With two players, place two neutral harbors and settlements during setup. Use one crew per farm. Its perk lasts all game, and each farm offers you one sack. Track fish and spices separately. Get a point for leading each mission. Ties favor the first to get there. Five and six players use paired turns.`},"explorers-pirates":{edition:`2025 · Printed tokens`,time:`120–150`,hook:`Needs the printed lair numbers. Race for the lead on three tracks while protecting your supply ships.`,detail:`Fish, spice and pirate missions each give their own lead bonus. A harbor can hold two crew, two sacks, one of each, a settler or a fish haul. The host enters six lair numbers, or eight for 5–6. Larger groups use paired turns.`},voyage:{edition:`Custom scenario`,time:`90–120`,hook:`Explore fog with a settler aboard. Found an outpost, then use the empty ship to bring fish home.`,detail:`Sail up to four edges per ship each turn. Fog stops the ship. Earn 2 extra points for your first outpost on each island and 1 for each shoal delivered. Only roads count for longest route.`}},T=`5817bf5d51ca5ed17226e9e7ef1fabd47ba9fb01d1e27e0e178d976ab0a1ee88`,E=`offline-games.catan.v1.`,D=e=>/^catan-web-bc-[A-Z0-9]{6}$/.test(e),O=e=>typeof e==`string`&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(e),k=e=>typeof e==`string`&&e.startsWith(`c_`)&&O(e.slice(2));function A(e,t,n){return{id:e===`guest`?``:crypto.randomUUID(),role:e,name:t,client:`c_`+crypto.randomUUID(),owner:n,title:``,channel:``,bindings:{},revision:0,saved:0,version:``,package:T}}function j(e){return e.gameState?.players??e.onlineLobby?.players??[]}function M(e,t){let n=Object.keys(e.bindings),r=Object.values(e.bindings);if(e.role===`local`)return;let i=t.filter(t=>!t.isBot&&t.isHost===(e.role===`guest`));if(!/^[a-f0-9]{64}$/.test(e.owner)||new Set(r).size!==r.length||r.includes(e.owner)||n.some(t=>!k(t)||t===e.client)||r.some(e=>!/^[a-f0-9]{64}$/.test(e))||(t.length?i.length!==n.length||i.some(t=>!e.bindings[t.id]):e.role!==`guest`||n.length!==1||!D(e.channel)||e.revision!==0))throw Error(`This saved seat does not match the paired phones.`)}function N(e,t){let n=t.gameState,r=t.onlineLobby,i=j(t);M(e,i);let a=i.map(e=>e.id);if(n&&n.scenario!==e.scenario||r&&r.settings?.scenario!==e.scenario||e.scenario&&(!C(e.scenario)||n&&(a.length<x(e.scenario)||a.length>(e.scenario===`land-ho`?4:6)||i.some(e=>e.isBot)||`private`in n!=(e.role!==`guest`))))throw Error(`This board does not match the saved scenario.`);if(!Array.isArray(i)||i.length<1||i.length>8||new Set(a).size!==a.length||i.some(e=>typeof e.id!=`string`||typeof e.name!=`string`)||!a.includes(t.localPlayerId)||!Array.isArray(t.devCardDeckOrder)||!Array.isArray(t.chatMessages)||(e.role===`local`?!n||t.onlineRole!==null||![`hotseat`,`solo`].includes(t.gameMode):!r||t.onlineRole!==e.role||t.gameMode!==`online`||e.client!==t.localPlayerId||!D(e.channel)||r.roomCode!==e.channel.slice(-6)||r.players.length!==a.length||r.players.some((e,t)=>e.id!==a[t])||i.filter(e=>e.isHost).length!==1||i.find(t=>t.id===e.client)?.isHost!==(e.role===`host`)||i.some(e=>!e.isBot&&!k(e.id)))||n&&(n.roomCode!==(e.role===`local`?`LOCAL`:r.roomCode)||!a.includes(n.currentPlayerId)||typeof n.phase!=`string`||typeof n.status!=`string`||!Array.isArray(n.hexes)||!n.hexes.length||!n.vertices||!n.edges||!Array.isArray(n.log)||!Array.isArray(n.turnOrder)||n.turnOrder.length!==a.length||!a.every(e=>n.turnOrder.includes(e))||t.devCardDeckOrder.length!==(e.role===`guest`?0:n.devCardDeckCount)))throw Error(`The saved board, deck or player seat is inconsistent.`);if(e.state?.gameState&&(!n||e.state.gameState.players.some((e,t)=>e.id!==a[t])||e.state.gameState.players.length!==a.length))throw Error(`The saved game cannot be replaced with a different roster.`)}function P(e,t){if(!k(t.client)||t.client===e.client)throw Error(`Invalid player identity.`);if(e.role===`guest`){if(!O(t.match)||e.id&&t.match!==e.id)throw Error(`Wrong game. Open the matching save on both phones.`);if(e.id&&e.bindings[t.client]!==t.id)throw Error(`This is not the saved host phone.`);if(t.revision<e.revision)throw Error(`The host has an older save. Check the game on both phones.`)}else{if(t.match&&t.match!==e.id)throw Error(`Wrong game. Open the matching save on both phones.`);if(t.revision>e.revision)throw Error(`This guest has a newer save. Check the host game.`);if(e.bindings[t.client]&&e.bindings[t.client]!==t.id)throw Error(`That seat belongs to another phone.`);if(Object.entries(e.bindings).some(([e,n])=>n===t.id&&e!==t.client))throw Error(`This phone already has a seat. Choose its saved game.`);if(e.state?.gameState&&(!t.match||e.bindings[t.client]!==t.id||!j(e.state).some(e=>e.id===t.client&&!e.isHost&&!e.isBot)))throw Error(`This game has started. Choose your saved seat.`)}}function F(e){return JSON.stringify(e.gameState?[e.gameState,e.devCardDeckOrder]:e.onlineLobby,(e,t)=>e===`isConnected`?void 0:t)}function I(e){let t=e.pendingAction;if(t!==void 0&&(e.role!==`guest`||!e.state?.gameState||!O(t?.id)||!Number.isSafeInteger(t.base)||t.base<1||t.base>e.revision||typeof t.action?.type!=`string`))throw Error(`Invalid pending move.`);if(e.receipts!==void 0&&(e.role!==`host`||!e.state?.gameState||!e.receipts||typeof e.receipts!=`object`||Array.isArray(e.receipts)||Object.entries(e.receipts).some(([t,n])=>!k(t)||!e.bindings[t]||!O(n?.id)||!Number.isSafeInteger(n.base)||n.base<1||n.base>=e.revision)))throw Error(`Invalid saved move receipt.`)}function L(e,t){if(e.role!==`host`||!e.state?.gameState||!k(t.client)||!e.bindings[t.client]||!O(t.id)||!Number.isSafeInteger(t.base)||t.base<1)throw Error(`Invalid move request.`);let n=e.receipts?.[t.client];return n?.id===t.id?n.base===t.base?`repeat`:`stale`:t.base===e.revision?`apply`:`stale`}function R(e,t,n=localStorage){if(e.pendingAction)throw Error(`Still waiting for the host to confirm your move.`);H(e,e.state,e.revision,n,{pendingAction:{id:crypto.randomUUID(),base:e.revision,action:t}})}function ae(e,t,n,r=localStorage){let i=function(e,t){return e.state&&F(t)===F(e.state)?e.revision:e.revision+1}(e,t);if(!n)return H(e,t,i,r);if(L(e,n)!==`apply`||i!==n.base+1)throw Error(`Unexpected board for this move.`);H(e,t,i,r,{receipts:{...e.receipts,[n.client]:{id:n.id,base:n.base}}})}function oe(e,t,n,r,i=localStorage){H(e,t,n,i,e.pendingAction&&e.pendingAction.id===r&&n>e.pendingAction.base?{pendingAction:void 0}:{})}var z=e=>v(new TextEncoder().encode(e));function B(e,t=localStorage){let n=O(e)&&t.getItem(E+e);if(!n)throw Error(`This game is no longer saved here.`);let{table:i,check:a}=JSON.parse(n);if(!i||i.scenario!==void 0&&!C(i.scenario)||!i.state&&i.role!==`guest`||i.id!==e||![`local`,`host`,`guest`].includes(i.role)||!O(i.version)||!Number.isSafeInteger(i.revision)||i.revision<+!!i.state||typeof i.title!=`string`||typeof i.name!=`string`||!k(i.client)||typeof i.owner!=`string`||typeof i.bindings!=`object`||!i.bindings||Object.entries(i.bindings).some(([e,t])=>!k(e)||typeof t!=`string`||!/^[a-f0-9]{64}$/.test(t))||z(JSON.stringify(i))!==a)throw Error(`This saved game is damaged.`);if(i.package!==`5817bf5d51ca5ed17226e9e7ef1fabd47ba9fb01d1e27e0e178d976ab0a1ee88`||r.files[0].sha256!==`5817bf5d51ca5ed17226e9e7ef1fabd47ba9fb01d1e27e0e178d976ab0a1ee88`)throw Error(`This save needs a compatible Catan release.`);return i.state?N(i,i.state):M(i,[]),I(i),i}function V(e=localStorage){return Object.keys(e).filter(e=>e.startsWith(E)).map(t=>{let n=t.slice(23);try{return{id:n,table:B(n,e)}}catch{return{id:n,table:void 0}}}).sort((e,t)=>(t.table?.saved??0)-(e.table?.saved??0))}function se(e,t=localStorage){O(e)&&t.removeItem(E+e)}function H(e,t,n,r=localStorage,i={}){if(t)N(e,t);else{if(e.role!==`guest`||e.state||n!==0)throw Error(`Missing game state.`);M(e,[])}if(e.role===`guest`&&e.state?.gameState&&t&&n===e.revision&&F(t)!==F(e.state))throw Error(`This board conflicts with the saved game. Check the host checkpoint.`);if(!O(e.id)||!Number.isSafeInteger(n)||n<+!!t||n<e.revision)throw Error(`An older game update was refused.`);if(e.version?B(e.id,r).version!==e.version:r.getItem(E+e.id)!==null)throw Error(`This save changed in another window. Reopen it to continue.`);let a=t&&e.role!==`local`?j(t).find(t=>t.id===e.client).name:e.name,o={...e,...i,state:t,name:a,revision:n,saved:Date.now(),version:crypto.randomUUID()};I(o);let s=JSON.stringify(o);try{r.setItem(E+e.id,JSON.stringify({table:o,check:z(s)}))}catch{throw Error(`Could not save. Storage is full or unavailable. Only the previous checkpoint is safe.`)}Object.assign(e,o)}var U=12288,W=2097152,G=189;function K(e){let t=new TextEncoder().encode(JSON.stringify(e));if(t.length>W)throw Error(`This table update is too large.`);let n=[];for(let e=0;e<t.length;e+=U){let r=t.subarray(e,e+U),i=new Uint8Array(2+r.length);i[0]=G,i[1]=Number(e+U>=t.length),i.set(r,2),n.push(i)}return n}var q=class{constructor(){d(this,`bytes`,[]),d(this,`length`,0)}read(e){if(!(e instanceof ArrayBuffer))return;let t=new Uint8Array(e);if(t[0]!==G||t.length<3||t.length>12290||t[1]>1)return;if(this.length+=t.length-2,this.length>W)throw Error(`Bad update length.`);if(this.bytes.push(t.subarray(2)),!t[1])return;let n=new Uint8Array(this.length),r=0;for(let e of this.bytes)n.set(e,r),r+=e.length;return this.length=0,this.bytes=[],JSON.parse(new TextDecoder().decode(n))}};function J(e){clearInterval(e.retry),clearTimeout(e.timeout),clearTimeout(e.moveTimer),e.actionId=void 0,e.timeout=e.retry=void 0,e.ready=e.joined=e.accepted=!1,e.token=e.pending=void 0}function Y(e,t){let n=e.peer;if(n.up)try{if(n.backlog>4*W)throw Error(`Table queue full.`);for(let e of K(t))n.send(e)}catch{n.fail()}}var ce=class{get peers(){return this.network.peers}get host(){return this.table.role===`host`}get full(){return this.network.full}get linked(){return this.network.connected}get state(){return this.network.state}get problem(){return this.network.problem}get reconnecting(){return this.state===`reconnecting`}get syncing(){return this.state===`syncing`}constructor(e){d(this,`table`,void 0),d(this,`network`,void 0),d(this,`lifetime`,new AbortController),d(this,`join`,void 0),d(this,`joining`,new Map),d(this,`moveAttempts`,0),d(this,`onChannel`,void 0),d(this,`onProblem`,void 0),d(this,`onOffline`,void 0),d(this,`onEvent`,void 0),d(this,`changed`,void 0),this.table=e,_(this.lifetime.signal),this.network=new g(this.host,{options:()=>this.options(),remembered:t=>e.bindings[t.client]===t.id,attach:e=>this.attach(e),refresh:(e,t)=>{t&&J(e),this.refresh(e)},remove:(e,t)=>{J(e),this.lifetime.signal.aborted||(this.host&&e.id&&this.onOffline?.(e.peer.identity.client),t&&this.onProblem?.(t))},changed:()=>this.changed?.()})}wait(e){clearTimeout(e.timeout),e.timeout=window.setTimeout(()=>{s(`Table synchronization timed out`),this.drop(e,`The game did not confirm your seat. Open the same save and pair again.`)},18e3)}sendMove(e){let t=this.table.pendingAction;!this.host&&t&&e.ready&&e.token&&this.join&&(++this.moveAttempts>3?this.drop(e,`No move confirmation. Your move is saved. Pair again to check the board.`):(Y(e,{type:`event`,token:e.token,match:this.table.id,revision:t.base,actionId:t.id,data:{from:`guest`,kind:`msg`,peerId:this.join.peerId,payload:{type:`PLAYER_ACTION`,clientId:this.table.client,action:t.action}}}),clearTimeout(e.moveTimer),e.moveTimer=window.setTimeout(()=>{this.table.pendingAction?.id===t.id&&(s(`Checking unconfirmed move`),J(e),this.refresh(e))},6e3)))}viewSaved(){if(!this.table.pendingAction){for(let e of this.peers)clearTimeout(e.moveTimer);this.moveAttempts=0}this.changed?.()}drop(e,t){this.network.drop(e,t)}refresh(e){if(this.peers.has(e)){if(!e.peer.up)J(e);else if(!e.timeout&&!e.ready){if(this.wait(e),this.host)Y(e,{type:`resync`,token:crypto.randomUUID(),match:this.table.id});else{let t={type:`hello`,scenarios:Object.keys(b),match:this.table.id,token:e.token=crypto.randomUUID()};Y(e,t),e.retry=window.setInterval(()=>Y(e,t),750)}}this.changed?.()}}receive(e,t){let{token:n,match:r}=t,i=this.table;if(r!==i.id||!O(n))throw Error();if(t.type===`resync`&&!this.host)e.retry===void 0&&(J(e),this.refresh(e));else if(t.type===`hello`&&this.host){if(i.scenario&&!t.scenarios?.includes(i.scenario))return this.drop(e,`Update the joining phone to play this scenario.`);n!==e.token&&(J(e),this.wait(e),e.token=n,this.changed?.()),Y(e,{type:`channel`,name:i.channel,scenario:i.scenario,match:r,token:n})}else if(n===e.token){if(t.type===`channel`&&!this.host){if(!D(t.name)||i.channel&&i.channel!==t.name)throw Error();if(e.retry===void 0)return;if(t.scenario!==void 0&&!C(t.scenario)||i.version&&i.scenario!==t.scenario)throw Error(`Incompatible scenario.`);if(i.scenario=t.scenario,clearInterval(e.retry),e.retry=void 0,i.channel=t.name,!i.version)try{H(i,void 0,0)}catch(t){this.drop(e,t.message);return}this.join?this.publish(this.join):this.onChannel?.()}else if(t.type===`event`){let r=t.data,a=r.payload;if(this.host){let n=e.peer.identity.client;if(r.from!==`guest`||r.kind!==`msg`||!r.peerId||typeof r.peerId!=`string`||r.peerId.length>64||e.id&&e.id!==r.peerId||a?.clientId!==n)throw Error();if(a.type===`JOIN_REQUEST`){if(e.joined)return;e.id=r.peerId,e.joined=!0,this.joining.set(n,e.peer.identity.id)}else if(!e.ready||![`PLAYER_ACTION`,`CHAT_MESSAGE`,`UPDATE_PROFILE`].includes(a.type??``))return;if(a.type===`PLAYER_ACTION`){if(i.bindings[n]!==e.peer.identity.id||!t.actionId||!O(t.actionId)||!Number.isSafeInteger(t.revision)||t.revision<1||typeof a.action?.type!=`string`)throw Error();if(e.actionId===t.actionId)return;if(e.actionId)throw Error();e.actionId=t.actionId}r.peerId=e.route}else{if(r.from!==`host`||!a||r.to&&r.to!==this.join?.peerId||!Number.isSafeInteger(t.revision)||t.revision<i.revision)throw Error();if(a.type===`JOIN_ACCEPTED`){if(a.playerId!==i.client||a.clientId!==i.client)throw Error();e.joined=!0}else if(a.type!==`JOIN_REJECTED`&&!e.joined)return}this.onEvent?.(r,t.revision,n,t.actionId)}else e.joined&&e.accepted&&t.type===(this.host?`applied`:`confirmed`)&&(this.host&&Y(e,{type:`confirmed`,token:n,match:r}),clearTimeout(e.timeout),e.ready=!0,s(`Table seat confirmed`),this.host||this.sendMove(e),this.changed?.())}}current(e){return[...this.peers].some(t=>t.token===e&&t.joined)}applied(e){if(!this.host)for(let t of this.peers)t.token===e&&t.joined&&(t.accepted=!0,Y(t,{type:`applied`,token:e,match:this.table.id}))}publish(e){if(this.host===(e.from===`host`)){if(!this.host){if(e.kind!==`msg`||e.payload?.type===`LEAVE_ROOM`)return;if(e.payload?.type===`JOIN_REQUEST`&&(this.join=e),e.payload?.type===`PLAYER_ACTION`){if(!this.table.pendingAction&&e.payload.action){R(this.table,e.payload.action),this.changed?.();for(let e of this.peers)this.sendMove(e)}return}}for(let t of this.peers){let n=t.token;if(!n||(this.host?!t.joined||e.to&&t.route!==e.to:!t.ready&&e!==this.join))continue;let r=t.peer.identity.client;if(this.host&&e.payload?.type===`JOIN_ACCEPTED`){if(e.payload.playerId!==r||e.payload.clientId!==r||!e.to)throw Error(`Wrong player seat.`);if(!this.table.state||!j(this.table.state).some(e=>e.id===r)){t.pending=e;continue}t.accepted=!0}if(this.host&&!t.accepted&&e.payload?.type!==`JOIN_REJECTED`)continue;let i=this.host&&e.to?{...e,to:t.id}:e,a;!this.host&&e===this.join&&Object.assign(i.payload,{name:this.table.name}),this.host&&t.actionId&&e.to===t.route&&(e.payload?.type===`ACTION_ERROR`||e.payload?.type===`GAME_STATE`&&this.table.receipts?.[r]?.id===t.actionId)&&(a=t.actionId,t.actionId=void 0),Y(t,{type:`event`,token:n,match:this.table.id,revision:this.table.revision,data:i,actionId:a})}}}bindSeats(e){if(this.host)for(let t of j(e)){let e=this.joining.get(t.id);e&&(this.table.bindings[t.id]=e,this.joining.delete(t.id))}}saved(){for(let e of this.peers)if(e.pending){let t=e.pending;e.pending=void 0,this.publish(t)}}options(){let e=this.table;return{local:{game:`catan-web-v2`,name:e.name,client:e.client,match:e.id,revision:e.revision},check:t=>{if(P(e,t),!this.host)return;let n=this.joining.get(t.client);if(n&&n!==t.id||[...this.peers].some(({peer:e})=>e.identity?.client===t.client&&e.identity.id!==t.id))throw Error(`That seat belongs to another phone.`)}}}resume(){let e=this.table;if(!e.version||!O(e.id)||!D(e.channel))return!1;let t=e.state?j(e.state):[];return this.network.restore(Object.entries(e.bindings).map(([e,n])=>({id:n,client:e,name:t.find(t=>t.id===e)?.name??`Host`})))}pair(){return this.network.pair()}attach(e){let t=this.table,n=e.identity;this.host||(t.id=n.match,t.bindings[n.client]=n.id,this.moveAttempts=0);let r={peer:e,route:`bc_`+crypto.randomUUID(),ready:!1},i=e.route,a=new q;return e.receive=t=>{e.route!==i&&(i=e.route,a=new q);try{let e=a.read(t.buffer);e&&this.receive(r,e)}catch{s(`Invalid table message`),this.drop(r,`The table update was invalid. Pair again.`)}},r}close(e=!1){this.lifetime.abort(),this.network.close(e)}},le=`// Runs inside an opaque-origin frame. The only outside capability it receives
// is a MessagePort. Use the application's existing local-tabs lobby.
window.addEventListener('message', async function connect(event) {
  if (event.source !== parent || event.ports.length !== 1) return;
  window.removeEventListener('message', connect);
  const port = event.ports[0];
  const { script, css, name, mode, room, clientId, saved, scenario } = event.data;
  const storage = (entries) => {
    const store = new Map(Object.entries(entries));
    return {
      get length() {
        return store.size;
      },
      getItem(key) {
        return store.get(key) ?? null;
      },
      setItem(key, value) {
        store.set(key, String(value));
      },
      removeItem(key) {
        store.delete(key);
      },
      clear() {
        store.clear();
      },
      key(index) {
        return Array.from(store.keys())[index] ?? null;
      },
    };
  };
  const wait = async (read) => {
    for (let i = 0; i < 180; ++i) {
      const value = read();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    throw new Error('The local lobby did not open.');
  };
  const click = async (label) => {
    const button = await wait(() =>
      [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label && !b.disabled),
    );
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 60));
  };
  try {
    const channels = new Set();
    let activeRequest, replayTo, autoRoll, autoEnd, legal, rules;
    let boardVersion = 0,
      connectionOnly = false;
    class LocalTabs extends EventTarget {
      constructor(name) {
        super();
        this.name = room ? 'catan-web-bc-' + room : name;
        channels.add(this);
        port.postMessage({ type: 'open', name: this.name });
      }
      postMessage(data) {
        if (replayTo && data.to !== replayTo) return;
        // A manual guest move can precede the parent's pending-action write.
        if (mode === 'join' && data.payload?.type === 'PLAYER_ACTION') {
          autoRoll(0);
          autoEnd(0);
        }
        if (scenario && mode === 'host') data = rules.outgoing(data);
        if (channels.has(this)) port.postMessage({ type: 'send', name: this.name, data });
      }
      close() {
        channels.delete(this);
        port.postMessage({ type: 'closed', name: this.name });
      }
    }
    Object.defineProperties(window, {
      localStorage: {
        value: storage({ catan_lang: 'en', catan_sound_muted: 'true', catan_online_nickname: name }),
      },
      sessionStorage: { value: storage({ 'catan-web-online-client-id': clientId }) },
      BroadcastChannel: { value: LocalTabs },
      RTCPeerConnection: { value: undefined },
      webkitRTCPeerConnection: { value: undefined },
      AudioContext: { value: undefined },
      webkitAudioContext: { value: undefined },
    });
    const style = document.createElement('style');
    style.textContent = new TextDecoder().decode(css);
    document.head.appendChild(style);
    // These bindings are specific to the pinned, verified release. Keep the
    // store and the live host controller entirely inside the opaque frame.
    const bridge = \`
      export {Oe as tableStore};
      export const tableHost = () => rt;
      export const legalActions = {
        afford: Ze, city: $d, settlement: qi, road: os, playable: Cl, robber: bl, rates: vl
      };
    \`;
    const parts = scenario ? [scenarioEntry, script, bridge, scenarioBindings] : [script, bridge];
    const moduleUrl = URL.createObjectURL(new Blob(parts, { type: 'text/javascript' }));
    let store, host;
    try {
      const pkg = await import(moduleUrl);
      store = pkg.tableStore;
      host = pkg.tableHost;
      legal = pkg.legalActions;
      if (scenario) legal.scenarioIdle = scenarioIdle;
      if (scenario) pkg.installScenario((api) => {
        rules = scenarioStore(api, store, host, scenario, mode);
        return scenarioTable(api, store, scenario, mode, rules.start);
      });
    } finally {
      URL.revokeObjectURL(moduleUrl);
    }
    await wait(() => store.getState().previewBoard);
    autoRoll = watchAutoRoll(store, mode, clientId);
    autoEnd = watchAutoEnd(store, mode, clientId, legal, rollSeat);
    const snapshot = () => {
      const {
        gameState,
        devCardDeckOrder,
        gameMode,
        localPlayerId,
        onlineRole,
        onlineLobby,
        activeHumanPlayerId,
        awaitingDevicePass,
        chatMessages,
      } = store.getState();
      return {
        gameState,
        devCardDeckOrder,
        gameMode,
        localPlayerId,
        onlineRole,
        onlineLobby,
        activeHumanPlayerId,
        awaitingDevicePass,
        chatMessages,
        expansion: host()?.manualExpansionMode,
      };
    };
    const save = (flush = false) => {
      const state = snapshot();
      if (state.gameState || state.onlineLobby)
        port.postMessage({ type: 'snapshot', state, flush, request: activeRequest, boardVersion });
      else if (flush) port.postMessage({ type: 'empty' });
    };
    port.onmessage = ({ data: m }) => {
      if (m.type === 'auto-roll') {
        autoRoll(m.revision);
        autoEnd(m.endRevision || 0);
        return;
      }
      if (m.type === 'flush') return save(true);
      if (m.type === 'offline' && host()?.lobby) {
        const member = host().lobby.players.find((p) => p.id === m.client && !p.isHost && !p.isBot);
        if (member) {
          const previous = host().clientIdToPeer.get(member.id);
          host().peerToClientId.delete(previous);
          host().clientIdToPeer.delete(member.id);
          host().transport.peers.delete(previous);
          member.isConnected = false;
          connectionOnly = true;
          try {
            host().callbacks.onPlayerConnectionChange(member.id, false);
          } finally {
            connectionOnly = false;
          }
          host().emitLobby();
          const game = store.getState().gameState;
          if (game) host().broadcastGameState(game);
        }
        return;
      }
      for (const tab of channels) {
        if (tab.name !== m.name) continue;
        const msg = new MessageEvent('message', { data: m.data });
        try {
          connectionOnly = m.data.payload?.type === 'JOIN_REQUEST';
          if (mode === 'host' && m.request) {
            // The publisher dispatches synchronously. A replay must only
            // serialize the caller's private view, never invoke the reducer.
            if (m.result === 'repeat') {
              replayTo = m.data.peerId;
              host().broadcastGameState(store.getState().gameState);
              return;
            }
            // Also catch a local move between the parent receiving this
            // command and the frame handling its MessagePort event.
            const action = m.data.payload.action;
            if (m.result !== 'apply' || m.boardVersion !== boardVersion ||
                (action.type === 'END_TURN' && action.autoEnd &&
                  !mayEnd(store.getState().gameState, m.request.client, legal))) {
              host().transport.sendToPeer(m.data.peerId, {
                type: 'ACTION_ERROR',
                actionType: m.data.payload.action.type,
                message: 'The board changed. Check your move and try again.',
              });
              return;
            }
            activeRequest = m.request;
          }
          tab.onmessage?.(msg);
          tab.dispatchEvent(msg);
        } finally {
          activeRequest = replayTo = undefined;
          connectionOnly = false;
        }
        if (mode === 'join' && m.data.payload?.type === 'ACTION_ERROR')
          port.postMessage({ type: 'rejected', token: m.token, actionId: m.actionId });
        if (
          mode === 'join' &&
          ['JOIN_ACCEPTED', 'GAME_STATE', 'LOBBY_STATE'].includes(m.data.payload?.type)
        ) {
          const state = snapshot(),
            p = m.data.payload;
          const matches =
            state.localPlayerId === clientId &&
            (p.type === 'GAME_STATE'
              ? state.gameState === p.state
              : state.onlineLobby === p.lobby &&
                (p.type !== 'JOIN_ACCEPTED' || state.gameState === p.gameState));
          if (!matches)
            return port.postMessage({
              type: 'error',
              text: 'The game did not apply the expected seat or board.',
            });
          // The publisher announces a start/rematch before sending the private
          // board. Never checkpoint the previous board at the new revision.
          if (p.type === 'LOBBY_STATE' && p.lobby.status === 'playing') continue;
          port.postMessage({
            type: 'applied',
            state,
            revision: m.revision,
            actionId: m.actionId,
            token: m.token,
            accepted: p.type === 'JOIN_ACCEPTED',
          });
        }
      }
    };
    if (mode === 'local') {
      if (!saved && !scenario) await click('Hotseat (Local)');
    } else if (mode === 'host') {
      const result = await store.getState().createOnlineRoom({ hostName: name, transportKind: 'broadcast' });
      if (!result.valid) throw Error(result.error);
      if (scenario && !saved) store.getState().updateOnlineSettings({ scenario: scenario.id, mapSeed: mapSeed() });
    } else {
      const result = await store
        .getState()
        .joinOnlineRoom({ roomCode: room, playerName: name, transportKind: 'broadcast' });
      if (!result.valid) throw Error(result.error);
    }
    rules?.connect();
    if (saved && mode !== 'join') {
      const {
        gameState,
        onlineLobby,
        gameMode,
        devCardDeckOrder,
        localPlayerId,
        activeHumanPlayerId,
        awaitingDevicePass,
        onlineRole,
        chatMessages,
      } = saved;
      if (mode === 'host') {
        if (gameState) onlineLobby.status = 'playing';
        for (const list of [onlineLobby.players, gameState?.players ?? []])
          for (const p of list) if (!p.isBot && !p.isHost) p.isConnected = false;
        host().lobby = structuredClone(onlineLobby);
        host().manualExpansionMode = !!saved.expansion;
        host().chatHistory = chatMessages.slice();
      }
      store.setState({
        gameState,
        onlineLobby,
        gameMode,
        devCardDeckOrder,
        localPlayerId,
        activeHumanPlayerId,
        awaitingDevicePass,
        onlineRole,
        chatMessages,
        roomCode: room || null,
        isLobby: !gameState,
        previewBoard: onlineLobby?.previewBoard ?? store.getState().previewBoard,
      });
      if (store.getState().gameState !== gameState || store.getState().localPlayerId !== localPlayerId)
        throw Error('Could not restore the saved table.');
    }
    if (mode !== 'join') {
      // Synchronous subscription precedes the publisher's outgoing GAME_STATE.
      store.subscribe((now, prev) => {
        // Join and disconnect callbacks clone the game to mark presence.
        // They do not invalidate a move based on the same board.
        if (!connectionOnly && now.gameState !== prev.gameState) boardVersion++;
        if (prev.gameState && !now.gameState && mode === 'local') return port.postMessage({ type: 'closed' });
        if (
          now.gameState !== prev.gameState ||
          now.onlineLobby !== prev.onlineLobby ||
          now.chatMessages !== prev.chatMessages ||
          now.awaitingDevicePass !== prev.awaitingDevicePass
        )
          save();
      });
      save();
    }
    port.postMessage({ type: 'started' });
  } catch (err) {
    port.postMessage({ type: 'error', text: err.message });
  }
});
`,ue=`// Project a rotating cube onto each canvas. Keeping the six faces together
// avoids relying on nested 3D CSS layers in mobile WebKit.
const pips = ['4', '08', '048', '0268', '02468', '023568'];

function renderDie(canvas, value, red, time) {
  const ctx = canvas.getContext('2d');
  const scale = canvas.width / 4;
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const turn = (1 - time) ** 1.55;
  const x = 10.6 * turn,
    y = (red ? 8 : -9) * turn,
    z = (red ? -1.7 : 2.1) * turn;
  const sx = Math.sin(x),
    sy = Math.sin(y),
    sz = Math.sin(z);
  const cx = Math.cos(x),
    cy = Math.cos(y),
    cz = Math.cos(z);
  const axes = [
    [cz * cy, sz * cy, -sy],
    [cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx],
    [cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx],
  ];
  // A rotation of the same die for each possible top face. Opposites sum to seven.
  const low = Math.min(value, 7 - value);
  const sides = [(low % 3) + 1, ((low + 1) % 3) + 1];
  if (value > 3) sides.reverse();
  sides.push(value);
  ctx.save();
  ctx.translate(scale * 2, scale * 2);
  ctx.scale(scale, scale);
  for (let i = 0; i < 3; i++) {
    const normal = axes[i],
      u = axes[(i + 1) % 3],
      v = axes[(i + 2) % 3];
    if (Math.abs(normal[2]) < 0.001) continue;
    const facing = Math.sign(normal[2]);
    const face = facing > 0 ? sides[i] : 7 - sides[i];
    ctx.save();
    ctx.transform(u[0], u[1], v[0], v[1], normal[0] * facing, normal[1] * facing);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-1, -1, 2, 2, 0.32);
    else ctx.rect(-1, -1, 2, 2);
    const edge = ctx.createLinearGradient(-0.6, -1, 0.65, 1);
    edge.addColorStop(0, red ? '#ff6a51' : '#fffef0');
    edge.addColorStop(0.68, red ? '#dc2d30' : '#ffe7ad');
    edge.addColorStop(1, red ? '#be191b' : '#e6b86c');
    ctx.fillStyle = edge;
    ctx.fill();
    ctx.lineWidth = 0.035;
    ctx.strokeStyle = red ? '#ff907375' : '#f6c67b9c';
    ctx.stroke();
    ctx.fillStyle = 'rgba(5,16,36,' + 0.23 * (1 - Math.abs(normal[2])) + ')';
    ctx.fill();
    for (const pip of pips[face - 1]) {
      const col = ((Number(pip) % 3) - 1) * 0.566;
      const row = (Math.floor(Number(pip) / 3) - 1) * 0.566;
      const radius = face === 1 ? 0.266 : 0.192;
      ctx.beginPath();
      ctx.arc(col, row - 0.026, radius + 0.014, 0, Math.PI * 2);
      ctx.fillStyle = red ? '#921821' : '#c89459';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(col, row, radius, 0, Math.PI * 2);
      ctx.fillStyle = red ? '#fff9de' : '#17253a';
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

export function throwDice(pair, dice, reduced) {
  const canvases = dice.map(() => {
    const holder = document.createElement('div');
    holder.className = 'og-die';
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    holder.appendChild(canvas);
    pair.appendChild(holder);
    return canvas;
  });
  let frame;
  function draw(t) {
    for (let i = 0; i < 2; i++)
      renderDie(canvases[i], dice[i], i === 0, Math.max(0, (t - i * 0.04) / (1 - i * 0.04)));
  }
  const start = performance.now();
  const spin = () => {
    const t = Math.min(1, (performance.now() - start) / 1000);
    draw(t);
    if (t < 1) frame = requestAnimationFrame(spin);
  };
  if (reduced) draw(1);
  else spin();
  return () => {
    cancelAnimationFrame(frame);
    draw(1);
  };
}
`,de=`// Runs in the Catan frame. The publisher owns turn order, bot turns and dice.
// A shared phone's current human can differ from its original local player.
export function rollSeat(state, mode, clientId, phase = 'roll') {
  const game = state.gameState;
  if (
    state.isLobby ||
    state.awaitingDevicePass ||
    state.error ||
    game?.status !== 'playing' ||
    game.phase !== phase ||
    game.winnerId ||
    game.pendingTradeOffer ||
    game.pendingDiscarders?.length ||
    game.specialBuildPhaseActive
  )
    return;
  const seat = state.gameMode === 'hotseat' ? state.activeHumanPlayerId : state.localPlayerId;
  if (!seat || seat !== game.currentPlayerId) return;
  const player = game.players.find((p) => p.id === seat);
  if (!player || player.isBot) return;
  // A progress card can replace this roll. Keep the preference for later turns.
  if (phase === 'roll' && ['knights','cities-knights'].includes(game.scenario) && player.devCards?.includes('forecast')) return;
  if (phase === 'roll' && game.settings?.routes && game.settings.boardSetup && !player.devCardPlayedThisTurn &&
      player.devCards?.some((key,i) => key !== 'victory_point' && !player.devCardsBoughtThisTurn?.includes(i))) return;
  if (mode === 'local') {
    if (!state.onlineRole && ['hotseat', 'solo'].includes(state.gameMode)) return seat;
  } else if (
    (mode === 'join' || mode === 'host') &&
    state.gameMode === 'online' &&
    seat === clientId &&
    player.isConnected &&
    state.onlineRole === (mode === 'join' ? 'guest' : 'host') &&
    player.isHost === (mode === 'host')
  )
    return seat;
}

// Use the pinned UI only as a visibility guard. In particular, selecting a
// Knight leaves phase === 'roll' while the player chooses a robber target.
function rollButton(root) {
  if (document.hidden || root.dataset.ogRoll || !root.querySelector('.board-svg-root')) return;
  if (root.querySelector('.fixed.inset-0:not(.pointer-events-none), .fixed.inset-x-2, .robber-targets'))
    return;
  return root.querySelector('footer button.gold-btn.animate-soft-glow:enabled') ?? undefined;
}

export function watchAutoRoll(store, mode, clientId) {
  const root = document.getElementById('root');
  let revision = 0,
    submitted = 0,
    timer,
    button;
  const cancel = () => {
    clearTimeout(timer);
    button?.removeAttribute('data-auto-roll');
    button = undefined;
  };
  function refresh() {
    if (!revision || revision === submitted) return;
    const seat = rollSeat(store.getState(), mode, clientId);
    const next = seat ? rollButton(root) : undefined;
    if (next === button) return;
    cancel();
    if (!next) return;
    button = next;
    button.setAttribute('data-auto-roll', '');
    timer = setTimeout(() => {
      cancel();
      if (rollSeat(store.getState(), mode, clientId) !== seat || rollButton(root) !== next) return refresh();
      // Latch before dispatch. A guest keeps seeing the roll phase until
      // the host replies. Only TableLink may retry its saved request.
      submitted = revision;
      store.getState().dispatchAction(seat, { type: 'ROLL_DICE' });
    }, 1800);
  }
  const observer = new MutationObserver(refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pagehide', cancel);
  store.subscribe(refresh);
  return (value) => {
    if (revision === value) return;
    cancel();
    revision = value;
    observer.disconnect();
    if (revision) {
      observer.observe(root, { childList: true, subtree: true, attributeFilter: ['data-og-roll'] });
      refresh();
    }
  };
}
`,et=`// Read-only checks on the same seat, graph, prices, deck and port rates used to
// validate moves. Never simulate a roll, consume a card or inspect another hand.
export function mayEnd(game, id, rules) {
  if (!id || game?.status !== 'playing' || game.phase !== 'action' || game.currentPlayerId !== id ||
      game.winnerId || game.pendingTradeOffer || game.pendingDiscarders?.length ||
      game.specialBuildPhaseActive || game.freeRoadsRemaining || game.gold?.length ||
      game.lastDiceRoll?.length !== 2 || !game.lastDiceRoll.every((d) => Number.isInteger(d) && d >= 1 && d <= 6))
    return false;
  const p = game.players.find((p) => p.id === id);
  if (!p || p.isBot || !p.isConnected || p.hiddenResourceCount != null || !Array.isArray(p.devCards)) return false;
  const pays = (cost) => rules.afford(cost, p);
  if (p.citiesBuilt < 4 && pays({ ore: 3, wheat: 2 }) &&
      game.vertices.some((v) => rules.city(v.id, game, id))) return false;
  if (game.devCardDeckCount > 0 && pays({ wool: 1, wheat: 1, ore: 1 })) return false;
  if (game.scenario) {
    // New modes must explicitly account for all their additional choices.
    if (!rules.scenarioIdle?.(game, p)) return false;
  } else {
    if (p.roadsBuilt < 15 && pays({ wood: 1, brick: 1 }) &&
        game.edges.some((e) => rules.road(e.id, game, id))) return false;
    if (p.settlementsBuilt < 5 && pays({ wood: 1, brick: 1, wool: 1, wheat: 1 }) &&
        game.vertices.some((v) => rules.settlement(v.id, game, id))) return false;
  }
  if (!p.devCardPlayedThisTurn) {
    for (const card of p.devCards) {
      if (card === 'victory_point' || rules.playable(p, card) < 0) continue;
      if (card === 'year_of_plenty' && Object.values(game.bank).reduce((n, x) => n + x, 0) < 2) continue;
      if (card === 'knight' && !game.scenario && !game.hexes.some((h) => rules.robber(h.id, game))) continue;
      // Includes Monopoly and Road Building even at the road piece limit.
      return false;
    }
  }
  const rates = rules.rates(id, game.vertices);
  return !Object.values(game.bank).some((n) => n > 0) ||
    !Object.entries(rates).some(([k, rate]) => p.resources[k] >= rate);
}

export function watchAutoEnd(store, mode, clientId, rules, turnSeat) {
  const root = document.getElementById('root');
  const keep = document.createElement('button');
  keep.className = 'og-keep-turn';
  keep.type = 'button';
  keep.hidden = true;
  document.body.append(keep);
  let revision = 0, submitted = 0, cancelled = 0, timer, board;
  function stop() {
    clearInterval(timer);
    timer = undefined;
    keep.hidden = true;
  }
  function cancel() {
    if (timer === undefined) return;
    cancelled = revision;
    stop();
  }
  function candidate() {
    if (!revision || revision === submitted || revision === cancelled || document.hidden ||
        root.dataset.ogRoll || board !== store.getState().gameState ||
        root.querySelector('.fixed:not(.pointer-events-none), .robber-targets, [role=dialog], [aria-expanded=true]') ||
        !root.querySelector('footer button:is([title="End Turn"],[data-end-turn]):enabled')?.getClientRects().length)
      return;
    const seat = turnSeat(store.getState(), mode, clientId, 'action');
    if (seat && mayEnd(board, seat, rules)) return seat;
  }
  function refresh() {
    const seat = candidate();
    if (!seat) return stop();
    if (timer !== undefined) return;
    const started = Date.now();
    let last = started;
    const label = (seconds) => { keep.textContent = 'Ending in ' + seconds + 's · Keep turn'; };
    label(5);
    keep.hidden = false;
    timer = setInterval(() => {
      const now = Date.now();
      // A stalled tab or sleeping device must never wake up and send a move.
      if (now < last || now - last > 1500 || candidate() !== seat) return cancel();
      last = now;
      const remaining = started + 5000 - now;
      if (remaining > 0) return label(Math.ceil(remaining / 1000));
      submitted = revision;
      stop();
      store.getState().dispatchAction(seat, { type: 'END_TURN', autoEnd: true });
    }, 250);
  }
  // A touch anywhere (including opening Trade), typing or keyboard navigation
  // keeps this revision. Closing a draft does not restart a cancelled countdown.
  for (const event of ['pointerdown', 'keydown', 'input', 'click'])
    document.addEventListener(event, cancel, true);
  const suspend = () => { revision = 0; stop(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
  window.addEventListener('pagehide', suspend);
  store.subscribe(refresh);
  const observer = new MutationObserver(refresh);
  return (value) => {
    if (value === revision && board === store.getState().gameState) return;
    stop();
    observer.disconnect();
    revision = value;
    board = store.getState().gameState;
    if (revision) {
      observer.observe(root, { childList: true, subtree: true, attributeFilter: ['data-og-roll', 'disabled'] });
      refresh();
    }
  };
}
`,tt=`// In-frame presentation only. No game scripts, random rolls or extra network events.
const sheep = \`<g fill="none" stroke="none">
  <path d="M6 15v6m8-6v6" stroke="#b8e684" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M6 15v6m8-6v6" stroke="#25324a" stroke-width="1.6" stroke-linecap="round"/>
  <path fill="#fffce1" d="M2 12a4 4 0 0 1 2-6 4 4 0 0 1 6-2 4 4 0 0 1 7 2 6 6 0 0 1 1 9 4 4 0 0 1-6 2 4 4 0 0 1-6 0 4 4 0 0 1-4-5Z"/>
  <path fill="#cedab3" d="M3 13q6 4 12-2l2 5q-2 3-5 1a4 4 0 0 1-6 0q-3 0-3-4"/>
  <path fill="#1e293b" stroke="#d2fa98" stroke-width="1.3" d="M14 7Q9 4 10 8q0 2 3 2l2 4q4 4 6-1l1-4q4-4-2-3-3-3-6 1Z"/>
  <path fill="#fffce1" d="M13 7a3 3 0 0 1 4-4q4-1 4 4-2-1-4 1-2-1-4-1Z"/>
  <circle fill="#fff" cx="17" cy="10" r="1.1"/>
</g>\`;

const icons = {
  paper: '<path fill="#fff2cc" d="M5 2h11l4 4v16H5z"/><path stroke="#765132" stroke-width="2" d="M8 9h9M8 13h9M8 17h6"/>',
  coin: '<circle cx="12" cy="12" r="10" fill="#ffc247" stroke="#995e18" stroke-width="2"/><path fill="#fff4a4" d="M12 4l5 8-5 8-5-8z"/>',
  cloth: '<path fill="#bc93ff" d="M3 6l11-4 7 3v13l-11 4-7-3z"/><path fill="#7852ad" d="M10 9l11-4v13l-11 4z"/><path stroke="#e7d6ff" stroke-width="2" d="M6 9v9m7-7 6-2"/>',
  wool: sheep,
  wood: '<path fill="#a3693a" d="M10 13h4v10h-4z"/><path fill="#48d2a2" d="M12 1 4 11h4l-6 8h20l-6-8h4Z"/><path fill="#178470" d="M12 1v18h10l-6-8h4Z"/>',
  brick:
    '<path fill="#ffb69a" d="m1 10 13-6 9 4-13 6Z"/><path fill="#db5939" d="M10 14 23 8v7l-13 6Z"/><path fill="#ff8256" d="m1 10 9 4v7l-9-4Z"/>',
  wheat:
    '<path d="m6 22 10-15" fill="none" stroke="#f8ba42" stroke-width="2.4"/><path fill="#ffd568" d="M15 8q-2-6 6-7 0 7-6 7m-2 3Q6 9 11 3q5 4 2 8m0 1q4-6 10-2-4 6-10 2m-4 5q-7-2-3-9 6 4 3 9m0 1q5-6 10-2-3 5-10 2"/>',
  ore: '<path fill="#b6c4db" d="m1 16 6-11 9-2 7 11-6 6H6Z"/><path fill="#eef6ff" d="m1 16 6-11 9-2-6 9Z"/><path fill="#7384a9" d="m10 12 13 2-6 6H6Z"/>',
};
const icon = (resource) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[resource] + '</svg>';

// The pinned Local Tabs client and Hotseat both render the same public board.
// Isolate that version-specific lookup here, inside the opaque frame. Read
// committed props only. A different renderer can still run its normal UI.
function boardState(root) {
  const key = Object.keys(root).find((k) => k.startsWith('__reactContainer$'));
  const current = root[key]?.stateNode?.current;
  if (!current) return;
  const queue = [current];
  for (let i = 0; i < queue.length && i < 300; i++) {
    const node = queue[i];
    const state = node.memoizedProps?.gameState;
    if (state?.players && state?.hexes && Array.isArray(state.log)) return state;
    for (let n = node.child; n; n = n.sibling) queue.push(n);
  }
}

// Only the published roll and distribution describe a payout. Hand changes
// can also be trades or discards, and other players' hands are private.
export function rollEvent(state) {
  if (state.phase === 'raid_choice') return; // Production waits for the final decision.
  const dice = state.lastDiceRoll;
  if (!Array.isArray(dice) || dice.length !== 2 || !dice.every((n) => Number.isInteger(n) && n > 0 && n < 7))
    return;
  const total = dice[0] + dice[1];
  const log = state.log
    .slice()
    .reverse()
    .find((e) => /^rolled a \\d+$/.test(e.text));
  if (!log || log.text !== 'rolled a ' + total) return;
  const players = new Map(
    Object.values(state.players).map(({ id, name, color }) => [id, { id, name, color }]),
  );
  const roller = players.get(log.playerId);
  if (!roller) return;
  const awards = [];
  const hexes = Object.values(state.hexes);
  if (total !== 7)
    for (const item of state.lastDistribution?.resources ?? []) {
      const player = players.get(item.playerId);
      const kind = item.resource === 'grain' ? 'wheat' : item.resource;
      if (!player || !Object.hasOwn(icons, kind) || !Number.isInteger(item.amount) || item.amount <= 0)
        continue;
      const index = hexes.findIndex((h) => h.id === item.hexId);
      if (index < 0 || hexes[index].numberToken !== total || hexes[index].hasRobber) continue;
      awards.push({ index, player, kind, amount: item.amount });
    }
  const note = ['watch','knights','cities-knights'].includes(state.scenario) && total === 7 && !state.attacks ? 'The robber waits'
    : state.scenario === 'land-ho' && total === 7 ? 'No robber or pirate'
    : state.vessels && total === 7 ? 'Move the pirate'
    : state.scenario === 'voyage' && total === 7 ? 'Move the pirate'
    : (state.scenario === 'twin-isles' || state.settings?.routes) && total === 7 ? 'Robber or pirate'
    : state.gold?.length ? 'Choose resources' : undefined;
  return { key: log.timestamp + '/' + log.playerId, dice, total, roller, awards, note };
}

const el = (parent, tag, cls, text) => {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  parent.appendChild(node);
  return node;
};

function dressWool(root) {
  for (const svg of root.querySelectorAll('svg.lucide-cloud:not([data-wool])')) {
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('transform', 'translate(-1.44 -1.44) scale(1.12)');
    group.innerHTML = sheep;
    svg.appendChild(group);
    svg.setAttribute('data-wool', '');
    svg.removeAttribute('aria-hidden');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Wool');
  }
}

function playerName(parent, player) {
  const name = el(parent, 'strong', 'og-player', player.name);
  name.style.setProperty('--seat', player.color);
  return name;
}

function fly(layer, node, target, award, delay) {
  const start = node.getBoundingClientRect();
  const end = target.getBoundingClientRect();
  const x0 = Math.max(18, Math.min(innerWidth - 18, start.left + start.width / 2));
  const y0 = Math.max(18, Math.min(innerHeight - 18, start.top + start.height / 2));
  const dx = end.left + end.width / 2 - x0,
    dy = end.top + end.height / 2 - y0;
  const bend = (dx < 0 ? -1 : 1) * Math.min(54, Math.abs(dy) * 0.16);
  const coin = el(layer, 'span', 'og-flight');
  coin.innerHTML = icon(award.kind);
  coin.dataset.resource = award.kind;
  if (award.amount > 1) el(coin, 'b', '', String(award.amount));
  const keys = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16,
      arch = Math.sin(Math.PI * t);
    const x = x0 + dx * t + bend * arch,
      y = y0 + dy * t - 26 * arch;
    const scale = 0.68 + 0.6 * arch;
    return {
      transform: 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%) scale(' + scale + ')',
      opacity: i === 0 || i === 16 ? 0 : 1,
    };
  });
  coin.animate(keys, { duration: 625, delay, fill: 'both', easing: 'cubic-bezier(.27,.02,.35,1)' });
}

function payouts(layer, board, event, reduced) {
  const row = el(layer, 'div', 'og-receipts');
  const strip = document.querySelector('header button .lucide-package')?.closest('button')?.parentElement;
  const mobile = strip?.getBoundingClientRect();
  const area = board.getBoundingClientRect();
  const top = mobile?.height ? mobile.top - 1 : area.top + 6;
  row.style.top = Math.max(0, top) + 'px';
  row.style.left = area.left + area.width / 2 + 'px';
  row.style.width = area.width - 4 + 'px';
  const people = new Map();
  const destinations = new Map();
  for (const { player, kind, amount } of event.awards) {
    if (!people.has(player.id)) {
      const box = el(row, 'div', 'og-recipient');
      playerName(box, player);
      people.set(player.id, el(box, 'div', 'og-resources'));
    }
    const key = player.id + '/' + kind;
    if (!destinations.has(key)) {
      const gain = el(people.get(player.id), 'span', 'og-gain');
      gain.dataset.resource = kind;
      gain.innerHTML = icon(kind);
      destinations.set(key, { gain, count: el(gain, 'b', ''), amount: 0 });
    }
    const entry = destinations.get(key);
    entry.amount += amount;
    entry.count.textContent = '+' + entry.amount;
  }
  const columns = Math.min(people.size, Math.floor(area.width / 96) || 1, people.size === 4 ? 2 : 3);
  row.style.setProperty('--cols', String(columns));
  const tiles = board.querySelectorAll('.hex-tile');
  const pulses = new Set();
  let last = 0;
  for (const [i, a] of event.awards.entries()) {
    const { gain } = destinations.get(a.player.id + '/' + a.kind);
    const tile = tiles[a.index];
    const delay = Math.min(i * 72, 360);
    const motion = !reduced && tile && layer.animate;
    if (motion) {
      const token = tile.querySelector('text') ?? tile;
      if (!pulses.has(tile)) {
        pulses.add(tile);
        const r = token.getBoundingClientRect();
        const ping = el(layer, 'span', 'og-ping');
        ping.style.left = r.left + r.width / 2 + 'px';
        ping.style.top = r.top + r.height / 2 + 'px';
      }
      fly(layer, token, gain, a, delay);
    }
    const delivery = motion ? delay + 595 : 0;
    last = Math.max(last, delivery);
    gain.style.animationDelay = delivery + 'ms';
  }
  return last;
}

function play(root, board, event, announce, throwDice) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layer = el(document.body, 'div', 'og-show');
  layer.setAttribute('aria-hidden', 'true');
  const timers = [];
  const after = (ms, fn) => timers.push(setTimeout(fn, ms));
  const stop = () => {
    if (layer.dataset.phase === 'toss') settle();
    timers.forEach(clearTimeout);
    layer.remove();
    delete root.dataset.ogRoll;
  };
  const rect = board.getBoundingClientRect();
  const stage = el(layer, 'div', 'og-stage');
  stage.style.left = rect.left + rect.width / 2 + 'px';
  stage.style.top = rect.top + rect.height / 2 + 'px';
  stage.style.setProperty('--rest', Math.max(0, rect.height / 2 - 48) + 'px');
  const tag = el(stage, 'div', 'og-name');
  playerName(tag, event.roller);
  const verb = el(tag, 'span', '', 'rolls');
  const pair = el(stage, 'div', 'og-pair');
  const settle = throwDice(pair, event.dice, reduced);
  root.dataset.ogRoll = 'toss';
  layer.dataset.phase = 'toss';
  after(reduced ? 0 : 1000, () => {
    settle();
    root.dataset.ogRoll = 'land';
    layer.dataset.phase = 'land';
    layer.dataset.dice = event.dice.join(',');
    verb.textContent = 'rolled';
    el(pair, 'strong', 'og-sum', String(event.total));
    const detail = event.awards.map((a) => a.player.name + ' gets ' + a.amount + ' ' + a.kind).join('. ');
    announce.textContent =
      event.roller.name + ' rolled ' + event.total + '. ' + (detail || 'No resources this roll.');
    if (!event.awards.length) {
      el(stage, 'span', 'og-none', event.note ?? (event.total === 7 ? 'The robber moves' : 'No resources this roll'));
      after(920, stop);
      return;
    }
    after(reduced ? 0 : 300, () => {
      layer.dataset.phase = 'payout';
      root.dataset.ogRoll = 'payout';
      const last = payouts(layer, board, event, reduced);
      after(last + 1150, () => {
        layer.dataset.phase = 'end';
        after(160, stop);
      });
    });
  });
  return stop;
}

export function watchTable(root, throwDice) {
  const announce = el(document.body, 'div', 'og-announcement');
  announce.setAttribute('role', 'status');
  announce.setAttribute('aria-atomic', 'true');
  let current, last, stop;
  function cancel() {
    stop?.();
    stop = undefined;
  }
  function refresh() {
    dressWool(root);
    const board = root.querySelector('.board-svg-root');
    if (!board) {
      current = last = undefined;
      cancel();
      return;
    }
    const state = boardState(root);
    if (!state || state === current) return;
    if (current && current.currentPlayerId !== state.currentPlayerId) cancel();
    const event = rollEvent(state);
    // A join, resync or remount can arrive with the last turn already in it.
    // The first snapshot is a baseline. Subsequent rolls have a fresh log ID.
    if (current && event && event.key !== last && !document.hidden) {
      cancel();
      stop = play(root, board, event, announce, throwDice);
    }
    if (event) last = event.key;
    current = state;
  }
  const observer = new MutationObserver(refresh);
  observer.observe(root, { childList: true, characterData: true, subtree: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel();
  });
  window.addEventListener('resize', cancel);
  window.addEventListener('pagehide', cancel);
  refresh();
}
`,nt=`/* The host app owns its HUD. Keep the result under wraps until the dice land. */
svg[data-wool] > path {
  display: none;
}
svg[data-wool] {
  overflow: visible;
}
#root[data-og-roll='toss'] :is(footer, aside, header > :not(:first-child), .board-dice-ring),
#root[data-og-roll='payout'] header button:has(.lucide-package) {
  visibility: hidden;
}
#root[data-og-roll] .fixed.inset-0.pointer-events-none {
  visibility: hidden;
}
.og-announcement {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.og-show {
  position: fixed;
  inset: 0;
  z-index: 200;
  pointer-events: none;
  overflow: hidden;
  font:
    700 15px/1.15 ui-sans-serif,
    system-ui,
    sans-serif;
  color: #fff6d9;
  --size: clamp(42px, min(15.5vw, 10vh), 76px);
  transition: opacity 160ms ease-out;
}
.og-show[data-phase='toss'] {
  pointer-events: auto;
  touch-action: none;
}
.og-show::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse closest-side, #020e1fd9, #04132f94);
  transition: opacity 340ms ease-out;
}
.og-show[data-phase='payout']::before {
  opacity: 0;
}
.og-show[data-phase='end'] {
  opacity: 0;
}
.og-stage {
  position: absolute;
  display: flex;
  align-items: center;
  flex-direction: column;
  transform: translate(-50%, -50%);
  transition: transform 355ms cubic-bezier(0.21, 0.78, 0.25, 1);
}
.og-show:is([data-phase='payout'], [data-phase='end']) .og-stage {
  transform: translate(-50%, calc(-50% + var(--rest))) scale(0.66);
}
.og-name,
.og-none {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 7px 13px;
  background: #071327f5;
  border-radius: 16px;
  white-space: nowrap;
  color: #f1d49b;
  box-shadow: 0 4px 10px #0004;
}
.og-name {
  margin-bottom: 14px;
  transition: transform 0.2s ease-out;
}
.og-show[data-phase='toss'] .og-name {
  transform: translateY(calc(-1.2 * var(--size)));
}
.og-player {
  display: block;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
  color: #fff;
  font-weight: 800;
  max-width: min(58vw, 220px);
}
.og-player:before {
  content: '';
  width: 0.8em;
  height: 0.8em;
  display: inline-block;
  background: var(--seat);
  border: 1px solid #fff9;
  border-radius: 50%;
  margin-right: 5px;
  vertical-align: -0.01em;
}
.og-none {
  margin-top: 17px;
  color: #fff;
}
.og-pair {
  display: flex;
  gap: calc(var(--size) * 0.32);
  align-items: center;
  transform: translateX(0);
  transition: transform 170ms ease-out;
}
.og-show:not([data-phase='toss']) .og-pair {
  transform: translateX(calc(var(--size) * -0.65));
}
.og-sum {
  display: grid;
  place-items: center;
  position: absolute;
  left: calc(100% + var(--size) * 0.3);
  width: var(--size);
  height: var(--size);
  border-radius: 50%;
  background: #102039;
  color: #ffdf87;
  font-size: calc(var(--size) * 0.62);
  font-weight: 900;
  box-shadow:
    inset 0 0 0 2px #ffca61,
    0 4px 10px #0005;
  animation: og-catch 225ms ease-out both;
}
.og-die {
  position: relative;
  width: var(--size);
  height: var(--size);
  --side: 1;
}
.og-die + .og-die {
  --side: -1;
}
.og-die:before {
  content: '';
  position: absolute;
  inset: 83% 8% 2%;
  box-shadow: 0 5px 9px 4px #020617aa;
  border-radius: 50%;
  background: #030a19bb;
  animation: og-shadow 1s linear both;
}
.og-die canvas {
  position: absolute;
  left: -50%;
  top: -50%;
  width: 200%;
  height: 200%;
  max-width: none;
  animation: og-tumble 1s linear both;
}
.og-die:nth-child(2) canvas {
  animation-duration: 960ms;
  animation-delay: 40ms;
}
@keyframes og-tumble {
  0% {
    transform: translate(calc(-40% * var(--side)), -36%) scale(1.04);
    animation-timing-function: ease-in;
  }
  27% {
    transform: translate(calc(-23% * var(--side)), 2%) scale(1);
    animation-timing-function: ease-out;
  }
  44% {
    transform: translate(calc(-17% * var(--side)), -23%) scale(1.1);
    animation-timing-function: ease-in;
  }
  65% {
    transform: translate(calc(-10% * var(--side)), 1%) scale(1);
    animation-timing-function: ease-out;
  }
  77% {
    transform: translate(calc(-7% * var(--side)), -9%) scale(1.05);
    animation-timing-function: ease-in;
  }
  90% {
    transform: translate(0, 0) scale(1);
    animation-timing-function: ease-out;
  }
  100% {
    transform: translate(0, 0) scale(1);
  }
}
@keyframes og-shadow {
  0%,
  44% {
    opacity: 0.24;
    transform: scale(0.56);
  }
  27%,
  65%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  77% {
    opacity: 0.7;
    transform: scale(0.87);
  }
}
.og-receipts {
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  position: absolute;
  z-index: 2;
  gap: 4px;
  transform: translateX(-50%);
  max-width: calc(var(--cols) * 176px);
}
.og-recipient {
  min-width: 0;
  text-align: center;
  padding: 6px 3px 5px;
  border-radius: 12px;
  background: #0a172df7;
  box-shadow: 0 4px 11px #030c1a66;
  animation: og-appear 130ms ease-out;
}
.og-recipient .og-player {
  font-size: 13px;
  max-width: none;
}
.og-resources {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 3px;
}
.og-gain {
  display: flex;
  align-items: center;
  gap: 2px;
  animation: og-catch 240ms ease-out both;
}
.og-gain svg {
  width: 21px;
  height: 21px;
}
.og-gain b {
  color: #ffdf80;
  font-weight: 800;
}
@media (max-width: 365px) {
  .og-resources {
    gap: 2px;
  }
  .og-gain {
    font-size: 13px;
    gap: 1px;
  }
  .og-gain svg {
    width: 18px;
    height: 18px;
  }
  .og-recipient .og-player {
    font-size: 12px;
  }
}
.og-ping,
.og-flight {
  display: grid;
  place-items: center;
  position: absolute;
  top: 0;
  left: 0;
  width: 34px;
  height: 34px;
  border-radius: 50%;
}
.og-ping {
  border: 3px solid #ffe486;
  animation: og-ping 560ms ease-out forwards;
}
.og-flight {
  z-index: 3;
  box-shadow:
    0 3px 8px #0206177a,
    inset 0 0 0 1.5px #fff1bc;
  background: #0d1a30;
}
.og-flight svg {
  height: 24px;
  width: 24px;
}
.og-flight b {
  position: absolute;
  bottom: -5px;
  right: -5px;
  background: #ffedb5;
  color: #07162e;
  padding: 1px 4px;
  border-radius: 8px;
  font-size: 13px;
}
@keyframes og-ping {
  from {
    opacity: 1;
    transform: translate(-50%, -50%) scale(0.6);
  }
  to {
    opacity: 0;
    transform: translate(-50%, -50%) scale(1.7);
  }
}
@keyframes og-catch {
  from {
    opacity: 0;
    transform: scale(0.75);
  }
  65% {
    opacity: 1;
    transform: scale(1.14);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
@keyframes og-appear {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .og-show *,
  .og-show::before {
    transition: none !important;
    animation: none !important;
  }
  .og-show :is(.og-gain, .og-sum) {
    animation: og-appear 160ms ease-out !important;
  }
}

/* Countdown on the native Roll button. Leave the label and hit area intact. */
[data-auto-roll] {
  position: relative;
}
[data-auto-roll]::after {
  content: '';
  position: absolute;
  inset: auto 10% 4px;
  height: 3px;
  border-radius: 2px;
  background: #16424a;
  transform-origin: left;
}
@media (prefers-reduced-motion: no-preference) {
  [data-auto-roll]::after {
    animation: og-roll-countdown 1.8s linear forwards;
  }
}
@keyframes og-roll-countdown {
  to {
    transform: scaleX(0);
  }
}

.og-keep-turn:not([hidden]) {
  position: fixed;
  left: 50%;
  top: 30%;
  transform: translateX(-50%);
  z-index: 70;
  white-space: nowrap;
  background: #092e3a;
  border: 2px solid #fdd684;
  color: #fff1ce;
  box-shadow: 0 5px 20px #00192988;
  padding: 12px 18px;
  border-radius: 24px;
  font: 700 15px/1.3 system-ui;
  font-variant-numeric: tabular-nums;
}
`;function X(e,t,n,r=!1){let i=document.createElement(`dialog`);return i.className=`ll-pair`,i.setAttribute(`aria-labelledby`,`ll-sure-title`),i.innerHTML=`<h2 id="ll-sure-title">${y(e)}</h2>${t}
    <div class="ll-pair-actions"><button data-no>Cancel</button><button data-yes${r?` class="grave"`:``}>${y(n)}</button></div>`,document.body.append(i),i.showModal(),new Promise(e=>{i.onclose=()=>{i.remove(),e(i.returnValue===`yes`?i:void 0)},i.onclick=e=>{let t=e.target.closest(`button`),n=i.getBoundingClientRect(),r=e.clientX<n.left||e.clientX>n.right||e.clientY<n.top||e.clientY>n.bottom;t?i.close(t.hasAttribute(`data-yes`)?`yes`:``):r&&i.close()}})}var Z=async(e,t,n)=>!!await X(e,`<p>${y(t)}</p>`,n,!0);async function rt(e,t,n){let r=X(e,`<input aria-label="${y(e)}" maxlength="${n}" autocomplete="off" enterkeyhint="done" value="${y(t)}">`,`Save`),i=document.body.lastElementChild,a=i.querySelector(`input`);return a.focus(),a.select(),a.onkeydown=e=>{e.key===`Enter`&&!e.isComposing&&i.close(`yes`)},await r&&a.value.trim()}var it=`<details><summary>About this app</summary>
<p><a target="_blank" rel="noopener noreferrer" href="https://github.com/sergeykrasilnikov1/catan-web">Catan Web</a> is a separate browser app by sergeykrasilnikov1, based on work by Dillen Lim.
<a target="_blank" rel="noopener noreferrer" href="./licenses/catan-web.txt">MIT license</a>.
Offline Games checks the publisher’s files before opening the game. This library connects its local tabs over Wi-Fi.</p></details>`;function Q(e){let{edition:t,time:n,hook:r,detail:i}=w[e??`classic`],a=e?b[e].name:`Classic`;return`<div class="catan-facts"><b>${t}</b><span>${e?b[e].target:10} points</span>
    <span>~${n} min</span></div>
    <p>${y(r)}</p>
    <details><summary>${y(a)} rules · ${e?x(e):2}–4 Wi-Fi · ${S(e)} shared</summary>
      <p>${y(i)}</p>
      <p>The host picks the rules for everyone. Games save automatically on this phone. Larger groups may play longer.</p>
    </details>`}function at(){let e;try{e=V()}catch{return`<p>Device storage unavailable. Allow local storage to save games.</p>`}return e.length?`<section class="lib-saves"><h2>Resume game</h2>
   <p>Open the same game number on each phone. The host holds the full board. Each guest keeps their seat.</p>
   ${e.map(({id:e,table:t})=>{let n=`#`+y(e.slice(0,8)),r=t?.state?.gameState,i=r?.settings?.boardSetup,a=t?.scenario&&[`knights`,`watch`,`twin-isles`,`far-shores`].includes(t.scenario),o=r&&t?.scenario&&b[t.scenario].family===`Seafarers`&&(!i||r.players.length>4&&[`new-shores`,`pirate-islands`].includes(t.scenario));return`<article data-save="${y(e)}">${t?`<b>${y(t.title||`Catan`)} · ${n}</b>
       <p>${a?`Custom · `:o?`Legacy · `:``}${t.scenario?b[t.scenario].name+` · `:``}${t.role===`local`?`Shared phone`:t.role===`host`?`Host`:`Guest`}${t.name?` · `+y(t.name):``} · ${t.state?.gameState?y(t.state.gameState.phase.replaceAll(`_`,` `)):t.state?`Lobby`:`Seat pending`}</p>
       <small>${t.state?y(j(t.state).map(e=>e.name).join(`, `)):`Waiting for the host`} · ${new Date(t.saved).toLocaleString()}</small>
       <div><button data-role="resume">Resume</button><button data-role="rename">Rename</button>`:`<b>${n} · Damaged or incompatible save</b><div>`}
       <button data-role="delete">Delete</button></div></article>`}).join(``)}</section>`:``}function $(){return`<details class="lib-saves"><summary>Remembered phones</summary>
    <p>Pair by QR to remember this browser on a phone. Forgetting blocks its key until you allow pairing again. Saved seats stay locked to the original phone.</p>
    ${u().map(e=>`<article data-phone="${e.id}"><b>${y(e.name)} · ${e.id.slice(0,12)}</b>
      <small>${new Date(e.seen).toLocaleString()}</small><div><button data-role="${e.revoked?`allow`:`forget`}">${e.revoked?`Allow pairing`:`Forget and block`}</button></div></article>`).join(``)||`<p>No phones paired yet.</p>`}
    </details><details><summary>Wi-Fi history · UTC</summary><pre>${y(h().slice().reverse().join(`
`)||`No connections yet.`)}</pre></details>`}async function ot(e){let t=e.closest(`[data-phone]`).dataset.phone;if(e.dataset.role===`allow`)p(t);else if(await Z(`Forget this phone?`,`It is blocked in all games here until you allow it again.`,`Forget`))c(t);else return;let n=e.closest(`details`),r=document.createElement(`template`);r.innerHTML=$();let i=r.content.querySelector(`details`);i.open=!0,n.replaceWith(i)}async function st(c){document.title=r.title;let u,d,p=!1,h=!1,g=!1,_=!1,v=!1,x,C,w=`offline-games.catan.auto-roll`,T=`offline-games.catan.auto-end`,E=!0,O=!1;try{E=localStorage.getItem(w)!==`off`,O=localStorage.getItem(T)===`on`}catch{}let k=document.hidden;function j(){if(!d||!x||!g)return;let e=x.state?.gameState,t=c.querySelector(`[data-role=auto-roll]`);t.hidden=!e||e.status===`finished`,t.setAttribute(`aria-pressed`,String(E));let n=c.querySelector(`[data-role=auto-end]`);n.hidden=t.hidden||[`watch`,`knights`,`cities-knights`,`voyage`,`trade-wagons`].includes(x.scenario??``)||!!x.scenario&&`expedition`in b[x.scenario],n.setAttribute(`aria-pressed`,String(O));let r=!k&&!_&&!v&&!document.querySelector(`html[data-mending],dialog[open]`)&&!x.pendingAction&&(x.role!==`guest`||u?.linked),i=r&&O&&!n.hidden&&e?.phase===`action`&&!u?.reconnecting&&!u?.syncing&&e.players.every(e=>e.isConnected||e.isBot);d.postMessage({type:`auto-roll`,revision:r&&E&&e?.phase===`roll`?x.revision:0,endRevision:i?x.revision:0})}let M=new MutationObserver(j);M.observe(document.documentElement,{subtree:!0,attributeFilter:[`open`,`data-mending`]});let N=new AbortController,P=()=>{k=document.hidden,j()};document.addEventListener(`visibilitychange`,P,{signal:N.signal}),window.addEventListener(`pageshow`,P,{signal:N.signal}),window.addEventListener(`pagehide`,()=>{k=!0,j()},{signal:N.signal});let F=0,I=!1,R=``,z,V=e=>{let t=c.querySelector(`[role=status]`);t&&(t.textContent=e)};function U(e=!1){x=void 0,R=``,clearTimeout(z),u?.close(e),u=void 0,d?.postMessage({type:`auto-roll`,revision:0}),d?.close(),d=void 0,h=g=_=v=!1}let W=!1,G,K=async(t=``)=>{G?.disconnect(),U(!0),C=void 0;let i=await n(r);c.innerHTML=`<main class="lib-page"><div class="lib-bar">${e}</div><section class="lib-card">
      <h1>Catan Web</h1>
      ${i?`<div role="status" class="lib-error">${y(t)}</div>${at()}<h2>New game</h2>
      <div class="catan-modes" role="group" aria-label="Game mode">
        <button data-role="mode" aria-pressed="true">Classic</button>
        ${Object.entries(b).map(([e,t])=>`<button data-role="mode" data-mode="${e}" aria-pressed="false"><small>${t.family}</small>${t.name}</button>`).join(``)}
      </div>
      <section class="catan-guide" data-scenario-hint aria-live="polite">${Q()}</section>
      ${a()}${f(`catan-web`)}<button data-role="local">Pass one phone · 3–6 players</button>
      <p>${te}</p><p>The host taps <b>Pair a phone</b> for each guest. Guests tap <b>Ready</b>, then the host taps <b>Start game</b>.</p>`:`<p>Catan Web downloads with Offline Games. Keep this screen open until the update finishes.</p>
             <app-update></app-update><a href="./?share-update=1">Receive an update from another phone</a>`}
      ${i?$():`<div role="status" class="lib-error">${y(t)}</div>`}${it}
      </section></main>`;let o=c.querySelector(`app-update`);if(o){let e=()=>{o.getAttribute(`data-offline-ready`)===`true`&&(G?.disconnect(),n(r).then(e=>{e?K():c.querySelector(`.lib-error`).textContent=`Catan Web is missing. Update Offline Games from a phone with a newer build.`}))};G=new MutationObserver(e),G.observe(o,{attributes:!0,attributeFilter:[`data-offline-ready`]}),e()}};function q(){let e=c.querySelector(`[data-role=pair]`);if(!x||!e||v)return;j();let t=c.querySelector(`iframe`);t&&(t.inert=_||x.role===`guest`&&(!u?.linked||!!x.pendingAction)),e.hidden=_||!u||u.full||u.host&&(!g||!x.state);let n=u?.linked||0;if(_)return V(`Saving…`);if(R)return V(R);if(u?.reconnecting&&u.problem)return V(u.problem);if(u&&[`pairing`,`reconnecting`,`syncing`].includes(u.state))return V(l(u.state));if(!g&&h)return V(`Opening table…`);if(n&&x.pendingAction)return V(`Confirming move…`);if(n)return V(l(`connected`,n));if(x.role===`guest`)return V(`Pair with the host`);if(x.state?.gameState)return V((I?`Game restored · #`:`Game saved · #`)+x.id.slice(0,8));V(u?.host?`Waiting for players`:`Shared phone`)}function J(e){s(`Table save or restore failed`),v=!0,j(),_=!1,u?.close();let t=c.querySelector(`iframe`);t&&(t.inert=!0),c.querySelector(`[data-role=pair]`).hidden=!0,V(e instanceof Error?e.message:`The game could not be saved.`)}async function Y(e){if(h||x!==e)return;if(h=!0,r.files[0].sha256!==`5817bf5d51ca5ed17226e9e7ef1fabd47ba9fb01d1e27e0e178d976ab0a1ee88`)throw Error(`This build needs a compatible Catan release.`);let n=await t(r),i=e.scenario?(await ee(async()=>{let{scenarioFrame:e}=await import(`./frame-CmOPsVha.js`);return{scenarioFrame:e}},[],import.meta.url)).scenarioFrame:void 0;if(x!==e)return;if(!n)throw Error(`Update Offline Games before playing.`);let[a,o]=n,s=new MessageChannel;d=s.port1;let l=document.createElement(`iframe`);l.title=r.title,l.sandbox.add(`allow-scripts`),l.allow=`camera 'none'; microphone 'none'; geolocation 'none'; autoplay 'none'`,l.referrerPolicy=`no-referrer`;let f=crypto.randomUUID().replaceAll(`-`,``);l.srcdoc=`<!doctype html><html lang="en" class="bg-slate-900 text-slate-100"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; script-src 'nonce-${f}' blob:; form-action 'none'; base-uri 'none'">
      <style>${nt}
${i?.styles??``}</style></head><body class="bg-slate-900 min-h-screen antialiased"><div id="root"></div>
      <script type="module" nonce="${f}">${ue}
        ${tt}
        watchTable(document.getElementById('root'), throwDice);
      <\/script>
      <script type="module" nonce="${f}">${de}
${et}
${i?.code??``}
${le}<\/script></body></html>`,d.onmessage=t=>{if(x!==e||d!==s.port1||v)return;let n=t.data;try{if(n?.type===`snapshot`&&e.role!==`guest`)e.role===`local`&&e.state?.gameState?.status===`finished`&&n.state.gameState?.status===`initial_placement`&&Object.assign(e,A(`local`,``,``),{state:void 0}),u?.bindSeats(n.state),ae(e,n.state,n.request),F=n.boardVersion,u?.saved(),_&&n.flush?K():q();else if(n?.type===`applied`&&e.role===`guest`&&u?.current(n.token))oe(e,n.state,n.revision,n.actionId),u.viewSaved(),n.accepted&&u.applied(n.token);else if(n?.type===`rejected`&&e.role===`guest`&&u?.current(n.token)&&e.pendingAction&&n.actionId===e.pendingAction.id)H(e,e.state,e.revision,localStorage,{pendingAction:void 0}),u.viewSaved();else if(n?.type===`started`)g=!0,u?.host&&e.version&&e.state&&u.resume(),c.querySelector(`[data-loading]`)?.remove(),q();else if(n?.type===`error`)K(`Could not open the table. `+String(n.text).slice(0,160));else if(n?.type===`open`&&u?.host&&D(n.name)){if(e.channel&&e.channel!==n.name)throw Error(`Wrong saved room.`);e.channel=n.name}else u&&n?.type===`send`&&e.channel===n.name?u.publish(n.data):(n?.type===`closed`&&(!u||e.channel===n.name)||_&&n?.type===`empty`)&&K()}catch(e){J(e)}},l.addEventListener(`load`,()=>{x===e&&l.contentWindow?.postMessage({mode:e.role===`guest`?`join`:e.role,scenario:e.scenario&&{id:e.scenario,...b[e.scenario]},script:a,css:o,name:e.name,clientId:e.client,room:e.channel.slice(-6),saved:e.role===`guest`?void 0:e.state},`*`,[s.port2,a,o])},{once:!0}),c.querySelector(`.lib-session`).appendChild(l),q()}async function X(e){if(e.role!==`local`&&e.owner!==(await m()).id)throw Error(`This save belongs to a different phone identity.`);W||(U(),x=e,I=!!e.state?.gameState,c.innerHTML=`<main class="lib-session"><div class="lib-bar">
      <button data-role="leave">${ie(`back`)} Exit</button><span role="status">Opening table…</span>
      <button hidden data-role="auto-roll" title="Turn off to play a Knight before rolling">Auto roll</button>
      <button hidden data-role="auto-end" title="Count down when only player trades remain">Auto-end</button>
      ${ne(`catan-web`,{hidden:!0,again:e.role!==`host`})}</div>
      <div data-loading>Opening Catan Web…</div>
      <dialog><p></p><button data-role="choose">Save and exit</button><button data-role="stay">Stay</button></dialog>
      <dialog data-end-info><h2>Auto-end turns?</h2>
        <p>When only player trades remain, a 5-second countdown starts. Tap Keep turn or open Trade to cancel it.</p>
        <p>This applies to everyone playing on this phone.</p>
        <button data-role="enable-end">Turn on</button><button data-role="cancel-end">Cancel</button>
      </dialog></main>`,e.role!==`local`&&(u=new ce(e),u.changed=q,u.onProblem=t=>{e===x&&!v&&(R=t,q())},u.onOffline=e=>d?.postMessage({type:`offline`,client:e}),u.onEvent=(t,n,r,i)=>{if(x!==e)return;if(t.from===`host`&&t.payload?.type===`JOIN_REJECTED`){K(t.payload.reason||`The host declined the connection.`);return}let a=e.role===`host`&&t.payload?.type===`PLAYER_ACTION`?{client:t.payload.clientId,base:n,id:i}:void 0;d?.postMessage({name:e.channel,data:t,revision:n,token:r,actionId:i,request:a,boardVersion:F,result:a?L(e,a):void 0})},!u.host)?(u.onChannel=()=>void Y(e).catch(t=>{e===x&&K(t.message)}),u.resume()||await u.pair()):await Y(e))}return c.addEventListener(`click`,async e=>{let t=e.target.closest(`button[data-role]`);if(!t||p)return;p=!0;let n=t.dataset.role,a=c.querySelector(`dialog`);try{if(n===`mode`){C=t.dataset.mode;for(let e of c.querySelectorAll(`[data-role=mode]`))e.setAttribute(`aria-pressed`,String(e===t));c.querySelector(`[data-scenario-hint]`).innerHTML=Q(C),c.querySelector(`[data-role=local]`).textContent=`Pass one phone · `+S(C)+` players`}else if(n===`install`)t.disabled=!0,V(`Downloading from the publisher…`),await o(r,e=>V(`Saved `+e+` of `+r.files.length+` files.`)),await K();else if(n===`delete`||n===`rename`||n===`resume`){let e=t.closest(`[data-save]`).dataset.save;if(n===`delete`)await Z(`Delete this saved game?`,`It is gone from this phone for good, and the others may not be able to go on.`,`Delete`)&&(se(e),await K());else{let t=B(e);if(n===`resume`)await X(t);else{let e=await rt(`Name this saved game`,t.title,48);e!==void 0&&(t.title=e,H(t,t.state,t.revision),await K())}}}else if(n===`forget`||n===`allow`)await ot(t);else if(n===`auto-roll`){E=!E,j();try{localStorage.setItem(w,E?`on`:`off`)}catch{}}else if(n===`auto-end`&&!O)c.querySelector(`[data-end-info]`).showModal();else if(n===`cancel-end`)t.closest(`dialog`).close();else if(n===`auto-end`||n===`enable-end`){O=n===`enable-end`,t.closest(`dialog`)?.close(),j();try{localStorage.setItem(T,O?`on`:`off`)}catch{}}else n===`choose`?v||!g||!d||x?.role===`guest`?await K():(_=!0,a?.close(),q(),d.postMessage({type:`flush`}),z=window.setTimeout(()=>{_&&J(Error(`Could not confirm the final save. The previous checkpoint is still here.`))},6e3)):n===`leave`&&a?(a.querySelector(`p`).textContent=v?`The last update was not saved. Exit with only the previous checkpoint?`:x?.role===`guest`&&x.version?`Your seat is saved here. Rejoin the host from Resume game.`:`Return to the game list? Open this save to continue later.`,a.querySelector(`[data-role=choose]`).textContent=v?`Exit anyway`:x?.state?`Save and exit`:`Exit`,a.showModal()):n===`stay`?a?.close():n===`pair`?(R=``,await u?.pair(),q()):n===`local`?await X({...A(`local`,``,``),scenario:C}):(n===`join`||n===`host`)&&re(n===`host`,`catan-web`)&&await X({...A(n===`join`?`guest`:`host`,i(c),(await m()).id),scenario:n===`host`?C:void 0})}catch(e){let r=e instanceof Error?e.message:`Could not open the game.`;n===`pair`||n===`install`?(t.disabled=!1,V(n===`install`?`Could not install. Connect to the internet and retry. `+r:r)):await K(r)}finally{p=!1}}),await K(),()=>{W=!0,N.abort(),M.disconnect(),G?.disconnect(),U(!0)}}export{st as mountExternal,ot as phoneAction,$ as remembered};