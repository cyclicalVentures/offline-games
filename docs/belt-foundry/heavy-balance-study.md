# Light and heavy variants: what the 0.10.0 game does

Measured with the game's own catalogue and simulation at `39c878f`. No game source is changed on this branch.
Nothing here is published. All raw tables: [heavy-balance-results.txt](heavy-balance-results.txt).

## Short answer

- **No gun beats everything.** Which side wins depends on whether space or money is the limit.
- **Cannons are a fair trade.** For the same width of guns, heavy wins (22 of 24 duels). For the same money, light wins (15 to 24 of 24).
- **The heavy beam is too cheap.** It wins for the same width and for the same money (91 of 96, the other 5 undecided). It only gets even at a quarter more money in light beams.
- **The heavy shield beats light ones** even against four of them that cost 48% more (72 of 72). Light shields are only cheaper and smaller.
- **Interceptors switch heavy cannons off.** One stops a lone heavy cannon completely, two stop two. Against beams they do nothing.
- **Matches between rivals say nothing about heavy guns**, because rivals only build light cannons and light shields. Their guess at who wins a light against heavy cannon fight is right 58% of the time.

## Values

Value is the reference price of the materials in credits.

| | Light cannon | Heavy cannon | Light beam | Heavy beam |
| --- | --- | --- | --- | --- |
| Damage, seconds between shots | 40, 2 | 150, 4 | 24, 1.5 | 120, 3 |
| Damage a second | 20 | 37.5 | 16 | 40 |
| Steel, energy a shot | 1, 5 | 3, 15 | 0, 25 | 0, 110 |
| Damage per steel, per energy | 40, 8 | 50, 10 | –, 0.96 | –, 1.09 |
| Range in cells, arc | 45, 360° | 70, 225° | 38, 160° | 54, 160° |
| Strength, cells, operators | 160, 2, 1 | 450, 6, 2 | 140, 2, 1 | 370, 6, 2 |
| Value | 336 | 976 | 312 | 740 |
| **Heavy to light: damage a second, value** | | **1.9, 2.9** | | **2.5, 2.4** |

| | Stores | Energy per damage | Takes when full | Radius | Strength | Cells | Value |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Light shield | 800 | 6 | 133 | 6 | 110 | 1 | 198 |
| Heavy shield | 2400 | 5 | 480 | 12 | 280 | 4 | 536 |

Hits until a module stops working / is gone, without shields. It stops below 30% strength, and what a hit has left over is lost.

| | Light cannon | Heavy cannon | Light beam | Heavy beam |
| --- | --- | --- | --- | --- |
| Light cannon, 160 | 3 / 4 | **1** / 2 | 5 / 7 | **1** / 2 |
| Heavy cannon, 450 | 8 / 12 | 3 / 3 | 14 / 19 | 3 / 4 |
| Light beam, 140 | 3 / 4 | **1** / 1 | 5 / 6 | **1** / 2 |
| Heavy beam, 370 | 7 / 10 | 2 / 3 | 11 / 16 | 3 / 4 |
| Light shield, 110 | 2 / 3 | 1 / 1 | 4 / 5 | 1 / 1 |
| Heavy shield, 280 | 5 / 7 | 2 / 2 | 9 / 12 | 2 / 3 |
| Command module, 220 | 4 / 6 | 2 / 2 | 7 / 10 | 2 / 2 |
| Reactor or quarters, 260 | 5 / 7 | 2 / 2 | 8 / 11 | 2 / 3 |
| Corridor, 60 | 2 / 2 | 1 / 1 | 2 / 3 | 1 / 1 |

One heavy hit stops a light gun. That is most of the heavy advantage at equal width.

## Duels

Both sides have the same hull (value 2598), 20 bots, 2 reactors, 160 steel and the same orders: guns first, then the cabin.
Each field is 24 duels: 4 distances, 3 headings, sides swapped. Wins are light : heavy.
What is missing to 24 was undecided.

| | Nothing else | Light shield each | Heavy shield each | Interceptor each | Shield and interceptor | Two interceptors |
| --- | --- | --- | --- | --- | --- | --- |
| Same width: 4 light cannons : 2 heavy | 2 : 22 | 0 : 24 | 0 : 24 | 15 : 9 | 13 : 10 | 24 : 0 |
| Same money: 6 light cannons : 2 heavy | 22 : 2 | 15 : 9 | 24 : 0 | | 24 : 0 | |
| Same width: 4 light beams : 2 heavy | 0 : 24 | 0 : 24 | 0 : 24 | | | |
| Same money: 5 light beams : 2 heavy | 0 : 19 | 0 : 24 | 0 : 24 | | 0 : 24 | |
| A quarter more money: 6 light beams : 2 heavy | 16 : 8 | 12 : 12 | 14 : 10 | | | |

- The same width is also the same number of operators. Six light cannons need 6, two heavy ones 4.
- 8 light cannons beat 4 heavy ones 15 : 9. All guns of a ship aim at one module, so four heavy shells waste more than two.
- 2 heavy cannons against 2 heavy beams: 16 : 8, with light shields 14 : 10, with interceptors too 0 : 24.

**Shields, same guns on both ships:** one heavy shield beats 3 light ones (594 against 536) 72 : 0 and 4 light ones (792) 72 : 0.
It needs less energy per damage, and bots keep one big store filled better than several small ones.
With 2 light cannons firing at a ship that does not shoot back, 51% of the damage gets past a light shield within a minute and 28% past a heavy one. With 2 heavy cannons it is 75% and 62%.

**Range and arc**

- When both ships attack, range hardly counts: both close in within seconds, and the first hits land within 2 seconds of each other.
- Against a parked ship that only fires back, it decides. Starting 60 cells away or more, 2 heavy cannons beat 6 parked light ones 12 : 0 and are never hit. Starting at 30 or 45 cells, face to face, the light ones win 4 : 0.
- Two parked heavy cannons lose to 4 light ones 22 : 2. Attacked from behind, they never land a hit.
- First shot at a target behind the ship: light cannons 2.5 s, heavy cannons 5.9 s, because the ship has to turn. Light beams 5.3 s, heavy beams 6.0 s.

**Supply.** Share of the possible shots in 3 minutes:

| | 2 reactors, 20 bots | 1 reactor, 10 bots | and 12 cells farther to the guns |
| --- | --- | --- | --- |
| 4 light : 2 heavy cannons | 100% : 100% | 100% : 100% | 76% : 92% |
| 8 light : 4 heavy cannons | 100% : 99% | 55% : 50% | 24% : 39% |
| 4 light : 2 heavy beams | 100% : 99% | 100% : 99% | 67% : 69% |
| 8 light : 4 heavy beams | 99% : 100% | 62% : 50% | 28% : 34% |

Heavy cannons stand a long way better: a unit of steel holds a quarter more damage. For beams it hardly matters. No gun gets around bad supply.

## Do the light-only rivals bias results?

Yes, in three ways.

1. **They never test heavy guns.** All earlier rival matches are light against light.
2. **They misjudge them.** Their odds count damage a second, strength and the number of shields. They leave out the one-hit stop, range, arc, interceptors and how much a shield takes. Right in 251 of 431 cannon duels, 280 of 331 beam duels and 0 of 144 shield duels. They call 2 light cannons against 1 heavy even (1.03) and lose 23 of 24.
3. **They are easy prey for a person who builds heavy.** A rival's usual ship (1 or 2 light cannons and a light shield) loses 71 of 72 against one or two heavy cannons with the same shield. Two interceptors (value 444) let nothing at all through from two light cannons.

I also gave some rivals heavy cannons in their build plan. Four rivals, whole matches:

| | Matches | Half over by | Won by light : heavy | Modules lost by a light, heavy company |
| --- | --- | --- | --- | --- |
| Two light, two heavy | 32 | 34:24 | 21 : 11 | 3.1, 0.8 |
| All light | 8 | 33:19 | | 1.3 |
| All heavy | 8 | 38:19 | | 1.0 |

Heavy companies lose fewer modules but win fewer races. 21 : 11 can still be chance (about 1 in 9), and 12 of the 32 matches had no shots at all, so these matches measure the economy more than the guns.

## What other values would do

Same money and same width again, light : heavy. Tried in the study only.

| Change | Effect | Verdict |
| --- | --- | --- |
| **Heavy beam costs about 940 instead of 740** (as much as 3 light beams) | same money becomes 16 : 8, 12 : 12, 14 : 10; same width stays heavy | **recommended** |
| Heavy beam fires every 4 s instead of 3 | 5 : 2 becomes 9 : 15, light shields 0 : 24, heavy shields 15 : 9 | uneven, price is cleaner |
| Light beam strength 190, so one heavy hit does not stop it | 5 : 2 becomes 9 : 15, with light shields still 0 : 24 | not enough |
| Light cannon strength 220, same idea | same width 11 : 13, but same money 24 : 0 everywhere | not needed, takes away the reason to pay for heavy |
| Heavy cannon damage 110 | same width 11 : 13, with a heavy shield 23 : 1 | too weak |
| An interceptor takes only half off a heavy shell | same width with two interceptors each goes from 24 : 0 to 0 : 24 | too strong the other way |
| Light shield needs 5 energy per damage, or heavy 6 | still 0 : 72 | no effect |
| Light shield needs 4 energy per damage | 69 : 3 for three light ones | tips over completely |

## Recommended, for Kenneth to decide

1. Raise the heavy beam's bill to about 940. Leave its combat values.
2. Leave both cannons as they are.
3. Let rivals know what heavy guns, big shields and interceptors do before they judge a fight, and let some build them. Until then, rival matches cannot confirm any heavy balance.
4. Leave interceptors, but say in the game that one stops a lone heavy cannon.
5. The heavy shield needs a decision: fine if light shields are meant as the cheap start, otherwise it needs its own round of tests. No value I tried lands in between.

## How sure this is

- Both sides follow simple, equal orders. Nobody dodges, keeps its distance or splits its fire, and no people played.
- The simulation has no luck, so a small steady advantage shows up as 24 : 0. Read it as "always", not as "by far".
- One hull shape. When I moved a bunk room, 3 light cannons against 1 heavy went from 20 : 4 to 7 : 17. Treat anything between about 5 and 19 of 24 as close.
- The 940 price is taken from the 6 : 2 duels. It was not played through whole matches with the higher bill.

## Run it again

```
npx tsx tests/belt-foundry/heavy-study.mts                      # tables, duels, shields, supply, turning: 3 minutes on 4 cores
npx tsx tests/belt-foundry/heavy-study.mts check                # every ship can be built, reached and manned
npx tsx tests/belt-foundry/heavy-study.mts duels --setups 'light beam' --change '{"heavyBeam":{"weapon":{"reload":4}}}'
npx tsx tests/belt-foundry/heavy-study.mts duels --setups 'interceptor' --tough
npx tsx tests/belt-foundry/heavy-rivals.ts --seeds 701-716 --lineups HLHL,LHLH    # 5 minutes
npx tsx tests/belt-foundry/heavy-rivals.ts --seeds 701-708 --lineups LLLL,HHHH
```

Columns at the end of the raw file: c1 light cannon strength 220; c2 heavy cannon 110 damage every 3 s for 2 steel and 11 energy;
c3 heavy cannon damage 110; c4 `--tough`; b1 light beam strength 190; b2 heavy beam 96 damage every 2.4 s for 88 energy;
b3 and b4 heavy beam every 3.5 and 4 s; s1 heavy shield 6 energy per damage; s2 and s3 light shield 5 and 4.
