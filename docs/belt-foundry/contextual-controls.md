# Belt Foundry touch controls

## Inventory at signed 0.22.57

The comparison starts at `a28bd18eedf63aa43553e02b282713faf8bb03db`, tree `a2d5dd84b4d1ec05a0e20310f26d152d86bf0658`. I checked the mobile captures in [screenshots/mobile](screenshots/mobile) and the [market and transfer measurements](market-transfer-ux.md). I could not find a separate .24 audit report in this repository. The measurements here use fresh .57 matches.

For each surface I checked whether a control earns a tap, whether a symbol alone is recognizable, whether related regions can share an outline, and whether the panel can move into the player's current task. These are the priorities in integration order.

| Priority | Surface on .57 | Decision |
|---|---|---|
| 1 | Flight, ship strip, ship list, rename, systems, orders, crew, contacts, map tools | Put flight orders and stop on Move. Give Stop a square. Join Cargo and auto collect to Transfer. Keep Build in place while plans are pending. Put Rename with the fleet. Keep detailed crew, route and target selection on demand. Use the eye for persistent coverage and preview relevant ranges during targeting or selection. |
| 1 | Stores, inspection, rocks, wrecks, neutral ships, depots, colonies and alerts | Tap owned goods directly. Retain map targeting, rescue, claims, attack and alert links. The asteroid action strip belongs to the mining branch. |
| 2 | Cargo, jettison, storage filters, depot account, transfers, bulk unload, pickups, passengers, colony offers and manifest | Show goods, ships and reachable endpoints directly. Keep explicit amounts, range checks, commitments and destructive confirmations. |
| 2 | Inventory, rates, market list, depth, charts, tickets, sales and orders | Use direct order types and destinations. Retain live prices, limits, review steps, pending transactions and replacement rules. |
| 3 | Builder, part tree, capacity, blueprints, examples, part info, bill, checkout and construction | Group related edit operations and make the missing amount the path to acquisition. Keep destructive tools away from placement. Keep launch, checkout and site bills distinct. |
| 4 | Automation, modules, recipe selection, production, stock limits, shortage routes and machine inspection | One active list with pause, resume and cancel. Create jobs at their source. Preserve priority, quantity, limits, forecast, opt-out and recovery. Omit finished one-shots. Construction scheduling belongs to the shared backend. |
| 5 | Home, help, setup, lobby, saves, reconnect, pause, menu, debug, alerts, guide and both lessons | Keep multiplayer, device recovery and recording controls. Cut duplicate navigation and reduce the amount of map hidden by instruction. |
| 5 | Results, report pages, hull, prices, start map, final map and extension | Keep review detail on demand and make the map and exit stable. Preserve host-only actions. |

### Button and field inventory

The table groups the literal action families at their render sites. A family includes its repeated rows, directional variants, role checks and selected or disabled states. Dynamic inputs also include solo, host, guest, pair, rejoin, workshop, map gestures, fleet tabs, category folders, ship editing, order review and confirmation, history navigation, passenger actions and report tabs. The shared stepper, tabs, keyboard, dialog and sheet controls are listed once.

| Source in ui | Action families on .57 |
|---|---|
| ask | no, yes |
| attack | dangerMap |
| automation | automation, autoProduct, autoTarget, autoQty, autoOre, autoRegion, autoMineTo, autoGood, autoFrom, autoTo, autoReserve, autoMin, autoType, auto, autoGoal-, autoRoom, leaveMarket |
| awareness | resume, pause |
| bridge | digit, depots, exchange, stop, queue, result, resume, pause, race, alerts, draw, concede, debug, save, exit, notice, depot, market, expandDepot, choose, rename, newShip, newStation, nameShip, setFilter, paths, coverage, construction, module, build, cancelRefit, jettison, transfer, discardKind, discard, cargo, releaseCargo, pop, move, mine, approach, attack, ships, switchShip, menu, hold, resources, draftBack, relief, cancel, confirm, collapse, systems, takeAim, collect, route, center, fit, leaveMarket, floor, in, out |
| capacity | capacity |
| continuation | rejoin |
| controls | stance, aim, checkWarp, nearby, sendTransfer, cancelTransfer, peer, direction, bulk, cargoItem, amount, maximum, approach |
| debug | upload, keep, erase, export, share, delete, close, record, select, cancelUpload |
| editor | fitGrid, outGrid, inGrid, cancelCorridors, applyCorridors, use, capacity, resetPlan, fold, paths, connect, coverage, materials, designs, stop, leaveGrid, apply, scrapShip, undo, redo, erase, pan, select, partInfo, rotate, clearGroup, clearTool, place |
| exchange | pickup, cancelOrder, replaceOrder, fetch, level, resource, quantity, buyTo, saleShip, side, kind, sellCargo, market, submit, showCargo, portfolio, good, list |
| guide | race, reviewFare, close |
| lesson | hold, pause, save, exit |
| offers | offer |
| passengers | passengers, person, module, rescue, transfer |
| transfer | transferQty, transferMax, transferShip, transferWith, approach, protect, sendTransfer, direction, bulk, transferGood, cancelBoard, selectAboard, recall, traveller, manifest |
| final-ship | shipBack, shipOut, shipFit, shipIn |
| fleet-attention | checkWork |
| freight | resource |
| goods | resource, craft, site, depot, list, exchange |
| hold | resume, hide |
| home | debug, help, practice, colonyPractice, lesson |
| inspection | resource, automation, recipe, fabAuto, limit, unlimited, all, none, allow, power, filter, first, priority, construction, bots, rates, module |
| launcher | pirates, difficulty, back, slot, renameSlot, deleteSlot, mode, minutes, rivals, colonyPractice, start, ready |
| lesson | lessonTour, nextLesson, lessonMine, lessonTarget, lessonFly, skip |
| liquidation | trade, resource, resourcesFilter |
| materials | partsQueue, shareMaterials |
| number-pad | digit, dismissDigits, acceptDigits |
| order-feedback | showOrders, dismissTrade |
| outcome | inspectHull, inspectPrice, extend, seeMap, exit, page, startingMap |
| parts | partsScope |
| picker | pick, unpick |
| price-detail | priceBack |
| procurement | buyMissing, pickupParts, close, confirmParts |
| purchases | routePurchase-, stopPickup, collectTo, pickLot, parcel-, clearPaid, collectPaid |
| release-notes | dismissNotes |
| repeat-route | autoGood, autoFrom, autoTo |
| repeat-transfer | repeatHaul, repeatRoute |
| shelf | example, keepDesign, eraseDesign, openDesign, copyDesign, dropDesign, saveDesign, saveNew |
| ship-production | rateShip, rateRoom, automation, work, craft, produce |
| ship-sale | includeCargo, keep-, sellHold, cargoDepot, allGoods, market |
| shortages | needStock, needMake, needMine, needBuy |
| starting-map | filter, prevSite, nextSite, startMapBack, showColony, startMapOut, startMapFit, startMapIn |
| stores | stores, resources |
| throughput | rateRoom, rateShip |
| tree | part, partInfo |
| unload | leaveMarket, destination, load, load-, clearLoads, sendLoads |
| widgets | digits, dec, inc, close |
| workshop | home, newDesign |
| wreck | stop, rescue, callBack, claim |

## Touch measurements

Fresh solo matches with seed 7, zero rivals and touch input. Each flow starts on the live map. Counts exclude scrolling, waits and closing the finished action. The order measurement stops on a limit ticket and does not spend funds. Playwright emulated WebKit at 844 × 390 with 47 px side insets and a 21 px home indicator, WebKit at 568 × 320, and Chromium at 740 × 360 with 24 px side insets and a 21 px bottom inset.

| Task | .57 | HUD | Direct choices |
|---|---:|---:|---:|
| Open Steel detail, both modes | 2 | 1 | 1 |
| Open a wire limit buy, both modes | 4 | 4 | 3 |
| Choose wire in Colony transfer | 3 | 3 | 2 |
| Pause and return | 2 | 2 | — |
| Reopen a solo slot and resume | 3 | 3 | — |

On .57 the Warp orders strip overflowed by 14 px at 568 × 320 and clipped the route control. The upper end of the menu also duplicated Pause, the victory guide and Alerts. The smaller layout now keeps the bell and uses a square for ship stop and two bars for match pause.


Run `scripts/e2e-belt-foundry-contextual.ts` with `--flight` for ship controls, or `--trade` for inventory, order review, colony prices and transfers. The direct choices column uses the same six browser sessions as the baseline. A dash marks a flow outside this check. The comparison ends before submitting a limit order. The follow-up check changes delivery to the depot and opens review. In Warp the test sends Wire to Courier and checks the transfer receipt.

Direct choices replace the shared popup across trading, transfers, recipes, production, freight, pickups and jettison. Groups with over ten choices offer a local name search. Selecting a ship or changing the order type still requires the original explicit action to send cargo or place an order.

## Builder and acquisition

On the local direct-choice parent `697748ef`, the Miner example at 568 × 320 needed two taps to review the placement core. Core parts opened the bill, then Review core purchase opened the quote. The attached cart reaches the same quote in **one tap**. Closing without paying returns to the draft in **one tap instead of two**. Both Warp and Colony had the same counts. The price shown is a maximum. Confirmation stays separate.

Use `scripts/e2e-belt-foundry-contextual.ts --builder` with the local browser dependencies. The test opens the builder in both modes, checks selection and the Miner quote, changes bills and verifies that review spends nothing. At 568 × 320 it also changes depots and confirms a purchase. The narrow fixture checked rotation, cancelling placement, and a receipt for 26/26 units with no further buy action. The quote uses the existing order and freight accounting. The shortcut appears only when there is a shortfall after those deductions.

## Active jobs

The comparison uses the direct-choice parent `697748ef` at 568 × 320 in both modes. Each count starts on the map with two jobs. Run `scripts/e2e-belt-foundry-contextual.ts --jobs` to exercise the same actions on all three landscape sizes.

| Action | Before | Active jobs |
|---|---:|---:|
| Pause the second job | 3 | 2 |
| Remove the second job, including confirmation | 4 | 3 |

Each row groups details, pause or resume, and cancel. Details retain the editable goal, priorities, materials and timing. The test declines one removal, reopens the saved game with that job paused and then confirms removal. The other job stays in place.

The summary uses the owner's current view. Finished one-time Make jobs disappear. Stocked Maintain jobs, paused jobs and blocked routes remain actionable. A production order linked to an automation job has just one row. Unlinked production orders use the existing production controls. The host still counts its stored rows for admission and moves priority one slot at a time. The client waits for confirmation at each step when moving across hidden rows. No schedule, history or save format changes are required.

## Transfer to recurring freight

At local parent `e405e0bb`, turning an unfinished transfer into a recurring job meant rebuilding the route on a different ship. The attached **Freight** region opens the existing Automation review. The route symbol and short label distinguish a repeating job from a one-time Send or Receive. No new panel or list is needed. A ship can be outside bot range and still be a valid freight endpoint.

| From a prepared transfer of 5 Wire from Prospector to Depot 2 | Before | With Freight |
|---|---:|---:|
| Review the route with Courier, keeping 9 Wire and requiring a minimum of 5 | 13 | 1 |
| Include the explicit Queue job tap | 14 | 2 |

The previous path took three taps to reach Courier's Automation screen, three for the good and endpoints, one to open limits and six on the quantity fields and keypad. The comparison excludes the initial transfer setup, scrolling, waiting and the extra Back test. Run `scripts/e2e-belt-foundry-contextual.ts --freight-draft` on the candidate. Use the same script with `--baseline` on the parent. Both modes use seed 7, zero rivals and the three phone sizes above.

The selected amount becomes the minimum shipment. The other free units stay in reserve. Future trips may carry more. The review names a separate carrier and favors one with enough room, then the starter Courier. If all eligible carriers need space, the existing waiting-job review applies. Back preserves the transfer. The tests also cover pausing, reopening a solo save at 568 × 320 and cancelling the job. One-time delivery receipts still use Repeat. In Colony the latest receipt sits below the send and receive choices so the flight button cannot cover it.

## Bulk transfer

The remaining repeated action in Bulk was checking each type of cargo, even when the whole shipment fit. The existing ship heading now selects the available cargo in one tap. Its checkbox shows partial selections. **Add remaining** keeps edited quantities. **Deselect cargo** affects that ship alone. Colony food and water have separate checks. The final Transfer button stays in place.

| From the map with two ships at Depot 1 | Freight parent `0e141f05` | Ship selection |
|---|---:|---:|
| Select the starter ship's four goods, 100 units | 6 | 3 |
| Select both ships' twelve cargo rows and send 149 units | 15 | 5 |

Both paths begin with Transfer and Bulk. The second path ends with the same two manifests of 100 and 49 units. The counts exclude loading the saved fixture, scrolling, waiting and the separate cancellation check. The heading stays informational for a single good, an out-of-range ship or a load that needs individual choices to fit. Reserved amounts stay aboard.

Run `node --import tsx scripts/e2e-belt-foundry-bulk.ts` with `BELT_SHOTS` set for pictures. Use the same fixture with `--baseline` against the parent. The seed 7 save starts with two ships beside Depot 1 in Warp and Colony. The three landscape sizes above exercise touch input, safe areas, 44 px targets, the disabled initial action, exact draft quantities and the two confirmed loads. At 568 × 320 the test also rotates with an edited quantity, clears each ship independently, switches depots and backs out before measuring.

## Collecting purchases in My orders

On signed 0.22.75 (`36da1702`), collecting several paid receipts meant scrolling below their order cards, expanding Collect purchases and checking each receipt. The Purchases row now comes first. Its main region opens the receipt list. The attached **Select all** region opens the same list with the local purchases checked. **Collect** still sends the request, with the receiving ship beside it. **Clear** only changes the draft.

| Task at Depot 1 | .75 | With the grouped selection |
|---|---:|---:|
| Select eight receipts from My orders | 9 | 1 |
| Collect them from My orders, including confirmation | 10 | 2 |
| Collect them from the map, including Resources, Market and My orders | 13 | 5 |

The shortcut requires two to eight unassigned receipts at the chosen ship's depot and room for every selected unit. If some goods are assigned or at other depots, the button names the local quantity. Individual selection keeps the player's priority order and edited amounts. A change in a selected receipt's assignment blocks submission until reviewed. A ship change clears the draft. The existing automatic pickup and ordinary depot transfer paths remain available.

Run `node --import tsx scripts/e2e-belt-foundry-collection.ts` with `BELT_SHOTS` set for captures. Use the same fixture with `--baseline` on the parent. A saved seed 7 match starts with two purchases each of Wire, Steel, Polymer and Wafer. All eight receipts deliver three units each. Both modes use the three landscape sizes above. Counts exclude setup, scrolling, waiting and the separate manual edit, rotation and cancellation checks at 568 × 320.
