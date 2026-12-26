# What the full checks of 0.15.0 found

0.15.0 went out before all checks were done, on Kenneth's word. This is what the rest of them said. The source is the signed `e37830b`. Chromium and WebKit on Linux, no real phone.

## Faults

**A draft that cannot be applied any more.** Kenneth reported this from a real match. When the rooms of a ship changed after somebody had looked at it in the builder, Apply stayed locked with "Hull changed. Reset the draft to get current rooms", and there was no Reset on that screen. It is mended in 0.15.1. Cause and workaround are in [candidate-0.15.1.md](candidate-0.15.1.md).

| Fault | How bad | Mended in |
|---|---|---|
| **Choosing a part is slow in a very large design.** The builder looks for a good spot, and judged the whole design again for each of up to 160 places. Older versions did the same | 0.05 s for the first ship, 0.2 s for 120 rooms, 0.6 s for 380 on the computer used here. A phone takes several times that. Nothing goes wrong, it only waits | 0.15.1: about five times quicker, with the same spots. 6000 random designs, broken ones too, gave exactly the same answer both ways |

Nothing that loses, doubles or damages anything was found. An older fault with ships cut in two is at the end.

Painting in a design of 380 rooms still runs at only about 9 pictures a second on a processor slowed down four times. With 120 rooms it is about 14, and an ordinary ship is smooth. That was left as it is.

## Checks that failed, but not because of the game

- The check of room edges puts a rival ship into a save and sometimes looked before the game had. It waits now.
- The stress check with 380 rooms ran out of time twice, while the computer was busy, at the slow step above.

## What passed

| Checked | Result |
|---|---|
| Every browser check: builder, painting, selecting, drag and drop, drafts, thrusters, resources, market, second ship, practice, battery room, Move, Attack, panels, layouts, turning the phone | passed in both engines |
| One phone saving and coming back, two phones over real connections, four phones saving and coming back | passed |
| Four people: leaving, orders, pausing, reloading, playing again, blueprints, shortages, sound | all 16 runs passed in both engines |
| **Four people placing two ships each in the same moment, with parts for one** | each got one and was refused the other. A lost connection, a phone closed and opened, and the host closed and opened in the middle of building changed nothing. All four ships were finished, no money was spent, and all goods were accounted for |
| A touch that ends badly while painting or moving 350 rooms at once: the phone takes it away, or another app opens | nothing was laid or moved, also not a second later, and the selection stayed |

## How long a match takes

Whole matches between the simple rivals that are in the game, 24 of each kind, with fixed random numbers. Times in minutes. "With a beam" means that every first ship has the small beam it has in the game, "no beam" that all begin unarmed.

| Match | Shortest | Middle | Longest | Under 30 | Over 45 | Rooms lost |
|---|---|---|---|---|---|---|
| 2 companies, with a beam | 29.1 | 37.5 | 50.8 | 1 | 2 | 74 |
| 2 companies, no beam | 30.4 | 35.6 | 42.9 | 0 | 0 | 27 |
| 4 companies, with a beam | 31.7 | 35.9 | 39.6 | 0 | 0 | 114 |
| 4 companies, no beam | 29.7 | 35.1 | 38.7 | 1 | 0 | 62 |

All 96 had a winner, and all goods and all money were accounted for. This says how long a match between these rivals takes, not how long people take.

In 5 of the 96 one company stood still for minutes while the others played on. The same 96 with 0.13.0 also had 5. I looked at each of them:

| Company | Why | New? |
|---|---|---|
| Four companies with a beam, match 3. Two companies with a beam, match 8 | **A real fault, below** | no |
| Four with a beam, match 16 | The rival flies to ore that its own stores do not take. A weakness of the simple rivals | no |
| Four with a beam, match 24. Four without, match 13 | Stood still at the same moment in 0.13.0 | no |

## An older fault that these matches showed: a ship cut in two

When the only corridor between two halves of a ship is shot away, bots sometimes cannot mend it. The steel lies loose in one half, or the storage room is in the other. Bots then run back and forth for nothing. In one saved match they made 659 such trips in 90 seconds, and the ship never got well again.

- It is the same in 0.13.0, 0.14.0 and 0.15.0 from the same saved moment.
- Nothing is lost or doubled, and the match goes on.
- It is mended on its own branch. Because bots then decide differently, it needs a new `RULES_VERSION`, so it is **not** in 0.15.1.
