# Charts

A chart is the map for one game. Every chart is built the same way, so nobody relearns the game. The four captains get one sector each, at the four corners of the screen, around one shared **Lighthouse** in the middle. Each sector has a **Home**, a **Yard** and a **Tidal Station**. You have two neighbors and one captain across from you. Charts only change where the routes run. Before round 1, the phone shows the chart's name and its one-line twist.

## What makes a chart fun

A good chart gives captains who want a fight somewhere to find one, and gives a captain who just lost a fight a quick, safe way back. These eight principles do both.

1. **Every seat is equally good.** A chart is made of identical sectors turned around the ring, so every Home sees the same distances. Variety comes from the chart, never from the seat you were dealt. Nobody should lose the game at the setup.
2. **The fight is never far from Home.** From Home, one Boost reaches the Lighthouse, and two Boosts reach any site. A captain who was towed home, or stopped at Home for free repairs, is back in the action next round.
3. **Safe at the back, contested at the front.** Home is safe, your outposts are one route from a rival, and the straits and the Lighthouse are where everyone meets. Each round, every captain chooses how much risk to take.
4. **Places where ships meet.** Ordinary Guns need to share a site with their target. A Rangefinder can cover the next site too. You meet your two neighbors at the straits, and the captain across from you at the Lighthouse. With only a few sites per captain, ships meet often and you can guess where a rival will be.
5. **Two ways in.** Every outpost has at least three routes. A defender can't block the only approach, and a raided captain always has a way back. Only Homes are dead ends, and they're safe by rule.
6. **Readable at a glance.** A chart fits on one phone screen with no crossing routes, and every route counts as one. Beats depend on routes, so captains should be able to count distances by eye.
7. **One twist, no new rules.** A chart changes routes, never rules. Its twist moves the fights somewhere new, and you can explain it in one sentence.
8. **The same amount of land.** Every chart has exactly one Yard and one Station per captain. Extra outposts sound exciting, but in the simulator they flooded the table with titanium and widened the gap between newer and experienced captains.

## The charts

Every chart has these routes inside each sector: Home to Yard, Home to Station, and Yard to Station. Only a sector's own captain may sail into or through its Home. A **strait** is any route between outposts in different sectors, and the phone highlights the straits.

| Chart | Straits | Lighthouse approaches | Twist |
| --- | --- | --- | --- |
| **Open Sea** | Each Station to the next Yard clockwise | Every Station | The standard chart. Your Yard is tucked away and your Station faces the light. |
| **Reef** | Each Station to the next Yard clockwise | Every Yard | Reefs block the Stations, so the busy lane runs past your titanium. |
| **Wide Approaches** | Each Station to the next Yard clockwise | Every Yard and every Station | Everything is close to the light. More ways in, fewer safe corners. |
| **Sea Lanes** | Each Station to the next Yard clockwise, and each Station to the next Station | Every Station | A lane circles the Lighthouse and links every Station to its neighbors. It's the hardest chart to hold a lead on. |

**Which chart to play.** The first game is always on Open Sea. Tables that want more fights and more comebacks should try Sea Lanes next. In a campaign, play Open Sea first, then two other charts that the host picks or the seed draws.

## What the simulator showed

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

## Balance check with the playable v4 rules

The shipping game was also tested with its actual modules, seven current cards and **Use suggested move** orders. One Gunboat takes its home-sector Station, sails to the Lighthouse as soon as possible and stays there. It orders Lift only on Lighthouse cards and never orders Fire or a build. Its Guns still return fire automatically. The other captains use the phone’s suggestions. Every captain takes a turn as the camper on every one of the 720 shuffled card orders. The results count outright victories, shared victories and games where the camper scored all three Lighthouse cards.

| Chart | Outright wins / 2,880 | Shared wins | All three Lighthouse cards scored |
| --- | ---: | ---: | ---: |
| Open Sea | 224 (7.8%) | 12 | 300 |
| Reef | 60 (2.1%) | 0 | 224 |
| Wide Approaches | 32 (1.1%) | 0 | 116 |
| Sea Lanes | 0 (0.0%) | 0 | 112 |

On four-player Open Sea, camping previously won **966 of 2,880** games outright (33.5%). Under v4 it won **224** (7.8%) and shared 12. It scored all three Lighthouse cards in **300** games, down from all 2,880. Those three cards can still be worth 15–23 of the 37 points printed on the deck, depending on the shuffle. Every outpost is within two routes of the Lighthouse, so control of the center still matters.

Rotating the camper produced identical results for every seat on each chart. Four identical Gunboats accepting every suggestion shared the overall victory on every card order and chart. Giving human captains different ships and orders breaks that symmetry. An early example is a Cutter boosting through its Yard on round 1 and tying a neighbor’s beat-2 Station capture. The flag then stays neutral. How often people take that risk, and how often they fight for later cards, still needs a table playtest.

Run `node --import tsx scripts/audit-naval.ts` to reproduce all 11,520 camping trials plus 2,880 all-suggestion controls.

A second sweep seated one of each starting ship, played every card order with suggested moves, and tried all 24 assignments of hulls to flags. Each chart had 17,280 matches. The percentages below split a shared win equally among its winners. Each flag earned exactly 25% of the win credit on each chart.

| Chart | Gunboat | Cutter | Tug | Trader |
| --- | ---: | ---: | ---: | ---: |
| Open Sea | 21.2% | 26.6% | 28.3% | 23.9% |
| Reef | 17.1% | 27.0% | 24.7% | 31.3% |
| Wide Approaches | 24.1% | 22.7% | 27.1% | 26.1% |
| Sea Lanes | 22.7% | 14.7% | 44.4% | 18.2% |

Sea Lanes deserves a human playtest with a Tug and a Cutter at the same table. Its extra cross-sector routes give a Heavy crane more places to threaten a capture. The figures also reflect what the suggestion routine chooses to do with each hull. Run `node --import tsx scripts/audit-naval.ts --hulls` to reproduce this sweep.

## Designing a new chart

**Tern Sound** is an interactive movement study for a larger, irregular archipelago. It has 23 locations, including four frontier outposts with empty berths and six open-water passages. From every Home, the nearest frontier is two routes away and the Lighthouse is four. The opposite captain’s outposts are five or six routes away. Two channels approach the light. Tap a site, compare one sail with a Boost, or switch to the 13-location Open Sea chart. The balance results above cover the playable rules. Tern Sound’s economy and scoring are open design questions. [Explore both maps](https://cyclicalventures.github.io/offline-games/docs/map-study.html)

A new chart should pass every check below. The phone can test the first five automatically.

- Every sector is identical, turned around the ring.
- From every Home, the Lighthouse is at most 2 routes away, and every site is at most 4.
- Every outpost has at least three routes.
- Each captain has a strait to both neighbors.
- One Yard and one Station per captain, and no other outposts.
- It draws on one phone screen with no crossing routes.
- Its twist fits in one sentence and needs no new rule.
