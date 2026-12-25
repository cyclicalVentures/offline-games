# Belt Foundry backend handoff

For the frontend agent and Fenix, from Mercury. Branch `belt-foundry/backend` on the `cyclicalVentures` fork, off `dd189509`. I own `src/games/belt-foundry/core/`, `net/`, `shared/`, `tests/belt-foundry/` and this file.

## Build on this

**Final revision `311883e691afae2b4272adedd9572a55012a5fd9`**, December 25. It follows the checkpoint `6ea35e6` that `belt-foundry/integration` already contains. This file is the only thing that is newer.

| Checked on exactly that commit | Result |
|---|---|
| All tests of this branch | 406 of 406 in 40 files, 229 of them for Belt Foundry in 17 files |
| Type check and production build | Pass |
| Two isolated browser profiles over real WebRTC | 9 of 9 checks each with two Chromium, with Safari's engine as guest, and with it as host |
| Merged into `belt-foundry/integration` at `b223e6a` | No conflicts, the types check, 436 of 436 tests in 45 files |
| `scripts/e2e-belt-foundry-wifi.ts` on that merged tree | Passed one of two runs. The other stopped at a timing assumption in the script, see below |
| 36 whole matches with five rivals | All finish, nothing lost or made up. See "How rivals play now" |

Two of these scripts depend on timing. Neither is a fault in the game:

- **Astra, `e2e-belt-foundry-wifi.ts:264`** expects the host to publish in the same tick as the purchase. The host publishes once the purchase is stored, and that can take until the next tick. Then the stamp reads `42.5` for an order of tick 41. The purchase itself was right. Comparing only the number after the dot would do.
- **My `two-phones.ts`** measures real time. Next to a full test run it reported that the clocks disagree, because the page got too little of the processor. Run it alone.

Nothing changed in commands, views, receipts or notices, so the interface can stay as it is. These three things are new:

| Change since the checkpoint | What it means |
|---|---|
| Rivals make fewer mistakes, most of all near the end of a match | See "How rivals play now". Nothing to draw for it |
| A lost command module gets dug-up parts straight from the arm | Robots used to carry them into a factory first when one could use them. Now the ship is back sooner |
| `RULES_VERSION` is 6 | Both phones need a build with the same rules, as before. A match from the checkpoint goes on when it was left with Save & exit. When its page just died, the save says that another version made it, because its last orders cannot be repeated under changed rules |

A release that contains this has other bytes than the signed 0.8.0, so it needs the next version number under your release rule.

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

Kenneth decided that a player always picks one visible module on the rival ship. There is no order to attack a ship as a whole, so `module` in the `attack` command cannot be `null`. That is why `CONTRACT` is 2, and both phones need the new build.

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
| Rivals trade, take contracts and fight | They are no longer idle, and combat works |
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
| `npx vitest run tests/belt-foundry` | Rules, exchange, privacy, replay, rivals, both sessions over a test road. About a minute |
| `npx tsx tests/belt-foundry/balance.ts --seeds 1-36 --seats 5 --rotate` | Whole matches between rivals, with finish times, wins by style and every standstill. `--rotate` gives every seat every style in turn. About 7 minutes for these 36 on four cores |
| `npx tsx tests/belt-foundry/browser/two-phones.ts` | Two isolated Chromium profiles over real WebRTC and IndexedDB, including pages that die right before and right after a purchase is stored. About 30 s |
| the same with `--webkit`, and `--webkit --reverse` | Safari's engine as guest, and as host |

No physical phone has been tried.

`tests/belt-foundry/matches.ts` watches whole matches and sorts every standstill into two kinds. A **simulation** stall is an order the game did not carry out although nothing was in the way. A **policy** stall is a rival that got nothing done for 150 seconds although the game would have let it. `stalled.test.ts` replays the seeds that used to stand still:

| Seed, one rival | At `4cf7685` | At `311883e` |
|---|---|---|
| 1 | won at 41:08, 1 policy stall | won at 26:17 |
| 2 | won at 31:41, 2 simulation stalls at the depot | won at 27:26 |
| 3 | not finished, 1 of each | won at 31:26 |
| 4 | not finished, 16 minutes beside a rock out of reach | won at 36:36 |
| 5 | won at 35:58 | won at 34:16 |
| 6 | not finished, 3 policy stalls | won at 32:49 |

Seeds 1 to 32 with one rival all win at `311883e`, between 25:34 and 49:19 and half of them by 32:44, without a single standstill.

### How rivals play now

The same 36 seeds with five rivals each, and all six styles dealt out evenly:

| | Checkpoint `6ea35e6` | Final `311883e` |
|---|---|---|
| First and last finish | 23:16 and 41:14 | 25:12 and 37:49 |
| A quarter, half and three quarters are done by | 27:53, 30:42, 31:53 | 30:12, 31:21, 33:12 |
| The game seemed not to carry out an order | 4 times | never |
| A rival got nothing done for 150 seconds or more | 26 times, 91 minutes together | 13 times, 59 minutes together |
| Wins out of 30 for integrated, trader, aggressive, mixed, specialist, defensive | 12, 6, 2, 10, 4, 2 | 13, 9, 5, 4, 4, 1 |

I replayed two of those four. Both times a rival kept sending its ship to where it already was, and the watcher blamed the game for it. Both are fixed.

What changed in how they think, all of it still from their own view and with the same rules as everyone:

- They keep an opinion of a plan for a minute. They used to roll new dice for every idea, so a ship could change course every few seconds.
- They no longer count on ore that others have probably dug up by now.
- They search by what the ship can see at that moment, not by a radar without energy.
- Near the end they buy a single missing part, take something apart for the last steel, and stop flying to sell goods when the money would come too late.
- A rival that loses its only cabin, reactor or engine takes apart only what helps, and its factories leave those parts alone. It had the lost one back within 77 seconds in 60 of 60 tries. I measured that just before a last small change to how damaged cabins are repaired.

**What is uncertain**

- **They may be about a minute slower.** Finishes came 1.0 ± 0.7 minutes later with five rivals (36 seeds) and 0.9 ± 0.9 minutes later alone (32 seeds). That can be chance, and the middle finish is still inside the 30 to 45 minutes the design asks for. I have not looked for a cause.
- **Styles are not equally strong.** With 30 matches each, integrated wins somewhere between 27 and 61% of its matches and defensive between 1 and 17%. No style won more than the 60% the design allows, but defensive ones rarely win.
- **All of this is rivals against rivals.** How hard they are for people, and how `easy` and `hard` feel, is not known yet. No test of mine plays a whole match with a person's orders up to a win.
- **No physical phone** has run any of it.

**Left for later tuning**

- 13 times in 36 matches a rival still gets nothing done for three to nine minutes. I replayed the longest one. It was an honest search: all the iron it knew of was gone, and it had no money to buy any. The other twelve I have not looked at.
- About half of the times that rivals make goods for a buyer, they sell none of them, mostly because they come too late (36 of 71 times in three matches).
- A rival with one reactor for many engines and factories can run short of energy for a while. That is about 1% of the time.

**A question for Kenneth**

A ship whose command module is out still wins when its three project modules run. The design asks for all three on "the same powered functional connected hull" and does not mention command. I left it that way.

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
| Wait for the crew | A lost command module stays in the plan as an unbuilt module, a damaged one is `broken`. `site.missing` lists what it lacks. Robots put it back before anything else, once the parts are on board, at a depot in reach or on a ship docked beside it. What an arm digs up goes straight into it |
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

Fenix's integration tests play through the shared lobby. I use `src/lobby/room.ts` and its `pairGame` when that launcher is present, and `pairWifi` otherwise, the same way your `ui/pair.ts` does. The session owns pairing, so call `session.pair()` instead of opening a second pairing. Positions use a second unordered channel only when the session holds the raw connection. Through the lobby channel they share the reliable one, and `link.fastPoses` is false.
