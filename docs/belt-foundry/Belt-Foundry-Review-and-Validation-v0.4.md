# Belt Foundry v0.4 review and validation
See [v0.4 design](Belt-Foundry-Game-Design-v0.4.md), [numerical study](Belt-Foundry-Balance-Study-v0.4.md), [standalone model](balance-study-v0.4.mjs), [raw results](Belt-Foundry-Balance-Results-v0.4.json). v0.1/v0.2/v0.3 are preserved immutable historical documents. Earlier physical, economic, UI, save/rejoin and conservation regression gates remain applicable except where explicitly superseded. No gameplay implementation or final balance approved.

## Latest decisions
- Exact three project modules: Warp Energy Core, Hyperspace Manifold, Warp GNC. Exactly one each on a single functional powered hull/station, including safe zone; a shared seed-specific BOM, not module count variation. Immediate victory, same-tick tie, no charge/commissioning bar.
- Robot worker theme and robotics bay BOM are proposed only; already approved workers spawn as part of quarters, physically carry goods and energy.
- Richer 19-good batch recipes and 219 raw-equivalent project quantities are candidate tuning based on toy simulation, not user-locked numbers. Ordinary recipes fixed within/across matches, project BOM changes by seed. Preserve finite supply/market constraints.
- Marginal price ladder is a recommendation to avoid cash creation via round trips, backed by actual inventory and escrow. No forced fills, no artificial tape.
- Finite initial and moving asteroid deposits and abandoned wreck stock explicit. Damage drops embedded BOM, repair consumes actual stock, final wreck mineable remainder; no resource loss on destruction and no duplicate repair salvage.

## Regression additions
1. Construction feasibility: start equal, physically accessible three basic factory materials, no self-dependent machine recipe, zero-NPC-offer exercise, all advance-module input and worker/energy routes available or a clearly labeled market-dependent bootstrap. Never implicitly mint a robot or ship.
2. Exact batch outputs: pool project requirements, ceil whole batches, preserve surplus in physical inventory. Vary project compositions at similar raw-equivalent cost, compare per-sector machine workload and accessibility rather than total item count. All 3 operational concurrently on same hull; split hull or sequential power pulse cannot win. Test simultaneous tie and saved victory.
3. Market ladder: actual escrow across all quotes, reserve each marginal unit; buy 1–8 and immediately reverse with no independent flow, no profit; repeated fills, own-order cancel, partial execution, stop trigger and capacity. Do not follow own prints as price anchor. Institution exports explicit sink only after filled order; finite funding and slack.
4. 30+ paired full-game or model seeds: compare progress at 30/35/40/45, first expansion, current-stock access, price volatility, total real trades, specialization, mining, salvage and trade-only outcomes. Do not force finish at diagnostic 90 minutes. All 120 study runs conserve checked goods and cash, but no engine claims. Model lacks full crew, energy, combat, fog, geometry, and actual simultaneous tie.
5. Retain prior v0.3 material-packet, harvesting-window, physical energy throughput, repaired BOM, save/reload resource and cargo capacity test fixtures. All still require actual build/test approval.

