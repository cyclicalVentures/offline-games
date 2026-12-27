# Colony mode: what if the colony itself bought parts?

An experiment on the separate branch `belt-foundry/colony-parts-demand`, from the live 0.22.2 source `d12d9a4`. **Both switches in it are off.**
With them off, a colony match and a warp race go on exactly as in 0.22.2 (same state after 6,000 ticks with four rivals). Nothing here is
released, and nothing waits for it. The study before it is `colony-trade-balance.md` on the branch of that name.

## What was tried

`UPKEEP` in `core/colony/economy/upkeep.ts`. Each home and each farm wears out one control unit, truss, motor, heat exchanger and battery in ten
minutes. The colony bids for new ones on the same order book as everybody, with money from its own treasury, up to 400 credits a minute.
Neutral freighters bring them, and they are used up. When nobody sells any, it goes without.

- No money is made: it is always 75,800 credits in all, checked every minute, and no match had a fault.
- Nobody is promised anything. The colony pays what a part is worth by the cost of its ingredients now, up to 35 % more when it has none left.

## Does a Fabricator II pay for itself then?

`parts` buys a Fabricator II as soon as it can. Its twin `plain` never does and goes on with two Fabricators I. Same seed, 50 minutes, three
rivals of the game, all purchases, carrying and trades real. The number is `parts` less `plain`, in credits that were really paid.

| Seed | 0.22.2 today | Colony buys parts | After 30 min | After 40 min | Ahead for good from |
|---|---|---|---|---|---|
| 1 | -2,581 | **+681** | -2,605 | -1,166 | minute 49 |
| 2 (saves up its steel) | -1,204 | **+548** | +685 | +1,188 | minute 26 |
| 3 | -3,546 | **+1,942** | +1,738 | +2,073 | minute 21 |
| 4 (saves up) | not played | **-334** | -1,603 | -391 | never |
| 5 (saves up) | not played | **-455** | -535 | -406 | never |
| 6 (saves up) | not played | **+2,450** | +1,839 | +1,167 | minute 27 |
| Mean | -2,444 | **+805 ± 1,239** | -80 | +411 | |

The columns after 30 and 40 minutes are with the change. The range behind ± is 95 % for the mean of the pairs.

- **It is far better than today.** On the three seeds with both, the Fabricator II gains 1,752 to 5,488 credits on its twin by the change.
- **It is not yet a sure payback.** It was ahead on the first three seeds and on 4 of all 6. The mean of +805 may still be chance. By minute 30 it
  has paid on 3 of 6 seeds.
- Where it was ahead, it made 136 to 288 parts and was paid for them. On seed 4 it made 12 in the whole match, so there the money was in other goods.
- Against passengers it ended ahead on all of seeds 1 to 3: 5,118 to 3,886, 5,559 to 3,919, 5,692 to 5,172.

## Passengers

Ten to twelve settlers, four at a time, cash after 50 minutes:

| Seed | 0.22.2 | Colony buys parts |
|---|---|---|
| 1 | 3,655 | 3,886 |
| 2 | 3,493 | 3,919 |
| 3 | 4,579 | 5,172 |

So it still pays to carry people. Fares stayed as they were: 2,553 credits in a match today and 2,562 with the change, on average.

## What speaks against switching it on as it is

1. **Rivals all but stop carrying people.** Where the played company brings no one, 8 settlers live in the colony at the end today (mean of 10
   matches), and 2 with the change (18 matches, in 14 of them nobody). Goods seem to pay the rivals better then. A colony where nobody
   arrives is not the game we want.
2. **Most of the money does not go to companies that make parts.** In a match of rivals only, neutral factories sold 7,500 to 7,800 credits of
   parts in 25 minutes instead of 2,100 to 3,200, and makers 7,900 to 8,300 instead of 3,700 to 4,300. Rivals make next to no parts themselves.
   They are richer all the same: 17,900 for the three of them instead of 9,400. Why is not fully known.
3. **It costs a lot.** The colony spends 14,000 to 20,000 of its 50,000 credits in 50 minutes. It has that, but not for much longer matches.
4. **Half as much is not enough.** With 200 credits a minute the Fabricator II ended 1,325 and 1,447 behind on seeds 1 and 3.
5. Homes wear out in this trial even while nobody lives in them.

Buying parts and selling them again is no easy money: such a company ended with 2,007 to 2,156, and one that does nothing has about 1,840.

## Recommendation

- **Do not switch the buying on as it is.** It is the first change that brings a Fabricator II near its cost, so the idea is worth keeping, but
  the empty colony has to be solved first. The next thing to try is that only homes with people in them wear out, so that whoever brings
  settlers also brings buyers for parts. That was not tried. It needs the same six pairs again, and a look at how many settlers come.
- **The protection below can go into a release by itself**, after the usual checks of a release. It does not depend on the buying.
- A cheaper or faster Fabricator II was not tried.

## Prices that two companies make up

Today makers learn the price of a good from every trade. Two companies that sell each other the same few units at a made-up price push it up,
and then sell to the makers. That brings the two up to 852 credits when each has 1,500 to spend, and up to 1,497 when money is no limit.

`DEAF` in `core/traders.ts` leaves out trades between two companies when makers and dealers learn prices, in Colony only. Trades of a company
with anybody else count as before.

- With it all 35 cases that were tried lose money (90 to 664 credits), and a faked trade changes nothing at all.
- Makers still learn when outside buyers pay more: `economy-learn.test.ts`.
- **In ordinary play it changes nothing.** Four rivals, 15 minutes, seeds 1 to 3: the same trades and the same cash to the cent, for rivals never
  sold to each other.
- Not covered: an honest trade between two people playing teaches makers nothing either. Only the last 40 trades of a company are remembered, so
  someone with more than 40 in five seconds could hide one. One company that lures makers with a dear bid of its own was not tried.

## How far to trust this

- Every company here is a script. It does not repair, and people play better and worse than it does.
- Two companies that did much the same, for neither had a Fabricator II, ended 266 to 764 credits apart (seeds 2, 4 and 5).
  A difference of that size is chance.
- On seed 2 the first script never bought a Fabricator II: it wanted all 66 steel on offer at once, and there were never more than 41. With
  `patient=1` it saves them up. A person would do that too, but it shows that **steel for a Fabricator II is hard to get at once.**

## Run it again

```
node --import tsx tests/belt-foundry/colony/trade-roles.ts role=parts seed=1 set=budget:400
node --import tsx tests/belt-foundry/colony/trade-roles.ts role=plain seed=1 set=budget:400
```

On seeds 2, 4, 5 and 6 `parts` was played with `patient=1`. `set=` takes `budget` (credits a minute), `lasts` (minutes) and `deaf:1`. Without `set=` it is the game as it is.
