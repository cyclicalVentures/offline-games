# Belt Foundry 0.15.1, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.15.1` on the `cyclicalVentures` fork. It contains the signed 0.15.0 (`e37830b`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux.

Only the ship builder changed. `CONTRACT` is still 11, `RULES_VERSION` 20 and `SCHEMA` 10, so phones with 0.15.0 and 0.15.1 can play together and running matches go on.

## A draft that could not be applied any more

Romik saw "Hull changed. Reset the draft to get current rooms" and could not get rid of it.

**Why.** It was only in the builder. The match, the ship and the saves were fine.

1. Going back from the builder always stored a draft, even when nothing had been changed.
2. When the rooms of the ship changed after that, the stored draft no longer fitted. That happens when plans are cancelled, a room is shot off, or an order arrives but its answer gets lost with the connection. Apply was then locked every time the builder was opened, also after closing the game or coming back to the match.
3. The message asked for a Reset that was not on that screen. It was at the end of the parts list.
4. After a Reset, looking at the ship stored a new draft, and it could happen again.

Bots that bring parts or build never caused it.

**What it does now.**

- The builder goes on from the ship as it is and keeps what was changed: rooms added, moved or taken away. This goes by the numbers of the rooms.
- A room that is gone from the ship does not come back. A room that was already ordered is not ordered twice.
- Looking at the ship stores no draft.
- **Reset draft**, a red undo arrow, is in the bottom bar when there is nothing to undo, for example after a reload. It asks first.
- A draft that 0.15.0 left behind is put right when the builder is opened. Nobody has to clear anything.

**Until the update, in 0.15.0:**

1. If the draft is worth keeping: My blueprints, then Save blueprint.
2. Parts, then Reset draft at the very end of the list, then Discard.
3. If a blueprint was saved: open it and Apply.

This throws away only the draft. The ship and its rooms stay. Do not clear the app's storage, that would delete matches and blueprints.

## Choosing a part is quicker in large designs

The builder looks for a good spot for the part that is chosen, and judged the whole design again for every place it tried. It is about five times quicker now and finds the same spots.

## What was checked

| Checked | Result |
|---|---|
| Types | no errors |
| All unit tests | 781 passed, none failed. 48 long sound tests were left out as usual |
| Drafts on 160 made-up ships with 825 orders, rooms lost, plans cancelled, lost answers and reloads | no room lost, doubled or ordered twice, and no order named a room that is gone |
| A host and a guest over a real connection: the ship changes while a draft is open or stored, both close the game, come back, apply | passed in both engines. Every room kept its number, on both phones and in the host's match. **The same check fails on the signed 0.15.0**, which shows that it finds the fault |
| Four people: leaving, orders, pausing, reloading, playing again, blueprints, shortages, sound | all 16 runs passed |
| 36 whole matches saved by older versions, and 36 half-built ships | open unchanged, and were played on and finished |
| Finding a spot for a part, old way against new, on 6960 designs, broken and very large ones too | the same spot every time |
| Every browser check of the game, 76 runs | 73 passed at once, the other three when repeated, see below |

The unit tests, the runs with four people and the old saves ran on `8f20e3c`. After that one symbol was changed (`747ff85`), the draft checks and the 39 tests of the builder were run again, and all browser checks ran on that.

**What did not pass at first**

- The check of drafts, both engines: there are two Reset buttons now, and the script tapped the one behind the open panel. Corrected in `655b669`, only scripts changed.
- Dragging parts in WebKit at 568 wide: "the list rolls on" after a quick swipe was not reached. That step depends on the time between two finger movements, and the computer was busy with several other runs. The same commit passed when repeated without the other checks of this version beside it, and nothing of the list was changed in this version. A swipe on a real phone was not tried.

## What was not checked

- A signed build, the update from an installed 0.15.0, and any real phone.
- Not in this version, although reported: icons of the bottom bar on narrow phones, Delete in the builder, painting only after a hold, the tutorial's goal, fabricators without a limit, and everything about the map, rivals and balance. They are worked on apart from this.
