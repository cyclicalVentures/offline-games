# Belt Foundry 0.21.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.21.0` on the `cyclicalVentures` fork. It contains the signed 0.20.0 (`85b20f7`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, with touches made by the browser, or in the game's own code without a screen.

One thing is new: **rivals look after themselves better, above all near the quasar and near the end.** No rule, price, room or recipe is different, and the way to win is the same.

## What is new

1. **A fault is corrected: rivals no longer let the quasar shoot their ship to pieces.** After a pause for repairs a rival could not leave again for four minutes, however badly it was hit, and it counted only the rooms that still stood, so a ship that had lost a third of them looked fine to it. In one match a rival lost its whole ship like that, 81 rooms, without any fight. This is in the published versions from 0.16.0 on. Now it leaves whenever its ship is badly hit, lost rooms count, and it stays out of the bolts until it is whole again. In the same start it now keeps its ship and loses no room to the quasar.
2. **They know that bolts are thicker near the quasar.** They fly off in all directions, so twice as many hit at half the distance. Rivals dig, pick things up and look around further out.
3. **They finish the project before they buy more guns.** Two heavy guns take as long to make as the warp core. After one fight near the end both sides used to build two first.
4. **After a raid they build what the ship needs first.** When only the last module of the project is missing, armor, radar, interceptor and extra drills wait until it stands.
5. **Whoever runs from a fight turns back to work after 15 seconds without anybody in sight.** They used to fly all the way home, up to four minutes, though nobody followed.

## Do they play better?

New rivals against those of 0.20.0 in the same match, each with its complete own code. The starts, 12001 to 12012, were never looked at before. Every start was played from both sides, so that a good place helps both the same. With everybody playing the old way, the mixed code repeats four known matches of 0.20.0 exactly.

| | New ones won | By chance |
|---|---|---|
| Two companies, 12 starts, 24 matches | 15 | 12 |
| Four companies, two of each kind, 6 starts, 12 matches | 7 | 6 |
| **Starts in which the version decided who wins** | **4 of 4** | 2 of 4 |

- In the other 14 starts the same place won with either version. **So they play a little better, but four starts are few**: that much happens by luck once in 16 times.
- They lose more rooms than the old ones on the way: 267 against 183 in these 36 matches, 77 of them in one lost fight. They go back to work sooner and buy fewer guns at the end.
- Part by part, on practice starts, counting only those where it decided who wins: finishing first 2 for and 0 against, armor later 1 and 0, turning back 3 and 1.

## The same 18 starts with 0.20.0 and with 0.21.0

The same untouched starts, 12 with two rivals and 6 with four, all of one version:

| | 0.20.0 | 0.21.0 |
|---|---|---|
| Have a winner within 75 minutes | 17 of 18 | 18 of 18 |
| Length in the middle | 51.6 min | 52.7 min |
| With two rivals, with four | 55.4, 48.2 | 55.8, 48.0 |
| Done within 50 minutes | 6 | 6 |
| Longer than 60 minutes | 4 | 2 |
| Ships lost | 1 | 0 |

- **Matches are not measurably shorter.** Pair by pair the difference is 0.2 minutes longer, give or take 0.9. Seven got shorter, and the one without a winner now ends at 74.9.
- Where it does help is a match that is already in its long end. Five saves of 0.20.0 from the middle of the project, with rivals that were arming, go on like this:

| Save | Ended with 0.20.0 | Ends with 0.21.0 |
|---|---|---|
| Two rivals, 13001, from minute 42, 46 and 50 | 64.3 | 55.4, 55.2 and 56.4 |
| Four rivals, 13107, from minute 40 and 46 | 60.6 | 54.7 and 55.0 |

These two matches were picked because they were long, so they show what the change does, not how often.

The 24 known starts, 16 with two rivals and 8 with four, went better than the untouched ones:

| | 0.20.0 | 0.21.0 |
|---|---|---|
| Have a winner within 75 minutes | 24 of 24 | 24 of 24 |
| Length in the middle | 50.8 min | 48.8 min |
| With two rivals, with four | 51.8, 48.6 | 50.0, 47.2 |
| Done within 50 minutes | 12 | 14 |
| Longer than 60 minutes | 6 | 3 |
| Shortest and longest | 46.1, 71.5 | 46.0, 67.8 |

Pair by pair they are 2.8 minutes shorter on average, give or take 0.9: 13 got shorter, 11 stayed the same and none got longer. **But these starts were used to choose the changes**, so the untouched ones above are the fairer test. Taken together: fewer very long matches, and no proof that the usual match is shorter.

## What was tried and left out

One rival all alone, the same eight starts each time. A start without a win after 60 minutes counts as 60. The give or take is that of the difference:

| | Minutes until it wins, on average | Difference to 0.20.0 |
|---|---|---|
| 0.20.0 | 47.4 | |
| It stays at a rock for the ore of later steps too | 51.0 | +3.6 ± 2.6 |
| The same, only once a Fabricator III stands | 48.9 | +1.5 ± 1.8 |
| It keeps a reserve of common ore, from the start | 49.4 | +2.0 ± 1.7 |
| The same, only once a Fabricator III stands | 48.5 | +1.0 ± 1.6 |
| It takes home all the stellium of a rock at once | 48.5 | +1.1 ± 0.6 |
| Its machines work for all later steps, not only the next ones | 49.7 | +2.3 ± 1.4 |
| A Fabricator III never makes plain goods | 48.8 | +1.4 ± 0.8 |
| A Fabricator III gets bots and energy first | 52.9 | +5.5 ± 1.7 |
| Both a Fabricator II and III get them first | 51.8 | +4.3 ± 1.4 |

- **Reserves for later do not help a rival.** What it digs early for later delays the Fabricator III, and what it digs late is hardly what it runs out of.
- **Throwing out ore it has no use for** when its rooms are nearly full changed nearly every match and none for the better: 12 of 20 matches won against rivals without it, which is chance. It is left out. A full ship may still wait at home for some minutes.
- Letting guns wait like armor while the last module is missing was no better than armor alone, so lost guns are still built again at once.

## Matches that are already running

- `RULES_VERSION` is 30. `SCHEMA` stays 13 and `CONTRACT` stays 13. **Everybody in a match needs 0.21.0.** A phone with 0.20 is told to update when it joins.
- **Every saved match from 0.10.1 on still opens**, and one from 0.19.0 or 0.20.0 opens exactly as it was. Once 0.21.0 has saved it, older versions cannot open it any more.
- Rivals in a match that is already running work the new way at once, but for those that began with 0.15.0 or before.

## What was checked

| What | Result |
|---|---|
| Type check | passes |
| Unit tests, all games in this project | 1,294 pass. 48 are skipped, as in 0.20.0: they only measure how long pairing by sound takes. In the full run two of 1,293 failed. One ran out of its 20 seconds on a computer that was too busy, and passes alone. The other expected a rival to fly all the way home though nobody followed. It is two tests now, followed and not followed, and both pass |
| New tests for what is new | six in the rivals' own tests. All six pass, and all six fail on the rivals of 0.20.0 |
| Whole matches between rivals | 42 with only new ones, on 18 untouched and 24 known starts: all have a winner within 75 minutes, and goods and money add up, looked at every minute. 36 more against rivals of 0.20.0, without that look |
| Three matches of rivals, closed and opened again in the middle of things | they end exactly like the ones without a break. So do two matches with the rivals of 0.15.0, against numbers written down for 0.19.0 |
| Saved matches from 0.10.1 to 0.18.0: open, play 3 minutes, save, open again | 104 of 104 open and go on |
| Saved matches of 0.19.0 and 0.20.0, the same | 21 of 21 open the same to the last unit, and go on |
| Five of those from 0.20.0, with rivals that were arming in the middle of the project | play to the end of the match, the same with and without breaks |
| 0.20.0 and 0.21.0 in one lobby, both ways round | neither can start the match, and both say that the phones have different versions and what to do |
| Browser: a first game and the race with a cold start in between, the live world, Wi-Fi with lobby and race to the end, two phones that save, leave and come back, closing and opening again with one phone and with four | all pass. Chromium: all but the two phones. WebKit: the first game, the two phones and opening again with one phone. Nothing about the screens is different from 0.20.0, so its other browser checks were not done again |

## Not checked, and known

- A signed build, the update from an installed 0.20.0, and any real phone.
- Matches still take about 50 minutes in the middle, not the 30 to 45 that are wanted. Nothing that was tried in the rivals' plan changes that. What is left is the price of a Fabricator III, or how much of its work the warp drive needs. That is for Kenneth to decide.
- Rivals hardly use the middle of the map, now even less close to the quasar.
- Companies still do not trade with each other on purpose.

What else is planned is in [remaining-work.md](remaining-work.md).
