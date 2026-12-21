# Words

This is how Last Light talks to players. Write it like the text on a board game box: short, plain, and in the voice of a ship's officer. Use real naval and military words that people know from films, like **Fire**, **Return fire**, **Hold fire**, **Full speed** and **Direct hit**. Never use words we made up. Each thing has one name, and it's the same everywhere: rules, buttons, the replay and the scoreboard.

Code can keep its old identifiers (`lift`, `winch`, `beat`, `tender`). Only what players see changes.

## Voice

- Talk to the player as "you", and use contractions.
- Say what happened, not how the engine works. Write "Red returns fire. Your guns are down.", not "Return volley resolved on beat 2."
- Keep it short. A button is one or two words. A card is one sentence.
- Sound like a ship's officer giving orders and reports: "Guns down", "Direct hit", "Capture failed", "All ships, make way".
- Count turns the way people do: 1st, 2nd, 3rd, 4th.
- Don't use abbreviations players have to learn, like VP or Ti. Icons do that job: a bolt for energy, a bar for titanium and a star for points.

## Names

| Say | Not | Notes |
| --- | --- | --- |
| captain | player, seat | |
| ship, your ship | flagship | |
| landing craft (same word for one or more) | tender, dinghy, boat | Small and unarmed. It carries bots ashore. |
| bots, crew | workers | |
| engine, hold, crane, guns | rooms, stations, Winch | Call them **systems** when you need one word for all of them. |
| Hold position | Stay | |
| sail one leg | route, hop, site | A **leg** is one step along a route. |
| Full speed | Boost | Two legs, using the engine. |
| Capture | Lift | At an outpost. |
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
| points | VP | |
| card | objective | |
| upgrade | module | |
| back, middle, front | aft, mid, fore, deck slot | Upgrade slots. |
| Supercharger | Capacitor bank | |
| Grappling hooks | Heavy crane | |
| map | chart | |
| Ready | Seal orders | |
| Ask the first mate | Use suggested move | |
| Intel | Ship intel, fleet readings | |
| Scoreboard | Fleet standings | |
| Battle report | Round log, Last round log | |
| Menu | Voyage menu | |
| New game | New voyage | |
| save | checkpoint | |

**Cards:** Light the beacon · New lens (was Replacement lens) · First strike (was Broadside) · Raid · Hold the strait (was Strait watch) · Refit (was Shipyard) · Secure a region (was Claim a region) · Last light.

**Places need real names.** The map shows "Station 2×" and "Inner 2×" over and over. Give every place its own name and an icon for what it makes, like "Gull Rock" with an energy icon or "Saltworks" with a titanium icon. Double outposts get a gold ×2.

## Screen text

These are today's strings and what they become. A lot of them disappear in the new screen ([game screen](naval-game-screen.md)) because you do the thing instead of reading about it.

| Today | New |
| --- | --- |
| Tap a lit site to sail | Gone. You drag your ship. |
| Lift, Lift at X | Capture X, or Light the lamp |
| Winch broken, Guns broken, Guns offline | Crane down, Guns down |
| Beat 2 · 2 energy | 2nd, with two energy cells lit |
| Capture on beat 3 | Captured 3rd |
| 1 energy per activation | Gone. Each system shows its energy cell. |
| No action completes on this beat. | Gone. Empty turns are skipped. |
| Crew & build | Gone. Drag bots, and tap a slot to build. |
| New tender · 3 titanium | Landing craft · 3 |
| Record Stay for X | X holds position |
| The fleet reveals its orders and sails. | Orders are in. All ships, make way. |
| Sealed | Ready |
| Choose a flagship | Choose your ship |
| Leave this voyage? | Leave this game? |
| Sea passage | Open water |
| Opening waters | Set sail. No card this round. Get your outposts working. |

**Warnings** appear as a small red marker on the map where the problem is, not as a list:

| Today | New |
| --- | --- |
| A Lighthouse Lift cannot score this card. | The lamp won't score this card. |
| Keep enough delivery cargo after activating your rooms. | Not enough cargo for this card. |
| There is nothing to capture here. | Nothing to capture here. |
| The Lift needs beat 5. The round ends at four. | Too late. This capture would finish after 4th. |
| Your target tender must finish at the same site as your flagship. | That landing craft won't be in range. |
| A ship at Home is protected. Your target must sail out and finish in range. | Ships in their home port can't be hit. |
| Your target must sail into gun range for this shot to land. | Only hits if they end up where you are. |
| Your Guns are too slow to fire this round. | Too late. Your guns won't get a shot off. |
| Finish at a site you own to build. | You can only build at a place you own. |

**Battle report lines:**

| Today | New |
| --- | --- |
| Red fired at Blue's Winch. | Red fires on Blue's crane. Direct hit. Crane down. |
| Blue returned fire at Red's Guns. | Blue returns fire. Red's guns are down. |
| Red fired at Blue's Guns and missed. | Red fires on Blue, but Blue isn't there. |
| Blue's armor stopped a hit on its Winch. | Blue's armor takes the hit. |
| (new) | Red salvages 1 energy. |
| Gold captured X. | Gold captures X. |
| (failed capture) | Gold's capture of X fails. |
| Gold's tender was towed Home with its bots. | Gold's landing craft is hit and heads home. |

## How to play

The in-game guide should be the nine rules from [the rulebook](naval-game-rules.md), close to word for word, each with its picture, plus the opening tip. The current guide still mentions towing, which no longer exists.
