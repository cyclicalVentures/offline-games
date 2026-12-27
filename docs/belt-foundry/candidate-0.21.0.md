# Belt Foundry 0.21.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.21.0` on the `cyclicalVentures` fork. It contains the signed 0.20.0 (`85b20f7`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, with touches made by the browser, or in the game's own code without a screen.

One thing is new: **rivals look after themselves better, above all near the quasar and near the end.** No rule, price, room or recipe is different, and the way to win is the same.

## What is new

1. **A fault is corrected: rivals no longer let the quasar shoot their ship to pieces.** After a pause for repairs a rival could not leave again for four minutes, however badly it was hit, and it counted only the rooms that still stood, so a ship that had lost a third of them looked fine to it. In one match a rival lost its whole ship like that, 81 rooms, without any fight. This is in the published versions from 0.16.0 on. Now it leaves whenever its ship is badly hit, lost rooms count, and it stays out of the bolts until it is whole again.
2. **They know that bolts are thicker near the quasar.** They fly off in all directions, so twice as many hit at half the distance. Rivals dig, pick things up and look around further out.
3. **They finish the project before they buy more guns.** Two heavy guns take as long to make as the warp core. After one fight near the end both sides used to build two first.
4. **After a raid they build what the ship needs first.** When only the last module of the project is missing, armor, radar, interceptor and extra drills wait until it stands.
5. **Whoever runs from a fight turns back to work after 15 seconds without anybody in sight.** They used to fly all the way home, up to four minutes, though nobody followed.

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
| The same for a Fabricator II | 51.8 | +4.3 ± 1.4 |

- **Reserves for later do not help a rival.** What it digs early for later delays the Fabricator III, and what it digs late is hardly what it runs out of.
- **Throwing out ore it has no use for** when its rooms are nearly full changed nearly every match and none for the better: 12 of 20 matches won against rivals without it, which is chance. It is left out. A full ship may still wait at home for some minutes.
- Guns wait like armor while the last module is missing: no better than armor alone, so guns are still built again at once.
