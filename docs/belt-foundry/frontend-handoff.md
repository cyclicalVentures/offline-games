# Belt Foundry frontend handoff

## Signed local candidate 0.9.3 (2026-12-25 18:44 UTC)

This ship art and typography update is ready for review on `belt-foundry/overhaul-frontend`.
The signed assets remain local. Public deployment needs separate approval. The 0.9.2
snapshot and ZIP below are unchanged.

| Record | Revision or SHA-256 |
|---|---|
| Integrated 0.9.2 source | `5ab4eb08b881f6aee266dc9e6bf0c2a1d65f55ab` |
| Art, type and regression checks | `0e24be8a975a30b88d4c439271753db3fa96abb9` |
| Selection above exterior trim | `7f2736566aada487e4a4262cd2e75469cad17df4` |
| Signed source and release lock | `a69cba52d3d76e8d68329ce5d6ef031f39f240af` |
| Detached local assets | `f1f48c7386a0e028c1f30d11d1c3dea2bbccdd51` |
| Signed manifest, 6,856 bytes | `da0172c4354f81ace542a4ccde2775005d94c9745789caa89acd27eac73d09f1` |
| Release lock file-set digest | `6d9b2b3ec8320d9096e77a5db7c83a48b769677a39c14fe955377df6c8464d09` |
| Local ZIP, 3,079,562 bytes | `6edd2029d334b3d44c15aef806c6c4c07f9cea1751dcfdb7111db43e6c240698` |

Build `0.9.3-b20261225.1844` was signed at `2026-12-25T18:44:50.499Z`.
A clean checkout from the signed source archive, with an empty home, offline
locked dependencies and no signing key, reproduced all 73 files exactly.
The files total 4,022,502 bytes. The ZIP adds the empty `.nojekyll`.

### Visual scope

* The 20 module illustrations use original canvas paths. The hull follows exterior
  edges, fitted wedges, disconnected pieces and internal wells. Shared room geometry
  supplies open corridors, mint door jambs and gold service hatches.
* The selected ship can reuse a static deck image bounded to two million pixels.
  Damage, focus and aimed weapons bypass it. The simulation still supplies bots,
  cargo, energy, work progress, blockers and thrust. The physics, economic rules,
  saved game format and hit tests are unchanged.
* Saira supplies squared, variable-weight labels. IBM Plex Mono supplies counts,
  credit totals and blueprint dimensions. Both Latin fonts and their [licenses](../../src/games/belt-foundry/art/type/README.md)
  ship offline. Other names and symbols can use system fallback glyphs.
* Independent visual review led to a separate aisle-side count rail, quieter floor
  grates, clearer bots at low zoom, visible transfer arrows and a selection outline
  above the trim. The short landscape title fits Resume at 568 × 320.
* The matched player sequence in `scripts/e2e-belt-foundry-cutaway.ts` uses the library,
  a real solo match with seed 7, the same camera taps and 2× raster on each build.
  Use `--production` with `BELT_DIST` and `BELT_SHOTS`. Add `--fonts` for 0.9.3 to
  check both loaded families, both offline licenses and the extra inset views.
  The local comparison gallery has 22 pairs, including the independently built
  Courier and practice mining. Separate live runs can differ in timing and bot positions.

### Release checks

* The clean signed source passed 373 tests across 57 files, including 186 Belt
  Foundry tests. The complete run took 173.03 seconds. TypeScript and the production
  build passed. All 196 installed mobile layout checks passed in Chromium and WebKit
  across seven viewport and inset combinations, including 956 × 440 with a 62 px
  cutout on either side, 568 × 320 and portrait. WebKit tests override only inset
  values because rewriting whole style declarations dropped the font shorthand.
* Both installed engines completed practice through steel, then opened a fresh race
  with the competitive inventory and clock. Skipping practice also worked. Both
  resumed after a cold reopen. WebKit bought the shortages for the Courier, hauled
  the supplies, built it, checked ten bots, transferred two wafers and moved just
  that ship. Both development browsers also restored a rotated draft, preserved
  a moved module and exercised immediate and pending construction.
* In the 0.9.2 update, Chromium alone received the signed web build. With both
  origins closed, WebKit installed via the paired WebRTC connection. Each cold
  cache matched all 73 entries including the envelope, 4,656,221 bytes per seat.
  Both retained the remembered pairing, identities and Last Light saves. The host
  verified and resumed its previous Belt Foundry solo checkpoint offline with
  rules 10.11. Both seats joined a new race and observed guest pause.
* The same single-web-peer upgrade from 0.8.1 also preserved both Last Light
  checkpoints and the pair, verified both caches and opened a shared race offline.
  The 0.6.1 and 0.7.0 transfers resumed over Wi-Fi at byte 88 after an interrupted
  virtual audio transfer. Each opened all four games and booted the new build twice.
* Both engines verified the installed fonts and licenses offline. Each ran an
  additional 568 × 320 flight and editor sequence with a simulated 32 px left inset.
  In a separate two-player run through the installed lobby, both seats restored
  after a pause and exit. The guest completed a physical delivery of seven iron.
* The separate WebKit-host WebRTC bench passed all nine cases, including connection
  loss and host shutdown during orders. Vite logged a closed page during forced shutdown.
* In a five-corporation development profile at 956 × 440 and 2× resolution, the
  center, close and map views submitted 29.9, 30.0 and 30.0 frames/s in Chromium
  and 20.4, 19.0 and 22.7 in WebKit. The simulation ran at 9.9–10.3 ticks/s.
  These measurements cover headless canvas submission. Device GPU timings,
  physical phones, real cutouts and radio links remain unverified.

## Signed local candidate 0.9.2 (2026-12-25 13:22 UTC)

The source branch is `belt-foundry/overhaul-frontend`. This build is staged for review.
The live site and original checkout have not changed. Publish only with separate approval.

| Record | Revision or SHA-256 |
|---|---|
| Backend decisions | `7c7ed0444158324c9b40b2975f60b30a2508c13e` |
| Backend handoff, identical game code and tests | `6374fe0125480828f2085650de373c7478a108d9` |
| Merge of the final game code | `7b30e6cdf4dfdee78abfc8e4b9bc9fac6081b34d` |
| Source and public release lock | `5ab4eb08b881f6aee266dc9e6bf0c2a1d65f55ab` |
| Detached static snapshot | `4f72046d8662c6d8989214e93e880c472d96243d` |
| Signed manifest | `faafe33729e7c109e32b0ea4965fe347bf0c5ae55857eb412606aa50c8948fdc` |
| Release lock file-set digest | `d51daf1e81b3e78d52fee1177fe7e9a093dbadb8d96cdb05e83b205a9744deda` |
| Local ZIP, 3,018,203 bytes | `1ed7529bc29741d9564cad09b51985015c52a7f339a78c3f0b21d3f1e8b00a04` |

The build ID is `0.9.2-b20261225.1322`, signed at `2026-12-25T13:22:40.876Z`. A fresh source archive with
locked offline dependencies, empty home and no publisher key reproduced all 69 static
files byte for byte. They total 3,947,256 bytes. The local ZIP adds an empty `.nojekyll`.
Source changes from `cbf61a3` affect 190 files, adding 19,279 lines and removing
20,748. The signed assets and screenshots stay outside the source branch.

### What changed

* Rivals weigh visible opposition, their own supplies and damage before challenging a
  rival at a rock, defending themselves or attacking a leader. They can retreat, repair,
  resupply a second ship using bots and sell surplus at the depot. When a rare material
  is no longer available and only the project remains, they can stop and deconstruct
  a spare part that contains it.
* Storage filters no longer stop a drill over loose goods that no room will accept.
  The drill pauses at 24 loads its storage would accept. The map combines nearby loose
  goods of the same kind at high counts and caps the number of piles at 500.
* An old rival save without its new memory could crash on the first decision. Schema
  10 leaves those slots intact and marks them incompatible. Rules 11 keep pending
  orders from replaying under different decisions. A complete 0.9.1 checkpoint
  without a pending journal still shares this schema. Start a fresh Belt Foundry race.
  An installed room still shows 99% at most until it is fully repaired. The host
  retains fractional ticks during normal timer jitter.
* The construction list uses the host's reason for a pending room that has all its
  materials, including one waiting for its connection. This addresses the ambiguous
  “None” seen during independent review of 0.9.1.

### Release checks

* All 370 tests in 56 files passed on the clean source archive in 132.19 seconds,
  including 183 Belt Foundry tests. TypeScript and the signed build passed. During a previous parallel
  run the unchanged BPSK test took 5.16 seconds on a five-second limit. The complete
  modem file passed separately without changing the timeout. The runtime does not
  include a player test bridge.
* Preserved installations of 0.8.1, 0.9.0 and 0.9.1 each played and parked a Last
  Light round on two phones. Only Chromium received a web update. WebKit installed
  via the remembered pair after both HTTP origins closed. After cold reopening,
  each profile matched all 69 cache entries and the expected update route, totaling
  4,582,923 bytes per profile. Both retained the previous game's exact checkpoints,
  identities and remembered pair. They entered one fresh offline race, inspected the
  drills and observed guest pause. An old 0.9.0 solo checkpoint also matched its
  previous digest and was visibly incompatible. The 0.6.1 and 0.7.0 signed peer
  transfers resumed at byte 88 and all four games opened offline. Both older
  routes booted twice.
* The installed game passed 196 mobile layout checks. On Chromium and WebKit both
  skipping and finishing practice led to separate competitive starts with a new clock,
  a drill, 40 steel, 20 wire, ten polymer and eight wafers. Practice reached steel
  production. The competitive game saved, closed and reopened. A narrow 568 by 320
  transfer panel can wrap the Max label, and the control worked in that run.
* Independent review used the installed build on touch Chromium at 844 by 390 with
  the server stopped. The tester bought 30 steel and six wire, started a Courier,
  saw all 12 steel on site in a storage room that needed a connection, and delivered
  six coolant. Five planned rooms fell to two. Four more polymer completed the
  Courier. The tester saw both ships and moved the Courier with two posts staffed.
  A separate WebKit run bought every shortage from the draft, used the first suggested
  site, commissioned ten bots, transferred two wafers and moved only the Courier.
* The paired installed build resumed flight and delivered seven iron offline on the
  guest. The integrated source passed nine WebRTC checks with a WebKit host. Those
  included page suspension, reconnect and loss of a host just before or after storing
  an order. The development server reported a closed page during deliberate termination.
  Both browsers finished without page errors. Two player seats mined in a shared race
  against two rivals, then saved. Advancing normal host ticks from 21 to 18,700 and
  reconnecting both seats produced a shared Solar Forge win at 18,736 (31:13.6).
  The winner and resources came from the simulation.

### Balance on these rules

Three rival corporations, seeds 1, 7, 61 and 81. No simulated winner was forced.
The no-trade comparison disabled depot visits for all three companies.

| Seed | Trading | No trading | Shots with and without trade |
|---|---|---|---|
| 1 | 37:43 | 35:09 | 13 and 19 |
| 7 | 37:15 | 36:21 | 0 and 0 |
| 61 | 43:04 | 34:56 | 52 and 45 |
| 81 | 33:53 | 32:45 | 0 and 0 |

All eight finished without a recorded stall or audit error. Trading games saw
660 units bought and 82 sold. The market was optional and these four trading
runs took longer than their no-trade counterparts. In 926,120 one-second bot samples,
44.0–44.9% were at posts, 2.0–2.2% going to work there, 25.6–25.8% carrying goods
or energy, 23.3–23.4% doing other work and 3.8–4.9% without a job. These eight games
had one active hull per company. In four five-rival runs (seeds 101–104), three of 20 companies
laid out a second ship. All four games had shots, totaling 279. Rivals started three
fights over ore, ten to stop a leader and one in response. No audit errors or stalls were
recorded. The games lasted 29:53–38:09, with one ending seven seconds below the 30–45 minute target.

The separate [backend study](backend-handoff.md) reports 84 finishes in 29:22–47:47
and three matching replays. Five stalls lasted 2:33–3:51. Opponents ignore contracts,
and shots can pass over rocks. Human combat balance remains unmeasured.

Browser tests used emulated viewports. This work does not measure a physical iPhone,
the ship's network or a full human match. The library still needs its two existing
pinned Catan packages for a fresh web install. Leave both profiles installed and use
the [local update procedure](#local-update) after approval.

## Preserved fallback 0.9.1 (2026-12-25 13:14 UTC)

The first revision with rival combat and second ships also keeps a visible Pause control
on narrow phones. The ship builder suggests a spot clear of visible obstacles within
bot range, and reports a blocked placement with instructions for moving it. The host
makes the final collision check. In 0.9.0 the suggested point could overlap the depot.
The 0.9.1 WebKit playthrough bought 30 steel, 6 wire, 6 coolant and 4 polymer, collected
them, placed the Courier on the first try, received two wafers and flew it independently.

| Record | Revision or SHA-256 |
|---|---|
| Backend | `664614f50a2bc15da400d7ac456f6423d4ed2ba6` |
| Source and public lock | `391b67c49533e433dbc4044b98d4aeb06cb1301e` |
| Detached static snapshot | `5c773ef9501ef072175180850bc99387107b8d41` |
| Signed manifest | `48f368ded17b2edce84aad9679f72fdf6c73d45664ce3acb35fb83b0ae2f4ebd` |
| Local ZIP, 3,017,904 bytes | `33a5d5f3941d7f5b512297f24daefe77b1ee7d2cd3e9d335ae1f48160057b85f` |

The clean rebuild matched 69 static files totaling 3,946,654 bytes. Both profiles verified
4,582,541 installed bytes when upgrading from 0.8.1 and from 0.9.0. Both older relay
routes passed. The 196 layout checks and both offline practice paths passed. Independent
Chromium review on the installed build restored the paused 0:20 save with 83 stored and
15 iron inbound. The same bots carried five iron and 100 energy. Delivery resumed at 88
stored and ten inbound. Fabricator I then cost 16 steel and eight wire.

The integrated simulation passed 358 tests. Eight three-rival runs finished in 32:45–38:31,
four with shots. Four five-rival runs finished in 30:19–33:43. Rivals fought over ore,
challenged a leader and returned fire. The two replays on seeds 61 and 81 matched straight
runs through ticks 21,190 and 23,097 with a reload every 113 ticks. These are fallback
results. Preserve the archive for comparison. The updater refuses a downgrade.

## Signed local candidate 0.9.0 (2026-12-25 12:46 UTC)

The source and release lock are on `belt-foundry/overhaul-frontend`. The static files and
gameplay captures stay local. Publishing requires separate approval.

| Record | Revision or SHA-256 |
|---|---|
| Integrated backend handoff | `dbe2aea108a827f3e9075b398e4ef9b749782cec` |
| Timing and repair display fixes | `a9bb6d1` |
| Source and public lock | `67a506cbce49c16ee8a340334062e1f12352dbcd` |
| Detached static snapshot | `ed82a7a41ef99293c6e329c42c001c16eb6aa6ef` |
| Signed manifest | `3e5a2dceef65e58dfff8afce89a4c07b51acda7724779cac156b846d7f63d463` |
| Release lock file-set digest | `159ba9934c17d6d2315b2512315122784449d3003ad932626c3d370b0ed349fd` |

The wire ID is `0.9.0-b20261225.1246`. The release command recorded
`2026-12-25T12:46:31.775Z`. Any different distributable needs a new numeric version.
Relative to `cbf61a3`, this candidate changed 184 files, adding 17,697 lines and removing
20,751. Integration preserved the simulation rules. The host retains fractional ticks on
ordinary timer jitter, skips catch-up after long sleeps and reports 100% only after full
repair. The HUD counts down to the replacement ship and follows it on arrival.

### What passed on this candidate

* All 352 tests in 54 files passed with two workers. The type check, signed build and
  clean rebuild passed. A source archive, offline install of the locked dependencies,
  empty home and no publisher key reproduced all 69 static files byte for byte. These
  total 3,932,854 bytes. The detached tree adds an empty `.nojekyll`.
* Two installed 0.8.1 profiles played and parked Last Light. Only Chromium received the web
  update. Both HTTP servers were shut down before WebKit updated through the paired
  library. Both reopened offline, verified each signed file and envelope in their own
  caches (69 files, 4,568,893 bytes each) and retained the old game's exact checkpoints,
  identities and remembered peer. They joined one new race, inspected the drills and
  saw the guest pause. A separate offline match restored the same connection and delivered
  seven iron from the depot after resuming travel.
* Archived 0.6.1 and 0.7.0 both resumed interrupted peer transfers over Wi-Fi from byte
  88, opened all four games offline and booted twice. The 0.7.0 web upgrade also kept
  the other games' boards and remembered phones through a Last Light round played
  during download and another played offline after upgrading. A fresh web install needs
  the library's two pinned Catan packages before it can show Ready offline.
* Chromium and WebKit passed 182 mobile layout checks on the signed build. Skipping and
  completing practice both started a separate race with fresh time, the drill, 40 steel,
  20 wire, 10 polymer and 8 wafers. An independent 844 by 390 offline playthrough mined,
  installed Fabricator I and resumed at 84 units with 10 iron inbound, reaching 94 after
  delivery. Closing the pause sheet can leave just the amber status dot at this width.
  Use Menu to resume.
* On the integrated source, a powered and staffed empty cannon gained steel, fired and
  damaged a rival on the other phone. A separate WebKit test reopened a simulated wreck
  six seconds before relief and verified ten bots, a new hull and enabled Move. With
  WebKit as host, nine two-phone checks passed, including page suspension, reconnect
  and termination either side of storing a purchase. A shared race reported Deepfield
  winning at tick 21,402 on both phones after advancing ordinary host ticks from the
  save to tick 21,400.
* The 956 by 440 browser profile with four rivals measured 29.9 fps in Chromium and
  19.3–25.4 fps in WebKit across three views. The observed game clocks advanced
  9.5–10 ticks a second. Browser timing excludes GPU completion.
* Four three-rival seeds (1, 7, 61, 81) on the tuned economy at `2269851` finished
  in 30:35–35:08 with trade and 31:35–38:24 without. All eight finish times repeated
  on the candidate rules. The original counters grouped travel with the job. In 857,140
  one-second samples, 44.2–44.3% of bots were working at posts, 2.1% heading to posts,
  24.9% holding goods or energy, 22.6–22.7% doing other work and 6.1% without a job.
  No audit errors occurred. Two late searches
  lasted 3:29 and 4:58 without trade. The backend handoff at `dbe2aea`
  reports another 76 finishes in 29:12–42:08. These timings are simulated. Rivals in
  this baseline defend, rarely sell, fly one hull and never initiated combat in the sample.
  Twenty-four nearby loose piles can stop a drill even when its storage rejects the goods.

### Starter scale

| Measurement | 0.8.1 | 0.9.0 |
|---|---|---|
| Map radius and start distance from the center, in hull cells | 320 and 130 | 1,000 and 600 |
| Starting credits and depot capacity | 350 and 180 | 600 and 400 |
| Starting goods and maximum storage units | 37 of 64 | 78 of 240 in 12 typed stacks |
| Thrusters, bots and handheld load | 1, 4 and 4 goods | 2, 10 and 5 goods |
| Starter reactor storage and maximum rate, in packets | 4 and 0.208/s | 15 and 0.9/s |
| Energy units per packet | 480 | 100 |
| Nearby home ore in four-player games | 142 in five deposits | 1,600–1,615 in six destructible rocks |
| Steel in one six-second base batch | 3 from 3 iron and 1 carbon | 6 from 6 iron and 2 carbon |

The old values come from `cbf61a3`. The new ore totals count all cells in the home
zone of seat zero on seeds 1, 7, 61 and 81 at tick zero. The nearest mixed face
held 295–300 iron and 95–100 carbon. Players see current totals only within sight.
Smaller energy units per trip let more bots carry packets at once. A room still needs a
bot at its post, with energy and ingredients on hand. The listed rates assume continuous
operation.

## 0.9 integration

Source branch `belt-foundry/overhaul-frontend`, based on `cbf61a35c794e2ba2b0b3e05ddd4cc2349e6a58d`.
The shared [contract](overhaul-contract.md) describes each player's view. The launcher opens
the real host or guest session for every game, including local practice. No test bridge is
imported by the shipped app.

### First flight

* Choose **Learn to play** for a separate solo match with no rivals. **Skip** or **Finish**
  goes back to the title. Start **Solo game** or pair **Host** and **Join** for a new race.
  Power all three project rooms on one hull. Tap the project counter for the bills and race.
* Tap a ship or a room. **Systems** shows active posts. **Bots** shows jobs, the goods in
  each bot's hands and its two endpoints. A room's own staffing line counts bots physically
  at its stations. A powered cannon in a quiet protected area can have no operator.
* Pinch around the point of interest or use the focus button to return to the selected hull.
  In **Move**, tap to set a course or drag to set the final heading. Queue adds a waypoint.
  Tap **Ore** to find an explored site. A distant site shows known types until seen again.
* Stop before applying a refit. Drag existing parts or place from the tree. Drag a corridor
  or plating brush across the grid, then tap **Done**. Undo removes a whole stroke. The
  information button shows the full bill. The additional parts list keeps Missing equal to
  Needed minus Owned, floored at zero. For 8 needed, 3 available and 6 owned, bring 3 and
  obtain 2. A refit keeps its pending sites when edited. Dismantling returns only the parts
  left after damage. Excess goods float near the hull.
* **+ New Ship** starts a Courier draft. The ship chooser also offers **New Station**.
  Position the plan inside bot range and keep supplies close. The hull starts as a plan.
  Bots carry materials to it and completed rooms appear on delivery. Use **Transfer** to
  move stock deliberately. **Market** trades settle at the depot. A buy requires pickup
  or construction within reach of the depot before those goods can be used.

### Repeat the checks

Run with the repository's locked dependencies and local Playwright browser binaries.
Each browser script starts its own loopback server. Set `BELT_SHOTS` to an empty directory
outside the source tree to keep captures. Paths below are relative to `scripts/` and use
`node_modules/.bin/tsx`. The default tests use Vite, and `--production` uses `dist`.

| Script and options | Coverage |
|---|---|
| `e2e-belt-foundry.ts`, also `--webkit` and `--production` | Skip or finish practice, first steel batch, fresh race, pause, save, reopen |
| `e2e-belt-foundry-mobile.ts --standalone`, also `--production` | 196 views including dismissal of the pause panel in Chromium and WebKit, simulated cutouts, both landscape directions, portrait, keyboard |
| `e2e-belt-foundry-drafts.ts`, also `--webkit` | Real grid input, paint and undo, restore invalid draft, free rotation, edit while a delivery site is open |
| `e2e-belt-foundry-relief.ts --webkit` | Wreck a new solo ship with host damage code, reopen the save and watch a replacement arrive |
| `e2e-belt-foundry-live.ts` | Camera, filters, priorities, flight and waypoints, loose ore, collection, budget-limited fill |
| `e2e-belt-foundry-yard.ts --production --webkit` | Signed offline app only. Buy from the draft, pick up supplies, commission a Courier and move it separately |
| `e2e-belt-foundry-logistics.ts` | Buy and collect missing parts, build a second ship, transfer wafers, move independently |
| `e2e-belt-foundry-wifi.ts --encounter` | Real two-seat encounter outside protection, powered staffed cannon, missing steel, bot delivery, shot and impact |
| `e2e-belt-foundry-wifi.ts --delayed-storage` | Storage contention, two-seat cold resume, lost receipt, deduplication, real production on the guest, incompatible peer rejection |
| `e2e-belt-foundry-wifi.ts --lobby --race` | Players issue orders, host advances the saved game through normal ticks, both reconnect and play the final seconds |
| `e2e-belt-foundry-wifi.ts --production --lobby --mobile --webkit` | Paired phones, origin offline, restore, real pickup and delivery |
| `belt-foundry-watch.ts 1 7 61 81`, also `--no-trade` | Whole simulated games, shots, hull counts, orders, sales, work at posts and actual cargo in hand |
| `e2e-belt-foundry-profile.ts` | Four rivals, wall time and frame sampling on a 956 by 440 emulated viewport. Draw timing excludes GPU work |
| `e2e-belt-foundry-upgrade.ts --from=<signed 0.8.1, 0.9.0 or 0.9.1 tree>` | Play and park Last Light on both old profiles, web update one only, close both origins, relay to the other, reopen offline and start a paired race |
| `e2e-peer-update.ts --from=<older signed tree>` | Older shell update, interruption, continuation and offline reopening |

The isolated `e2e-belt-foundry-contract.ts` and `--contract` checks exercise a typed sample
only. They cannot verify actual play. The live browser tools read player projections for
assertions. The receipt test deliberately withholds one answer. The race test accelerates
the middle of a match using the host's own tick and checkpoint functions. Neither invents
a result. Browser emulation cannot establish physical iPhone frame rates, radio range or
reliability on a shipboard network.

### Local update

Keep both installed profiles and all site data. Once a signed build has been approved
and made available on the original origin, park any active game, update one device
online from the library, and reopen it. Pair it to the older device from the library over
local Wi-Fi. Allow the signed transfer to finish and reopen the receiving app. Compare
the numeric version and UTC label on both devices before starting a new Belt Foundry
match. Old Belt Foundry saves may be listed as incompatible and are never automatically
deleted. No old match conversion is included. Keep the previous static build for recovery.
Returning users need a higher signed version if a correction is required.

## 0.8.1 (2026-12-25 08:23 UTC)

**Private integration candidate for Kenneth and Fenix.** The branch is `belt-foundry/integration`. Only the source branch has been pushed. The static snapshot is local, pending separate approval. Main and the published channel are unchanged.

| Record | Exact revision |
|---|---|
| Preserved previous candidate | `b223e6ad98f134652e32a890c5ea69deaaf73ccf` |
| Mercury code, rules 6 | `311883e691afae2b4272adedd9572a55012a5fd9` |
| Mercury final head with [handoff](backend-handoff.md) | `2171152c0180719b80e9d8e3eb287b4e70af987f` |
| Conflict-free merge | `f2a0835c912e899450de276def38356fb7e49df4` |
| Source and public release lock | `ba253684945661c3764a7d9c1e4c4d5297d45eb5` |
| Local asset commit in `/tmp/belt-foundry-assets-0.8.1` | `ec4480797a3fcffe5472ab6c23aae677a23dfabe` |
| Unchanged published 0.7.0 parent | `7343a6beb2ba677c29cd0439d19958aff69d09d4` |

The backend-owned files and tests match Mercury byte for byte. No balance adjustments, game features or dependency changes were added. Subsequent integration commits cover browser tests, evidence and handoff only.

### Checks on the final revision

- **Build and identity.** All 436 tests in 45 files passed in 107.69 seconds. TypeScript and production build passed. A fresh archive of the committed source with offline dependencies, an empty home and no signing variable reproduced all 69 files exactly. The detached asset tree adds only the empty `.nojekyll`. The lock digest is `6f8aa7a0264819949fda21736597539297084817d69c3bf5852f758ec8d1a08b`. The signed peer manifest SHA-256 is `4e90ba8e36529f3c11b6d1bdb949535feee2b144ab584ca8e580a0b6ed099407`.
- **Same-version rejection.** The public locks verified the original 0.7.0, 0.8.0 and 0.8.1 archives. Each rejected a changed index in a temporary copy under the same version. A later timestamp alone could not advance any of them. Numeric ordering, including 0.10.0 above 0.9.999, and rollback refusal passed. Visible version text was checked against the numeric version and UTC label.
- **Real purchase and recovery, two passes.** Two Chromium seats on WebRTC, seed 7, 130 cells out. Guest bought one iron at 6.50 and two at 6.75. One 20-credit debit, unchanged initial cargo, three in the guest depot, no host inventory change. Pickup waited. The full lot moved from depot to bot to storage room at 18 cells. Every frame preserved custody and capacity. Both views passed privacy checks. Exact replay after cold reopening returned the original receipt without another debit, revision or journal change. A separate withheld acknowledgement automatically retried and cleared. Protocol and catalog mismatches told both seats to update.
- **Timing regression.** The test waits up to ten seconds per condition for the matching command ID and sequence, actual trade and both views, then the durable journal. It checks the receipt tick against the action and trade, and the publication tick against the first host view. All intervening entries must be contiguous time markers with no action. In the normal run, receipt tick 40 published at 40.5. With 1.2 seconds of real IndexedDB contention, the same order at tick 40 published at 51.6, crossing one marker. Both showed guest revision 19 → 20. Replays left the host at 348.37 and 362.39 respectively and the guest at revision 1.
- **Signed offline play.** Chromium and WebKit paired in Games. With the HTTP origin closed they cancelled, requeued, saved and [reopened](screenshots/0.8.1/webkit-568-restored.png) the pending pickup without another pairing code. Three arrived, with 330 guest credits and 350 host credits.
- **One online seat.** Only the WebKit sender had a reachable server. An installed Chromium 0.8.0 receiver staged the signed 0.8.1 update over the shared lobby. Its active Belt Foundry tab retained the same navigation and build, accepted another order and saved before returning to Games. Offline restart preserved both scratch slots and local drawings. The clean save resumed with Hold and the exact corridor drawing. A second tab that lost its script before shutdown left an old-rules command journal. Its slot was disabled with a version explanation, and its journal remained unchanged. Use Save & exit on old builds before upgrading.
- **Legacy upgrade.** Chromium and WebKit upgraded on the same origin from the exact signed 0.7.0 archive. Both retained player and remembered phone identities, six-player Catan boards and Fleet 18 saves, then played another round offline with Fleet 19 records. The active Last Light match continued during download. A separate interrupted signed peer update resumed at byte 88 over Wi-Fi and all four games reopened offline.
- **Competitive finish.** Two scripted human seats on Chromium and WebKit mined and changed stances against two normal rivals on seed 7. The dev test accelerated the host’s ordinary simulation from tick 14 to a saved checkpoint at 20,000. After rejoining, both seats played the last 17 ticks at normal speed over WebRTC. Both reported [Solar Forge winning at 33:21](screenshots/0.8.1/race-guest.png), with [9/9, 12/12 and 12/12 online](screenshots/0.8.1/standings-host.png). No resources, winner or game state were injected.
- **Mobile.** [60 checks](screenshots/0.8.1/measurements.json) passed on Chromium and WebKit. The nominal 956×440 standalone viewport used 62 px on either side for the cutout and 21 px at the bottom. All 1,064 measured targets were at least 44 CSS px per axis. Primary actions were visible with no recorded overflow or label collisions. [Left cutout](screenshots/0.8.1/webkit-956-left-map.png) · [Right cutout](screenshots/0.8.1/chromium-956-right-builder.png) · [Portrait and return](screenshots/0.8.1/webkit-956-right-portrait.png) · [Simulated keyboard](screenshots/0.8.1/webkit-956-left-keyboard.png)

**Estimated transfer.** The 69 static files total 3,964,061 bytes. The two additional cached Catan packages bring a fresh offline install to approximately 4.71 MB raw, or 3.76 MB with estimated gzip on text. Comparing unique missing chunks in the service worker plans gives approximately 1.38 MB from 0.7.0 or 0.34 MB from 0.8.0 before worker and transport overhead. Actual download depends on compression, cache and range support.

**Limits.** Browser automation used simulated insets and keyboard, QR image input and local WebRTC. Physical iPhones, the ship network, a real camera scan and a full wall-clock competitive match remain unverified. The earlier WebKit case where a rapid Fleet tap can close when Mine is acknowledged remains a known UI edge case.

### Repeat the final verification

Use Node 22 and the committed lock. Build the previous candidate separately at `b223e6a` to obtain `$previous`, the absolute path to its dist directory. Supply the published 0.7.0 archive as `$old`. Run heavy checks one at a time.

```sh
npm ci
npm test
npm run build
node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts
node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts --delayed-storage
node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts --production --lobby --webkit --mobile
node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts --lobby --race --webkit
npm run test:release -- --from="$old"
npm run test:peer-update -- --from="$old" --webkit-receiver
node_modules/.bin/tsx scripts/e2e-belt-foundry-upgrade.ts --from="$previous"
node_modules/.bin/tsx scripts/e2e-belt-foundry-mobile.ts --standalone
```

## Archived 0.8.0 checkpoint

The signed predecessor **0.8.0 (2026-12-25 07:36 UTC)** was built at `8d3557387250c2b3543c3c4974b11a4b5309850c`. The following sections describe that checkpoint and earlier development.

## Candidate inputs

| Source | Revision | Scope |
|---|---|---|
| Preserved frontend | `1cd76ae038e0fede9ad5a584419289ce8e481fca` | First parent of the backend merge |
| Mercury | `6ea35e6c9ca66cf42a7f4d177cb65202f8064591` | Unchanged core, shared, net and backend tests |
| Mercury handoff | `c22f5675116fde5b4e58de59acb50f313f6e5b0d` | Documentation only |
| Released shared lobby source | `2145482d38e557e6c170b7e5a876996d1823ab06` | Lobby, transport, PWA and entry retained. Library listing and styles add Belt Foundry. Fleet 19 retains its migration from 18. |
| Existing 0.7.0 installation | `7343a6beb2ba677c29cd0439d19958aff69d09d4` | Exact archived distribution used only as the old install in loopback tests |

The previous 0.7.0 public lock was advanced using the project's release command. The signed file-set digest is `ca0d86e45aadd44171add7d32a1e2751e0c4adb2cb825be247371ba431b9a964`. The normal build reproduced all 69 files byte for byte. No dependencies changed. Follow the [release rule](../shared-lobby-release.md) for any later distributable with different bytes. Never overwrite the signed 0.8.0 lock with a different 0.8.0 build.

## What changed for play

- Open the shared lobby, pair once and enter Belt Foundry from Games. Host and Join use the same connection. Each player saves and exits, returns to Games, then selects Resume and their slot. Keep both seats connected for the resume countdown.
- Tap a visible rival or use Fleet. Pick one [visible module](screenshots/integration/protected-module.png) and confirm. The selected ship’s attack order marks that module. Losing sight, changing the source ship, or losing the module clears the selection. Auto, Defend and Hold are separate stances.
- Fleet counts powered command modules. A spare keeps the ship mobile. If all are out, inspect the repair needs, re-enable a switched-off module, mine in reach or send another ship to dock and deliver parts. Dismantling a whole docked hull has its own confirmation. A stationary base can still operate.
- Blocked stops lead to the route and separated hulls to Fleet. Cargo shows goods with bots inside and outside. Materials keeps Needed, Available, Owned and Missing separate from sell depth. Storage room, Bots and Rival corporations use the agreed names.
- The editor still saves unsubmitted geometry by match, seat, parent and hull. A disconnected layout can leave freely. Only valid submissions reach the host. Older experimental Belt Foundry saves that Mercury marks incompatible cannot resume. Deletion requires confirmation.

## Candidate checks

| Test | Observed result |
|---|---|
| TypeScript, production build, Vitest | 44 files, 413 tests passed. One crowded-depot test exceeded its time limit with simultaneous browser runs. The complete standalone rerun passed using default timeouts. |
| Signed same-origin upgrade, Chromium and WebKit | Verified 63 old and 68 new manifest entries. Downloaded while Last Light was active and played another round before switching. Both exact Catan saves reopened. Player IDs, names, remembered phones and Fleet 18 checkpoints survived. Both seats played offline and wrote Fleet 19 records. Offline, HTTP 503, captive HTML and stale channel checks passed. |
| Interrupted peer update | WebKit reopened offline, resumed at byte 88 over local WebRTC and opened all four games. Same-build re-offer verified. Shared lobby regression also passed with disposable test releases across Catan, Last Light and Four Fathoms. |
| Live direct WebRTC, two Chromium profiles | Seed 7. Guest at 130 cells bought 3 iron at 6.50 + 2 × 6.75 credits. Sequence 1 at tick 43 changed guest view 19 → 20. Guest cash 350 → 330. Host cash stayed 350. Transfer waited, then custody moved depot → bot → storage room. Delivery at tick 346, 18 cells, 24 spaces free. Exact retry after cold reopen preserved the original receipt, host version 350.38 and guest revision 1. Both projections kept inventories private. A deliberately withheld sequence 4 acknowledgement replayed once on rejoin, leaving 323 credits and no pending order. Both contract and catalog mismatches gave update instructions to both seats. |
| Production with shared lobby | Separate Chromium and WebKit profiles with the HTTP origin stopped. Cancelled an out-of-range pickup, queued it again and resumed the same waiting transfer via Games without another code exchange or page reload. Guest received three, host received zero. |
| Production solo | Mined, delivered, sold one iron for 6.25, queued a corridor, completed first delivery and reloaded offline. The saved order and 356.25 credits agreed with the actual receipt. Rival bids can change the fill price. |
| Editor in both engines | Invalid 90° draft, forced reload, optional named copy, corrected submission, unpaid 16-module drawing, two parent hulls, partial steel fill 8/13, inventory change and three queued modules after reload. Direct construction used 3 steel, 4 batteries and 2 wire with 270.50 credits left. |
| Module controls | Four focused tests cover exact visible ID, stale selection, zones, truce, station, redundant commands, disabled hull and recovery. Live protected-zone selection sent no attack. |

### Competitive finish

The manual-clock test uses two human-seat sessions on an in-memory connection with two normal rivals. Both players ordered mining. All four started from seed 7 with the stock economy. Both projections reported Deepfield at tick 18,521 with all three project modules online.

A second test used two Playwright-controlled human slots in separate Chromium and WebKit browsers. Both mined and selected Hold then Auto through the real shared lobby game. Both exited at tick 13. A dev-only test helper ran Mercury’s unchanged authority ticks on the host save and wrote ordinary periodic checkpoints, stopping saves before the result. Both browsers re-entered via Games at tick 18,500 and played the final 21 ticks at normal speed over WebRTC. Both showed [Deepfield at 30:52](screenshots/integration/race-guest.png) and [three online project modules](screenshots/integration/standings-host.png). The middle was accelerated. No competitive state, resources or result were injected. The test covers the victory path with scripted opening orders. Competitive balance and a full real-time human playthrough remain unverified.

One rapid-navigation edge case surfaced in WebKit. Tapping Fleet immediately after Mine, before the order confirmation, can leave the map visible when the confirmation returns. The test waits for the mining receipt and route before opening Fleet. No order was lost. Check this interaction again when incorporating the final rival changes.

### Mobile evidence

[Map with left cutout](screenshots/integration/webkit-956-left-map.png) · [Builder with right cutout](screenshots/integration/chromium-956-right-builder.png) · [Confirm buy](screenshots/integration/webkit-956-right-review.png) · [Portrait](screenshots/integration/webkit-956-right-portrait.png) · [Simulated keyboard](screenshots/integration/chromium-956-left-keyboard.png) · [568 materials](screenshots/integration/webkit-tiny.png) · [568 reconnect](screenshots/integration/webkit-568-restored.png)

The [measurements](screenshots/integration/measurements.json) cover 60 checks in Chromium and WebKit, 1,064 control observations, minimum 44 CSS px per axis. The nominal landscape viewport was 956×440. Insets were 62 px left or right and 21 px below, with 440×956 portrait and rotation back. A simulated 220 px visual viewport kept the focused seed field visible. A separate gesture pass at 844×390 and rotated portrait covered 34 screens and 604 control observations with the same minimum size. Chromium used CDP insets and WebKit substituted CSS inset values. Standalone display mode was simulated. The game listens for viewport changes, offers fullscreen only where supported outside standalone mode and never forces orientation. No physical iPhone, camera scan, ship network or iOS keyboard verification.

### Repeat the candidate checks

Use a clean worktree with the committed lock. The old install directory is temporary and stays out of source control. Run the unit suite separately from intensive browser tests.

```sh
npm ci
npm test
npm run build
old=$(mktemp -d)
git archive 7343a6beb2ba677c29cd0439d19958aff69d09d4 | tar -x -C "$old"
npm run test:release -- --from="$old"
npm run test:peer-update -- --from="$old" --webkit-receiver
npm run test:lobby
node_modules/.bin/tsx scripts/e2e-belt-foundry-mobile.ts --standalone
node_modules/.bin/tsx scripts/e2e-belt-foundry-mobile.ts --gestures
node_modules/.bin/tsx scripts/e2e-belt-foundry-drafts.ts
node_modules/.bin/tsx scripts/e2e-belt-foundry-contract.ts
node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts
node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts --production --lobby --webkit --mobile
node_modules/.bin/tsx scripts/belt-foundry-race.ts
node_modules/.bin/tsx scripts/e2e-belt-foundry-wifi.ts --race --lobby --webkit
```

## Earlier frontend milestones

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

The integration candidate enables rival corporations and module selection. The earlier frontend-only results below are retained for comparison.

## Integration boundary

- The route and listing changes are two hunks in `src/library/index.ts` and scoped layout rules in `src/library/library.css`. The shared launcher retains its mount and teardown behavior. The game exports `mountBelt(root, name)` and returns a disposer. No files were copied from the shared checkout.
- `ui/pair.ts` resolves the lobby's `pairGame` when present and otherwise uses the base commit's `pairWifi`. It is only used for the paired lesson. A real match delegates pairing to `BeltSession.pair()`. The launcher owns the underlying lobby connection.
- `ui/launcher.ts` lazy-loads the session. `ui/match.ts` sends shared commands and shows receipts. `ui/presentation.ts` projects the filtered view. Session poses and worker segments drive movement. On-deck samples already include the half-cell offset in world units. The UI never imports the authoritative core.
- The host's shortage field already accounts for stock on the hull. Materials shows stock on linked hulls, inbound work and free depot stock. Purchases open an order ticket for review. Bots and physical access still determine delivery.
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

### Earlier Mercury follow-up, resolved at 6ea35e6

Both phones now show update instructions for each mismatch. The report below describes the previous backend.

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
