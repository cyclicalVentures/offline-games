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
  missing to a recipe. Food and water can go up to six times what they cost at the exchanges. Money for 8 minutes of them is kept back from everything
  else, and it stocks up for the people it will soon have to feed.
- **It calls for food and water before they run out.** What is missing for the next eight minutes always gets at least 1.3 times the usual
  cost, for the next six minutes 2 times, for four 3 times and for two 4.5 times. Before, the price hardly moved until the last
  barrel was gone, and a ship that left then came too late. With 30 settlers and 93 water left it pays 6.00 credits for the next one instead of
  3.20, and with 35 left 9.00 instead of 3.60.
- **What it sells.** Cultures and lattice cost about what they cost at the exchanges at that moment.
- **People.** The fare rises when fewer live there than it wants and falls with everybody who arrives. All who arrive in the same tick
  get the same base fare, whatever the order. Four more rules:
  - It never offers more than it could pay all who are still missing.
  - Somebody without a bed is paid 40%.
  - While its own people go hungry the fare falls to a tenth.
  - Nobody alive is turned away while there is money. Whoever wants more sets the lowest fare they take.
- It learns from what really came, counted from the time when ships must have left. Only half of what an order at the exchange says is
  believed, so nobody can push its prices with an order that is only there to be seen.

## What the exchanges have

`core/colony/market.ts` has the numbers: 240 food, 120 water, 90 ice, 36 cultures and 64 lattice on top of what the makers always
have, and 9,000 credits for outside buyers. All of it is there from the start. Nothing is added later, and nobody's cash changes.

- Makers price these five goods by their own stock and by nothing else (`steep` in `core/traders.ts`). For other goods they also learn
  from what others paid. With that, whoever bought all of a colony good could sell it straight back for more: 229 credits with 240 food, and 2,250
  credits with all 64 lattice. Two companies could do it with a few sales between each other. Now it always loses money.
- The last units of food and water cost four times the usual price. For the others it is half as much again.

| One company buys | Pays | For the last one |
|---|---|---|
| 60 food | 311 cr | 6.10 cr |
| 120 food | 750 cr | 8.60 cr |
| 240 food | 2,253 cr | 17.50 cr |
| 60 water | 189 cr | 4.30 cr |
| 120 water | 567 cr | 8.70 cr |

  Before, 240 food would have cost 1,329 credits. An empty exchange pays about 15 credits for food, so it is worth growing some even
  for a company that never flies to the colony.
- Without more ice the smelter and the traders left 27 to 38 of 90 at minute 12, not enough for the water of one liner. Now there are 128
  or more. For those who mine: 60 ice sold at minute 12 bring 233 credits. Before, the makers took only 54, for 225. The price rises less, to 4.80 and not to 5.40
  credits. Coolant costs what it did.
- A warp race has none of this. Two and four companies over 9,000 ticks, and a match saved with 0.21.0, went on exactly as before.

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

## Real trips of one company

`npx tsx tests/belt-foundry/colony/economy-trip.ts ship=express` flies one ship again and again. **Real:** supplies and cargo are bought at
the exchange, bots carry them aboard and fill the rooms for people, the passengers came to the exchange by themselves, the ship flies,
and the colony pays. **Made up:** the ship and 15,000 credits are given to the company, a script gives the orders, and nobody competes.
"More cash" leaves out what the ship cost. No unit and no cent was gained or lost in any of these.

| Ship | Parts | Trips | A trip | People | More cash | A minute |
|---|---|---|---|---|---|---|
| Express, 4 people | 21,794 cr | 5 | 5.6 to 7.3 min | 20 of 20 | 6,293 cr | 193 cr |
| Liner that buys all its food and water | 11,034 cr | 1 | 24.4 min | 10 of 10 | 1,728 cr | 71 cr |
| Liner that makes water out of ice, twice | 11,170 cr | 1 each | 28.3 min | 20 of 20 | 3,879 and 3,822 cr | 137 cr |
| Liner that also grows food, 30 bots | 13,058 cr | 1 | 30.9 min | 20 of 20 | 7,121 cr | 230 cr |
| Freighter, nobody lives in the colony | 4,538 cr | 4 | 6 to 8 min | | -5 cr | 0 cr |

**These are old numbers.** They were flown before thrusters lost their push to the side and backwards. With that change (`fda13bd`) the same
ships do not make these trips any more:

- Both liners with 20 people did not get to the colony in 20 minutes, and everybody aboard died. A ship that heavy gains so little spin
  in a tick that the simulation takes it for lying still, so it never begins to turn. With three command modules instead of one it does turn.
- The express brought 4 of 4 people there in 470 seconds and then did not get home in 20 minutes. Seen up close, it goes round and round at its place.
- The money was right in all of that: no unit and no cent was gained or lost.

This is about flying and not about money. It has to be put right there first, and then all of these trips have to be flown again.

### How to supply a liner

20 people use about 230 food and 170 water on a flight of ten minutes. All three ships began to load at minute 12.

| Way | Ready to leave | Pays for supplies | Rooms for it | How it went |
|---|---|---|---|---|
| Buy all of it | minute 18 | 2,820 cr | five large storage rooms | only 120 water on sale, so it took 10 people |
| Buy food and make water out of 48 ice | minute 21 | about 2,700 cr | a Fabricator I, 224 cr | 20 people, health 76 to 82 at the lowest |
| Make water out of 65 ice and grow food | minute 23 | 481 cr | a Fabricator I and three greenhouses, 2,006 cr | 20 people, health 70 at the lowest |

- A greenhouse costs 594 credits, three of the cultures among them, and makes 4 food a minute out of 2 water. Three of them pay for themselves on the first trip.
- The hands of the bots are what is short on a liner, not food. With 20 bots, 12 to 14 of them carry energy to the engines on the way, and people went
  hungry with more than 100 food in the storage rooms. The liner with greenhouses and 20 bots arrived with health down to 23 and was paid 50 credits for each person. With 30 bots it was paid 379.
- A liner that left with 50 food and 45 water lost all 20 people. The script takes no more people than its supplies will do for.

## The lab

`npx tsx tests/belt-foundry/colony/economy-lab.ts roster=mixed minutes=50 seed=11 grows=1` plays a whole match in about a minute. The
clock, the exchanges, makers, factories, freighters and the colony are real. **The companies are made up**: they go by the
clock, with trip times from `flightTime`, and nobody walks, fights or runs out of energy. What passengers use and how they arrive is
taken from two real trips with bins that were filled by hand. The exchanges had 60 food and 60 water then. So it shows whether money and prices behave. It does not show what a player earns.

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

## Whole matches between the game's own rivals

`npx tsx tests/belt-foundry/colony/economy-match.ts companies=4 minutes=40 seed=1` plays them and writes down what the colony sees. Four real rivals, 40
minutes, on integration `8d3a00e`. Nothing is scripted.

| Seed | People who arrived | Ships that came | Sold to the colony | Cash at the end |
|---|---|---|---|---|
| 1 | 4, for 2,219 cr | 1 | nothing | 3,441 to 4,557 cr |
| 2 | 0 | 3 | 3,470 cr | 3,447 to 5,294 cr |
| 3 | 0 | 3 | 2,734 cr | 3,333 to 6,303 cr |

**The rivals hardly take part in the mode yet.** 113 to 120 people wait from minute 20 on, and the fare is 250 to 420 credits. With 240 food and water on
sale it is no different (seed 1: nobody arrived). The lane of the rivals is looking for the reasons. So these matches do not show whether the economy holds when four companies use it.

## When too many people live there

**The 70 settlers are made up.** They were put there at one moment, nobody brought them, and nobody was paid for them.

- With four real rivals and 70 settlers from minute 20, food and water were gone at about minute 23. The colony then paid 32.7 credits for food and 16.5 for water,
  eight times the usual price, but nobody came until the end. Strength fell to 0% at minute 35 and the fare to 1 to 3 credits. Not one unit or cent was lost.
- One real freighter (scripted orders, no competitor) found the same colony at minute 28. A load that cost 2,416 credits brought 8,655, with 182 food and 81 water in it. In all it made
  7,649 credits in 25 minutes, 309 a minute. With 30 settlers it made 839, and with none nothing: freight pays once people live there.
- It did not save the colony. 70 people eat 70 food and drink 35 water a minute, and one ship brings less than that. Nothing gets better before enough comes at once.
- Water is what helps most: a farm makes 2 food out of each. Water for 70 people and seven farms is 49 a minute, made out of 12 ice.
- It does not take 70. The colony starts with 200 water and uses 18 a minute with 20 settlers and four farms. When nobody brought any, food was gone at 20 settlers.

## Not known yet

- What makes parts pay. What was tried is in `colony-trade-balance.md`: a Fabricator II does not win back what it costs in 50 minutes.
- What a company earns with a liner over several trips in the real game, with others who compete.
- Whether players bring enough food and water. The price is there, but nobody has shown a colony that lives well with more than 20 settlers in a real match.
- What any trip takes and earns with thrusters that only push away from their nozzle, and how many bots a liner of 20 people needs then.
- `FARE.trust` (0.5) counts only half of those who are under way when it sets the fare. The design does not have that. It keeps the
  fare from falling to nothing while a large liner is still coming.
- The amounts at the exchanges are a first setting. They were tried with one liner at a time and not with four companies that all want food.
