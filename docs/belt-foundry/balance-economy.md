# Belt Foundry: what the balance version changes in the economy

Before is the released 0.15.5. Now is what 0.16.0 is to have. Nothing here is released yet.

Every number column says where it comes from:

- **set**: a value in the catalogue. There is nothing to measure.
- **calculated**: added up from recipes and bills. Nobody played it.
- **played**: seen in the simulation. It says how much was run.

Raw materials and making time are averages over many batches. Making time is the time of all machines together, one after the other.

## Rooms

| Room | Materials before (set) | Materials now (set) | Raw units (calculated) | Stellium (calculated) | Making time in minutes (calculated) |
|---|---|---|---|---|---|
| Fabricator II | 20 steel, 10 wire, 8 polymer, 8 wafers | 60 steel, 30 wire, 18 polymer, 18 wafers | 48 → 131 | 0 | 0.8 → 2.1 |
| Fabricator III | 12 steel, 12 control, 12 truss, 8 motors | 24 steel, 20 control, 24 truss, 16 motors, 8 heat exchangers | 93 → 210 | 0 | 3.1 → 7.2 |
| Drill II, new | none | 28 steel, 8 truss, 6 motors | 74 | 0 | 1.8 |
| Power core, new | none | 20 steel, 4 control, 8 heat exchangers, 6 batteries, 4 power assemblies | 106 | 2 | 3.7 |
| Large thruster | 64 steel, 32 wire, 16 truss, 12 motors | 64 steel, 24 wire, 12 truss, 8 motors, 4 heat exchangers, 4 power assemblies | 175 → 191 | 0 → 2 | 4.2 → 5.0 |
| Heavy cannon | 40 steel, 8 truss, 12 motors | 40 steel, 4 truss, 6 motors, 4 radars, 2 power assemblies | 107 → 115 | 0 → 1 | 2.7 → 3.3 |
| Heavy beam | 16 steel, 12 control, 20 batteries | 16 steel, 14 batteries, 4 radars, 4 power assemblies | 92 → 101 | 0 → 2 | 3.5 → 4.0 |
| Heavy shield | 18 steel, 12 coolant, 14 batteries | 18 steel, 4 coolant, 4 heat exchangers, 12 batteries, 2 power assemblies | 65 → 84 | 0 → 1 | 2.0 → 2.9 |

All other rooms cost what they did.

| Room | Size in cells (set) | Operators (set) | Energy each second (set) | Energy it holds (set) | Strength (set) | Why |
|---|---|---|---|---|---|---|
| Drill I, was Drill | 2 × 2 | 1 → 2 | 15 | 300 → 225 | 200 | Two bots work at the old speed, one at half of it for half the energy |
| Drill II | 3 × 3 | 4 | 45 | 525 | 420 | For ore deep in rock. Each of the four bots adds a quarter |
| Reactor | 2 × 2 | 1 | makes 90 | 1500 | 260 | As before |
| Power core | 3 × 3 | 1 | makes 240 | 4000 | 480 | Keeps three Fabricators III going |
| Fabricator I | 2 × 2 | 1 | 12 | 300 → 225 | 220 | |
| Fabricator II | 3 × 2 | 2 | 18 | 400 → 300 | 300 | |
| Fabricator III | 3 × 3 → 4 × 3 | 2 | 25 → 80 | 500 → 900 | 420 → 560 | The largest workshop, and the one that needs real power |

A packet of energy is 75 instead of 100. What small rooms and thrusters hold went down by the same share: command 225, radar 150, small thruster 225, medium 1125, large 2700. What guns hold did not change.

Shields give back what smaller packets take from them. They use 4.5 energy for each damage instead of 6, a light shield holds 600 instead of 800, and a heavy one 1800 instead of 2400. So one packet stops as much damage as before, and a full shield too.

## Goods

| Good | Recipe before (set) | Recipe now (set) | Raw units in one (calculated) | Stellium in one (calculated) |
|---|---|---|---|---|
| Power assembly, new | none | 10 wire, 4 truss, 4 control, 2 stellium → 4 in 20 s, Fabricator III | 6.3 | 0.5 |
| Reactor core | 6 steel, 4 control, 4 heat exchangers, 2 batteries, 2 stellium → 2 in 24 s | the same with 8 stellium → 4 in 60 s | 19.5 → 11.3 | 1 → 2 |
| Navigation array | 4 radars, 4 control, 4 batteries, 2 stellium → 2 in 28 s | the same with 8 stellium → 4 in 60 s | 20.5 → 11.8 | 1 → 2 |

All other recipes are as they were.

One core and one array take less in all than before, because the common parts of a batch now make four and not two. What each of them takes more of is stellium. A batch that was begun in an older version still makes two.

Every ship starts with 80 steel instead of 40, also the one that comes after a loss. More would leave its storage room nearly full. Wire, polymer and wafers stay at 20, 10 and 8. By the same step-by-step model as below, but in the order in which rivals build, the first Fabricator III then stands after 17 to 19 minutes instead of 19 to 22 (calculated).

## Another recipe takes time

| Fabricator | Before (set) | Now (set) |
|---|---|---|
| I | 0 s | 0 s |
| II | 0 s | 10 s |
| III | 0 s | 30 s |

The first recipe is free, and so is the one it is still set up for. Every other choice starts the full time, going back to the one before too. The running batch stops and gives its ingredients back, as before. A new limit, no recipe for a while, off and on, moving the room, and taking it apart and building it again do not shorten the wait.

## The warp drive

| Version | Raw units (calculated) | Stellium (calculated) | Making time in minutes (calculated) | Of that in a Fabricator III (calculated) | Energy for all of it (calculated) |
|---|---|---|---|---|---|
| 1 | 682 → 784 | 18 → 76 | 30.4 → 36.7 | 5.5 → 10.7 | 31,000 → 75,000 |
| 2 | 694 → 790 | 18 → 76 | 30.8 → 37.0 | 5.5 → 10.7 | 31,000 → 75,000 |
| 3 | 702 → 804 | 18 → 76 | 31.5 → 37.8 | 5.7 → 11.0 | 32,000 → 77,000 |
| 4 | 712 → 814 | 18 → 76 | 31.9 → 38.3 | 5.7 → 11.0 | 32,000 → 77,000 |

These raw units are for whole batches, so a few parts are left over. The Warp Energy Core takes 24 reactor cores instead of 8, and the Hyperspace Manifold 8 power assemblies more. Its other parts, and all of the Warp GNC, are as before. Four times the stellium is the big difference. All raw units together are only about 14 % more than in 0.15.5.

One reactor makes 75,000 energy in 14 minutes, a Power core in a little over 5.

### How many Fabricators III pay

| Fabricators III | Shortest making time in minutes, with two I and one II beside them (calculated) | End of the match with 70 ore a minute (calculated) | End of the match with 45 ore a minute (calculated) |
|---|---|---|---|
| 1 | 12 | 30 | 38 |
| 2 | 8 | 26 | 35 |
| 3 | 6 | 25 | 36 |
| 4 | 5 | 26 | 40 |
| 5 | not worked out | 28 | 43 |

A second one pays, a third hardly, and more of them cost more time than they save. With the 90 s for two of an earlier try it was different: 53, 36, 34 and 32 minutes with one to four of them. That try was dropped, because rivals then did not finish in 75 minutes.

The two right columns come from a small model that builds the factory step by step and assumes machines run 80 % of the time. It leaves out the start cargo, flying to far rocks and fights, so real matches take a good deal longer: two rivals needed 52 to 65 minutes in matches with these numbers but 120 steel at the start. It is good for comparing the rows, not for promising an end time.

How much of the time Fabricators III run on one finished ship that makes reactor cores, rooms close together, 30 bots, four minutes each after a minute to get going. This was with batches of 90 s and not of 60 s:

| Power aboard | One (played) | Two (played) | Three (played) | Four (played) |
|---|---|---|---|---|
| Two reactors | 100 % | 100 % | 70 to 77 % | 51 to 57 % |
| Three reactors | 100 % | 100 % | 99 to 100 % | 74 to 93 % |
| One Power core | 100 % | 100 % | 99 to 100 % | 68 to 82 % |

At 110 energy a second, the value before this one, a Power core kept only two going, and three ran 63 to 76 % of the time.

### Is there enough stellium?

A company that also builds a Power core and some heavy rooms needs about 85 (calculated). This is what lies in the rocks at the start of a match on the new map:

| Companies | Stellium on the map (calculated: counted on 12 maps each for 2 and 4, 3 maps for 8) | Needed by all together (calculated) |
|---|---|---|
| 2 | 1440 to 1640 | 170 |
| 4 | 1750 to 1985 | 340 |
| 8 | 2695 to 2980 | 680 |

## Seen in play

| What | Before (played) | Now (played) | How much was run |
|---|---|---|---|
| Ore aboard each minute, ore lying open | 115 with one Drill I | 173 with two Drill I, 225 with one Drill II | One ship, 20 bots, 200 s each |
| The same through a thick shell of rock | 65 | 142 and 176 | The same |
| Rivals have a Fabricator II | not compared | after 7.6 and 8.9 minutes | One match of two rivals, 26 minutes, still with 40 steel at the start |
| Rivals have a Fabricator III | not compared | after 16.0 and 18.8 minutes. Without the wait for another recipe 17.0 and 19.0 | The same seed with and without the wait |
| Share of the time a rival's Fabricator III waits for another recipe | 0 | 24 and 30 % | The same |
| Ten bots and one reactor: a light shield stops every shot of a cannon | for 47 s | for 45 s, and 89 % of all damage instead of 84 % | One layout, 8 starts each, two minutes or until the shield was shot away. The middle one of 8. The 8 now lie between 17 and 69 s, before between 29 and 49 s |
| The same with a heavy shield | for 102 s | for the whole two minutes | The same |
| A heavy shield against a heavy cannon and a heavy beam | for 11 and 20 s | for 11 and 20 s | The same |
| A light shield against a light beam | the whole two minutes | the whole two minutes | The same |
| Old saves that open and go on for 3 minutes with nothing lost | | 69 of 69 | Versions 0.10.1 to 0.15.5, on the joined branch, before reactor cores came four at a time |

With smaller packets alone, shields were weaker: 15 s and 73 s in the first two of those rows. The new values make up for it. They do more than that where energy is short and not hands: a cannon at a shield now takes 90 energy a second, which is what one reactor makes, and took 120 before. So a heavy shield with a single reactor holds out longer against light guns than in 0.15.5. Against heavy arms nothing changed.

## Answers to questions that came up

- **Should the running Warp Energy Core draw more power?** Left at 10 a second. The match ends at the moment all three rooms run, so the draw only counts while the core waits for the other two. With draws from 10 to 300 a second the win came 2 to 4 seconds after the other two were switched on, in 14 of 15 tries (played, one ship). The 15th took 37 seconds.
- **Does a Drill II need a power assembly?** No. It would have needed stellium to get at stellium. A test checks the whole catalogue: everything that digs, sees, stores, houses bots or makes things can be had without stellium, and so can power, thrusters and arms in at least one size.
- **Smaller quarters?** Better not. A 3 × 1 room with 5 bots or a 2 × 2 room with 6 made less at the same place, 11 to 21 % and 0 to 2 % (played, four layouts). Spreading today's rooms over the ship brings 2 to 22 % more. Nothing is built in.
- **What needs a power assembly?** Large thruster, Power core, the three heavy arms and the Hyperspace Manifold. No fabricator, no drill, nothing in the first ship or the one that comes after a loss.

## Matches that are already going

- They keep the price of every room and the parts list of their warp drive: 8 reactor cores, no power assemblies. A Fabricator III that stands or is planned keeps its size, its strength and its 25 energy a second.
- Recipes are the same for everybody. A warp drive that nobody has begun yet costs 40 stellium instead of 18 there and 0.6 more minutes in one Fabricator III, but 554 to 586 raw units instead of 682 to 712 (calculated).
- A batch that runs when the match is opened keeps the ingredients, the time and the two units it began with.
- Every fabricator counts as set up for the recipe it has. Another one takes the new time.
- Drill I needs a second bot for its old speed there too, and packets hold 75.
- Traders in those matches do not deal in power assemblies.

## Not known yet

- Rivals plan with one Fabricator III. Whether they ever build a second one is not part of this work.
- Whether companies trade more with each other. The check with five tries at four places is repeated once on the joined branch.
- What taking over abandoned ships does. It gives heavy rooms without their materials.
- Phones and browsers were not tested with these values.
