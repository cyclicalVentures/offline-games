# Maps

**The Reaches** is the map for the fleet rules, for 2 to 4 captains, in a Short, Standard or Long game. **Tern Sound**, for exactly four captains, and the four small maps belong to the older rules and leave the map picker until they're converted. The map explorer uses the same places, routes and starting crews as the game, and it works offline. [Explore the fleet map](https://cyclicalventures.github.io/offline-games/docs/map-study.html)

## What makes a map fun

1. **Every seat is equally good.** The bays are identical, just turned around the map, so every home port has the same distances. Nobody should lose the game at setup.
2. **Enough to go around.** A map is only as big as what captains can reach. On Tern Sound a ship on its own reached about 4 places a game, and each captain ended with about 3 outposts. With landing craft, a captain reaches about 11. Plan on about 8 outposts per captain.
3. **Regions, like continents.** Group outposts into named regions of 3 or 4: a home bay that's safe to build in, a frontier between each pair of neighbors, and a center everyone wants. Your color spreading across a region should mean something, so a card scores it.
4. **Safe at the back, contested at the front.** Home is safe and repairs there are free. Your bay is a few legs from any rival, the frontiers sit between neighbors, and the inner sea is open to everyone. Every round, each captain chooses how much risk to take.
5. **Places where ships meet.** You can only fire at ships in the same place, so a big map funnels traffic together: a gold strait in each frontier, a ring around the lighthouse, and the lighthouse itself.
6. **Two ways in.** Every outpost outside a bay has at least two routes in. A defender can't block the only way in, and a raided captain always has a way back. Only home ports are dead ends, and they're safe by rule.
7. **Readable at a glance.** No routes cross, and every leg counts the same. Captains should be able to count distances by eye, because turn order depends on them.
8. **The fight is never far from home.** The lighthouse is at most two full-speed moves from home, so a ship that heads home for free repairs is soon back in the action.

## The Reaches

A Risk-sized map that grows with the table. Each captain adds a home bay, a frontier to the next bay clockwise, an island in the inner sea and a reef. With four captains that makes 41 places, 32 of them outposts in nine regions, with 31 places for three captains and 21 for two. Your flagship fights and races for the cards, while your vessels spread your flag, hunt and mine rubies.

| Region | Outposts and starting crews | Each bot produces per round |
| --- | --- | --- |
| **Bay** (one per captain) | Your scrapyard (yours, 2 bots), a power station (2 neutral bots), a second scrapyard (1 neutral bot) and an empty power station in the cove at the mouth of the bay. Plus your home port. | 10 titanium or 5 energy |
| **Frontier** (one per captain, between neighboring bays) | A scrapyard nearer the bay before it clockwise, a power station nearer the bay after it, and an outer island scrapyard at the edge of the map. All empty. | 20 titanium or 10 energy |
| **Inner sea** | One island power station per captain, in a ring around the lighthouse. All empty. | 20 titanium or 10 energy |
| **Reefs** (not a region) | One per captain, on the ring between two neighboring islands. Nobody owns a reef. An ROV that ends a round there mines 1 ruby. | |

**Routes** (68 with four captains).
- **In each bay:** home to the scrapyard, the power station, the second scrapyard and the cove. Scrapyard to power station. Power station to second scrapyard. Second scrapyard to cove.
- **Leaving a bay:** each cove links to the nearest outpost of the frontier on either side.
- **In each frontier:** the scrapyard and power station are joined by a gold strait. Both link to the outer island and to the inner-sea island behind them.
- **In the inner sea:** each island links to the lighthouse and to the reef on either side of it. So the ring runs island, reef, island, reef all the way round.

**Distances from any home port, with four captains.**

| Legs | What you can reach |
| ---: | --- |
| 1 | Your four bay outposts |
| 2 | The nearest outpost of each neighboring frontier |
| 3 | Both outer islands beside you, the far outposts of those frontiers, and the two inner-sea islands behind them |
| 4 | The lighthouse, both neighbors' coves, and three of the four reefs |
| 5 | The other two inner-sea islands, and the far outposts of both neighbors' frontiers |
| 6 to 10 | The last reef, and deeper into a rival's bay. Raiding a bay is an expedition. |

**Layout for four captains.** Coordinates run from 0 to 100, with x to the right and y down, and the lighthouse at (50, 50). Bay 1 is bottom left. Turn each position 90° clockwise for the next bay, which maps (x, y) to (100 − y, x). At these positions no routes cross, and no two places are closer than 11 units.

| Place in bay 1's quarter | Position |
| --- | --- |
| Home port | (15, 85) |
| Starting scrapyard | (3, 80) |
| Power station | (20, 97) |
| Second scrapyard | (27, 88) |
| Cove | (31, 71) |
| Frontier scrapyard (the frontier clockwise from bay 1) | (9, 60) |
| Frontier power station (same frontier, nearer bay 2) | (9, 40) |
| Outer island (same frontier) | (3, 50) |
| Inner-sea island (behind that frontier) | (30, 50) |
| Reef (between that island and the next one clockwise) | (40, 40) |

**Fewer captains.** Space the bays evenly around the lighthouse, turning 120° for three captains and 180° for two. Each reef sits on the ring halfway between its two islands, a little toward the lighthouse. With two captains, both frontiers lie between the two bays, and the two reefs sit on either side of the lighthouse, so the ring is still island, reef, island, reef. Every home port still has the same distances.

## Fleet rules in simulation

These figures come from a Python prototype of the fleet rules. Four kinds of scripted captain played each other: a builder, a fighter, a cautious captain and one that plays like the first mate. Every seating order was played, 240 games for four captains and 60 for two. Scripted captains aren't people. They left 200 to 300 titanium unspent by the end and were slow to ferry crew, so trust the trends more than the exact win shares.

**Length.** Fights only start once the ceasefire is over and fleets have met. In every length, the first third of the game had almost no raids or hits. Ten rounds ends just as the fighting arrives.

| Four captains | Short (10) | Standard (14) | Long (18) |
| --- | ---: | ---: | ---: |
| Leader at half-time wins | 85% | 56% | 36% |
| Outposts raided per game | 7.5 | 18.6 | 29.9 |
| Flagship systems hit per game | 3.8 | 7.1 | 10.9 |
| The last round changes the winner | 19% | 14% | 14% |
| Upgrade levels per captain at the end | 5.8 | 7.9 | 10.1 |
| Paths at level 3 per captain at the end | 0.3 | 0.6 | 1.1 |

**Map size.** About half the outposts are claimed by the end of round 4, and about four in five by the end of the game. A version with two more outposts per captain left a quarter of them empty after 14 rounds and had no more raids. Crew, not islands, is what's short: captains held 6 or 7 outposts but had bots working at only 3 or 4 of them. So the Reaches stays this size.

**What each change did** (Standard, four captains, unless it says otherwise):

- **Salvage equal to the repair bill.** A hit paid about 24 titanium on average, against 10 to fire. The half-time leader won 49% of games, against 47% with a flat 10 titanium, so it doesn't let leaders run away. Halving it made little difference.
- **Ceasefire.** On its own it changed little, because scripted captains didn't fight in the first three rounds anyway. It guarantees people the same.
- **Lighthouse rubies.** When they were there from round 1, the fastest flagship took most of them. Opening them after the ceasefire moved the first fight a round earlier. But the aggressive captain did better with them, because everyone else sailed into one spot where it was waiting. With two captains, it won 60% of games with the rubies and 45% without.
- **Last light at half value.** With the ceasefire and the rubies, Last light at full value changed the winner in 49% of games, at three-quarters in 40%, and at half in 19%.
- **A richer start** (100 titanium and 60 energy, and upgrades at 20, 40 and 70). Captains had 3.2 upgrade levels by round 4 instead of 1.3.
- **Energy.** When power stations made as much as scrapyards, captains ended with 270 to 450 energy unspent. At half, it's 100 to 200.
- **Thrust.** With a lower starting thrust, the Gunboat's armor left it unable to go full speed, and Gunboat captains won far less often. A bare flagship now has three times its weight in thrust.

## Fleet edition balance audit

The shipping engine played **1,260 games** on the Reaches. The four scripted styles were a builder, fighter, cautious captain and first mate. Every ordered selection of styles was seated at each table size. Flagship types rotated with the seed. Each four-captain length used 240 games over ten seeds, three captains used 120 over five seeds and two used 60 over five. Run `node --import tsx scripts/audit-naval.ts --fleet` to reproduce the sweep.

| Captains | Length | Half-time leader won | Raids/game | Flagship systems disabled/game | Vessels sunk/game | Last round changed the winner | Upgrade levels/captain | Level 3 paths/captain |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | Short | 93.33% | 5.68 | 1.50 | 2.27 | 0.00% | 6.65 | 0.47 |
| 2 | Standard | 63.33% | 10.57 | 3.77 | 4.83 | 6.67% | 8.96 | 0.93 |
| 2 | Long | 56.67% | 16.97 | 5.48 | 9.17 | 5.00% | 11.16 | 2.08 |
| 3 | Short | 78.33% | 8.90 | 2.48 | 2.96 | 6.67% | 6.65 | 0.40 |
| 3 | Standard | 46.67% | 15.42 | 6.20 | 8.54 | 14.17% | 8.34 | 0.74 |
| 3 | Long | 70.83% | 20.57 | 10.30 | 14.03 | 20.00% | 9.61 | 1.71 |
| 4 | Short | 82.92% | 12.20 | 3.28 | 4.78 | 6.67% | 6.78 | 0.46 |
| 4 | Standard | 37.92% | 17.67 | 9.25 | 11.12 | 12.92% | 7.78 | 0.82 |
| 4 | Long | 36.67% | 26.24 | 12.82 | 18.27 | 10.00% | 9.42 | 1.47 |

**Standard, four captains.** The half-time leader won **37.92%**, about 18 percentage points below the prototype’s 56%. There were **17.67 raids** against 18.6 in the prototype. The last round put a different captain in first in **12.92%** against 14%. Flagships lost 9.25 systems per game against 7.1. The ships finished with 7.78 upgrade levels and 0.82 maxed paths per captain against 7.9 and 0.6.

| Captains, Standard | Unique places visited by each captain | Neutral outposts at finish | Unspent titanium/captain | Energy/captain | Win share by seat | Win share by flagship: Gunboat / Cutter / Tug / Trader |
| ---: | --- | ---: | ---: | ---: | --- | --- |
| 2 | 13.15 / 13.08 | 1.72 | 32.71 | 109.15 | 41.67 / 58.33% | 28.33 / 31.67 / 16.67 / 23.33% |
| 3 | 14.88 / 14.88 / 14.92 | 3.21 | 35.29 | 108.04 | 35.83 / 30.83 / 33.33% | 20.00 / 26.67 / 21.67 / 31.67% |
| 4 | 15.11 / 15.24 / 15.13 / 15.13 | 4.91 | 35.06 | 104.74 | 25.21 / 25.00 / 26.88 / 22.92% | 24.17 / 19.58 / 18.13 / 38.13% |

The four-captain Standard fleets averaged **35.06 unspent titanium** against the prototype’s 200–300. They spent more at the home port and ferried bots to existing flags. The Trader took 38.13% of the win credit. In Short four-captain games, raids ran high (12.20 against 7.5) and the final round changed the winner much less often (6.67% against 19%). These differences warrant table play. The published playtest knobs retain the rulebook values.

A raid changes a rival flag. Repeated captures of one outpost count separately. The half-time statistic counts a win when any captain tied on points at halfway is among the final winners. In Standard four-captain games with a sole halfway leader, that captain won 30.65% of 199 games. The last-round statistic compares the leader after the penultimate round with the final standings, applying the outpost tiebreak both times. It counts a change when the two winner sets have no captain in common. Counting all changes to that set, including a shared win becoming a sole win, gives 14.17% at four. Seat and hull shares divide shared wins equally.

## Earlier Reaches results

These come from the older rules, before fleets, rubies and the tech tree.

**Old names in the results below.** These simulation write-ups use the game's earlier names: Lift means capture or light the lamp, a beat is a turn, Boost is full speed, a tender is a landing craft, the flagship is your ship, VP are points, a Yard is a scrapyard, a Station is a power station, a reach is a frontier, a berth is a spot for one bot, a module is an upgrade, and the Winch is the crane. The cards Broadside, Strait watch, Shipyard, Claim a region and Replacement lens are now First strike, Hold the strait, Refit, Secure a region and New lens.

### Why landing craft and ten rounds

These figures come from a prototype engine with the v4 combat rules, played by four identical computer captains, 40 games per row. Two- and three-captain results follow the table. Every captain ran tenders with the same simple helper, which claims the nearest open outpost and staffs empty ones.

| Setting | Sites each captain touches | Outposts still neutral at the end (of 32) | Raids per game | Hits per game | Halfway leader wins |
| --- | ---: | ---: | ---: | ---: | ---: |
| No tenders, 8 rounds | 7.0 | 10.3 | 2.1 | 5.3 | 85% |
| Build tenders, 8 rounds | 8.8 | 5.6 | 4.4 | 5.4 | 90% |
| Start with a tender, 8 rounds | 10.4 | 4.9 | 4.6 | 4.4 | 83% |
| Build tenders, 10 rounds | 11.0 | 3.7 | 9.8 | 6.3 | 63% |
| **Start with a tender, 10 rounds** | **11.4** | **2.5** | **11.1** | **7.9** | **70%** |
| Build tenders, 12 rounds | 12.4 | 2.4 | 17.3 | 7.5 | 60% |

- **More pieces fill the map. More rounds bring the fights.** In 8 rounds, a starting tender covers about as much as building tenders over 10. But only the extra rounds give captains time to turn on each other. Raids more than double, and a halfway leader is much less safe.
- **12 rounds adds little.** Coverage barely grows, and it costs another 10 minutes.
- **Big maps trade shots for raids.** Ships meet less often than on compact charts, which had about 11 hits a game. But with 11 raids, the Reaches has more hostile action overall: about 19 a game against 13 on Open Sea.
- **Newer captains keep up.** When two of the four captains followed the phone's suggested moves, they took 28% of the win credit per seat, against 23% for the others.
- **Watch titanium.** Captains ended with 35 to 43 unspent titanium. The prototype has no modules to buy, so the real game should spend more. If titanium still piles up, allow two builds a round. Halving reach production didn't help: 33 unspent instead of 34 in an 8-round game.
- **Tenders were rarely shot**, under one a game. The computer captains don't hunt them, but people chasing each other's tenders will add fights.

**Two and three captains** (start with a tender, 10 rounds, 60 games each):

| Captains | Locations | Outposts each captain holds at the end | Still neutral | Raids per game | Seat win shares |
| ---: | ---: | ---: | ---: | ---: | --- |
| 2 | 19 | 7.2 of 16 | 1.6 | 6.5 | 56% / 44% |
| 3 | 28 | 7.2 of 24 | 2.3 | 8.6 | 29% / 42% / 29% |

The chart fills up just as well at every table size. Two-captain games are fine for testing rules, but they're decided early: the halfway leader won 98% of games between identical computer captains. With no third captain to turn on the leader, catching up is hard. Balance the game at four.

The prototype also used an older card set (Harbor master instead of Shipyard, Claim a region instead of Strait watch), and it repeats the shuffled deck to fill longer games. These numbers compare settings with each other. Only a table playtest will show how people play.

## Reaches audit with upgrades and landing craft

The ten-round game and the in-app suggested orders played 120 seeds at each table size. Each seed ran once per ordered assignment of distinct hulls to seats. This gave every hull equal representation and produced 7,200 games under the published one-build rule.

| Captains | Games | Distinct sites visited by each seat | Neutral outposts at finish | Raids/game | Flagship hits/game | Tender hits/game | Unspent titanium/captain |
| ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 2 | 1,440 | 14.18 / 14.18 | 0.62 of 16 | 30.01 | 2.95 | 0.00 | 12.94 |
| 3 | 2,880 | 15.89 / 15.89 / 15.89 | 0.88 of 24 | 33.90 | 4.92 | 0.10 | 17.15 |
| 4 | 2,880 | 16.55 / 16.54 / 16.55 / 16.55 | 1.02 of 32 | 39.46 | 7.38 | 0.17 | 19.34 |

A visit includes the flagship, its intermediate Boost stop and either tender. A raid counts each time an enemy flag changes hands, including repeat captures of the same port. Hits are shots that landed, including armor stops and return fire.

| Captains | A round-five leader won | Sole leader won when there was one | Win share by seat | Gunboat | Cutter | Tug | Trader |
| ---: | ---: | --- | --- | ---: | ---: | ---: | ---: |
| 2 | 89.72% | 75.08% of 594 | 50.00 / 50.00% | 26.39% | 26.39% | 36.11% | 11.11% |
| 3 | 67.50% | 50.00% of 1,500 | 33.33 / 33.33 / 33.33% | 22.48% | 23.32% | 38.58% | 15.63% |
| 4 | 60.69% | 49.82% of 1,084 | 25.00 / 25.07 / 25.00 / 24.93% | 16.25% | 21.04% | 42.01% | 20.69% |

The first leader column counts a win if any captain tied for the VP lead after round five wins or shares the final chart. Final standings use outposts to break VP ties. Seat and hull shares split a shared win evenly. At four the seats finished within 0.14 percentage points of each other. The Tug took 42% of the win credit and tenders drew fewer than one hit per game at all three sizes. The two-phone game also favored early leaders. These are results for the suggestion policy. Human tables may aim at tenders, defend a bay or contest the Lighthouse differently.

### Trial with two builds

Four-player games finished close to the 20-titanium threshold, so the audit replayed the same 7,200 setups with an optional second purchase. It sealed both purchases before movement and used the same crew and module priorities for the second, after reserving the first purchase’s cost. Both resolved at the normal build step after income and repairs, under the usual ownership and affordability checks.

| Captains | Unspent titanium, one → two builds | Purchases/captain | Fitted slots/captain | Raids/game | Flagship hits/game |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 12.94 → 11.06 | 4.71 → 5.45 | 2.93 → 2.96 | 30.01 → 30.03 | 2.95 → 2.99 |
| 3 | 17.15 → 15.23 | 4.24 → 4.99 | 2.72 → 2.88 | 33.90 → 33.98 | 4.92 → 5.12 |
| 4 | 19.34 → 17.43 | 3.83 → 4.53 | 2.48 → 2.74 | 39.46 → 39.92 | 7.38 → 7.60 |

Two builds spent about two more titanium per captain. At four, the Tug's win share fell from 42.01% to 32.22% and the Trader's rose from 20.69% to 37.64%. The published game keeps one build per round. Reproduce the full comparison, including both variants’ halfway, seat and hull results, with `node --import tsx scripts/audit-naval.ts --chart=reaches --seeds=120 --builds=compare`.

## Tern Sound

Four sheltered bays surround a chain of rich outposts. Home is safe, and the rest of a bay is easy to defend because there's only one way in. An invader has to sail through the mouth of the bay and past the second scrapyard to reach the power station and the starting scrapyard. From home, one full-speed move gets you to either neighboring frontier.

| Destination from any Home | Shortest route | What is at stake |
| --- | ---: | --- |
| Own starting Yard | 1 leg | Starts under your flag with two titanium workers. |
| Own bay’s neutral Station | 1 leg | Capture two workers producing energy immediately. |
| Own bay’s expansion Yard | 1 leg | Capture one titanium worker. It also connects to your Station and the mouth of the bay. |
| Closest frontier Yard or Station | 2 legs | A neighboring Home is equally close. Both start empty. Each bot you land after capture earns two units per round. |
| Lighthouse | 4 legs | Two inner passages lead to the scoring site. The frontier Yards reach one passage each. The frontier Stations reach both. |
| Neighbor’s sheltered expansion / Station / starting Yard | 4 / 5 / 6 legs | A raid into the bay takes a commitment. These ports can all change hands. |
| Opposite bay’s expansion / Station / starting Yard | 5 / 6 / 7 legs | A cross-chart expedition leaves your own borders unattended. |

The chart has **27 sites and 48 routes**. There are 4 Homes, 12 sheltered outposts, 4 frontier outposts, 6 sea passages and 1 Lighthouse. Each frontier Yard has five approaches and each frontier Station has six. The four gold straits join adjacent frontier ports. Holding both ends of one scores **Strait watch** when that card is active. Income buys ship capability. The public cards award VP.

### Three openings

- **Build a region.** Blue sails from Lantern Bay to Eelgrass Station and Lifts. Its two workers start producing. Blue then sails directly to Shell Yard and Lifts for a third working outpost. With a Gunboat and no purchases, Blue ends round two with **7 titanium and 5 energy** and an income of **3 titanium and 2 energy per round**. Taking Shell first gives more early titanium and less energy.
- **Work the frontier.** Boost through Bay Mouth and Lift at Cutwater Yard. Gold can reach it through North Sound on the same round. Equal winning beats leave the flag neutral. If Blue wins, the berths are still empty. Starting the next round there, Blue can land two bots before sailing. Those two earn **4 titanium** and add two beats to an ordinary rival capture. A four-bot flagship would sail away with two bots and two empty ship stations.
- **Run for the light.** All hulls start Tern Sound with **3 energy**. When the visible round-two card calls for a delivery, Boost to a frontier port without lifting. You have exactly enough energy to Boost again and Lift at the Lighthouse in round two. A rival who stayed in the bay can already have a working Station and a second Yard.

Tern Sound stays north-up on every phone. Shaded shallows show the local economies. Gold **2×** labels mark the frontier. Tap **Inspect** for current income, workers and ships, or zoom from the whole chart to a view centered on your flagship.

### Regional playtest audit

The simulator plays one seed for each of the **720** possible orders of the six shuffled cards. Four Gunboats accepting the suggested orders staffed at least one frontier port in **497 of 720** games and landed a hit or absorbed one with armor in **712 of 720**. **376** games ended in a shared victory. Each opening suggestion reads the visible card. The seed varies rival captains’ choices between equivalent starts.

In another **2,880** games, one Gunboat in each flag position took its suggested opening, headed for the Lighthouse, then stayed and Lifted on delivery cards. It won **307 outright (10.7%)**, shared none, and scored all three deliveries in 66 games.

A mixed-hull sweep played all 24 assignments of the four hulls across all 720 decks, for **17,280 games**. Splitting a shared victory equally gave Blue **24.0%**, Gold **24.2%**, Coral **26.0%** and Jade **25.8%** of the win credit. The hulls were less even. The Gunboat earned **17.9%**, Cutter **40.1%**, Tug **22.3%** and Trader **19.8%**. The Cutter’s turbine removes the timing penalty on a second leg. A useful table test is whether early gunfire or a staffed frontier can force a Cutter off its planned route. These figures measure scripted play. Human match length and hull balance still need a table playtest.

Run `node --import tsx scripts/audit-naval.ts --chart=tern` for the opening and camping counts. Add `--hulls` for the mixed-hull sweep.

## Small maps

Each small map has 13 places and four corners. Each corner has a home port, a scrapyard you own and a neutral power station. Both outposts start with two bots, and each bot produces 1 a round. Home links to both outposts, and they link to each other. Every home port is two legs from the lighthouse. Small maps start with 2 energy.

| Chart | Scoring straits | Lighthouse approaches |
| --- | --- | --- |
| **Open Sea** | Each Station to the next Yard clockwise | Every Station |
| **Reef** | Each Station to the next Yard clockwise | Every Yard |
| **Wide Approaches** | Each Station to the next Yard clockwise | Every Yard and every Station |
| **Sea Lanes** | Each Station to the next Yard and the next Station clockwise | Every Station |

In a campaign, choose two different compact charts to play after Tern Sound or let the seed draw them. Each chart starts a fresh economy. Homes rotate and VP carries into the campaign total.

## Earlier small-map simulations

Each chart was played in 60 simulated games by four identical computer captains. They used the combat rules in [the rulebook](naval-game-rules.md), but without modules, and with an older card set. Identical captains tie far more than people do, so compare the charts with each other rather than treating the numbers as predictions.

| Chart | Lighthouse cards shared | Round 4 leader wins | Shared wins | Raids per game | Hits per game | Most-damaged captain's average place |
| --- | --- | --- | --- | --- | --- | --- |
| Open Sea | 64% | 92% | 72% | 2.3 | 10.7 | 2.1 of 4 |
| Reef | 56% | 78% | 57% | 2.9 | 10.7 | 1.9 of 4 |
| Wide Approaches | 58% | 83% | 53% | 2.9 | 10.8 | 2.0 of 4 |
| Sea Lanes | 43% | 67% | 40% | 2.1 | 10.7 | 2.3 of 4 |

- **Sea Lanes did the most for comebacks.** The lane lets neighbors reach each other's Stations and the Lighthouse from more directions. Fewer captains could wait at the Lighthouse unchallenged, and a round 4 leader was much less safe.
- **Every chart kept fights frequent and survivable.** On all four, the captain who took the most damage still finished second on average.
- **Charts didn't change how newer captains do.** At a table of two experienced captains and two who followed the phone's suggested moves, each newer captain won 14% to 19% of games on every chart, where an even share is 25%. The rulebook's handicap for mixed tables, not the chart, is what closes that gap.
- **Two ideas failed.** *Wrecks* put a neutral Yard in each strait. Captains ended games with about 25 unspent titanium, twice the usual, and the gap between newer and experienced captains widened. *Shoals* put a neutral Station between each strait and the Lighthouse. That moved the Lighthouse three routes from Home, out of reach of one Boost, and energy piled up unspent.

## Small-map balance with the v4 rules

The shipping game was also tested with its actual modules, seven current cards and **Use suggested move** orders. One Gunboat takes its home-sector Station, sails to the Lighthouse as soon as possible and stays there. It orders Lift only on Lighthouse cards and never orders Fire or a build. Its Guns still return fire automatically. The other captains use the phone’s suggestions. Every captain takes a turn as the camper on every one of the 720 shuffled card orders. The results count outright victories, shared victories and games where the camper scored all three Lighthouse cards.

| Chart | Outright wins / 2,880 | Shared wins | All three Lighthouse cards scored |
| --- | ---: | ---: | ---: |
| Open Sea | 224 (7.8%) | 12 | 300 |
| Reef | 60 (2.1%) | 0 | 224 |
| Wide Approaches | 32 (1.1%) | 0 | 116 |
| Sea Lanes | 0 (0.0%) | 0 | 112 |

On four-player Open Sea, camping previously won **966 of 2,880** games outright (33.5%). Under v4 it won **224** (7.8%) and shared 12. It scored all three Lighthouse cards in **300** games, down from all 2,880. Those three cards can still be worth 15–23 of the 37 points printed on the deck, depending on the shuffle. Every outpost is within two routes of the Lighthouse, so control of the center still matters.

Rotating the camper produced identical results for every seat on each chart. Four identical Gunboats accepting every suggestion shared the overall victory on every card order and chart. Giving human captains different ships and orders breaks that symmetry. An early example is a Cutter boosting through its Yard on round 1 and tying a neighbor’s beat-2 Station capture. The flag then stays neutral. How often people take that risk, and how often they fight for later cards, still needs a table playtest.

The four compact charts contributed 11,520 camping trials and 2,880 all-suggestion controls to this sweep.

A second sweep seated one of each starting ship, played every card order with suggested moves, and tried all 24 assignments of hulls to flags. Each chart had 17,280 matches. The percentages below split a shared win equally among its winners. Each flag earned exactly 25% of the win credit on each chart.

| Chart | Gunboat | Cutter | Tug | Trader |
| --- | ---: | ---: | ---: | ---: |
| Open Sea | 21.2% | 26.6% | 28.3% | 23.9% |
| Reef | 17.1% | 27.0% | 24.7% | 31.3% |
| Wide Approaches | 24.1% | 22.7% | 27.1% | 26.1% |
| Sea Lanes | 22.7% | 14.7% | 44.4% | 18.2% |

Sea Lanes deserves a human playtest with a Tug and a Cutter at the same table. Its extra cross-sector routes give a Heavy crane more places to threaten a capture. The figures also reflect what the suggestion routine chooses to do with each hull. Run `node --import tsx scripts/audit-naval.ts --hulls` to reproduce this sweep.
