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

## Measured against the first model

| | First model | In the game |
|---|---|---|
| What goes into one culture, at usual prices | 52 cr | 78 cr |
| What goes into one lattice, at usual prices | 318 cr | 406 cr |
| Usual price of a culture and of a lattice | none | about 100 and 520 cr |
| One way for an express | 2 min | 2.5 min, flown by the integration lane without a limit on speed |

The time of a plan on a desktop is 2.4 to 6 ms when nothing else runs, once in 30 seconds. All the rest of the town takes less than
0.05 ms of a tick. **No phone was measured.**

## The lab

`npx tsx tests/belt-foundry/colony/economy-lab.ts roster=mixed minutes=40 longer=20 seed=11` plays a whole match in one to two minutes. The
clock, the exchanges, makers, factories, freighters and the colony are real. **The companies are made up**: they go by the
clock, with trip times from one table (`WAY`), and nobody walks, fights or runs out of energy. So it shows whether money and prices
behave. It does not show what a player earns.

Eight matches with the numbers of this commit, one each, so read them as examples and not as averages:

| Companies | Minutes | Settlers at the end, and wanted | Treasury left | Fare for the next one, lowest to highest | Strength of the settlers at the end |
|---|---|---|---|---|---|
| All kinds, 2 companies | 30 | 20 of 60 | 42,141 cr | 110 to 280 cr | 100% |
| All kinds, 4 companies | 30 | 20 of 60 | 41,813 cr | 110 to 284 cr | 100% |
| Nearly all carry people, 4 companies | 40 | 72 of 90 | 40,459 cr | 1 to 139 cr | 15% |
| Nobody carries people, 2 companies | 40 | 0 of 90 | 49,634 cr | 120 to 454 cr | nobody lives there |
| Nobody makes food or water, 2 companies | 40 | 8 of 90 | 47,399 cr | 110 to 279 cr | 100% |
| People only from minute 24, 2 companies | 40 | 36 of 90 | 34,305 cr | 110 to 455 cr | 100% |
| All kinds, 2 companies | 50 | 56 of 120 | 21,383 cr | 2 to 288 cr | 9% |
| All kinds, 4 companies | 40 + 20 | 60 of 150 | 17,444 cr | 2 to 280 cr | 10% |

Not one unit or cent was gained or lost in any of them.

What a ship brought in a minute, for those that made at least one trip, without what it cost to build:

| Ship | Ships | Lowest | Middle | Highest |
|---|---|---|---|---|
| Express, 4 people | 18 | 4 | 88 | 273 |
| Heavy liner, 20 people | 5 | -6 | 136 | 540 |
| Freighter | 11 | -34 | 26 | 96 |
| First ship with 2 cabins | 2 | 11 | 22 | 33 |

What this shows, and what it does not:

- With too many passenger ships the fare falls to almost nothing. With none it rises to about 450 credits, and the first to come earn well.
- No liner made more than 1 trip, and 4 never left, because the made-up companies took too long to get 200 food and 175 water for it. So **it is not shown that a liner can live from its trips**.
- Freighters earn less than ships with passengers. When food runs out the colony bids up to 25 credits for it, six times the usual price, but these companies cannot build a second freighter because of that.
- In the long matches food and water both run out at about minute 45, with 56 to 60 settlers and 7 or 8 farms. The colony then bids for more than these companies bring, and the settlers grow weak.
- Ships carry few goods home from the colony: between 0 and 12 cultures in a match, and never any lattice. The colony makes few, and needs cultures for its own farms.

## Not known yet

- No real ship, bot or passenger has traded with the colony in a test. That needs the people and the crew of the integration lane.
- What a company earns with each kind of ship in the real game. Trip times are still changing.
- Whether players bring enough water. 60 settlers with farms for all of them need about 60 barrels a minute.
- `FARE.trust` (0.5) counts only half of those who are under way when it sets the fare. The design does not have that. It keeps the
  fare from falling to nothing while a large liner is still coming.
- `MARKET` has the numbers of the integration lane: 60 water, 60 food, 36 cultures, 64 lattice and 9,000 credits for outside buyers.
