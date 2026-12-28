# Lower drag and waypoint steering

This is the original comparison at `20f2a029`. See the [follow-up review](flight-review.md)
for the pirate fixes, interrupted-power and drifting-rock retests, and match results.

**Review the two changes together.** With the signed pilot, reduced drag caused
two contacts and three failures in the existing flight tests. With the revised
pilot, all 32 queued routes finished without contact. Long flights benefit most.
Some short bends, slow-turning hulls and unreliable power still cost time.

The reference is signed 0.22.3 at `32d72579abfcd6d3feda5e3a11a63c3cb981a591`.
Linear drag goes from .05 to .0125 per second and quadratic drag from
1/(1100 × CELL) to 1/(2200 × CELL). Spin damping stays at 20 seconds. The map,
thrust, energy supply, cargo mass and collision physics are unchanged. There is
no linear speed cap. The joint candidate uses rules 15.36. Schema 15 remains
compatible with older saves. Two optional waypoint fields retain a pilot-chosen
heading and the last tick of a power interruption.

## Paired results

Each column uses the same seed, routes, ships, player commands and energy
conditions. “Drag” changes only translational drag. “Pilot” uses the revised
controller and signed drag. “Both” is the review candidate.

| 32 queued routes | Signed | Drag | Pilot | Both |
|---|---:|---:|---:|---:|
| Finished | 32 | 32 | 32 | 32 |
| Routes with contact | 0 | 2 | 0 | 0 |
| Smallest gap at the station, cells | 3.694 | −0.312 | 5.273 | 4.178 |
| Extra detours inserted | 4 | 4 | 4 | 3 |
| Largest final error, cells | .326 | .346 | .294 | .346 |
| Largest final heading error, degrees | 1.252 | 1.960 | 1.252 | .604 |
| Largest error 10 s later, cells | .313 | .366 | .294 | .346 |
| Highest residual speed 10 s later, cells/s | .026 | .020 | 0 | 0 |
| Total time, normal bot supply, 24 trips (s) | 1864.3 | 1968.3 | 1794.0 | 1816.9 |
| Total time, intermittent supply, 8 trips (s) | 1096.5 | 1150.9 | 1221.8 | 1052.8 |
| Departures and returns near the end, normal / intermittent | 1 / 9 | 6 / 16 | 0 / 15 | 1 / 10 |
| Largest rebound with normal supply, cells | 1.175 | 3.472 | .024 | .895 |
| Largest rebound with intermittent supply, cells | 13.970 | 69.059 | 14.606 | 15.853 |
| Maximum deviation at a free point, cells | 4.049 | 3.968 | 6.603 | 7.175 |
| Whole loop, CPU seconds | 2.55 | 2.63 | 2.52 | 2.32 |
| Whole loop, CPU µs/tick | 77.7 | 76.4 | 75.6 | 72.7 |
| Pilot alone, elapsed µs/tick | 30.3 | 28.7 | 31.5 | 30.7 |

Both changes together saved time on 21 of 32 routes. Total simulated time fell
from 2960.8 to 2869.7 seconds, a 3.1% saving on this particular mix. With normal
power, the pilot alone was fastest in aggregate. These totals weight the longest
trips most heavily. In the drag-only runs the Shuttle touched the station and
the intermittently powered starter made contact on its sweeping route.

The gap uses bounding circles. Contact uses the physics engine's recorded hit.
An extra detour means the planned path gained points on the same leg. An equal
length path substitution is invisible to this count. A rebound is measured
from the closest approach after coming within nine cells. A departure and
return of over .34 cells counts as one swing. The combined run had one such
correction with normal power on the 300 + 300 starter route. With intermittent
power the maximum was two swings in one flight.

The separate seven-rock passage kept 2.155 cells of clearance in all four runs.
There were no contacts, additional detours or increases in remaining path
length. Times were 24.6 / 24.6 / 24.6 / 24.7 s. Final errors were .005 / .007 /
.006 / .008 cells. The combined 1,000-cell straight approaches across a station
cleared it by 6.12, 6.14 and 5.49 cells for starter, full starter and Shuttle.

## What the pilot does

For an eastbound ship changing to north at equal speed, the needed thrust
points northwest. The original pilot already used that difference in velocity
at some bends. It could commit too late or brake along the original line first
when travelling faster than the planned exit speed. The revision looks at the
next clear leg and estimates the time to rotate, shed speed and change course.
It bounds the sideways part of the burn to fit the turn. A reversal, an
obstructed exit or a weak braking direction can still require separate burns.
The existing visibility graph, speed search and six allocation sweeps remain.

At the 100 + 100 right angle the starter crossed moving 3.38 cells/s east
and 1.23 north. Minimum speed within nine cells rose from 2.65 to 3.29.
Maximum hull rotation before the pass fell from 179.9° to 166.9°. At the
high-speed bend it still reached 179.4° because nearly all the incoming
speed had to go. A U-turn dropped to .05 cells/s. A free point can be rounded
within the existing pass tolerance. The largest deviation was 7.175 cells on
the Shuttle sweep. Final position, spin and heading checks still apply.

| Elapsed seconds including the pinned stop | Signed | Drag | Pilot | Both |
|---|---:|---:|---:|---:|
| Starter, right angle | 40.6 | 40.5 | 40.1 | 39.6 |
| Starter, shallow | 35.6 | 39.5 | 35.6 | 38.6 |
| Starter, reversal | 41.8 | 36.2 | 36.4 | 36.4 |
| Starter, three right angles | 70.3 | 71.6 | 62.4 | 64.1 |
| Starter, sweeping bends | 60.4 | 83.5 | 64.2 | 57.7 |
| Starter, station detour | 63.1 | 68.5 | 61.0 | 61.5 |
| Starter, 1,000 east then 600 north | 109.1 | 100.0 | 107.8 | 97.6 |
| Heavy asymmetric, same high-speed turn | 137.2 | 129.9 | 137.2 | 125.5 |
| Heavy asymmetric, sweeping bends | 165.2 | 183.3 | 130.3 | 130.2 |
| Heavy asymmetric, 300 east then 300 north | 128.0 | 154.5 | 128.0 | 172.1 |
| Shuttle, same high-speed turn as starter | 66.1 | 64.8 | 63.8 | 61.9 |
| Shuttle, three right angles | 69.3 | 97.6 | 60.2 | 57.1 |
| Shuttle, sweeping bends | 68.8 | 83.7 | 74.0 | 85.1 |
| Intermittent starter, high-speed turn | 247.5 | 271.2 | 338.2 | 191.4 |

On the starter sweep, the combined pilot kept at least 10.95 cells/s near
each intermediate point. It flew 448 cells against 596 with drag alone.
On the 1,000 + 600 course the starter, heavy ship and Shuttle peaked at
33.36, 28.34 and 61.14 cells/s respectively.

## Stops, power and moving targets

The [drag-only measurements](drag-trial.md) also include the .025 linear-only
comparison and the analytic speeds. On the combined build the starter's
theoretical maximum rises from 25.72 to 52.13 cells/s. Its coasting half-life
from 25.72 rises from 10.4 to 33.3 seconds. A powered Stop from that same
speed takes 167 cells on signed and 235 on the candidate. From the new
maximum it takes 596 cells, or 890 under intermittent supply. At 1,000
cells the pilot first commits to braking with 579 cells left, up from 217.
The first significant opposing main jet fires at 214, up from 52. On a
25-cell hop the starter can still use reverse. Facing east at the end of
the 1,000-cell trip takes 62.5 seconds including a turn to use the main jets.

| Actual 1,000 / 2,000 cell times (s) | Signed | Drag | Pilot | Both |
|---|---:|---:|---:|---:|
| Starter, continuous power | 62.4 / 102.5 | 56.2 / 78.6 | 62.4 / 102.5 | 56.2 / 78.6 |
| Starter, bots | 62.4 / 102.5 | 56.3 / 78.9 | 62.4 / 102.5 | 56.3 / 78.9 |
| Full starter, bots | 71.1 / 112.3 | 60.8 / 85.5 | 71.1 / 112.3 | 60.8 / 85.5 |
| Shuttle, bots | 33.4 / 68.5 | 32.1 / 42.2 | 33.4 / 68.5 | 32.1 / 42.2 |
| Starter, 30 s reactor outage | 65.9 / 106.9 | 56.3 / 79.1 | 74.2 / 113.5 | 56.3 / 105.3 |
| Shuttle, same outage | 48.8 / 59.6 | 32.1 / 72.6 | 48.8 / 61.5 | 32.1 / 45.1 |
| Starter, intermittent power | 167 / 322.8 | 202.8 / 225.5 | 178.7 / 364 | 140.3 / 195.7 |

With the reactor off the Shuttle exhausted its sole engine for 12.7 seconds.
The powered helm can now use this time to turn the planned braking jet into
position. Its 128.4-cell overshoot disappeared. After a power shortage the
pilot budgets three seconds for a packet and plans final acceleration at
40% for up to ten seconds after the last empty thruster. Actual output still
uses the existing powered allocator. The final drift projection uses the same
component sum as physics. A steering dead band during the last small correction
leaves arrival tolerances unchanged.

The artificial stress run clips remaining thruster energy to six every four
seconds. A straight 1,000-cell starter flight can still rebound 31.1 cells
before recovering, against 14.9 signed and 56.4 with drag alone. At 2,000
cells these numbers are 21.9, 23.7 and 143.9. All 53 flights and 12 Stop
commands per configuration settled. All normally supplied straight journeys
and pinned straight arrivals passed without a swing.

The new drill approach leads a visible moving rock one targeting interval
and matches its velocity while cutting. Unseen marks have zero velocity.
In the three-company drifting-rock fixture with the third company controlled
by AI, seeds 3–12 produced 6 / 8 / 6 / 1 runs with a miner contact. Seed 12
still made contact, shifting the final rock position 13.97 cells. These runs
are separate from the 32 queued routes. In seed 3 the first observer briefly
saw the rock and learned a newer heading. The test now checks that sighting,
the untouched original announcement for the observer who never saw it, zero
contact and the original sub-cell prediction.

## Estimates and Colony balance

| Starter trip | Shared estimate (s) | Route UI | AI (s) | Actual (s) |
|---|---:|---:|---:|---:|
| 1,000 | 58.5 | 1:00 | 64.3 | 56.3 |
| 2,000 | 81.4 | 1:25 | 89.6 | 78.9 |
| Warp depot, 432 cells | 41.4 | 0:45 | 41.2 | 45.8 |
| Colony station, 5,503 cells | 152.9 | 2:35 | 168.2 | 154.8 |

The seed-7 Colony starter used about 5,166 units of thruster energy on that
leg, down from 9,030. The Warp leg took 48.4 seconds on signed and the Colony
leg 247.0. Touch Chromium at 844 × 390 confirmed both route estimates, the
Colony transfer estimate, a free map tap followed by a queued drag to pin the
final heading, and the two resulting waypoints. Simulation tests measured
the full trajectories. The browser check covered route entry and display.

Seed 11 passenger runs used normal crew, inventory, fares and survival checks.
The four-passenger express went from 110.4 / 101.1 seconds outbound / return
to 83.3 / 112.0. The 20-passenger liner went from 555.5 / 578.2 to 313.0 /
389.6. Both returned empty, stayed motionless after docking, and passed the
no-contact, no-loss and accounting checks. The shorter-map experiment and
competitive win rates remain untested.

**Hold for a balance decision.** Two unchanged Colony pirate tests fail with
the requested drag under either controller. Both pass with signed drag.

* The Skiff reaches 42.534 cells/s against 52.548 for the 100-cargo starter,
  80.94% versus the required less than 80%. On signed it is 76.57%. The
  Cutter and Marauder stay below the threshold. This ratio comes directly
  from mass, forward thrust and drag. Steering cannot change it.
* The raid test uses a second starter as the attacker. It departs at tick 1060
  with the target at 2603/2750 HP. Repairs finish at tick 1078. On signed
  the attacker leaves at tick 1080 with repairs complete. Neither run had
  hull contact. The test requires full repair at departure.

Pirate designs, combat, repair rates, timers and both assertions remain
unchanged. Review the escape margin and required repair timing before release.

## Reproduction

Use independent processes so caches never mix drag settings. Start with four
copies of signed 0.22.3 and copy both lab scripts from this candidate to each.
In the Drag and Both copies use the candidate's `shared/layout.ts`. In Pilot
and Both use its `core/flight.ts` and `core/state.ts`. For the joint build use
the candidate tree directly. The other changes to game code are the rule
stamp and a comment about independent rock damping.

Run each lab once per copy, serially.

```sh
node --import tsx tests/belt-foundry/bend-lab.ts
node --import tsx tests/belt-foundry/drag-lab.ts
```

The bend lab uses seed 7 and emits JSON. It times one ship at a time with
real flight, physics, industry and crew updates, 10 extra seconds to check
settling and no random rocks in the test lanes. The seven-rock passage uses
full simulation ticks. Add `right starter --trace` or `fast shuttle --trace`
to inspect a single course. CPU is the middle of three runs after warmup on
the shared host. The pilot timing measures elapsed time around `runFlight`.
Small timing differences are within host variability. There was no device
CPU measurement. The two generated depot trips and passenger tests use full
matches. For the separate mining comparison vary the seed from 3 to 12 in
the three-player `arriving` scene in `drifting.test.ts` and record whether
the rival hull was touched by the predicted arrival tick.

Focused serial runs covered 208 distinct Vitest cases, including the six-ship
flight replay. 206 passed. The two failures above are reproducible in
`colony/rivals-pirates.test.ts`. The counts combine the focused runs and
targeted checks after fixes. TypeScript passed. Reproduce from the repository
root in Bash, with the existing dependencies.

```sh
node_modules/.bin/tsc --noEmit --singleThreaded
npm test -- --maxWorkers=1 --testTimeout=60000 --dir tests \
  tests/belt-foundry/{flight,bend,physics,nozzles,thrusters,colony-practice}.test.ts \
  tests/belt-foundry/{authority,older,older-save,drifting,mining,fog,practice,capacity,colony/rivals-pirates}.test.ts
npm test -- --maxWorkers=1 --dir tests tests/belt-foundry/replay.test.ts -t 'middle of any flight'
node --import tsx tests/belt-foundry/colony/flight-trip.ts express
node --import tsx tests/belt-foundry/colony/flight-trip.ts liner
```
