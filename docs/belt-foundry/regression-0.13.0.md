# What the full checks of 0.13.0 found

Played on the signed public version `2f536d1` (build `0.13.0-b20261226.0608`), after it went out. Chromium and WebKit on Linux, no real phone.

## Faults

| Fault | How often | Mended in |
|---|---|---|
| **A new ship can stay half built for good.** The first ship stopped helping as soon as the new one had bots of its own. When the corridors from their quarters to the airlock were not built yet, those bots could not get out, and nobody brought the rest | 36 of 174 random ships that the builder accepts. With an ordinary first ship of ten bots and the airlock at the bow, 51 of 52. The first ship's own blueprint and the rivals' second ship were not affected | 0.14.0, and ships that stand still in saved matches go on by themselves |
| **A new ship laid out far away can lose touch.** It may be up to 45 cells away, measured to its middle. Once its airlock stood, the distance was measured to that | part of the number above. Moving the first ship closer helps in 0.13.0 | 0.14.0 |
| A match whose app was ended hard in the middle of play cannot be opened after an update. Known since 0.12.0 | only without a pause and without going to the background first | 0.14.0: it opens from the last full save, at most 15 seconds back |

What to do in 0.13.0 when a new ship stands still: nothing is lost. Update to 0.14.0, and it goes on.

## Checks that failed only because they expected something old

- The parts list expected guns to reach 70 cells. They reach 55 and 50 since 0.13.0.
- The meeting of two ships expected the cannon to hit first. Now the light beam of the first ship does.
- One four-phone check failed now and then in WebKit. When play stops, the host stores the match first and then shows its very last step, a tenth of a second of play. The check looked just before that. It now compares with the match itself, which did not move.

## What passed

| Checked | Result |
|---|---|
| All unit tests | 671 passed, none failed |
| Builder, drag and drop, drafts, parts list, resources, market, practice, rooms, battery room, meters, bottom bar, Move, Attack, panels, turning the phone, screens of 104 kinds, old browsers without a frame | passed in both engines |
| Two phones over real connections, one phone saving and coming back, four phones saving, leaving and coming back | passed in both engines |
| Four people: buying, pausing, leaving, reloading, sharing blueprints, sound, playing again | passed in both engines, but for the one above |
| 24 matches saved in the middle of a fight, 30 of whole matches from five versions | open with the same contents and go on |

## How long a match takes

96 whole matches between rivals.

| | Matches | Shortest | Middle | Longest | Below 30 min | Above 45 min |
|---|---|---|---|---|---|---|
| 2 companies | 24 | 29.1 min | 37.4 min | 52.7 min | 1 | 1 |
| 2 companies, first ship without a beam | 24 | 30.6 min | 36.0 min | 45.6 min | 0 | 1 |
| 4 companies | 24 | 31.7 min | 36.1 min | 44.5 min | 0 | 0 |
| 4 companies, first ship without a beam | 24 | 30.9 min | 34.3 min | 38.1 min | 0 | 0 |

- Every match had a winner. All goods were accounted for.
- The beam on the first ship makes a match one or two minutes longer. The first shot falls after 14 minutes at the earliest, so it does not disturb the start.
- With it, four companies lost 179 modules to each other in 24 matches, without it 60.

## Weapons

1344 duels with the same hull, crew and reactors on both sides, a third each at the front, sideways and turned away. The values are Kenneth's, and nothing here was tuned.

| | Light won | Heavy won |
|---|---|---|
| The same width of guns: 4 light cannons against 2 heavy ones | 12 | 12 |
| The same with a light shield each | 5 | 19 |
| The same width: 4 light beams against 2 heavy ones, with or without shields | 0 | 72 |
| The same money: 7 light cannons against 2 heavy ones, all four kinds of protection | 96 | 0 |
| The same money: 7 light beams against 2 heavy ones, all four kinds of protection | 96 | 0 |

- **Heavy guns are for ships that have little room, light guns for ships that have little money.** That is what the prices were meant to do.
- Cannons beat beams of the same width, 22 to 2 without shields. Against an interceptor and a shield together, 2 heavy beams beat 2 heavy cannons 21 to 3. So each has its use.
- A light shield lets nothing of 2 light beams through at once, but it runs dry: over a minute 37% gets through. One reactor cannot feed it.
- One reactor and ten bots keep 4 light cannons or 2 heavy ones firing at full speed over short ways. With 8 light or 4 heavy ones about 60% is left.
- A beam at the back or side of a ship that stays put never fires at something in front. Beams cover 160°.

## Not checked

- A real iPhone.
- Speed with many guns firing, next to the older versions.
