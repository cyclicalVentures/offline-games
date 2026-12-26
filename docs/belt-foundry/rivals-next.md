# New rivals on the rules of 0.13.0

This goes on from [the study](rivals-combat-study.md), which was made on the rules of `6a8c5f6` and stays as it is. Nothing here is compared with numbers from there: other rules, other ships.

Everything is measured on the public game `2f536d1`. No number of the game was changed.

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
TT.QQQCCbb              SSS.QQQCC.gg
 /.QQQCC.DD             SSS.QQQCC.bb
 o.......DD             222.......o///
 /.RRSSSA/              222.SSSRR.A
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
