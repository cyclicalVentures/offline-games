# Belt Foundry with Colony, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/colony-integration` on the `cyclicalVentures` fork. It begins at the signed 0.21.0
(`dab9c75`), which stays as it is. **Not frozen yet.** The commit to sign is named here once every line below is done.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, or in the game's own code without a screen.

## What has to be shown, and where that stands

"Open" means that nobody has shown it yet on code that has everything in it.

| What | Shown by | On | State |
|---|---|---|---|
| Everything is in one commit: screens `560d598`, art `6f34927`, thrusters, storage in both games, economy, rivals | `git log` of the branch | | open: economy and rivals change once more |
| Bots carry food, water and goods to where people need them | `goods-*`, `people-rooms`, whole trips with nothing filled by the script | | open |
| Low supplies, death, rescue, and every unit counted, also when a ship is destroyed or rebuilt | `people-danger`, `people-refit`, random orders | | open |
| Only the host can add time, and a phone that was away comes back into it | `joined-extend`, two browsers | | open |
| A guest flies a passenger trip from the own phone | two browsers, in both engines | | open |
| Two WebKit phones pair, and the built game starts without errors | browser runs, built copy | | open |
| Chromium with WebKit, either one as the host | browser runs | | open |
| A match of 0.21.0 goes on with its 3 by 2 rooms and all goods | real saves of the signed 0.21.0 | | open |
| No goods or rooms of the colony in the race for the warp drive | catalogue, views and saves of whole matches | | open |
| No push without a nozzle | `nozzles` | | open |
| The first ship is legal and not much richer | `foundation`, worth of parts | | open |
| Loaded trips, there and back, in both games | measured trips | | open |
| No thrusters on at a rock, no heavy ship that hangs | `capacity`, `flight`, measured trips | | open |
| Whole matches of rivals | several starts in both games | | open |
| Nothing earned by selling back at once, no trade settled twice | `economy-*` | | open |
| No rival is made to take passengers | rivals' own accounts | | open |
| Time that a host needs, 4 people and 4 rivals | `look`, close up in Chromium and WebKit | | open |
| Old tests that had to change | list below | | open |
