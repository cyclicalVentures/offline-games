# Colony mode: money, goods and growth

What `core/colony/town.ts`, `town-state.ts` and `core/colony/economy/` do, and what was measured. The rules between the
lanes are in `colony-contract.md`. Nothing here runs in a warp race.

## What the colony does

- It has one account with 50,000 credits. Everything it pays comes out of that, and everything it sells goes back into it.
  Money and goods move through `economy/accounts.ts` only, and `problems(state)` counts every cent and every unit.
- Each settler eats 1 food and drinks half a barrel a minute. A farm makes 4 food out of 2 water. Without food or water people
  lose strength, and weak people make nothing. Nobody dies in the colony.
- Homes and farms are built out of goods that really lie there. Cultures and lattice are made out of goods that really lie there, by
  settlers who are strong and have a bed: 2 cultures and 1 lattice a minute for ten of them.
- Every 30 seconds it plans 15 minutes ahead with what it has: what to eat, build, make, buy and sell, and how many people it wants.
  Only the next half minute of that is carried out. The plan is a linear program, solved by `simplex.ts` within a fixed number of
  steps. If it cannot be solved in time, the old plan stays for 150 seconds. After that it buys nothing until it has a new one, and goes on eating.

## Prices

- **What it buys.** It offers what one more unit is worth to the plan, so prices fall with every unit it gets and rise for what is
  missing to a recipe. Food and water can go up to six times the usual price. Money for 8 minutes of them is kept back from everything
  else, and it stocks up for the people it will soon have to feed.
- **What it sells.** Cultures and lattice cost about what they cost at the exchanges at that moment.
- **People.** The fare rises when fewer live there than it wants and falls with everybody who arrives. All who arrive in the same tick
  get the same base fare, whatever the order. Four more rules:
  - It never offers more than it could pay all who are still missing.
  - Somebody without a bed is paid 40%.
  - While its own people go hungry the fare falls to a tenth.
  - Nobody alive is turned away while there is money. Whoever wants more sets the lowest fare they take.
- It learns from what really came, counted from the time when ships must have left. Only half of what an order at the exchange says is
  believed, so nobody can push its prices with an order that is only there to be seen.

## Bots that trade

`core/colony/deals.ts` takes the order, and `economy/deals.ts` settles each load: `dealRoom`, `handOver`, `pickUp`. The bots, their
hands and their ways stay with `core/crew.ts`.

- A load is paid for at the price of the moment in which a bot hands it over or picks it up, never when the order is given.
- When the price is worse than the limit, or the colony wants no more for now, the deal waits (`noDeal`) and no bot sets out. It goes
  on after a later plan. It ends when all of it changed hands, when it is cancelled, or when the ship has left.
- What the colony did not take was never sold and stays with the ship. What a bot bought is paid for, wherever it takes it.
- The callers count nothing themselves. `countDeal` in `core/tally.ts` keeps the summary of the match right.

## Measured against the first model

| | First model | In the game |
|---|---|---|
| What goes into one culture, at usual prices | 52 cr | 78 cr |
| What goes into one lattice, at usual prices | 318 cr | 406 cr |
| Usual price of a culture and of a lattice | none | about 100 and 520 cr |

The time of a plan on a desktop is 2.4 to 6 ms when nothing else runs, once in 30 seconds. All the rest of the town takes less than
0.05 ms of a tick. **No phone was measured.**

## Two real trips

`npx tsx tests/belt-foundry/colony/economy-trip.ts ship=liner` flies a real ship with real people and cargo to the colony and home again.
One flight each, from minute 14 on, with nobody else on the way. Bins for people were filled by hand.

| | Express, 4 people | Liner, 20 people |
|---|---|---|
| Parts | 21,600 cr | 10,600 cr |
| Flight there and back | 2.2 and 2.4 min | 9.4 and 10.1 min |
| Whole round trip | 7.0 min | 25.5 min |
| Health and happiness at arrival | 95 and 66 | 99 and 90 |
| Food and water used | 0 and 2 | 250 and 217, about 1,430 cr |
| Fares | 1,035 cr, 259 a person | 10,719 cr, 536 a person |
| Goods sold, and what they usually cost | 1,471 and 1,000 cr | 3,895 and 2,792 cr |

The liner was paid more for each person because nobody had come before it, and because its people arrive in a better mood.

## The lab

`npx tsx tests/belt-foundry/colony/economy-lab.ts roster=mixed minutes=50 seed=11 grows=1` plays a whole match in about a minute. The
clock, the exchanges, makers, factories, freighters and the colony are real. **The companies are made up**: they go by the
clock, with trip times from `flightTime`, and nobody walks, fights or runs out of energy. What passengers use and how they arrive is
taken from the two real trips. So it shows whether money and prices behave. It does not show what a player earns.

One match each, so read them as examples and not as averages. Not one unit or cent was gained or lost in any of them.

| Companies | Minutes | Settlers at the end, and wanted | Treasury left | Strength | Cultures and lattice made |
|---|---|---|---|---|---|
| Liner, expresses and freighters, 3 companies | 50 | 64 of 120 | 14,348 cr | 100% | 7 and 0 |
| All kinds, 4 companies | 50 | 67 of 120 | 15,137 cr | 89% | 18 and 10 |
| Nearly all carry people, 4 companies | 50 | 81 of 120 | 28,663 cr | 0% | 3 and 0 |
| All kinds, 2 companies | 50 | 57 of 120 | 21,941 cr | 100% | 0 and 0 |
| Liner, expresses and freighters, 3 companies | 50 + 20 | 84 of 180 | 1 cr | 61% | 9 and 0 |
| All kinds, 4 companies | 50 + 20 | 71 of 180 | 6,276 cr | 15% | 21 and 10 |
| All kinds, 2 companies | 50 + 20 | 72 of 180 | 8,468 cr | 13% | 4 and 0 |

What a ship brought in a minute in the 50 minutes, leaving out the match in which nearly all carry people, and without what it cost to build:

| Ship | Ships | Lowest to highest |
|---|---|---|
| Express, 4 people | 6 | 61 to 178 cr |
| Heavy liner, 20 people | 3 | 36 to 80 cr |
| Freighter | 5 | 27 to 150 cr |
| First ship with 2 cabins | 1 | 59 cr |

- No kind of ship is always best. With too many passenger ships the fare falls to a few credits, and the freighters that bring food earn most.
- A liner makes one trip in 50 minutes and two in 70, because it is ready at about minute 12 to 16 and is away for 25 minutes.
- Once about 70 settlers live there, food and water run out: at minute 35 when nearly all carry people, and after minute 50 otherwise. The colony then bids 20 to 34 credits for food, but these
  companies do not bring enough. Real players can answer that. It is not shown that they do.
- Few goods go home from the colony, because it makes few.

## Not known yet

- What a company earns with a liner over several trips in the real game, with others who compete.
- How it goes once bots fill the counters and bins of the rooms for people themselves.
- A ship that is destroyed while its bots are in the colony.
- Whether players bring enough food and water for more than 70 settlers.
- `FARE.trust` (0.5) counts only half of those who are under way when it sets the fare. The design does not have that. It keeps the
  fare from falling to nothing while a large liner is still coming.
- `MARKET` has the numbers of the integration lane: 60 water, 60 food, 36 cultures, 64 lattice and 9,000 credits for outside buyers.
