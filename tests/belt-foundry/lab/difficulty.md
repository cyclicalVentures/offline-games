# Rival difficulty checks

The host or solo player chooses a level per rival name. The launcher remembers the choices for Warp and Colony separately. Guests see the host’s choices, which lock when the match starts. New saves keep the level on each rival company. Old saves and missing choices use Standard and keep their controller generation. The lobby before this change only offered a rival count. Calling 0.21 Warp “lower Standard” is an informal comparison.

Both levels use their own view under fog, the same commands, upgrade choices, physical limits, starting assets and shared order ceiling of 15 per minute with a burst of four. The setting only applies to the named industrial rivals.

| Policy | Relaxed | Standard |
| --- | --- | --- |
| Warp review interval | 20 seconds | 2 seconds |
| Combat | Defends itself, avoids initiating raids | Existing forecast and combat policy |
| Warp | Prepares two refits at a time, remembers the full bill | Prepares as many as cargo space permits |
| Colony | Checks routine trips every 30 seconds, considers two nearby deposits and searches two actions deep with two alternatives per step | Existing four-action search with six alternatives per step |
| Exchange sales | Checks for a single sale every 30 seconds, clears a crowded depot or sells normally in the last two minutes | Checks market depth on every review |

The Colony shipyard, passenger care and active trip handling keep the original two-second schedule. Once en route, Relaxed avoids mid-trip switches. Boarding, supplies, repairs and emergency responses still use the normal rules.

## Reproduce

Run sequentially from the repository root. Each seed runs twice, swapping the rivals’ starting positions. The matches use the normal simulation clock. The probe observes orders by their budget debits. It checks inventory, tallies and cash every game minute and at the end. Raw cash values in JSON are cents. The first four games per mode use calibration seeds. Seeds 31 and 10065 were reserved for a final check of the two levels. In the earlier ten-second Warp trial, the second seat won both starts on seeds 10062, 10063 and 10064. The final twenty-second trial used 10065 for a fresh third map. This small sample cannot establish long-run win rates.

```sh
node --import tsx tests/belt-foundry/lab/difficulty.mts --mode colony --seed 3
node --import tsx tests/belt-foundry/lab/difficulty.mts --mode colony --seed 37
node --import tsx tests/belt-foundry/lab/difficulty.mts --mode warp --seed 10062
node --import tsx tests/belt-foundry/lab/difficulty.mts --mode warp --seed 10063
node --import tsx tests/belt-foundry/lab/difficulty.mts --mode colony --seed 31
node --import tsx tests/belt-foundry/lab/difficulty.mts --mode warp --seed 10065
node --import tsx scripts/e2e-belt-foundry-difficulty.ts
```

## Colony

Final credits after 40 minutes. Each company began with 600. Total cash across the market, settlement and both companies stayed at 73,400 credits.

| Seed | First seat | Relaxed | Standard | Winner |
| ---: | --- | ---: | ---: | --- |
| 3 | Relaxed | 2,714.15 | 5,133.35 | Standard |
| 3 | Standard | 2,226.75 | 7,967.90 | Standard |
| 37 | Relaxed | 4,017.95 | 2,575.45 | Relaxed |
| 37 | Standard | 1,108.65 | 3,487.85 | Standard |
| 31 | Relaxed | 4,670.71 | 4,630.45 | Relaxed |
| 31 | Standard | 4,130.40 | 3,440.50 | Relaxed |

Production, damage and order rates are means across matches. The last two columns give the highest per-match p95 in milliseconds for a complete simulation tick when that seat was scheduled, including physics. Wall time includes other work on the shared VPS.

| Level | Mined | Made | Damage dealt | Damage taken | Orders/min | CPU p95 (ms) | Wall p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Relaxed | 1,026.00 | 317.67 | 234.50 | 1,851.17 | 6.13 | 13.000 | 14.304 |
| Standard | 763.67 | 134.00 | 169.33 | 500.83 | 6.29 | 12.927 | 13.768 |

Trade figures are mean credits per company per match. Passenger counts and fares are totals across all six games.

| Level | Sales | Purchases | Final credits | Boarded | Delivered | Deaths | Fares |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Relaxed | 6,755.87 | 4,565.39 | 3,144.77 | 8 | 4 | 4 | 2,125.76 |
| Standard | 8,792.67 | 4,853.42 | 4,539.25 | 0 | 0 | 0 | 0.00 |

Relaxed and Standard each won three times. Standard had higher mean cash. Relaxed finished with 58.83 rooms on average, compared with 56.83 for Standard. Excluding the purchase cost of goods resold, average spending was 2,557.50 credits on Relaxed and 2,524.16 on Standard. The shipyard used the same upgrade catalogue and valuation for both levels.

All three Relaxed wins had sources of income beyond any savings on upgrades. On seed 37 its spending advantage was 201.40 credits in a 1,442.50 win. On seed 31 it earned 2,125.76 in fares and had nine more rooms in the first game, winning by 40.26. In the return game it spent 236.70 more than Standard and won by 689.90. Relaxed remains competitive on some maps.

## Warp

Project completion out of three. The probe stops at a win or 75 minutes. The ledger includes cash entering and leaving through external accounts.

| Seed | First seat | Relaxed | Standard | Winner | Elapsed |
| ---: | --- | ---: | ---: | --- | ---: |
| 10062 | Relaxed | 2 | 3 | Standard | 64m 36.4s |
| 10062 | Standard | 3 | 1 | Relaxed | 53m 44.1s |
| 10063 | Relaxed | 0 | 3 | Standard | 64m 24.4s |
| 10063 | Standard | 1 | 3 | Standard | 58m 57.1s |
| 10065 | Relaxed | 2 | 3 | Standard | 56m 6.7s |
| 10065 | Standard | 0 | 3 | Standard | 67m 12.8s |

| Level | Mined | Made | Damage dealt | Damage taken | Orders/min | CPU p95 (ms) | Wall p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Relaxed | 1,938.17 | 1,714.33 | 329.50 | 1,203.50 | 4.76 | 11.145 | 27.448 |
| Standard | 2,177.33 | 1,953.67 | 1,203.50 | 329.50 | 7.96 | 8.634 | 17.089 |

Standard won five of the six races. Relaxed finished at least one project stage in four races. In the other two it took more than 3,300 damage in combat. Both levels retained the same ship plan and parts requirements.

## Verification

The difficulty branch started at frozen integration `013d3a8`. Four Standard seats were compared against an independent copy of `013d3a8`, using seed 3 for Colony and 10062 for Warp. The serialized simulation states matched at tick zero and every 100 ticks through tick 900 in each mode. The two-level tests save and rejoin a mixed game, check that the host controls the levels, and compare setup state with the level fields stripped. The browser test checks saved preferences across two modes and eight touch targets for four rivals, in Chromium at 1280 × 800 and 568 × 320 and WebKit at 844 × 390.

The single-worker regression run passed 143 tests across 11 suites. After the final Warp interval change, TypeScript and all 38 tests in the difficulty, combat and order budget suites passed. Every comparison match passed the inventory, cash and order budget checks.

### Interrupted passenger trip

In the second seed 37 game, four passengers boarded the Relaxed ship by tick 18,137 with 24 water and 21 food in storage. It set out for the settlement at tick 18,153. A pirate hit it at tick 18,510. It fled to the exchange and the passengers died while it was docked, with 16 water still in storage. In an independent diagnostic from the same tick 18,137 state, switching that pilot to Standard produced the same 4,184 cumulative damage taken and four deaths. The diagnostic is excluded from the comparison. There was no forced transport, replenishment or change to passenger simulation.

### Pirates on the frozen build

`013d3a8` runs NPC raids only in Colony matches with a raider seat. `core/colony/raiders.ts` schedules one pirate ship per active company as a group. The four-ship cap includes any pirates still present. The first-wave check on seed 3 with one, four, five and eight active companies produced one, four, zero and zero ships respectively. The scheduled times start at minute 6 and repeat every 8 minutes with at least 4 minutes remaining. The first wave uses Skiffs, the second uses Cutters, and later ones use Marauders.

The pirates use visibility and normal ship orders. They patrol, target exposed storage rooms, collect spilled goods, and retreat under damage or time limits. Their seat has no money and cannot win. The three frozen pirate suites passed all 13 tests, including combat, protected zones, rejoining, wrecks and the cash ledger. The full-match test recorded 12 pirate shots and waves at minutes 6, 14 and 22, followed by minute 38 after the 30-minute game was extended.
