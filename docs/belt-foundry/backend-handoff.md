# Belt Foundry backend handoff

For the frontend agent and Fenix, from Mercury. Branch `belt-foundry/backend` on the `cyclicalVentures` fork, off `dd189509`. I own `src/games/belt-foundry/core/`, `net/`, `shared/`, `tests/belt-foundry/` and this file.

## Status

| Part | State |
|---|---|
| Typed contract in `shared/` | Published. Type names and units are settled |
| Solo session, and the same match on a hand-turned clock | Works. See "Run it" |
| Mining, robots, energy, factories, refits, new hulls, docking, transfers, exchange, contracts, drifting rocks, project win | Works in the host. The parent repo's tests plus `tests/belt-foundry` cover it as it lands |
| Rival corporations | Present on the map but idle until the planner lands |
| Fighting | `attack` and `setStance` answer `unsupported` |
| Two phones | Works. `net/guest.ts` exists, so your Host and Join buttons switch on by themselves |

This table changes as work lands. A command the host cannot do yet comes back as a receipt with `code: 'unsupported'`. It never pretends.

## Run it

```ts
import { openSession, listSaves, deleteSave } from './net';

const session = await openSession({ mode: 'solo', name });
session.configure({ rivals: 3, skill: 'normal' });
await session.start();
const stop = session.subscribe((change) => {
  if (change === 'view') draw(session.view!);
});
const receipt = await session.send({ type: 'mine', ship: 1, deposit: 1, queue: false });
if (!receipt.ok) toast(reasonFor(receipt));
```

A saved match opens with `openSession({ mode, name, match })`, using the mode from its save slot, and stands still until `session.resume()`.

`send` resolves after `session.view` already shows the result, so `view.ships[made.ship]` is there when you look.

For interface tests, `openFixture` runs the same host on a clock you turn by hand. The same seed and commands always give the same match.

```ts
import { openFixture } from './net/fixture';

const { session, advance } = await openFixture({ seed: 7, rivals: 3 });
await session.send({ type: 'mine', ship: 1, deposit: 1, queue: false });
await advance(600); // one minute
```

## Tests

| Run | Covers |
|---|---|
| `npx vitest run tests/belt-foundry` | Rules, exchange, privacy, replay, both sessions over a test road. About 12 s |
| `npx tsx tests/belt-foundry/browser/two-phones.ts` | Two isolated Chromium profiles over real WebRTC and IndexedDB, including pages that die right before and right after a purchase is stored. About 30 s |
| the same with `--webkit`, and `--webkit --reverse` | Safari's engine as guest, and as host |

No physical phone has been tried.

## Import paths

```ts
import { MODULES, inspect, quote, type View, type Command, type BeltSession } from './shared';
import { openSession, listSaves, deleteSave } from './net';
```

`net/index.ts` pulls in the whole simulation, so import it lazily from the menu if you want the title screen to stay light. `shared/index.ts` is the only file the UI needs for types, catalogues and pure helpers. Never import from `core/`. It holds the whole match, including what rivals hide.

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

New refusals since the first contract: `unfinished` (a hull that cannot fly yet) and `lastQuarters` (dismantling the last robots' home). The starter has two airlocks now, on opposite sides, so a new hull at one does not cut it off from the depot.

Ship, deposit and order numbers are private to each seat. The same rock can have another number on the other phone.

## Two phones

```ts
const session = await openSession({ mode: 'host', name }); // or 'guest'
await session.pair(); // both phones, opens the shared pairing screen
session.setReady(true); // both
await session.start(); // host, once lobby.canStart
```

- `pair()` rejects with words for the player if pairing is cancelled or it is the wrong phone. Show the message.
- `link.state` is `lost` when only pairing again helps, and `link.problem` says why. `pair()` also works while `reconnecting`. Offer it after a few seconds, because a phone that was switched off takes a while to be given up.
- Time stands still for both phones while either is gone, hidden, or cannot save. It starts again by itself after a three second countdown in `pause.resumesIn`. A pause someone asked for, and a restored match, need `resume()` from both. `pause.waitingFor` lists the seats still missing.
- While paused, `send` answers `paused` at once. An order caught by a dropped connection stays in `pending`, also across a reload, and is answered later.
- Only the phone that started the match can take its seat again, from Saved matches or from Join. The host cannot swap guests mid-match.
- A second window on the same save is turned away with a message.
- The guest never learns the map seed. `lobby.options.seed` is null there.
- Both phones need the same parts, prices and rules. If they differ, both are told to update. Different builds with the same rules can play.
- `close()` rejects once if the phone cannot save. Calling it again leaves anyway.

`openTable()` in `net/fixture.ts` gives you both phones on one hand-turned clock, with a road you can cut:

```ts
import { openTable } from './net/fixture';

const table = openTable();
await table.start({ rivals: 1 });
table.road.cut();
await table.advance(30); // three seconds, both sides now show a pause
```

## Lobby

I use `src/lobby/room.ts` and its `pairGame` when Fenix's launcher work is present, and `pairWifi` otherwise, the same way your `ui/pair.ts` does. The session owns pairing, so call `session.pair()` instead of opening a second pairing. Positions use a second unordered channel only when the session holds the raw connection. Through the lobby channel they share the reliable one, and `link.fastPoses` is false.
