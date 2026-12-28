# Rivals that may leave limit orders in Colony

Branch `belt-foundry/colony-limit-orders-0.22.17`, on the signed 0.22.17 (`9f1867d`). **Off by default, and no match turns it on.** Not published. It does no harm that could be
measured, and no benefit is proven either.

## Why colonists seemed to disappear

- **The large drop came from another planner, not from the orders.** An experimental planner that makes up its own trips brought 9.0 people a match instead of 20.9 (24 pairs), with
  orders or without. It is not in use and not on this branch.
- **Orders on today's planner made no measurable difference to people**: 17.8 against 18.5, −0.65 ± 1.4 in 48 pairs. Every ± here is one standard error.
- **The first version had a real fault.** It counted parts that nobody was selling as parts that turn up by waiting. That changed which rooms rivals chose before there was any order
  in the book, and also how they shopped and sold. On seed 67 one company had its cabins at minute 20 instead of 8 and carried nobody instead of 16. On seed 68 the same change went the other way,
  from 4 people to 28.

## How it decides now

A rival first decides everything exactly as it does without the option. Then it may add at most one order to that look, for one of two things:

- goods that are left over and that nobody takes now,
- parts for its next room that nobody offers now and that it cannot make itself.

It places the order only when that should bring at least 6 credits more than waiting or trading at once. This counts the chance that nobody comes (from the trades that everybody can see), the
units already ahead in the queue, the cost of waiting, and for parts what each second costs in which the room waits.
Otherwise it does nothing. There is no quota.

- **Money:** a bid only uses what is left after the parts for all rooms that it has decided on, the food and what it is about to buy.
- **People:** it places no bid while people board, loads are carried or people land, nor for supplies or repairs, nor without an airlock.
- **Orders a minute:** it keeps two of them back for more important things.
- **It takes an order back** when it can trade at once, needs the goods or the money for something else, sets out with people, has lost its airlock, has crowded stations, is outbid after 25 seconds,
  after 90 seconds at the latest, and in the last 200 seconds of the match.

`plan.ts` is not touched. `desk.ts` and `yard.ts` only share some of their numbers and functions, and `yard.ts` notes what a second of waiting costs, only with the option.

## Results

Played on signed 0.22.15 with the airlock correction (`2a7d694`): Colony, 30 minutes, four standard rivals, the same seeds with and without the option. The rule was written down before: gain
and people not below today's by more than one standard error, no more ships shut in and no more companies without a fabricator by more than one, no faults in the books. A benefit
would need two standard errors.

| | Seeds 67 to 90, seen before, diagnosis only | Seeds 91 to 114, fresh, these decide |
|---|---|---|
| Gain for each company | 2,625 against 2,730: −105 ± 94 | 2,879 against 2,824: **+55 ± 130** |
| People a match | 15.4 against 16.0: −0.6 ± 0.9 | 18.3 against 17.3: **+1.0 ± 1.2** |
| Ships shut in at the end, a match | 0.50 against 0.25: +0.25 ± 0.15 | 0.08 against 0.29: **−0.21 ± 0.12** |
| Companies without a fabricator, a match | 0.25 against 0.25: 0 ± 0.06 | 0.13 against 0.21: **−0.08 ± 0.10** |
| Orders in all 24 matches, units filled | 48, 144 of 436 | 110, 299 of 1,211 |
| Matches that are the same to the last number | 8 | 7 |

- **The fresh seeds pass.** The seen ones would not have passed on gain and on ships shut in. Over all 48 pairs gain is −25 ± 80 and people +0.2 ± 0.7: no difference that these matches can show.
- **Every match without an order is identical** to the same match of today's rivals, 15 of 48.
- **Little trade between companies**: 67 units in 24 matches. The first version had about 80 in every match, and changed the planner for it.
- One match had a fault in the count for the summary. It has nothing to do with orders, see below.

## The port to 0.22.17

- **Option off, nothing changes:** two whole Colony matches and two whole Warp matches (seeds 123 and 124, 18,000 ticks each) are the same as on
  untouched 0.22.17 in each of 36 comparisons of the whole state, also with the match copied to text and back on the way.
- **Option on:** 8 fresh seeds, 115 to 122, with and without, 16 matches. No faults. The one match without an order is identical to today's. No ship was shut in at the end with it, against 3 without. Gain +151 ± 185 and
  people −0.8 ± 1.7: too few matches to judge that, this was only to see that it works with the new flight.
- **Closing and opening:** a match goes on the same after it was saved, and is replayed from its journal to the same orders.
- **Tests:** 306 in 30 focused files (rivals, orders, saves, replays, airlocks, thrusters, the count for the summary), 301 pass. The other 5 fail in the same way on untouched 0.22.17:
  one in `airlocks.test.ts` (waits for a drifting ship to slow down), one in `rivals-pirates.test.ts` (expects repairs to be done by a fixed time), three in `rivals-saves.test.ts` (matches with
  the rivals of 0.15.0, two of them against recorded results). The whole suite has not been run.

## Before anybody turns it on

- It needs a new rules version, so that phones with an older version do not go on with such a match.
- No match with people at the table has been played with it, and none against rivals of other levels.
- There is no proven benefit for the players, so there is no hurry.

## A fault of the game found on the way

When a plan is dropped to which materials were already brought, they come back aboard and the count for the end of the match does not know them: "12 steel that nobody counted". That is so
in signed 0.22.17 for people too, since 25 December (`core/refit.ts`, where `giveBack` gets the materials of a planned room that is no longer listed). Nothing is created or lost, the
ledger is right, and only the summary is off. It is not changed here.
