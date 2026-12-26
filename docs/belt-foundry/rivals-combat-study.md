# How rivals fight, and what would make them better: study before any change

Based on `6a8c5f6`. No game source is changed on this branch. Nothing here is published.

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
