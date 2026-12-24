# Words

This is how Last Light talks to players. Write it like the text on a board game box: short, plain, and in the voice of a ship's officer. Use real naval and military words that people know from films, like **Fire**, **Return fire**, **Hold fire**, **Full speed** and **Direct hit**. Never use words we made up. Each thing has one name, and it's the same everywhere: rules, buttons, the replay and the scoreboard.

Code can keep its old identifiers (`lift`, `winch`, `beat`, `tender`). Only what players see changes.

## Voice

- Talk to the player as "you", and use contractions.
- Say what happened, not how the engine works. Write "Red returns fire. Your guns are down.", not "Return volley resolved on beat 2."
- Keep it short. A button is one or two words. A report line is one sentence.
- Sound like a ship's officer giving orders and reports: "Guns down", "Direct hit", "Capture failed", "All ships, make way".
- Count turns the way people do: 1st, 2nd, 3rd, 4th.
- Don't use abbreviations players have to learn, like VP or Ti. Icons do that job: a bolt for energy, a bar for titanium, a red gem for rubies and a strongbox for your vault.

## Names

| Say | Not | Notes |
| --- | --- | --- |
| captain | player, seat | |
| flagship | mothership, main ship | The captain's own ship. It never sinks. Say "your ship" when there's no doubt. |
| vessel, fleet | unit | A **vessel** is anything you build at your home port. Your **fleet** is your flagship and your vessels. |
| landing craft (same word for one or more) | tender, dinghy, boat | Small and unarmed. It carries bots ashore. |
| patrol boat | fast boat, gunboat | Hunts vessels. Don't call it a gunboat, which is a flagship. |
| submarine, sub | U-boat | |
| ROV | drone, miner | Tap **Send ROV** to have a bot dive at a reef for one round. |
| sunk | destroyed, killed | "Direct hit. Landing craft sunk." |
| torpedo, laser | | Guns and torpedoes fire titanium straight from the hold. A laser runs on energy. |
| 10 titanium a shot | shells, ammo, munitions | There's no ammo to buy or count. |
| Weapons free, Hold fire | auto-fire, passive | The switch on a patrol boat or submarine. |
| ruby, rubies | crystal, gem | The rare cargo. A red gem icon. |
| reef | mine, deposit | Where ROVs mine rubies. Don't call a reef a mine: the mines are on the islands. |
| ruby mine | | Every island has one. Assign a bot to mine two rubies per round. |
| vault | bank, treasury, score | Where your rubies count, in your home port. "12 rubies home." |
| aboard | cargo, in transit, carried | Rubies on a ship. "Gold has 3 rubies aboard." |
| take | steal, plunder, loot | "Landing craft sunk. Gold takes 3 rubies." Flagships keep their cargo when hit. |
| keeper | lamp owner, holder | Whoever lit the lamp last. The keeper can station one miner there. |
| shore guns | turret, coastal defense, base defense | Every home port has them. They fire on rival flagships that sail in. |
| Raid the vault | steal, rob, loot | A flagship's crane in a rival's home port, after the ceasefire. |
| sonar | detector, radar | |
| weight, thrust | mass, power | "Too heavy for full speed." |
| generator | reactor, power plant | It's on your flagship. Don't confuse it with a power station. |
| repair bill | repair cost | |
| ceasefire | peace, grace period, safe rounds | "Ceasefire. Guns free in round 4." |
| path, level | tech, tier, tree | "Gunnery, level 2." Say "upgrade" for one level. |
| Short, Standard, Long | Quick, Campaign | Game lengths. |
| bots, crew | workers | |
| engine, hold, crane, guns | rooms, stations, Winch | Call them **systems** when you need one word for all of them. |
| Hold position | Stay | |
| sail one leg | route, hop, site | A **leg** is one step along a route. |
| Full speed | Boost | Two legs, using the engine. |
| Capture | Lift, Flag | At an outpost. |
| Light the lamp | Lift, deliver | At the lighthouse. |
| turn, 1st to 4th | beat | "You act 2nd." "Captured 3rd." |
| Too late | too slow | |
| disable, disabled, down | break, broken, offline | "Direct hit. Crane down." |
| Return fire | shoot back, answer | |
| Salvage | plunder | |
| scrapyard | Yard | Makes titanium. |
| power station | Station | Makes energy. |
| outpost | port, site, berth | An outpost has room for three bots. |
| frontier | reach | The region between two bays. |
| inner sea, island | Inner Isle | |
| home port, home | Home | |
| rubies home | points, VP, score | How you win. |
| upgrade | module, refit | |
| Grappling hooks | Heavy crane | |
| scoreboard | leaderboard, standings | The strip across the top with every captain's rubies home and aboard. |
| map | chart | |
| Ready | Seal orders | |
| Ask the first mate | Use suggested move | |
| Intel | Ship intel, fleet readings | |
| Battle report | Round log, Last round log | |
| Menu | Voyage menu | |
| New game | New voyage | |
| save | checkpoint | |

**Cards and points are gone.** Rubies in the vault are the score. Don't bring back card names like Light the beacon, Raid or Last light as goals. "Raid" now only means raiding a vault.

**Upgrades:** Quick loaders, Rangefinder, Laser · Turbine, Bigger generator, Damage control · Armor plating, Heavy plating, Hardened hulls · Grappling hooks, Assault boats, Garrison · Better tools, Bigger outposts, Second slipway · Sonar, Long-range sonar, Listening posts · Quiet running, Torpedo factory, Wolfpack. The old slot upgrades Bunks, Supercharger, Workshop and Smelter are gone, and so are the back, middle and front slots.

**Places need real names.** The map shows "Station 2×" and "Inner 2×" over and over. Give every place its own name and an icon for what it makes, like "Gull Rock" with an energy icon or "Saltworks" with a titanium icon. Double outposts get a gold ×2.

## Screen text

These are today's strings and what they become. A lot of them disappear in the new screen ([game screen](naval-game-screen.md)) because you do the thing instead of reading about it.

| Today | New |
| --- | --- |
| Tap a lit site to sail | Gone. You drag your ship. |
| Lift, Lift at X | Capture X, Light the lamp, or Raid the vault |
| Winch broken, Guns broken, Guns offline | Crane down, Guns down |
| Beat 2 · 2 energy | 2nd, with two energy cells lit |
| Capture on beat 3 | Captured 3rd |
| 1 energy per activation | Gone. Each system shows its energy cell. |
| No action completes on this beat. | Gone. Empty turns are skipped. |
| Crew & build | Gone. Drag bots, tap your home port to build, and tap Upgrades to fit a flagship upgrade. |
| New tender · 3 titanium | Landing craft · 30 |
| Record Stay for X | X holds position |
| The fleet reveals its orders and sails. | Orders are in. All ships, make way. |
| Sealed | Ready |
| Choose a flagship | Choose your flagship |
| Leave this voyage? | Leave this game? |
| Sea passage | Open water |
| Opening waters | Ceasefire. Claim what you can. Guns free in round 4. |
| (new) | Ceasefire over. Guns free. |
| (new) | Bring 14 rubies home to win. |
| (new) | Too heavy for full speed. |
| (new) | Fix now · 20, or the crew has it back in 1 round. |

**Warnings** appear as a small red marker on the map where the problem is, not as a list:

| Today | New |
| --- | --- |
| A Lighthouse Lift cannot score this card. | Gone. There are no cards. |
| Keep enough delivery cargo after activating your rooms. | Gone. There are no cards. |
| There is nothing to capture here. | Nothing to capture here. |
| The Lift needs beat 5. The round ends at four. | Too late. This capture would finish after 4th. |
| Your target tender must finish at the same site as your flagship. | That landing craft won't be in range. |
| A ship at Home is protected. Your target must sail out and finish in range. | Ships in their home port can't be hit. |
| Your target must sail into gun range for this shot to land. | Only hits if they end up where you are. |
| Your Guns are too slow to fire this round. | Too late. Your guns won't get a shot off. |
| Finish at a site you own to build. | Upgrades are fitted at a place you own. |
| (new) | Not enough energy to sail that far. |
| (new) | Can't fire during the ceasefire. |
| (new) | The lamp can't be lit until the ceasefire ends. |
| (new) | Their shore guns will fire on your crane. |
| (new) | Spending this ruby drops you below 14. |

**Battle report lines:**

| Today | New |
| --- | --- |
| Red fired at Blue's Winch. | Red fires on Blue's crane. Direct hit. Crane down. |
| Blue returned fire at Red's Guns. | Blue returns fire. Red's guns are down. |
| Red fired at Blue's Guns and missed. | Red fires on Blue, but Blue isn't there. |
| Blue's armor stopped a hit on its Winch. | Blue's armor takes the hit. |
| (new) | Red salvages 30 titanium. |
| (new) | Torpedo! Gold's landing craft is sunk. |
| (new) | A Red submarine is spotted at X. |
| (new) | Gold lights the lamp and takes 4 rubies. |
| (new) | Your patrol boat sinks Red's submarine. |
| (new) | Direct hit. Blue’s guns are down. |
| (new) | Red's submarine sinks Gold's landing craft and takes 3 rubies. |
| (new) | Blue's shore guns fire. Red's crane is down. |
| (new) | Red raids Blue's vault for 2 rubies. |
| (new) | Gold brings 12 rubies home. |
| (new) | Blue has 13 rubies home. One more wins. |
| (new) | Gold has 14 rubies home. Gold wins. |
| Gold captured X. | Gold captures X. |
| (failed capture) | Gold's capture of X fails. |
| Gold's tender was towed Home with its bots. | Direct hit. Gold's landing craft is sunk and heads home for repairs. |

## How to play

Write each illustrated page as an answer to a question a new captain would ask. Start with how to win, then walk through the first orders. Use the current game's target when saying how many rubies win. [The ten rules](naval-game-rules.md#the-game-in-ten-rules)
