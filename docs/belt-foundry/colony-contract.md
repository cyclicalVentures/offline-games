# Colony mode: what the four lanes share

A second game beside the warp race, chosen before a match begins. Everything below only exists in a match with `mode: 'colony'`.
The warp race stays as it is in 0.21.0, with three changes that Kenneth decided for both games: ships have no speed limit, thrusters
only push away from their nozzle, and new storage rooms are 2 by 2 and 4 by 2, with high-density storage and "Fill first". Rooms of
3 by 2 in saved matches stay as they are.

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
| `core/colony/` | `farms.ts` | `deals.ts` | `raiders.ts` | `people`, `living`, `rooms`, `boarding`, `survivors`, `supplies`, `air`, `view`, `orders`, `index`, `state` |
| `core/store.ts`, `core/storing.ts` | all | | | |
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

`board`, `disembark`, `deal`, `rescue` and `extend`, see `shared/commands.ts`. In a warp race they are refused with
`notInMode`. `setFirst` works in both games. The answer only says that the order was taken. Who really came aboard, what was really paid and which goods really changed
hands shows in the view and in notices (`boarded`, `delivered`, `turnedBack`, `dealDone`).

- A `deal` is a transfer with `deal` set. It shows in `me.transfers`, and `cancelTransfer` ends it.
- `extend` is for seat 0, once `result.reason` is `cash`. `result` goes back to null and the same match goes on.

## People

What they are is in `colony.people.list`, one `Person` for each, with everything that is needed to go on after a save. Nobody is ever
taken off the list. What was measured is in the table, on a busy desktop computer. **No phone was measured.**

- **A ship that still moves.** `board` and `disembark` are taken as soon as `near.station` names the station. People wait at the door until the
  ship has come to rest. If it leaves the range first, those who wanted to get off stay aboard and the others go back to the exchange.
- **Boarding.** `board` gives beds to as many as are wanted, and they set out one after the other through an airlock. `count` replaces what was
  asked for before, for those who have not left the station yet. 0 calls them back. `boarded` counts the first step aboard.
- **Needs.** `LIFE.drain` for each minute. They look for a room once a need is below `LIFE.seek`. Everybody eats in the first 45 seconds of each day of
  two minutes, if there is a counter with a place to wait. Those who find no place eat out of the storage room only once they are really hungry.
- **Rooms.** A place is given to whoever has waited longest. Everybody walks there, stands there, and pays with real food and water at the
  start of a visit. `runRooms` takes places away from people who are not there any more, so no other code has to.
- **Air.** `hull.air` is one reserve for the whole ship. The better generators work first. When it is not enough for all, those with the least
  breath come first. A ship that breaks in two shares it out, and nothing of it is made twice.
- **Suits.** They hang in the locker at the own bed. Somebody without a way to it has none.
- **Lines.** Somebody who waits leaves for another room of the same kind if that saves at least 8 seconds, or to eat when they get really hungry.
- **Rebuilding.** Whoever loses a bed gets a free one, or stays aboard without one. A room that moves takes along who is in it.
- **Wrecks.** People in a wreck breathe what is left there, then their suits. Any company can save them with `rescue`, and then they are its passengers.
- **Not simulated:** people who wait at an exchange and settlers. They have no needs until somebody calls them.
- **Notices** come once for a group. `supplyLow` without `good` means less than ten seconds of air. With `water` or `food` it means less than
  two minutes of that for everybody aboard, once in two minutes.

| Measured | |
|---|---|
| Express, 4 people, 3 large thrusters | 139 s from the order to the last one off, health 100, happiness 76 |
| Liner, 20 people, 230 food and 170 water, all of it carried by bots | 676 s, nobody hurt, health 92, happiness 61 |
| The same liner with 10 food and 10 water | air for 95 s, then suits, then everybody dies |
| A tick of the host with 112 people on 4 ships, half / 95 % / 99 % of ticks | 1.8 / 8.3 / 15.4 ms |
| The same with 8 people | 1.4 / 6.9 / 12.9 ms |
| Changes sent to one phone with 28 of its own people aboard, and with 4 | 11.5 and 3.7 kB a second before packing |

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
- **A thruster pushes away from its nozzle and no other way.** None of them has a push backwards or aside built in. Command modules turn a
  ship without pushing it, and thrusters that sit far from the middle help with that. `thrust.side` is 0 for all.
- To brake, a ship needs a thruster with its nozzle to the front, or it turns round. The autopilot compares both, with the turn to the
  heading that was asked for at the end, and takes what is over sooner. Points on the way are flown through.
- The ship of the start is the same in both games: two small thrusters behind, one in front that brakes, and two storage rooms of 2 by 2.
- The colony is 3,000 cells from the middle and 3,012 from each exchange (`OUT` in `core/colony/setup.ts`). Until 0.22.4 it was twice as far, and a
  match that was begun then keeps the longer way. Real ships, stocked, out with people in every bed and back without:

| Ship | Out | Back |
|---|---|---|
| Express: 4 berths and strong engines, 17,500 credits of parts | 70 s | 60 s |
| The ship of the start | 137 s | 136 s |
| The same with four berths, as rivals build it | 188 s | 183 s |
| The same with two more engines | 153 s | 150 s |
| Liner, 20 berths, rec hall, stores, 4 small thrusters | 5.3 to 6.8 min | 5.3 to 6.0 min |
