# Rivals that dig through bare rock

Branch `belt-foundry/warp-mining-progress`, on signed 0.22.11 (`ef7c62c`). Not released. It holds nothing of the colony
rivals' order book experiments.

## What went wrong

A rival of the warp race stayed at a rock only while the ore in it got less. After 45 seconds without that it gave the
rock up and kept away for five minutes. But Stellium lies under five to seven cells of bare rock, and one Drill I takes
about as long as that to get through. So rivals left Stellium rocks with everything still in them, a few cells before the
ore. It came up when a trial of another recipe for the quarters moved the seventh stop of seed 13002, but it happens with
the recipes of today just as well.

## What it does now

`core/rivals/digging.ts`, used by the duty `mine` in `travel.ts`:

- A cell less in the rock counts as well as ore, as long as a drill of its own runs. Both can be seen by a player in that
  seat.
- After 45 seconds in which neither happened it leaves, as before. So it does with drills that have no energy, also when
  somebody else digs at the same rock meanwhile. Before, that kept it there.
- After four minutes without any ore it leaves too, however well its drills cut. This one also runs while the ship moves
  about beside the rock. Before, a ship held off just out of reach was still there after ten minutes, and nothing would have ended that.

Four minutes is one and a half times the longest dry stretch that still led to ore: 160 seconds, in eleven matches of 30
minutes played without that limit.

What drills cut from a neighbouring rock does not count. In the cases looked at it was ore that the rival had no use for
yet.

## Measured

Two rivals, whole matches, seeds 1 to 12, 14 to 16 and 13002, each under both rules. ± is one standard error.

| per match | before | now | difference |
| --- | --- | --- | --- |
| Stellium rocks given up with Stellium in them | 2.5 | 0 | −2.5 ± 0.4 |
| Rocks given up with any ore in them | 3.5 | 1.4 | −2.1 ± 0.5 |
| Stellium dug by minute 30, both together | 41 | 59 | +19 ± 9 |
| End of the match, in ticks | 33,438 | 32,428 | −1,010 ± 999 |

The end of the match has not moved measurably. One match under the old rule had no winner after 75 minutes and counts as
75. No faults in the books in any of the 32.

## Seed 13002

| recipe for the quarters | before | now |
| --- | --- | --- |
| today's | seventh stop at 14,840 | the same to the last bit |
| 16 steel, 4 control, 2 battery | rock 58 given up at 16,520 with all 190 Stellium | left at 16,980 with 155 |
| 16 steel, 2 motor, 2 control | rock 58 given up at 17,660 with all 190 | left at 18,580 with 160 |

The recipe of the report, with the seventh stop at 15,640, is on no branch and in no working copy here. These two were
made up to get the same fault, and show it at the same rock.

A rival that digs through leaves the seventh rock later than one that gives it up. So the fix makes that number larger,
not smaller. `rivals.test.ts` waited up to 15,000 ticks for seven stops and now waits up to 20,000. What it checks about
the ore left behind is as strict as before.

## Saved matches

Rules 39. A journal of 16.36 or 18.38 is played to its end with the old rule (`replayStep38`), and only then the new one
begins. A rival's memory from before has no count of cells and starts one.

## Still open

The pilot of the colony rivals (`colony/pilot.ts`, `dig`) has the old rule. In two matches of 15 minutes it gave up one
rock of 99 while its drills were cutting well. It is left as it is here.
