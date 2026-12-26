# How rivals fight, and what would make them better: study before any change

Based on `6a8c5f6`. No game source is changed on this branch. Nothing here is published.

## In short

Today's rivals fight badly for two reasons that cost nothing to fix. Their rooms are in the wrong places, and they leave fights that are even.

1. **The same parts, arranged better, win most duels.** On maps kept back until the end: 96% with light guns, 70% with heavy guns, 100% for the second ship (64 duels each). Guns and shield belong together at the front, power, cabin and storage right behind them, armour in front of the guns.
2. **Rivals leave even fights as soon as one gun is silent.** Holding on wins 98% (light) and 88% (heavy) of the duels against a captain like today's, when both have the better ship. With today's ship it helps only light guns. A fight that is hopeless has to be seen before it starts: then a small ship gets away 20 to 24 times out of 24.
3. **The better arrangement also wins races.** A rival that changes nothing but the places of its rooms, with one free order that people have too, won 25 of 28 races against today's rival (11 of 12 on maps kept back), most of them without a shot. It is only 2 to 4 minutes faster, but the first one wins everything.
4. **A forecast from what anybody can see is right in 83%**, today's odds in 73%, on ships neither of them knew. Much of what looks like a good guess is not one: whoever leaves loses, so a guess that decides about leaving proves itself.
5. **Raiding hurts rivals and wins nothing.** Three scripted players that plan for combat won 0 of 24 races. A rival that never fights won 5 of 8. Escorts are rare, not endless: 2 of 32 rivals built one at tables of four.

**Not shown:** that better arranged rivals suffer less from a raider in whole matches. It looked like half the losses on the first eight maps, and no difference was found on six new ones.

## Written down before the first measurement

**Questions**

1. Two ships have exactly the same rooms, counts, materials and stock. Does it matter how the rooms are arranged? How much of a difference does a better arrangement make to rivals as they are today?
2. Same ship on both sides. How much does it matter how the fight is led: what to aim at, what the bots do first, when to break off and come back?
3. Do the two add up, or does one only work with the other?
4. Mixes for the same money and for the same space: light, heavy, beams, shields, interceptors, armour. Which of these limits really holds a rival back when it builds in a match: money, material, space, crew or time?
5. How often is today's guess at who wins right, and is there a cheap one from visible data that is right more often?
6. Whole matches with today's rivals: length, winner, standstills, fights, losses, escorts, work per tick. This is what phase 2 is compared with, seed by seed.
7. How do today's rivals do against somebody who plans for combat? Three scripted players that give ordinary orders: a raider with heavy cannons, a ship with shields and beams, and an early rush with light cannons.

**Seeds**

| What | For trying things out | Kept back until the end | Not touched in phase 1 at all |
| --- | --- | --- | --- |
| Duels | 1 to 24 | 5001 to 5032 | 7001 to 7064 |
| Random ships for the guess at who wins | 101 to 340 | 5101 to 5340 | 7101 to 7340 |
| Whole matches | 801 to 816 with 2, 701 to 708 with 4 | 9001 to 9012 | 9501 to 9540 |

**Seeds and opponents for phase 2**, fixed now, before any measurement. Tuning happens on a computer only.

| | Seeds | Opponents | What for |
| --- | --- | --- | --- |
| Tuning | matches 10001 to 10400, duels 11001 to 11400. Each round takes the next ones, so nothing is played twice until all are used | Today's rivals, raider with heavy cannons, ship with shields and beams, early rush, a rival that never fights, and the best three of earlier rounds. Each counts the same | Changing weights and templates |
| Choosing | matches 12001 to 12040, duels 12101 to 12148 | The same ones, and mixes of them at one table | Picking one of the last few candidates. Never used to change one |
| Final | matches 9501 to 9540, duels 7001 to 7064, random ships 7101 to 7340 | The same ones, and one scripted opponent that is written only after tuning has ended | Looked at once, for the report. A failure is reported, not tuned away |

A candidate is measured by its worst result against any opponent first and by its average second, so that it does not only learn to beat itself. A match counts for it only if the race keeps its length: half of the matches over by 30 to 45 minutes, and no more standstills than today.

**A duel.** The seed picks a real map, a place in the open near rocks, a distance from 35 to 105 cells and a heading for each ship. Each seed is played twice, and the ships swap seat, place and heading. Both have the same stock and full batteries. It ends when

- one ship has no working gun, or no working cabin, for 5 seconds: it lost,
- one ship broke off and is out of reach (150 cells or in its own safe zone) while the other can still fight: it lost, and counts as *got away*,
- 4 minutes are over: nobody won. These are always counted and shown.

**What counts**

- Share of duels won, with nobody won as half. Intervals are 95%, by drawing whole seeds again and again, because the two duels of a seed belong together.
- Also the value of what each side lost, in reference credits, because a ship that gets away in one piece lost little.

**What would change my mind**

- A better arrangement stays in the proposal only if it wins at least 60% on the seeds kept back, with an interval that does not touch 50%, and does so with light and with heavy guns.
- The same limit goes for the way a fight is led.
- The new guess at who wins has to be right at least 10 points more often than today's, on ships and seeds it was not made with.
- If a ship built for the same money with today's arrangement and orders beats all of this, then what rivals build matters more than how, and phase 2 starts there.
- If the scripted players do not beat today's rivals clearly, rivals are not the problem that the audit says they are.

**Traps to check**: seat, starting side and heading in a mirror match; one hull shape; both sides aiming at the same thing; duels without a shot; duels that time out.

## Changed after the first measurements

Everything here was decided on the try-out seeds, before the seeds kept back were touched.

1. **Head start of 6 seconds.** In the first duels nobody shot. The pilots were not at their posts yet, both ships saw only 45 cells, and the rival ended its attack at once. Now both sides get 60 ticks before the duel counts.
2. **"Got away".** At first, following an enemy that flies off counted as breaking off, and 12 of 24 heavy duels had no winner. Now only a ship on its way to its own safe zone, or inside it, has broken off.
3. **A second measure.** In many heavy duels both ships turn for home. So the tables also show how often a ship lost less value than the other, which does not depend on who leaves when.
4. **Judging guesses.** I had planned to judge the guess at who wins on duels in which ships break off. That makes the guess right by itself, see question 5. It is now judged on duels in which both ships fight on.
5. **How a fight is led.** My first idea of leading it better ("best": the first guess at everything together) breaks off when the forecast is bad. That failed between equal ships. "Firm" came after it: machines that do not help rest, aim at what falls silent soonest, stay until 40% of the ship is gone. "Once" is the last one: the forecast may call a fight hopeless in the first 5 seconds, after that it is firm. That is the one played on the seeds kept back.
6. **Scripted players** first had no steel for their guns and looked for others in one place only. They keep steel now, take easy targets near them, and hold on in a fight as well.
7. **Random arrangements.** The first four were all the same ship, because the box they had to fit in was smaller than the ship. Fixed and played again.
8. **The rhythm of my test rivals** was one tick early. The control found that. The matches of the rearranged rival with two at the table were played again.
9. **Fewer runs at the end**, because the computer was needed for the tests of 0.10.1: 6 maps with the raider in place of 12, and 3 maps for the mixes in place of 6. Decided before I saw any of them.

## Results

Unless it says otherwise: 48 duels on 24 maps for each line, both seats, both places, two headings. "Share" counts nobody won as half. What stands in brackets is a 95% interval, by drawing whole seeds again. The audit of goods was clean in all of them.

### Is the stand fair?

- The same ship with the same orders on both sides: 22 won, 20 lost, 6 nobody. 52% (46% to 58%) of 48, seat and place swapped one by one. With heavy guns 8 to 8 and 32 nobody, 50%. No difference found.
- Duels without a shot: 0 in the crossed table, 1 of 768 on the seeds kept back. In the unequal duels up to 14 of 24, because the weaker ship is gone before the first shot.
- The control for whole matches plays the same orders as the game's own rival from outside, and ends at the same tick with the same winner (seeds 801 and 802).

### Questions 1 to 3: arrangement and leading

The same parts, the same goods aboard, full batteries. "New" stands for the new arrangement, "today" and "firm" for how the fight is led. The other side is always today's ship led as today.

| Ship | New arrangement only | Firm only | Both |
| --- | --- | --- | --- |
| Main ship, two light guns | **97%** (93 to 100) | **78%** (67 to 89) | **98%** (94 to 100) |
| Main ship, two heavy guns | **72%** (64 to 80) | 50% (42 to 58) | **97%** (92 to 100) |
| Second ship, one light gun | **100%** | 54% (47 to 63) | **100%** |
| Lost less value: light, heavy, second | 99%, 96%, 99% | 57%, 51%, 50% | 100%, 98%, 97% |

And between two ships that both have the new arrangement, firm against today: light 98% (95 to 100), heavy 90% (82 to 96), second ship 54% (51 to 58).

- **The arrangement decides.** It holds for all three ships and by both measures. Damage done, light: 860 against 275 with the same guns. Value lost: 41 against 680 credits (light), 484 against 2318 (heavy).
- **Leading better needs the better ship.** With today's arrangement it helps only light guns. For heavy guns and the second ship no difference was found. With the new arrangement it helps heavy guns too.
- **One light gun does not get through one shield that covers it.** 44 of 48 duels between two new second ships ran into the time limit. A second ship like that protects itself and threatens nobody. Two main ships with light guns, both new and both led well, also stood off in 37 of 48. With heavy guns 45 of 48 were decided. **So once all rivals build better, light guns alone will not decide a fight any more.**

What today's ships do wrong:

- The shield of the main ship covers the upper gun only. The lower gun, which is built when it feels threatened, stands outside it. The shield of the second ship covers neither gun nor cabin. It took no damage at all in those duels.
- Armour hangs at the corners, where no shot comes from.
- Goods are not the problem: guns and shields were without steel or energy 0% to 15% of the time (30% in the long standoffs between second ships), posts were manned 80% to 99%, and 0 to 3 bots died in a duel.

One change at a time, light guns, 24 duels each:

| Change | Against today's ship | Against the new one |
| --- | --- | --- |
| Only the shield in a better place | 65% (50 to 79) | |
| Only the armour in front of the lower gun | 48% (40 to 56), no difference found | |
| New, but without the armour in front | 17% (4 to 29) | 0% |
| New, but reactors and storage far from the guns | 67% (44 to 85) | 4% (0 to 10) |
| Found by a search of 20000 tries on paper | 88% (79 to 96), other dice 69% (54 to 83) | 21% (10 to 33) |
| Six arrangements by chance | 0% to 44% | |

So it takes all of it together, and a drawing by hand beat the search. One of the six by chance (`any2`) is a warning: today's captain gave up so often that the new ship "won" only 3 and lost 6 of 24 against it, although it lost 263 credits and did damage of 1849.

How a fight is led, one change at a time, both ships with the new arrangement, against today's way:

| Change | Light | Heavy |
| --- | --- | --- |
| Does not give up early | 95% (90 to 99) | 82% (73 to 91) |
| That, and machines rest, guns and shields first | 97% (94 to 100) | 83% (75 to 92) |
| That, and aims at what falls silent soonest | 95% (90 to 99) | 88% (80 to 95) |
| Leaves when the forecast is bad | 46% (36 to 55) | 70% (64 to 76) |

- **Today's rivals lose equal fights because they leave.** In 96 duels between equal ships against a firm captain, 77 of their attacks ended because their own odds fell below 0.55, half of them after 12 to 48 seconds. One silent gun is enough for that, because the odds count damage squared. At the next hit they go home, and whoever turns first gets shot in the back. (I first blamed their rule about 40 seconds without harm. It never ended one of these.)
- Letting machines rest: no difference found. Aiming at what falls silent soonest: maybe a little with heavy guns (82% and 88%, the intervals overlap). Going for the cabin first is a disaster: 2% light, 4% heavy, 8% second ship (24 duels each on the first rules).

**When to leave.** A weaker ship against a stronger one, 24 duels each. The weaker one never won, however it was led.

| Weaker : stronger | Leaves when | Got away | Value it lost |
| --- | --- | --- | --- |
| Second ship : main ship, today's arrangement | today's rule | 20 of 24 | 61 |
| | the forecast says hopeless | 20 of 24 | 62 |
| | firm, 40% gone | 0 of 24 | 413 |
| The same, new arrangement | the forecast says hopeless | 24 of 24 | 23 |
| | firm | 0 of 24 | 353 |
| Light main ship : heavy main ship | the forecast says hopeless | 20 to 22 of 24 | 1062 to 1525 |
| | firm | 0 of 24 | 932 to 951, and it cannot shoot any more |

So: judge before the fight, leave at once when it is hopeless, and otherwise stay. When the forecast may also end a fight later on, it gives up equal fights again (21% against firm, light, 13 to 30). So the way I propose asks it **once, when a fight begins**, and is firm after that. Between equal ships that wins as much as firm (98% light, 90% heavy against today's way), and it gets the weaker ship away as often as leaving at once.

### Question 4: mixes and limits

Everything here is on today's numbers and prices, on the same hull, both ships led by the same firm captain. It is a baseline for the coming changes, not advice. 6 duels for each pair on three maps, 588 in all.

| Same money, about 1400 (330 duels) | Won of all | Same money, about 2700 (168) | Won of all | Same space, four rows of guns, heavy shield (90) | Won of all |
| --- | --- | --- | --- | --- | --- |
| Heavy beam, heavy shield | 94% | 4 light cannons, heavy beam, heavy shield | 85% | 2 heavy beams | 90% |
| 3 light cannons, shield | 74% | 6 light cannons, heavy shield | 74% | 2 heavy cannons | 60% |
| 2 light cannons, heavy shield | 73% | 2 heavy beams, heavy shield, 2 interceptors | 73% | Heavy beam and 2 light cannons | 58% |
| Heavy beam, shield, interceptor | 73% | 3 heavy beams, armour only | 49% | 4 light cannons | 43% |
| 3 light beams, 2 shields | 53% | 6 light beams, heavy shield | 46% | Heavy cannon and 2 light ones | 40% |
| 4 light cannons | 41% | 2 heavy cannons, heavy shield | 36% | 4 light beams | 8% |
| Heavy cannon, shield, interceptor | 35% | 8 light cannons | 29% | | |
| 3 light cannons, interceptor | 33% | 2 heavy cannons, shield, interceptor | 10% | | |
| 3 light cannons, armour | 32% | | | | |
| 4 light beams | 31% | | | | |
| Heavy cannon, shield, armour | 13% | | | | |

- The heavy beam with a heavy shield is the best for its money and in its space.
- **A heavy cannon is worth its space and not its price**: 60% in the same space, 10% to 36% for the same money. That agrees with the audit, and with the wish to make cannons stronger. If it also gets dearer, both have to be looked at together.
- A shield belongs to nearly every good mix. Guns only, or guns and armour, are at the bottom.
- Only three maps, so differences of 10 points mean nothing. Not every mix was tried in more than one arrangement.

**What holds a rival back when it builds**, measured every 20 seconds in 16 matches with two rivals: ore 41% of the time, machines 33%, the ship under way 13%, bots building or a place taken 13%, room aboard 0%. Money is no limit, because rivals make everything themselves. They end with 89 credits (half of them) and buy 61 units of ore in a match. Space and crew are no limit up to two heavy guns:

| | Value | Ore | Machine minutes | Cells | Posts |
| --- | --- | --- | --- | --- | --- |
| Cannon, heavy cannon | 336, 976 | 48, 100 | 1.1, 2.4 | 2, 6 | 1, 2 |
| Beam, heavy beam | 312, 740 | 36, 76 | 1.1, 2.5 | 2, 6 | 1, 2 |
| Shield, heavy shield | 198, 536 | 28, 62 | 0.8, 1.9 | 1, 4 | 1, 1 |
| Wedge, plating | 22, 44 | 8, 8 | 0.1, 0.1 | 1, 1 | 0, 0 |
| Main ship with light guns, with heavy guns | 6464, 7744 | 702, 824 | 13.2, 16.1 | 121, 129 | 15, 17 |
| Second ship | 2316 | 272 | 4.7 | 48 | 5 |

Of 20 bots, 13 may stand at posts. In a fight the cabin, two reactors, two heavy guns and a shield need 8. **Two heavy guns instead of two light ones cost 104 ore and 3 machine minutes. A second ship costs 272 ore and 5 machine minutes** and is weaker than either. Rivals spend it in the wrong place.

### Question 5: the guess at who wins

240 pairs of ships by chance. Two in five are ships of rivals and scripted players, the rest are hulls with a random mix. Both sides fight on until one is silent.

| Guess | Right at the start | Right after 20 s | Guns and shields of equal value, at the start |
| --- | --- | --- | --- |
| Today's odds | 80% (74 to 85) of 234 | 85% (79 to 90) of 155 | 71% (60 to 81) of 78 |
| Only the value of guns and shields | 83% (78 to 88) | 87% (81 to 92) | 69% (59 to 79) |
| Forecast, as first written | 87% (83 to 91) | 93% (88 to 97) | 81% (72 to 88) |

- **A trap that anybody can fall into.** On the same 240 pairs, when ships leave by today's odds, today's odds are right in 88% and the forecast in 82%. When ships leave by the forecast, it is 78% and 97%. Whoever leaves loses, so a guess that decides about leaving proves itself.
- The 58% of the earlier audit came from ships built to be equal in money or width. On ships that differ it is much better than that. Counting credits does as well as today's odds.
- Trying 135 other values for the forecast changed little: 86% to 90% on the same ships. I took a middle one (bots bring a shield 70 energy a second, reactors start 80% full).

On ships and maps it was not made with (240 pairs, 226 decided): today's odds 73% (68 to 79), value of guns and shields 75% (69 to 81), forecast **83%** (78 to 88). The forecast is right 10.2 points more often (3 to 16) at the start and 7 points (0 to 14) after 20 seconds. My limit was 10 points, so it passes at the start by a hair and not later on. In the half it is surest about it is right in 96%, today's odds in 86%. When it called a fight hopeless, 59 of 62 were lost.

Both guesses can be worked out from what a seat sees. A forecast plays 14 half seconds in half of the cases, 39 in 95%, and 178 at most.

### Question 6: whole matches with today's rivals

| | 2 rivals, 16 matches | 4 rivals, 8 matches |
| --- | --- | --- |
| Length: shortest, half, longest | 29:17, 34:58, 46:15 | 30:29, 34:16, 35:35 |
| Over in 30 to 45 minutes | 81% | 100% |
| Standstills | 1 | 1 |
| Matches with a shot | 19% | 88% |
| Shots in a match | 8 | 47 |
| Fights started in a match | 0.6 | 2.1 |
| Value of modules lost, for each rival | 24 | 285 |
| Best ship silenced, for each rival | 0.1 | 0.3 |
| Could shoot again | 2 of 2, half within 0:45 | 8 of 9, half within 1:14 |
| Built a second ship | 3% of rivals | 6% |
| Time with a second ship | 1% | 1% |
| First gun, half by | 11:38 | 12:18 |

- **Escorts are not the problem that we feared.** They are rare, not endless.
- **Rivals hardly ever fight.** Of 67 fights that they started in these matches and the ones below, 30 ended without a shot. 26 of those went after somebody who leads and never got to shoot.
- When they shoot at somebody armed, they silence them in 17 of 33 fights. They mostly choose weaker ships: 17 of the 33 had odds above 2.

**The same rival with nothing but its ship arranged anew.** As soon as it has all the parts it moves them with one ordinary `refit`, which is free, for people too. Every decision is still today's. Compared on the same seeds:

| Seats | Pairs | Length, minutes | Value each rival lost |
| --- | --- | --- | --- |
| 2 rivals: one of them | 16 | -3.6 (-6.5 to -1.1) | +12 (-11 to +47), too few fights to tell |
| 4 rivals: all | 8 | -1.6 (-2.4 to -0.6) | -168 (-386 to +12) |
| Heavy raider and 3 | 8 | -7.4 (-12.3 to -3.8) | **-1117** (-2251 to -104) |
| Beams and 3 | 8 | -5.0 (-7.9 to -2.2) | -216 (-768 to +258), no difference found |
| Early rush and 3 | 8 | -4.9 (-6.5 to -3.2) | -44 (-100 to +15), no difference found |

- With two at the table **the rearranged rival won 14 of 16 races** (69% to 100%), most of them without a shot. Its machines ran 36% of the time, against 33% for the rival beside it, and its bots carried less (47% of their time against 50%), probably because the ways are shorter. That cause is not proven. A race goes to whoever is a little faster, so a small gain wins most of them.
- In a first run it acted one tick earlier than the game's own rivals do and won 16 of 16. I found that with the control below and played them again. The two runs also show how much chance there is in one match.
- The control says that this is not a trick of the test: the same test rival without rearranging plays exactly the match that the game's own rival plays.
- With heavy cannons in place of the light ones it also won 14 of 16 (69% to 100%), so at today's price heavy guns do not cost it the race.

### Question 7: scripted players against today's rivals

8 matches each, one scripted player and three of today's rivals. The seat goes round with the seed.

| | Raider, two heavy cannons | Heavy beams and shields | Early light rush |
| --- | --- | --- | --- |
| First gun, half by (rivals: 12:36) | 9:03 | 8:19 | 5:18 |
| Raids in a match | 6.6 | 5.1 | 4.9 |
| Value it lost | 250 | 6 | 433 |
| Value each rival lost | 2098 | 955 | 189 |
| Each rival silenced | 0.8 times | 0.3 times | 0.2 times |
| Length of half of the matches (without: 34:16) | 41:07 | 37:45 | 38:01 |
| Standstills in 8 matches (without: 1) | 12 | 6 | 2 |
| **Races it won** | **0 of 8** | **0 of 8** | **0 of 8** |

- Somebody who plans for combat does what they like with today's rivals, as the audit said. In 24 matches rivals started 21 fights. 5 were against the scripted player, and one of those silenced it.
- **But raiding does not win the race.** It makes matches 3 to 7 minutes longer, and the raiders had no project module at all when somebody else won. In 8 matches with a rival that has no guns and never fights, that one won 5 (25% to 88%). So a rival that is only better at fighting will annoy people and still lose. It has to fight when that helps the race: for ore, against whoever leads, and to be left alone.

### Seeds kept back

Played once, after everything above was fixed. 32 maps, 64 duels a line, against today's ship led as today.

| Ship | New arrangement only | Leading only (once) | Both | Both, against the new ship led as today |
| --- | --- | --- | --- | --- |
| Main ship, two light guns | **96%** (93 to 99) | **80%** (70 to 89) | **100%** | 98% (96 to 100) |
| Main ship, two heavy guns | **70%** (63 to 77) | 57% (50 to 64) | **98%** (96 to 100) | 88% (80 to 95) |
| Second ship, one light gun | **100%** | 55% (47 to 64) | **100%** | 52% (50 to 55), 61 of 64 ran out of time |

- The arrangement passes the limit set before (60%, not touching 50%, light and heavy).
- Leading passes it with light guns and **not** with heavy ones on today's ship. On the new ship it passes with both.

Whole matches on new maps, today's rivals against the rearranged ones, on the same seeds:

| Seats | Pairs | Won by the rearranged one | Length, minutes | Value each rival lost |
| --- | --- | --- | --- | --- |
| Two rivals, one of them rearranged | 12 | **11 of 12** (75% to 100%) | **-2.2** (-3.7 to -0.7) | hardly any fights |
| Raider and three rivals | 6 | | -0.3 (-1.6 to +0.8), no difference found | -442 (-1270 to +446), **no difference found** |

- The faster race is confirmed. **That the arrangement halves what a raider can do is not.** The try-out maps showed it clearly (-1117), these six do not. One raid that goes well costs a rival 2000 to 5000 credits, so it takes many more maps to see it.
- 12 maps were planned for the raider. I played 6 because the computer was needed for the tests of 0.10.1. I decided that before I saw any of them.
- With one rearranged rival only 58% of the matches ended in 30 to 45 minutes. All others were shorter, 27:46 at the least. A better rival makes the race shorter for people as well. That has to be watched in phase 2.

### Work for each tick

On this computer (i5-4590 from 2014, others at work on it), in a match of four rivals after 25 minutes. The middle of 200 to 500 tries:

| | ms |
| --- | --- |
| A whole tick | 1.5 |
| The view of one seat, everything a rival decides at one look | 0.6 and 0.5 |
| One forecast | 0.25 |
| One candidate design: `inspect`, ways of the bots, one forecast | 1.4 |
| 100 tries of the search on paper | 66 |

So the most that the proposal allows in one tick, six forecasts or one candidate, is about 1.5 ms here, as much again as a tick costs now. A phone is slower, perhaps four or five times, which would be 6 to 8 ms of the 100 ms that a tick lasts. **That is a guess. It was not measured on a phone.** The search on paper is for a computer only.

Slowest ticks in whole matches are not reported as a result, because browser tests ran beside them. They were 1.8 ms in 95% of the ticks and 5.8 ms in 99% with two rivals.

### What I could not settle

- **Raiders in whole matches.** Whether better arranged rivals suffer less is open: clear on eight maps, no difference found on six new ones. About 40 maps would be needed.
- **Own deck.** Armour in front of the guns works because a ship's own deck does not block its own guns, "for now" as `decisions.md` says. If that changes, the new arrangement has to be drawn again.
- **Distance and heading in a fight.** Ships were set down at different ones, but no way of leading chose them. The game's own attack order did.
- **People.** The raider, the beams and the rush are scripts. A person will find other weak spots.
- **Phones and the screen.** Nothing here was played in a browser or measured on a phone.
- **Both at once in whole matches.** The better arrangement was tried there. The better way to lead was tried in duels only, because it needs a change in `src/`.
- **One family of ships.** All have about the size of today's rivals.

### The game's numbers: recommendations only

Nothing was changed. On today's numbers a heavy cannon is weak for its price (10% to 36% of duels for the same money) and good for its space (60%). The heavy beam with a heavy shield is the best of both. Light guns alone stand off against a shield that covers what they shoot at. Whoever changes heavy guns should play the mixes again with the new damage and the new price together, because one takes back what the other gives.

### What will still hold after the coming changes

Kenneth has decided on changes that come before the new rivals: no fixed share of bots kept back for carrying (the 35% rule), a battery room, stronger heavy cannons, beams that burn all the time, and heavy guns that cost 3 to 3.5 times a light one in ingredients. Everything here was measured on the frozen numbers of `6a8c5f6`. Two values of the forecast were fitted on them (how fast bots bring energy to a shield, how full reactors start). Everything else was drawn or decided by hand.

| Finding | Damage of guns | Price of heavy guns | 35% rule | So |
| --- | --- | --- | --- | --- |
| The arrangement decides duels | the size of the effect | no | hardly: 6 to 8 of 13 posts are used in a fight | holds. It was the same for light guns, heavy guns and one gun |
| The rearranged rival is faster in the race | no | no | **yes**, more bots free to carry may shrink it | play again after the bots change |
| Today's rivals leave equal fights, holding on wins | the size of the effect | no | no | holds. It comes from their own limit of 0.55 on the odds |
| Ask the forecast once, when a fight begins | no | no | no | holds |
| How often each guess is right | **yes**, the percentages | only "value of guns and shields" | **yes**, it counts posts | the way of testing holds, the numbers have to be taken again |
| Light guns do not get through a covering shield: standoffs | **yes** | no | a little | true while light guns and shields stay as they are |
| Heavy ship beats light ship 24 of 24 | **yes** | no | no | even more so with 180 damage |
| Two heavy guns cost little more ore than two light ones, and less than a second ship | no | **yes** | no | today 104 ore more. At 3 to 3.5 times it is about 140 to 170 more |
| Rearranged rival with heavy guns still wins 14 of 16 races | **yes** | **yes** | a little | play again |
| Mixes for the same money and space | **yes** | **yes** | a little | only a baseline |
| Waiting for ore and machines, never for money or room | no | a little | **yes** for machines | direction holds |
| Raiders hurt rivals and win no race | the size of the effect | **yes** | a little | play again |
| Rivals rarely fight, rarely build a second ship | no | no | no | holds, it is their rules |
| Saving and size of the memory | no | no | no | holds |

## Proposal for phase 2

The six layers that Kenneth approved, with what this study says about each. Everything stays a rival that reads the `View` of its seat and answers with `Command`s. `decide(view, mind)` stays the only door.

### Rules for all layers

- **No clock, no chance, no other seat.** Only `+ - * /`, `Math.sqrt`, `min`, `max`, `floor` and `round`, and the functions in `shared/math.ts`. Those are exact in every browser engine. Where a rival should vary, it uses the seat, the tick and its ship's number, so there is no dice state to save.
- **Work is counted, never timed.** A search stops after a number of steps and goes on at the next look. The count and the place where it stopped are saved.
- **When a layer thinks follows from the tick and the seat**, as it does today with `(tick + seat * 7) % 20`. There is no list of appointments that a save could lose. Everything that happens in between ("I was shot at", "a step is done") is seen by comparing the view with saved numbers.
- **At most one heavy piece of thinking in a look**: either one candidate design or up to six forecasts. The three or four seats look at different ticks, so a tick has at most one of them.
- **Everything between two looks is in `corp.mind`** as plain JSON: no `Map`, `Set`, `undefined` or class. Tables that a module works out once from the catalogue (like `ORE` in `travel.ts`) are fine, because they do not depend on the match.

| Layer | How often | Work at most | Saved in `corp.mind` | Size |
| --- | --- | --- | --- | --- |
| 1 What it knows | every look, 20 ticks | as `survey` today | rocks and feuds as today, and the last 8 ships it saw | 1.9 kB today, 0.6 kB new |
| 2 What it wants | every 100 ticks, and after a loss | 5 goals, a fixed sum each | goal, since when, what guns have cost since the last project part, when a step was last finished | 0.15 kB |
| 3 What to make | recipes every look, order of steps every 100 ticks | 4 orders of steps, one `expand` for each step | names of the next steps | 0.2 kB |
| 4 What to fly | one candidate a look, only while a goal asks for one | 8 candidates, each with one `inspect` and one forecast | chosen role and pattern, next candidate, best so far and its score, why others were dropped (a code each) | 0.25 kB |
| 5 What each ship does | every look, every 10 ticks for a ship in a fight | 6 forecasts of 240 half seconds | for each ship: branch, target, module, since, strength at the start | 0.15 kB a ship |
| 6 Tuning | never on a phone | | nothing | 0 |

That makes about 3.3 kB for a rival in a long match. A test holds it below 6 kB. The host's full copy is 210 kB after 5 minutes and 380 kB after 30 with four seats, so three rivals add about 1% to it.

### Layer 1: what it knows (`survey.ts`, new `sights.ts`)

Stays: all of `survey`: counting goods in rooms, machines and hands, bills, `wants`, `soon`, `scarce`, `affordable`. It is right and it is cheap.

New: a view forgets how an armed ship looked as soon as it is out of sight. `contacts` only keeps the place. So a rival never knows what it is arming against.

```ts
interface Sight { owner: Seat; tick: Tick; x: number; y: number; guns: number; heavy: boolean; beams: boolean; shields: number; holds: number; second: boolean }
interface Mind { brain: 2; seen: Record<ShipId, Sight>; /* and what it remembers today */ }
interface Facts extends Survey { foes: { id: ShipId; ship: RivalShipView; score: number }[]; threat: Sight | null }
```

In: `View`, `Mind`. Out: `Facts`. All of `Facts` is built again at every look, only `seen` is remembered.

### Layer 2: what it wants (new `goals.ts`)

Today: a fixed list, with repairs, steel, the second ship and a second gun pushed in front. The second ship is also built when an ore cannot be found, and that has nothing to do with fighting.

```ts
type GoalKind = 'project' | 'industry' | 'ore' | 'defence' | 'raid';
interface Goal { kind: GoalKind; since: Tick; arms: number /* ore spent on guns since the last project part */; done: Tick /* when a step was last finished */ }
function choose(f: Facts, mind: Mind, w: Weights): Goal
```

Each goal gets a whole number from 0 to 1000 from a short sum: how far the project is and how far others are, what an extra machine would save, how strong the strongest ship seen is against its own (the forecast), who shot at it. The old goal stays unless another one is better by a fixed margin, so it does not waver.

**What keeps the race going and stops endless escorts.** These are fixed limits, not weights, so that tuning cannot remove them:

1. All guns, shields, armour and second ships together cost at most a quarter of the ore it has used so far, and a third for five minutes after it was shot at. Today two light guns and a shield are 124 of 702 ore, 18%. The bill is read from the catalogue, so dearer heavy guns mean fewer of them and not a slower race.
2. One second ship at a time and two in a match, as today. A new one only if the last one did something: it fired, was fired at or found ore.
3. After five minutes without a finished step, `defence` and `raid` are out until one is finished.
4. When only project parts are left and no stronger ship is about, only `project` counts.
5. A raid ends after three minutes or 40 seconds without harm, and the next one has to wait, all as today (`LASTS`, `VAIN`, `PEACE`).

### Layer 3: what to make (`factory.ts`, `growth.ts`)

Stays: `bills`, `expand`, `recipes`, `turnedAway`, `scrap`, and all of `trade.ts`. Rivals waited for ore 41% of the time and for machines 33%. They never waited for money. So the way to more guns is a better order, not a richer rival.

New: which step comes next. For up to four orders of the next steps it adds up ore still to find (with the way to the rocks it knows), machine time and posts, and takes the soonest. A step that needs more posts than the crew has brings its bunks with it.

```ts
interface Job { name: string; why: GoalKind; parts: ModuleType[]; bill: Stock }
function order(f: Facts, goal: Goal, jobs: readonly Job[]): Survey['steps']
```

### Layer 4: what to fly (new `rooms.ts`, `design.ts`)

Today: fixed coordinates. This is the largest gain in the study and the cheapest to take.

A **group of rooms** is a small drawing like the ones in `lab/ships.ts`, with one side that joins on: the corridor. A ship is a spine of corridors with groups hung on it.

| Group | What is in it |
| --- | --- |
| Bow, light | gun, shield, gun, one above the other, a corridor behind them, armour hanging in front with the free cell that guns need |
| Bow, heavy | the same with heavy cannons, or heavy beams with a heavy shield |
| Heart | reactor and cabin right behind the bow, storage next to it. The battery room goes here when there is one |
| Works | fabricators and storage around one corridor |
| Bunks and tail | quarters, thrusters |
| Project | the three project modules, at the far end from the bow |

```ts
interface Group { name: string; parts: Placed[]; joins: Cell }          // plain constants in the game
interface Role { name: 'works' | 'gunship' | 'escort' | 'raider' | 'hauler'; groups: string[] }
interface Pattern { role: string; bow: string; armour: 0 | 1 | 2 }        // this is what is saved
interface Search { next: number; best: number; score: number; dropped: number[] }
function layout(p: Pattern, have: readonly ModuleType[]): Placed[]        // always gives the same answer, so it is not saved
```

- A candidate has to pass the builder's own `inspect`, and the order goes through `refit` or `buildShip` like a person's.
- A finished ship can be rearranged with one `refit` order: it is free and immediate while the ship is still and undamaged, for people as well. So a rival can grow in any order and take its fighting shape as soon as it has the parts. Goods and energy stay as they were (checked).
- At most 8 candidates: three bows, two amounts of armour, and the present ship as it is. Each gets a score from the forecast against the strongest ship it has seen (or against its own kind if it has seen none), minus the ways its bots walk, minus what it costs in time.
- Roles: `works` is the main ship. `escort` stays with it. `raider` goes to others' rocks. `hauler` carries between a second place to mine and the main ship. `gunship` is a second ship with a heavy bow and is only for whoever is ahead in industry. Which roles a rival leans to depends on its seat, so four rivals are not four copies.

### Layer 5: what each ship does (`travel.ts`, `war.ts`, `guard.ts`, new `helm.ts`, `foresee.ts`)

Stays: the branches of `travel` (home, aside, depot, mine, gather, scout), `trade`, and the handing over of steel. They become the leaves of a fixed list that is read from the top at every look. The first branch that applies wins, so a better reason always interrupts a lesser one:

1. truce, or no working cabin: go home and repair
2. in a fight that is lost: leave
3. in a fight: shoot at what falls silent soonest
4. a fight worth starting: start it
5. hand goods over, keep still while a design waits
6. depot, ore, loose goods, looking around

```ts
interface Duty { branch: Branch; target: number; module: ModuleId | null; since: Tick; strength: number; bad: number }
interface Forecast { score: number; seconds: number; aim: ModuleId | null }
function foresee(we: ShipView, they: ShipView, budget: Steps): Forecast
function helm(f: Facts, duty: Duty, budget: Steps): Command[]
```

From the study:

- The forecast (`lab/foresee.ts`) decides **whether** to fight and **what to aim at**. It is right more often than today's odds, see question 5. It reads damage, reload, shields and posts from the shared tables and copies none of them, so it follows every later change of numbers. Today's lab copy has the 35% rule written into it, and that line goes when the rule goes. A beam that burns all the time becomes damage in every half second, a cannon stays a hit when it is loaded.
- It does **not** decide when to leave a fight between equals. Asked again and again in a fight, it gives up equal fights. So it may call a fight hopeless once, in the first 5 seconds. After that the ship stays until 40% of it is gone, the other one is silent or out of reach.
- The limit of 0.55 on the odds goes. It ended 77 of 96 equal fights, mostly when the first gun fell silent. The other reasons to stop stay as they are: three minutes, 40 seconds without harm, truce, safe zone.
- The search in a fight is small: up to three modules to aim at, times stay or leave, one forecast each. More is not worth it until something shows that where a ship stands makes a difference. That was not tested here.

### Layer 6: tuning on a computer (`tests/belt-foundry/breed.mts`)

About 25 whole numbers (weights and limits of layers 2 to 5) and the choice of patterns. Six survivors and 18 children a round. Each child plays 24 duels and 8 matches from the tuning list above. A child whose matches are longer than today's, or that stands still, is out before it is measured by its fights. The score is the worst result against any opponent, then the average. On this computer, with two processes and others at work too, that is about an hour a round, so a night is 8 to 12 rounds. That is few. It is enough to set weights, not to discover ships. Those come from drawings: a search on paper found worse ones than a hand did. The result is a file with plain numbers and drawings. Nothing is learned on a phone.

### Saved matches from 0.10.x

What happens today when the rules number changes (checked with `problemOf`): a match that was left properly still opens. A match whose app was killed, with up to 15 seconds of orders after the last full copy, is refused with "That match was saved by another version of the game."

Two versions with new shared rules come before this one (bots and battery, then guns). So a 0.10.x match cannot go on exactly as it would have under 0.10.x, whatever the rivals do. What this version can promise:

1. **Every match that opens keeps the rivals it began with.** A new match gets `mind.brain = 2`. A mind without that is played by the present code, moved as it is to `rivals/first/` (1199 lines, 11 kB compressed). No fields have to be guessed, and nobody's opponent changes in the middle of a match. The copy goes away two releases later.
2. **From the version right before it, everything opens**, killed apps included, and goes on to the last byte as it would have. For that this version may change nothing but rivals, and the reader accepts the rules number before it as well as its own. `SCHEMA` stays as it is.
3. **For older ones I recommend a change that is not about rivals**: open them at the last full copy in place of refusing them. That loses at most 15 seconds of play. Not tried here: what a guest's phone does when the host forgets an order it had already confirmed. That needs a test first.

Without the old copy, missing fields of a mind would be filled in and old matches would get new rivals half way. That is simpler, but then point 2 is lost.

### Tests that have to pass

- **It only knows what it sees.** Take a match at 20 moments. For each seat change everything it cannot see: goods, money, plans and minds of others, ships out of sight, ore in rocks it has not looked at. Build the view again, and both the view and the orders have to be the same to the last byte. A second test reads the imports: only `index.ts` may touch `core/`, all other files of the rivals only `shared/`. That is so today.
- **Save and resume.** `tests/belt-foundry/rivals-resume.mts` on this branch saves and loads at chosen moments and plays on beside a match that was never saved: a machine in the middle of a batch, a design that waits for material, a second ship half built, a fight, the way home, a visit to the depot. The state has to be the same to the last byte and the winner as well. Today's rivals and the rearranged ones pass it: 11 matches, saved and loaded 339 times at those moments. Phase 2 adds: in the middle of a search for a design, just after a goal changed, and a raid. `resumed` in `again.ts` (e568ecd) and `scripts/e2e-belt-foundry-resume.ts` get a table with new rivals, so that it is also checked from Games over Resume.
- **It stays small.** `JSON.stringify(mind)` below 6 kB, equal after a round through JSON, and no look over its number of steps.
- **The race keeps its pace.** Half of the matches over in 30 to 45 minutes, no more standstills than today, second ships as limited above.

### Order of work, each step on its own and easy to take back

| Step | Files | Measured by | Goes on if |
| --- | --- | --- | --- |
| 0 | `rivals/first/` (copy), `rivals/index.ts`, `net/authority.ts`, a match saved by the version before as a fixture. The baseline below played again on the new rules | old match goes on to the same end | the same to the last byte |
| 1 | `rooms.ts`: new arrangement for the main and the second ship, one `refit` when the parts are there | duels and matches of this study | as good as the test rival here |
| 2 | `foresee.ts`, `war.ts`: whether to fight, what to aim at, hold on | accuracy, duels, fights picked in matches | 10 points more often right than today, or it stays out |
| 3 | `helm.ts`: the list of branches in place of `errand` and `war`, first with exactly today's behaviour | same matches as before, order for order | no difference |
| 4 | `sights.ts`, `design.ts`: candidates, heavy bows, roles | matches with the scripted players | better against the worst of them, race not longer |
| 5 | `goals.ts`, order of steps in `factory.ts` | race length, standstills, share spent on guns | race keeps its length |
| 6 | `breed.mts`, `weights.ts` | choosing list, then the final list once | reported as it is |

If only one step is ever taken, take step 1. Steps 1 and 2 can be switched off with one constant each. Step 3 changes no behaviour at all, so it can be checked exactly.

## The baseline, and how to play it again

The rules and numbers are those of `6a8c5f6` (rules 10.14). Nothing under `src/` is changed on this branch. The maps for four players are different in 0.10.1 (`e568ecd` changed `rocks.ts` and `world.ts`), so the first thing to do on any new version is to play the baseline again there.

`tests/belt-foundry/lab/baseline/` holds:

| File | What |
| --- | --- |
| `designs.json` | every ship of the study, as a drawing and as a list of modules |
| `duels.jsonl.gz` | 3452 duels: ship, arrangement and way of leading for both sides, seed, seat, and what came of it |
| `matches.jsonl.gz` | 156 whole matches with fights, losses and what every step waited for |
| `odds.jsonl.gz` | 480 pairs of random ships, how they looked to each other, and who won |
| `mixes.jsonl.gz` | duels between mixes for the same money and the same space |

To compare after a change, play the same ones into a **new, empty file**, and then compare pair by pair. What is already in a file is never played again. `rivals-odds.mts` and `rivals-mixes.mts` print their whole table from such a file, so for the old one unpack the `.gz` and give it as `--out`.

```sh
# Arrangement and leading, on the seeds for trying out (864 duels, 10 to 20 minutes with two processes)
npx tsx tests/belt-foundry/rivals-duels.mts --sets light,heavy,second --seeds 1-24 --out /tmp/after/duels.jsonl \
  --pairs 'new+today:now+today,now+firm:now+today,new+firm:now+today,new+firm:new+today,new+firm:now+firm,new+today:now+firm'
npx tsx tests/belt-foundry/rivals-compare.mts tests/belt-foundry/lab/baseline/duels.jsonl.gz /tmp/after/duels.jsonl

# Whole matches: today's rivals, the rearranged ones, and scripted players
npx tsx tests/belt-foundry/rivals-matches.mts --lineups rr,Nr,Gr --seeds 801-816 --out /tmp/after/matches.jsonl
npx tsx tests/belt-foundry/rivals-matches.mts --lineups rrrr,NNNN,Hrrr,HNNN,Brrr,BNNN,Errr,ENNN,Prrr --seeds 701-708 --out /tmp/after/matches.jsonl
npx tsx tests/belt-foundry/rivals-compare.mts tests/belt-foundry/lab/baseline/matches.jsonl.gz /tmp/after/matches.jsonl
npx tsx tests/belt-foundry/rivals-compare.mts /tmp/after/matches.jsonl /tmp/after/matches.jsonl --as Hrrr=HNNN,rr=Nr

# The guess at who wins, mixes, saving and loading, the cost of thinking
npx tsx tests/belt-foundry/rivals-odds.mts --seeds 101-340 --ways stay --out /tmp/after/odds.jsonl
npx tsx tests/belt-foundry/rivals-mixes.mts --seeds 1-3 --out /tmp/after/mixes.jsonl
npx tsx tests/belt-foundry/rivals-resume.mts --lineups rrrr,NNNN --seeds 703-707
npx tsx tests/belt-foundry/rivals-bench.mts
```

`--jobs 1` uses one process in place of two. The seeds kept back in phase 1 (5001 to 5032, 5101 to 5340, 9001 to 9012) are used up now: they may be played again for comparing, but they no longer prove anything about something made after today.

| Script | What it does |
| --- | --- |
| `lab/duel.ts` | two ships on a real map, with everything measured |
| `lab/ships.ts`, `lab/mixes.ts`, `lab/shuffle.ts` | the ships, mixes for the same money or space, arrangements by chance or by search |
| `lab/captains.ts` | ways to lead a fight. `today` is the game's own code |
| `lab/foresee.ts` | the forecast |
| `lab/players.ts` | raider, beams and rush, as people might play them |
| `lab/arranged.ts` | the test rival that only arranges its ship anew, and its control |
| `lab/race.ts`, `lab/pool.ts` | whole matches, processes and intervals |
