# New rivals on the rules of 0.13.0

This goes on from [the study](rivals-combat-study.md), which was made on the rules of `6a8c5f6` and stays as it is. Nothing here is compared with numbers from there: other rules, other ships.

The first part, up to "Whole matches", is measured on the rules of the public game `2f536d1`, with one fix after it: `6217aa4` lets every new ship get finished. After that every table says which rules it is from: 20 is 0.15.0 (`e37830b`), 21 is the same with ships that are mended after they were cut in two (`13b7d8d`). Rows of two rules never stand in one table. No number of the game was changed.

## What was fixed before measuring

Written down on 25 December 2026, before the first of these measurements ran.

### Ships

| Ship | Parts | Value |
| --- | --- | --- |
| Main ship as 0.13.0 builds it | 2 light cannons, 1 light beam, 1 light shield, 4 fabricators, 20 bots | 6776 |
| Main ship, new arrangement | the same list of parts, corridors too | 6776 |
| Main ship with heavy cannons, as 0.13.0 would have to place them | 2 heavy cannons instead of the light ones | 8354 |
| The same, new arrangement | one piece of corridor more, which is 2 steel | 8376 |
| Second ship of 0.13.0 | 1 light cannon, 1 light beam, 1 light shield, 10 bots | 2628 |
| Second ship, new arrangement | three pieces of corridor more, which is 6 steel | 2694 |

Every room of every one of them has a door to the main corridors, so bots reach all of it. The game's own check finds nothing wrong with any of them. The ships of the old study are not used: under the door rule their guns could not be reached.

```
0.13.0 main ship        new arrangement

   QQQSSS                   QQQ
   QQQSSS                   QQQ
 r.......gg                .......
  .SSSRRDD               TT.SSSRR.DD
TT.SSSRRDD               TT.SSSRR.DD
TT.QQQCCbb              SSS.CCQQQ.gg
 /.QQQCC.DD             SSS.CCQQQ.bb
 o.......DD             222.......A
 /.RRSSSA/              222.SSSRR.o///
TT.RRSSS                  r.SSSRR.DD
TT.1111gg                TT.11333.DD
  .1111.                 TT.11333.gg
  .......                  .11333
   222333                   11
   222333
      333
```

The front is on the right. `g` light cannon, `b` light beam, `o` light shield, `D` drill, `R` reactor, `C` command module, `S` storage room, `Q` quarters, `T` thruster, `A` airlock, `r` radar, `/` angled plating, digits are fabricators, `.` is corridor.

In 0.13.0 the shield stands at the stern. It covers the half circle in front of it, six cells far, so a shot from ahead meets the guns before it gets to the shield's edge.

### Questions and limits

**A. Deciding, on the same ship.** Both sides fly the same ship with the same goods aboard (120 steel). One is led by the rival of 0.13.0, the other by a new way to lead it. Ships: the new arrangement with light cannons first of all, then the 0.13.0 ship, the heavy one and the second ship. A new way is kept when it wins more than 55% on the first ship, with the whole 95% interval above that, and less than 45% on none of the others.

**B. The ship, with the same deciding.** The new arrangement against that of 0.13.0, part for part the same, both led by the rival of 0.13.0. Kept when the whole interval is above 60% with light cannons and above 50% for the second ship.

A and B are two separate answers. What both do together is shown on its own and never put in place of either.

**C. The guess at who wins.** Random ships that fight on until one is silent. The new forecast is kept when it is right at least 10 points more often than the odds of 0.13.0, and the interval of the difference is above 0.

**D. Whole matches.** New rivals against those of 0.13.0 in the same match, and each kind among itself. Kept when no match stays open, there are no more standstills than with 0.13.0, half of the matches are over between 30 and 45 minutes, and that half is not more than 3 minutes later than with 0.13.0. The bill of materials of the project does not change for this.

**E. Steps in the game** are kept one by one: the new arrangement by B and D, the forecast by A and C, a new way of giving orders only if it first gives exactly the same orders as before, ship designs chosen in the match when the worst result against any opponent gets better and D still holds, the choice between goals when D still holds and the rival does not fall back against anybody.

### Seeds

| For | Matches | Duels | Random ships |
| --- | --- | --- | --- |
| Trying out | 10001 to 10400 | 11001 to 11400 | 11001 to 11400 |
| Choosing between what is left | 12001 to 12040 | 12101 to 12148 | 12101 to 12340 |
| Once, at the very end | 9501 to 9540 | 7001 to 7064 | 7101 to 7340 |

The last row stays untouched until nothing changes any more. Everything from the old study is used up. Seeds 1 to 60 are measured by somebody else for the pace of 0.13.0.

Each duel is played twice, the second time with seats, places and headings swapped. Intervals are 95%, drawn over whole seeds. A fight nobody won counts as half.

### Opponents in matches

`r` the rival of 0.13.0. `n` the new one. Three scripted players that plan for combat and lead their fights well: `H` with two heavy cannons and two light shields, `B` with two heavy beams, a heavy and a light shield and a third reactor, `E` with two light cannons as early as possible. They play by the same rules and see only the view of their seat. `P` a rival of 0.13.0 that builds no guns and picks no fights.

## Results on the choosing seeds

These are for choosing. The lists for the very end are still untouched.

### B. The ship, with the same deciding

Both sides are led by the rival of 0.13.0. Seeds 12101 to 12148, each twice, rules 10.19.

| Ship | New : 0.13.0, nobody | Share for the new one (95%) | Value lost | First module lost, half by |
| --- | --- | --- | --- | --- |
| Main, light | 95 : 1, 0 | 99% (97 to 100) | 114 : 1358 | none : 9 s |
| Main, heavy | 74 : 6, 16 | 85% (80 to 91) | 1044 : 1840 | 15 s : 8 s |
| Second ship | 96 : 0, 0 | 100% (100 to 100) | 2 : 564 | none : 16 s |

Kept. The parts are the same, and so is the money, apart from the corridor pieces named above.

### A. Deciding, on the same ship

The first side is led by the new `war.ts`, exactly as in the game, the second by the rival of 0.13.0. Same seeds.

| Both fly | New : 0.13.0, nobody | Share for the new one (95%) | Value lost |
| --- | --- | --- | --- |
| New arrangement, light | 74 : 18, 4 | 79% (71 to 86) | 261 : 719 |
| New arrangement, heavy | 63 : 30, 3 | 67% (58 to 76) | 1715 : 2402 |
| New arrangement, second ship | 70 : 26, 0 | 73% (66 to 80) | 212 : 355 |
| Ship of 0.13.0, light | 63 : 33, 0 | 66% (58 to 73) | 656 : 963 |
| Ship of 0.13.0, heavy | 67 : 27, 2 | 71% (63 to 79) | 1230 : 2409 |
| Second ship of 0.13.0 | 69 : 27, 0 | 72% (64 to 80) | 450 : 571 |

Kept. What it does differently: machines rest and bots go to guns, shields and the cabin first; it stays until 40% of the ship is gone, unless the fight looks hopeless in the first looks; it aims at what falls silent soonest; and once nobody shoots back it goes on to the cabin, because bots mend a silent gun in under a minute.

Tried on the seeds for trying out and dropped:

- **Going for the cabin as soon as that looks quicker.** Worse with heavy guns on the ship of 0.13.0 (49% against 65% without it). Shots at the cabin meet more on the way than the forecast thinks. It now has to look four times as quick.
- **A search over several aims, one forecast each.** No better than the plain order: 71%, 54% and 69% against 71%, 68% and 71% on the new ships. It costs up to five forecasts in place of one, so it is out.
- **Breaking off when the own guns are silent.** No difference found. It stays, because bots may mend them.

### C. The guess at who wins

240 random pairs of ships, seeds 12101 to 12340, both stay until one is silent. 228 were decided.

| Guess | Right at the start | Right when guns and shields cost about the same | Right after 20 s |
| --- | --- | --- | --- |
| Odds of 0.13.0 | 69% (64 to 75) | 52% (42 to 62) | 88% (83 to 93) |
| Only the value of guns and shields | 72% (67 to 79) | 47% (37 to 58) | 82% (76 to 88) |
| New forecast | 85% (80 to 89) | 71% (61 to 80) | 92% (88 to 97) |

At the start it is right 16 points more often than the odds (9 to 22). Kept. After 20 seconds no difference was found (4 points, -1 to 10).

## Whole matches with two companies, rules 20

Choosing seeds 12001 to 12012, before the rivals learned to raid (`a1238e2`). Goods add up in every match, no rival stood still, no match stayed open.

| Match | Half over by | Under 30 min | Over 45 min | Shortest, longest |
| --- | --- | --- | --- | --- |
| Two of 0.15.0 | 35:54 | 0 of 12 | 0 | 32:08, 42:01 |
| Two new ones | 31:12 | 2 of 12 | 0 | 29:39, 34:08 |
| New against 0.15.0 | 32:28 | 1 of 12 | 0 | 29:30, 43:42 |

The new one won 10 of 12 against that of 0.15.0.

**Why some are short.** The three matches under 30 minutes had no fight, and nobody lost a room in them. New rivals have a gun and a shield after 8 minutes in place of 16, and their machines have work 47% of the time between minute 10 and 20 in place of 34%. Repairs do not make matches short: without them 2 of 10 were still under 30 minutes, and two took 44 and 45. A guess of mine was wrong: rivals of 0.15.0 save up for a second ship for 5 to 10 minutes and never built it in 24 cases, but without that wish they were no quicker.

## Two weaknesses of the public rivals

- **They save up for a second ship that never comes.** 5 to 10 minutes in each of 24 cases, on the rules of 0.15.0. The new ones want one only when somebody has shot at them and their own ship has every gun there is a place for. They waited 0 seconds in the 24 matches above.
- **They hardly ever meet.** In 8 of 11 matches between two of them (rules 20, seeds 12001 to 12011) nobody fired a shot, and the winner was never in a fight. In 7 of the 11 the winner could not be shot at for a single moment from its second warp part to the win, because it stayed where nobody may shoot.

## Can a company win without going out? Rules 21, the map of 0.15.0

One seat is held to an arm, the other plays as always. Both are rivals of 0.15.0. Seeds 12001 to 12008. **A** digs only in its own start and never trades. **B** digs only there and trades at the station. **C** does as it likes.

| Arm | Won | First warp part, half by | Most stellium it had, middle | Ore in its project from |
| --- | --- | --- | --- | --- |
| A | 0 of 8 | never | 0 | nothing built |
| B | 1 of 8 | 33:22 | 12 | home 94%, bought 5% |
| C | 3 of 8 | 27:58 | 35 | home 50%, outside 40%, bought 4% |

- The project needs 18 stellium. The market makers have 12 for the whole match, and no other good they hold has any in it. There is none at a start. So A cannot win, and B only when others sell 6. That happened once, in seed 12002.
- In 5 of its 7 losses B had bought all 12.
- B could be shot at during 5 to 13% of the match, on the way to the station. Nobody did.
- In C somebody waited for stellium 21 times, half of them longer than 4 minutes. Others had bought it first in 3 of the 21. The rest is the time to find a rock and get there. Outside there is plenty: 7 rocks a match with 113 each.
- One hole, closed on the new map: a rock that drifts in could come to rest inside a start. In seed 10002, from the list for trying out, one with 195 stellium did, and B won without buying any.

## Going out to fight, on the new map, rules 21

The new rivals rob ships of two storage rooms when the odds are good, fight for ore that few rocks have, and wait outside the start of whoever is about to win (`46d1f7b`). Tried on the map candidate `9b881c0`: 1500 cells wide, starts far from the station, small protected starts. Seeds 10041 to 10046, from the list for trying out. Two companies, six matches a row.

| | New against 0.15.0 | Two new ones | Two of 0.15.0 |
| --- | --- | --- | --- |
| Half over by | 31:26 | 35:21 | 41:34 |
| Shortest, longest | 29:34, 39:26 | 29:58, 48:35 | 32:58, 50:34 |
| Under 30 min, over 45 | 1, 0 | 1, 1 | 0, 1 |
| No shot in the match | 0 | 3 | 3 |
| First shot, half by | 18:08 | 32:19 | 33:09 |
| Fights a match | 1.3 | 0.8 | 0.8 |
| Ore dug outside | new 73%, old 79% | 81% | 81% |
| Rooms lost a company | new 0.3, old 8.3 | 3.9 | 2.8 |
| Winner never open to attack after its second warp part | 1 of 6 | 0 of 6 | 0 of 6 |

- The new one won 6 of 6 against that of 0.15.0. With six matches the true share is somewhere between 61% and 100%.
- 12 raids against 0.15.0, 8 of them with shots. Those cost 10 in value and took 1030.
- Between two new ones there are no more fights than between two old ones. What is gained so far is gained against the old ones.
- The map does more than the rivals to keep a winner in the open. On the old map 7 of 11 winners could not be shot at from their second part on (rules 20, other seeds).
- Two of the new ones found no ore for 160 seconds (seeds 10044 and 10045). They were not stuck: they flew to the nearest place they had not seen, stopped there, and only then thought of the next.

## At most so many orders a minute

Each company has one count of orders in `mind`. It fills by one every so many ticks up to 4, one gesture of a player costs one, and what does not fit waits and is thought out again at the next look. Own ship in danger goes first, then fight, travel, building, factory, trade, housekeeping. Without a limit the decisions are the same as in `46d1f7b`, every order at every look in four matches. Seeds 10041 to 10046, six matches a row, the map and rules as above.

| Allowed a minute | Given, two new ones | Given, new against 0.15.0 | Longest wait, any order | Half over by | Under 30 min |
| --- | --- | --- | --- | --- | --- |
| any number | 20.1 | 21.2 | – | 35:47 / 31:29 | 1 / 1 |
| 30 | 15.0 | 16.7 | 108 s | 34:09 / 33:53 | 0 / 1 |
| 20 | 13.5 | 13.8 | 120 s | 37:58 / 35:27 | 0 / 0 |
| 15 | 12.0 | 12.4 | 160 s | 35:01 / 40:14 | 0 / 0 |
| 10 | 9.3 | 9.5 | 252 s | 35:08 / 38:52 | 0 / 0 |

- Attack, move and stop never waited longer than 2 seconds at 15. What waits in a fight is switching rooms on, off and first: 28 seconds on average.
- Only at 10 a difference in length is clear: 7.3 minutes longer against 0.15.0 (4.0 to 10.7, same seeds).
- Most orders are recipes and storage filters, and 4 to 12 a minute of them are taken back before they did anything.

**Fewer recipe and filter orders: tried and rejected.** A version that changes a recipe only for a reason gives 7.3 orders a minute without any limit. But three of six matches between two of them were still open after 75 minutes, and it won 3 of 6 against 0.15.0 in place of 6. In seed 10041 both Fabricators I rest, Fabricator II waits for coolant and Fabricator III waits with half of its parts inside. Each holds what another needs, and nobody changes the recipe. The many changes look wasteful, but they are what gets a factory out of that.

**What switching rooms in a fight is worth.** The game itself sends bots to guns and shields first. Duels 11001 to 11024, both ways round, without those orders against with them: light ship 9 to 39, heavy ship 20 to 26, second ship 21 to 26. So it counts for light ships, and no difference is shown for the others.

**Shields and guns first in the queue.** Same duels, both with 15 a minute, shields and guns first against rooms in the order they were built: heavy ship 33 to 15 (share 69%, 60 to 79), light ship 24 to 23 (51%, 44 to 58), second ship 25 to 23 (52%, 46 to 58). Kept. Without any limit a light ship still does better than with one: 32 to 15 (68%, 55 to 80).

## Why nobody shoots at a company that is about to win

Two new ones, seeds 10041 to 10052, no limit on orders. Counted is every look (one in 2 seconds) at which the other one has two or more warp parts, can be shot at, and is within 150 cells: 1190 looks.

| What it does | Looks |
| --- | --- |
| Fights it | 455 |
| Leaves it in peace after its last fight | 318 |
| Does not count it as ahead, both have as many parts | 151 |
| Has less than 40 steel | 122 |
| Is where nobody may shoot | 94 |
| Has no gun that works, or no steel | 34 |
| Judges itself too weak | 7 |
| Has no ship, or would begin now | 9 |

Farther away it is mostly the steel, the peace after the last fight, and that it does not see the other one. Fights that begin often end because 40 seconds went by without harm.

## Four companies

The map of `9b881c0`, rules of 0.15.3 with 13b7d8d, seeds 10041 to 10048, 8 matches a column, who sits where goes round. `n` is a new one. `P` is the rival of 0.13.0 that never picks a fight.

| | nnnn, any number | nnnn, 15 a minute | Pnnn, any number | Pnnn, 15 a minute |
| --- | --- | --- | --- | --- |
| Shortest, half, longest | 30:09, 31:55, 38:07 | 31:22, 32:52, 36:00 | 29:00, 31:37, 33:00 | 28:04, 33:30, 36:30 |
| Under 30, over 45, no winner | 0, 0, 0 | 0, 0, 0 | 1, 0, 0 | 1, 0, 0 |
| Wins by seat | 0, 2, 2, 4 | 4, 1, 1, 2 | 2, 3, 3, 0 | 3, 3, 2, 0 |
| Orders, a company and minute | 21.1 | 12.1 | 21.5 | 12.0 |
| Most orders waiting at once | – | 20 | – | 20 |
| Longest wait: attack, mine, stop | – | 2 s | – | 2 s |
| Longest wait: move | – | 14 s | – | 2 s |
| Longest wait: design, rooms on or off or first | – | 72 s, 68 s | – | 104 s, 72 s |
| Longest wait: recipe, storage filter | – | 184 s, 214 s | – | 156 s, 126 s |
| Fights with shots a match, matches without | 2.2, 1 | 1.8, 1 | 2.5, 0 | 2.5, 1 |
| Rooms lost a match | 28 | 16 | 19 | 14 |

15 a minute against any number on the same seeds: 0.8 minutes longer (0.5 shorter to 2.0 longer), fights 0.5 fewer (2.3 fewer to 1.3 more) for nnnn and the same for Pnnn (1.1 either way). No difference is shown with so few matches.

**Standstills.** Seven in these 32 matches, six of 2.5 to 6 minutes or of `P`, and one of a new rival for 19 minutes: seed 10043, seat 3. A fight had cut the way to its engines, and it had not one unit of steel for the missing corridors. Now it puts off everything else that is planned after 30 seconds like that and takes armor apart.

## A company that picks no fights

`P` stands for somebody careful, not for a person. It begins with the light beam that everybody has. After 11 to 21 minutes it has one cannon and a shield, because it saw armed ships, but it only ever shoots back. An earlier note called it unarmed, which is wrong for 9 of the 16 attacks on it in the table below.

The same 8 seeds, 15 a minute, once as in `140280a` and once with a study in which no rival can aim at it:

| `P` | attacked like everybody | nobody aims at it |
| --- | --- | --- |
| Won of 8, 2 would be its share | 0 | 1 |
| Attacks a match | 2.0 | 0 |
| Fights among the other three, a match | 0.5 | 1.2 |
| Rooms lost a match | 11.2 | 0 |
| Parts of the project at the end | 0 0 0 0 0 1 1 1 | 0 0 0 2 2 2 2 3 |
| All it owns after 20 and 30 minutes, in ore | 1086, 1134 | 1104, 1282 |
| The same for the others | 1205, 1469 | 1227, 1482 |

It is a tenth behind before anybody attacks it, so its planning is the larger reason. The attacks cost it about 150 ore and one part of the project. It had the attacker in sight for 32 seconds or more before each first shot.

## What a raid is worth

A rival used to rob whoever was weak enough. Now it first works out what a raid brings, as ore of its own: the goods it
expects to carry off, what it helps that the other one is thrown back, the losses to expect with answers and third
companies, and the work that stands still from setting out until it is back (`core/rivals/worth.ts`). It goes only if
that is more than nothing. The same sum for every company, and nobody is out of bounds. After a raid it remembers what
was left, and the drills of the other company bring that back little by little.

Matches 10041-10048 on the map 9b881c0 with the rules of 0.15.3, 15 orders a minute, 8 matches in each column.
P is the company that never picks a fight. It does have a beam from the start, and a cannon and a shield after 11 to 21 minutes.

| | before, Pnnn | goods and lost work | whole sum | before, nnnn | goods and lost work | whole sum |
|---|---|---|---|---|---|---|
| Fights with shots a match | 3.0 | 3.1 | 2.9 | 1.9 | 1.6 | **0.5** |
| of them on P | 1.9 | 2.4 | 2.5 | | | |
| Raids with shots | 17 | 12 | 16 | 3 | 0 | 0 |
| again on the same company | 7 | 8 | 5 | 0 | 0 | 0 |
| Raids and ore fights that paid, counted afterwards | 10 of 22 | 10 of 21 | 4 of 18 | 3 of 8 | 1 of 6 | none fought |
| Matches without a shot | 1 | 1 | 1 | 3 | 2 | **6** |
| Minutes to the win: least, middle, most | 28, 33, 38 | 28, 34, 38 | 28, 33, 36 | 31, 33, 45 | 31, 36, 41 | 30, 33, 34 |

- **The whole sum is not in the game.** With it, fights over ore and against a leader were weighed in the same way. Even
  fights then hardly ever pay, and four rivals stopped fighting. Those two kinds of fight keep their old rules.
- **Only raids use the sum.** That mix was not played in whole matches by itself. Its parts were, in the columns above.
- **It is not shown that raids on the same company got rarer.** 7, 8 and 5 in 8 matches are too few to tell apart. The
  goods are back after 5 to 9 minutes, so a second raid is worth about as much as the first.
- P is still the usual target, and won none of the 24 matches with it.
- What a lost fight costs was set from 117 fights in these matches and four of an earlier version: 12 percent of the ship, not the 40 percent at which it breaks off.
- Left out: a rule that spares whoever was robbed, damaged or is behind. It was tried and withdrawn.

## Neutral factories (set aside until after the map release)

Real ships beside the stations that buy, make and sell (`core/firms.ts`). They are kept in `state.firms` and not among the
companies, so the race, sight and fights never come across them. The code for bots, machines and transfers is the same.

- The same factory with the same goods and orders makes exactly as much for a player as for a firm, for all three layouts
  (`tests/belt-foundry/lab/yards.ts`). In 10 minutes the long layout of the smelter makes 326 units, a short one 728.
- One firm for one company, two for two, three from three on. 900 to 1200 credits each, and nothing after that.
- They are not solid, so ships can fly over the drawing. Ships that dock look for another place.
- Three firms add about 0.2 ms to a tick here, on a busy machine. Not measured on a phone.
- One match looked at closely (seed 11001, four rivals, 30 minutes): the smelter gained 918 credits and the two others lost
  37 and 986, without counting the goods they hold. Rivals sell no ore, so there is little to work with.
- Not done: realised and open profit through `core/tally.ts`, and the changes to the market makers.
