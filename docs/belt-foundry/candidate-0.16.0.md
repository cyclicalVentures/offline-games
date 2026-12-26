# Belt Foundry 0.16.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.16.0` on the `cyclicalVentures` fork. It contains the signed 0.15.6 (`72fcdd0`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, with touches made by the browser, or in the game's own code without a screen.

This is the map release with a **basic** balance only, as Kenneth asked. Deeper balance comes after it.

## What is not in it yet

Kenneth approved these, and they come in later versions. Nothing in this one pretends to be them.

| Part | What this version has instead | State |
|---|---|---|
| **One order book for both stations**, where goods you buy are carried to the station you choose by a quick neutral freighter | Each station has its own offers. An order trades only with the station you choose, and your ship has to fetch the goods there. Money and storage count for both together | Rules for the freight are written on a branch, not tested |
| Neutral factories and more kinds of traders | The traders of 0.15 | Begun |
| The end of a match over the whole screen | The end as in 0.15.6 | Built and checked on its own branch, comes next |
| Taking over abandoned ships | A wreck is only scrap, as before | Built, checks not complete |
| Deeper balance | A small paired check, see below | After this version is out |

## What is new

### The map

The full table and what is not known are in [map-0.16.md](map-0.16.md). In short:

- **The belt is a quarter smaller**, 750 cells from the middle to the edge instead of 1000, and protected zones have a radius of 75 cells instead of 110. No rock from outside lies so close to a zone that somebody could mine it from inside.
- **Companies start out in the belt, among ordinary ore.** The best ground is in the middle, with more bare rock around better ore.
- **Two stations** stand opposite each other, 270 cells from the middle. Both are reached without going near the middle.
- **A quasar** stands in the middle. It shoots 14 bolts a second in random directions, as far as 150 cells. A staffed shield with energy that faces it stops them.
- **Stellium lies in both places**: six rocks outside, about 500 units, enough for every company at the table, and about 1000 more in the middle, under the bolts.

### Building and making things

The numbers of every room and good, before and after, are in [balance-economy.md](balance-economy.md).

- **Fabricators II and III** cost more, need more energy and have their own look. III is 4 by 3 cells. One Fabricator III is enough to finish. How much a second and a third one help has not been measured with the final recipes.
- **Drill II**: 3 by 3 cells, 4 bots, more reach, for ore that lies deep in rock. Drill I has 2 bots now. Nothing that is needed to get to stellium needs stellium.
- **Power core**: more energy than two reactors, on 3 by 3 cells, with one bot.
- **Power assembly**: a new good, made and traded, that only a Fabricator III makes. The heavy arms, the heavy shield, the large thruster, the Power core and the Hyperspace manifold need it.
- **The Warp energy core takes 24 reactor cores** instead of 8, and each reactor core and navigation array takes 2 stellium instead of 1. A whole warp drive takes 72 stellium instead of 18, and 76 have to be brought, because cores come in fours.
- **Reactor cores and navigation arrays are made four at a time**, in 60 seconds, from the common parts that used to make two. Without that, matches had no winner after 75 minutes.
- **Every company starts with 80 steel** instead of 40, because a Fabricator II takes 60 now.
- **Another recipe takes time**: nothing on a Fabricator I, 10 seconds on a II, 30 on a III. The first recipe is free. The list says how long before you choose, and the room counts down.
- **Bots carry energy in packets of 75** instead of 100. Shields were changed by the same share, so that one trip protects as much as before.

### Ships and bots

- **Bots use an airlock inside their own ship only when no corridor leads there.** Two parts of a ship without a corridor between them can work together, if each has an airlock. It is never a short cut. Between two ships nothing changes.
- **A stranded ship no longer blocks its company.** A ship that can never fly again (no reactor or energy, nobody who can bring it, although its command module is whole) now counts as lost, and the company gets its replacement ship. This fault is in 0.15.5 too.

### Rivals

- They pick fights that pay, answer attacks and may wipe out a company outside of protected zones. The same rules hold for every company, people and rivals. Nobody is spared for being weak or unarmed, and nobody cheats.
- A rival gives at most 15 orders a minute, 4 at once.
- They fetch stellium outside of the quasar's reach first. Struck by many bolts, they leave, mend their ship and come back. In the matches below they hardly went to the middle.

## Matches that are already running

They go on. 75 saved matches from 0.10.1 to 0.15.6 were opened with the final rules, played on for 3 minutes, saved and opened again. Nothing was lost or changed by opening them.

A match that is already running keeps its map, its one depot in the middle and its zones, has no quasar, and keeps its warp drive with 8 cores and 18 stellium and the old prices of rooms. A room of the old size stays that size. These things change for it too:

- The time to choose another recipe, the new recipes and the smaller packets of energy.
- A batch of cores or navigation arrays that is running gives two, as it was begun for. The next one gives four.
- The two bots of a Drill I, the wider sight, the airlock rule and the new rivals.

The practice game keeps its old map.

`RULES_VERSION` 25 (24 was never published), `SCHEMA` 11, `CONTRACT` 11. **Everybody in a match needs the same version**: a phone with 0.15 cannot join a match on 0.16.

## A small paired check of the balance

Whole matches between rivals, the same seeds as 0.15.5, up to 75 minutes each. Goods, money and energy were counted every five minutes, and nothing was missing or left over.

| Companies | Seed | 0.15.5, minutes | 0.16.0, minutes |
|---|---|---|---|
| 2 | 13001 | 35.0 | 51.5 |
| 2 | 13002 | 32.0 | 52.2 |
| 2 | 13003 | 36.8 | 57.4 |
| 2 | 13004 | 32.3 | 49.9 |
| 4 | 13101 | 36.7 | 56.6 |
| 4 | 13102 | 34.5 | 56.2 |

**Every match has a winner, but they take about 19 minutes longer than in 0.15.5, and longer than the 30 to 45 minutes that are aimed at.** Rivals spend much of the time flying for ore, and their first Fabricator III mostly comes after 17 to 27 minutes, once after 37, instead of 9 to 14. Six matches are few, and no person has played a whole one. This is the first thing to tune after the release.

## What was checked

The game code has not changed since `59ef68f`, except for one sentence in the help of the light shield. After that only tests, checks and notes changed. The computer was full all the time, so some checks were repeated alone after a time-out.

| What | On which commit | Result |
|---|---|---|
| Type check | the candidate | passes |
| All unit tests, in twelve parts | `59ef68f` | 1,208 pass, 48 are left out on purpose, 12 failed: they ran out of time on the full computer or still expected the old numbers. Each was corrected and passes on the candidate's code |
| Old saves from 0.10.1 to 0.15.6: open, play 3 minutes, save, open again | `59ef68f`, and those of 0.15.6 on the candidate's code | 75 of 75 |
| Whole match between rivals, saved every 31 seconds, against the same match without saving | the candidate | the same match to the end, also after a ship was lost |
| Starts with 2, 3 and 4 companies: every ore and both stations can be reached, bolts switched off | `59ef68f` | 45 of 45 |
| Browser: practice and a new match, live play against the host's rules, host with guest in one lobby and shooting at each other, building a second ship, two stations, time to change a recipe, Fabricators, power, goal | `59ef68f` | all pass. Four checks needed new expectations first (80 steel, one pick-up button for each station) |
| Browser: panels in 2 sizes, shields, limits, delete, attack, camera, moving, rooms, turning the phone, phone layouts, thrusters, battery and others, Chromium and WebKit | `28a6499`, an earlier commit of this version, before the prices, the Stellium outside and the last screen corrections | all pass that were run. Not repeated on the final commit |
| 0.15.6 and 0.16.0 in one lobby, both ways round | `d39485e` and the live version | both phones say "The phones have different versions of Belt Foundry. Update both to the same one, then join again." No match starts |

## What was not checked, and what is known

- A signed build, the update from an installed 0.15.6, and any real phone.
- `release-lock.json` and the signature are left to whoever signs.
- In the picture, bots that fly from airlock to airlock pass straight through rocks. If two hallways share one airlock, it does not join them.
- **Matches are too long**, see the table above.
- **More Fabricators III help less than planned.** At the very best one needs 12 minutes for a warp drive, two 8 and three 6 (calculated, without flying and mining). It was agreed that a winner should usually have three or four. With the final recipes there is too little work for that. This belongs to the balance after the release.
- **Rivals hardly use the middle**, because they get enough stellium outside. Whether it pays for a person is not known.
- With 3, 5, 6, 7 and 8 companies the ways to the nearest station are not equal, see [map-0.16.md](map-0.16.md).

What else is planned is in [remaining-work.md](remaining-work.md).
