# Simpler motor and battery

Base: `8117f61` (0.22.2 with the smarter traders). Branch: `belt-foundry/simpler-motor`. Not released.

Kenneth chose both recipes on 27 December 2026. Each makes 4 in a Fabricator II.

| | Until now | New | Seconds |
| --- | --- | --- | --- |
| Motor | 4 steel, 4 wire, 2 control assemblies | 2 steel, 8 wire, 2 wafers | 12, as before |
| Battery | 4 wire, 4 polymer, 2 wafers, 2 coolant | 3 steel, 4 polymer, 2 coolant | 14, as before |

No other recipe, room or price of the warp drive changed.

## On paper

| | Until now | New |
| --- | --- | --- |
| Steps from ore: motor, battery | 3, 2 | 2, 2 |
| Heat exchanger, radar | 4, 4 | 3, 3 |
| Reactor core, navigation array | 5, 5 | 4, 4 |
| Ore in a batch of 4 motors, on average | 11.33: 4 iron, 3 copper, 1.67 silica, 2.67 carbon | 8.67: 2 iron, 4 copper, 1.33 silica, 1.33 carbon |
| Ore in a batch of 4 batteries, on average | 9.33: 2 copper, 2.67 silica, 3.33 carbon, 1.33 ice | 9.33: 3 iron, 1.33 silica, 3.67 carbon, 1.33 ice |
| 4 motors and 4 batteries from nothing | 32 ore, 9 batches | 28 ore, 7 batches |
| Machine seconds in one motor, Fabricator I / II | 3.08 / 4.25 | 2.67 / 3 |
| Machine seconds in one battery, Fabricator I / II | 3.08 / 3.5 | 2.42 / 3.5 |
| Usual value: motor, battery | 40, 29 | 29, 25 |
| Heat exchanger, radar, reactor core, navigation array | 52, 88, 218, 262 | 45, 80, 207, 246 |
| Gain for a second of work, at usual values: motor, battery | 3.17, 2.00 | 2.17, 1.64 |

A battery now brings the least of all that a Fabricator II makes, and a motor less than a control assembly (2.6). Both are for building, and less for selling.

The whole warp drive, over its four kinds:

| | Until now | New |
| --- | --- | --- |
| Ore | 784 to 814 | 754 to 768 |
| Of that iron | 216 | 222 to 228 |
| copper | 112 to 124 | 100 to 112 |
| silica | 138 to 148 | 122 to 126 |
| carbon | 198 to 206 | 186 to 192 |
| Machine time in minutes | 36.7 to 38.3 | 35.1 to 36.0 |
| Of that in a Fabricator III | 10.7 to 11.0 | the same |
| Batches in all | 202 to 212 | 191 to 196 |
| Control assemblies | 26 to 27 | 20 to 21 |
| Wafers | 25 to 27 | 22 to 23 |
| Polymer | 19 to 20 | 17 to 18 |
| Wire | 28 to 31 | 25 to 28 |
| Steel | 36 | 37 to 38 |

Rooms alone from nothing: Fabricator III 230 → 206 ore, cannon 48 → 34, shield 28 → 26, battery room 36 → 26, large thruster 212 → 198.

## Matches from before

A match says which list of recipes it began with (`project.recipes`), as it does for the prices of rooms. One without it keeps the old motor and battery and all the values that follow from them. Those matter too: a heat exchanger for 45 in place of 52 has smaller price steps in the market.

There is one list in force at a time. `step`, `perform`, `viewFor`, the checks and the screen choose it by the match (`goBy`, `playBy`). Whatever rivals work out from recipes and keep, they keep for each list (`perRecipes`). New code that keeps such a value has to do the same.

- Four matches begun by `8117f61`, both modes with two and three companies, went on here for 12 minutes and were the same to the bit, also while a new match took turns with them.
- A match kept by the real code of `8117f61` and ended in the middle of play, with orders of a person and a battery being made, opened here at the same tick with the same state. Five minutes later it was still the same.
- The two whole matches of 0.15.0 in `rivals-saves.test.ts` end with the same recorded fingerprints.
- Tests that imitate a match of an earlier version begin it with `former` (`tests/belt-foundry/former.ts`), which gives exactly what `8117f61` begins.

A match begun by an earlier state of this branch, with the new motor alone, would get the new battery. That state was never released.

## For whoever joins this

- **Correction:** `RULES_VERSION` does not keep an older app away from a new match, as an earlier version of these notes said. Tried with `8117f61`: marked 15.33 or 15.35 it opens a new match, goes on with the old recipes, and its count of steel is wrong after two minutes. Marked with another `SCHEMA` it refuses with "That match was saved by another version of the game." This matters only when a phone goes back to an older version. Raising `SCHEMA` and adding 15 to `OLDER` shuts that door.
- These recipes alone do not need a higher `RULES_VERSION` for old matches. With the same number a match ended in the middle of play comes back to the last tick. With a higher one it goes back to its last full copy, at most 15 seconds.
- Phones with different recipes refuse each other already. The version that they compare has the recipes in it.
- **Trial merge with 0.22.8** (`492d611`, `SCHEMA` 16, `RULES_VERSION` 36). Two conflicts, both only imports. `core/match.ts`: take the side of 0.22.8 and add `goBy` to the import from `./bag`. `core/rivals/colony/plan.ts`: keep `perRecipes` and the import of `./forecast`. The door for older versions is then `SCHEMA` 17 with 16 in `OLDER`.
- With that it passes the type check. Four matches begun by the real 0.22.8, both modes with two and three companies, go on for 6 minutes and are the same to the bit. 194 of 195 tests in 17 files pass: recipes, goods pages, freight, old saves, production queue, supply, settlers, plans and strategy. The new code of 0.22.8 keeps no values out of recipes at the top of a file.
- **The one that fails there** is `strategy.test.ts`, "is laid out beside the first after somebody shot at it". 0.22.8 alone fails it too, where the gun of the second ship gets 16 of 20 steel. With these recipes it stops earlier: the second ship takes 285 seconds in place of 166, and its cannon waits for 4 motors. The rival has no wafers left for them and 20 to 32 control assemblies lying about. On this branch, without the changes of 0.22.8, it takes 196 seconds and passes. It is one scene, and whole matches here got no slower. But rivals could keep some wafers for motors, now that motors need them.

## Matches between rivals

20 pairs of whole matches: the same seeds played by `8117f61` and by this branch, 40 matches in all. Not one had an error in its books.

**Warp, minutes to the end**

| Seed | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | Average of 8 | 11, three companies | 12, four |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Until now | 55.0 | 51.4 | 51.8 | 57.0 | 49.8 | 55.0 | 50.6 | 51.0 | 52.7 | 51.1 | 49.9 |
| New | 49.8 | 48.5 | 53.7 | 49.3 | 50.3 | 62.5 | 52.4 | 50.4 | 52.1 | 50.0 | 45.9 |

- **No clear change in length.** 0.6 ± 1.7 minutes sooner with two companies, sooner in four of eight. Over all ten pairs 1.0 ± 1.4. **An earlier version of these notes said 5 minutes sooner.** That was the new motor alone on seeds 1 to 4, and too few matches to say it.
- The spread is wider, 46 to 63 minutes in place of 50 to 57. That comes from one long and one short match.
- Times in which a rival got nothing done for two and a half minutes: 7 in place of 4, over ten matches each. Too few to tell, but worth a look when people play.

**Colony, average for a company after 40 minutes, in credits**

| | Until now | New | Difference |
| --- | --- | --- | --- |
| Two companies, 8 pairs: cash | 3,791 | 3,052 | 739 ± 277 less, less in 6 of 8 |
| What its rooms are worth, at the old values | 5,575 | 6,562 | 987 ± 273 more, more in all 8 |
| Cash, goods and rooms together | 9,729 | 9,870 | 141 ± 226 more |
| All ten pairs: cash | 3,456 | 2,983 | 473 ± 295 less, less in 7 of 10 |
| Rooms | 5,699 | 6,357 | 659 ± 329 more |

- **Rivals put more of their money into rooms**, which need less ore now, and end with less cash. Cash decides a colony match. All in all they have as much as before. So this is most likely what rivals do with cheaper rooms, and not an economy that pays less.
- With three and four companies, one pair each, cash was 1,188 more and 4 less.
- Rivals brought 52 people to the colony in place of 20, over ten matches each. Nobody died.

**Bottlenecks**

Share of looks at which a machine of a neutral factory waited for it, two companies, 8 pairs each:

| | Warp | Colony |
| --- | --- | --- |
| Steel | 4.6 → 13.7% | 4.3 → 5.7% |
| Wafers | 10.0 → 4.7% | 11.2 → 8.4% |
| Copper ore | 13.0 → 8.6% | 7.6 → 8.5% |
| Control assemblies | 1.1 → 0% | 1.5 → 0% |
| Its machines at work | 12.7 → 13.1% | 16.4 → 17.3% |

- Neutral factories wait more for steel and less for wafers, copper and control assemblies. They work as much as before, so it is a shift and not a jam.
- Machines of companies work a little more, 26.8 → 29.2% in Warp and 8.7 → 9.4% in Colony. What holds them up more is copper ore in Warp, 1.9 → 3.0%. No other good changed by over half a point.
- Made in Warp by everybody: 11% fewer control assemblies, 8% more motors, 14% more batteries. In Colony 16% fewer, 4% more and 27% more.
- Prices in Warp against the usual value: steel 1.25 → 1.34, wire 1.14 → 1.02, wafers 1.24 → 1.11, polymer 1.36 → 1.27. A battery costs about 32 credits as before, though its usual value fell from 29 to 25.
- Fake trades pay in none of 35 cases. The best one loses 64 credits (`tests/belt-foundry/colony/economy-fakes.ts`).

## Checked

- All 141 test files of the game, in eight parts: 1,487 of 1,488 tests passed.
- That one is `rivals.test.ts`, seven visits to rocks. It went over its limit of 60 seconds. The visits take 18,740 ticks in place of 13,220, as a rival stays longer at each rock, and 53 seconds alone. It has a limit of 240 seconds now, checks the same as before, and passes.
- By touch in Chromium: the pages of motor and battery, what their ingredients are used for, the list of recipes, and what a machine takes and makes. A new match at 568, 844 and 956 points wide, and one begun and saved by `8117f61` itself at 568 (`scripts/e2e-belt-foundry-recipes.ts`). Changing recipes at 844.

## Not checked

- People playing it. In all matches above only rivals did.
- WebKit, which cannot start on the computer used here, and real phones.
- The full suite and whole matches on top of 0.22.8. The trial merge had only what is listed above.
