# Belt Foundry 0.9: what the interface and the simulation agree on

Backend branch `belt-foundry/overhaul-backend`, frontend branch `belt-foundry/overhaul-frontend`, both from `cbf61a3`. The code in `src/games/belt-foundry/shared/` is the contract. This page explains it. Where they differ, the code is right, so please tell the other side.

## Who owns what

| Backend | Frontend |
|---|---|
| `src/games/belt-foundry/shared/`, `core/`, `net/` | `src/games/belt-foundry/ui/`, `art/`, `index.ts` |
| `tests/belt-foundry/` | `tests/belt-foundry-*.ts`, `scripts/e2e-belt-foundry*.ts` |
| This page, `backend-handoff.md` | `frontend-handoff.md`, `frontend/`, screenshots |

- Import types, catalogues and helpers from `shared/`, and sessions from `net/`. Never from `core/`.
- If the interface needs a field that is not here, ask for it. Do not work it out from other fields or animate something the view does not say.
- `CONTRACT` is 3. The old interface does not compile against it. That is expected until both branches meet.
- Matches from before 0.9 do not open. `listSaves()` still lists them with `problem` set. Offer Delete, not Resume. Nothing deletes them by itself.

## The world

One plane, in world units. 1000 units are one hull cell, so ships, rocks, bots and distances share one scale. x grows right, y grows down, headings grow clockwise from +x.

| Thing | Where it is | How to draw it |
|---|---|---|
| Ship or station | `session.poses.at(id, now)` gives the pose | `toWorld(pose, ship.pivot, point)` with `point` in world units from the corner of hull cell (0, 0). `pivot` never changes |
| Asteroid or wreck | `poses.at(id, now)` as well. Ship and rock numbers never clash | Its own grid of 1 by 1 cells in `rock.cells`, held at `rock.pivot`, same `toWorld` |
| Loose goods | `view.piles` | `pileAt(pile, tick)` |
| Bot | `view.bots`, and `view.others` for rivals | `botAt(bot.place, tick)`: hull cells aboard, world units outside, `null` inside the depot |
| Depot | `view.map.depot`, a fixed solid circle | |

`tick` for drawing is `session.poses.time(performance.now())`, a fraction, so bots, piles, shots and progress run smoothly on the same clock as the ships.

**Rocks.** A row of `cells` is a string: `.` empty, `#` rock, a letter from `a` an ore chunk of `GOODS[code - 97]` (`rockGood(letter)`). Drills remove one cell at a time, so the shape really changes. Rock is waste. An ore chunk leaves as a pile. A rock that is cut in two becomes two rocks. Out of sight, `live` is false, `stock` is null and every solid cell is `#`. `ores` stays, so the ore badges can stay on the map. A rock that was drifting when it was last seen, or that is announced as it comes in, has `due`: `x`, `y` is then where it should come to rest by that last look, at that tick. It is never read from the rock itself, so a push nobody saw does not show. A mark goes once its place is in sight, not before `due`, and nothing is there. A mine order for a rock out of sight goes to the mark.

**Sizes to expect.** The belt is about 1000 cells to the edge. A starter ship is 11 by 5 cells. Rocks are 8 to 26 cells across. A trip to the next cluster takes most of a minute.

## Inside a ship

- `doorsOf(modules)` says where doors are. They place themselves: one for each pair of touching modules, in the middle of the shared wall. `open` is joined corridor floor, `door` is a door, `hatch` is a hand-in point on a solid module such as a thruster. The bots use exactly this list.
- `spotIn(module, spot)` turns a spot inside a module into hull cells for any rotation. Use it for `MODULES[type].posts` (where operators stand), `SLOT_SPOTS[i]` (where stack `i` of a storage room lies) and `BUNK_SPOTS[i]` (where resting bots are).
- Bots walk through rooms (`floor: 'room'`), go into machines (`floor: 'machine'`) but not through them, and never stand on solid modules.

**Bots** carry one packet of energy, or up to `CARRY` units of one good. `bot.carrying` is what is in their hands right now. `task`, `good`, `from` and `to` say what they are doing. `step` is `resting` at home and `home` on the way there.

**Storage rooms** have 12 stacks of up to 20 units, one good to a stack. `storage.stacks[i]` is stable, so a stack does not jump around when another one changes.

**Energy** comes from reactors in packets of `PACKET`. Every powered module has its own small store. At zero it stops until a bot brings some. There is no capacitor.

## Why something stands still

`module.status` is `running`, `ready` (could work, nothing to do) or `blocked`, with `blockers` in order of importance. Show the first one on the module, all of them in the panel. `explain(blocker)` returns a short label and a plain sentence, so world, panel and help say the same thing.

| Case | Blocker |
|---|---|
| Cannon out of steel, none on board | `noMaterial`, `have: 0`, `supply: 'none'` |
| The same, a bot is bringing it | `supply: 'coming'` |
| Steel on board, everybody busy | `supply: 'waiting'` |
| Steel on board, no way to walk | `supply: 'noRoute'` |
| Steel loaded, no energy | `noEnergy` with its own `supply` |
| Nobody at the post | `noOperator` with `have`, `need`, and `bot` for whether one is coming |
| Fabricator full | `outputFull`, `room: false` when storage has no space either |
| Enough made | `stockTarget` |

There are no health bars. `health` goes from 100 to 1. Draw cracks from it. Under 30 a module stops working.

## Building

| Step | How |
|---|---|
| Check a draft | `inspect(modules, view.project)`. `buildable` means it can be applied. Each issue has a `code`, `LAYOUT_WORDS[code]` and `at`, its place in the list |
| Materials | `materialsFor(view, ship, bill)` gives Needed, Available, Owned and Missing, and `bring`. See below |
| Apply | `refit` with the whole design. Modules that stay keep their `id`, also when they moved or turned. New ones have `id: null`. Leaving one out takes it apart |
| What happens | Everything whose materials are on board happens at once. New modules that lack something stay as `ship.ghosts` and pop in by themselves when the last piece arrives |
| New ship or station | `buildShip` with a blueprint, a place and a heading within bot range of one of your ships. It appears as a ship with only ghosts. Its activity is `foundation` until it works. Without thrusters it is a station. Since 0.15.0 the parts of its core have to be in reach, see `coreOf`, `coreBill` and [decisions.md](decisions.md#a-new-ship-and-its-core). The host answers `coreShort` or `coreApart` if not. `ghost.core` is there for rooms of the core and says what is set aside for them |

**Needed, Available, Owned, Missing.** Owned is every free unit the player has anywhere, each counted once (`view.me.owned`). Available is the part of it that this ship's bots can get to now. **Missing is Needed minus Owned**, never Needed minus Available. What is owned but out of reach is `bring`, a separate hint. Needed 8, Available 3, Owned 6: Missing 2, "Bring 3, make or buy 2". `tests/belt-foundry/materials.test.ts` holds this.

`refit` answers `moving` while the ship is not still (`ship.still`), `damagedMove` with `at` when a damaged module should move or turn, and `badLayout` with `layout` and `at`. Moving a module costs nothing and keeps what is in it. Taking one apart gives back what is still in it, and what does not fit floats beside the ship. Materials a damaged module has already shed are gone from it, so they never come back twice.

Mark damaged modules that cannot move in the editor by `health < 100`.

## Orders

| Player does | Command |
|---|---|
| Move, with or without a final heading | `move` |
| Tap a rock, "Mine here" | `mine`. A drill cuts whatever is nearest by itself, also after a plain `move`. How far each gun turns is `weapon.arc` in the catalogue, and `reachOf(module)` gives its whole area on the hull |
| Throw goods out | `jettison`. This also turns collecting off for that ship, or its bots would bring everything straight back in |
| High, medium, low | `setPriority` |
| Recipe and "Stop producing when ship has" | `setRecipe`. Start new recipes with `DEFAULT_LIMIT` |
| Storage filter | `setStorage` |
| Collect on or off | `setCollect` |
| Move goods between two ships, or a ship and the depot | `transfer`. `ship.near` lists who is in reach. Progress is in `view.me.transfers` |

Docking, follow, group orders, stock rules, presets and the 1 to 9 priorities are gone.

**Exchange.** `limit` is null for market and stop orders, they take any price. `maxSpend` is the budget of a market or stop buy. The receipt has `filled`, `cash`, `cut` and `why`, and `UNFILLED_WORDS[why]` explains the rest. `quote(book, side, qty, { limit, maxSpend })` gives the same answer beforehand. Asks of 4 at 6 and 3 at 8: buying 8 with a budget of 60 fills 7 for 48, one is left with `noOffers`. With 32 it fills 5 for 32, three are left with `budget`.

## Practice

`openSession({ mode: 'solo', name })`, then `configure({ practice: true })` and `start()`. No rivals, a rock in front, the drill not built, and materials for a drill and a Fabricator I on board. `view.practice` is true. The lesson itself is the frontend's: it watches the view for what the player did. `PRACTICE_STARTER` and `STARTER` are the two hulls.

## Losing every ship

A company with no ship that flies gets a new starter ship with the starting cargo in its home zone. It takes 75 seconds the first time, 75 more each further time. `me.relief` is the tick when it arrives, or `null`. Only its owner sees that. The notice `relief` says that it is there, with its number in `ship`. None comes after conceding, in practice, or to somebody who took their own last command module apart and still has a hull.

## Changed since the first version of this page

| Change | What it means for the interface |
|---|---|
| `me.relief` and the notice `relief` | New, see above. The notice needs its own words, for example "A new ship is waiting at your start" |
| Command modules have `gyro` | Their flywheels turn a ship on the spot. `handlingOf` already counts it |
| Flight finds its own way around rocks | `route` still holds only the stops the player set |
| The project is about a third bigger | Always read the bills from `view.project` |
| Rocks lie at least 22 cells apart in a field | A grown ship fits between them |
| A shield spends 6 energy for each point of damage, before it was 2 | One cannon is held off only while two reactors feed the shield. Two cannons break it. Read the number from the catalogue |
| Drills go on past ore that no storage room takes | It lies in a few heaps, so a pile in `view.piles` can hold hundreds of units. `outputFull` on a drill now always names a good that the ship would take |
| There are never more than 500 loose piles on the map | Beyond that the two closest of a kind become one. A pile can disappear while the other one grows |
| Rivals attack, retreat, sell leftovers and may fly a second ship called Warden | Nothing new to draw. They use the ordinary commands |
| Fabricators share scarce ingredients | One batch for each before any gets a second. One that cannot finish a batch gives its ingredients to one that can |

| **Rock stops shots.** Shells and beams end at the first solid cell of an asteroid or a wreck. They go through holes that were drilled | `ShotView.result` can be `blocked`. `to` is then the spot on the rock, `lands` the tick, and `rock` its number while you see that rock. The rock is not damaged |
| Guns hold their fire while a rock they can see is in the way | A new blocker on guns, `rockInWay`, with `rock`. `explain()` has the words |
| `meets(rock, from, to)` in `shared/cover.ts` | The host's own geometry. Pass a `RockView` with its pose from `session.poses`, and it returns the first solid cell on the line, or null. Good for showing cover while aiming |
| A ship with an attack order flies to where its guns have a clear line | `route` stays the same single stop, its `x` and `y` move |
| **The first thing on the line takes the hit.** The module a player picks is only where the gun aims. A module in front of it, another ship or a rock gets hit instead, and the damage goes there | `ShotView.ship` and `module` are what was really struck, `to` and `lands` where and when. Compare them with the order if you want to say "Hit the plating in front of it". Never assume that the picked module was hit |
| Shots pass over the ship that fired them, and stop at any other, also at another ship of the same company | A gun holds its fire while the first thing on its line is its own company's ship, a protected ship, or a third company's ship it was not told to attack. The new blocker is `shipInWay` with `ship`. A ship that gets in the way of a shell already flying is hit |
| A protected ship stops shots and takes no harm | `result` is `blocked` with `ship` and `module` instead of `rock` |
| Whoever is struck by accident may hold it against the shooter | They get the notice `attacked` like the ship that was aimed at |
| `CONTRACT` is 5 | Both phones need the same version. Matches saved by 0.9.2 and 0.9.3 go on |

## Status of the backend

| Part | State |
|---|---|
| Types, catalogues, geometry, words | Ready |
| Host simulation: flight, solid rocks, mining, bots, energy, storage, fabricators, refit, new ships, repairs, fighting, market, practice | Runs, with tests for each |
| `openSession`, `openTable`, `openFixture` | Run on the real simulation |
| Rival corporations | One kind. Plays through its own view and normal commands, builds, trades, picks fights when the odds are good, retreats when they are not, and wins. May build a second ship |
| Balance | Measured between rivals only, see [the backend handoff](backend-handoff.md) |
