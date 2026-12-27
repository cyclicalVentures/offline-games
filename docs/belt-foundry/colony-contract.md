# Colony mode: what the four lanes share

A second game beside the warp race, chosen before a match begins. The warp race stays exactly as it is in 0.21.0: the same
commands lead to the same match, tick by tick. Everything below only exists in a match with `mode: 'colony'`.

The types are the contract. This page says who owns what, in which order things happen, and what the types cannot say.

## Who writes where

| Lane | Files it owns |
|---|---|
| Foundation and people (integration) | `shared/**`, `net/**`, and all of `core/**` but the folders below. In `core/colony/`: `index`, `setup`, `state`, `orders`, `view`, `people` and what belongs to them |
| Economy | `core/colony/town.ts`, `town-state.ts`, `clock.ts`, `market.ts`, `core/colony/economy/**` |
| Rivals | `core/rivals/colony/**` |
| Screens (`belt-foundry/colony-ui-astra`, Astra) | `ui/**` but `ui/colony/`, its style sheets, and the `tests/belt-foundry-ui*` tests |
| Drawings (`belt-foundry/colony-art`, Astra) | `ui/colony/**` and the image files that belong to it |
| Joining up (`belt-foundry/colony-frontend-mercury`) | Adapters and runs through the whole game. No screens or drawings of its own any more. For now also `net/**` and the goods aboard, see below |

The hand-over of the screens was commit `3c8074087b4572a9bf586bfa7140dd45b67638ff`. The Astra branches begin from it and keep what it
does: which orders the screens send, what they read from the view, and that nothing in them decides about money, people or
goods. Drawings made before that are placeholders, and the originals take their place under the same names. Image files go
through the build, so that they are in the offline game. Everything is original. What a drawing shows is what the view says, see
`doing`, `at`, `users`, `queue`, `opened`, `storage.lift` and `TownView`. If a drawing needs something that the view does not
have, ask the integration lane.

### Who writes which part of the files that all of them need

To get the people done sooner, some functions in shared files belong to other lanes for now. Only the named function is theirs.
Everything else in these files stays with the integration lane.

| File | Goods lane (`colony-frontend-mercury`) | Economy lane | Rivals lane | People lane (integration) |
|---|---|---|---|---|
| `core/colony/` | `storing.ts`, `farms.ts` | `deals.ts` | `raiders.ts` | `people`, `living`, `rooms`, `boarding`, `air`, `view`, `orders`, `index`, `state` |
| `core/store.ts` | all | | | |
| `core/claims.ts` | `takeable`, `sources`, `freeIn`, `bestStore`, `storeFrom` | what a claim on the colony's station counts for | | |
| `core/crew.ts` | `act` around a storage room, `fetchSpot`, `targetSpot` | the `station` branches of `sourceHas`, `load` and `deliver`, and `finishTransfers` | | |
| `core/needs.ts` | new `rooms` section after the guns: water, food and harvest | the section for transfers | | energy for air |
| `core/orders.ts` | | `transfer` | which seats may give orders | |
| `core/looks.ts`, `core/status.ts` | storage, bins and shelves | | | air and services |
| `core/seat.ts` | `storage` of a module | `transfers` | who is listed as a company | `life`, `living`, people |
| `core/state.ts` | | | what a raider's company needs, as an optional field | the rest |

**Bins.** A room with `bins` has `part.input`, and one with a `shelf` has `part.output`, as bags like those of a fabricator. `BINS[type]` and
`SHELF[type]` in `core/bag.ts` say how much fits. The goods lane only fills the bins and empties the shelves. The people lane only takes out
of the bins: food and water for a visit when it begins, and a whole barrel at a time for air and washing. What it takes it counts in
`ledger.consumed`. `part.room.opened` is what is left of the open barrel, in `BARREL` shares, and only the lane that uses it up changes it: the
goods lane for greenhouses, the people lane for all other rooms.

Need something changed in a file of another lane? Ask for it, do not change it. Tests of a lane go to `tests/belt-foundry/colony/<lane>-*.test.ts`.
Merge `belt-foundry/colony-integration` often. Nobody merges from another lane directly. Only the integration lane bumps
`CONTRACT`, `SCHEMA` and `RULES_VERSION`, and nobody touches the release lock.

## Mode, goods and rooms

- `State.mode` and `View.mode` are `warp` or `colony`, for good. An old save without one is a warp race.
- `goodsIn(mode)` and `buildableIn(mode)` say what a match knows. **Never loop over `GOODS` or `BUILDABLE` to show, order or
  allow something.** The host refuses a storage filter with goods that the match does not know, so "everything but ice" has to
  be made from `goodsIn(view.mode)`.
- New goods and rooms are at the end of their lists. Saves and tallies know them by place. Never insert one.
- `stackSize(good)` is 5 for food and water and 20 for the rest. A slot holds one stack.
- Prices of rooms come from `bomOf(type, project)`. In a colony match five rooms take lattice as well (`COLONY_PRICES`).
- A design with a room that the match does not know is refused with `notInMode`. `strangersIn(mode, modules)` finds them first.
- `practice` is always a warp race.

## Units

Whole numbers everywhere. Cents, ticks (10 a second), world units (1000 to a cell), whole goods. Needs, health and happiness
count in `POINT` (60,000 to a point), so a change of `n` a minute is `n * PER_MINUTE` a tick. Water in an opened barrel counts
in `BARREL` (60,000 to a barrel). Opening a barrel takes one unit out of the goods of the match, once, in `ledger.consumed`.
Views give people whole points from 0 to 100.

## Money and goods of the colony

- The colony has an ordinary account, `accounts[town.account]`, of the kind `colony`. Its cash is the treasury. Its goods lie at
  its own station, `stock[colony.station]`. The audit (`problems(state)`) finds every cent and every unit that is not accounted for.
- All money is there from the first tick: companies, traders, factories, outside buyers (`MARKET.outside`) and `TREASURY`. In a
  colony match `ledger.cashIn` and `cashOut` stay 0. Money only ever changes hands.
- What the colony makes goes to `ledger.produced` and `ledger.stations[station].brought`. What it uses goes to `consumed` and `taken`.
- The colony is the last of `world.stations`, with `colony: true`. `exchanges(world)` counts the others. It has no order book, no
  freighters, and keeps nothing for companies.

## Order of a tick

1. Commands, in the order in which they came in.
2. As in the warp race: rocks and freighters, flight, physics, sight, fights, machines, bots, factories, building, wrecks.
   A bot that hands something over at the colony calls `tradeAtColony` at that moment.
3. `runPeople`: recruits, ways, rooms, needs, air, harm and death. Whoever dies in this tick has not arrived.
4. `settleArrivals`, once, with everybody who stands in the colony now. The order of the list must not matter.
5. `runTown`: what settlers use, farms, homes, exports, and every 30 seconds a new plan.
6. Traders, then rivals.
7. `runClock`, last. Whoever arrived in the last tick is paid.

## What the lanes call

Economy provides, in `core/colony/town.ts` and `clock.ts` (the stubs there keep every promise, replace their insides):

- `startTown(state, account, index)`: before the first count. Goods put into `account.stock[state.world.stations.length - 1]` are there from the start.
- `runTown(state, colony)`
- `settleArrivals(state, colony, arrivals)`: the base fare in cents for each, or null for somebody it does not take. Pays
  `fareOf(base, health, happiness)`. Everybody of the same tick gets the same base. Null when `least` is not met or the money is not there.
- `tradeAtColony(state, colony, { seat, side, good, n, limit })`: up to `n` units at the prices of this moment, never worse than
  `limit` for any unit. Moves the money and the goods of the colony. Returns `{ n, cash }`. The caller moves the goods of the company.
- `townView`, `quotesOf`, `dealingsOf` for the view and the results.
- `newClock`, `runClock`, `extend`.

After `settleArrivals` a settler is the business of the town. `colony.people` keeps the name and the place, and nothing else about them changes.

Rivals provide `runColonyRivals(state)` in `core/rivals/colony/index.ts`, called once a tick. They read `viewFor` and act through
`perform`, like a player. `corp.mind` is theirs, null at the start. Chance comes from the stream `rival<seat>`, or `raiders`.

People provide `runPeople`, `colony.people` and the views `people`, `strangers`, `life` and `living`.

## Commands

`board`, `disembark`, `deal`, `rescue`, `setFirst` and `extend`, see `shared/commands.ts`. In a warp race they are refused with
`notInMode`. The answer only says that the order was taken. Who really came aboard, what was really paid and which goods really changed
hands shows in the view and in notices (`boarded`, `delivered`, `turnedBack`, `dealDone`).

- A `deal` is a transfer with `deal` set. It shows in `me.transfers`, and `cancelTransfer` ends it.
- `extend` is for seat 0, once `result.reason` is `cash`. `result` goes back to null and the same match goes on.

## Which numbers are fixed

Decided: 2 beds to a cabin, 5 seats and 5 meals in a cafeteria, rec hall 4 by 8 for 4 people at 120 t, 30 seconds in a suit and in the air
reserve, the fare `base * (health + happiness / 2)`, battery rooms of 1500 and 3000, stacks of 5 for food and water, lattice in five rooms, 2 cultures
and 1 lattice a minute for ten healthy settlers, 30, 40 or 50 minutes and 20 more, and a colony that wants 3 more people a minute
from the tenth on. Everything else in `LIFE`, `RECRUITS`, `TREASURY`, `MARKET` and the prices of rooms is a first guess that
can change after it was measured in the real game.

## Flight, in both games

- There is no speed limit. A ship gets as fast as its push, its weight and the energy that its bots bring allow. `handling.speed`
  is that speed with full power.
- Drag takes 1/20 of the speed each second, and 1/1100 more for every cell a second (`DRAG`, `dragAt`, `topSpeed` in
  `shared/layout.ts`). A ship without power keeps half of its speed for 7 to 12 seconds and glides 100 to 370 cells meanwhile.
- `shared/travel.ts` has the only sums for trips, and they work for ships that do not exist yet: `flightTime(handling, distance)`,
  with the handling from `handlingOf(modules, cargo)`, `stopFrom(speed, handling)`, `turnTime(angle, turn)`. Never write a trip
  time down as a number. In the real game a trip takes 5 to 20 % longer than the sum, because of rocks and other ships.
- The autopilot compares braking backwards with turning round and braking with the strongest push, with the turn to the
  heading that was asked for at the end, and takes what is over sooner. Points on the way are flown through.
- The colony is 6,000 cells from the middle. Real ships, stocked, with rocks, out, back and out again, on two maps:

| Ship | Weight | Parts worth | One way |
|---|---|---|---|
| 4 large thrusters, 4 power cores and 2 reactors, 40 bots, 4 berths | 632 | 17,500 | 107 to 116 s |
| 3 large thrusters, 3 power cores and 2 reactors, 30 bots, 4 berths | 506 | 13,600 | 115 to 116 s |
| 6 medium thrusters, 7 reactors, 30 bots, 4 berths | 430 | 8,200 | 112 to 146 s |
| The ship of the start with some cargo | 136 | 2,100 | 4.4 to 4.8 min |
| Liner, 20 berths, rec hall, stores, 4 small thrusters | 613 | 10,600 | 9.7 to 10.3 min |
