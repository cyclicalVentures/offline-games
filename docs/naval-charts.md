# Maps

**The Reaches** is the map for the fleet rules, for 2 to 4 captains, in a Short, Standard or Long game. The map explorer uses the same places, routes and starting crews as the game, and it works offline. [Explore the fleet map](https://cyclicalventures.github.io/offline-games/docs/map-study.html)

## What makes a map fun

1. **Every seat is equally good.** The bays are identical, just turned around the map, so every home port has the same distances. Nobody should lose the game at setup.
2. **Enough to go around.** A map is only as big as what captains can reach. In a four-captain Standard game, each simulated fleet visited about 15 places. Each bay gives a captain two neutral outposts to aim for on the first round and a sheltered station to staff later.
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
| **Bay** (one per captain) | Your scrapyard (yours, 2 bots), a power station (2 neutral bots), a second scrapyard (1 neutral bot) and an empty power station in the cove at the mouth of the bay. Plus your home port. | 8 titanium or 4 energy |
| **Frontier** (one per captain, between neighboring bays) | A scrapyard nearer the bay before it clockwise, a power station nearer the bay after it, and an outer island scrapyard at the edge of the map. All empty. | 16 titanium or 8 energy |
| **Inner sea** | One island power station per captain, in a ring around the lighthouse. All empty. | 16 titanium or 8 energy |
| **Reefs** (not a region) | One per captain, on the ring between two neighboring islands. Nobody owns a reef. Each captain can send one bot diving here per round to bring 1 ruby aboard. | |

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

## Bringing rubies home in simulation

### Fleet rules 18

We ran 12 seeds with all ordered combinations of four captain styles in Standard. Each ship defending its own place fires before attackers due on the same turn. Flagship damage pays titanium. Only a sinking transfers cargo. The numbers below count deliveries and transfers each time they happen.

| Captains | Games | Median round (10th–90th) | Halfway leader wins | Lead changes | Brought home | Taken on sinking / island / lamp / raid | Successful raids | Titanium / energy left per captain |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| 2 | 144 | 15 (13–15) | 43.8% | 2.03 | 27.28 | 1.42 / 6.36 / 0 / 0.33 | 24/24 | 28.89 / 41.15 |
| 3 | 288 | 14 (11–15) | 32.9% | 2.33 | 34.95 | 2.06 / 8.06 / 0 / 0.35 | 51/52 | 28.06 / 41.97 |
| 4 | 288 | 14 (11–15) | 27.1% | 2.45 | 43.06 | 2.71 / 9.63 / 0 / 0.51 | 74/79 | 28.15 / 41.34 |

The scripts took more rubies by capturing islands than by sinking loaded vessels. They took no lighthouse piles. The fighter usually waits for Heavy plating before raiding, so the high success rate is for carefully chosen raids. In four-captain games the Cutter won 34.2% and the Tug won 10.1%. Check that gap with human players. Only 2.1% of two-captain games, 0.7% of three-captain games and no four-captain games reached the round limit. Reproduce with `npx tsx scripts/audit-naval.ts --length=standard --seeds=12`.

### Earlier prototypes

The card version scored almost entirely from the cards: 98% of all points in the prototype. What captains built and held barely counted. So the cards are gone, and the goal is to bring rubies home. These are the prototype's findings on the way there. The scripts are in the same Python prototype as the results below (`score_mode` = `cards`, `now`, `vp`, `ruby` or `haul`).

**A score that can only go up locks in the early leader.** Every version where nothing could be taken back did this:

| Four captains | Halfway leader wins | Lead changes a game |
| --- | ---: | ---: |
| Cards | 56% | 1.7 |
| Rubies straight into a safe vault | 85% | 1.0 |
| The same, with all four captains playing alike | 80% | 0.1 |
| Points for what you hold right now | 26% | 2.7 |

With a safe vault, everyone's income was about the same, so whoever got ahead early stayed ahead. That's the Monopoly problem. Rubies that have to be carried home, and can be taken on the way, put the swing back.

**Earlier balance tests, before staffed mines** (island mines 1 a round, the lighthouse 1 or 2, ROVs holding 3, a flagship hit taking 1, a sinking taking everything):

- About **a fifth of the rubies** captains delivered were taken off a rival ship first, so fights over cargo are a real part of the game.
- A target of 6 rubies ended four-captain games around **round 14** (most between 13 and 16), with the lighthouse at 1 ruby a round. The rules use 8 with the lighthouse at 2, which should land in the same place. Check it at the table.
- **Don't trust the win shares yet.** Only the builder script hauled rubies home properly. The others left them piled on islands or sailing around, so the builder won most games, and nothing much can be read from who wins. Vaults were also empty at halfway in most games, which makes the halfway-leader figure meaningless here.
- **Not simulated:** raiding vaults and shore guns. Those numbers are a first guess.

The real tests are at the table. Does the leader get caught on the final run home? Does hauling feel fun or like busywork? How many rounds does a game take?

### Fleet rules 15 audit

Standard, 12 seeds and every ordered selection of the four captain styles. Each style hauls. The halfway leader is measured after half the actual rounds, rounded down, using the vault plus all holds. A tied halfway lead gives each leader equal weight. A lead change requires a new leader to displace the incumbent. Deliveries and transfers count rubies each time they move, so a ruby can appear more than once. Vault raid attempts count all issued raid orders, including crews stopped by shore guns.

| Captains | Games | Median round (10th–90th) | Halfway leader wins | Lead changes | Brought home | Taken on hit / sinking / island / lamp / raid | Successful vault raids |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| 2 | 144 | 11 (11–13) | 70.1% | 1.07 | 15.96 | 0.10 / 0.26 / 3.06 / 0.00 / 0.21 | 15/15 |
| 3 | 288 | 11 (11–13) | 62.7% | 1.42 | 20.04 | 0.15 / 0.72 / 3.94 / 0.13 / 0.24 | 34/35 |
| 4 | 288 | 11 (11–12) | 47.8% | 1.75 | 25.02 | 0.19 / 1.14 / 5.52 / 0.15 / 0.31 | 45/52 |

The four-captain median was round 11; the prototype expected about round 14. Four-captain fleets took 1.33 rubies a game from ships and 5.52 from island piles. The fighter script only tries a vault raid with Heavy plating. These rates describe its choice of targets. Run `npx tsx scripts/audit-naval.ts --length=standard --seeds=12` to reproduce the table.

## Fleet rules in simulation

These results are from the card version, before rubies became the score. The ship, fleet and economy findings still hold.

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

The shipping engine played **1,260 games** on the Reaches. The four scripted styles were a builder, fighter, cautious captain and first mate. Every ordered selection of styles was seated at each table size. Flagship types rotated with the seed. Each four-captain length used 240 games over ten seeds, three captains used 120 over five seeds and two used 60 over five. Run `node --import tsx scripts/audit-naval.ts` to reproduce the sweep.

| Captains | Length | Half-time leader won | Raids/game | Flagship systems disabled/game | Vessels sunk/game | Last round changed the winner | Upgrade levels/captain | Level 3 paths/captain |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | Short | 93.33% | 5.63 | 1.50 | 2.25 | 0.00% | 6.63 | 0.51 |
| 2 | Standard | 63.33% | 11.00 | 3.73 | 4.80 | 1.67% | 8.93 | 0.93 |
| 2 | Long | 56.67% | 16.92 | 5.40 | 8.65 | 5.00% | 11.09 | 2.26 |
| 3 | Short | 76.67% | 8.80 | 2.50 | 3.14 | 9.17% | 6.64 | 0.42 |
| 3 | Standard | 54.17% | 15.41 | 6.20 | 8.53 | 10.83% | 8.34 | 0.79 |
| 3 | Long | 62.50% | 21.26 | 10.11 | 13.71 | 14.17% | 9.76 | 1.73 |
| 4 | Short | 81.25% | 12.13 | 3.22 | 4.97 | 6.67% | 6.76 | 0.48 |
| 4 | Standard | 42.92% | 18.14 | 9.35 | 11.03 | 9.17% | 7.79 | 0.82 |
| 4 | Long | 35.83% | 27.07 | 12.98 | 17.92 | 7.50% | 9.54 | 1.51 |

**Standard, four captains.** The half-time leader won **42.92%**, about 13 percentage points below the prototype’s 56%. There were **18.14 raids** against 18.6 in the prototype. The last round put a different captain in first in **9.17%** against 14%. Flagships lost 9.35 systems per game against 7.1. The ships finished with 7.79 upgrade levels and 0.82 maxed paths per captain against 7.9 and 0.6.

| Captains, Standard | Unique places visited by each captain | Neutral outposts at finish | Unspent titanium/captain | Energy/captain | Win share by seat | Win share by flagship: Gunboat / Cutter / Tug / Trader |
| ---: | --- | ---: | ---: | ---: | --- | --- |
| 2 | 13.12 / 13.10 | 1.77 | 32.83 | 108.57 | 46.67 / 53.33% | 31.67 / 35.00 / 15.00 / 18.33% |
| 3 | 14.88 / 14.90 / 14.96 | 3.12 | 37.88 | 110.71 | 33.33 / 31.67 / 35.00% | 14.17 / 25.00 / 26.67 / 34.17% |
| 4 | 15.15 / 15.22 / 15.15 / 15.14 | 4.79 | 34.26 | 104.42 | 25.21 / 24.58 / 24.79 / 25.42% | 22.92 / 24.38 / 14.79 / 37.92% |

The four-captain Standard fleets averaged **34.26 unspent titanium** against the prototype’s 200–300. They spent more at the home port and ferried bots to existing flags. The Trader took 37.92% of the win credit. In Short four-captain games, raids ran high (12.13 against 7.5) and the final round changed the winner much less often (6.67% against 19%). These differences warrant table play. The published playtest knobs retain the rulebook values.

A raid changes a rival flag. Repeated captures of one outpost count separately. The half-time statistic counts a win when any captain tied on points at halfway is among the final winners. In Standard four-captain games with a sole halfway leader, that captain won 36.18% of 199 games. The last-round statistic compares the leader after the penultimate round with the final standings, applying the outpost tiebreak both times. It counts a change when the two winner sets have no captain in common. Counting all changes to that set, including a shared win becoming a sole win, gives 9.58% at four. Seat and hull shares divide shared wins equally.
