# Colony mode: water and food that last

Branch `belt-foundry/colony-reserves`, from the live 0.22.2 source `d12d9a4`. Colony only. A warp race plays exactly as before. Nothing here is released.

## Kenneth's questions

**Why did nobody ship water?** It did not pay, and nobody could see that it soon would. The colony asked for none, or offered about what the
exchange charges, until its store was down to a few minutes. In three matches among rivals under the live rules, 329 of 372 looks at a rival gave one of these two reasons.
The rivals reckoned with the bid of that moment and faded it out over the trip. Their exchanges had only 12 to 31 barrels for sale. Nearly every trip with those would have brought between
-85 and +7 credits. Four looks showed more. Rivals never thought of ice, one piece of which makes four barrels.

**Why did prices not rise?** They did, but late and only so far: nothing extra with more than 8 minutes in store, and never above 4.5 times the usual price
(12.6 credits). They stayed there for as long as nobody came. A ship needs about ten minutes, so the call came too late.

**Does the colony lose money?** Yes, on purpose, and very little of it on goods. It pays fares. See the books below.

## What is new

1. **A larger store to begin with**: 350 barrels instead of 200, only in new matches. That is about 18 minutes for 20 people and the farms that feed them. Food stays at 120,
   because the four farms feed 16 people. A saved match gets nothing.
2. **It looks ahead** (`core/colony/economy/supply.ts`): what people drink, those on their way too, what farms need for the food that is really missing, and what goes into cultures, each counted
   once, minute by minute. It wants 15 minutes of use plus a fifth. Cultures only get water above 10 minutes of use.
3. **The price goes on rising while nobody comes**: from the third minute of a shortage by up to a tenth every 30 seconds. It eases when goods arrive. What bots are carrying in at that moment counts as on its way.
   A ship that only might come never does.
4. **The limit is its money**, not a fixed number: for food and for water it pays no more than would use 35 % of what it still has in 15 minutes, for twice the people it has. That falls as the money goes.
   An order at the exchange that is only there for a moment changes what it takes for the usual price by at most 4 %.
5. **Rivals look at the time of their arrival** (`core/rivals/colony/forecast.ts`), both when they pick a load and when they value the landing. They use the store, people, farms, money and bids that every player can
   read at the colony, and count on others bringing a part of what is missing. They may also load or dig ice and make water on the way. They weigh it against everything else they could do and are never told to go.

`SUPPLY.holds` switches 2 to 4 off, `SUPPLY.foresees` switches 5 off. With both off and 200 barrels a match goes on exactly as in 0.22.2.

## Results

### Passenger matches, 50 minutes, three rivals, same three seeds

A script carries people, four at a time, and leaves water to others. Each cell is seed 1 / 2 / 3.

| | Live 0.22.2 | Only 350 barrels | 350 and colony rules | Only rivals look ahead | **All of it** |
|---|---|---|---|---|---|
| Seconds without water | 316 / 262 / 411 | 0 / 197 / 0 | 0 / 197 / 0 | 642 / 482 / 349 | **0 / 0 / 0** |
| Strength of the people at the end, % | 49 / 57 / 17 | 100 / 69 / 100 | 100 / 69 / 100 | 0 / 4 / 43 | **100 / 100 / 100** |
| Settlers at the end | 12 / 10 / 20 | 12 / 20 / 12 | 12 / 20 / 12 | 20 / 16 / 12 | 20 / 12 / 16 |
| Highest bid for water, credits | 12.6 / 12.6 / 12.6 | 4.6 / 12.6 / 5.0 | 9.7 / 27.0 / 12.6 | 14.5 / 12.6 / 9.3 | 11.2 / 9.7 / 30.8 |
| Water from the player | 3 / 0 / 0 | 0 | 0 | 0 / 0 / 9 | 0 |
| Water from rivals, barrels | 0 / 0 / 0 | 0 | 0 | 0 | **143** / 0 / 0 |
| Paid to rivals for it, credits | 0 | 0 | 0 | 0 | 1,086 / 0 / 0 |
| Cash of the player | 3,655 / 3,493 / 4,579 | 2,319 / 3,743 / 3,565 | 2,319 / 3,743 / 3,907 | 2,672 / 4,039 / 4,269 | 4,461 / 4,195 / 4,046 |
| Fares of the player | 2,728 / 2,105 / 2,825 | 1,990 / 2,194 / 2,612 | 1,990 / 2,194 / 2,746 | 1,763 / 2,609 / 2,767 | 2,532 / 2,780 / 2,541 |

In seed 1 the bid was 11.2 when a rival unloaded 119 barrels at minute 47, and 5.6 a minute later.

### A small store and a longer match: 100 barrels, 50 + 20 minutes, four rivals and no player

| Seed 1 / 2 / 3 | Live rules | New rules |
|---|---|---|
| Seconds without water | 891 / 297 / 749 | **0 / 786 / 45** |
| Seconds without food | 415 / 0 / 425 | 0 / 331 / 0 |
| Strength at the end, % | 0 / 50 / 0 | 100 / 29 / 92 |
| Settlers at the end | 12 / 12 / 12 | 8 / 12 / 12 |
| Water that rivals brought | 0 / 0 / 0 | 0 / **300** / 4 |
| Highest bid for water, credits | 12.6 / 12.6 / 12.6 | 22.4 / 45.6 / 39.3 |
| Treasury at the end | 48,380 / 46,546 / 46,002 | 48,413 / 42,966 / 47,120 |

In seed 2 the store was empty from minute 51. One rival came at minute 64 with 300 barrels and was paid 2,937 credits: 22 each for the first 97, less than 3 for the last. That was 14 minutes after the
host had made the match longer. Until then there was probably not enough time left for a trip.

### What this shows, and what it does not

- **In the first 50 minutes it is the larger store that helps, not the price.** 350 barrels alone did as much as with the new colony rules. The rules matter once that store is gone.
- **Rivals now bring water when it pays, and that is still seldom:** in 1 of 3 matches of each kind. At a bid of 4 to 8 credits a trip earns 5 to 55 credits a minute, and digging or people 100 to 300. In the
  other two small-store matches most people came in the last ten minutes or so, too late for a trip. No rule makes anybody go, so a colony can still run dry.
- The settlers differ between the columns because every change moves what rivals do. With three seeds only the time without water and the deliveries say much. The differences in cash are within chance.
- Rivals that look ahead without the larger store did not help. All three of those matches ran dry.
- Nobody ever brought food. It ran short only where the farms had no water.
- The guess that each other company brings 5 % of what is missing is a guess.

## The colony's books

In credits, passenger matches, from what the game itself writes down. Money moves in two places only, when goods change hands and when people arrive, so the sum has to be exact, and it is, to the cent, at
every one of these moments and in every match: **opening + goods sold - goods bought - fares = closing**. There is no other transfer.

| Seed, minute | Opening | Goods sold | Goods bought | **Trade balance** | Fares | **Change in cash** | Closing |
|---|---|---|---|---|---|---|---|
| **Live** 1, 30 | 50,000 | 0 | 50 | -50 | 1,466 | -1,516 | 48,484 |
| 1, 40 and 50 | 50,000 | 1,020 | 85 | +935 | 2,728 | -1,793 | 48,207 |
| 2, 30 | 50,000 | 0 | 580 | -580 | 1,500 | -2,080 | 47,920 |
| 2, 40 and 50 | 50,000 | 1,020 | 705 | +315 | 2,105 | -1,790 | 48,210 |
| 3, 30 | 50,000 | 0 | 807 | -807 | 1,687 | -2,494 | 47,506 |
| 3, 40 | 50,000 | 765 | 1,354 | -589 | 4,091 | -4,680 | 45,320 |
| 3, 50 | 50,000 | 765 | 1,354 | -589 | 5,381 | -5,970 | 44,030 |
| **All of it** 1, 30 | 50,000 | 0 | 119 | -119 | 1,425 | -1,544 | 48,456 |
| 1, 40 | 50,000 | 1,020 | 1,096 | -76 | 2,933 | -3,009 | 46,991 |
| 1, 50 | 50,000 | 1,020 | 2,436 | -1,416 | 4,389 | -5,805 | 44,195 |
| 2, 30 | 50,000 | 0 | 0 | 0 | 1,549 | -1,549 | 48,451 |
| 2, 40 and 50 | 50,000 | 1,020 | 0 | +1,020 | 2,780 | -1,760 | 48,240 |
| 3, 30 | 50,000 | 0 | 705 | -705 | 1,549 | -2,254 | 47,746 |
| 3, 40 and 50 | 50,000 | 1,020 | 755 | +265 | 4,096 | -3,831 | 46,169 |

The minutes 30 and 40 are moments of a 50-minute match, not matches of that length. Single credits are off by rounding.

- What it loses is **fares**: 2,105 to 5,381 in 50 minutes under the live rules. Its trade is about even, from -589 to +935.
- What it sells is the 12 cultures that it begins with. It hardly ever makes more, so nothing regular comes in. That is the real imbalance, and it is not part of this change.
- Water makes the trade balance worse exactly when it works: 1,086 of the 2,436 in seed 1.
- After 50 minutes it still has 44,000 or more. Money is not what limits it.

## Checks

- `economy-supply.test.ts` (12) and `rivals-forecast.test.ts` (10). The agreed case is in there: ask 10, bid 11, 90 barrels, 10 a minute, ten minutes away. The rival considers it, and the same planner picks it when nothing
  else pays. With 300 barrels due at minute 3 it does not, even at a bid of 50. 28 barrels and 45 more at minute 1 or 5 leave 13 or 35 at minute 6, the second with 2.2 minutes without any.
- A rival's forecast does not change when the colony's memory or the goods of others do.
- One older test now expects the new store for people and farms before cultures.
- Money is constant, checked every minute in every match. Saves go on the same, and a save from before goes on without a grant.
- Warp and, with the switches off and 200 barrels, Colony: same state after 6,000 ticks with four rivals as 0.22.2.

**Found on the way, and not from this change:** when a rival rebuilds a ship that was shot at, the count of what a company has done can miss some parts (seed 3, minute 37: 15 wafers and 3 wire). The
untouched 0.22.2 does the same at the same tick. Goods and money in the match are right. Only that company's own count is not.

## For the screens

The forecast is made from what the view already shows, so no new field was needed. `usesOf` and `ahead` in `supply.ts` are pure and would give a screen the minutes that the store lasts from the same public numbers.

## To run it again

    node --import tsx tests/belt-foundry/colony/trade-roles.ts role=express seed=1 set=water:200,holds:0,foresees:0
    node --import tsx tests/belt-foundry/colony/reserve-rivals.ts seed=2 longer=1 why=1 set=water:100,holds:1,foresees:1
