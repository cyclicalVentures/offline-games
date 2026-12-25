# Belt Foundry backend handoff

For the frontend agent and Fenix, from Mercury. Branch `belt-foundry/backend` on the `cyclicalVentures` fork, off `dd189509`. I own `src/games/belt-foundry/core/`, `net/`, `shared/`, `tests/belt-foundry/` and this file.

## Build on this

**Checkpoint `6ea35e6c9ca66cf42a7f4d177cb65202f8064591`**, December 24. On exactly that commit all 383 tests pass (206 of them for Belt Foundry), and so do the type check, the production build and two Chromium profiles playing over WebRTC. This file is the only thing that is newer.

What still comes from me is better judgement for rivals in the last minutes of a match, in `core/bots/` and `tests/`. I plan no change to commands, views, receipts or saves, so you can start now and take the final commit later.

**Astra, this is all that has to change on your side:**

1. `ui/match.ts:563` sends `module: null` and no longer compiles. See "An attack names one module".
2. `ui/launcher.ts:128` and `ui/match.ts:420` still say that rivals are idle and that combat is unavailable. Both work now.
3. Two notices are new, `blocked` and `brokeOff`. See "Ships push each other" and "Command modules".
4. A ship without a command module is no longer a dead end. "Command modules" lists what a player can do with one, so please offer that instead of only an error.

## Status

| Part | State |
|---|---|
| Typed contract in `shared/` | Published. Type names and units are settled |
| Solo session, and the same match on a hand-turned clock | Works. See "Run it" |
| Mining, robots, energy, factories, refits, new hulls, docking, transfers, exchange, contracts, drifting rocks, project win | Works in the host. The parent repo's tests plus `tests/belt-foundry` cover it as it lands |
| Rival corporations | Mine, build, bid and sell on the exchange, take contracts, defend themselves, raid and finish the project, each from its own view and in one of six styles |
| Fighting, damage, repair and wrecks | Works. See "Fighting" |
| Ships that shove each other | Works. See "Ships push each other" |
| Ships with several command modules, or none | Works. See "Command modules" |
| Two phones | Works. `net/guest.ts` exists, so your Host and Join buttons switch on by themselves |

This table changes as work lands. A command the host cannot do yet comes back as a receipt with `code: 'unsupported'`. It never pretends.

## An attack names one module

Kenneth decided that a player always picks one visible module on the rival ship. There is no order to attack a ship as a whole any more, so `module` in the `attack` command can no longer be `null`. That is why `CONTRACT` is 2 now, and both phones need the new build.

**For Astra: one line has to change.** `ui/match.ts:563` at `1cd76ae` sends `module: null`. It no longer compiles, and the host answers `malformed`.

1. The player taps a rival ship. `targetsOn(view, target)` lists the modules they can pick, so light up those tiles and nothing else. A ship someone else is still building may have none.
2. `aimProblem(view, target, module)` says why an attack would be refused right now, or `null`. It is the check the host makes, so use it to grey things out and to explain why.
3. Send `{ type: 'attack', ships, target, module }`. `target` only says which hull the module is on.
4. While the order runs, `route[0].module` is the module to mark on the rival ship.
5. Guns fire at nothing else. When that module is gone, the order ends with the notice `targetGone`. Let the player pick again. The ship never picks another one by itself.

| Refusal | When |
|---|---|
| `noTarget` | The ship is not in sight. A remembered one in `contacts` cannot be attacked |
| `noModule` | That module is not there, or is only planned |
| `protected` | The rival ship is in the depot's zone or in anyone's home zone |
| `truce` | Its company has no command module, see "Fighting" |
| `ownShip`, `malformed` | It is your own ship, or `module` is missing |

The `attack` stance is something else and works as before: guns fire by themselves at whatever is in range. Offer it as a stance, apart from picking a target. `tests/belt-foundry/attack.test.ts` holds all of this, also from the other phone, where ships have other numbers.

## Changed since `dd5612f`

The rules version went up too, so matches saved by an older build no longer open.

| Change | What you will notice |
|---|---|
| Stops show where the ship will meet a moving rock | `route[n].x`, `y` is the meeting point, and `eta` is what the flight really takes. `flightTime` and `closingSpeed` in `shared/travel.ts` give the same numbers before the tap |
| Top speed counts for chases as well | A slow ship cannot catch a faster rock. It says so in `eta` and gives up when the rock leaves the belt |
| Ships turn to their final heading while they brake | They used to arrive first and turn afterwards |
| A new ship's first airlock can only be cancelled last, or together with everything else | `cancelBuild` answers `docked` for that one alone. Cancelling all plans at once is fine |
| A docked ship can be taken apart altogether | `remove` with every module number of any docked ship. The airlock it is docked to has to stay. All its parts go aboard the ship beside it, or to the depot |
| Ships push each other and fly around each other | Nothing to draw for it, positions arrive as before. `blocked` is a new notice |
| "Small hold" is called "Storage room" and "Large hold" "Large storage room" | Only the names in the catalogue changed. `smallHold`, `largeHold`, their parts, their size and your icons stay as they are. No module was ever called "Cargo bay", that wording is only in the design document |
| Arms work on a ship that cannot fly | `mine` without `queue` is accepted from a ship with `noCommand` or `noThrust` when one of its arms already reaches the deposit. Otherwise the refusal is the same as before |
| A new ship without quarters is finished once everything in its plan stands | It used to say `underConstruction` for ever |
| A part of a ship that breaks off is announced | `brokeOff` is urgent, `ship` is the ship and `n` the number of modules |
| Rivals trade, take contracts and fight | `ui/launcher.ts:128` still says they are idle and that combat is unavailable, and `ui/match.ts:420` says attack orders are unavailable |
| "Visit depot" always stops where robots can cross | Long ships used to park too far away and could never trade. A ship may now lie at any angle beside the depot |
| A ship turns whichever side lets the most arms reach a rock | Same command, different heading on arrival |
| A ship parked at a rock no arm can reach says `holding`, not `moving` | Its owner also gets an `unreachable` notice |
| A ship sent to a remembered rock flies there even if someone emptied it meanwhile | `depositEmpty` can arrive without a `deposit` number |
| Robots carry 480 energy a trip and every energy store doubled | Numbers in the catalogue only |
| Finished project modules keep their charge | `energy.use` is 0 for the three of them, so a "per second" label reads 0. They still need a full store at the same moment |
| `SaveSlot.problem` is filled in | Shows why a save cannot be opened, for example one from older rules. Offer Delete, not Resume |
| Ships fight, and `corps[seat].truce` is new | See "Fighting". `protected` and `truce` are new refusals, `fighting` is a new activity |
| Two ships at one rock, leader or target take different sides | They used to end up on top of each other |
| Every notice in `NoticeCode` is sent now | New ones are `moduleBuilt`, `missingParts`, `holdFull`, `depotFull`, `noEnergy`, `robotStranded`, `orderPartial`, `orderFilled`, `stopTriggered`, `projectPart` and `rivalProjectPart`. A trouble that goes on repeats every two minutes at most |
| A rival's `radius` covers only what is built | It used to give away the size of unbuilt plans |

The race and materials screens may also show 0 energy a second for project modules.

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
| `npx vitest run tests/belt-foundry` | Rules, exchange, privacy, replay, rivals, both sessions over a test road. About 50 s |
| `npx tsx tests/belt-foundry/balance.ts --seeds 1-16 --seats 5` | Whole matches between rivals, with finish times and every standstill. About 20 s a match with five |
| `npx tsx tests/belt-foundry/browser/two-phones.ts` | Two isolated Chromium profiles over real WebRTC and IndexedDB, including pages that die right before and right after a purchase is stored. About 30 s |
| the same with `--webkit`, and `--webkit --reverse` | Safari's engine as guest, and as host |

No physical phone has been tried.

`tests/belt-foundry/matches.ts` watches whole matches and sorts every standstill into two kinds. A **simulation** stall is an order the game did not carry out although nothing was in the way. A **policy** stall is a rival that got nothing done for 150 seconds although the game would have let it. `stalled.test.ts` replays the seeds that used to stand still:

| Seed, one rival, 50 minutes | At `4cf7685` | At `e7f7b6c` |
|---|---|---|
| 1 | won at 41:08, 1 policy stall | won at 30:37 |
| 2 | won at 31:41, 2 simulation stalls at the depot | won at 30:24 |
| 3 | not finished, 1 of each | won at 30:27 |
| 4 | not finished, 16 minutes beside a rock out of reach | won at 32:34 |
| 5 | won at 35:58 | won at 34:14 |
| 6 | not finished, 3 policy stalls | won at 31:19 |

At `6ea35e6`, 36 seeds with five rivals and all six styles dealt out evenly finish between 23:16 and 41:14, half of them by 30:42. Every unit, coin and bit of energy adds up in all of them. Out of 30 matches each, integrated rivals won 12, mixed 10, traders 6, specialists 4, aggressive and defensive ones 2.

Rivals still get nothing done for a while too often: 26 times in those 36 matches, for two and a half to five and a half minutes. Many of these are an honest search for ore. The others are mistakes, most of them near the end of a match, which I am fixing now.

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
| `shared/zones.ts` | `isProtected`, where nobody can fight |
| `shared/aim.ts` | `targetsOn` and `aimProblem`, what an attack can go for |
| `shared/travel.ts` | `flightTime` and `closingSpeed`, how long a flight takes |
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

## Ships push each other

Ships are solid. Where two of them touch, both give way by their weight and go on at the speed they share. A heavy ship shoves a light one aside, and a light one hardly moves a heavy one. Nothing breaks and nothing bounces.

- **Without being told,** ships fly around everything their owner can see. To shove a ship on purpose, the player puts the stop on it or right behind it.
- **Where nobody may fight, nobody may push.** In the depot's zone, in home zones and during a truce, ships of two companies pass through each other. So no one can block the depot. Ships of one company always make way for each other.
- **Docked ships** move as one and weigh as much as all of them together. Building goes on meanwhile.
- **A ship that cannot get through** for ten seconds gives up that stop, sends the notice `blocked` and goes on to the next one. Within two cells of its stop it counts as arrived.
- **A miner that was pushed away** goes back to its rock by itself. Robots outside come home or find another way.

Limits you may notice: rocks and the depot are not solid. A push never turns a ship. `eta` does not know about detours. A ship that is short of energy pushes weakly. Two ships that overlap in a protected zone come apart once both have left it.

## Command modules

**A ship takes orders as long as one of its command modules works and has energy.** It may have several. More of them only help when one breaks. There are no points or limits to show.

Without one, the ship stays where it is as a derelict, `activity` is `noCommand`, and flight orders answer `noCommand`. Its company stays in the match, and nothing on board is lost. Robots go on building, repairing, making and moving goods. These are the ways to get it going again:

| Way | How |
|---|---|
| Wait for the crew | A lost command module stays in the plan as an unbuilt module, a damaged one is `broken`. `site.missing` lists what it lacks. Robots put it back before anything else, once the parts are on board, at a depot in reach or on a ship docked beside it |
| Take the parts out of something else | `remove` a module that contains them. A cabin takes 2 steel, 1 control and 1 wire |
| Dig what is in reach | `mine` works here for anything an arm already reaches. The wreck of a lost cabin usually floats right beside the ship |
| Send another ship | It can `dock` with a derelict and hand over parts with `transfer` |
| Give it up | From a docked ship, `transfer` the cargo and `remove` all of its modules. There is no special order for that |

Two refusals to explain. A lost module that is still in the plan counts as part of the ship, so taking apart what connects it answers `keepsHull` until its plan is dropped with `cancelBuild`. And the airlock another ship is docked to goes last, `docked` until then. `lastQuarters` protects the last robots' home as before.

**A ship that is cut in two** sends `brokeOff`. What happens to the piece that came off depends on what is in it:

| The piece has | It becomes |
|---|---|
| A working command module | A ship of its own that takes orders at once |
| No command module, but a working airlock | A derelict that another ship can dock with |
| Neither | A wreck and loose cargo right there. All of it can be collected, and its robots float home |

A derelict that nobody is aboard and nobody could enter falls apart the same way, with the notice `shipLost`.

`tests/belt-foundry/command.test.ts` and `contact.test.ts` hold all of this, also across a save.

## Fighting

| Command | Effect |
|---|---|
| `setStance` with `hold` | Never fires, and drops its attack order |
| `setStance` with `defend`, the start setting | Fires back for 30 seconds at any ship that fired at one of yours |
| `setStance` with `attack` | Fires at the nearest rival in range, without an order |
| `attack` with a `target` and a `module` | Flies into range, turns towards it, follows it and fires at that module only, until it is gone. A ship on `hold` switches to `defend` |

- **Where.** Nobody can fire into, inside or out of the depot's zone or anyone's home zone. `isProtected(view.map, point)` in `shared/zones.ts` is the same test the host uses, so `aimProblem` can grey out a target before the tap. The refusal is `protected`.
- **Hits.** A shot strikes the first solid part in its way, so armor in front protects what is behind it. Cannon shots take time to arrive and miss a ship that turns away. Beams hit at once.
- **Protection.** Shields spend stored energy. An interceptor spends 1 steel on a cannon shot and does nothing against beams.
- **Supplies.** Robots bring steel and energy to guns and shields. Those jobs move up to priority 7 in a fight unless the player set another number.
- **Damage.** `modules[id].health` falls, and parts of it float away as `debris`. Under 30 the module stops working. At 0 it becomes a `wreck` to mine, and whatever it held floats free. Its plan stays on the ship as an unbuilt module, so the crew puts it back once the parts are aboard. Remove it with `cancelBuild` if the player does not want it.
- **Broken in two.** See "Command modules". The part that can still fly keeps the name, the orders and the plans. The other one is called "… piece".
- **Truce.** When others break a company's last working command module, nobody can fire at that company, and it cannot fire. That lasts until a minute after it has one again. `corps[seat].truce` holds the tick when it ends, or `null`. The refusal is `truce`. A player who takes the last one apart gets no truce.
- **Drawing.** `view.shots` has every shot you may see, with `from`, `to`, `fired` and `lands`. Finished ones stay for a second with their `result`. A short `interceptor` entry marks where a cannon shot was stopped.
- **Notices.** `attacked`, `moduleLost` and `shipLost` are urgent. `attacked` names the seat.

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
- Both phones need the same parts, prices and rules. If they differ, `link.state` becomes `lost` on both, and `link.problem` tells both players to update. Different builds with the same rules can play, even when names or descriptions in the catalogue differ. A saved match goes on once both are updated.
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
