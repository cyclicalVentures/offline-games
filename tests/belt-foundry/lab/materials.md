# Material logistics

This branch starts at the signed 0.22.3 commit `32d72579abfcd6d3feda5e3a11a63c3cb981a591`. It leaves release metadata and the bulk-buy flow alone.

## Player controls

* **Systems → Share spare materials** controls donations from this ship. Sharing starts on, including in older saves. Turning it off leaves manual transfers available.
* **Construction → Queue missing parts** borrows one named fabricator for the committed plan. The host checks the current plan and machine again. The materials breakdown includes ingredients for full batches. A lower-tier fabricator can prepare the ingredients it knows. If it cannot make the final product, the panel names the tier needed to finish.
* **Pause queue**, **Resume queue** and **Cancel queue** control that job. An existing batch finishes before retooling. Changing a recipe or target manually takes control of that machine. A replacement refit or cancellation ends the old queue. If the queue ends normally, the manual recipe and its stock target resume with the ordinary changeover delay.
* Construction and repairs still use their existing jobs. Powered fabricators can request what the next batch lacks. Guns and interceptors fetch steel from outside during combat. Each bot carries at most five units. No action orders goods from the market. Rivals have the same collection rules and access to commands. Their strategic choice of recipes stays unchanged.

## Accounting and recovery

Bot jobs are the physical reservations. The host rebuilds them from the saved jobs and checked transfers. Each assignment debits the same claims used by storage, market and construction. The donor's own commitments are checked again at pickup. If the link fails, a bot with cargo must walk or fly to storage or drop the goods under the usual rules. The original launch site remains reachable from the builder's airlock while finishing a new ship.

Each queue tracks its site, manual settings, pause state, batches finished and whether an earlier batch is running. The host recalculates the bill from unfinished rooms, existing stock, incoming deliveries, eligible nearby supplies and the active batch. Sites in reach of the same exchange divide prepaid freight in hull order. Physical pickup waits for landing. Manual targets can hold up an otherwise ready queue. Disabled machines, inaccessible stores and missing raw inputs still require player attention.

## Integration

The new host commands are `queueParts` and `setSharing`. Only the owner sees the breakdown and settings. The branch leaves release and simulation rules identifiers unchanged. Use matching builds for testing. Integration needs a distinct simulation rules identifier so older builds can distinguish the new commands and simulation behavior when pairing or replaying a journal.

## Reproduction

Run one command at a time from the repository root in Bash.

```sh
node_modules/.bin/tsc --noEmit
node_modules/.bin/vitest run --maxWorkers=1 --no-file-parallelism --testTimeout=60000 tests/belt-foundry/{material-logistics,airlocks,new-ship,build-completion,core,crew,changeover,fabricators,stacks,capacity,storage-rooms,cut-ship,storage,authority,wire,combat,supply-line,energy,materials,stations,older-save,older,old-rooms,stuck-bot,chain,refit,limit-status,freight,delivery}.test.ts
node --import tsx scripts/e2e-belt-foundry-materials.ts
node --import tsx tests/belt-foundry/lab/materials.mts
```

The touch test loads a starter with committed construction from the browser's save store. It uses the normal controls in Chromium at 568 × 320 and WebKit at 844 × 390. The guest tests exercise the real host and guest sessions in both modes, including a host restart and reconnection.

The profile runs 600 normal ticks per mode with eight industrial ships, a starter and 330 bots. Four ships receive steel inputs, each with a committed storage room and three manually configured fabricators alongside its queue. Four ships supply ore. Every second tick includes generating the owner's view. The profile checks resource balances and company tallies every 50 ticks.

## Verification on the shared VPS

On 2026-12-27 with Node 22.22.1, all 368 tests in the 29 suites above passed serially, including 18 material logistics cases. TypeScript and both touch tests passed. Both profiles finished all four rooms and passed every conservation and tally check.

| Mode | Peak simultaneous collection jobs | Steel made | Rooms built | Wall time p95 per tick | Main thread CPU p95 per tick |
| --- | ---: | ---: | ---: | ---: | ---: |
| Warp | 48 | 216 | 4 | 18.81 ms | 18.00 ms |
| Colony | 48 | 216 | 4 | 16.50 ms | 16.00 ms |

The normal tick interval is 100 ms. These are single runs of the host simulation and one owner's view. They exclude network latency, rendering and device performance. Shared host load can affect timings.
