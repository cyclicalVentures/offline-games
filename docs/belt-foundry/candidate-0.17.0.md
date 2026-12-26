# Belt Foundry 0.17.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.17.0` on the `cyclicalVentures` fork. It contains the signed 0.16.1 (`7c45b8d`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, with touches made by the browser, or in the game's own code without a screen.

One thing is new: **an abandoned ship can be taken over by anybody.**

## What is new

A ship that lost its command module and all its bots is abandoned. Until now it was only scrap. If one of its airlocks still works, it can now be claimed:

1. **Tap the wreck, tap Claim.** The panel shows what lies aboard and what the ship needs to fly again.
2. Your ship flies there by itself, if it is not close enough yet, and one of its bots goes over through the airlock.
3. **The first bot to get in makes the ship its company's.** If two companies send one, the other bot comes back.
4. The ship does nothing yet. It flies as soon as your bots have built a command module, a reactor and quarters in it, whichever of them are missing, from real parts. So stay close.

- **Rooms and cargo that survived stay as they were.** Rooms that were shot away are planned again, and bots build them from real materials.
- No bots come with it, and nothing is given away: every unit of goods is counted before and after.
- **Anybody may claim it**, also the company that lost it, and rivals by the same rules.
- Without a working airlock it is only scrap, as before. Drills can still take any wreck apart. They leave one that can be claimed alone, unless you send them to it.
- A ship with bots aboard can never be taken over.
- **Call it off** in the same panel, or send your ship somewhere else.
- A claimed ship that nobody is near for two minutes is abandoned again.
- **All three warp drive rooms on a claimed ship do not win** before it has a command module and bots at their posts. The way to win has not changed.

Map, prices, rooms, stations and protected zones are as in 0.16.1.

## Matches that are already running

- `RULES_VERSION` is 26 now, `SCHEMA` 11 and `CONTRACT` 11 stay. **Everybody in a match needs 0.17.0.** A phone with 0.16 is told to update when it joins.
- Every saved match opens unchanged. A wreck that is already there stays scrap. Ships that are lost from now on can be claimed.

## What was checked

| What | Result |
|---|---|
| Type check | passes |
| Unit tests | 1,252 pass, 48 are left out on purpose (long studies) |
| Saved matches from 0.10.1 to 0.15.6: open, play 3 minutes, save, open again | 72 of 72 |
| Saved matches of 0.16.0 and 0.16.1, the same | 14 of 14 |
| 8 whole matches between rivals, 2 and 4 companies | all have a winner, after 47 to 57 minutes. The six that were played with 0.16.0 end at the same minute with the same winner. Goods, money and energy add up |
| Two companies for the same wreck, a lost only ship, incomplete repair, no airlock that works, scrap, saved and opened at every moment of a claim | unit tests, all pass |
| Browser: claim by finger from start to flight, called off, the game closed while the bot is outside, small phones, Chromium and WebKit | 5 of 5 |
| Browser: host and guest go for the same wreck, one of them gets it | 2 of 2 |
| Browser: airlocks, a new match, two phones, stations, quasar, shooting, phone layouts | 12 of 12, two of them after the check itself was corrected, see below |
| 0.16.1 and 0.17.0 in one lobby, both ways round | both phones say that the versions differ and that both have to be updated |

Two checks failed at first, and the checks were changed, not the game:

- The Wi-Fi check waited for a line that the full-screen summary of 0.16.1 no longer has. It passes with the new line.
- The airlock check in Chromium lost a tap on a folder of the builder in 3 of 6 tries, and in 1 of 3 with the published 0.16.1. It let go of a room while the finger still moved. Chromium takes that for a flick and swallows the next tap. With a finger that rests for 0.15 seconds first, it passed 4 of 4. **The lost tap after a flick is in the published version too** and is on the list of small things.

## How much a claim gives

**It is a big prize for whoever wins a fight.** An armed ship shot three kinds of ships down from 8 sides each, aiming at the command module first and then at the quarters. The ship under fire held still.

| Result | Fights |
|---|---|
| The wreck can be claimed | 22 of 24 |
| Of those, at least three quarters of the ship is still there | 15 of 22 |

In the 8 whole matches between rivals nobody claimed anything: only two ships were lost, in one match, and neither had an airlock left. **So these matches do not show whether a claim makes a leader stronger still.** That needs matches with more fights, and people. The company that lost its last ship still gets a new one, as before.

## Not checked

- A signed build, the update from an installed 0.16.1, and any real phone.

What else is planned is in [remaining-work.md](remaining-work.md).
