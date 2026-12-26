# Small, medium and large thrusters

Kenneth asked for the other sizes back and said "Let's do it" to the proposal on 2026-12-25. This is what they do, what was compared, and what is not known.

No earlier version, picture or list of modules had a medium or a large thruster. So both are new: their own ids, `mediumThruster` and `largeThruster`, and their own drawings, made for this game. The one thruster there was keeps its id and every number. It is only called **Small thruster** now.

## Each one

| | Small | Medium | Large |
|---|---|---|---|
| Size in cells | 2 × 1 | 3 × 2 | 4 × 3 |
| Free cells behind the nozzle, over its whole width | 2 | 3 | 4 |
| Push | 130 | 600 | 1560 |
| Push to the side | 50, 38% | 140, 23% | 240, 15% |
| Mass | 6 | 26 | 64 |
| Materials | 8 steel, 6 wire | 32 steel, 20 wire, 4 motors | 64 steel, 32 wire, 16 trusses, 12 motors |
| Worth | 124 | 632 | 1808 |
| Energy a second at full push | 20 | 100 | 280 |
| Lasts at full push without a bot | 15 s | 15 s | 13 s |
| Strength | 130 | 360 | 700 |

One reactor makes 90 energy a second, so a large one at full push takes more than three of them. It runs on what is stored, in it and in battery rooms.

## What bigger means

| For the same | Small | Medium | Large |
|---|---|---|---|
| Cell | 65 | 100 | **130** |
| Cell, with the free ones behind it | 33 | 50 | **65** |
| Cell of the ship's edge | 130 | 300 | **520** |
| Money, for 100 | **105** | 95 | 86 |
| Energy, for 100 a second | **650** | 600 | 557 |
| Push to the side, a cell | **25** | 23 | 20 |

So a big one saves room and edge, and pays for it with money, energy, clear space and steering. None is best at everything.

## Flown on the same ship

Only the thrusters differ. The time is from rest to rest at the goal, facing ahead. Bots brought all energy. "Trips" are 600 cells there and back for ten minutes, and "dry" is how much of that time a thruster stood empty. The heavy ship has two layers of armor and full stores.

| Heavy ship | Cells | Worth | Energy/s | 6 cells aside | Half a turn | 100 cells | 800 cells | A trip | A trip with 2 reactors, dry |
|---|---|---|---|---|---|---|---|---|---|
| **Same room, 12 cells** | | | | | | | | | |
| 6 small | 12 | 744 | 120 | 11 s | 25 s | 34 s | 113 s | 112 s | 138 s, 1% |
| 2 medium | 12 | 1264 | 200 | 11 s | 27 s | 33 s | 95 s | 87 s | 86 s, 0% |
| 1 large | 12 | 1808 | 280 | 20 s | 21 s | 35 s | 96 s | 100 s | 100 s, 0% |
| **Same room, 20 cells** | | | | | | | | | |
| 10 small | 20 | 1240 | 200 | 9 s | 18 s | 28 s | 84 s | 86 s | 91 s, 1% |
| 4 small, 2 medium | 20 | 1760 | 280 | 9 s | 20 s | 27 s | 82 s | 76 s | 84 s, 1% |
| 4 small, 1 large | 20 | 2304 | 360 | 10 s | 21 s | 28 s | 78 s | 85 s | 85 s, 1% |
| **Same money, and about the same energy** | | | | | | | | | |
| 19 small | 38 | 2356 | 380 | 8 s | 15 s | 22 s | 58 s | 60 s | 77 s, 21% |
| 4 small, 3 medium | 26 | 2392 | 380 | 9 s | 18 s | 25 s | 65 s | 67 s | 76 s, 17% |
| 4 small, 1 large | 20 | 2304 | 360 | 10 s | 21 s | 28 s | 78 s | 85 s | 85 s, 1% |
| **Whole back in use, 23 cells of edge** | | | | | | | | | |
| 23 small | 46 | 2852 | 460 | 7 s | 14 s | 21 s | 54 s | 55 s | 83 s, 33% |
| 3 small, 10 medium | 66 | 6692 | 1060 | 7 s | 13 s | 19 s | 49 s | 55 s | 100 s, 63% |
| 2 small, 7 large | 88 | 12904 | 2000 | 7 s | 14 s | 19 s | 49 s | 77 s | 133 s, 77% |

| Light ship | 6 cells aside | Half a turn | 100 cells | 800 cells | A trip |
|---|---|---|---|---|---|
| 6 small, 12 cells | 8 s | 14 s | 23 s | 60 s | 59 s |
| 2 medium, 12 cells | 8 s | 16 s | 23 s | 56 s | 55 s |
| 1 large, 12 cells | 12 s | 53 s | 25 s | 64 s | 67 s |
| 10 small, 20 cells | 7 s | 12 s | 20 s | 50 s | 47 s |
| 4 small, 2 medium, 20 cells | 7 s | 13 s | 20 s | 50 s | 48 s |
| 4 small, 1 large, 20 cells | 8 s | 13 s | 20 s | 50 s | 50 s |

- **For the same money, small ones fly better** in every column. They take almost twice the room.
- **In the same room, bigger ones are faster on long ways** with a heavy ship: 16% with two medium ones, 7% with one large and four small ones. Over short ways nothing is gained.
- **On a light ship bigger ones gain almost nothing,** because it is fast already. One large one alone is slower.
- **More push than the reactors feed is wasted.** Seven large ones stand empty half of the time and make long trips slower.
- One large one on its own turns badly, and most on a light ship. Two or more small ones beside it help a lot.

## How they fly

The same controller flies every size, with the same energy that bots carry.

- A ship that can hardly turn without moving, like one with a single big thruster, turns first with little push and pushes then. It takes corners slower. Without this it took 125 to 150 seconds for a short trip.
- When turning round to brake would take longer than drifting to a stop, it does not turn round.
- Such ships swing wider at points on the way: up to 8 cells beside a point, where small ones stay within 6.
- Ships with only small thrusters fly exactly as before.
- Bots bring more packets at once to a big one. Three on the way are the limit for everything else.

## Saves and other versions

- Ships in saved matches stay as they are, and so do blueprints.
- `RULES_VERSION` is 20 and `CONTRACT` 11. Phones with different versions refuse each other and ask for the update.
- A saved match with a medium or large thruster gets another mark. Every version since 0.10.1 then says "That match was saved by another version of the game." and does not fail on a room that it does not know.

## Not known

- **No whole matches with them.** What they do to the length of a match or to fights is not measured. Rivals build only small ones.
- Nobody has flown them on a phone.

Tables: `npx tsx tests/belt-foundry/thruster-study.mts light` and `heavy`. Checks: `tests/belt-foundry/thrusters.test.ts`, `tests/belt-foundry/flight.test.ts`.
