# Colony mode: one resident, half the distance, and rivals that bring people

Branch `belt-foundry/colony-settlers`, on top of the live 0.22.4 source `2597303`. Colony only. A warp race plays exactly as before: the state of a
match of four rivals is the same tick for tick (`ab52e530885394e188cfbe74` before and after). Nothing here is released.

Kenneth: "Colony should start with 1 person. Colony should be half the distance it is rn" and "None of the AIs ended up sending colonists".

## What is new

1. **One person lives in the colony when a new match begins** (`OPENING.people`). Nobody was paid for them and they count for no company. A saved match gets
   nobody, and the first flight, where the player brings the first two, still begins with nobody.
2. **The colony is half as far away.** 3,012 cells from each exchange instead of 6,006 (`OUT` in `core/colony/setup.ts`), and ships can fly 3,800 cells out
   instead of 6,800. The belt is as it was. Both numbers are saved with a match, so one that is running keeps the longer way.
3. **Rivals bring people**, by the same view, orders and prices as a player. No trip is given to them and none is forced. See below.

### Distances and times, measured in the real game

| Ship | Out, people in every bed | Back, empty | Health / happiness on arrival |
|---|---|---|---|
| Express: 4 berths and strong engines, 17,500 credits of parts | 70 s | 60 s | |
| The ship of the start, nobody aboard | 137 s | 136 s | |
| Rival's ship with four berths | 188 s | 183 s | 98 / 68 |
| The same with two more engines | 153 s | 150 s | |
| Eight berths, two more engines and a second crew | 209 s | 206 s | 97 / 66 |
| Liner, 20 berths | 5.3 to 6.8 min | 5.3 to 6.0 min | 71 / 25 for the slowest |

`settlers-map.test.ts` lays out twelve maps and checks the distance to both exchanges, that the safe zone of the colony (80 cells) is far outside the belt,
that the quasar (150 cells) reaches neither exchange nor the colony, that the straight way from either exchange stays clear of it, and that the edge of the world is beyond the colony.

## Why rivals brought nobody

Measured in the live game with four rivals, and with a scripted player and three rivals. In 30 minutes the rivals of 0.22.2 brought 0, 0, 0, 0, 8 and 0 people (seeds 1 to 6).

| Cause | What it does now |
|---|---|
| A trip of six minutes left time for one | Half the distance |
| Steel is hardly ever for sale, so rooms seemed impossible | It counts on what its own machines make of ore |
| Rooms were judged by a single trip | By all trips that still fit in before the end |
| Only rooms for 1,500 credits and more were on the list | Four plain berths with air for about 960 |
| It did not know that people eat out of the stores, and thought that air uses energy also for nobody | It reckons as the game does |
| It stayed at home if it could not pay for the best amount of food | It takes what it can pay for, but always water to breathe |
| There was always one more rock to dig first | It goes when another load would cost it one of the trips that still fit in |
| It turned round to fight or flee with people aboard | It keeps its course |
| **It flew back because one unit of ore lay at an exchange, and turned round in front of it, for up to eight minutes** | It comes back when all that it lacks is there, and goes all the way in |
| It waited at an exchange for parts that nobody has | It leaves after ten seconds |
| It took its time to be worth more than anything brings, and then did nothing | It does what brings most a second |
| With its airlock shot to pieces it lay beside the exchange for the rest of the match | It takes one small room apart and mends the airlock |

The four from the bold one on also cost rivals money that never fly to the colony.

<!-- results -->
## Results

Seeds 1 to 6 were used while working on the rivals. Everything below was played with seeds from 7 on, on the source of this commit, and not used to choose any number
with one exception: the repair of a broken airlock came from looking at seed 9. Four standard rivals and nobody else, unless it says so. One match is not like the next: look at the rows, not at single cells.

| Version | Seeds | People brought in each match | Mean | Rivals who bring any | First arrival, minute | Mean profit of a rival |
|---|---|---|---|---|---|---|
| Live 0.22.4, 30 min | 7, 8, 9, 10, 11, 12 | 0, 8, 4, 4, 4, 4 | **4.0** | 6 of 24 | –, 24.6, 27.9, 27.3, 27.4, 27.1 | 1,997 |
| **New, 30 min** | 7, 8, 9, 10, 11, 12 | 20, 20, 0, 8, 12, 28 | **14.7** | 14 of 24 | 17.5, 16.4, –, 21.4, 18.9, 16.9 | 2,745 |
| Only one resident and the new map, 30 min | 7, 8, 9 | 8, 4, 8 | **6.7** | 5 of 12 | 22.9, 27.8, 20.8 | 2,096 |
| Only the new rivals, old map, 30 min | 7, 8, 9 | 0, 4, 0 | **1.3** | 1 of 12 | –, 20.8, – | 1,797 |
| **New, 40 min** | 7, 8, 9 | 14, 36, 32 | **27.3** | 9 of 12 | 19.8, 16.4, 17.8 | 2,941 |
| Live 0.22.4, 50 min | 7, 8 | 8, 8 | **8.0** | 3 of 8 | 23.2, 34.0 | 1,653 |
| **New, 50 min** | 7, 8, 9 | 48, 56, 44 | **49.3** | 12 of 12 | 17.8, 17.3, 17.6 | 4,637 |
| New, relaxed rivals, 30 min | 7 | 12 | **12.0** | 2 of 4 | 20.6 | 2,994 |
| New, 50 min and two extensions | 8 | 56 | **56.0** | 4 of 4 | 17.3 | 7,669 |

### Every rival, 30 minutes

Minute of the first arrival, people brought, health / happiness, fares, sales at the exchanges and to the colony, and profit in credits.

| Seed | Company | First | People | Health / happiness | Fares | Sales | Profit |
|---|---|---|---|---|---|---|---|
| 7 | 1 | 17.5 | 4 | 99 / 72 | 1,142 | 4,273 | 3,030 |
| 7 | 2 | 22.6 | 6 | 92 / 56 | 1,743 | 4,941 | 1,433 |
| 7 | 3 | 22.6 | 4 | 96 / 65 | 1,301 | 4,692 | 2,241 |
| 7 | 4 | 22.3 | 6 | 91 / 53 | 1,832 | 7,408 | 5,483 |
| 8 | 1 | 17.4 | 4 | 90 / 49 | 849 | 5,806 | 2,159 |
| 8 | 2 | 16.4 | 8 | 98 / 71 | 2,346 | 5,283 | 3,293 |
| 8 | 3 | 19.7 | 8 | 98 / 67 | 2,499 | 3,842 | 2,837 |
| 8 | 4 | – | 0 | – | 0 | 6,987 | 3,918 |
| 9 | 1 | – | 0 | – | 0 | 6,626 | 2,879 |
| 9 | 2 | – | 0 | – | 0 | 5,212 | 1,343 |
| 9 | 3 | – | 0 | – | 0 | 6,965 | 2,415 |
| 9 | 4 | – | 0 | – | 0 | 5,266 | 862 |
| 10 | 1 | – | 0 | – | 0 | 7,485 | 1,463 |
| 10 | 2 | 21.4 | 8 | 97 / 63 | 2,750 | 4,680 | 3,316 |
| 10 | 3 | – | 0 | – | 0 | 4,590 | 1,008 |
| 10 | 4 | – | 0 | – | 0 | 6,869 | 3,887 |
| 11 | 1 | – | 0 | – | 0 | 7,283 | 2,622 |
| 11 | 2 | 21.9 | 8 | 96 / 63 | 2,594 | 3,716 | 2,544 |
| 11 | 3 | 18.9 | 4 | 98 / 68 | 1,128 | 4,670 | 3,018 |
| 11 | 4 | – | 0 | – | 0 | 4,837 | 389 |
| 12 | 1 | 23.5 | 8 | 97 / 64 | 2,625 | 3,142 | 3,057 |
| 12 | 2 | 27.9 | 4 | 98 / 70 | 1,194 | 7,217 | 3,026 |
| 12 | 3 | 25.4 | 4 | 98 / 69 | 1,339 | 8,155 | 5,204 |
| 12 | 4 | 16.9 | 12 | 97 / 66 | 3,709 | 3,356 | 4,442 |

### The treasury, 50,000 credits at the start

| Match | Fares paid | Goods bought | Goods sold | Left at the end | Unexplained | Residents | Seconds without water / food |
|---|---|---|---|---|---|---|---|
| 30 min, seed 7 | 6,018 | 249 | 0 | 43,734 | 0 | 21 | 0 / 0 |
| 30 min, seed 8 | 5,694 | 1,137 | 0 | 43,170 | 0 | 21 | 0 / 0 |
| 30 min, seed 9 | 0 | 1,291 | 0 | 48,709 | 0 | 1 | 0 / 0 |
| 30 min, seed 10 | 2,750 | 936 | 0 | 46,314 | 0 | 9 | 0 / 0 |
| 30 min, seed 11 | 3,722 | 0 | 0 | 46,278 | 0 | 13 | 0 / 0 |
| 30 min, seed 12 | 8,867 | 1,602 | 0 | 39,531 | 0 | 29 | 0 / 0 |
| 40 min, seed 7 | 4,346 | 479 | 0 | 45,175 | 0 | 15 | 0 / 0 |
| 40 min, seed 8 | 9,094 | 910 | 0 | 39,996 | 0 | 37 | 73 / 0 |
| 40 min, seed 9 | 9,726 | 3,006 | 0 | 37,268 | 0 | 33 | 0 / 0 |
| 50 min, seed 7 | 8,745 | 1,468 | 0 | 39,787 | 0 | 49 | 695 / 657 |
| 50 min, seed 8 | 10,319 | 8,236 | 0 | 31,444 | 0 | 57 | 121 / 588 |
| 50 min, seed 9 | 9,699 | 6,558 | 0 | 33,743 | 0 | 45 | 42 / 209 |

### With a player

A script plays the first company: `express` carries four people at a time, `miner` only digs.

| Player | Seed | Player: people, profit | Rival 1 | Rival 2 | Rival 3 |
|---|---|---|---|---|---|
| express | 7 | 4, 1,467 | 8, 5,941 | 8, 2,752 | 4, 3,016 |
| express | 8 | 4, 1,486 | 8, 3,342 | 0, 2,098 | 0, 738 |
| miner | 7 | 0, 3,274 | 10, 4,415 | 4, 1,309 | 8, 4,578 |
<!-- /results -->

## Is 350 water still right?

Yes, and it stays as it is. The one resident hardly matters: in 45 minutes alone it drank 22 barrels and ate 45 units of food. What counts is how many people come, and that is more than before.

| 50 minutes, seed 7 / 8 / 9 | 200 barrels | 350 barrels |
|---|---|---|
| Residents at the end | 61 / 33 / 57 | 49 / 57 / 45 |
| Minute when the water first ran out | 34.4 / 39.1 / 44.2 | 36.3 / 40.0 / 43.9 |
| Seconds without water | 135 / 652 / 347 | 695 / 121 / 42 |
| Seconds without food | 247 / 382 / 500 | 657 / 588 / 209 |

In matches of 30 minutes nobody ever went without. After that a larger store at the start only buys two minutes or less. Fifty people drink 25 barrels a minute and the four farms take up to 8, so by then the colony lives on what ships bring.

### What the one resident changes

The same quiet match with nobody at work, with and without that person: the first fares are 4 to 5 credits lower (130 instead of 135 at minute 11), what the colony buys and sells is the same but for a few units, and it goes on
wanting three more people a minute from minute 10 on. It does not make bringing people less attractive. It made no difference to the rivals either: with the old map and the old planner they brought nobody in three matches out of three, with and without the resident.

## Limits

- **Rivals can still fail.** In one of six matches of 30 minutes nobody was brought: pirates shot up the only ship with beds, and the other rivals decided too late.
  In matches of 40 and 50 minutes every one had many.
- **People can die on the way.** 16 of 346 in all matches with the new rivals, on two ships. Pirates had shot at both. One lost its store and two of its four oxygen generators,
  and the other one its airlock, so that nobody could get off at the colony.
- **A colony of 50 gets hungry.** The live game had 8 people there after 50 minutes. In matches of 50 minutes there was no food for 3 to 11 minutes near the end, the fare fell to a tenth, and some of the last
  trips brought only 70 to 150 credits. The four farms feed 16 people, and no rival brought food: the exchanges have about 30 units on sale. Nothing was changed about that here, because nobody asked for it.
  In the match that was made longer twice, nobody came any more after minute 50: the 57 people there were without food for 46 minutes and without water for 29, and could do nothing.
  Possible answers: more food in the store at the start, more farms, or rivals with a greenhouse.
- Digging still brings a rival about 200 credits a minute before costs, as much as four plain berths do at a fare of 200. So it is right that some rivals only dig in a short match.
- The numbers come from whole matches among scripted companies, not from people playing. No match was played over a real connection or on a phone for this. A decision of a rival takes as long as before
  (4.2 ms on average against 4.7 in the live game, on the same busy computer).
- `tallyProblems` can say that a company has goods "that nobody counted" when a rival rebuilds a ship that was shot to pieces. The live game does the same. No unit and no cent is missing in `problems`, which is what the game checks.
- The screens say "1 settlers" (`ui/expedition/offers.ts`, `ui/outcome.ts`) and "1 people live there" (`ui/bridge.ts`). That belongs to the lane for screens.
- `RULES_VERSION` is as in 0.22.4. Whoever releases this has to raise it, because the same seed now makes another map.

## What was checked

- Every test file of Colony (35), the first flight and the levels of the rivals pass. Three older tests had counted on nobody living in the colony and now say so.
- The Warp match of four rivals is the same as in 0.22.4, state for state. A Colony match that was begun before keeps its map, its distance and its people.
- Every unit and every cent add up in all matches (`problems`).
- `scripts/e2e-belt-foundry-colony.ts 844` starts a Colony match in Chromium with the real host. The build stops at the release lock, as it should: the files changed and the version did not.
- Not checked: the whole test suite of the repository, other browsers, a real phone, and a match over the network.

## How to look again

```
npx vitest run tests/belt-foundry/colony/settlers-start.test.ts tests/belt-foundry/colony/settlers-map.test.ts tests/belt-foundry/colony/settlers-rivals.test.ts
node --import tsx tests/belt-foundry/colony/settlers.ts seed=7 minutes=30          # four rivals, nobody else
node --import tsx tests/belt-foundry/colony/settlers.ts seed=7 set=people:0,far:6000   # the old map with the new rivals
node --import tsx tests/belt-foundry/colony/settler-why.ts seed=9 seat=3 from=15 to=25  # what one rival thinks each minute
node --import tsx tests/belt-foundry/colony/settler-flight.ts ships=start,berths far=3000
```
