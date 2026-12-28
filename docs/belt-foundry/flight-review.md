# Flight and Colony review

Keep the steering and drag changes together for review. The [first trial](waypoint-trial.md)
showed why the original pilot could struggle with the lower drag. This follow-up
starts at `20f2a0294eb9023b596c83048eeb1bf154907cdc`. “Signed” refers to 0.22.3
at `32d72579abfcd6d3feda5e3a11a63c3cb981a591`. Times are simulation seconds
unless specified. Both candidates use .0125 linear drag, 1/(2200 × CELL) quadratic
drag and a 20-second spin damping time. No change to map distances, controls,
thrust, energy, collision rules or speed limits in this follow-up.
The simulation rules advance to 15.37. Schema 15 stays in place. Existing
saves can omit the new optional tick that records the start of a wait.

## Pirate encounters

| Check | Signed | First trial | Review |
|---|---:|---:|---:|
| Empty Skiff / 100-cargo starter, cells/s | 19.888 / 25.974 | 42.534 / 52.548 | 42.004 / 52.548 |
| Speed ratio | 76.57% | 80.94% | 79.93% |
| First-wave chase, separation after 10 s | 92.6 | 99.5 | 100.0 |
| Separation after 40 s | 636.1 | 1,131.5 | 1,120.6 |
| Controlled raid, last hit / retreat decision | 94.4 / 94 | 88.8 / 92 | 88.8 / 92 |
| Damage taken / minimum HP out of 2,750 | 1,294 / 2,340 | 1,270 / 2,271 | 1,270 / 2,271 |
| Attacker out of play / target fully repaired | 108 / 107 | 106 / 107.8 | 106 / 107.8 |

The speed limit in the test stays **below 80%**. Replacing one aft wedge with a
full plate adds two mass, two steel in the blueprint and 100 local HP. This
slightly strengthens the Skiff in a fight. Cutter and Marauder stay at 74.78%
and 69.63%. Raid timing, retreat criteria, weapons and repair rates are unchanged.
In the first-wave chase the real Skiff and 118-cargo starter began 70 cells
apart in open space. The starter ordered a 2,000-cell escape. In all three
runs the Skiff pursued, the gap never dropped below 70 and the starter took
no damage. The 40-second gap includes the pirate giving up pursuit.

The separate controlled raid uses a second starter as the attacker. The earlier
exit exposed 147 HP still under repair. The old assertion required full repair
on the exact exit tick. The test now requires exit and full repair by the same
signed deadline of tick 1080, with at most one extra pirate decision interval
(20 ticks) after exit and zero further damage. This permits the observed
1.8-second repair tail. The target recovered 0.8 seconds later than signed.

## Routes, arrival and CPU

Both runs used seed 7, eight courses, four hull or supply configurations and
the same commands. All 24 normally powered trajectories matched the first
trial, including the loaded asymmetric ship and fast Shuttle. At the starter's
right-angle waypoint the ship still had 3.38 cells/s east and 1.23 north.

| 32 routes | First trial | Review |
|---|---:|---:|
| Finished / contacts / extra detours | 32 / 0 / 3 | 32 / 0 / 3 |
| Normal power, 24 trips | 1,816.9 | 1,816.9 |
| Interrupted power, 8 trips | 1,052.8 | 1,023.0 |
| Smallest station clearance, cells | 4.178 | 4.178 |
| Max arrival error, cells / degrees | .346 / .604 | .346 / 1.053 |
| Max error / speed after 10 s, cells and cells/s | .346 / 0 | .346 / 0 |
| Departures and returns near the end | 11 | 10 |
| Largest rebound, cells | 15.85 | 13.29 |
| Loop CPU, µs/tick | 74.9 | 71.6 |
| Flight alone, elapsed µs/tick | 31.9 | 29.1 |

The review took 2,839.9 seconds against 2,960.8 signed, faster on 22 of 32.
On interrupted power the shallow bend saved 17.9 seconds and reversal saved
17.1. The fast route cost 1.9 seconds. The station route cost 3.1 seconds and
rebounded 4.54 cells after nearing the goal, up from 3.66, with unchanged
clearance. The separate seven-rock passage took 24.7 seconds with 2.155 cells
clearance, zero contact, zero detours and .008 cells final error on both.
CPU is the median run of three after warmup on a shared server. The small
difference is within observed timing variation. No device CPU measurement.

## Intermittent power

An empty braking jet could cause the ship to start turning to another jet,
then lose the new jet or receive the old one's packet during the turn. The
pilot now budgets 40% thrust for sustained braking after a recent shortage
above 10 cells/s or when comparing opposing jets. Slower ships with just
one thrust direction already give the crew time to refill during the turn.
Applying the extra allowance there caused a 6.65-cell rebound on the
asymmetric 90-cell approach. Keeping the original calculation restored
4.47 cells under the existing six-cell test limit.

The pilot can hold the braking heading for up to three seconds when a bot has a
packet on the way and turning would take longer. A pickup due this tick
also counts if stock and travel time allow it and the other jet would need
a long burn. The pilot checks the delivery each tick. The original wait
start is saved in the course. Only actual bot deliveries power the jets.

The stress test clips energy in every thruster to at most six units repeatedly.
It varies the interval and phase across 1,000 and 2,000 cells with 118 and
320 cargo. Rebound is the greatest increase in distance from the closest
approach after coming within nine cells. It includes lateral error.

| Stress cases | Mean rebound in cells, first → review | Worst, first → review | Mean time, first → review |
|---|---:|---:|---:|
| 4 s interval, four phases, 16 trips | 25.39 → 11.18 | 78.04 → 29.89 | 183.8 → 176.4 |
| 3 s interval, 4 trips | 34.68 → 24.76 | 44.00 → 37.36 | 200.0 → 200.8 |
| 5 s interval, 4 trips | 60.43 → 3.77 | 92.25 → 14.82 | 228.5 → 181.3 |
| All 24 | 32.78 → 12.21 | 92.25 → 37.36 | 194.0 → 181.3 |

All 24 finished without contact. Near-goal swings fell from 40 to 30.
Ten seconds later the maximum error was .223 cells and speed was zero.
Some interruptions still cost time. On the 2,000-cell starter trip with
the four-second clip at phase zero, rebound rose from 21.89 to 29.89 cells
and time from 195.7 to 215.1. A single 30-second reactor shutdown on that
trip cost 117.4 versus 105.3, with no rebound. On the full starter the
same shutdown took 95.4 versus 106.7. Severe starvation remains a risk.

## Moving rocks

The mining target is updated every two seconds. A closing rock could cross
the drill gap during the ship's turn and braking burn. For a near head-on
approach to a visible moving target, the pilot now accounts for the rock's
advance through that turn, burn and one update interval, then brakes against
relative velocity. Unseen marks retain zero velocity.

The three-company incoming-iron scene, with seat 2 run by AI, was stepped
to the announced arrival tick for seeds 3–22. Contact fell from 5/20 runs
(69 contact ticks) to 0/20. All 20 drilled before arrival. Total ticks with
active drilling fell from 13,204 to 12,980 (−1.7%). Seed 12's position error
fell from 13.97 cells to zero at two decimals. Seeds 13, 15, 16 and 18 also
avoided contact. Seed 10's 1.02-cell forecast discrepancy persisted on both
builds without any contact.

## Actual trips

All 53 flight cases arrived without contact and all 12 Stop cases settled.
Stop distances were unchanged from the first trial. From 52.13 cells/s the
starter still needs about 596 cells with normal power and 890 with interrupted
power. The longer braking distances matter even with a faster trip.

| Normal bot supply | Signed | Review | Review UI / AI estimate, seconds |
|---|---:|---:|---:|
| Starter, 100 cells | 20.1 | 20.3 | 25 / 23.5 |
| Starter, 1,000 cells | 62.4 | 56.3 | 60 / 64.3 |
| Starter, 2,000 cells | 102.5 | 78.9 | 85 / 89.6 |
| Full starter, 2,000 cells | 112.3 | 85.5 | 90 / 95.3 |
| Shuttle, 2,000 cells | 68.5 | 42.2 | 55 / 59.8 |
| Warp depot, seed 7 | 48.4 | 45.8 | 45 / 41.2 |
| Colony station, seed 7 | 247.0 | 154.8 | 155 / 168.2 |
| Colony express out / back, 4 passengers | 110.4 / 101.1 | 83.3 / 112.0 | — |
| Colony liner out / back, 20 passengers | 555.5 / 578.2 | 313.0 / 389.6 | — |

The depot runs used `visitDepot` and full match ticks. Seed 11 passenger
runs used actual boarding, docking, supplies, fares and survival checks.
The express return took 10.9 seconds longer. Both ships returned empty.
The route estimate checks use the seat view. The original phone browser
check is documented in the first trial.

## Match pacing

Two standard companies played the same generated seeds on signed and review
code. Both companies ran their normal economy and combat, with normal raids
in Colony. These are two paired observations per mode. They do not establish
competitive balance. The clock samples first sales and the first installed
warp-project component once a second. Inventory and transaction audits passed
at all five-minute checkpoints and match ends.

| Mode and seed | First sale, A / B (s) | Gathered | Made | Bought / sold | Combined credits |
|---|---:|---:|---:|---:|---:|
| Colony 7 signed | 108 / 108 | 1,139 | 164 | 631 / 1,452 | 6,484.75 |
| Colony 7 review | 98 / 102 | 1,075 | 164 | 1,013 / 1,710 | 6,164.73 |
| Colony 11 signed | 144 / 90 | 1,650 | 504 | 517 / 1,760 | 9,574.40 |
| Colony 11 review | 78 / 78 | 1,978 | 232 | 632 / 1,934 | 9,767.50 |
| Warp 7 signed | 1,822 / — | 4,102 | 3,770 | 155 / 75 | 27.10 |
| Warp 7 review | 1,504 / 1,196 | 3,778 | 3,634 | 167 / 82 | 40.95 |
| Warp 11 signed | 1,714 / — | 3,684 | 3,720 | 104 / 77 | 608.75 |
| Warp 11 review | 906 / 866 | 3,814 | 3,112 | 161 / 41 | 98.15 |

Both Colony matches finished at 30 minutes. Seed 7 switched winner from
A to B. Four people arrived safely and earned A 1,421.48 credits in fares.
Aggregate player damage rose from 1,334 to 1,377 and rooms lost from one to
three. Seed 11 stayed with B, with damage falling from 1,416 to 142 and
rooms lost from three to zero. Both signed matches and review seed 11 had
no passenger deliveries. Cash is the sum of both company balances.

All four Warp sessions were still open at the 45-minute observation limit.
First project times for A / B were 1,824 / 2,068 → 2,398 / 2,012 on seed 7
and 2,012 / 1,924 → none / 2,154 on seed 11. Total installed project parts
at 45 minutes held at four on seed 7 and fell from three to two on seed 11.
Faster journeys and earlier trade did not accelerate the first warp project
in either match. Keep this uncertainty visible when reviewing the balance.
The separate shorter-map proposal was excluded.

## Reproduction

Use the same lab files in independent checkouts of the signed build, first
trial and review branch, one process at a time. Run from the repository root
with existing dependencies. The paired route, interruption and moving-rock
comparisons use the first trial and review branch. The economy and long-trip
comparisons use signed and review. For the 20 incoming rocks use seeds 3–22
in the three-player scene in `drifting.test.ts` and record the rival's contact
and active drill ticks through the announced arrival. The five previous
contact seeds are permanent regression tests.

```sh
node --import tsx tests/belt-foundry/bend-lab.ts
node --import tsx tests/belt-foundry/drag-lab.ts
node --import tsx tests/belt-foundry/drag-lab.ts --interruptions
node --import tsx tests/belt-foundry/colony/flight-trip.ts express
node --import tsx tests/belt-foundry/colony/flight-trip.ts liner
node --import tsx tests/belt-foundry/flight-pace.ts 7 11
node_modules/.bin/tsc --noEmit --singleThreaded
npm test -- --maxWorkers=1 --testTimeout=60000 --dir tests \
  tests/belt-foundry/{flight,bend,drifting,mining,physics,nozzles,thrusters}.test.ts
npm test -- --maxWorkers=1 --testTimeout=60000 --dir tests \
  tests/belt-foundry/{authority,older-save,replay,colony/rivals-pirates,colony/rivals-pirates-core,colony/rivals-match,colony/rivals-pirates-match}.test.ts
npm test -- --maxWorkers=1 --testTimeout=60000 --dir tests \
  tests/belt-foundry/{older,fog,practice,capacity,colony-practice}.test.ts
```

TypeScript passed. All 229 focused tests in the three groups above passed
(165, 34 and 30), including the six-ship save replay, the 10,000-tick order
replay, a save during the braking wait, and pirate waves in a 30-minute
match and its extension. No test failures remain in this selection.
The complete repository suite and physical handset performance were outside
this review.
