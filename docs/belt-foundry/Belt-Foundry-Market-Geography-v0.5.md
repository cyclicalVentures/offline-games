# Belt Foundry v0.5 — specialization and geographic market incentives
Follow-up research December 25, 2026. [Integrated specification](Belt-Foundry-Game-Design-v0.5.md). Preserve [v0.4 baseline](Belt-Foundry-Balance-Study-v0.4.md), its source and results. This is separate provisional research and confirmed design direction, not a game implementation.

## Accepted direction
- **Comparative advantage:** geographically concentrated complementary resources, e.g. iron/carbon, copper/silica, ice, plus scattered premium Stellium, geographically separated with meaningful travel cost. Guarantee private basic bootstrap resources and alternative valuable-resource access; rich shared clusters and moving arrivals are contestable. Same final three-module objective. Useful opportunities for nonmandatory combat include contested mining and finite recoverable refined wrecks; fighting consumes game resources/time and does not mint supplies.
- **Economies of scale:** a larger factory or cargo/robotics room can share real construction overhead, process bigger batches efficiently, keep machinery utilized and reduce logistics waste. No arbitrary neighbor bonus, no automatic advantage when capacity sits idle. Candidate capacity tiers and fixed costs, not finalized numbers.
- **Staggered demand:** different expansion strategies and project module order, real funded finite external procurement contracts scheduled at different times and commodity-specific, not universal synchronized demand. Keep identical shared seed-specific final project BOM.
- **Combat roles** (game fiction only): light cannon, heavy cannon, light beam, heavy beam, projectile interceptor, light shield, heavy shield. Cannons/interceptor consume steel directly; beams/shields consume delivered energy. No new ammo commodity or disruptor initially. No real-world weapon information or implementation.

## Measured toy economy follow-ups
All runs use the v0.4 richer recipe graph and funded 219-raw project setting. Check exact outcome for each seed, not just median. Diagnostic minute 90 censor only. No full game physics, crew/power, damage or actual player strategies.

### Supplier diagnosis (six matched seeds)
Baseline zero reactor core/navigation array fills across six runs; highest-level resources were not circulating. A manufacturer supplier policy sells some core/nav while cash constrained and a trader gives these acquisitions priority. At 350 starting credits: seven core/nav traded, six trader buys, no trader victory. At 900 starting credits: three traded, two trader buys, no trader victory. Sample small, policy and capital not separately isolated; money alone does not guarantee liquidity. Give genuine supplier archetypes incentives to sell advanced goods under funded demand; no forced fills.

### Geometry (twelve paired seeds; supplier policy)
Preserve same total starting shared stock vector; each common resource 70% in one rich cluster and 15% each in two alternate clusters, radial seat offsets approximate travel, not actual map. Stellium split across separate routes. Distance added per circular seat separation in 10s ticks.

| Layout | Finishes ≤90 | Finishes ≤45 | Median time among finishers | Median traded units | Advanced core/nav trades | Trader core/nav buys |
|---|---:|---:|---:|---:|---:|---:|
| Uniform | 11/12 | 8/12 | 38.83 min | 339 | 15 | 13 |
| Hot +2 ticks | 12/12 | 11/12 | 33.17 min | 260 | 13 | 9 |
| Hot +4 ticks | 11/12 | 10/12 | 36.67 min | 296 | 15 | 14 |
| Hot +6 ticks | 12/12 | 10/12 | 40.5 min | 341 | 17 | 14 |

Concentration alone reduced trade in this model; meaningful regional access cost partly recovered it. At +6 ticks there is only a small increase over uniform, not proof of trade incentive. No pure trader victory. AI must compare actual executable offers against alternative mining/production time and capital expenditure. All ledgers conserve checked material and cash.

### Starter-kit specialization diagnostic
At hot +6 travel, keep same raw starting stock but put the two other factory kits' materials into maker depot and grant equal reference value in cash; each contender starts with one region-associated basic factory material kit instead of all three. Full kit baseline 12/12 completed, median40.5 and341 traded; one-kit case 4/12 completed, median39.3 among finishers and219 traded. No forced starting-sector restriction. Real scale advantages are better than depriving bootstrap reach. All ledgers conserved.

### Scale and module coverage
New batch graph: one two-bot bay (4 steel,2 polymer,2 motor,2 control,2 battery) costs 26 raw and leaves surplus; two isolated batches cost52, pooled cost47, 9.6% saving with no arbitrary buff. Robot theme still proposed. Large factory example (not tested): standard 14 raw, two standard28 raw, larger22 raw with 2× nominal same-recipe throughput, ~21% less capital per nominal capacity; at 60% utilization effective cap cost18.3 vs fully used standard14. Two small machines more flexible across recipes; large requires crew/power/material service. Prototype must prove three workflows before adding numerous variants: starter miner unloads; stationary factory receives, powers, produces and reloads; freighter carries paid advanced material from depot to project hull. Tier dimensions, efficiency and BOM provisional.

## Implementation acceptance and limitations
Track real industrial transactions that save time or cost versus self-supplying, separate from external export volume, and the actual variance of demand by timing/commodity/player. Compare multiple rotated seats on paired seeds; no unfair exclusive spawn advantage. No actual combat balance established; evaluate abstract in-game opportunity costs and access/recovery using full game simulation. Maintain exact material conservation on repair and salvage and existing safe-zone rules; no compulsory violence to win.

Reproduce with [diagnostic source](market-geography-study-v0.5.mjs) and Node.js. Outputs [here](Belt-Foundry-Market-Geography-Results-v0.5.json). All source has no imports into the game. Earlier v0.4 source untouched.
