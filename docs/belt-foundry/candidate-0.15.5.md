# Belt Foundry 0.15.5, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.15.5` on the `cyclicalVentures` fork. It contains the signed 0.15.4 (`5bce51e`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, or in the game's own code without a screen.

It corrects one older fault. How one wins, prices, rooms, map and rivals are as before.

## What is corrected

**Bots mend a ship that was cut in two.** When the only corridor between two halves of a ship was shot away, bots often could not mend it. They only tried from one side, ran for steel that nobody could reach, and carried goods to rooms behind the gap. Now:

- the gap is mended from whichever side has bots and steel,
- a store counts only when somebody can carry something to it,
- steel is taken from aboard first, then from the depot or a ship beside it, and only then from what floats around, if the ship may collect.

**One case stays.** If all bots are in one half and the only steel is in the other, they do not get to it. Then it helps to go to the depot, or to bring a ship with steel close to it.

## Matches that are already running

- Every match that 0.15.4 can open opens here too. `SCHEMA` stays 10, `RULES_VERSION` goes from 22 to 23.
- As with every change of rules, a match that was cut off in the middle of play goes on from its last full copy, at most 15 seconds back.
- A ship that is cut in two in such a match gets mended, apart from the case above.
- All phones of one match need the same version. 0.15.4 and 0.15.5 cannot play together.

## What was checked

| Checked | Result |
|---|---|
| Types | no errors |
| All unit tests | 831 passed, none failed. 48 long sound tests were left out as usual |
| 10 saved moments of two older matches in which a ship was never mended, 5 minutes each | in 0.15.4 none of the 10 is joined again. In 0.15.5 8 are, after 4 to 104 seconds. The other two are the case that stays |
| 24 whole matches between rivals, two and four companies, each with both versions | 17 are the same to the end. The other 7 are exactly those in which a ship was cut in two. All have a winner, all goods and money are accounted for, and nobody stood still for long. On average 36.2 minutes, 35.8 before |
| Time for one step of a match | the same, 1.8 thousandths of a second on a busy computer |
| New ships, 240 per row, with Auto collect off, on, and with a full store | all 720 finished in the same time as in 0.15.4, and no goods were lost or appeared from nowhere |
| Whole matches saved by older versions | 54 of 54 from 0.10.1 to 0.15.3, with two and four companies, opened the same and played on for up to 9 minutes |
| Half-built ships saved by older versions | 36 of 36 opened, lost no room and were finished |
| Steel aboard and loose steel beside it | the steel aboard is used, whether the ship is in one piece or two. **Before this was corrected on the branch, bots flew out for loose steel** |
| A ship that breaks while bots carry something to the other half, and one that is saved while it is mended | nothing is lost, and it goes on the same to the tick |
| Every browser check of the game, 92 runs in Chromium and WebKit | 91 passed on the first try, painting, dragging and drafts included. One passed when it was run again, see below |
| Four people: leaving, orders, pausing, reloading, playing again, blueprints, shortages, sound | 18 of 18 runs passed, in both engines |

The unit tests, the browser checks and the four people ran on `152037e`. The saved matches, the whole matches and the new ships ran on `8355bbc`, which has the same game code. After that only this page and the list of remaining work changed.

**What did not pass at first.** Thrusters on the small screen, in WebKit: the start page of the development server did not come up within 9 seconds, before the game was opened. Run again by itself with the same code, it passed both times it was tried. Why the page did not come up is not proven. A server that shares its cache with others on this computer is the likely reason, and a published build has no such server.

**A tap right after a flick.** 0.15.4 named this: a tap on Undo could be lost in Chromium. It is measured now, with 305 tries.

| The finger moves 320 points across the screen in | and taps after | Lost |
|---|---|---|
| an instant, as only a check can | 0.1 s | 54 of 56 |
| an instant | 0.35 s | 6 of 57 |
| an instant | 1 s | 0 of 56 |
| 0.1 s, a flick | 0.1 s | 12 of 12 |
| 0.2 s, a flick | 0.1 s | 3 of 11 |
| 0.36 s, as a hand puts a part down | 0.1 s | 0 of 56 |
| 0.36 s | 0.35 s | 0 of 57 |

So putting a part down and tapping Undo at the pace of a hand works. Only after a flick, and right after it, a tap can be lost, and a second one works. The checks now move at the pace of a hand. The game itself is not changed for this.

## What was not checked

- A signed build, the update from an installed 0.15.4, and any real phone.
- `release-lock.json` and the signature are left to whoever signs. The lock still names 0.15.4.

What else is planned is in [remaining-work.md](remaining-work.md).
