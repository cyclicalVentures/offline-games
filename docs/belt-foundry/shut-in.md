# Ships without an airlock

Branch `belt-foundry/airlock-recovery`, from the signed 0.22.11 (`ef7c62c`). Not published. It has nothing of the limit-order planner in it.

## What went wrong

Bots only get in and out through an airlock, and an airlock takes 6 steel and 2 polymer. When the last one is shot away and there is no polymer
aboard, nothing can be fetched, not even from an exchange right beside the ship. That is how the rules work, and they stay as they are.

The rivals did not know it. They counted goods at the exchange as within reach, flew there, never got alongside because that takes an airlock, and
began again. In 30-minute Colony matches with four rivals this happened by itself in 3 of 6 matches (seeds 41 to 46), and one rival set off for the
exchange 306 times. Warp rivals did the same.

## What a player can do about it, with today's rules

All of this is tested through ordinary player orders in `shut-in.test.ts`:

- Take a room apart that has polymer in it. What is left of its parts goes into the storage rooms, and the bots build the airlock from that. Quarters
  give 12 polymer, a recreation room 12, Fabricator II 18, a cabin or a greenhouse 8, a cafeteria 6 and a bathroom 4, less for a damaged room.
  The last quarters cannot be taken apart. With full storage rooms the parts float away for good, so make room first.
- Make polymer in a fabricator from 4 carbon and 2 silica, if both are aboard.
- Get the parts from another ship of the same company that lies beside it and has an airlock.
- If the airlock is only broken, mend it. It works again from 30 % health. Below that it has lost two or three of its steel plates and never its
  polymer, so the bots mend it by work alone from 25 % on, and with a single steel plate below that. Any small room gives one.

Goods at the exchange stay the player's, and orders stay funded. They are carried aboard as soon as there is an airlock again.

## What still has no way out

A ship with a single quarters, no other room with polymer, no polymer aboard and nothing to make it from, and no second ship. The ship from the start
is like that once its 10 polymer are used up or thrown out. The replacement ship does not come either, because the crew is still there. This needs a
new rule, and that is for Kenneth to decide. Nothing in this branch gives anything away.

A ship whose storage rooms are all gone as well is no better off, whatever rooms it has left, because the parts of a room need a place to lie. That
happened by itself in one of six matches (seed 44): pirates shot away the airlock and both storage rooms, and four passengers starved behind it.
`shutIn` then gives no ways, and `full` is true because there is no slot at all.

## What the rivals do now

- They get out of danger before anything else. They keep the course that they are on, or fly home, and only stop when nobody has shot at them for 15 seconds.
- Then they keep still and use one of the ways above, the cheapest first. They throw ore out if the parts would not fit.
- They mend a broken airlock before other rooms, and take no second room apart while the parts of the first are still on their way.
- They take nothing apart if that would not be enough. Then they wait beside an exchange or at home, and buy nothing for it.
- Whatever the reason, after three flights in a row that did not get them alongside they leave exchanges alone for a minute.

## Measured

Colony, 30 minutes, four standard rivals, same seeds on 0.22.11 and on this branch:

| Seed | On 0.22.11 | Now |
|---|---|---|
| 41, 42, 46 | no airlock lost | the same match, to the last unit |
| 43 | shut in from minute 7 to the end, 306 flights to the exchange, ends with 2,314 | free after 6 seconds, ends with 3,882 |
| 45 | shut in from minute 24 to the end, 43 flights, ends with 3,610 | free after 31 seconds, ends with 5,266 |
| 44 | shut in from minute 24 to the end, ends with 2,714 | still shut in, see above; gets out of the fight, no flights, ends with 3,100 |

Up to the loss of an airlock the matches are the same to the last unit as on 0.22.11, and so are three Warp matches of 15 minutes (seeds 1 to 3), in
which none was lost. The books balanced in all of them. These are three cases and no average: they show that the trap is gone, not what it is worth.

## For the screen

`shutIn(view, shipId)` from `shared` says all of this for one ship of the player, and changes nothing. It gives null for a ship with a working airlock.

| Field | Meaning |
|---|---|
| `lacks` | Parts that are not aboard: for a new airlock, or as many as a broken one takes to work again. Empty: the bots do the rest. |
| `planned` | False: no airlock is in the design. It has to be added before anything else, because every other change is refused. |
| `full` | No free slot. Something has to go first, or the parts of a room float away. |
| `ways` | What helps, best first: `apart` (a room and what it gives), `make` (a fabricator and the good), `transfer` (another ship and what it has). |
| `beyond` | What all of those together do not give. With anything in here the ship cannot free itself, so do not advise taking rooms apart. |

`isShut(ship)` is the short question for a warning sign.

## Saved matches

Rules version 39. Journals of 16.36 and 18.38 are finished with the rivals as they were, and the rivals know better from then on. The branch for
Warp mining (`belt-foundry/warp-mining-progress`) uses the same number and the same function `replayStep38`, so one step covers both when they are merged.

To merge the two: take this branch's side in the three files that conflict (`rivals/index.ts`, `step.ts`, `authority.ts`, only comments and a name
differ), and delete the second `replay38` in `Survey` in `rivals/survey.ts`. Tried in a scratch folder: the tests of Warp mining (8) and the Warp half
of these (12) pass together.

## Tests

New: `shut-in.test.ts` (11, a player's orders) and `rivals-shut-in.test.ts` (25, both modes). Older ones that touch the same places: 24 files (267 tests) with
stranded ships, relief, replay, resume, old saves, refits, logistics, people and rivals. All pass except three in `rivals-saves.test.ts` about rivals of
version 0.15.0. Those three fail in the same way on the untouched 0.22.11. The whole suite has not been run on this branch.
