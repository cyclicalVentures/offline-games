# What the screen may show, and where it reads it

For Astra, from Mercury. Every picture comes from `session.view` and one clock. Nothing needs to be guessed from the difference between two views.

## The clock

- `tick = session.pause ? view.tick : session.poses.time(now)`. Use only this for every animation, never the browser's time. A pause then freezes everything on both phones, and a phone that comes back shows the same picture.
- Loops: `(tick + id * 7) % length`, so that neighbours are not in step.
- One-off effects: `tick - start`. When that is more than the effect lasts, draw nothing. After a reconnect old effects therefore do not play again.
- Ticks in a view are exact, 10 a second. Views come every 2 ticks, on a bad link later. That is why finished things stay in the view for a while.

## Bots

| What it does | Read | Draw |
|---|---|---|
| Walks or flies | `botAt(place, tick)`: `moving`, and the direction in `dx`, `dy` | Turned that way. `ship === null` is outside |
| Carries | `carrying` | The good itself, `n` pieces of up to 5, or one energy packet. Held in front of it with both hands |
| Picks up | `act.do === 'pickUp'`, from `act.start` to `act.end` | Hands go from the source `act.at` to the body. `carrying` fills exactly at `end` |
| Puts down | `putDown`, same | The other way round. `carrying` is empty from `end` on |
| Repairs | `repair` | Works on `act.at`. `act.good` went in at `start`. `health` rises exactly at `end` |
| Stands at a post | `operate`, `end` is null | Hands on the controls |
| Rests, walks home | `step` | |

- An act goes on when `start <= tick` and `end` is null or later. **It stays in the view after it is over**, until the bot does something else, so its end can always be drawn.
- `act.n` is what it means to move, and after the end what it really moved. 0 means that nothing fitted.
- While it stands, it faces `act.at`. A pile has no place any more once it is empty, so keep facing the way it came.
- `putDown` tells what for by `task` and the module: `build` fits a part into a plan, `supply` loads a machine, `energy` refuels, `store`, `transfer` and `sort` stack goods.
- `act` is null when it was called away in the middle. Then there was no pickup, so do not finish the picture.
- **Rival bots** have `place` and `loaded`. Draw a closed crate. What is in it is not in the view, on purpose.

## Modules

| State | Read |
|---|---|
| Works, idle, stopped and why | `status.state` and `status.blockers[0]` |
| Fabricator cycle | `fab.batch` with `progressAt`. `fab.good`, ingredients in `input`, finished goods in `output` |
| Drill | `drill.cut` with `progressAt`, at cell `drill.x`, `drill.y` of `drill.rock` |
| Thruster | `burn` |
| Gun: turns, fires, reloads | `aim`. A shot with `gun.module` and `fired`. `ready` is the tick when it can fire again |
| Shield | Up while `running`. It flares where a shot names it in `shield` |
| Reactor, storage, quarters | `energy`, `storage.stacks`, bots whose `step` is `resting` and whose `home` is that room |
| Damage | `health`: cracks below 75, 50 and 25. Under 30 it does not work |
| Being repaired | A bot with `act.do === 'repair'` and `act.at.module` |
| Rivals | `health`, `running`, `burn`, `aim` |

## Why a module comes or goes

`view.events` holds what happened in the last three seconds, for your ships and those in sight. Each has a `tick`, the ship, the module, its type and place on the hull, and `at` in the world.

| `what` | Meaning |
|---|---|
| `built` | It popped in. Its plan had the same number |
| `moved` | It went from `was` to its new place |
| `removed` | Its owner took it apart |
| `destroyed` | It was shot away |
| `brokeOff` | `n` modules lost touch with the ship. They drift as the wreck `rock`, fell to pieces when there is none, or fly on as a ship |
| `repaired` | It is whole again |

A module that goes without an event went out of sight. Draw no effect for it.

## Shots

| Field | Meaning |
|---|---|
| `from`, `gun` | Where it left, and the gun, if that ship is in sight |
| `to`, `lands` | While `flying`: where it is aimed and when it would arrive. Afterwards: where and when it ended |
| `result` | `hit`, `shielded`, `blocked`, `intercepted` or `missed` |
| `ship`, `module` | What it really struck, whatever it was aimed at. With `hit` and no `ship`, it struck something out of your sight: draw the flash at `to` and nothing else |
| `shield` | The shield that took all of it, or a part when the result is `hit` |
| `rock` | The rock or wreck that stopped it |

`blocked` means no harm to anything: sparks on the rock, or on a protected ship when `ship` is there. `hit` always means damage to exactly that module, in exactly that tick. A shot ends once, so it never strikes twice.

Never draw a line from a flying shot to `to`. Its place is `from + (to - from) * (tick - fired) / (lands - fired)`.
