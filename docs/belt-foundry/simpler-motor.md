# A simpler motor

Base: `8117f61` (0.22.2 with the smarter traders). Branch: `belt-foundry/simpler-motor`. Not released, and not part of 0.22.3.

| 4 motors in a Fabricator II | Steel | Wire | Wafer | Control | Seconds |
| --- | --- | --- | --- | --- | --- |
| Until now | 4 | 4 | | 2 | 12 |
| New | 2 | 8 | 2 | | 12 |

The battery is as it was. See the end for the two choices.

## What it changes on paper

| | Until now | New |
| --- | --- | --- |
| Steps from ore: motor / exchanger, radar / core, navigation array | 3 / 4 / 5 | 2 / 3 / 4 |
| Ore in 4 motors, on average | 11.3 | 8.7 |
| Of that iron, copper, silica, carbon | 4, 3, 1.7, 2.7 | 2, 4, 1.3, 1.3 |
| Seconds for one motor with all that goes into it: Fabricator I / II | 3.1 / 4.3 | 2.7 / 3 |
| Usual value: motor, exchanger, radar, core, navigation array | 40, 52, 88, 218, 262 | 29, 45, 80, 209, 251 |
| A motor's gain for a second of work, at usual values | 3.2 | 2.2 |
| Ore for a warp drive, the four kinds | 784 to 814 | 752 to 776 |
| Machine time for it, in minutes | 36.7 to 38.3 | 35.5 to 36.7 |
| Batches of control assemblies for it | 26 to 27 | 20 to 21 |
| Batches of wire for it | 28 to 31 | 31 to 34 |
| Batches of wafers for it | 25 to 27 | 25 to 27 |
| Ore for a Fabricator III / cannon / large thruster, alone from nothing | 230 / 48 / 212 | 206 / 34 / 198 |

No room and no other recipe changed. A motor still takes a Fabricator II, and the three project rooms still take a III. Making motors to sell now brings less for a second of work than making control assemblies.

Four motors and four batteries from nothing take 32 ore both ways, and 8 batches in place of 9. The saving in ore shows only over many motors, because batches run whole.

## Matches from before

A match says which list of recipes it began with (`project.recipes`), as it does for the prices of rooms. One without it keeps the old motor and all the values that follow from it. Those matter too: a heat exchanger for 45 in place of 52 has smaller price steps in the market.

There is one list in force at a time. `step`, `perform`, `viewFor`, the checks and the screen choose it by the match (`goBy`, `playBy`). Whatever rivals work out from recipes and keep, they keep for each list (`perRecipes`).

Two matches in each mode, begun by `8117f61` and continued here for 12 minutes, are the same to the bit, also while a new match takes turns with them.

The two whole matches of 0.15.0 that `rivals-saves.test.ts` holds, about 63 minutes each, end with the same recorded fingerprints as before. Tests that imitate a match of an earlier version begin it with `former` (`tests/belt-foundry/former.ts`), which gives exactly what `8117f61` begins.

**To do when this is released:** raise `RULES_VERSION`. An older app would open a new match with the old motor. The version that phones compare before they play together changes by itself.

## Matches between rivals

The same seeds with both motors, two companies each. No match had an error in its books.

| Warp, minutes to the end | Seed 1 | 2 | 3 | 4 | Average |
| --- | --- | --- | --- | --- | --- |
| Until now | 55.0 | 51.4 | 51.8 | 57.0 | 53.8 |
| New | 52.1 | 46.1 | 47.7 | 49.0 | 48.7 |
| New, but 17 seconds | 56.1 | 50.2 | 44.3 | 48.9 | 49.9 |

- **Warp ends about 5 minutes sooner** (5.1 ± 1.1), in all four pairs. That is more than the 3 to 5% less work, and four pairs do not say why.
- **17 seconds** make up for the control assemblies that are no longer made. It was 3.9 ± 2.3 minutes sooner, which is no clear difference from 12 seconds. It is not in the code.
- Rivals made 20% fewer control assemblies and 14% more motors. The price of a control assembly went by its usual value as before.
- **Colony is unclear.** Over eight pairs of whole matches a company had 3,359 credits at the end in place of 3,791. That is 433 ± 459 less, less in four pairs and more in four, so it may be chance.
- In Colony, 22% fewer control assemblies and 20% fewer motors were made, nearly all by the neutral factory, and 37 heat exchangers in place of 28. More motors were traded, 56 in place of 48. The price that moved most is that of wire: from 17% to 5% above its usual value.
- Fake trades still pay in none of 35 cases.
- In Warp the ore trader's warehouse is full most of the time, so it has no bid for some goods. That was so before: steel, coolant and polymer had none 20 to 47% of the time in the first ten minutes when no company trades. With the new motor wire has none 20% of the time as well, since the neutral factory takes less steel off it.

## Checked

- New and old match by touch in Chromium: the page of the motor, its room, and what the machine takes. The old match was begun and saved by `8117f61` itself (`scripts/e2e-belt-foundry-recipes.ts`).
- Tests of the market, factories, traders, saves, hosting, screens, rivals and colony. All pass in the end. Some went over their time limit on a busy computer and passed on their own.
- Tests that imitate a match of an earlier version now begin a true one, in `rivals-saves.test.ts` and `freight.test.ts`.
- Three other tests changed. One holds the ore and the time of a warp drive, which are lower now. One gives a rival more time for seven visits to rocks, since it stays longer at each. One asked for a full gun where bots leave out less than one of them carries.

## Not checked

- People playing it. Rivals are the only ones who did, two at a time.
- WebKit, real phones and the full test suites.
- Matches of three and four companies over their whole length.

## Two choices for the battery

Both make 4 in a Fabricator II in 14 seconds. With the new motor, on paper only:

| | As it is | Without wafers | With steel |
| --- | --- | --- | --- |
| Goes in | 4 wire, 4 polymer, 2 wafers, 2 coolant | 4 wire, 6 polymer, 2 coolant | 3 steel, 4 polymer, 2 coolant |
| Different goods | 4 | 3 | 3 |
| Usual value | 29 | 28 | 25 |
| Ore in 4, on average | 9.3 | 9.3 | 9.3 |
| Copper in 4 | 2 | 2 | none, 3 iron in its place |
| Ore for a warp drive | 752 to 776 | 758 to 776 | 754 to 768 |
| Machine time for it, in minutes | 35.5 to 36.7 | 35.6 to 36.6 | 35.1 to 36.0 |
| Batches for it: wire / wafers / polymer | 31–34 / 25–27 / 17–18 | 31–34 / 22–23 / 21–22 | 25–28 / 22–23 / 17–18 |

The steel one evens out the new motor: the motor takes more copper and less iron, and the battery the other way round. The one without wafers leaves copper the ore that is needed more than before.
