# Belt Foundry 0.12.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.12.0` on the `cyclicalVentures` fork. It contains the published 0.11.0 (`c57b6ba`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux.

## What is new

| For players | |
|---|---|
| Rooms have doors to corridors only | [Doors](#doors) |
| Thrusters need 2 free cells behind them | [Room behind thrusters](#room-behind-thrusters) |
| The stores of others have a plain cover | [Stores of others](#stores-of-others) |
| Lines follow angled plating and stop at nozzles | [Lines around the hull](#lines-around-the-hull) |

`CONTRACT` is 9, `RULES_VERSION` 17 and `SCHEMA` still 10. Phones with 0.11.0 and 0.12.0 refuse each other with a message that asks for the update. Matches that were paused or left open and go on.

## Doors

Kenneth: "Modules should only have doors to hallways."

- Corridors join each other without doors. A room has a door to every corridor beside it and none to another room.
- Bots walk through corridors. A room is where a way begins or ends, never a short cut. The picture of the doors and the ways of the bots come from the same calculation.
- The airlock is still the one way outside, and it needs a corridor too.
- The builder marks rooms that no corridor joins to the rest. Such a design can be saved as a blueprint and also built, but no bot gets into those rooms.

**Ships in saved matches** stay exactly as they are, with everything in them. Rooms that were reached through another room have no door now and stand still until a corridor is put beside them or they are moved. The ship says which ones. Rivals move theirs by themselves.

**What it costs:** a room that used to be reached through another one needs a corridor of 2 steel now. The second ship the builder suggests is laid out around two corridors and takes 74 steel, 4 more than before. At the start of a match its parts cost 541.70 of the 600 credits, 54 more than in 0.11.0. Rivals build a few more corridors as well.

## Room behind thrusters

- The 2 cells behind the nozzle have to be free. The builder shows them while a thruster is in the hand, red when something is in them, and says "Keep 2 cells behind the thruster free, or turn it."
- A thruster whose way out is blocked gives no push, and thrust to weight does not count it.
- An old ship with a blocked thruster still opens and can be changed. Only something new in the way is refused.

## Stores of others

The storage and battery rooms of others look the same, full or empty. **It was only the picture:** what other phones and the own screen get about them never had anything about contents in it, neither for the host nor for a guest. The old picture of an empty rack looked as if it were a fact.

## Lines around the hull

The line, the edge of what is planned and the mark of what is chosen follow the slope of angled plating in all four directions. The line around the hull is open where a nozzle is. Hits are the same as before.

## One fault of 0.11.0

With a panel open at the side, turning the phone upright and back left the view a little to the side: 1.5 points on a phone 844 wide, more on a narrow one. The upright check found it after 0.11.0 was out. Nothing in a match or a save was touched, and the button that centers the ship puts it right. It is corrected here.

## What was checked and what was not

Frozen quickly at Kenneth's wish, before the broad run was through. It goes on after publication.

| Checked | Result |
|---|---|
| Types | no errors |
| All unit tests, before the last three small changes | 649 passed. One ran out of time on a busy computer and passed when repeated alone |
| Tests of designs, practice, doors, old ships and hidden stores on the frozen version | 41 passed |
| Doors, outlines, nozzles, covers and room behind thrusters, two phone sizes, Chromium and WebKit | passed |
| Bottom bar, turning the phone, moving by touch, both engines | passed |
| Broad browser run | 27 passed until it was stopped. The one for a second ship failed, because the suggested ship had become too expensive. That is corrected and buying its parts works again, the rest of that check was not repeated |
| Seven matches saved by 0.10.1, 0.10.2 and 0.11.0 | open with the same contents and play on to a win, with all goods accounted for |

Not checked: the rest of the broad run, how long matches take with the new doors, a signed build and the update from an installed 0.11.0, and a real iPhone.

**Known limit, as before:** a match whose app was ended hard in the middle of play, without a pause and without going to the background first, cannot be opened after the update. It is not deleted. Pause or leave the match before updating.
