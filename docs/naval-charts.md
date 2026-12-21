# Charts

A chart is the map for one game. Every chart is built the same way, so nobody relearns the game. The four captains get one sector each, at the four corners of the screen, around one shared **Lighthouse** in the middle. Each sector has a **Home**, a **Yard** and a **Tidal Station**. You have two neighbors and one captain across from you. Charts only change where the routes run. Before round 1, the phone shows the chart's name and its one-line twist.

## What makes a chart fun

A good chart gives captains who want a fight somewhere to find one, and gives a captain who just lost a fight a quick, safe way back. These eight principles do both.

1. **Every seat is equally good.** A chart is made of identical sectors turned around the ring, so every Home sees the same distances. Variety comes from the chart, never from the seat you were dealt. Nobody should lose the game at the setup.
2. **The fight is never far from Home.** From Home, one Boost reaches the Lighthouse, and two Boosts reach any site. A captain who was towed home, or stopped at Home for free repairs, is back in the action next round.
3. **Safe at the back, contested at the front.** Home is safe, your outposts are one route from a rival, and the straits and the Lighthouse are where everyone meets. Each round, every captain chooses how much risk to take.
4. **Places where ships meet.** You can only shoot a ship at your site, so a chart needs a few places everyone wants. You meet your two neighbors at the straits, and the captain across from you at the Lighthouse. With only a few sites per captain, ships meet often and you can guess where a rival will be.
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

## Designing a new chart

A new chart should pass every check below. The phone can test the first five automatically.

- Every sector is identical, turned around the ring.
- From every Home, the Lighthouse is at most 2 routes away, and every site is at most 4.
- Every outpost has at least three routes.
- Each captain has a strait to both neighbors.
- One Yard and one Station per captain, and no other outposts.
- It draws on one phone screen with no crossing routes.
- Its twist fits in one sentence and needs no new rule.
