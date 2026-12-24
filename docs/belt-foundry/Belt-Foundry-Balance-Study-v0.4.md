# Belt Foundry — numerical balance study (v0.4)
December 25, 2026 · Research model only; **not the gameplay implementation**. No parameter is final without playtesting. Three independent review tracks (BOM, market, scarcity) informed two stages of analysis. See [integrated spec](Belt-Foundry-Game-Design-v0.4.md).

## Result
The first one-input/one-output sanity check had a 224 raw-equivalent project and 1,000 aggregate supply draws; it did not model competing firms. Kenneth asked for richer dependencies and actual interactions. We replaced it with the batch-yield 19-good DAG in section 7 of the v0.4 spec, and a time-stepped prototype with five competing industrial companies. The old 224/318/404 figures must not be treated as costs under this new DAG.

| Setting, same 30 seeds/rotated policies | Finished by diagnostic 90 min | Finished ≤45 min | Median among finishers | Median actual trade volume | Median exported goods |
|---|---:|---:|---:|---:|---:|
| 271 raw, initial calibration | 4/30 | 0/30 | 79.0 min | 62 | 1 |
| 271 raw, starter kit + better logistics + demand-aware mining | 22/30 | 9/30 | 52.3 min | 119 | 0 |
| 219 raw, same absolute map and improved parameters | 30/30 | 26/30 | 35.7 min | 161 | 0 |
| 219 raw, funded export contracts + AI response | 30/30 | 21/30 | 36.5 min | 307 | 44 |

Last row P10/P90 first finishes 33.3/52.7 min, wins salvage 16, integrated 6, manufacturer 8. Miner-only and trader-only never won; these heuristic policies remain too weak. The 90-minute censor is a diagnostic, not a game timer. All 120 trials closed per-good and cash ledgers and had no negative checked inventories. This is not proof of gameplay, market or strategy balance; it is useful rejection evidence against the slow first proposal.

## Recommended starting project
Exactly one of each, not a diversified list of structures:
- Warp Energy Core: 3 reactor cores, 2 heat exchangers, 2 batteries, 2 controls.
- Hyperspace Manifold: 6 trusses, 1 reactor core, 2 heat exchangers, 3 motors.
- Warp GNC: 3 navigation arrays, 2 radar, 3 controls, 2 batteries.

Together, integer-rounded pooled batches require 54 iron, 36 copper, 48 silica, 14 ice, 60 carbon, 7 Stellium = 219 raw. 124 actual batches, ideal 22.83 aggregate machine-minutes. The earlier rich 271 variant has 156 batches / 28.77 ideal aggregate machine-minutes and raw vector [63,46,63,16,75,8]. A heavy 362-raw case requires 207 batches; defer until faster industrial scaling is proven. Keep seed-specific quantities within a narrow workload range and vary composition. Do not change ordinary factory recipes between matches. All three project modules simultaneously operational on a single hull triggers instant victory, no commissioning.

## Candidate technology and expansion BOM
Worker bots are a proposed theme rather than locked. Under richer recipes, a 2-worker bay has 4 steel + 2 polymer + 2 motors + 2 controls + 2 batteries, expands to 26 raw and 13 isolated batches. Scale room structure efficiency with size; retain proportional bot components. No Stellium for basic industry.

| Factory | Candidate BOM | Raw equiv isolated |
|---|---|---:|
| Basic Metalworks | 2 steel + motor + control | 16 |
| Basic Chemical | 2 steel + polymer + control | 12 |
| Basic Electronics | 2 steel + wire + control | 12 |
| Advanced Mechanical | 3 steel + 2 polymer + 2 controls | 12 |
| Advanced Electronics | 2 steel + 2 wire + 2 wafers + 2 controls | 15 |
| Advanced Systems | 2 trusses + 2 controls + HX | 27 |

Shared batch surplus means joint six-factory build costs 59 raw / 27 batches, with 2-bot bay pooled 83 raw / 39 batches. Self-bootstrap trap: no advanced machine should require its own product as a prerequisite. Specific starter amounts 6 steel + motor + 3 controls + polymer + wire exactly cover three basic factories; add actual first foundation/airlock stock in real game. Improved prototype grants separate second-mining-capacity kit (7 steel, 3 polymer, 3 motors, 3 controls, 2 batteries, HX); models capacity expansion as aggregated one module/ship, not a complete costed physical hull. All five receive same stock; players may choose to spend or sell it, no extra materials magically when building. The full-game BOM must include actual hull, bot/energy and docking costs. Four starting bots candidate, actual rates and dimensions open.

## Market candidate and important exploit
Batch recipe reference price recursively = ceil(1.28 × input value / batch output). Reference raw Fe/Cu/Si/ice/C/Stellium = 6/8/8/4/6/30. Revised processed steel 11, wire 6, coolant 4, polymer 9, wafer 10, control 27, truss 27, motor 40, HX 52, battery 29, radar 88, core 320, nav 408. Actual prices are executed orders, not these anchors.

Original candidate 250 credits/contender; maker cash 600, 114 physical items, cap 180. Improved 350 starting credits, maker cash 1200, cap 300, 1.5× finite starting goods (explicitly counted). Quant account 300 credits, public independent price observation. Maker quotes per-unit across an inventory-dependent marginal curve, bounded by actual free inventory/cash/depot capacity, not fabricated liquidity. Reference midpoint m(x)=ref×clamp(exp[0.4(T−x)/max(T,2)],0.5,2). Ask ith unit at ceil(m(q−i+0.5)×1.06), bid at floor(m(q+i−0.5)×0.94). Uniform batch quote followed by whole-quote repricing would let player buy, then sell back after inventory changes for free profit; marginal ladder gives same reference threshold on reversal but unfavorable spread. Verify no risk-free reverse trade without independent flow. Full game still requires resting order persistence, IOC/slippage, stops, retry/idempotence, anti-self-trade and proper continuous matching. Prototype rebuilds finite quotes each 10s tick, reserves available cash and space during matching; no stop-order simulation.

Institutional improved contracts: minute 5: 24 steel at 1.65×reference; minute 14: 12 control at 1.6×reference; minute 24: 8 battery at 1.6×reference; expire 14 min after posting. Finite funded bids only, goods exported only upon actually paid fill. Industrial policies prioritize supply opportunistically while protecting project BOM. Median 44/44 goods exported in this diagnostic setting. No project-critical Stellium export in this study. Real generation must reserve enough feasible future supply, not just count a posted order as removed inventory. Future goal: market-only and mining-only can realistically win some seeds without artificial subsidies or compulsory self-production.

## Mining / access / scarcity
Model each contender's private deposit per basic resource ~25% of 271-raw project vector, no Stellium. 3× shared raw initially; improved 3.5× split among 3 patches. Starting maker and grants counted as real supplies. Abandoned refined wrecks explicitly seeded (8 steel, 4 control, 4 motors, 2 batteries), not generated from destruction; destroyed player materials only redistribute. Baseline 24-unit cargo, 12 raw/min, unload 36/min, travel 2–5 ten-second ticks outbound plus loaded return. Improved travel 2–3 ticks, extract 18/min, same cargo/unload, transfer proxy 16 units/tick, base cap 240; actual workers and travel will change these rates. First-generation moving rock every 3.5 min, 36 units, improved every 3 min and 40 units; finite arrival at a random raw good and expiry 5 min later. Prototype approximates reach and time window, not continuous physics. Base transfer assumes attached station/depot access, not full airlock geometry. No automatic repeating navigation in actual player design. Model AI cycle mining→return→unload is explicitly an AI policy only. User-directed navigation remains as specified.

## Reproduction and limits
[Run script](balance-study-v0.4.mjs) with Node.js: `node balance-study-v0.4.mjs 30 > results.json` from this directory. [Raw run results](Belt-Foundry-Balance-Results-v0.4.json). Reproduced in independent local Node run; 30 matched seeds for each scenario; all results exactly match the recorded summary. Source is an isolated research tool, not imported by the game.
- Tick is 10s; short batch durations rounded up to next tick. Finite stocks, travel and unload, bounded base/depot, physical job states, actual bill of material consumption, production output, exported goods and cash settlement; use stage-by-stage ledger checks.
- No individual crew path/energy packet constraints, detailed collisions, hull building geometry, full combat, player-created salvage events, continuous final power functionality, stop orders, persistent order book, multiplayer networking, or same-tick tie test here. Actual game must satisfy those separately; simulator records the first completing AI in order if simultaneous, not implementation tie rule.
- Agent policies are simplified heuristics, know the toy shared deposits, and not optimal, human or fog-constrained. They approximate market-only or mining-only strategy rather than establish impossibility of legitimate wins. Policy rotations share random seeds, initial absolute map for lite vs heavy; not fully factorial causal isolation of every parameter since improved setting changes multiple factors.
- Do not call game balanced based on these results; conduct paired sensitivity on individual bootstrap, extraction, maker depth, exports, logistics and BOM variables, inspect time-to-first expansion, market spread/fills, actual reachable rare supply, targeted salvage and path/energy bottlenecks. Test play on phones with both humans. Preserve no hard cap and no forced fills.
