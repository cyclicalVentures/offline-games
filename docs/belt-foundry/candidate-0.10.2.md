# Belt Foundry 0.10.2, candidate

A small fix, for movement only. It starts from the signed 0.10.1 (`44b1f94`, source `a944e5e`). Not signed: `release-lock.json` still belongs to 0.10.1, because only signing writes it. No real phone was used.

Kenneth saw that a ship swings around its point while it tries to meet its pose. That was real, and there were four faults.

| What was wrong in 0.10.1 | What it does now |
|---|---|
| **Queued points.** A point on the way counted only within 2.1 cells and slower than 0.5 cells/s, but the ship was told to fly through it at full speed. The first ship swung 30 cells to each side and had not passed the first of three points after two minutes | It passes a point within 4 cells, on the move, at a speed at which it can get round the corner. 90 cells over three points take 21.6 s |
| **The last pose.** Thrusters at the back also push when they turn. The ship reached its place, turned, was pushed up to 5 cells away and came back | It knows how hard it can turn without being pushed and push without being turned, and asks for no more than that. It turns while it slides in, and brakes in step with the distance |
| **After "arrived".** It could still move at 0.5 cells/s and nobody braked. It drifted 1.4 to 3.2 cells further | It has arrived only when it lies in place, and then it brakes to a full stop |
| **Weak ships.** Anything slower than 0.025 cells/s was stopped, also while its thrusters pushed. A loaded ship with one weak thruster could never start backwards | Whatever thrusters push is left alone |

## In place means

At most **0.35 cells** and **2 degrees** off, slower than 0.15 cells/s and 1.5 degrees/s. Then it brakes to exactly zero. A ship that lies still for 20 s short of that, although its thrusters run, gives up with the notice "Route blocked". It never says that it arrived when it did not. Time without a pilot or without energy does not count, so an order waits for as long as that takes.

A ship that nobody can turn does not exist in the game: the flywheels sit in the command module, and without a working one there is no pilot. The test holds the heading fast instead.

## Measured

180 orders for each ship: 1 to 90 cells, four directions, five headings. `npx tsx tests/belt-foundry/flight-lab.ts`, 15 s for all nine ships.

| Ship | In place for good, half of the orders: before, now | Went away and came back: before, now | Off 10 s later, worst: before, now |
|---|---|---|---|
| First ship | 19.4 s, **9.9 s** | 71, **0** | 1.61, **0.17** cells |
| First ship, full | 19.6 s, **10.5 s** | 71, **0** | 1.38, **0.16** |
| Left thruster only | 20.6 s, **12.6 s** | 58, **0** | 1.78, **0.16** |
| Right thruster only | 20.4 s, **12.6 s** | 59, **0** | 1.78, **0.16** |
| Left only and full | 21.3 s, **13.7 s** | 57, **0** | 2.28, **0.16** |
| Thrusters that keep running dry | 20.7 s, **10.1 s** | 76, **0** | 2.54, **0.31** |
| The same with one thruster | 23.0 s, **13.9 s** | 77, **0** | 3.23, **0.19** |
| Grown ship of a rival, 4 thrusters | 26.8 s, **14.0 s** | 100, **0** | 1.43, **0.15** |
| Grown, full, 1 thruster | 41.3 s, **29.9 s** | 95, **0** | 2.51, **0.20** |

"For good" means within 0.7 cells and 5 degrees from then on. The nose turned back in 49 of 1620 orders before, now in none. 17 orders never ended before, now all do. Close to the end no thruster changes direction more than 3 times a second.

Error and speed over time. First ship, 8 cells ahead and turned right round:

| Seconds | 2 | 4 | 6 | 8 | 10 | 12 | 14 | end |
|---|---|---|---|---|---|---|---|---|
| Before: cells off | 8.1 | 5.1 | 1.5 | 1.5 | **4.3** | **4.0** | 1.5 | 0.49 at 15.5 s, still 0.47 cells/s, then 1.15 off |
| Before: degrees off | 164 | 113 | 110 | 77 | 33 | 1 | 0 | |
| Before: cells/s | 0.8 | 2.1 | 1.5 | 1.4 | 1.3 | 1.3 | 1.0 | |
| Now: cells off | 7.7 | 4.0 | 1.4 | 0.3 | | | | 0.15 at 8.9 s, 0.09 cells/s, then 0.14 off and still |
| Now: degrees off | 172 | 93 | 16 | 0 | | | | |
| Now: cells/s | 1.4 | 1.7 | 0.9 | 0.3 | | | | |

Left thruster only, 25 cells back, same heading. Before: 0.7 cells off after 16 s, 4.6 after 20 s, done at 25.8 s. Now: 5.7 after 14 s, 2.5 after 16 s, 0.7 after 18 s, done at 19.9 s.

**Points on the way**, seconds until each was passed, first ship:

| Route | Before | Now |
|---|---|---|
| Three in a line, 30 cells apart | never within 120 s | 6.7, 9.8, 21.6 |
| Two corners, 40 cells apart | never | 9.1, 20.2, 39.8 |
| Out and back | never | 11.2, 33.3 |
| Four close ones in a zigzag | 5.9, 11.3, 16.8, 22.3 | 2.8, 5.1, 7.4, 14.0 |

Only the last point of a route is a pose. A heading given to a point on the way is not flown to, because that would mean stopping there. **I assumed that.** If a point on the way should be able to say "stop and turn here", it needs its own sign on the screen.

## What it does to matches

`RULES_VERSION` is 15. `CONTRACT` stays 7 and `SCHEMA` 10, nothing changes for guests or on the screen. A match that was left, paused or sent to the background in 0.10.1 opens in 0.10.2. As with every change of rules, one that crashed in the middle of play and has orders after its last full copy says that it is from another version.

| Rivals only, seeds 101 to 116 | 0.10.1 | 0.10.2 |
|---|---|---|
| 3 rivals: half over by, all within | 34:14, 29:48 to 39:45 | 32:43, 28:58 to 38:44 |
| 3 rivals: over in 30 to 45 minutes, standing still | 94%, 2 times | 94%, never |
| 2 rivals: half over by, all within | 32:58, 30:05 to 40:09 | 35:13, 27:58 to 37:56 |
| 2 rivals: over in 30 to 45 minutes, standing still | 100%, never | 81%, never |

Three of the 16 matches with two rivals now end between 27:58 and 30:00. Nothing was tuned against that here. The follow-up changes the pace anyway and settles it. Mining brings the same, thrusters work a quarter less while a ship mines, and a tick takes as long as before (1.28 ms).

One older test was wrong and is corrected: the advice for carrying bots while mining is about one and a half times what they need, in 0.10.1 as well. It was only ever checked on one map where that did not show.

## Tests

The whole unit suite on this source: 629 passed, 48 skipped (they only measure time), none failed. Types are clean.

- `tests/belt-foundry/flight.test.ts`: nine ships to nine poses, points on the way, taking back the last point, Stop, a new order in full flight, held fast, unable to turn, out of energy, and saving at any moment with exactly the same flight afterwards.
- Nothing of the interface changed, so the browser suites of 0.10.1 were not run again. The combined follow-up gets the whole round.

**For root, on the signed build:**

```
BELT_DIST=<signed 0.10.2> npx tsx scripts/e2e-belt-foundry-flight-update.ts --from=<published 0.10.1>            # and again with --webkit
BELT_DIST=<signed 0.10.2> npx tsx scripts/e2e-belt-foundry-upgrade.ts --from=<published 0.10.1>
PWA_DIST=<signed 0.10.2> npx tsx scripts/e2e-pwa-update.ts --from=<published 0.10.1>
```

The first one is new. It leaves a match of 0.10.1 while a ship flies over several points, updates, closes the server, compares the saved match byte for byte, goes on and waits until the ship lies still in place. I tried it with an unsigned build that never left this computer: in both engines the update was installed and the match was the same byte for byte. The rest, from Resume to the ship at rest, has **not been seen to the end** yet. The second one now knows the published 0.10.1 by its hash.
