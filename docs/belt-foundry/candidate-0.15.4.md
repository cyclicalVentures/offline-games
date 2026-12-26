# Belt Foundry 0.15.4, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.15.4` on the `cyclicalVentures` fork. It contains the signed 0.15.3 (`ce62ff5`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, or in the game's own code without a screen.

It corrects one fault of the published game and two things on small screens. How one wins, prices, rooms, map and rivals are as before.

## What is new

**Ships between rocks keep to one way.** A ship has two ways to choose from: one with plenty of room beside it, and one with little. Close to rocks the roomy one could come and go with every step, and the ship turned to and fro between the two. In one test match it did not get out for 14 minutes. Now it remembers that it took the narrow way and changes only for one that is clearly shorter. It also takes the narrow way when the roomy one is more than one and a half times as long.

**The whole name of a room while building.** On small phones the name of the chosen room was cut off, and its end is what tells the sizes apart. It takes two lines now. On the narrowest screens Pan and Select several are hidden while a part is in the hand. A drag moves the view anyway, and Done puts the part away.

**The tapped room stays in sight.** The card with goods is hidden while a panel is open, on every screen size, and comes back afterwards.

## Matches that are already running

- Every match that 0.15.3 can open opens here too. `SCHEMA` stays 10, `RULES_VERSION` goes from 21 to 22.
- As with every change of rules, a match that was cut off in the middle of play goes on from its last full copy, at most 15 seconds back.
- A ship that swings between rocks in such a match gets to its goal. Saved in 0.15.3 at three moments and opened here, it arrived after 34 to 36 seconds. In 0.15.3 it had not after 10 minutes.
- All phones of one match need the same version. 0.15.3 and 0.15.4 cannot play together.

## What was checked

| Checked | Result |
|---|---|
| Types | no errors |
| All unit tests | 818 passed, none failed. 48 long sound tests were left out as usual |
| 150 difficult spots between rocks, picked because the roomy way comes and goes there | in 0.15.3 one ship never arrived. In 0.15.4 all did, 2,352 seconds sooner all together. The largest loss of a single flight was 14 seconds |
| 299 ordinary starts close to rocks | all arrived in both versions. 11 flights changed, 258 seconds shorter all together |
| 300 further starts that were not used to make the correction | all arrived in both versions. 13 flights changed, 125 seconds shorter all together |
| Do ships touch rocks more often? | 31 of those 300 flights moved a rock, 30 in 0.15.3. The new one pushes a small rock on a narrow way and arrives 5 seconds later. Nothing is damaged by it |
| 500 random ships, the ones from the 0.15.3 check | all arrived |
| Whole matches saved by older versions | 54 of 54 from 0.10.1 to 0.15.3, with two and four companies, opened the same and played on for up to 9 minutes |
| Half-built ships saved by older versions | 36 of 36 opened, lost no room and were finished |
| A match saved on the narrow way | goes on the same to the tick |
| Every browser check of the game, 92 runs in Chromium and WebKit | 91 passed on the first try. The one for drafts in Chromium passes most of the time, in 0.15.3 too. See below |
| Four people: leaving, orders, pausing, reloading, playing again, blueprints, shortages, sound | 18 of 18 runs passed, in both engines |
| Room names while building, 568, 640 and 844 wide, both engines | eight of the longest names are whole, on one line or two |
| Goods card, 568, 844 and 956 wide, both engines | gone with every panel over the map, and back as it was after closing, with the cross or by a tap beside the panel |

The unit tests ran on `a99920e`, the browser checks on `a99920e` or `3c03a9d`. Between the two only two check scripts changed, not the game. After that only this page and the list of remaining work were added. The flights ran on the same route code before the small screens were joined to it.

**What did not pass every time**

The check for drafts in the builder, in Chromium. It drags a part onto the ship and taps Undo about half a second later. Now and then nothing is undone. I first took this for a busy computer, but it also happened on a quiet one.

- Unchanged check on 0.15.4: 7 of 10 runs passed. 2 failed: one is shown to be the lost tap, the output of the other was not kept, but it stopped after the same time. 1 did not get past the start screen because two servers were started at the same moment.
- Unchanged check on the published 0.15.3: 4 of 5 passed, and 1 lost the tap at the same step. So it is not new.
- In a lost one the finger goes down and up on the Undo button, but Chromium sends no click after it. The game does nothing there that would stop one. A second tap worked.
- The likely reason is that Chromium takes a tap shortly after a very quick swipe for the end of that swipe. The check swipes faster than a hand does. Whether it can happen on a real Android phone is not known.

## What was not checked

- A signed build, the update from an installed 0.15.3, and any real phone.
- `release-lock.json` and the signature are left to whoever signs. The lock still names 0.15.3.

## Faults that are still in it

**A ship cut in two.** This one is in every version since 0.13.0 at least, and the notes of 0.15.3 should have named it. When the only corridor between two halves of a ship is shot away, bots sometimes cannot mend it and run back and forth for nothing. Nothing is lost, and the match goes on. A correction exists on its own branch, but it is not fully tested. It comes as the next small version.

**A tap right after a quick swipe can be lost** in Chromium, see above. Tapping again helps.

**A panel can cover the room that was tapped**, when the room lies in the right part of the map. The goods card no longer adds to that, but the panel itself still does.

What else is planned is in [remaining-work.md](remaining-work.md).
