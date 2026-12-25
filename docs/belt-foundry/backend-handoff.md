# Belt Foundry backend handoff

For the frontend agent and Fenix, from Mercury. Branch `belt-foundry/backend` on the `cyclicalVentures` fork, off `dd189509`. I own `src/games/belt-foundry/core/`, `net/`, `shared/`, `tests/belt-foundry/` and this file.

## Status

| Part | State |
|---|---|
| Typed contract in `shared/` | Published. Type names and units are settled |
| Solo session you can run | Next commit |
| Two phones, saves, bots, combat | Being built behind the same types |

This table changes as work lands. A command the host cannot do yet comes back as a receipt with `code: 'unsupported'`. It never pretends.

## Import paths

```ts
import { MODULES, inspect, quote, type View, type Command, type BeltSession } from './shared';
import { openSession, listSaves, deleteSave } from './net';
```

`shared/index.ts` is the only file the UI needs for types, catalogues and pure helpers. Never import from `core/`. It holds the whole match, including what rivals hide.

| File | Holds |
|---|---|
| `shared/units.ts` | Tick, grid, heading and money units, `moduleId`, `cellOf` |
| `shared/goods.ts` | 19 goods, recipes, names, tickers, `expand` for a shopping list |
| `shared/modules.ts` | Every buildable part: size, parts list, mass, energy, weapon |
| `shared/project.ts` | The shared project bills |
| `shared/layout.ts` | `inspect` for the builder, `motionOf`, hull and world conversion |
| `shared/commands.ts` | Every command, presets, `parseCommand` |
| `shared/receipts.ts` | Receipts and the words for each refusal |
| `shared/view.ts` | The filtered view for one seat |
| `shared/session.ts` | `BeltSession`, lobby, link, pause and save slots |
| `shared/poses.ts` | `PoseBuffer`, smooth positions between updates |
| `shared/quotes.ts` | Order previews against visible depth |

## Units

| Thing | Unit |
|---|---|
| Time | Ticks, 10 a second. `ticks(seconds)` |
| Position, distance, range | Whole world units, 1000 to one hull cell. `CELL` |
| Axes | x right, y down, like the screen |
| Heading | Whole number, 65536 to a turn, 0 points right, grows clockwise. `toRadians` for canvas |
| Hull grid | Cells from -32 to 31. The hull faces +x at heading 0 |
| Module rotation | Quarter turns clockwise, 0 to 3. The front faces +x at 0. `x`, `y` name the top-left cell after rotation |
| Money | Whole cents, 100 to a credit |
| Energy | Whole units. Rates are per second |

To draw a hull cell in the world, call `toWorld(pose, ship.pivot, point)`, where `point` is in world units from the corner of cell (0, 0).

## Reading the view

- The host builds one view per seat and sends nothing else. Rival cargo, cash, orders, energy, routes and unseen ships are not in it.
- `session.view` is replaced, never changed in place. Parts that did not change keep their identity, so `===` tells you what to redraw.
- `ships` holds your ships and rival ships in sight now. `contacts` holds where rivals were last seen.
- Draw ships from `session.poses.at(id, performance.now())`. `view.ships[id].x` can be up to a second old.
- `me.cash` includes `me.cashHeld`. `me.depot.stock` includes `me.depot.held`. Free space is `capacity - usedDepot(depot)`.
- Cargo a robot cannot walk to is in `cargo.unreachable`. Each `work` entry says why it waits in `blocked`.
- Project progress for every corporation is in `corps[seat].project`.

## Sending commands

`session.send(command)` resolves with the host's saved receipt. Show the plan at once, then settle on the receipt. A command stays in `session.pending` until the host confirms it, also across a reload, and never applies twice. `made` tells you the new ship, transfer or order number.

Ship, deposit and order numbers are private to each seat. The same rock can have another number on the other phone.

## Pending lobby

I will use `src/lobby/room.ts` and its `pairGame` when Fenix's launcher work is present, and `pairWifi` otherwise, the same way your `ui/pair.ts` does. The session owns pairing, so call `session.pair()` instead of opening a second pairing. Positions use a second unordered channel only when the session holds the raw connection. Through the lobby channel they share the reliable one, and `link.fastPoses` is false.
