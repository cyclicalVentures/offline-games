# Ship drag trial on signed 0.22.3

**Drag-only control.** See the [joint flight trials](waypoint-trial.md) for the
candidate under review. This earlier experiment measures the existing controller on
`32d72579abfcd6d3feda5e3a11a63c3cb981a591`. The proposed coefficients save substantial
time on long Colony runs. Short manoeuvres take roughly the same time. Braking takes
more space and some low-power or redirected approaches regress. The shorter Colony
map experiment is excluded.

For speed v in cells/s, deceleration is a·v + b·v². Equating this with thrust per unit
mass gives the positive terminal speed. Spin damping stays at 20 s. No thrust, power,
weight, rock damping, speed limit, map or route-planner changes. The experiment uses
rules 15.35 because the same commands produce different trajectories. Save schema 15
and the signed release record are unchanged.

| Setting | a | b | Prospector 118 | Prospector 320 | Shuttle | Coast half-life from 25.716 |
|---|---:|---:|---:|---:|---:|---:|
| Signed | .05 | 1/1100 | 25.716 | 23.164 | 67.610 | 10.39 s |
| Half linear | .025 | 1/1100 | 33.840 | 30.968 | 78.330 | 16.66 s |
| Proposed | .0125 | 1/2200 | 52.132 | 47.977 | 115.742 | 33.33 s |

## Time to arrive

Normal tap from rest, autopilot chooses final heading, real bot deliveries. Times are
simulation seconds through the arrival notification. Each triple reads signed / half
linear / proposed. The Prospector starts at mass 137.8 with 118 cargo and 1.887 forward,
0.943 reverse acceleration in cells/s². Full is the same design at mass 158 with 320 iron.
The empty lesson Shuttle has one large engine and has to turn to brake.

| Cells | Prospector | Full | Shuttle |
|---:|---:|---:|---:|
| 5 | 6.9 / 7.1 / 7.1 | 7.2 / 7.4 / 7.4 | 25.1 / 25.3 / 25.7 |
| 25 | 12.4 / 12.6 / 12.7 | 13.1 / 13.3 / 13.4 | 16.2 / 16.2 / 16.2 |
| 100 | 20.1 / 20.2 / 20.2 | 21.3 / 21.3 / 21.4 | 17.5 / 17.7 / 17.7 |
| 500 | 41.2 / 39.7 / 40.8 | 44.2 / 42.3 / 43.9 | 25.4 / 25.1 / 25.1 |
| 1,000 | 62.4 / 56.7 / 56.3 | 71.1 / 60.8 / 60.8 | 33.4 / 32.4 / 32.1 |
| 2,000 | 102.5 / 94.1 / 78.9 | 112.3 / 94.5 / 85.5 | 68.5 / 45.8 / 42.2 |
| 5,000 | 225.1 / 180.0 / 137.4 | 248.2 / 195.4 / 176.3 | 99.0 / 88.1 / 81.2 |

The starter actually peaks at 24.95 / 30.95 / 33.17 over 1,000 cells and 25.05 /
33.11 / 51.04 over 5,000. Holding an explicit forward heading at arrival costs
time. The 1,000-cell starter then takes 65.9 / 62.9 / 62.5 s. It brakes in reverse
on signed, and turns to use the main jets on both trials. All three reverse on the
25-cell hop. The 100 + 50 cell right angle takes the Shuttle 47.0 / 47.9 / 58.3 s.

## Estimates and balance

| Starter trip | Shared estimate (s) | Route list | AI estimate (s) | Actual (s) |
|---|---|---|---|---|
| 1,000 | 64.3 / 61.2 / 58.5 | 1:05 / 1:05 / 1:00 | 70.8 / 67.2 / 64.3 | 62.4 / 56.7 / 56.3 |
| 2,000 | 105.7 / 92.6 / 81.4 | 1:50 / 1:35 / 1:25 | 116.3 / 101.9 / 89.6 | 102.5 / 94.1 / 78.9 |
| Warp depot, 432 | 40.3 / 40.4 / 41.4 | 0:45 / 0:45 / 0:45 | 40.1 / 40.2 / 41.2 | 48.4 / 49.3 / 45.8 |
| Colony station, 5,503 | 250.6 / 202.7 / 152.9 | 4:15 / 3:25 / 2:35 | 275.7 / 223.1 / 168.2 | 247.0 / 199.7 / 154.8 |

The last two are full matches from the generated seed-7 spawn to station 0 and
station 2 respectively. The map still places the colony 6,000 cells from the origin.
The UI rounds up to five seconds. Chromium at 844 × 390 confirmed the route rows
and the Colony transfer panel via Solo, Transfer, Fly and Route on signed and proposed.
The AI column uses Colony's planner with its load approximation, allowance for detours
and supply estimates. Warp uses the station scorer's 40-cell berth distance in the
shared time formula. The 92 s saved on one Colony leg is 3.8% of a 40-minute match.
This can affect deliveries, provisions and trade frequency. Match outcomes and the
combined effect of shortening the map have not been established.

## Braking, power and safety

* With 1,000 cells to fly, the starter first plans braking at 217 / 306 / 579 cells
  remaining. The first significant opposing main jet fires at 52 / 135 / 214 cells.
  The earlier phase includes turning and coasting. The two distances answer different
  questions from an ideal instantaneous reversal.
* At a common 25.716 cells/s, commanding Stop with a staffed starter takes 167 / 197 /
  235 cells forward. From each setting's theoretical top speed it takes 167 / 274 /
  596 cells. From proposed top speed the Shuttle needs 1,030 cells.
* Continuous energy in the diagnostic fixture brings proposed 1,000 / 2,000 starter
  times to 56.2 / 78.6 s. Switching the reactor off for 30 seconds and restoring it
  with normal commands gives 56.3 / 79.1 s. Under that outage the proposed Shuttle
  takes 72.6 s over 2,000 and travels 128 cells away again during approach.
* The artificial stress case clamps thruster energy to 6 every four seconds, as in
  the existing flight lab. Across 1,000 cells the starter takes 167.0 / 155.1 / 202.8 s.
  From proposed top speed it needs 890 cells for Stop under this stress.
* For a 1,000-cell lane directly across a station, the proposed starter, full ship
  and Shuttle clear the bounding circles by 6.12, 6.14 and 5.49 cells without contact.
  The impact tests also fire at a rock, ship and station at 20 through 700 cells/s.
* All 53 lab routes per setting eventually arrive and remain settled ten seconds later.
  The existing 59-case flight suite passes on signed. Both trials pass 56. On proposed,
  two intermittent-power approaches run away again by 8.83 and 8.88 cells (limit 6).
  A loaded ship redirected at 3 s announces arrival 0.146 cells off, then drifts to
  0.559 (limit 0.5). Half linear has three heading swings in two power-starved tests
  and misses by 0.607 cells on a loaded asymmetric route (limit 0.36).

## Reproduce

Run `node --import tsx tests/belt-foundry/drag-lab.ts` once per variant in separate
processes. Copy the lab to the signed tree for the control. For half linear change
only a to .025 there and set spin damping to 20 explicitly. The lab times the normal
flight, physics, industry and crew ticks in clear lanes outside the inner belt, then
uses full match ticks on the two generated routes. The two diagnostic energy overrides
exist only inside the lab. The game constants remain unmodified at runtime.

Run `npm test -- --maxWorkers=1 --testTimeout=60000 --dir tests tests/belt-foundry/{flight,physics,nozzles,thrusters,colony-practice}.test.ts`.
The previous coast test assumed under 45% speed retained from 80 after 10 s.
The proposal retains 65.68%. The revised test checks the continuous equation and
planner against actual physics within 0.1 percentage point at three speeds.
All manoeuvring tolerances remain unchanged.
