# Belt Foundry host Debug

Hosts and solo players can record a Warp or Colony game offline and select one log to export or upload later. A compatible receiver accepts uploads without an account, token or paired device. The log can identify players. The upload address does not provide public access to logs. Local recording never starts an upload.

## On the phone

1. Check **Belt Foundry → Debug** before playing or **Flight menu → Debug** during play. On devices with no saved choice, local recording now starts automatically for host and solo games. Let everyone know before starting a match. Previous versions erased the preference when you chose Off. On the first upgrade, that old Off looks the same as no choice, so switch it off once more to keep it off. Existing saved choices are preserved. Switching off leaves saved logs intact. If storage access fails, recording stays off. After a log write failure, free space and switch recording off and back on to retry.
2. **Record host & solo games** remembers the preference on this phone. The lobby and flight menu disclose what is recorded and that the host can manually export or upload. A joining guest receives the disclosure flag only. Older clients that cannot show the notice disable recording for the host while still allowing play. Guests cannot view, export or upload the host's logs through the game.
3. Select a log. Check the listed size, tick range, last confirmed save, checkpoint, per-seat sequence numbers and gap warnings. **Export** downloads a gzip NDJSON file, including when offline. **Share** opens the device chooser on a second tap where supported. Treat the file as private. A replay can reveal the whole map and other players' hidden information.
4. Check the selected match, destination and data notice. Player names, the map, ships, actions, combat, visible IP addresses or hostnames and host device details can be included. Tap **Upload** to send that log. Progress shows preparation, compressed size, elapsed time and receipt verification. **Cancel** stops the request and keeps the local log. The server might have saved the file before cancellation or loss of the reply.
5. Tap **Retry upload** to send the same data again. The app saves the exact byte count and bundle ID before sending. It never retries automatically. A verified receipt covers only those bytes. Expand **Receipt** for the complete ID. If play continued after the first attempt, **Upload updated log** sends a new copy only when you tap it.
6. **Delete** requires confirmation and removes this local log only. Deleting the active recording switches recording off. Deleting the game save leaves the log intact. Browser eviction or clearing site data can erase both. People with access to the same browser profile outside guest play share that local trust boundary.

### What the host records

Each recording contains identifiable in-game names, connection information and private game actions. Format 2 uses canonical UTF-8 JSON with one object or array per line. The header contains the build, schema, rules, mode, seed, practice flag, minutes, host role, seat kinds and company/player names, starting tick and timestamp. Events start with simulation tick, wall-clock milliseconds and a tag.

| Tags | Information retained |
| --- | --- |
| `map`, `station`, `zone`, `spawn`, `region`, `site` | The original map catalogue when available, with stations, colony, quasar, zones, start poses, field names and every asteroid or wreck. Site rows carry position, heading, radius, pivot, grid, stock by good and, for a live opening, motion and per-cell quantity overrides. Map source 2 means the game's original catalogue, 1 a live opening without that catalogue, 0 only the later observed world. The last map value indicates whether the fleet was seen at the actual start. |
| `ship`, `part`, `shipEnd`, `course` | Real ship names, owner, pose, velocity, pivot, observed module layout, health, power, materials, cargo slots and build ghosts. First observations include a fleet inventory. Subsequent summaries track changes to motion, destination, solver steering, braking and route length. A first observation partway through a save is the fleet at that tick. |
| `order`, `ai`, `refusal`, `error` | Tick-indexed validated human and AI actions, including moves, refits, ship and blueprint names. Human order rows include seat, sequence and journal index. AI rows are observations with zero sequence and index. Outcomes carry acceptance or a reason and numeric effects. Protocol refusals use a seat and code. Retransmissions do not add a second command. |
| `module`, `shot`, `hit` | Builds, moves, removals, completed repairs, destruction and fragments. Shot rows track observed weapon and result. Health changes carry attacker seat where known, victim, ship, module, HP before and after, position and destruction flag. An HP increase records repair work. |
| `economy`, `output`, `transfer`, `transferEnd`, `fill`, `town`, `project`, `notice`, `end` | Cash, holds, incoming goods, changed gathering and production counts by resource, actual transfer progress, fills with quantity and price, passenger deliveries and fares, settlement, project progress, selected alerts and result reason and winners. Goods are indexed in the matching build's GOODS order. A transfer disappearing alone does not prove delivery. Consult its actions and completion notice. |
| `network`, `link`, `pause`, `device`, `peer`, `timing` | Link and pause changes. Host browser family and major version, reported OS family and major version, coarse device class and installed display mode. Roughly every ten seconds and on a new game route, selected game peer endpoints, RTT in ms, bytes sent/received, packets sent/received and queued bytes. Timing samples include steps, aggregate and peak step microseconds, elapsed milliseconds and hull count. |
| `start`, `saved`, `resume`, `limit`, `close` | Journal boundaries and per-seat last sequences, confirmed save and checkpoint ticks, prior durable log tick and previous close status on resume, first batch rejected for size, and clean recording stop. |

Each peer row holds guest seat, route, local host endpoint, remote peer endpoint and performance counters. Each endpoint is `[observed address, port, candidate type, protocol, address kind]`. Address kind is `ip`, `hostname` or `hidden`. A hidden address is null. An unknown port is zero and a missing counter is -1. A relay address identifies a relay. A browser may show a local hostname, hide addresses or omit the pair entirely. Only the selected pair of the existing game connection is observed. There is no DNS lookup, candidate gathering, active probing, STUN scan, extra peer connection or attempt to recover hidden addresses. The receiver never derives or overwrites game metadata from the later HTTP connection.

The recorder excludes raw SDP, pairing and authentication material, installation and match identifiers, full user-agent strings, arbitrary page addresses, unrelated networks, chat, browser logs and exception messages. Display names use the game's 24-character bound. Unsafe control characters, markup, URL schemes and obvious credential patterns are rejected or replaced by a fixed label. Avoid putting secrets in a game name. The UI escapes displayed names. The log does not identify hardware by fingerprint, and a guest's browser or OS is not inferred.

## Coverage, storage and replay

The authority keeps its existing durable game journal. Marks occur every 10 ticks and full game checkpoints are requested every 150 ticks and at exact saves. Debug attaches after game restoration and records those boundaries, without copying the game state on every tick. It batches asynchronous writes on committed commands, periodic saves, checkpoints, link changes, selected errors, batch size and clean stop. One write is in flight, with a bounded queue and a separate initial catalogue. Errors stop recording, raise a warning and never gate a game tick, receipt or save. If the game's own save fails, the existing game safeguard still applies.

The separate IndexedDB database `belt-foundry.debug.v1` atomically stores its catalog and chunks. It counts the exact UTF-8 payload, up to five files of 25,000,000 bytes each, at most 125,000,000 payload bytes plus browser database overhead. A sixth log replaces the least recently updated one, including any pending upload. Export important files before then. With a usable quota estimate, the app leaves 8 MiB beyond one full log for saves. Browser estimates are not a disk guarantee.

The recorder never discards the opening or shifts the replay window inside a retained file. Before the limit, it stops at the last intact batch and reserves space for a `limit` row containing the first attempted omitted batch tick. It cannot know the final tick of later unrecorded play. A crash or write failure can leave an unknown tail. Resume records the last observed tick and actual game restore tick. Gaps can also represent a rewind or a period with recording switched off. The UI shows the latest interruption and the file keeps every resume. A clean stop can precede the end of the game. Only `end` shows an observed game result.

Use the matching build and a private, verified file on a trusted analysis machine.

```sh
node --import tsx scripts/belt-debug-replay.ts /private/path/to/selected.ndjson.gz
```

The tool generates a match from the seed and options and reruns human orders. AI is recomputed, never replayed as a second set of inputs. It checks actions and outcomes through the last confirmed journal marker and reports accepted, rejected and unconfirmed counts, per-seat sequences, checkpoint, durable tick, gaps, open tail and size limit. Recording midway through a match, missing commands, incompatible rules or divergence can prevent deterministic replay. The local replay tool limits analysis to 100,000 ticks, 20,000 human actions and 120,000 journal markers. The receiver never runs the simulator. Saved observations remain useful even if exact replay is unavailable. Network timing and missing events are not reconstructed.

## Receiver review and verification

Online uploads need a browser with Ed25519 Web Crypto and a compatible receiver. Older apps can still use their previous credentials with a compatible receiver. If a previous receiver refuses uploads without a token, keep the file and retry after the server update. A busy server can specify a minimum wait. Offline export remains available. See the [operations checklist](../../ops/belt-debug/README.md) for the separate receiver setup and private retrieval.

Run the following serially using installed dependencies and synthetic fixtures only.

```sh
export GOMAXPROCS=1 RAYON_NUM_THREADS=1
node_modules/.bin/tsc --noEmit --singleThreaded
npm test -- --maxWorkers=1 --testTimeout=60000 tests/belt-foundry/{debug,debug-receiver,authority,phones,party,older-save,resilience,market,wire,delivery,combat,colony/settlers-replay}.test.ts
node --import tsx scripts/e2e-belt-debug-storage.ts
node --import tsx scripts/e2e-belt-debug.ts
node --import tsx scripts/e2e-belt-debug.ts --webkit
```

The Chromium test force-kills the browser process group without lifecycle callbacks and reopens the profile offline from the service worker. It checks the durable map, names, fleet, accepted sequence range, replay and omitted suffix. It cancels a request, loses the next reply after durable persistence and kills the browser again. An explicit retry after a further append verifies the original bytes and signed receipt. A synthetic peer fixture moves from direct IPv4 and IPv6 to a local hostname and TCP relay and then to hidden addresses. Posting the result from two different simulated HTTP networks must preserve the original bytes and yield one receipt. Other checks cover a Debug-only quota failure, actual IndexedDB, guest controls, disconnects, recovery, bounds and tampering. Desktop WebKit uses a clean offline page reopen in touch viewports. These tests do not establish behavior on a physical iPhone.
