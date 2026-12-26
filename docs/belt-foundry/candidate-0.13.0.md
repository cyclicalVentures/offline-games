# Belt Foundry 0.13.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.13.0` on the `cyclicalVentures` fork. It contains the signed 0.12.0 (`521f404`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux.

`CONTRACT` is 10, `RULES_VERSION` 18 and `SCHEMA` still 10. Phones with 0.12.0 and 0.13.0 refuse each other with a message that asks for the update.

## Attack in the main controls

Kenneth: "Should be able to select what to attack from the main ship controls not hidden in hamburger menu."

- **Attack** stands right beside Move on every ship with a gun.
- Tap it, then tap a room of a rival ship. That is the order, and nothing asks again. If the rooms are too small or out of view, the map goes to the nearest rival ship first.
- Rooms that can be tapped have a dashed outline. The one under attack has a cross on it, and Attack has a bright edge while there is a target.
- Cancel, Auto, Defend and Hold are in the same bar. Hold clears the target. Stop does too.
- Moving or zooming the map orders nothing. Neither does a tap beside a ship.
- Without a target the bar says why: no rival ship in sight, a protected zone, a truce.
- Tapping a rival ship on the map and choosing from the list works as before.

## Guns, beams and shields

The values are in [gunnery.md](gunnery.md).

- Beams burn without gaps for as long as they fire: 16 damage a second for the light one, 40 for the heavy one.
- Shells take time to fly and can be followed on the map.
- A light shield covers 180°, a heavy one 120°. A shot through the open side hits.
- Heavy guns and heavy shields cost more than before, about 3.5 times a light gun.
- Pulsing beams, muzzle fire, sparks, and smoke from hits and damaged rooms.

## Ranges and sight on the map

Thin lines around the chosen ship show where its guns can fire, what its shields cover and how far it sees, also around the place where Move will take it and in the builder. The button at the left or the switch in Systems turns them off, and the phone remembers it.

## A light beam on the first ship

Every ship a new match starts with has a light beam beside the drill, for people, rivals and practice. Ships in saved matches stay as they are.

## What was checked

| Checked | Result |
|---|---|
| Types | no errors |
| All unit tests | Five failed in the full run and all five pass now. Four expected old values or the old first ship and are corrected. The long resume test ran out of time on a busy computer and passed alone. The full run was not repeated after that |
| Attack: right room and only that one, moving the map, tap beside, Cancel, change of target, Hold, pause, nobody in sight, everything in the bar in reach | passed at 956×440, 667×375 and 568×320, Chromium and WebKit |
| Move by touch, and the bottom bar | passed in both engines |
| Four matches saved by 0.11.0 and 0.12.0 | open with the same contents and play on to a win, with all goods accounted for |
| 24 matches saved by 0.12.0 in the middle of a fight with all four guns | open with the same contents and go on, with all goods accounted for |

## What was not checked

- **Balance.** How the new values play in whole matches is not measured, and neither is how long a match takes or what the beam on the first ship does to the first minutes. The values are Kenneth's to try, not proven.
- The broad browser run, four phones, speed with many guns firing, and a match between phones with this version.
- A signed build, the update from an installed 0.12.0, and a real iPhone.

## Known

- One hit of the heavy cannon (180) stops an undamaged command module (220) that no shield covers, because a room stops below 30%.
- On a phone 568 points wide the end of the bar has to be moved sideways. Move and Attack are always in view.
- The practice target for the beam is not in this version.
- As before: a match whose app was ended hard in the middle of play, without a pause and without going to the background first, cannot be opened after the update. It is not deleted. Pause or leave the match before updating.
