# Belt Foundry frontend handoff

**For Fenix and Mercury** · The private `belt-foundry/frontend` branch is ready for integration review. Adaptive AI and final integration are pending. No package changes, main updates or deployment.

| Milestone | Commit |
|---|---|
| Original worktree base | `dd1895099455143ffd2bf21c536d41d57e5e5f7d` |
| Preserved frontend parent | `62178553e8d4792b00a002e13a63bb126c846c0a` |
| Mercury dependency, unchanged | `dd5612fef3eced1672769d1cc6aa0d0cff659c95` |
| Merge with the frontend as first parent | `910ab09a1006e0065a4b0fad33bd3b9165f785e2` |
| Launcher, shared pause and pending orders | `32f475b6526d3770d79086fd052deda05b64499c` |
| Tested UI and two-browser checks | `5793c86cc38cbf30880f2528bb0bbb627b408458` |
| Mobile editor and tests | `d00f6a7c2e1b2982f7a0fee93eb85151ed95bf33` |
| Bots and rival corporations | `2250c24c14fe08a7cb710581fe90798a9d112248` |

## Mobile editor checkpoint

**Any drawing can leave Build.** Review explains why an incomplete layout cannot be queued. Submission checks the shared buildable and operational flags, plus the port and footprint for a new hull. A station needs no thruster. The host decides final acceptance, including obstructions and port availability. Affordability never gates exit or queueing.

Each browser keeps drawings per match, seat and parent hull with module cells, rotations, preview, name, port and new-hull mode. Undo history is session-only. Optional named blueprints can be incomplete. Successful construction retires the submitted drawing. Queued and installed modules come from the host save.

**Needed** is the total for the drawing. **Owned** counts free hold and depot stock, linked holds and identifiable inbound transfers once. **Available** counts only verified stock on the hull and at an in-range depot. The filtered view limits job visibility and cannot prove every linked path. Linked and inbound stock therefore stays out of Available. **Missing** is max(0, Needed − Owned). Open bids reduce suggested orders separately.

Review missing parts shows five-level sell depth. Select lines and explicitly confirm the maximum spend. Separate existing market orders cap quantity, unit price and budget. The review shows each fill. Closing stops unsent lines. Sent orders retain normal host retry semantics. Purchasing never queues construction.

### Production checks from the library

Chromium and WebKit passed both seed 7 matches.

| Case | Observed result |
|---|---|
| Invalid layouts | An unnamed rotated airlock survived navigation, Save & exit and reload. The optional blueprint reloaded exactly. A detached 90° capacitor survived Map, Exchange and forced reload after a match save. Tapping disabled submission left 350 credits and zero queued modules. Removing only the loose part enabled the three-module refit. |
| Unaffordable Prospector | All 16 module positions and turns and the top port survived exit and reload with 350 credits. Separate drawings survived switches between two hulls and two matches. |
| Remote purchase | 8 of 13 steel filled for 104 credits. Needed / Available / Owned / Missing changed from 32 / 19 / 19 / 13 to 32 / 19 / 27 / 5. Geometry stayed intact. |
| Refit and delivery | Cancelled review, visited Map and Exchange and bought one wire. The unnamed rotated refit reopened unchanged. Wire changed from 2 / 1 / 1 / 1 to 2 / 2 / 2 / 0. Review offered only batteries. The two orders cost 6.5 and 73 credits. Three queued modules survived reload. Bots fetched directly from the depot. Installation consumed 3 steel, 4 batteries and 2 wire. Cash stayed at 270.5 with exactly two orders. |

The production build and 16 focused tests passed, including seat isolation, a stationary hull and a stale quote. The final wording and gesture check covered 34 screens at 844×390 and rotated portrait across both engines. All 604 measured control rectangles were at least 44 CSS px on each axis. The five headings and pinned actions passed at 568×320 and 320×568. Six of eight baseline landscape runs needed scrolling for rank 9 and transfer confirmation. Both actions were visible on the focused recheck. Bots → Energy → 9 took three taps. Move → drag took two actions. The route check queued a tap and a drag, undid one stop and cleared the route. Chromium also exercised pinch zoom while armed.

Earlier in this mobile pass, the production Chromium host and WebKit guest paired over WebRTC. The guest queued a fill in two taps, cancelled outside reach, kept all three iron and 330 credits, queued again, resumed and received all three units. The host kept 350 credits. Setup and recovery checks used 568×320, 844×390, 852×393, 932×430 and portrait. Chromium emulated safe areas. WebKit used CSS inset substitutions. Physical phones, native keyboards, ship Wi-Fi and adaptive AI remain unverified. The broader regression results below predate this checkpoint.

```sh
npm run build
npm test -- tests/belt-foundry-designs.test.ts tests/belt-foundry-ui.test.ts
node_modules/.bin/tsx scripts/e2e-belt-foundry-drafts.ts
node_modules/.bin/tsx scripts/e2e-belt-foundry-mobile.ts --gestures
node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts --production --webkit --mobile
```

| Evidence | Captures |
|---|---|
| Reload | [Before](screenshots/mobile/before-reopened.png) · [After](screenshots/mobile/chromium-reopened.png) · [WebKit](screenshots/mobile/webkit-reopened.png) |
| Editor | [Detached](screenshots/mobile/webkit-detached.png) · [568×320](screenshots/mobile/webkit-tiny.png) · [Portrait](screenshots/mobile/webkit-portrait.png) |
| Purchases | [Partial](screenshots/mobile/webkit-partial.png) · [Remote](screenshots/mobile/webkit-remote.png) · [Wire](screenshots/mobile/webkit-updated.png) |
| Construction | [Queued](screenshots/mobile/webkit-queued.png) · [Installed](screenshots/mobile/webkit-installed.png) · [Orders](screenshots/mobile/webkit-orders.png) |
| Priority | [Before](screenshots/mobile/before-job.png) · [After](screenshots/mobile/webkit-844-job.png) · [Paths](screenshots/mobile/webkit-844-paths.png) · [Energy](screenshots/mobile/webkit-844-reactor.png) |
| Transfer | [Before](screenshots/mobile/before-transfer.png) · [After](screenshots/mobile/webkit-844-transfer.png) · [Book](screenshots/mobile/webkit-844-book.png) · [Rejoin](screenshots/mobile/webkit-568-reconnect.png) |
| Map | [Before](screenshots/mobile/before-map.png) · [After](screenshots/mobile/webkit-844-map.png) · [Heading](screenshots/mobile/webkit-844-heading.png) |

## Play

Open the Belt Foundry tile or `?game=belt-foundry`. Solo game creates a real session. Resume opens the local save list. On seed 7, choose Iron with the pickaxe, mine a partial load, approach the exchange station, unload from Cargo, then sell from the depot. Try a corridor refit from Build. The first delivery checklist watches the seat view and confirmed fills, tracks play time and interruptions locally and can be dismissed. It awards nothing.

Flight school is separate. It uses a fixed sample view with saved local plans. Host demo and Join demo pair through the offline Wi-Fi dialog and exchange only six completion bits on a distinct game ID. Neither peer gets the other person's route or inventory.

**Live Wi-Fi match.** Choose Host and Join on the title screens. Pair on the same local network, ready both phones, then start from the host. The host keeps the match. The guest saves the seat and unconfirmed orders. Choose Resume on both title screens, select the matching slots and pair again. A restored or manually paused match needs both players to resume. An interruption can recover automatically after the countdown. Reconnect phone becomes available if recovery stalls.

**Pending** · Industrial rivals are idle on this revision. Combat commands are unavailable. Keep those disclosures until Opus and Mercury publish the relevant capabilities. Final lobby integration remains with Fenix.

## Integration boundary

- The route and listing changes are two hunks in `src/library/index.ts` and scoped layout rules in `src/library/library.css`. Fenix, preserve your pending lobby mount, teardown and styles when combining these changes. The game exports `mountBelt(root, name)` and returns a disposer. No files were copied from the shared checkout.
- `ui/pair.ts` resolves the lobby's `pairGame` when present and otherwise uses the base commit's `pairWifi`. It is only used for the paired lesson. A real match delegates pairing to `BeltSession.pair()`. The launcher owns the underlying lobby connection.
- `ui/launcher.ts` lazy-loads the session. `ui/match.ts` sends shared commands and shows receipts. `ui/presentation.ts` projects the filtered view. Session poses and worker segments drive movement. On-deck samples already include the half-cell offset in world units. The UI never imports the authoritative core.
- The host's shortage field already accounts for stock on the hull. Materials shows stock on linked hulls, inbound work and free depot stock. Purchases open an order ticket for review. Robots and physical access still determine delivery.
- `ui/fixture.ts` holds the practice view. Only the dedicated command-spy test substitutes `tests/belt-foundry-ui-session.ts` for the network entry. The live two-browser tests use the real host and guest.
- [The interface guide](frontend/DESIGN.md) records the game-specific typography, palette and controls. Original title, star field and ore sprites are in `src/games/belt-foundry/art` with prompt sidecars. Modules, icons, charts, overlays and waypoints are drawn in code.

## Two-browser verification on Mercury dd5612f

The live test launches **two separate Chromium processes** at 844×390 and 568×320. It taps the public library tile, uses Host and Join, exchanges real pairing codes in the shared Wi-Fi dialogs, and starts after both players are ready. A test-only observer reads the seat views, incoming view patches, receipts and saved command records. On the host it reads the published `Authority.version` string from `HostSession.shown`. It never reads the simulation state. No session substitution, sample map, generated orders or clock acceleration.

### Remote purchase and delivery

Use seed 7 with zero industrial rivals. Wait for the makers to quote iron. Review three units with a 7 credit cap and confirm once. Review itself sends no command. The best five asks start at 6.50 × 1, 6.75 × 2, 7 × 1, 7.25 × 2 and 7.50 × 1. An earlier order before quotes arrived correctly filled zero.

| Guest state | Credits | Depot iron | Carried by bots | Iron aboard | Hold | Public volume |
|---|---:|---:|---:|---:|---:|---:|
| Start, 130 cells from depot | 350 | 0 | 0 | 0 | 37/64 | 0 |
| Filled, outside transfer range | 330 | 3 | 0 | 0 | 37/64 | 3 |
| Pickup waiting for reach | 330 | 3 | 0 | 0 | 37/64 | 3 |
| Bots returning in range | 330 | 0 | 3 | 0 | 37/64 | 3 |
| Delivered, 21 cells from depot | 330 | 0 | 0 | 3 | 40/64 | 3 |

- In the recorded run, guest sequence 1 (`ef7e6033-8520-45e9-b295-44c5f41d7f8b`) received `ok` at tick 44, with 3 filled, 0 open and 2,000 cents spent. The saved envelope and receipt matched journal entry 5. Host revision `44.5` means tick 44 and entry 5. Guest update 19 → 20 showed the single debit, delivery to the depot, and new best ask of 7.00. The receipt arrived at update 20. Wall-clock timing can change tick and entry numbers.
- Pickup reported `waitingForReach` for at least 12 ticks. Approach used the ship's real route and airlocks. The hold had 27 free spaces. Across 159 transmitted guest views the original lot was conserved at every update. Its three units were all aboard by tick 358, with 24 spaces left and no outstanding transfer.
- The host saw the changed public book, with 350 credits, original hold contents, empty depot and no private orders or fills of its own. The guest received no seed or host checkpoint. Once both ships were visible, both projections exposed only public rival hull, module and corporation fields.

### Reopen and retry

1. Save and exit both seats. Close both pages, open the library in the same two independent profiles and select each saved match. Pair again. The restored match waits for both players.
2. While paused, the test sends the unchanged sequence 1 envelope on the new WebRTC connection. A new tap would create a different order. The original ID, hash, receipt, tick and amounts matched exactly. Host revision `364.39`, saved journal and last guest sequence 3 stayed fixed. The new guest connection started and stayed at revision 1. Both views were unchanged.
3. In a separate failure test, withhold the host's outbound receipt for another one-unit iron purchase after commit. Close the guest page without using Save & exit. The guest had stored the pending sequence 4 envelope (`19e63765-d595-46ac-94bf-a05f75ce2cab`, original receipt tick 540). On reopening, the production session automatically sent that exact envelope, received its original receipt and cleared the saved pending list. The host journal stayed at entry 59. Guest cash remained 323 credits, with 3 iron aboard, 1 at the depot and total market volume 4.

**Production offline check.** A second run uses Chromium and WebKit with the built PWA. It shuts down the preview server after both service workers cache the app. With local WebRTC available, the players pair, buy and queue pickup, save while out of range, close both pages, reopen from cache, pair again and finish delivery. This run uses only the visible UI. It does not load the observer. The guest rotates to 390×844 and verifies the delivered hold.

### Mercury follow-up

With `--versions-only`, vary only the contract number in the guest hello, then repeat with only the catalog digest changed. Both attempts blocked readiness and start, sent no match views and created no save. The [guest saw the update instructions](screenshots/wifi-catalog-guest.png). The [host saw a generic disconnect](screenshots/wifi-catalog-host.png) in both attempts. The backend handoff expects both players to be told to update. In `net/host.ts`, `admit` returns the version error. In `net/remote.ts`, `welcome` sends it to the guest. The host link only reported “The other phone left the table. Pair again when it returns.” The UI displays the supplied reason. Mercury owns the host-side diagnosis.

## Reproduce verification

Run these in the isolated worktree. No added dependencies are required.

```sh
node_modules/.bin/tsc --noEmit
npm test
npm run build
node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts
node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts --production --webkit
node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts --versions-only
npm run preview -- --host 127.0.0.1 --port 4249 --strictPort
```

The Wi-Fi script starts its own loopback server. The versions-only command repeats just the two negative cases. Set `BELT_SHOTS` to a directory for PNG captures. With preview running, use a second terminal for the checks below.

```sh
node_modules/.bin/tsx scripts/e2e-belt-foundry.ts
node_modules/.bin/tsx scripts/e2e-belt-foundry.ts --matches
node_modules/.bin/tsx scripts/e2e-belt-foundry-live.ts
node_modules/.bin/tsx scripts/e2e-belt-foundry-contract.ts
node_modules/.bin/tsx scripts/e2e-library.ts http://127.0.0.1:4249/
```

**Results before the mobile editor checkpoint.** TypeScript, the production build and 275 tests in 33 files passed. Both live Wi-Fi runs passed with the host mismatch message caveat above. The production runs start at the library. They check Chromium 568×320, 844×390, 390×844 and 1440×850, plus WebKit 667×375 and 360×740. Assertions include viewport overflow, minimum 44px controls, pan versus orders, oriented route ghosts, builder history, stock and priorities, keypad, receipts and recovery. The separate Flight school exercise pairs independent Chromium profiles and tests away/back. The existing Four Fathoms regression paired Chromium and WebKit through a win and rematch offline.

In the preceding solo milestone, the seed 7 browser test delivered one unit, sold it for 5.5 credits, installed a corridor, reloaded offline and verified the fill and completed guidance at 355.5 credits. The layout suite also tested the upper and lower airlock, queued a second Prospector, opened its outstanding materials and simulated a background/foreground transition. The contract spy checked 13 typed intents including a two-hull formation, cancellation, stock limits and an insufficient-funds refusal.

Physical iPhone, shipboard or separate-device Wi-Fi, sustained device performance, full-length competitive victory and the unpublished Fenix lobby remain unverified. WebKit emulation and synthetic background events have narrower coverage.

## Screenshots

| Live two-seat match | Captures |
|---|---|
| Pair and buy | [Title](screenshots/title.png) · [Ready lobby](screenshots/wifi-lobby.png) · [Guest review](screenshots/wifi-review.png) |
| Physical delivery | [Waiting](screenshots/wifi-waiting.png) · [Arrival](screenshots/wifi-arrived.png) · [Hold](screenshots/wifi-hold.png) · [WebKit portrait, offline](screenshots/wifi-portrait.png) |
| Sight and recovery | [Both ships](screenshots/wifi-contact.png) · [Pending order](screenshots/wifi-pending.png) · [Host disconnect](screenshots/wifi-disconnected.png) · [Restored](screenshots/wifi-restored.png) |
| Mismatched catalog | [Host](screenshots/wifi-catalog-host.png) · [Guest](screenshots/wifi-catalog-guest.png) |

| Real solo match | Captures |
|---|---|
| Entry and map | [Title](screenshots/title.png) · [568×320](screenshots/live-568-map.png) · [844×390](screenshots/live-844-map.png) · [WebKit 667×375](screenshots/live-667-map.png) |
| Other sizes | [WebKit 360×740](screenshots/live-360-map.png) · [390×844](screenshots/live-390-map.png) · [Desktop](screenshots/live-1440-map.png) |
| Ship construction | [Deck](screenshots/live-844-deck.png) · [Paired layout](screenshots/live-844-alongside.png) · [Outstanding parts](screenshots/live-844-new-ship.png) |
| Operations | [Jobs](screenshots/live-390-jobs.png) · [Depot](screenshots/depot.png) · [Transfer](screenshots/live-390-transfer.png) · [Race](screenshots/live-390-race.png) |
| Exchange and recovery | [Book](screenshots/book.png) · [Sale](screenshots/sale.png) · [First delivery](screenshots/first-delivery.png) · [Restored](screenshots/restored.png) · [Ledger](screenshots/settled.png) |

Flight school captures show the [heading ghost](screenshots/school-waypoints.png), [depth](screenshots/school-exchange.png), [keypad](screenshots/school-keypad.png) and [review](screenshots/school-ticket.png) with fixed sample data.
