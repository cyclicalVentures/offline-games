# Catan recovery

## What a save contains

`src/library/saves.ts` uses one local storage record per match UUID. It stores a revision, local version, timestamp, label, role, original room, per-game client ID and phone key bindings. A guest first saves a pending ticket before sending JOIN_REQUEST. A rejected or interrupted ticket can be deleted independently. A pending ticket does not prove that the host accepted a seat.

Each host checkpoint contains the publisher's game state, lobby and settings, private development deck order, chat and current player. A guest checkpoints the publisher's filtered view. A shared-phone game also captures the handoff state. The host remains authoritative. A guest who has missed turns must apply a new view from that host. There is no host migration.

The storage version detects an older window trying to overwrite a changed or deleted record. Keep one active window per game. Each write replaces one record atomically. A checksum detects accidental damage. The checksum does not authenticate local storage. Someone who controls this browser can inspect or modify its saved games. Browser storage quota, eviction and an OS kill before a pending message reaches storage can still lose progress. Exit waits for a final host or shared-phone checkpoint. A guest can exit offline with its last confirmed view.

## Auto roll

**Auto roll** starts on. Turn it off in the Catan bar to play a Knight before rolling. Each browser remembers this setting for its own tables. Shared-phone players use the same switch. The line on **Roll** counts down for 1.8 seconds. You can still roll by hand during the countdown.

The library enables the timer for a saved roll phase. A guest must also have a confirmed link and no pending move. In the sandbox, `auto-roll.js` checks the active human seat, device handoff, visibility and the pinned game's Roll button at scheduling and dispatch. It sends the publisher's usual `ROLL_DICE` action once for that revision. An in-flight guest request uses the existing retry and receipt path. The host or shared phone remains the only place that draws dice. A resumed game waits for a new countdown only if the turn still needs a roll.

## Interrupted guest moves

Both phones must support the `catan-web-v2` pairing protocol. Older saves for the same pinned release still load. The guest stores one pending action with a UUID and the original board revision before sending. A fresh pairing or standby switch replaces the route and synchronization token. Once the original seat is confirmed, the guest retries the same action. After three unanswered sends the guest keeps the move and asks for a fresh pairing.

The host commits the result, including the private deck and a receipt for that seat, in one write before sending the publisher's filtered board. If the reply was lost, a matching retry gets a fresh view without running the action again. A later move by that seat replaces the receipt. An older request without a matching receipt is rejected if the board advanced. A guest clears its pending move only on a matching result or rejection. Reloading, chat and presence changes leave the board revision alone.

If the host stopped **before** the write, the saved board still permits the original request. Only its committed outcome counts. An unsaved random draw can change on retry. Recovery requires both browser profiles to retain their local records.

## Game length in the pinned package

`src/library/publisher.json` pins `assets/index-Dm7YDaKw.js` to SHA-256 `5817bf5d51ca5ed17226e9e7ef1fabd47ba9fb01d1e27e0e178d976ab0a1ee88`. In this build, `Rk` and `Ek` advance through the turn order modulo its length. The three assignments of `status = "finished"` in `Rk`, `Fk` and `T5` depend on `zd`, which checks the current player's score against the configured victory points (default 10). The two rounds in `Mk` place starting pieces. The 200-entry slice in `Fk` and `T5` bounds log history. The default turn timer in `ju` is disabled. Neither the publisher nor the adapter ends play after a maximum number of rounds.

With a built preview running, `npm run test:catan-actions` exercises the installed game through the library. The test controls shuffle and dice draws inside the test frame, drives legal actions through the publisher, interrupts storage and WebRTC replies, checks a second save, completes 201 two-player rounds and restores a finished 10-point game. No test hook ships in the adapter.

## Recovery sequence

1. `src/transport/wifi/peer.js` distinguishes temporary away, return and explicit exit. A hidden page stops its connection timers. A foreground peer gives an away phone a grace period. An open route must answer a probe. `standby.ts` negotiates a second connection over the first, checks a round trip and probes it again before switching. The host prepares another backup after promotion. Closed routes, failed probes, ICE state and the seat check appear in Wi-Fi history.
2. A short app switch needs no action if either channel survives. After **Save and exit**, open the same numbered save on each phone. The host restores its board before admitting guests. Each side asks the shared lobby for its saved phone keys and player IDs. The lobby checks the roles and match before opening a new game stream. Unrelated lobby members receive no invitation. Leaving the lobby deliberately or blocking a phone prevents automatic reunion.
   If both channels close, the shared lobby handles recovery. Previously allowed sound can negotiate fresh connections between remembered phones. Otherwise choose sound or exchange codes. When the lobby link returns the game checks the saved seat automatically. The browser or operating system can suspend a page or evict its storage. Two disconnected phones always need a way to exchange connection information.
3. `identity.ts` stores a non-exportable P-256 private key in IndexedDB. A new game pairing proves both key holders signed the two random challenges, roles, game claims and WebRTC certificate fingerprints. Verify the first exchange with the intended phone in person. Paste and photo pairing depend on the source of those codes. Sound requires prior trust and an exact saved match binding. Revocation keeps a blocked fingerprint and the original seat association.
4. `src/library/table-link.ts` uses a fresh synchronization token, host-generated private routes, per-connection message assembly and revision checks. The host allows only the bound client to send actions for its seat. The guest verifies the accepted player and applied state in the isolated frame and persists them before sending an acknowledgement. The host confirms receipt. Opening a data channel alone cannot enable play.
5. `src/library/guest-window.js` exposes two release-specific bindings only inside the opaque sandbox. The existing hash check runs in `packages.ts` before the adapter loads. When changing the publisher digest, review the store and host controller bindings, state schema, filtered guest views and migration strategy before updating the adapter. Preserve unrecognized saves in the chooser.

## Physical phone checks

Use the same build in the installed PWA on each phone. Install online, wait for **Ready offline**, disable cellular data and keep both devices on a LAN without WAN access. Verify that the router allows clients to reach each other. Repeat the main cases on two iPhones, iPhone hosting Android, and Android hosting iPhone. Compare Safari and a Home Screen launch using separate test games, since storage may differ. Use a shared-phone game as a control.

| Action | What to look for |
| --- | --- |
| Start two named games with the same people. Place a settlement and road, then roll in one game. | Different game numbers, original names, colors, pieces, phase, turn, resources and dice on resume. A guest should see only its own private cards. |
| Switch the guest to another app for 5 seconds, then 30 seconds. Repeat with the host. Try screen lock and both phones away. | Reconnecting or checking seat, then the paired count if a route survives. Look for a verified backup after a switch. Make another move after each return. |
| Leave one player offline while the other makes a legal move. Exit or force-close the guest, then the host, then both. | Open matching saves. A surviving lobby should restore the seat and latest host move without choosing a phone. Repeated interruption must not duplicate a seat or replay an action. |
| Try a different saved game, a third phone with the same name, and a forgotten phone. | No board for a rejected connection. Original slots remain. Allow the original phone, use QR and make another move. |
| Select sound on the guest and host after a previous pairing. Test microphone denial, cancellation, backgrounding, interference and a quiet retry. | No microphone before a tap. The OS microphone indicator should clear after completion or cancellation. Verify the same seat and board or use fresh QR. |

Record phone models, OS versions, browser mode, elapsed time, game number, last committed turn and Wi-Fi history. Desktop browser events and virtual microphone loopback do not simulate iOS process eviction, actual speaker response, local network permissions or ship Wi-Fi isolation.

Run the scenario browser script below with `--classic-pair --layout` for a two-phone Classic match including wrong-save rejection. Use `--paired --recover --layout` for three phones, both foreground transitions, standby promotion, guest-first resume and both channels closing. Only the last case uses a second code exchange. Both runs check the paired count at eight portrait and landscape sizes.

## Twin Isles

Choose **Seafarers · Twin Isles** for a custom game with 3–6 people sharing one phone or 3–4 on Wi-Fi. The host selects the mode. Joiners follow the host. Classic remains the default for new games and for existing records with no scenario key.

The two seeded mainland layouts have 19 and 30 land tiles. Each has two separate gold islands. Reach 13 points on your own turn. The first settlement you build on each island earns two extra points. The scenario uses the existing 5–6 seat special building sequence. It has human seats only. It does not implement the published campaign or other maps. Mechanics references include [Seafarers](https://www.catan.com/seafarers) and the [rules index](https://www.catan.com/understand-catan/game-rules).

The guest advertises supported scenario IDs before receiving a channel. The channel fixes the choice for the seat ticket. The same ID must survive lobby, play and resume. Only the scenario path attaches the extra board, reducer and view bindings in `src/library/scenarios` to the pinned module. Review these bindings on publisher updates. Map seed, graph, turn, gold queue and movement restrictions travel with the public board. The host keeps the deck and a separate random stream for later rolls and steals. A client retry uses the saved move receipt. Handoffs and visibility changes never draw a number.

Run `node_modules/.bin/vitest run tests/catan-*.test.*` and `node_modules/.bin/tsx scripts/e2e-catan-scenarios.ts <temporary-directory>` with the two files from `publisher.json` in that directory as `pinned.js` and `pinned.css`. Use an empty test directory for the screenshots. The browser test uses the library's dev installer on loopback and verifies the pinned files before opening them. Pass `--webkit` to include WebKit as a second browser. It does not create a signed build.

## Optional Auto-end

Auto-end starts off. Enabling it on a phone also applies to the shared seats on that phone. When no build, card purchase, playable card, ship move or bank trade remains, a five-second **Keep turn** button appears. Player trades can still be worthwhile. Tap the board, open Trade or choose Keep turn to cancel the countdown for that revision. Turn off Auto-end in the top bar to disable it across games.

The frame checks the saved action phase, active human, visible End button and pinned legal-action helpers. It pauses during choices and the dice presentation. An interrupted connection, hidden page, stale board or suspended timer cannot complete that countdown. After a reload the saved position is evaluated anew. A guest sends the usual revision-bound End request with an automatic flag. The host rechecks the move on the full board before dispatch. Manual End remains available.

## Traders & Barbarians variants

**Harbors** and **Friendly Robber** are independent land games, each available for 3–6 shared seats or 3–4 paired phones. Both use the seeded mainland layout. New five- and six-seat games use the [2025 paired turns](https://www.catan.com/sites/default/files/2025-03/CN3082%20CATAN%20%E2%80%93%205-6%20Rulebook%202025%20reduced.pdf#page=3). Earlier saves keep their special building phase, even if saved during that phase. Harbors counts port settlements once and cities twice. The first player to reach three takes a two-point bonus, which transfers only on a strict lead. The target is 11. Friendly Robber uses a 10-point target and counts only visible points when protecting buildings. A desert fallback keeps a seven or a knight playable even when all ordinary destinations are blocked. See the [Traders & Barbarians overview](https://www.catan.com/traders-barbarians) and [official clarifications](https://www.catan.com/faq/traders-barbarians).

Use the scenario browser script with `--shared` for Classic and Twin Isles handoffs and countdowns, `--variants --shared` for Harbors and Friendly Robber or `--paired` for a separate three-phone Twin Isles check. Use `--variants --land-pairs --shared` for the five- and six-seat second turn, bank access and resume. It also generates pre-paired save fixtures with that setting absent, reopens each in its special building phase and passes to the next builder. The countdown tests use a test-only empty-hand fixture after setup and the first roll. The test reads the publisher store through the existing Playwright helper. No browser test hook is shipped.

## Fishing on Catan

**Fishing on Catan** (`fishing`) is a standalone Traders & Barbarians scenario using the [2025 setup and prices](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=9), [paired extension](https://www.catan.com/sites/default/files/2025-04/CN3090%20CATAN%20%E2%80%93%20T%26B%205-6%20Expansion%20Rulebook.pdf#page=5) and [FAQ](https://www.catan.com/faq/traders-barbarians). The seeded mainland uses six blue coastal grounds, each touching three sites, and an inland lake. Five and six seats add two grounds, a second lake for 4 and 10, fourteen tokens and paired turns. The coast is generated from alternating inward bends. The second starting settlement draws once on a fishing ground or lake. The robber starts off the map and blocks the whole lake when moved there.

Token values and the undrawn supply stay private. The host draws in seat order. A settlement earns one draw and a city two on a matching roll. With seven tokens and a pending draw the player can keep their hand or replace one token, then stop. A boot is public and does not occupy a slot. Its owner needs 11 points instead of 10 and may pass it to a rival with at least as many visible points. Auto-end waits for every legal fishing action or pass.

Fish actions cost 2 to remove the robber, 3 to steal a random resource, 4 to take a resource, 5 to build a road or 7 to buy a development card. Each action has its own payment. The panel suggests a low-waste selection and lets players change it. Fish tokens cannot be traded, stolen or counted for a seven. The two-player combination is omitted.

Run `--fishing` for three and six shared seats with rotated bounds checks, then a linked host and two guests. The paired fixture stages a full private hand, boot owner and a six for a rival's roll. A guest loses a channel and reopens the seat during the out-of-turn replacement. The guest replaces one token, passes the boot and pays for a road. The other guest must receive only the token count.

## Rivers of Catan

**Rivers of Catan** (`rivers`) uses a seeded, adapted mainland with original river courses and number positions. See the [2025 setup](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=11), [bridge, wealth and gold rules](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=12), [paired extension](https://www.catan.com/sites/default/files/2025-04/CN3090%20CATAN%20%E2%80%93%20T%26B%205-6%20Expansion%20Rulebook.pdf#page=6) and [official FAQ](https://www.catan.com/faq/traders-barbarians). Three and four seats use two rivers and a tile that produces on both 2 and 12. Five and six seats use a third river, separate numbers and paired turns. The robber starts on a swamp. This standalone version omits combinations and two-player play.

Roads and settlements on river tiles pay 1 gold each, including during setup. Only a bridge can cross a dashed site. Spend two brick and one wood for a bridge, earn 3 gold and add a link to your road network. Each player has three bridges in addition to their roads. Free roads cannot pay for bridges.

Trade accepts gold in player offers. The bank exchanges resources for gold at your port rates. Buy up to two resources per turn for 2 gold each. The second paired player gets a separate allowance. Gold is public and stays out of resource hands, sevens, robber theft and Monopoly. The sole richest player has one bonus point and everyone with the lowest balance loses two. The host recalculates wealth before checking the 10-point goal.

Use `--rivers` for shared three- and six-seat setup, rotated board and bridge control bounds, and the linked three-seat test. The guest starts at a crossing. After a saved-seat rejoin, the fixture supplies building resources, a trade resource and a roll. The guest builds a bridge and buys a resource, then reopens a gold offer after losing one channel. The host accepts. Each client must agree on the bridge and balances.

## Merchant Trains

**Merchant Trains** (`merchant-trains`) is a standalone 12-point scenario. The [2025 scenario](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=13) and [placement rules](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=14) use three starts around a watering hole and 22 wagons. The [five- and six-seat extension](https://www.catan.com/sites/default/files/2025-04/CN3090%20CATAN%20%E2%80%93%20T%26B%205-6%20Expansion%20Rulebook.pdf#page=7) uses six starts, 33 wagons and paired turns. The launcher labels the map as adapted because the exact positions and orientation of the two watering holes on the larger board are unverified. Two-player and combined scenarios are omitted.

Building any number of settlements or cities in an action phase triggers one vote at End. Each seat may bid wheat and wool in clockwise order. A majority controls placement. Otherwise, each bidder puts all their votes on one site. If the leading sites tie, the biggest bidder chooses. If that also ties or everyone passes, the active player chooses. The host saves the public bids and site choices, returns the paid cards to the bank on placement and checks the active player's score before advancing. A building touching two or more wagons gets one bonus point. Roads beside wagons on the same edge count twice toward Longest Route.

Run `--trains` for three and six shared seats and a three-browser vote. The linked fixture stages resources and a roll after rejoining. A guest upgrades a city and all three seats bid. After the first vote the next voter loses a channel, reopens the saved seat and finishes the ballot. The fixture checks that only one wagon is used and that every screen agrees on its position.

## Barbarian Attack

**Barbarian Attack** (`barbarian-attack`) is a standalone 12-point scenario with an adapted map. Its original disc positions, castle orientation and coastal layout use the [2025 resource pools and card counts](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=15) and [five- and six-player extension](https://www.catan.com/sites/default/files/2025-04/CN3090%20CATAN%20%E2%80%93%20T%26B%205-6%20Expansion%20Rulebook.pdf#page=8). Start with one settlement and one city. The city earns a single starting card from each adjacent productive tile. Larger boards have two castles, paired turns and two coastal targets each for 5 and 9.

Each new building after setup triggers three distinct [landing rolls](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=16) while raiders remain. Three raiders block production and new construction. Buildings touching only occupied tiles lose points and port access until liberated. Seven keeps discards and lets the roller take a random card from a chosen rival. Public gold uses the same market as Rivers, without wealth scoring.

The host immediately resolves each [card](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=17). The deck and discard order stay private. An unresolved recruitment, capture or diversion persists with its chosen sites. At End, move each knight up to three edges or spend a wheat for four or five. Castle knights must leave if a destination exists. A full army or blocked castle can exhaust a placement card. A diversion with too few destinations moves as many raiders as fit. These are implementation choices for blocked positions.

[Battle order and compensation](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=18) follow the [official FAQ](https://www.catan.com/faq/traders-barbarians). The host starts at the numbered coast clockwise of the southwest castle. Each victory immediately distributes prisoners and applies losses before checking the next coast. On this map, 1 and 6 hit vertical edges, 2 and 5 hit downward slopes to the right and 3 and 4 hit upward slopes. Two prisoners earn a point.

Run `--attack` for three and six shared seats, then a host and two guests. The browser fixture arranges supplies, the next roll and two cards in the existing deck. The guest upgrades a city, reopens a saved knight choice after a channel interruption, places two knights, moves both off the castle and takes a prisoner. The three screens agree on the freed coast and deck count.

## Traders & Barbarians cargo campaign

**Traders & Barbarians** (`trade-wagons`) uses the [2025 setup](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=21) and the [base variable setup](https://www.catan.com/sites/default/files/2025-03/CN3081%20CATAN%E2%80%93The%20Game%20Rulebook%20secure%20%281%29.pdf#page=11). The highest opening roll starts, with tied leaders rolling again. Place a settlement and road, then a city and road in reverse order. The city receives one resource per productive neighbor and starts with your wagon. Everyone begins with five gold. Largest Army is available. The game ends at 13 points on your turn.

Three and four seats use a quarry in the northeast, a western castle and a southeastern glassworks. The terrain is shuffled. Each frame piece stays intact when shuffled among the matching one-port or two-port slots in the diagram. Discs spiral counterclockwise from a free corner, skipping the three trading sites and omitting 2 and 12. Reroll both of those production totals.

**New games support 3–4 players.** The [25-card deck](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=20) contains 16 Knights and three each of Road Building, Swift Journey and Victory Point. New 5–6 games are pending verification. The [extension](https://www.catan.com/sites/default/files/2025-04/CN3090%20CATAN%20%E2%80%93%20T%26B%205-6%20Expansion%20Rulebook.pdf#page=10) gives a total of 12 additional development cards. Neither it nor the [publisher’s component list](https://catanshop.com/catan-traders-barbarians-5-6-player-expansion-6th-edition) identifies how many of each type to use. Both the lobby and the host block new 5–6 games. The game never generates a replacement deck when resuming.

Existing 5–6 games keep their saved map, deck, turn order and cargo stacks. The [2025 extension layout](https://www.catan.com/sites/default/files/2025-04/CN3090%20CATAN%20%E2%80%93%20T%26B%205-6%20Expansion%20Rulebook.pdf#page=11) has 37 hexes. The northwest quarry and southeast glassworks have four paths each. The five other plazas have six. Both 2 and 12 produce. The [second player](https://www.catan.com/sites/default/files/2025-04/CN3090%20CATAN%20%E2%80%93%20T%26B%205-6%20Expansion%20Rulebook.pdf#page=4) can use the bank and move a wagon. Like sites share a stack.

The [wagon board](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=22) determines all four upgrades. Each requires one wool and one ore plus the indicated wood. Level five also earns one point.

| Level | Wood to reach level | Movement | Successful die | Gold per delivery |
| --- | --- | --- | --- | --- |
| 1 | — | 4 | — | 1 |
| 2 | 1 | 5 | 6 | 2 |
| 3 | 1 | 6 | 5–6 | 3 |
| 4 | 2 | 7 | 4–6 | 4 |
| 5 | 2 | 7 | 3–6 | 5 |

Choose **Drive** after building. The [movement rules](https://www.catan.com/sites/default/files/2025-04/CN3089%20CATAN%20%E2%80%93%20T%26B%20Rulebook.pdf#page=23) allow stopping after a drive-off. Moving a raider this way costs no movement, transfers no resources and leaves the next step to the player. This follows the 2025 rulebook where it differs from the [FAQ](https://www.catan.com/faq/traders-barbarians). A crossing costs two movement points, reduced to one along a road. Pay the owner one gold on a rival road. Add two points of movement cost for a raider. The once-per-turn wheat limit follows page 23 over the shorthand on the player aid. Swift Journey grants a second move with a fresh movement allowance. Each individual raider can be challenged once across both moves.

At a plaza, movement stops. A matching load may be kept or exchanged for one point and the listed gold. An empty wagon takes one new load if available and the game is still in progress. The host stores the deck and all three stacks privately. The saved board and pending actions stay in place on resume. Tables predating `settings.cargoEdition` retain their previous automatic crossing and card timing.

Run `scripts/e2e-catan-scenarios.ts <pinned-directory> --cargo --recover --layout` with the existing TypeScript runner. It exercises the pending 5–6 notice and disabled buttons, shared setup for three and four players, then a host and two guests. The linked fixture supplies an upgrade hand, a previous pickup, a guarded toll road and deterministic dice. The guest moves the raider, pays the toll separately, reopens a pending delivery and confirms it once. All three screens must agree on the balances, replacement load and next roll before the final reconnect.

## City Watch

**City Watch** is an original 13-point defense scenario based on [Cities & Knights](https://www.catan.com/cities-knights) and the [rules index](https://www.catan.com/understand-catan/game-rules). It uses the mainland and the same 3–6 shared or 3–4 Wi-Fi seats as the other custom games. Start with a settlement and a city. The Watch panel shows commodities, three five-level improvements, defensive strength and progress cards. The deck order for the three tracks stays in the host's private random state. Guests see other players' hand sizes.

This scenario uses stationary knights, automatic selection of the first eligible city for a metropolis or raid, and six original progress effects in shuffled pairs. The first die determines progress eligibility. Tied defenders draw from a random track. Ordinary resources can be traded between players. Commodities use the Watch market. There is no knight displacement, full published progress deck, progress hand limit or Auto-end in this mode. Auto roll stays on by default.

Run the scenario browser script with `--watch` for shared and paired checks. After the shared game's first roll the test supplies the materials for a recruitment, activation and improvement through the Playwright fixture. It uses the actual Watch panel and validates that the defense and improvement persist through exit and resume.

## Fog Run

**Fog Run** is a custom 12-point scenario inspired by [Explorers & Pirates](https://www.catan.com/explorers-pirates) and the [rules index](https://www.catan.com/understand-catan/game-rules). It supports 3–6 shared seats or 3–4 on Wi-Fi. The first settlement must be coastal and launches a settler ship. Each player can have three ships and carry two settlers across their fleet. An empty ship at your mainland building can load a settler for the settlement cost.

Each ship has four moves along sea edges per turn. One wool gives that ship two more moves once per turn. Reaching fog ends its movement and reveals adjacent island tiles. The host stores the hidden terrain and numbers in a separate chart. Revealed tiles, remaining moves and cargo are part of the shared board. Landing builds a settlement and the first on each island earns two extra points. A player can deliver a catch from each marked shoal to a mainland building for one point each.

This version keeps cities and longest road. The pirate blocks nearby ships on a seven. There is no development deck, land robber, spice trade, pirate lair mission or Auto-end. Use the scenario browser script with `--voyage` for three and six shared seats, a saved mid-voyage landing, and three paired browsers exploring and rejoining. Movement and delivery tests use the scenario reducer with the base turn change stubbed to repeat the sailing seat.

## Far Shores

Far Shores is a new custom map under `far-shores`. Its baseline is the [2025 sea rules](https://www.catan.com/sites/default/files/2025-03/CN3083%20CATAN%E2%80%93Seafarers%20Rulebook%202025%20secured%20reduced.pdf#page=2), [island scoring](https://www.catan.com/sites/default/files/2025-03/CN3083%20CATAN%E2%80%93Seafarers%20Rulebook%202025%20secured%20reduced.pdf#page=4) and [paired turns](https://www.catan.com/sites/default/files/2025-03/CN3084%20CATAN%20%E2%80%93%20Seafarers_%205-6%20Player_%20Rulebook.pdf#page=2). The generated layout, ports and starting order are original. The mainland is surrounded by two pairs of small islands. Each seat scores two extra points once on each island and wins at 14.

Ships must have a free end, cannot have been built this turn, and cannot enter or leave pirate-blocked water. The [shipping FAQ](https://www.catan.com/faq/seafarers) also covers loops. A loop with one building can open beside that building. A loop without buildings can open anywhere along the loop. An approach ship stays in place. A path joining two buildings stays closed even if it passes through the loop. A rival settlement interrupts the longest route without opening a closed line. Pirate victims must own a bordering ship. Gold picks use the remaining bank, including when different people get a choice from the same roll. An opponent's hidden victory cards are excluded from the score display until game end.

At five or six seats the third player clockwise after the roller takes an action turn. This player can trade only with the bank. Rolling and Auto-end stay off during this turn. The next roller is the person after the previous roller. Earlier scenarios, including old saves without paired turn settings, retain their own sequence.

Use `--launcher` to check mode summaries and expanded rules at 320 and 390 pixels. Use `--shores` for three and six shared seats, mid-pair resume, host start with two connected guests, synchronized placements, private hands and lobby rejoin. The seeded rules tests cover 3–6 seats including 24 layouts per size and a win during the second player's action.

## Seafarers scenarios 1 and 2

**New Shores** (`new-shores`) uses the [Heading for New Shores variable setup](https://www.catan.com/sites/default/files/2025-03/CN3083%20CATAN%E2%80%93Seafarers%20Rulebook%202025%20secured%20reduced.pdf#page=5). Start both settlements on the mainland. Each player gets two extra points on their first settlement on each smaller island. Gold produces a choice of resource. The target is 14. The [5–6 seat board](https://www.catan.com/sites/default/files/2025-03/CN3084%20CATAN%20%E2%80%93%20Seafarers_%205-6%20Player_%20Rulebook.pdf#page=4) keeps the outer islands fixed and shuffles the mainland.

**Four Islands** (`four-islands`) uses the [four-island variable setup](https://www.catan.com/sites/default/files/2025-03/CN3083%20CATAN%E2%80%93Seafarers%20Rulebook%202025%20secured%20reduced.pdf#page=7). Each player can start on one or two islands. The host saves those islands with that player. Only other islands give that player the two-point bonus. The target is 13. The same picker entry becomes [Six Islands](https://www.catan.com/sites/default/files/2025-03/CN3084%20CATAN%20%E2%80%93%20Seafarers_%205-6%20Player_%20Rulebook.pdf#page=5) at five or six seats, with prescribed land and numbers. All boards randomize port types at the scenario locations. The inner frame is available for ships. A +2 on an available settlement marks a new bonus.

These choices use 3–6 shared seats or 3–4 connected browsers, with paired turns at five or six seats. A shuffled turn order picks the starting player. Three and four seats use seeded boards only. The fixed three- and four-seat tutorial layouts and combinations with other expansions are omitted. Twin Isles and Far Shores keep their own maps, save IDs and scoring.

Run the scenario browser script with `--islands --layout` and `--new-shores --recover`. Each run plays the three- and six-seat openings and a three-browser match through the launcher. After both placement rounds and saved-seat recovery, the test arranges the next roller, dice seed and supplies on the host. The guest builds the crossing via the ship controls, resumes after a channel interruption, then settles the marked coast. All phones must show the same bonus and buildings.

Use `--islands --paired --loop` to also stage a ring around a spare sea tile after the landing. Only the two ships beside the building should be selectable on that ring. Moving either one uses up the turn's move.

## Seafarers scenario 3

**Fog Islands** (`fog-islands`) uses the [two starting islands](https://www.catan.com/sites/default/files/2025-03/CN3083%20CATAN%E2%80%93Seafarers%20Rulebook%202025%20secured%20reduced.pdf#page=8) and a target of 12. Three or four players use seeded terrain and ports. The [five- and six-player layout](https://www.catan.com/sites/default/files/2025-03/CN3084%20CATAN%20%E2%80%93%20Seafarers_%205-6%20Player_%20Rulebook.pdf#page=6) fixes the visible board and adds a desert to the hidden supply. The host privately shuffles separate supplies of tiles and numbers. Three or four players explore 12 spaces, five or six explore 18. The saved host state holds both orders. The public map seed determines neither.

Launch or move a ship, or build a road, to uncover an adjacent unknown space. A new producing tile gets a number and pays one resource if available. Gold waits for its discoverer's choice, even during setup or between two free builds. Water and desert take no number and pay nothing. Revealed coasts immediately accept the appropriate routes. There is no settlement bonus. The separate Fog Run game keeps its own ships, hidden chart and cargo rules.

Run `--fog` for three and six shared seats plus a host and two guests. In the paired fixture the host puts a gold tile first. A guest launches the discovering ship, loses a channel, then reopens their saved seat during the choice. Only that guest can take the resource. The test verifies that it is paid once and that the two hidden supplies remain absent on guests.

## Seafarers scenario 4

**Through the Desert** (`through-desert`) uses the [2025 variable setup](https://www.catan.com/sites/default/files/2025-03/CN3083%20CATAN%E2%80%93Seafarers%20Rulebook%202025%20secured%20reduced.pdf#page=10) at three or four seats and the [extended board](https://www.catan.com/sites/default/files/2025-03/CN3084%20CATAN%20%E2%80%93%20Seafarers_%205-6%20Player_%20Rulebook.pdf#page=7) at five or six. The target is 14. Only sites touching mainland terrain are available during setup. The three deserts in the smaller game have the robber in the middle. The larger game seeds it on one of five deserts. The larger board keeps the printed terrain and numbers, randomizes port types and uses paired turns.

[Roads may cross between deserts](https://www.catan.com/faq/seafarers). A site touching only desert and water is available after setup but grants no bonus. Each player scores two extra points once per region beyond the desert and once per small island. The extension treats the two separated areas across the desert as distinct regions. A +2 marks eligible sites.

Use `--desert --layout` to check three and six shared seats and a three-browser match. A guest's initial road runs between two deserts. After saved-seat return the test stages supplies and a non-seven, builds the next road through the normal controls, interrupts the primary channel, settles the far side and checks all scores.

## Seafarers scenario 5

**Forgotten Tribe** (`forgotten-tribe`) uses the [fixed 2025 layout](https://www.catan.com/sites/default/files/2025-03/CN3083%20CATAN%E2%80%93Seafarers%20Rulebook%202025%20secured%20reduced.pdf#page=12) for three and four seats, with six shuffled port markers, four private development cards and eight points. The [five- and six-seat layout](https://www.catan.com/sites/default/files/2025-03/CN3084%20CATAN%20%E2%80%93%20Seafarers_%205-6%20Player_%20Rulebook.pdf#page=8) has eight port markers, six cards and ten points. It uses paired turns. The target is 13. The optional variable mainland layout is omitted.

Only numbered land can host a settlement or a moved robber. The pirate begins at sea. Building or moving a ship onto a marked edge takes its reward once. The host deals the hidden cards from the development deck at setup. Cards count as newly bought, including the normal immediate scoring of hidden victory points. Blue markers give ports. A port can be placed beside an owned settlement or its upgraded city, with at least one intervening edge between ports. If no legal edge exists it stays in hand until a coastal build opens space. A pending placement pauses free routes and prevents ending the turn.

Run `--tribe --shared` for shared openings at three and six seats. Run `--tribe --paired` for a three-browser game. After setup and rejoin, the test supplies ship costs and a non-seven. A guest builds the route, receives a card privately, loses a channel, reopens the save during port placement, installs the port, then earns a point. All screens must agree on the public rewards.

## Seafarers scenario 6

**Cloth for Catan** (`cloth-trade`) follows the [fixed 2025 boards](https://www.catan.com/sites/default/files/2025-03/CN3083%20CATAN%E2%80%93Seafarers%20Rulebook%202025%20secured%20reduced.pdf#page=14) for three and four players and the [paired extension](https://www.catan.com/sites/default/files/2025-03/CN3084%20CATAN%20%E2%80%93%20Seafarers_%205-6%20Player_%20Rulebook.pdf#page=9). The third settlement provides starting resources. Only the large islands allow player buildings and the robber. A ship reaching a village closes the route, collects cloth while supplies last and unlocks the pirate for that player. A village that starts production with cloth shares it with its partners, using the common supply for any shortfall. An adjacent ship can lose cloth or a resource to the pirate.

Each pair of cloth adds a point. Longest Route is absent. A player can win with 14 points on their turn. At turn end, five exhausted villages trigger comparison of all scores including hidden points, then cloth. The extension uses the same five-village trigger. Exact ties share the result. Variable setup is omitted.

Run `--cloth --shared` for three setup rounds, exit and resume at three and six seats. Run `--cloth --paired` for three touch browsers. After setup the fixture stages supplies and rolls. A guest connects to a village, loses one channel, leaves and reopens their seat. The next production must give a second cloth and show the new point and supply on all three phones.

## Seafarers scenario 7

**Pirate Islands** (`pirate-islands`) is a fixed-launch adaptation of the [2025 scenario](https://www.catan.com/sites/default/files/2025-03/CN3083%20CATAN%E2%80%93Seafarers%20Rulebook%202025%20secured%20reduced.pdf#page=16) and [paired extension](https://www.catan.com/sites/default/files/2025-03/CN3084%20CATAN%20%E2%80%93%20Seafarers_%205-6%20Player_%20Rulebook.pdf#page=10). Each player begins with one settlement and ship, then places two more starting settlements and links. One settlement piece stays in reserve at the fortress. The smaller game omits the fourth station at three seats. The larger omits the sixth at five. The printed paths have 14 stops including the extended no-attack space. No robber, army or route award is in play.

Fleet movement and attacks use the lower die before production or seven discards. Each attacked player compares armed ships to the fleet. The host returns random losses to the bank or queues the winning defender's private resource choice. After a seven the roller can take a card from any rival or pass. Knights arm the nearest ordinary ship. Attack replaces End at the fort and rolls one independent die. A tie costs one ship and a loss costs two. Three wins restore the settlement. Victory needs the recovered fort and at least 10 points. The last capture removes the fleet.

This adaptation uses the printed launch as the start of each naval line. Other routes stay along the main coast. Each line follows one of the shortest paths through its own beachhead. Its starting ship and armed ships stay in place. Normal pirate blocking applies on the fleet's current tile. Point cards leave the three-seat deck and become knights from four seats up. The extension does not separately specify that deck conversion. The launcher identifies the fixed-launch rule.

Use `--fleet` for shared play at three and six seats and a linked host with two guests. After setup and saved-seat return the fixture supplies ship costs, a knight and a deterministic roll on two guest turns. The guest builds the route through the board, arms the nearest ship, loses a channel, leaves and resumes. A tied attack sinks the last ship. The guest replaces it, arms another and wins the next attack. All three screens check the remaining line and fortress strength.

## Seafarers scenario 8

**Wonders of Catan** (`wonders`) uses the [fixed layout and components](https://www.catan.com/sites/default/files/2025-03/CN3083%20CATAN%E2%80%93Seafarers%20Rulebook%202025%20secured%20reduced.pdf#page=18) and [paired extension](https://www.catan.com/sites/default/files/2025-03/CN3084%20CATAN%20%E2%80%93%20Seafarers_%205-6%20Player_%20Rulebook.pdf#page=11). Page 1 of each book supplies the level costs. Colored letters mark building sites. Both these sites and the crosses next to bridge and lighthouse sites are reserved until setup ends. Small islands pay one extra point each. Only the robber is in play.

An eligible player may claim one available wonder for free. Only the claim checks the requirement. The castle check uses the player's total score including private points. Each payment buys one level. Four levels win outright. Ten points require a strict level lead. Only fixed terrain is offered. The larger game treats the two lighthouse sites like bridge sites during setup.

Run `--wonders` for three and six shared seats and a three-browser match. After the regular setup and rejoin the fixture supplies building costs and a production roll. A guest upgrades both settlements to cities, claims the theater, builds twice, resumes from the saved seat and wins on level four. The publisher normally reveals hands at game end. All scenario guest views now send final counts and scoring adjustments in place of hand contents. The original Classic flow is unchanged.

## Seafarers scenario 9

**New World** (`new-world`) uses the [2025 tile and token pools](https://www.catan.com/sites/default/files/2025-03/CN3083%20CATAN%E2%80%93Seafarers%20Rulebook%202025%20secured%20reduced.pdf#page=20) and [paired extension](https://www.catan.com/sites/default/files/2025-03/CN3084%20CATAN%20%E2%80%93%20Seafarers_%205-6%20Player_%20Rulebook.pdf#page=12). The target is 12. Shuffle generates a coastline with at least three islands, separated red numbers and no red gold. The pirate and robber start off the map. Players place ten ports in turn, or eleven at five or six seats. The next port stays private until revealed. The first seat opens settlement placement. Starting islands belong to each seat independently. Every other island pays one extra point on that seat's first landing. The larger board also pays a choice for starting gold on the second placement. Terrain adjustment is automatic. There is no manual tile editor.

Run `--world` for shared play at three and six seats and three linked touch browsers. A guest leaves during port placement and reopens their seat. The script verifies all ten ports, hidden draws, both rounds of opening pieces, auto roll, background return and a second rejoin from the saved match.

## Knight Patrol

**Knight Patrol** (`knights`) is a separate custom 13-point scenario. Existing `watch` saves still use stationary knights. The [Cities & Knights FAQ](https://www.catan.com/faq/cities-knights) covers rank supply, promotion, activation, blocked roads and relocation. The [2025 extension](https://www.catan.com/sites/default/files/2025-03/CN3088%20CATAN%E2%80%93Cities%20%26%20Knights%205-6_%20Rulebook.pdf#page=3) describes paired play for five or six.

Tap your city for walls and improvements, or tap your knight for its actions. **Knights** also lists all actions and lets you recruit. After activating with grain a knight defends immediately. On a later turn it can move along connected roads, displace a weaker opponent or chase an adjacent robber. Acting deactivates the knight. Enemy pieces interrupt routes. A displaced player chooses a free junction along their own roads. With no escape the knight returns to supply. The pending retreat survives a save and suspends the original turn, including victory checks, until the displaced player's response arrives.

The [official defense and metropolis FAQ](https://www.catan.com/faq/cities-knights) explains which cities can be pillaged, when walls matter and how tied leaders receive progress. Knight Patrol queues the decisions beginning with the roller and continuing clockwise. A player with several exposed cities chooses the loss on the board. A tied defender chooses a track. Individual cards and undrawn piles stay private. The original roll produces once after the last reply. A metropolis claim with several available sites requires an explicit city selection before payment.

Knight Patrol draws in order from the roller. The [2025 progress timing rules](https://www.catan.com/sites/default/files/2025-03/CN3087%20CATAN%E2%80%93Cities%26Knights_%20Rulebook.pdf#page=6) give other seats an immediate choice when holding more than four progress cards. The active player may use the extra cards first, then return the excess when ending the turn. Returns go under the matching private pile. Only the decision owner and action type are public.

New tables shuffle 18 Science cards using the host's private stream. The [2025 Science rules](https://www.catan.com/sites/default/files/2025-03/CN3087%20CATAN%E2%80%93Cities%26Knights_%20Rulebook.pdf#page=13) determine their counts, costs and effects. Tap the card stack beside **Knights**. When holding **Set dice**, choose the two production dice or roll normally. Auto roll waits for this choice. The host still rolls the event. The public point scores on draw and stays out of the hand.

The 18-card [Trade track](https://www.catan.com/sites/default/files/2025-03/CN3087%20CATAN%E2%80%93Cities%26Knights_%20Rulebook.pdf#page=14) adds the merchant, temporary bank rates, two types of levy, private hand inspection and dock exchanges. Only the merchant's current owner gets the point and the tile's resource rate. **Dock trades** stays available in **Trade** for the rest of the turn. Each rival chooses their own commodity before seeing the resource. Paired second players cannot initiate these player trades. **Collect dues** reveals a higher scorer's goods to the choosing seat until it takes its share. A saved pending decision keeps the same acting player after rejoin.

The 18 [Politics cards](https://www.catan.com/sites/default/files/2025-03/CN3087%20CATAN%E2%80%93Cities%26Knights_%20Rulebook.pdf#page=15) add a second public point, road removal or relocation, mass activation, private progress inspection, knight displacement and transfer, forced discards, gifts and a multi-player robbery. **Spyglass** temporarily shows only the selected player's progress cards to the acting seat. **Defection** gives the targeted player the first choice. The original player then chooses from available ranks and locations or skips. **Roadworks** checks the destination before changing the board, then scores the resulting roads once.

New Knight Patrol tables use all three 18-card piles with original names and controls. This remains a custom scenario. A saved game keeps the original card supply and order on each track, including earlier shuffled pairs. All players should use the same app version for new tables.

### 2025 rules check

The [turn and production rules](https://www.catan.com/sites/default/files/2025-03/CN3087%20CATAN%E2%80%93Cities%26Knights_%20Rulebook.pdf#page=6) put the event before production. Setup gives one resource per producing hex at the second building. City production splits forest, mountain and pasture output into a resource and a commodity. Walls increase the discard threshold, and robber movement waits for the first attack. The [improvement rules](https://www.catan.com/sites/default/files/2025-03/CN3087%20CATAN%E2%80%93Cities%26Knights_%20Rulebook.pdf#page=8) let a Science III owner decline the optional resource on a blank roll other than seven. **Pass** advances one eligible seat and leaves the supply intact.

Under the [raid rules](https://www.catan.com/sites/default/files/2025-03/CN3087%20CATAN%E2%80%93Cities%26Knights_%20Rulebook.pdf#page=11), a player with all five settlements in use still loses an exposed city. A gold ring marks the resulting settlement. It supplies one point and produces as a settlement. The next city upgrade must rebuild a marked site, including when paying with **Clinic**. Multiple marked sites can be rebuilt in either order. Earlier saves keep their recorded buildings. The game cannot infer which settlement used a city piece after a raid saved before this marker existed.

Use `--knights --paired --raid` for a three-browser game with an automatic raid roll, a Science choice during primary channel loss and a separate guest returning to the saved rebuild. The test checks both upgrade controls, then commits the normal purchase through the publisher's build menu.

Known differences include seeded mainland terrain and random starting order, the custom card names and a limit of four linked phones. Five and six seats use paired turns on one shared device. Knight Patrol does not combine other expansions, implement optional battle variants or offer Auto-end. Earlier games keep their original card sets.

Use `--knights --science --shared` for board targets, dice and free road recovery. The fixture checks the footer and panels at 320, 390 and 412 pixels and their landscape orientations. Use `--knights --science --paired` for a guest's five-card decision during backgrounding and loss of a data channel, then a saved-seat return before choosing dice. Both tests stage specific hands after normal setup. All card plays go through the game controls.

Use `--knights --commerce --paired` for a three-phone merchant transfer from supply, a guest rejoining during private inspection, the host's dock reply and a guest's temporary bank rate. The third phone must never receive the inspected goods.

Use `--knights --politics --paired` for private progress inspection during primary channel loss, the host returning a knight, a guest reopening the same seat to place a lower rank and the host choosing a gift. These fixtures use touch-enabled browser contexts with staged hands and real game actions.

**Trade** supports combinations of resources and commodities. Give and Get show your stock and the bank stock. A [generic harbor](https://www.catan.com/faq/cities-knights) gives a 3-for-1 commodity rate. Trade III allows 2-for-1. For player trades the existing offer IDs and rejection list determine who can respond. The second player in paired turns can only use the bank. Five and six player Knight Patrol games include six extra cards per commodity. Existing saved supplies and City Watch stay unchanged.

Run the scenario browser test with `--knights`. The shared-device test supplies materials and a reachable opponent in the test frame. It checks recruitment, activation, the mandatory retreat, saving mid-decision and the return handoff. It also drives seeded raids through Auto roll, saves during city selection and passes the phone for all three tied rewards, including immediate and end-of-turn progress returns. It completes a Trade III exchange and resumes a saved player offer before accepting. The reducer tests check promotion limits, blocked routes and metropolis placement. A separate three-browser game exercises the public launcher, guest start, placement, private state, first roll and automatic rejoin. With staged hands, one guest declines and a second accepts a mixed offer. The test checks all three hands and both private views. Use `--knights --paired` for this part alone.
