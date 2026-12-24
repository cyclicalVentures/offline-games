# Belt Foundry — v0.3 review and validation companion

Status: consolidated design review, not implemented or playtested. See [v0.3 specification](Belt-Foundry-Game-Design-v0.3.md). The v0.1 and v0.2 documents remain immutable historical snapshots. The v0.1 12-good, 404-raw project economics and fixed-yard recovery assumptions are superseded.

## Decisions audit

| Review decision | v0.3 location | Status |
|---|---|---|
| Equal starter miner, starting grants | 1–4 | Agreed; grant values provisional |
| Own protected zone; finite asteroids; rare outside | 2–3 | Agreed; exact geography/reserve ratios open |
| No fixed shipyard, build alongside parent, paired airlocks | 4, 6 | Agreed; bootstrap and transfer details test |
| Command modules, per-module damage, no automatic elimination on last command loss | 2, 4 | Agreed; final defeat/recovery predicate open |
| Corridors walkable, armor solid, physical crew/ONI priorities | 4–5 | Agreed |
| Quarters provide workers | 4–5 | Agreed; counts/attrition open |
| Free reactors; worker-carried energy; capacitors; no fuel | 4–5, 7 | Agreed; buffers and cadence provisional |
| Functional adjacency, no dedicated engine rooms in v1 | 4 | Agreed |
| Simplified movement, mass and propulsion layout, final pose | 3–4 | Agreed; tuning open |
| Stations permitted, same modular construction | 4, 8 | Agreed |
| Damage releases material; repair replaces it; destroyed remainder mineable | 4–5, 12 | Agreed; thresholds provisional |
| Moving finite asteroid arrivals | 3, 6, 9 | User proposed; arrival/intercept details provisional |
| Prototype interstellar jump drive theme | 8 | Proposed, not locked |
| Steel directly consumed by fictional projectiles, sensor modules | 4, 7 | Agreed; abstract game-only roles |
| Stellium; navigation requires radar; sector/tier factories | 7 | Agreed anchors; exact ratios and factory assignments provisional |
| Manual fleet routing, end heading, live ghost, finite waypoint queue | 3, 10 | Agreed; gesture thresholds and group mode proposed |
| All goods tradable; physically backed order book, capped depot | 6–7 | Agreed |
| Quant, market makers and finite institutional demand, industrial AIs | 7, 9 | Agreed architecture; liquidity/budget/cash/sink parameters open |
| Megaproject on any one ship, within safe zone allowed; shared seeded variant | 2, 8 | Agreed; exact project recipes, commissioning open |
| Stylized 2.5D original art, phone readability, technical drilldown | 10 | Agreed; mockups/profiling needed |
| Authoritative host on phone, bots and market offline, shared launcher | 11 | Agreed; existing network limitations remain, test physical devices |
| Full repo docs before implementation | 12–13 | Design-only, no code authorization |

## Revised resource feasibility regression

Illustrative ratios only: one unit of each indicated input produces one output; no numbers are design-locked. Raw-equivalent order (iron, copper, silica, ice, carbon, Stellium).

| Commodity | Raw-equivalent vector |
|---|---|
| Steel | (1,0,0,0,1,0) |
| Wire | (0,1,0,0,0,0) |
| Wafer | (0,0,1,0,0,0) |
| Coolant | (0,0,0,1,0,0) |
| Polymer | (0,0,1,0,1,0) |
| Structural truss | (1,0,1,0,2,0) |
| Control assembly | (0,1,1,0,0,0) |
| Motor | (1,1,0,0,1,0) |
| Battery | (0,1,2,0,1,0) |
| Radar | (0,2,2,0,0,0) |
| Heat exchanger | (1,0,0,1,1,0) |
| Reactor core | (2,1,1,1,2,1) |
| Navigation array | (0,4,5,0,1,1) |

Illustrative project-count diagnostic, not a selected variant: 30 truss + 15 control + 10 core + 8 navigation = (50,57,95,10,88,18), 318 raw units; programmatically checked. Alternative navigation dependency radar + battery + truss + Stellium would instead expand to (1,3,5,0,3,1); this is a proposed trade-off, not accepted recipe. Expand again once final numbers and seed recipe are chosen.

At each meaningful irreversible stock change calculate optimistic remaining obtainable raw vector (remaining reserves and explicit bounded imports, real existing stock, maximally recoverable wreck stock, partially built modules/WIP only if genuinely recoverable). Count existing recoverable embedded module BOM once, not as stock simultaneously; exclude intentional irreversible exports/consumption and departed unmined deposits. For each contender subtract its own installed project quantities from remaining need only once, excluding the same installed materials from shared available pool. Escrow not extra physical stock. If all contenders have deficiency in at least one dimension even against optimistic upper bound, completion cannot occur without changed rules; offer voluntary concession/draw, never forced time end. Passing this test is not sufficient: access, irreversibility, market liquidity, affordability, and actual production/crew/transport must still work.

- Illustrative full blueprint supply (50,57,95,10,88,17) is short one Stellium even if total most other stock is abundant.
- A real one-unit unmined reachable or finite import reserve prevents declaring global exhaustion, not a guarantee that every player can afford/access it.
- If exact final unit is irreversibly lost/exported, warning valid if every open project is blocked. Test separate supply paths under control of competing faction and no guaranteed NPC offers.
- Set finite export budget below actual available slack. Example 500 iron-equivalent attainable, 320 needed for viable project plus expansion => at most 180 total irreversible export/loss allowance in this diagnostic. 220 committed exports may invalidate feasibility; compute exact recipe/seed reserve and loss scenarios. Rare indispensable material exports may need restriction; moving asteroid arrival streams add explicit import opportunities but current accessibility still needs testing.

## Matching and conservation fixtures
- Asks 20 steel at 10, 20 at 11, buy 30: pay 310, average 10.333..., last 11, 10 units remaining at 11. Escrow 330 releases 20 on complete fill. No price/tape from quote creation or cancellation. Stop IOC can fail; STOP-LIMIT may stay open.
- A market-maker with 60 steel and 200 credits can post no more than 60 aggregate steel asks (less reservations) and at most 22 bids at 9 with no other reservations. Actual aggregate capacity and cash across all books checked; self-match rejected and no same-owner wash volume.
- Industrial ship physically carries stock; financed export bid fills only against delivered goods, export removes exactly acquired inventory via explicit sink. Finite new import stock/cash recorded from named reserves; no price-only news-driven shocks. Replay snapshot and order receipts; conservation and exact fills across duplicates and retries.

## Physical and UI acceptance
- Parent-owned stock → paired airlocks → worker carry → foundation/installation; physically connected graph only. Verify first airlock bootstrap, cancel, unreachable worker, disconnect while crossing, partially built hull save, launch and parent loss. No duplicated workers/cargo, no free hull, no unrecorded WIP. Command disabled with surviving reachable resources allows repair. Quarters spawn once; no fuel requirement; local energy depletion pauses rather than loses WIP; physical energy packet ownership persists across reconnect.
- Explicit ghost at position/orientation from touch anchor and drag direction; multiple numbered waypoint markers, undo last, clear/override, finish queue and stop without infinite repeating. Test camera gesture separation, input thresholds, 568×320 and 844×390 layout, actual phone target sizes and technical overlays.
- Two humans and industrial AI all eligible, same per-seed blueprint disclosed, all project modules on same functional hull; trade-only victory with physical delivery, no unavoidable gate monopolized by one faction; cash and materials conserved. Local host simulation only, correct seat/identity and versioned save; hidden fog/private stock filtered, both-phone disconnect requires reconnect/pause, no fake resume.
- Full simulation/playtests required: ≥30 varied deterministic seeds for pacing/dominance, ≥6 novice pilot UX trials, actual device profiles, bot and human win fixtures. 30–45 minutes is aim, not cap; 60-minute diagnostic threshold never ends match. No claim these tests have run yet.

## Evidence sources
The spec links official EVE, X4, Prosperous Universe and Offworld references. Cosmoteer [resource catalog](https://cosmoteer.wiki.gg/wiki/Resources) informed the material-module discussion; Istrolid [developer notes](https://blog.istrolid.com/blog/istrolid-update-0.46.9-part-updates.html) confirm ordered queue and line movement inspirations. All proposed game art/assets should be original, all combat abstract fiction. No third-party source used as an instruction to change project code.

## New focused v0.3 fixtures (arithmetic, not game tests)

- **Damage/repair conservation:** module contains 20 steel. Damage releases 5, embeds 15; collect 3, loose 2. Repair with separate 5-unit stock restores embedded 20. Destroy leaves mineable 20, old loose 2, previously collected 3 = 25 total, exactly initial module and repair stock. Destroy before repair yields 15 wreck plus released 5. Snapshot at each transition; no duplication due to repeated hits or salvage rounding. Cargo/WIP and module BOM tracked independently.
- **Physical energy throughput:** illustrative packet 12 energy, worker speed 2 tiles/s, pickup/delivery 2 seconds total, reactor 8 energy/s, factory demand 6 energy/s. One-way paths 2/8/14 tiles yield ideal cycles 4/10/16 sec and 3/1.2/0.75 energy/s per worker. 2/5/8 workers required respectively before congestion. Four long-path (8-tile) workers deliver at most 4.8/s despite surplus generation. Local capacitor smooths bursts, not sustained deficits. Distinguish carried energy from tradable Battery construction good; persistent one-location packet ledger. No arbitrary adjacency boosts.
- **Station and movement:** build foundation/airlocks, access, quarters, power, command and factory without thruster; verify stationary processing and same-hull victory eligibility. Retrofit propulsion; do not duplicate stock/crew. Check that differing cargo load and propulsion layouts affect simplified game movement, a target ghost and explicit finite queue remain usable, and no navigation is silently repeated.
- **Moving asteroid:** seeded 20-unit deposit, exit in 180 sec, effective delivered rate 6/min. Reach in 110 sec gives upper bound 7; 170 sec gives 1. Show ETA and estimated accessible harvest versus nominal deposit, accounting for limited cargo/power/contenders. Explicit spawned stock adds import ledger; off-map unmined remainder exits. Intentionally miss first arrival, ensure later *reachable* source or actual market offer exists. No claim of precise balance, arrival interval or automatic interception implementation.
- **Shared storage candidate:** 20-unit hold contains 12 ore, 4 steel, 4 other. Retain 4 ore; reserve space for steel without evicting occupied stock. Toy 2-input/1-output batch consumes 2 ore, opens capacity, reserves 1 output slot, delivers to 19/20. A competing transfer cannot use reserved space. Save mid-route/cancel; material remains in exactly one location; actual recipe and quotas unconfirmed.
