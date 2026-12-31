# Offline Games

[Open the game library](https://cyclicalventures.github.io/offline-games/) on each phone. Install the PWA and open it once with internet access. Wait for **Ready offline**. The games install together. Host or join on the same Wi-Fi network or personal hotspot.

| Game | Players | How to play |
| --- | --- | --- |
| [Last Light](https://cyclicalventures.github.io/offline-games/?game=last-light) | 2–4 | Command a fleet, staff island mines and bring rubies home. Play on one phone, over Wi-Fi or by sound. |
| [Catan Web](https://cyclicalventures.github.io/offline-games/?game=catan-web) | 2–4 on Wi-Fi, 3–6 on one phone | Choose **Host over Wi-Fi** or **Join a game**. Guests tap **Ready**, then the host starts. For five or six players choose **Pass one phone**. |
| [Signal Ridge](docs/stratego.md) | 2 on Wi-Fi | Play with Stratego rules. Hide your flag, disarm bombs and break through the passes. |
| [Four Fathoms](https://cyclicalventures.github.io/offline-games/?game=four) | 2 | Tap a column to drop a disc. Connect four across, down or diagonally. Pass a phone or use Wi-Fi. |

### Keep a Wi-Fi lobby between games

1. On **Offline Games**, open **Wi-Fi lobby**. One phone taps **Pair a phone** and the other taps **Join lobby**. Scan the first code, then scan the reply. Repeat on the same host for up to three guests. Only pair phones you recognize.
2. The lobby host opens a game and chooses **Host**. Guests see the chosen title, open it and choose **Join**. In games with a **Pair a phone** button the host picks the guest. The existing link carries the invitation and the game checks the seat separately. Open matching saves to resume. To change roles, disconnect from the lobby first. Single-phone and sound-only games still work independently.
3. Save and exit the game and tap **Games** to keep playing together. Lobby status shows live links, away phones, backup availability and signed update progress. **Disconnect** closes a link. **Remembered phones → Forget and block** also revokes the browser key.
4. When the app returns to the foreground, a surviving primary or verified standby can automatically rejoin. Phones cannot discover each other from saved names or keys alone. After a restart or loss of both links, return to **Wi-Fi lobby** for fresh QR codes or choose **Use sound** on previously paired phones. Sound requires microphone consent on both phones. A browser can suspend the app at any time.

You can also pair directly for just one game. The host taps **Pair a phone**. Each guest scans the host’s QR code and shows their reply code to the host. Pair one guest at a time. If the host cannot connect, check local network permission and try **Try again with camera access** if offered. The guest cancels and scans the new code. A hotspot can help on Wi-Fi that isolates devices. No internet or matchmaking server is needed after installation. A brief interruption can recover on a surviving connection. Closing the browser ends an active Four Fathoms table. Catan Web and Last Light have saved games.

### Play Signal Ridge

Pair in the Wi-Fi lobby. On the host, choose **Signal Ridge**, select an opponent and tap **Start game**. The game opens on each lobby phone. Extra phones watch with both armies hidden. Red is the host and moves first.

Each player gets a private formation. Shuffle it, drag to swap or tap two posts, then tap **Ready**. Use **Full map** on smaller screens and tap the area you want to enlarge. **Ranks** explains special attacks and tracks losses. Both phones save automatically. To resume, reconnect the same phones and use **Resume** on the host. Keep the original host save, which holds both armies and the move history needed to enforce repetition.

### Resume Catan Web

Use the same updated build on each phone. Start at **Offline Games → Catan Web**. Each new table has its own automatic save, game number and seat. Choose **Exit → Save and exit** for a confirmed save. Use **Rename** to label a slot on this phone. Match the number across phones, even if their labels differ.

- After switching apps, bring both games back to the foreground. Wait for the paired count to return. Each guest checks its seat and applies the host's latest view before play resumes.
- **Confirming move…** means the guest saved a move locally and is waiting for the host. Resume the same game if interrupted. The guest retries automatically and a roll already saved on the host keeps its original dice and payout.
- After a reload or exit, open **Resume** on the original host, then open the matching guest saves. For a lost connection, choose **Pair a phone** and **Pair again**. A live Wi-Fi lobby can reconnect the phones. Otherwise exchange fresh QR codes. A remembered seat also offers **Use sound**. Tap on the guest first, then the host. Both microphones require a user action. Keep phones close, speakers on, and the same carrier in Audio check. Sound exchanges local connection details within earshot. It is experimental and still requires a working Wi-Fi path. Cancel and pair by QR if necessary.
- The full board and hidden deck live on the host. A guest has a private view and a seat ticket. A pending ticket can be retried after a failed join. Losing the host save, clearing browser storage or losing a device key can prevent resume. Host and shared-phone saves can contain private hands. Treat this browser profile as private. Games from older builds with no Catan save cannot be reconstructed.
- **Remembered phones** on the library screen lists paired browser keys. **Forget and block** revokes a key for game pairing here. **Allow pairing** lets that phone prove its identity again by QR. A saved seat remains bound to the original browser key. A new browser profile or a reinstall can have a different key. A name alone never grants access.
- **Wi-Fi history** records recent connection, backup and seat checks on this device in UTC. QR and sound are for new negotiations. Saving a phone's identity cannot recreate expired WebRTC connections.

For phone testing and details of the pinned publisher adapter see [Catan recovery](docs/catan-recovery.md).

### How the library works

- The library keeps the launcher document alive and closes each game's session on exit. A match uses a fresh pair of random stream addresses over one authenticated phone link. Only the invited phone sees the game claim. Game data and signed update chunks have separate frame types. The bundled games share Wi-Fi sessions, player IDs and recovery code. Last Light exchanges sealed simultaneous orders. Four Fathoms sends one move at a time. Signal Ridge sends each phone a separate view.
- [Catan Web](https://github.com/sergeykrasilnikov1/catan-web) is an independently published browser application. Its [MIT license](https://github.com/sergeykrasilnikov1/catan-web/blob/main/LICENSE) credits Dillen Lim. Online installs fetch its JavaScript and CSS directly from the publisher. Offline installs receive them from a paired phone. Both check the pinned hashes before saving the library. The browser application runs in an isolated frame. Its Local Tabs messages travel on paired data channels. The host sends a private reply only to the intended connection.
- Every phone shows the dice for about one second, followed by the total and the resources each player received. A sheep represents wool. With reduced motion enabled, the results appear in place. The animation uses the installed app’s public roll and distribution. It sends no extra network messages. Recheck the board adapter in `src/library/roll-feedback.js` when changing the pinned version.
- The publisher’s lobby shows six seats, but its Local Tabs mode accepts four players including the host. The library limits pairing to three guests. For a bigger table use the built-in Hotseat mode on one phone.
- The embedded app cannot use external network services. Use the library’s **Pair a phone** command instead of the app’s invitation links. If the publisher replaces the pinned release, new installations require an updated package entry. Existing installed copies continue offline while the phone keeps its browser data. A paired phone with a complete signed release can supply the files offline.

## Last Light

Last Light is an offline naval strategy game for **two to four captains** on iPhone and Android. Play on one phone around a table or give each captain a phone and exchange orders by sound or local Wi-Fi. The fleet game takes place on the Reaches. In **Standard**, capture islands, assign bots to mine, load their ruby piles and bring **14 rubies home**. A rival can sink a loaded vessel, capture an island and take its pile, or sail through your shore guns to raid your vault. [Play Last Light](https://cyclicalventures.github.io/offline-games/?game=last-light) · [Audio check](https://cyclicalventures.github.io/offline-games/?radio=1) · [Rulebook](docs/naval-game-rules.md)

## Before boarding

1. Open the game online on each phone. In Safari on iPhone use **Share → Add to Home Screen**. In Chrome on Android use **Install app**. Open the installed game online once, then compare the build printed on both covers. The map, artwork, rules and audio codec are cached for offline play.
2. Open **Audio check** and give microphone access. Check both directions between each guest and the host at their actual seats. Every phone saves its name, carrier and transmit volume. For a shared phone choose **Pass one phone**.
3. On separate phones choose **Play over sound**. One captain hosts, the others join. The host starts when everyone’s name appears. Keep the phones in the foreground and the host within earshot of every guest. Guests can tap **Ready** together.
4. For a hardware test choose **Short**, put the phones offline after installation, and play until a captain finishes a round with at least 12 rubies at home. Both phones should agree on the vaults and the winner. You can resume a hosted game or rejoin after reopening the app.

## Play over local Wi-Fi

Connect all phones to the same Wi-Fi network or personal hotspot. On each phone choose **Play over Wi-Fi**. The host selects **Pair a phone**. Without an existing lobby link, the joining captain scans the host’s QR code and shows their reply code to the host. Repeat for each captain, then start the game. Both sides can also paste a pairing code or read a QR photo. If the network isolates devices, use the sound option.

The direct WebRTC data channels use Decklink’s offline offer and reply format. The host pairs with each guest, with no discovery service or external relay. Wi-Fi and sound use the same sealed orders, numbered reveals, state checks and game saves. After switching apps, keep both phones on the same network and let the table reconnect. If either browser was closed or the network changed, open **Menu → Connections → Pair a phone** on the host.

## Orders and income

The gold ring and ship name show which ship has the helm. Tap a numbered stop to sail that many spaces. Tap another destination to change course, or **Hold** to cancel. Energy is shared by the whole fleet. The bar shows the energy needed for the selected ship and the dock shows the energy left. **Orders** lists your course, target, crew changes, builds and other orders. Use **Pause** and the arrows to watch a battle one shot at a time.

Each captain starts with 60 titanium and 50 energy. A working bot at a scrapyard earns 8 titanium per round. A bot at a power station earns 4 energy. Frontier and inner-sea outposts double those rates. Better tools adds 2 more per worker. The generator supplies 16 energy per round, or 24 after its upgrade. Outposts have three berths, four with the industry upgrade. Home and flagship each hold six bots. A landing craft carries two.

Capture an island and tap **Mine** to leave one spare bot ashore. It produces two rubies each round instead of working the scrapyard or power station. A miner at the lighthouse earns one ruby a round once you light the lamp. Neither produces rubies without a miner. At a reef, **Send ROV** assigns a bot aboard your flagship or landing craft for one round. It brings one ruby straight to the hold. Dock at home to bank cargo. **Salvage vessel** scraps a vessel at home for half its titanium price, returns its bots to the port and frees a fleet slot.

## Picking up a game

If the screen locks or the microphone disconnects, return to the game and tap **Resume sound**. The local radio pauses its retry timers until sound is back. Other captains can keep planning.

If everyone closes the app, the host taps **Resume as host** on the cover. Each guest taps **Rejoin your game** on their original phone. A guest checks its saved round with the host, downloads any missing reveals, and retries its sealed order only if that seat is still open for that turn. If the host stood in, the guest picks up from the host's reveal. Drafts are saved as you plan. In a shared game the phone returns to the private handoff for the captain who still owes orders.

To go back to the cover, choose **Menu → Leave game → Save and leave**. **Discard my save** removes this phone's copy of the active game. Each phone holds one save per mode. Use the same installation and fleet rules to resume.

### Updating your phone

Open Offline Games from its Home Screen icon while online. The cover checks for a new build on launch and when you return to the game. **Check for updates** is also in **Menu**. The text shows how many files are saved. If a file fails, **Retry** continues the download. Finish an active match before choosing **Restart** for a rules update. Before starting a new table, check that every phone shows the same build and says **Ready offline**.

Fleet rules 18 change combat. Ships defending their own port, outpost or lighthouse fire first when both sides act on the same turn. A damaged flagship keeps its rubies. The shooter earns titanium for each system disabled and takes the full cargo of any vessel it sinks. When upgrading from 0.6.1 to 0.7.0, save and exit, update both phones, then resume the same match. Both releases use Fleet rules 18.

A phone still showing 0.2.0 can use the standalone update page while online. It uses the same address on iPhone and Android. [Open the updater](https://cyclicalventures.github.io/offline-games/update.html)

### Automatic lobby updates

With a signed offline install on each phone, the Wi-Fi lobby verifies publisher-signed release lists and requests the newest compatible build available from connected phones. Both the signed timestamp and the numeric version must increase. Peer updates must stay within the same major version. A verified receiver can pass the release along to other paired phones. Only game files transfer. No saves, orders, player hands or device keys are part of an update.

The app requests one chunk at a time, yields to game traffic and reuses saved chunks after reconnecting. The worker checks all files before staging and again before selecting a release at **Games**. Return all game tabs to the launcher. After sharing finishes, a paired phone rechecks the installed files and restarts once. On 0.22.5 tap **Restart** for this first upgrade.

Restarting closes the WebRTC link. Keep the phones together so they can reconnect using their remembered identities and roles. If the browser asks, tap **Find by sound**, or choose **Use a code** on both phones. The app checks the phone keys again before admitting anyone. **Audio check** tests the microphone separately. Automatic staging requires a service worker with lobby support installed from the original site.

### Share a build between phones

1. Open [**Updates**](https://cyclicalventures.github.io/offline-games/?share-update=1) on the **Offline Games** home screen on both phones. Choose **Local Wi-Fi** for the fastest transfer. Use the same network or hotspot. Internet access is optional.
2. Tap **Send update** on the newer phone and **Receive update** on the other. Scan the sender’s code and show your reply code to the sender. **Sound** also works using the carrier and volume set in Audio check. Large updates can take hours over sound.
3. Keep both screens open. To interrupt the transfer, choose **Pause and close**. Pair again with the same build to continue, even if you switch between Wi-Fi and sound.
4. Tap **Open updated library** after verification. One restart updates the whole library. Player names, settings and saved games stay on their original phones. The previous library stays playable until the whole update verifies.

The receiver checks each file by content, so renamed files count too. For a changed file it compares SHA-256 hashes of chunks up to 12 KiB and requests only the missing bytes. Peer transfers exchange a signed file list and fetch chunk lists only for changed files. Each received packet is saved before the next request. The progress bar includes local data while the transfer counter counts game files sent over the link. Online updates use HTTP byte ranges for partial files. A server that ignores a range request causes a retry prompt.

On **0.5.1**, open **Last Light → Menu → Share a game update** to receive your first library update. That receiver still asks for whole changed files. From **0.6.0**, the receiver can request individual chunks.

Both phones need the peer updater from **0.3.1** or later, installed online once. Offline sharing transfers the signed game and assets. The browser installs the service worker itself from the original site. For a shareable release, the publisher builds with the matching P-256 private key in `LAST_LIGHT_SIGNING_KEY_FILE`, `LAST_LIGHT_SIGNING_KEY`, or the publishing account’s `~/.config/last-light/release-signing.pem`. The repository contains a public verification key and a signed release record. Anyone can reproduce a locked release with `npm run build`. Changed release files require a higher version and a new publisher signature. See the [shared lobby release notes](docs/shared-lobby-release.md).

## Pick a game length

| Length | Rubies home to win | Ceasefire | Approximate time |
| --- | ---: | --- | ---: |
| Short | 12 | Rounds 1–2 | 55 minutes |
| Standard | 14 | Rounds 1–3 | 70 minutes |
| Long | 16 | Rounds 1–4 | 85 minutes |

Every captain adds ten places around a common lighthouse. Two captains have 21 places, three have 31 and four have 41. An island–reef ring connects the shared frontiers. Each captain can send one bot diving at each reef per round. Your starting bay is sheltered, and frontier and inner-sea outposts produce double. A three-game campaign rotates home ports, starts fresh each game and counts wins. [Explore the fleet map](https://cyclicalventures.github.io/offline-games/docs/map-study.html)

## Your first round

You start with 60 titanium, 50 energy, four bots aboard, two bots at your scrapyard and an empty landing craft. Sail your flagship to the power station and tap **Capture**. Transfer one bot to your landing craft and send it to the second scrapyard to capture it. Tap the home port and build a bot. A Gunboat finishes this opening with **54 titanium and 32 energy**, both captured outposts and a bot waiting at home. **Ask the first mate** fills in the orders and lets you change them before you pull **Ready**.

Bots ashore make titanium or energy. The lighthouse starts empty. After the ceasefire, light the lamp and assign a miner to earn one ruby per round. Your home port builds bots and vessels wherever your flagship is. Use **Upgrades** to fit one flagship upgrade at the end of a round at a place you own. Upgrades add weight and abilities across seven paths. A full-speed course costs three times the ship’s weight. Choose **Fix now** to pay a repair bill before sailing, or let the crew work. A shooter earns new titanium equal to the repair bill for a system disabled or vessel sunk. [Upgrades, vessels and action order](docs/naval-ship-modules.md)

The strip above the map shows what you have and what your orders would earn this round. Tap **Bots and income** for the names and locations of your bots and a breakdown by outpost. Tap **Orders** beside **Ready** to review or change your plan. When ships share a place, tap the group to pick a ship or inspect the outpost. A build stays in the home port queue until you cancel it or the round ends.

A staffed island mine adds two rubies to its pile each round. A ship at your island or your lighthouse loads the pile automatically. Dock at your own port to empty the hold into your vault. Sink a vessel to take every ruby aboard. A flagship keeps its cargo when damaged. A flagship that gets past a rival port’s two shore-gun shots can raid its vault for up to two. Your vault also pays for submarines and level 3 upgrades.

There is no round limit. Vaults are checked after builds and upgrades. When someone reaches the target, the fullest vault wins. Tied captains count outposts, then share the win if still tied. The scoreboard shows vaults and cargo aboard visible ships. A three-game campaign counts wins, then total rubies delivered. [Screen and replay](docs/naval-game-screen.md) · [Balance notes](docs/naval-charts.md#bringing-rubies-home-in-simulation)

Update all phones before resuming a Last Light table. Rules 19 use a separate pairing ID to keep older phones from ending a game early. The previous version’s saved games keep completed results and unfinished voyages continue to the ruby target.

## How the code fits together

| Responsibility | Source |
| --- | --- |
| Launcher routing, lobby presence, match streams and automatic update selection | `src/main.ts`, `src/lobby/` |
| Game library, verified browser package and local tab transport | `src/library/` |
| Signal Ridge · Stratego rules | `src/games/stratego/` |
| Four Fathoms | `src/games/four/` |
| Fleet state, named places, ship holds, piles and vaults | `src/games/naval/fleet/model.ts`, `map.ts`, `rubies.ts`, `game.ts` |
| Crew transfers, sailing costs, repairs, upgrades and first mate | `src/games/naval/fleet/planning.ts`, `upgrades.ts`, `mate.ts` |
| Defensive fire, attacks, armor, sonar, captures and observations | `src/games/naval/fleet/combat.ts`, `visibility.ts` |
| Fleet orders, config and deterministic session adapter | `src/games/naval/fleet/orders.ts` |
| Portrait game, fleet dock, upgrades, replay and results | `src/games/naval/fleet/ui/` |
| Shared pass-and-play, Wi-Fi and acoustic controller, sealed rounds and saves | `src/play/table-controller.ts`, `local-room.ts`, `turn-batch.ts`, `src/net/host-session.ts`, `client-session.ts` |
| Encoded frames, independent codebook/Zstandard compression, acoustic paths and rates | `src/transport/payload-codec.ts`, `src/net/link.ts`, `acoustic-link.ts`, `rate-control.ts`, `src/modem/` |
| Local Wi-Fi pairing and binary data channels | `src/transport/wifi/`, `src/net/wifi-room.ts` |
| Signed peer release, durable chunks and transfer over either link | `src/peer-update/`, `scripts/release-manifest.ts` |
| Install status, resumable offline download and recovery page | `src/pwa/`, `src/sw-template.js` |

The host sends the seven-byte rules, seed, length, campaign and flagship configuration once. Each captain’s order then uses seven bytes for the flagship, repairs, upgrade and home port, plus one byte per vessel. The round uses the width of the largest fleet at the table, from eight to thirteen bytes per captain. Starting at turn 255, orders and reveal headers carry four extra bytes for the full turn number. Numbered reveals carry the orders in captain order and a state hash. A guest that detects a state mismatch asks for a replay. Its next receipt also tells the host which consecutive entries it still has, so a lost replay request can recover. Each phone resolves the same orders locally. Named players retain a persistent ID, so changing a name or matching a friend’s name does not change ownership.

Saved games include the order log, sealed inputs and a state checkpoint with cargo, bots, upgrades, vessels, damage timers, sightings, keeper, island and lighthouse piles, vaults, rubies aboard and game length. Recovery replays the log and verifies the checkpoint. Each phone simulates the full game and hides submerged rivals outside its sonar range.

## Connections during a game

In a sound lobby, tap **Connections**. During the game, open **Menu → Connections**. The host sees a row for each guest, and each guest sees the host. The last decoded signal shows its carrier, modulation, baud and estimated signal-to-noise ratio. The delivery count shows how many of the last eight sends received confirmation. The last send shows the attempted frequency, profile and retry number, including sends that got no reply. A quiet planning round leaves the last reading and its age on screen. The last order or update packet shows its size before and after compression. Those sizes exclude modem framing. Opening this panel uses no airtime.

## Check a table

1. Disconnect headsets, uncover the speakers and microphones, and start with two phones about a handspan apart. Set both to **18.5 kHz**. Keep the app in the foreground and use a moderate media volume.
2. Choose **Host a table** on one phone and **Join a table** on the other. Allow microphone access. Joining makes a call, the host replies, and the crew sends a receipt. The host adds a name to its roster when that receipt arrives.
3. Send a short message in each direction. Move the phones to their intended seats and add the rest of the crew. The host can check the crew again after moving seats. A roster entry records a successful check during this session.
4. If a phone misses a reply, bring the phones closer and retry. Try **17.5 kHz**, then **16.5 kHz** on every phone if needed. **19.0 kHz** is available for comparison. Retuning starts a fresh roster. If the app reports a low sample rate, switch back to built-in audio.
5. To check overlapping orders, start a four-phone game in **Play over sound**. Put the host within earshot of all three guests and leave its order open. All three guests tap **Ready** together. Each should see **Waiting for orders**. Tap **Ready** on the host and compare the round and scores on all four phones.

**Signal diagnostics** plots the latest decoded frame. The dots show equalized I/Q samples and the crosses mark the two, four or eight ideal symbols for its mode. It reports microphone and silent self-test frames separately, including header or CRC failures, SNR, preamble correlation, frequency offset and clock drift. It also shows how many symbols were lost in a fade, alongside the frame’s CRC result.

Open **Microphone and decoder** to see which sample rate, channel count and voice processing settings the microphone reports. **Unreported** means the browser supplied no value. The capture worklet sends samples straight to a dedicated decoder worker. The panel shows peak processing time per audio block, the largest backlog in milliseconds of audio, and how many blocks the phone dropped when all 16 buffers were in use. A gap discards the partial packet. When **Decoder passes** reads **2 · recovered**, the second attempt passed CRC on the original recording.

Under **Link speed test**, select a paired phone and tap **Check frequencies**. It sends two probes on each available game carrier at 300-baud BPSK. Each reply must travel back on the same carrier. Results are ranked by completed round trips, then average elapsed time. Repeat for each seat at the table. The frequency check leaves the game's automatic rate and carrier selection in control.

**Test message** reports queue time, channel waiting, waveform duration and delivery confirmation. An idle, paired sender listens for 80–280 ms. Discovery, nearby transmissions, and the other phone’s microphone turnaround can add time. One designated phone acknowledges a group message. The page names that phone. A retry uses the same message ID so the receiver shows the text only once.

**Link speed test** starts on the table’s selected frequency and uses the same rate controller, recovery frequency and retry policy as game orders. Choose a confirmed phone and tap **Run speed test**. Each of three blocks carries 64 useful bytes. A BPSK receipt identifies the block, its actual payload mode, and which blocks have arrived. The sender can change modulation before its very next block or retry. A final cumulative report can recover missing receipts. The result shows confirmed bytes per second from tap to receipt, counting each block once, plus the modulation, baud and carrier used on each attempt. Try both directions and repeat after moving the phones.

| Payload modulation | Baud | Raw bits/s | Bits/s after rate-½ coding, before frame overhead |
| --- | ---: | ---: | ---: |
| BPSK | 75 | 75 | 37.5 |
| BPSK | 150 | 150 | 75 |
| BPSK | 300 | 300 | 150 |
| QPSK | 300 | 600 | 300 |
| 8-PSK | 300 | 900 | 450 |
| QPSK | 600 | 1,200 | 600 |
| 8-PSK | 600 | 1,800 | 900 |

Ordinary data starts at 300-baud QPSK. After two clean deliveries a sender probes 600-baud QPSK. A missed probe returns to the proven setting. After a missed probe the controller requires six clean deliveries before probing again. Repeated losses step down to BPSK at 75 baud. A confirmed recovery profile becomes the starting point for the next order on that path. Both speed blocks and orders use this controller. Each direction learns independently and group reveals use the weakest active member’s profile. Discovery and explicit receipts use BPSK, with 150- and 75-baud fallbacks. The receiver acquires the baud from each burst and verifies the advertised profile in its protected header. The speed result counts unique application bytes acknowledged per elapsed second, including turnaround and retries.

The acoustic transport tries raw bytes, a shared byte-phrase codebook, standard Zstandard, and Zstandard over the codebook stream when its intermediate stream fits the frame limit. It sends the shortest encoding. Two bits in the protected header identify the encoding, including raw. Each frame decodes independently, so a lost packet never breaks a later packet’s dictionary. The bundled WebAssembly codec works offline. Signal diagnostics shows application bytes, encoded payload bytes, coding, measured baud and modulation. [Zstandard implementation](https://github.com/hpcc-systems/hpcc-js-wasm)

A fleet proposal starts at eight order bytes. With six vessels it uses thirteen. Four captains at the maximum send 54 game bytes in a reveal before the session and modem headers. Signal diagnostics reports the actual encoding and burst length for each transmission.

The carrier choice draws on published smartphone experiments in the 18.5–20 kHz band. The default targets low audibility for people aged 65 and over. Hearing, speaker distortion, cases and microphone filtering vary, so audibility and range need checking with the actual phones. [Getreuer et al., Ultrasonic Communication Using Consumer Hardware](https://getreuer.info/papers/getreuer2018ultrasonic/index.html)

## Modem and transport

- The default table carrier is 18,500 Hz. With a root-raised-cosine roll-off of 0.5, a 300-baud burst occupies a nominal 450 Hz and a 600-baud burst occupies 900 Hz. Each finite pulse tapers smoothly to zero. Bursts have 60 ms attack and 25 ms release envelopes, with a separate smooth release if the user stops mid-packet.
- Play over sound uses frequency-division multiple access for orders. The three guests can transmit on separate carriers into the host’s single microphone at once. The shared modem also supports five guest uplinks for other games. Guests listen to the host on the table carrier and a second shared frequency. The default pair is 18.5 and 16.7 kHz. Each phone remains half-duplex. The host listens across the active guest carriers, then broadcasts receipts and reveals. With the default tuning, the first two seats transmit at 19.7 and 17.3 kHz. An uplink with a neighbor 600 Hz away caps its baud at 300. Widely spaced uplinks can probe 600 baud. Modulation still adapts on each path.
- Discovery spreads unassigned callers over the band and retries on the table carrier. A guest tries a different carrier after its first missed order receipt. The host can also repeat a missed reveal on another carrier. The phones remember which paths worked. On a quiet channel the timeout covers one short receipt plus microphone turnaround. A reply already in the air gets time to finish. A guest that joins on the fallback still starts gameplay on its own uplink. A shared return slot is reserved only for guests whose orders the host still needs. When several orders arrive together, the numbered reveal can confirm all their exact bytes in one transmission. A separate seven-byte receipt identifies the received carrier and rate when a guest uses a fallback. Each retry retains the seat, turn and proposal sequence.
- The PCM peak is limited to 0.48 before the station’s transmit volume, which starts at 65%. The microphone stays on a single unmonitored audio route. Capture requests unprocessed mono audio. Unsupported sample rates produce an error before transmission.
- The receiver acquires the baud from the preamble and tracks carrier and clock drift. Header and payload use rate-½, constraint-length-7 convolutional forward error correction and soft-decision Viterbi decoding. Interleaving spreads a short noise burst across the payload. During a deep fade the receiver holds its tuning and marks weak symbols as erasures for the decoder. A CRC checks each decoded header and payload. If two receive filters decode the same burst, the modem compares signal levels over 65 ms and acknowledges the stronger carrier once.
- The table check listens on both shared frequencies. It uses addressed requests and receipts, listens before sending, gives replies priority, and retries after a randomized delay. Text frames hold up to 120 UTF-8 bytes. The receiving phone’s log shows what arrived.
- At 75 and 150 baud the receiver measures the known lead-in tone. When it indicates a frequency offset outside the first preamble estimate, the receiver compares one adjacent frequency hypothesis at the same arrival time. It retains the stronger preamble correlation. The wire format and airtime are the same.
- After a valid header and a failed payload CRC, a short packet with a strong energy spike gets one more decode from buffered matched-filter samples. The equalizer and tracking loops coast through the spike. Symbols near a plausible constellation point retain some weight and outliers get very little. The alternate pass is capped at 640 payload symbols. A packet must pass the payload CRC before it reaches the game.
- The deterministic game contract is in `src/games/contract.ts`. The host and crew session modules replicate a compact, ordered log over an injected `Link`. A short receipt confirms that the host has sealed an order. Crew acknowledge their highest consecutive reveal and can request a replay. Sessions support one shared carrier or several channels.

## Development

Use Node 22 or newer. A production build served over HTTPS or localhost enables offline installation. A physical phone needs a secure origin for microphone capture.

```sh
npm ci
npm test
npm run build
npm run preview
```

With the preview running, install Chromium and WebKit and exercise the same controls that captains use.

```sh
npx playwright-core install chromium webkit
npm run test:browser
# This separate integration check downloads the optional app from its publisher.
npm run test:library -- --external --phones=4 --background
```

These commands run the Fleet checks and reproduce the balance audit.

```sh
node --import tsx scripts/e2e-fleet.ts http://localhost:4173/ --length=short
node --import tsx scripts/e2e-fleet.ts http://localhost:4173/ --length=long --past-limit --resume
node --import tsx scripts/e2e-fleet.ts http://localhost:4173/ --wifi --players=2 --length=short --resume
npm run test:recovery # Offline Catan browser recovery with a running preview
npm run test:catan-actions # Interrupted guest rolls, 201 rounds and a restored 10-point win
npm run test:recovery -- --sound # Also exercise modem signaling with virtual microphones
npm run test:lobby # Builds two fixtures with a disposable key and tests offline relay.
npm run test:release -- --from=/path/to/archived-0.6.1 # Uses signed dist and the original Pages files.
npm run test:peer-update # Uses a publisher-signed dist
npm run test:peer-update -- --finish-over-sound
npm run test:peer-update -- --webkit-receiver
node --import tsx scripts/e2e-fleet.ts http://localhost:4173/ --audio --players=2 --length=standard
node --import tsx scripts/e2e-fleet.ts http://localhost:4173/ --audio --players=2 --rounds=2 --weak-link
node --import tsx scripts/audit-naval.ts
```

The update test installs a release in WebKit and Chromium, interrupts the download, retries it and reopens the game offline. It checks the exact HTTP ranges requested after a rename and a one-byte edit. Pass `--from=/path/to/a/published/build` to `scripts/e2e-pwa-update.ts` to check an installed release.

The peer update tests take the HTTP origin offline between two installed browsers. They interrupt a transfer, reopen both clients, switch links and launch all three games offline. The default fixture checks the exact requested ranges and verifies that neither unchanged publisher file was requested. The default run uses sound for the first chunk and Wi-Fi to finish. Pass `--webkit-receiver` to run it across browser engines. `--finish-over-sound` checks that WebKit resumes the final file over sound at the exact saved byte. Use `--from=/path/to/older/dist` to run against a previous release that supports peer updates.

The rules tests include the published opening, the lighthouse shootout, the submarine ambush and a three-game deterministic replay. Simulated lossy links isolate guests from each other and compare every round to local play. The browser audio check sends speaker PCM through separate offline Chromium and WebKit installations. The weak-link run blocks every carrier except 16.7 kHz during play. It checks the reported carrier at both ends and compares every round on both phones. Physical table results depend on the phones, speaker placement and room.

The cruise preview is published from `modem-preview`. [Open the cruise build](https://cyclicalventures.github.io/offline-games/)
