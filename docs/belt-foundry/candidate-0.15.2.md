# Belt Foundry 0.15.2, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.15.2` on the `cyclicalVentures` fork. It contains the signed 0.15.1 (`31011b2`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux.

Only what is on the screen changed. The rules of a match, the saves and the messages between phones are the same: `CONTRACT` 11, `RULES_VERSION` 20, `SCHEMA` 10. The version that two phones compare is the same as in 0.15.1 (`11.10.20.8099cf6ca6f54766`), so they can play together.

## What is new

**Icons in the ship's bottom bar.** Up to 875 px wide every button with a word had lost its icon. Now the icon stands above the word. In a fight, with a rescue on the way or with planned rooms the last buttons could also be off the screen on some phones up to about 930 px. They fit now, or the bar can be moved sideways on the smallest phones.

**Delete in the ship builder.** It is always there, red with a trash can, beside Undo and Redo: for one room, and for several with "Select several", where there was none before. It is one step of Undo, and nothing is taken down before Apply. It no longer stands where Place was, where a quick second tap could remove the new room again.

**Painting waits for a hold.** With a part in the hand a drag moves the view, for corridors and plating too. A finger that rests for about a third of a second paints until it is lifted, with a gold ring around it. The time counts from when the finger came down, also when the phone was busy at that moment. The next finger starts from the beginning. A tap lays one part.

**The tutorial says what it is about.** It begins with the warp drive: three rooms on one ship, all running at once, before the rivals. Then the race counter at the top, then the way from ore to the drive.

**Fabricators have no limit by default.** A recipe runs until the goods for it run out or storage is full. A limit can be set under Advanced. Limits that were already set stay, in running matches too.

**A fabricator that stopped at its limit says so.** It gets a mint sign, a tick under a line, that can be seen from far away too, and close up the count, such as 40/40. Its panel and the list of rooms say "Production limit reached", with how much there is, the limit and that it goes on by itself below it. Before there was only a tiny dark tick in a corner, and only close up. It is told apart from switched off, storage full, missing goods, no energy and no bots. At the limit the last three do not matter and are not shown. A rival still sees nothing of this.

**Fields in a room's panel stay put.** Each time a batch began or ended, or a reason came or went, the panel moved its buttons to new places. A tap at that moment could be lost, and while typing a limit the keyboard closed. This is older than 0.15.2. Now everything that comes and goes has its own place.

**Shields are drawn as what they are.** A shield stops shots only at the curve in front of it, light ones over 180°, heavy ones over 120°. The match did this already. The picture showed a closed area with walls at the sides, which was wrong. Now there is only the front edge with a faint strip behind it.

## What was checked

Everything in this table ran on `70ff86a`. After that only this page was added.

| Checked | Result |
|---|---|
| Types | no errors |
| All unit tests | 799 passed, none failed. 48 long sound tests were left out as usual |
| Every browser check of the game, 92 runs in Chromium and WebKit | all 92 passed. 12 of them had stopped at first because the temporary disk of the computer was full of pictures. Those 12 were run again from the start, with the same code |
| Limit reached, 844, 568 and 956 wide, both engines | from 54 down to 7 points a cell the sign can be seen, its words fit, a limit can be typed while batches end, steel thrown out starts it again up to the limit, and the match shows the same after closing and opening it |
| The same on two phones, in a unit test | same sign for the guest before and after both close the game. The host sees the ship and nothing of what the fabricator does |
| A hold while the phone is busy, both engines | paints. **Before the correction it did not**, in all three tries in each engine. A quick swipe still lays nothing |
| Fields of a room's panel, 6 changes of its state, both engines | the limit field, the recipe and the priority keep the focus every time. **Before the correction none of them did** in Chromium |
| Four people: leaving, orders, pausing, reloading, playing again, blueprints, shortages, sound | 18 of 18 runs passed, in both engines |
| Whole matches saved by older versions, and half-built ships | 16 whole matches from 0.13.0, 0.14.0 and 0.15.0 with two and four companies opened the same and played on for 9 minutes. All 36 half-built ships from older saves opened, lost no room and were finished. The code that runs and saves a match is the same as in 0.15.1, so matches from 0.15.1 were not tried separately |

**What did not pass at first**

- A first full round ran on `5d611a1`. It found the two faults above, the hold on a busy phone and the fields that moved. Both are corrected, and everything was run again from the start.
- The other failures of that round were in the checks: they expected texts from before this version ("same hull", "Project"), painted without a hold, or took the empty space of the font below a line for cut-off text. The scripts were corrected.
- Four long unit tests did not finish within their own limits of 20 to 240 seconds while everything ran at once. With more time, and nothing else changed, all four passed.

## What was not checked

- A signed build, the update from an installed 0.15.1, and any real phone. On a real phone these are worth a look: painting after a hold, typing a limit while the fabricator works, the icons of the bottom bar, and Android with larger text.
- The buzz when painting begins only exists on Android. iPhones do not offer it to a page.
- `release-lock.json` and the signature are left to whoever signs. The lock still names 0.15.1.

## A fault that is still in it

It is in the published versions too. While a new ship is being built, a bot can drop 3 steel beside it, at the moment a corridor is not finished yet. With Auto collect switched off nobody picks it up, and the ship is never finished. In a test it happened with 5 of 24 internal ship numbers. Switching Auto collect on should bring the steel back. That was not tried yet. The correction changes how a match runs, so it comes with the next version of the rules.

Not in this version: map, quasar, stations, prices, trading, rivals, drills, new looks of the fabricators and the smaller quarters. They change the rules of a match and come together later.
