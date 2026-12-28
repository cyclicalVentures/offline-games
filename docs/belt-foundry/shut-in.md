# Ships without an airlock

Branch `belt-foundry/airlock-recovery-0.22.13`, from the signed 0.22.13 (`94ac67e`). Not published. It has nothing of the limit-order planner and
nothing of the Warp mining branch in it. It replaces `belt-foundry/airlock-recovery` (from 0.22.11), which has two faults that are mended here:
it gave up when the corridor to the airlock was gone too, and when a planned corridor was left that hung on nothing. Do not use that one.

## What went wrong

Bots only get in and out through an airlock, and an airlock takes 6 steel and 2 polymer. When the last one is shot away and there is no polymer
aboard, nothing can be fetched, not even from an exchange right beside the ship. That is how the rules work, and they stay as they are.

The rivals did not know it. They counted goods at the exchange as within reach, flew there, never got alongside because that takes an airlock, and
began again, one of them 306 times in a match. Warp rivals did the same.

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

If the corridor to the airlock is gone as well, each one takes 2 steel more. The game then refuses a design with plans that hang on nothing, so the
other plans have to be dropped first. `plan` below is a design that it takes.

## What still has no way out

- A ship with a single quarters, no other room with polymer, no polymer aboard and nothing to make it from, and no second ship. The ship from the
  start is like that once its 10 polymer are used up or thrown out.
- A ship that has lost all its storage rooms as well, whatever rooms it has left, because the parts of a room need a place to lie.

Such a ship still flies, and its company can still buy and sell what lies at an exchange. It cannot carry anything, take up passengers, or build a
second ship. The replacement ship does not come, for the game sends one only when no ship of the company can fly any more or none has bots.

This needs a new rule, and that is for Kenneth to decide. Nothing in this branch gives anything away. The choices:

| | What happens | For | Against |
|---|---|---|---|
| A | The rule stays. The screen warns before the last airlock is lost, and says so plainly when a ship cannot be saved. | No new rule. Spare polymer and a second airlock are worth having. | The ship is of no use for the rest of the match. |
| B | Beside an exchange, bots climb out through the hole where the airlock was. They fetch only the parts for one airlock and the corridors to it, from goods that the owner has paid for. | Everything is bought and carried by hand. The ship has to get to the exchange first. Helps in all five cases below. | A new exception to "only through an airlock". Has to be shown on the screen. |
| C | Without storage, bots carry the parts of a room straight to the new airlock. | Uses only what is aboard, and works anywhere. | Helps in four of the five cases below, and not the ship from the start. A room is lost. |

## What the rivals do now

- They get out of danger before anything else. They keep the course that they are on, or fly home, and only stop when nobody has shot at them for 15
  seconds. A ship has to keep still to take a room apart, so one that is chased until its storage is gone too is lost. Stopping in the middle of the
  fight was tried and is worse: that ship lost 31 of its 52 rooms.
- Then they keep still and use one of the ways above, the cheapest first. They throw ore out if the parts would not fit.
- They mend a broken airlock before other rooms, and take no second room apart while the parts of the first are still on their way.
- If the place of the airlock is taken, they build it in the first free place beside a corridor.
- They take nothing apart if that would not be enough. Then they wait beside an exchange or at home, and buy nothing for it.
- Whatever the reason, after three flights in a row that did not get them alongside they leave exchanges alone for a minute.

## Measured

Colony, 30 minutes, four standard rivals, seeds 41 to 60, each played on the untouched 0.22.13 and on this branch. Warp, 15 minutes, seeds 1 to 6.

| | 0.22.13 | This branch |
|---|---|---|
| Ships with a crew that are shut in at the end | 11, in 10 of 20 matches | 5, in 5 of 20 matches |
| Flights to an exchange while shut in | 855 | 0 |
| Faults in the books | 0 | 0 |

Colony seeds 41, 42, 46, 49, 51, 58 and 59 and all six Warp matches are the same to the last unit, for no airlock was lost in them for good. The others are the
same up to the loss. These were the companies that were hit:

| Seed, company | On 0.22.13 | Now | Cash at the end |
|---|---|---|---|
| 43, 3 | shut in from minute 7 on | free after 6 s | 2,314 → 3,882 |
| 44, 4 | shut in from minute 24 on | the same, no storage left, passengers in every bed | 2,714 → 3,100 |
| 45, 3 | shut in from minute 24 on | free after 31 s | 3,610 → 5,266 |
| 47, 3 | shut in from minute 26 on | free after 54 s | 3,527 → 4,694 |
| 48, 2 | shut in from minute 25 on | the same, no storage left | 1,682 → 1,863 |
| 48, 3 | shut in from minute 25 on | free after 97 s | 5,056 → 6,486 |
| 50, 4 | shut in from minute 18 on | free after 197 s. Lost its airlock, storage and whole crew in minute 24, and got the replacement ship 76 s later | 651 → 1,864 |
| 52, 3 | shut in from minute 26 on | the same, no storage left | 1,710 → 1,891 |
| 53, 1 | shut in from minute 8 on | free after 16 s | 2,438 → 3,449 |
| 54, 3 | shut in from minute 25 on | the same, no storage left; its broken airlock lacks a single steel plate | 1,635 → 2,156 |
| 55, 3 | shut in from minute 24 on | the same, chased for a minute until its last storage was gone | 3,296 → 3,399 |

In 56, 57 and 60 airlocks were lost as well, but every ship got free by itself, with or without this branch. Over all 20 matches a company ends with
62 more on average, with a standard error of 43, and that is no proof of a gain: other companies win or lose by it. The trap is gone wherever the rules leave a way out.

## For the screen

`shutIn(view, shipId)` from `shared` says all of this for one ship of the player, and changes nothing. It gives null for a ship with a working airlock.

| Field | Meaning |
|---|---|
| `lacks` | Parts that are not aboard: for a new airlock and the corridors to it, or as many as a broken one takes to work again. Empty: the bots do the rest. |
| `planned` | False: no airlock is in the design, or it hangs on nothing. It has to be added before anything else, because every other change is refused. |
| `plan` | The smallest design with that airlock that the game takes as a `refit`. To take a room of `ways` apart, send this without that room. |
| `full` | No free slot. Something has to go first, or the parts of a room float away. Also true without any storage room (`cargo.slots` is 0). |
| `ways` | What helps, best first: `apart` (a room and what it gives), `make` (a fabricator and the good), `transfer` (another ship and what it has). |
| `beyond` | What all of those together do not give. With anything in here the ship cannot free itself, so do not advise taking rooms apart. |

`isShut(ship)` is the short question for a warning sign. It costs next to nothing. `shutIn` took about 10 ms for a ship with 60 rooms on a busy
computer, so ask it about once a second and not in every frame. Neither knows whether a ship has bots left; without any, nothing gets built.

## Saved matches

Rules version 39. Matches that began with the rivals of 16.36, 18.38 (0.22.11) or 19.38 (0.22.13) are finished up to the last saved order with the rivals as they were, and the
rivals know better from then on. The signed 0.22.13 itself does not know 18.38: it opens a match of 0.22.11 from its last full copy and drops the orders since
then, at most about 15 seconds. This branch does not.

## Merging with Warp mining

`belt-foundry/warp-mining-progress` (`b5989a2`) uses the same rules version and the same function `replayStep38`, so one step covers both. Three files
conflict: `rivals/index.ts`, `step.ts` and `authority.ts`. Take this branch's side in them, and delete the second `replay38` in `Survey` in
`rivals/survey.ts`. On the version from 0.22.11 the 8 tests of Warp mining and 12 of these passed together after that. On this one only the list of
files that conflict was checked, and it is the same.

## Tests

- New: `shut-in.test.ts` (13, a player's orders) and `rivals-shut-in.test.ts` (33, both modes). All pass.
- Older ones that touch the same places, together with the new ones: 33 files, 413 tests. 410 pass. They cover stranded and replacement ships, replay, resume, old saves,
  the debug recorder, refits, logistics, storage, people, wrecks, pirates and both kinds of rivals.
- Three in `rivals-saves.test.ts` about rivals of version 0.15.0 fail. They fail in the same way on the untouched 0.22.13.
- The whole suite has not been run on this branch.
