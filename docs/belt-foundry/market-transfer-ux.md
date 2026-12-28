# Selling and transferring cargo in Warp and Colony

## Release handoff

The Buy & load candidate is on `belt-foundry/buy-and-load` from signed 0.22.6 `afd5219722bb3b0e0713a4f0e68655833f4473ed`. It includes 0.22.6 material sharing and queued production. No deployment, signing or release metadata change is part of this branch.

Use matching host and guest builds for testing. The release owner needs to version the new commands, views and simulation rules together before distribution. Network retries preserve the original envelope ID, seat, sequence and command hash. The UI sends once and leaves pending commands to the session.

## Measured taps

For **Buy & load**, the count starts on the map beside Depot 1 and ends with two wire aboard. Seed 7 has a controlled offer from a second player at 100 cents per wire. Scrolls and waiting for bots are excluded. The test used touch input on the actual game in Playwright mobile browser contexts.

| Mode and viewport | Engine | Signed 0.22.6 | Buy & load | Saved |
| --- | --- | ---: | ---: | ---: |
| Warp 568 × 320 | Chromium and WebKit | 6 | 4 | 2 (33%) |
| Colony 844 × 390 | Chromium and WebKit | 6 | 4 | 2 (33%) |

Tap **Resources**, **Buy** on wire, **+**, then **Buy & load**. The old flow also needed **Fetch** and **Receive**. All runs debited 200 cents once, delivered two units and left the flight plan empty. The candidate also collected two further depot-only purchases together for a total of four wire and 400 cents.

### Earlier selling and transfer measurements

These trips start on the map with the starter ship stopped in reach of Depot 1. The phone opens Belt Foundry from the library, chooses Solo, the mode, zero rivals and seed 7. The player deliberately flies to the depot before counting. Counts include the final action. They exclude navigation to the starting point, scrolling, waiting for bots and closing a finished trip.

| Trip | Warp before | Warp now | Colony before | Colony now |
| --- | ---: | ---: | ---: | ---: |
| Market sell two steel from the ship | 10 | 4 | 8 | 4 |
| Unload all 20 wire, 8 wafers and 10 polymer, keep the steel | 10 | 6 | 13 | 6 |
| Market sell one steel from the ship | — | 3 | — | 3 |
| Market sell one wafer already at the depot | — | 3 | — | 3 |
| Buy two wire at market, ending at order submission | — | 4 | — | 4 |

* Previously both games needed Transfer, plus, Send and a wait, followed by Market, Sell, plus, Review and Confirm. Warp also required Close and Resources. Checkpoint `0f8e74d` brought that down to five taps. Now tap Resources, Sell in the steel row, plus and Transfer & sell.
* Previously each resource needed selection, Max and Send after opening Transfer. In Colony each selection took two taps. Now open Transfer, tap Bulk, check three rows and tap Transfer. Scrolling may still be needed on short phones.
* The baseline used mobile Chromium on the parent commit. The revised flows use Chromium and WebKit with touch input, including 844 × 390 with a 47 px inset and 568 × 320. These are browser emulations.

## One trading surface

* All shows owned goods first. Owned filters out empty rows. Needed totals the outstanding construction bills on your ships and deducts free stock and paid freight once. A pending bid is shown separately because it may never fill.
* Buy and Sell on each resource open the existing ticket. It starts at one unit and defaults to market. The ticket doubles as the market confirmation, with the final action labelled with the side, quantity and good. In-range cargo uses Transfer & sell. No row, size preset, price or estimate submits an order.
* A tap on a bid prepares a sell limit. A tap on an ask prepares a buy limit. The depth row shows the total units at that price. Limit and stop types remain in the order picker with a separate review for depot orders. Buyers at equal prices get local stock first. The ticket prices the eligible levels before the player's own ask.
* Max on a sale takes free depot stock plus as much of the chosen ship's unreserved cargo as fits. On a limit buy, it uses available credits at the limit and remaining depot capacity. On a market buy, it sweeps offers within the budget and capacity. A stop's eventual execution depends on the book when it triggers.
* My orders groups active transfers, pickups, order progress and recent fills. Tap a fill summary for prices. **Cancel & replace** cancels the original first, losing its place in the queue. The ticket opens with the host's final unfilled quantity and original terms. A replacement requires a separate submission. Simply leaving the ticket creates no new order.

## Live liquidation estimates

From the map, tap Resources once for the whole inventory. A second tap on a resource shows what can sell at the depots now, how much nearby cargo fits and what the free stock could bring after all deliveries. Each resource uses the same available depot space for its own scenario. The total assumes successive deliveries and adds the potential proceeds to cash, including any cash held for bids. Neither screen sends a command.

Owned includes held stock, freight, goods on bots and machine contents. Free excludes those commitments. Sell now counts free exchange stock only. The ticket uses the selected station, ship, order size and limit. Its after-delivery figure includes only cargo that fits and is in reach. The Resources estimate also values remote cargo if delivered. Prices and availability can change before a sale.

Sellers take resting bids across both depots in price and time order. Each tier pays its actual price in integer cents with no fee. The sweep stops at the player's own bid, just like a real sale. The host supplies extra depth when the ten public levels would truncate owned stock, or a shorter book if a personal bid is in the way. It sends only aggregate prices and amounts. The client caches the sweep per resource until the relevant quantities, space, order availability or bids change.

## Private market alerts

The host writes actual cumulative fills and spend or proceeds to the order owner's existing 40-entry feed. Further fills refresh that order's row. A stop trigger keeps its own row with both the threshold and triggering trade, even if nothing fills. Cancelling an order creates no new fill. Tap a market alert to open My orders.

Opening Alerts clears the unread indicator without erasing history. The phone stores only the read and seen numbers per match and seat. Reopening an existing snapshot stays quiet. Partial fill toasts on one order are limited to one every five seconds of play, with a separate completion update. There are no operating system notifications.

## How cargo moves

* Sell uses unreserved units already at the selected depot first. If more are needed, pick one in-range ship for the remainder. The preview shows the quantities and current book. An out-of-range plan stays local. Only an explicit flight control can order a ship to move.
* Transfer & sell stages one host transfer. Existing depot units and each delivered load are held. Bots must deliver the full remainder before the exchange can accept the order. No bid, price or queue position is locked on the way. A market order uses bids available on arrival and releases unfilled stock. A limit keeps its floor. Stop conditions start after delivery. A full order book leaves a cancellable ready sale until a slot opens.
* Cancel before activation to release the staged stock and stop further pickups. Bots finish carrying loads already in hand. After activation the usual order cancellation releases only what remains open. The host reconstructs outstanding stock and space reservations from transfers and bot jobs, including after a save.
* Bulk starts with nothing checked. Each check takes up to the free units or the remaining space, whichever is smaller. Earlier choices keep their shares. Lower or uncheck one to make room for another. Life support supplies require their own check. Switching depots clears the draft. The host checks every selected ship and quantity together before accepting any. A stale draft cannot send a partial batch.
* To fetch free depot stock by resource, open My orders and tap Fetch, or open Transfer and choose Receive. Pick a resource, adjust its available quantity if needed, and tap Receive. Only stock at that depot counts. Reserved goods, goods still on a freighter and space promised to other bots are excluded. There is no purchase or movement command in a pickup.

## Capacity and saves

Each player has **2,000 spaces shared across exchange depots**. The goods stay at their own stations. The account counts stored units once, including units held for sales. Pending purchases, paid freight and inbound bot commitments take the remaining space. A bot claiming a staged load replaces that part of the commitment. A cancelled load already in hand keeps its space until it arrives.

This is the full allowance from the start. The old 400, 600, 1,000 and 1,800 unit tiers rise to 2,000 without charging or refunding materials. Old expansion requests cannot add another tier. Neutral market makers, firms, institutions and the settlement keep their own capacities. The save upgrade preserves the stock, order holds, outstanding freight, credits and ledger of the saved checkpoint.

Old orders without a delivery choice keep the original depot behavior. Existing saves need no replacement stock or synthetic receipts. New assignments, trips, transfers and carried loads survive a save and are used to reconstruct claims on recovery. Only the owner sees their delivery records.

## Buying and loading cargo

* Ordinary market, limit and stop buy tickets default to **Buy & load** for the currently selected ship. Use the delivery picker to choose a different ship or **Buy to depot**. With no ship selected the ticket uses the depot. The exchange picker still determines where the purchase lands. Builder bulk purchases retain the existing review and material collection flow.
* The host records each paid fill against its original order. A freighter may split one fill between trips or carry several orders. **In transit** shows the next ETA. Only a real landing at the chosen exchange makes those units available to bots. Neither pickup nor changing ship places another order.
* **My orders** shows **Waiting for range**, **Waiting for space**, **Waiting for bots**, **Waiting for transfer slot**, **Loading** or **Complete**. The ship stays put unless the player gives it a flight command. A stopped ship needs a reachable airlock, a crew and compatible storage. Spare room can take part of an order. The remainder stays at the depot.
* **Stop pickup** leaves open bids in place and releases uncollected units. **Cancel unfilled** cancels only the remaining order. When a pickup stops or changes ship, bots already carrying goods finish their loads. A lost destination leaves remaining units at their intended depot, including freight yet to arrive. Choose a new ship in My orders.
* **Collect purchases** starts unchecked. Choose a ship and check individual landed deliveries in priority order. Each row uses the remaining stack space. The host rechecks every order, fill, trip, station, quantity and slot together. A stale selection fails as a whole. A manual pickup by resource uses free receipts in order. Sale holds, construction reservations, other pickups and unlanded freight are unavailable.
* While waiting for A, landed units are protected from B's automatic supply jobs. A transfer takes over that same claim. Once aboard, stock follows normal sharing and production rules. To keep onboard stock on A, turn off sharing on A.

### Two-ship regression

A has space for four and buys ten wire at 100 cents each. With A's onboard stock private, B's fabricator can fetch only the two unrelated free units toward its six-unit shortage. Selecting B and reconnecting leaves six assigned to A. Unloading one stack of iron lets A collect the remaining six for the original 1,000 cents. If pickup is stopped instead, B gets the missing four and two remain free. If aboard sharing is enabled, B may fetch four from A's hold, allowing A to load four more. The two still waiting belong to A.

## Reproduction

Run one process at a time from the repository root, with the existing dependencies and Playwright browsers.

```sh
GOMAXPROCS=1 node_modules/.bin/tsc --noEmit --singleThreaded
GOMAXPROCS=1 npm test -- --maxWorkers=1 --testTimeout=90000 \
  tests/belt-foundry/{buy-and-load,procurement,material-logistics,changeover,stacks,build-completion,delivery,liquidation,alerts,stations,market,capacity,crew,core,refit,tally,authority,wire,storage,storage-rooms,older-save,freight,airlocks}.test.ts \
  tests/belt-foundry/colony/{storage,foundation,goods-lift,goods-bins,economy-crew,economy-deals,economy-saves,economy-makers,people-rooms}.test.ts \
  tests/belt-foundry-ui{,-stations,-expedition,-goods}.test.ts tests/belt-foundry-controls.test.ts
GOMAXPROCS=1 node --import tsx scripts/e2e-belt-foundry-loading.ts
GOMAXPROCS=1 node --import tsx scripts/e2e-belt-foundry-loading-guest.ts --engines=chromium,webkit
GOMAXPROCS=1 node_modules/.bin/tsx scripts/e2e-belt-foundry-delivery.ts
GOMAXPROCS=1 node_modules/.bin/tsx scripts/e2e-belt-foundry-delivery.ts --webkit
GOMAXPROCS=1 node_modules/.bin/tsx scripts/e2e-belt-foundry-delivery-guest.ts
GOMAXPROCS=1 PANEL=transfer node_modules/.bin/tsx scripts/e2e-belt-foundry-panels.ts
```

For the Buy & load baseline, copy just `scripts/e2e-belt-foundry-loading.ts` into an isolated checkout of signed 0.22.6 and run it with `--before`. The loading guest test uses a Chromium host and WebKit guest to switch ships and reopen the match during the two-ship scenario.

The earlier delivery guest test opens separate local browser sessions in the lobby. The guest starts beside the first depot with 1,935 units at the other. It leaves the guest page mid-delivery, uses the saved match picker, checks a single open order for 60 units against the host, and cancels it. The guest leaves the replacement draft unsent and allocates the last five spaces to four wire and one polymer while the host player retains all 2,000 spaces. A new market sale produces one private alert. The guest opens it, rejoins again and checks the history and read state. The authority tests also restore a host checkpoint with cargo in flight and replay the same envelope before and after settlement.
