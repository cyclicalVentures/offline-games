# Belt Foundry 0.15.3, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.15.3` on the `cyclicalVentures` fork. It contains the signed 0.15.2 (`0fea90d`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, or in the game's own code without a screen.

It corrects two faults of the published game and changes nothing else. How one wins, prices, rooms, map and rivals are as before.

## What is corrected

**Ships that flew round their goal for ever.** A heavy room, such as a warp core or a manifold, far to one side of one large thruster turns the ship when it pushes ahead. The pilot held against that with the sideways push of the thruster. That push carried the ship round its goal, the nose followed the goal, and it never got there, sometimes even with a single place to go to. Such a ship now points a little beside its goal, so that its whole push goes there. Near a point it first turns without moving. Ships that are in balance but turn very slowly got the second part too, because three of them circled as well.

**New ships that were never finished.** While a new ship was being built, a bot could find a corridor that was not joined to the ship yet, and let its 3 steel go. With exactly enough goods, and Auto collect off at the ship beside it, nobody fetched them. A bot now keeps its load and looks again for up to 20 seconds, as long as something is still being built there. In a fight nobody waits.

## Matches that are already running

- Every match that 0.15.2 can open opens here too. `SCHEMA` stays 10, `RULES_VERSION` goes from 20 to 21.
- As with every change of rules, a match that was cut off in the middle of play goes on from its last full copy, at most 15 seconds back.
- A ship that circles in such a match gets to its goal.
- A new ship that already lost its steel still needs one thing: **Auto collect on at the ship beside it, the one with a storage room.** Then it is finished about half a minute later.
- All phones of one match need the same version. 0.15.2 and 0.15.3 cannot play together.

## What was checked

Everything in this table ran on `e99d532`, or, for some of the flights, on the commit before it, which differs only in the version number of the package. After that only this page was added.

| Checked | Result |
|---|---|
| Types | no errors |
| All unit tests | 816 passed, none failed. 48 long sound tests were left out as usual. Two of the 816, a match of 10,000 ticks and a whole race, did not finish within their own limits of 60 and 90 seconds while everything ran at once. With more time, and nothing else changed, both passed, after 28 and 92 seconds |
| Ships that circle: 500 random ships, each sent to one to four places | in 0.15.2 44 of them never arrived, 40 of those with a single large thruster. In 0.15.3 all 500 arrived. So did 1,000 further random ships that were not used to make the correction |
| The same ships in old matches | matches saved in 0.15.2 with a circling ship open, and the ship arrives after 37 to 79 seconds |
| Is an ordinary ship slower now? | Some ships that turn poorly are, on some routes. The largest loss among the 500 was 38 seconds. All of them stopped within 0.2 cells of their goal |
| New ships, 240 per row, with exactly enough goods | 0.15.2 with Auto collect off: 16 never finished. 0.15.3 with it off, with it on, and with a full store: all 720 finished, and no goods were lost or appeared from nowhere |
| Building speed | three whole matches ran the same to the tick as in 0.15.2, and the new ships that 0.15.2 did finish took the same time (224 of 240) |
| Whole matches saved by older versions | 48 of 48 from 0.10.1 to 0.15.2, with two and four companies, opened the same and played on |
| Half-built ships saved by older versions | 36 of 36 opened, lost no room and were finished |
| Every browser check of the game, 92 runs in Chromium and WebKit | 90 passed at first. The other two passed when they were run again by themselves, with the same code. See below |
| Four people: leaving, orders, pausing, reloading, playing again, blueprints, shortages, sound | 17 of 18 runs passed at first. The last one passed when it was run again by itself, with the same code |

**What did not pass at first**

Three WebKit runs stopped while several checks shared a busy computer. What is on the screen is the same code as in 0.15.2.

- Dragging parts in the builder: the check gave up waiting for a button to stand still.
- Painting corridors on the smallest screen: the check lifts its finger after 60 ms and expects no paint. The page was so busy that something was painted. Most likely the finger really rested longer than that, but the check did not measure it.
- Four people playing again: the flight menu closed before the check could tap "Save & exit". The game closes that menu when a pause arrives. Most likely one phone lost its connection for a moment, but the check did not record it.

Each of the three was then run twice more, one check at a time, and passed both times.

## What was not checked

- A signed build, the update from an installed 0.15.2, and any real phone.
- `release-lock.json` and the signature are left to whoever signs. The lock still names 0.15.2.

## A fault that is still in it

It is in the published versions too. Between two rocks a ship can swing back and forth because the wide way round and the narrow way through take turns being the better one. It was seen in one test match, where a ship did not get out for 14 minutes. Until then it helps to send the ship to another place first: with a stop 60 cells away it got out in 7 of 8 directions within five minutes, and without a stop it did not. The correction exists on its own branch and comes in the next small version, with the changes for small screens.

Not in this version: map, quasar, stations, prices, trading, rivals, drills, new looks of the fabricators and the smaller quarters. They change the rules of a match and come together later.
