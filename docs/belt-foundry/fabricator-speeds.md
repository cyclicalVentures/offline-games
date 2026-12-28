# Fabricator speeds in Warp and Colony

Signed 0.22.19 at `9781a287eab0a3f301df7ee2271d5294ff02be9b` is the comparison. New matches use recipe list 2 and rules 21.45. List 1 retains 0.22.19 timings, including the old idle checks. Earlier matches without a list keep their earlier motors and batteries. Save schema 21 and contract 26 stay unchanged. The peer version already includes the rules number.

## Batch time in seconds

Each cell reads 0.22.19 → new. A dash means that the machine cannot run the recipe. The Work column gives seconds of processing at 1× speed. First-eligible recipe times, yields and inputs stay fixed. A Fab II processes two work seconds per active second and a Fab III processes four.

| Product | Units | Work | Fab I | Fab II | Fab III |
| --- | ---: | ---: | ---: | ---: | ---: |
| Steel | 6 | 6 | 6 → 6 | 6 → 3 | 6 → 1.5 |
| Wire | 8 | 6 | 6 → 6 | 6 → 3 | 6 → 1.5 |
| Coolant | 6 | 6 | 6 → 6 | 6 → 3 | 6 → 1.5 |
| Polymer | 6 | 7 | 7 → 7 | 7 → 3.5 | 7 → 1.75 |
| Wafer | 6 | 8 | 8 → 8 | 8 → 4 | 8 → 2 |
| Water¹ | 4 | 6 | 6 → 6 | 6 → 3 | 6 → 1.5 |
| Control assembly | 4 | 20 | — | 10 → 10 | 10 → 5 |
| Structural truss | 4 | 20 | — | 10 → 10 | 10 → 5 |
| Motor | 4 | 24 | — | 12 → 12 | 12 → 6 |
| Heat exchanger | 4 | 26 | — | 13 → 13 | 13 → 6.5 |
| Battery | 4 | 28 | — | 14 → 14 | 14 → 7 |
| Radar | 4 | 64 | — | — | 16 → 16 |
| Power assembly | 4 | 80 | — | — | 20 → 20 |
| Reactor core | 4 | 240 | — | — | 60 → 60 |
| Navigation array | 4 | 240 | — | — | 60 → 60 |

¹ Only Colony offers water. The production tests gave each machine two full batches, power, output space and every operator. The signed baseline polled for another batch every three ticks. Idle gaps of up to 0.2 s per start are outside the active times above. In new matches a staffed, powered room can immediately start its next batch. Hauling, retooling, input limits, full output, power and crew can still reduce the observed rate.

## Machine energy per finished unit

Values use the measured energy debited for two batches including any fraction carried into the next draw, divided by actual units produced. They exclude upstream processing and hauling. The draw stays at 12, 18 and 80 energy per active second. The unchanged integer debit can leave just under 1 energy pending. For example Fab I debited 143 over 12 steel and carried 0.9999999999999991, for a sustained 12 per unit. Fab III polymer alternates 18 and 17 ticks at 10 Hz, using 144 then 136 for 12 units. The room and builder show the average.

| Product | Fab I | Fab II | Fab III |
| --- | ---: | ---: | ---: |
| Steel | 12 → 12 | 18 → 9 | 80 → 20 |
| Wire | 9 → 9 | 13.5 → 6.75 | 60 → 15 |
| Coolant | 12 → 12 | 18 → 9 | 80 → 20 |
| Polymer | 14 → 14 | 21 → 10.5 | 93.333 → 23.333 |
| Wafer | 16 → 16 | 24 → 12 | 106.667 → 26.667 |
| Water¹ | 18 → 18 | 27 → 13.5 | 120 → 30 |
| Control assembly | — | 45 → 45 | 200 → 100 |
| Structural truss | — | 45 → 45 | 200 → 100 |
| Motor | — | 54 → 54 | 240 → 120 |
| Heat exchanger | — | 58.5 → 58.5 | 260 → 130 |
| Battery | — | 63 → 63 | 280 → 140 |
| Radar | — | — | 320 → 320 |
| Power assembly | — | — | 400 → 400 |
| Reactor core | — | — | 1200 → 1200 |
| Navigation array | — | — | 1200 → 1200 |

## What changes decisions

* Steel can reach 60, 120 or 240 units/min. A continuous Fab II uses 25% less machine energy per steel than Fab I, with two operators instead of one. A Fab III doubles Fab II output with the same two operators but costs 2.22 times as much energy per steel. It can work through 240 iron and 80 carbon per minute. Enough power and bots to move those inputs and the finished steel are prerequisites.
* Setting up a different recipe still costs 0, 10 or 30 seconds. The first choice is free. Against a Fab II already making steel, a Fab III changing to steel needs 20 batches (120 steel) to tie its elapsed time. At four motors per batch, a Fab III changing to motors ties a running Fab II at five batches (20 motors). These comparisons assume ready inputs, power and collection. Changing again adds another setup.
* Colony rivals use eligible processing capacity to estimate time to make missing parts and to compare production margins per second. Basic machines cannot accelerate the advanced stage. For example, a motor batch itself takes 12 seconds on II or 6 on III. Intermediate assembly, setup and freight still matter. Parallel capacity is a lower bound before dependencies and hauling. The existing purchase policy still looks at executable asks up to its price limit first. This change does not perform a new optimization of purchase versus manufacture.
* Warp rivals compare available running time at the actual machine speed to retool time. Neutral factories use their own tier when estimating demand for inputs and margin per second. Their price thresholds and reassessment rules stay fixed. No changes to material lists, market prices, crew, power, optional freight or limit orders.

## Bounded verification

The direct checks in `tests/belt-foundry/energy.test.ts` drive the host recipe command for all 32 legal combinations and count inputs, output, elapsed ticks, projected rates and draws. `tests/belt-foundry/fabricator-tiers.test.ts` also runs a ship with its own bots in both modes. It tests the room and recipe picker, an in-progress save, journal restoration and the state hashes recorded against signed 0.22.19. These fixtures measure production and replay. They cannot predict a full competitive match or show that building a higher tier pays back its cost.
