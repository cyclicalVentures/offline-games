# Colony mode: what if the colony itself bought parts?

Two experiments on the separate branch `belt-foundry/colony-parts-demand`, from the live 0.22.2 source `d12d9a4`. **All switches in them are off.**
With them off, a colony match and a warp race go on exactly as in 0.22.2 (same state after 6,000 ticks with four rivals). Nothing here is
released, and nothing waits for it. The study before it is `colony-trade-balance.md` on the branch of that name.

## Outcome

| Mean of six matched pairs, 50 minutes | 0.22.2 today | 1. Every home and farm wears out parts | 2. Only homes with people and farms at work |
|---|---|---|---|
| Fabricator II less its twin | -2,176 ± 924 | **+674 ± 1,235** | **-2,282 ± 901** |
| Seeds 1 to 6 | -1,822, -1,204, -3,524, -2,698, -2,435, -1,372 | +1,737, +548, +97, -334, -455, +2,450 | -1,941, -1,414, -3,540, -2,884, -2,529, -1,382 |
| Ahead at the end | 0 of 6 | 4 of 6 | 0 of 6 |
| After 30 and 40 minutes | -2,146 and -2,270 | -227 and +330 | -2,151 and -2,357 |
| Settlers at the end, mean of the 12 matches | 6.7 | 1.7 | 6.3 |
| The colony spends on parts in 50 minutes | 0 | 14,000 to 20,000 | 0 to 6,100, mean 1,900 |

**Neither is good enough to switch on, and the study ends here.** The first one makes parts pay, more or less, but nobody comes to live in the
colony. The second one keeps the settlers and does nothing for parts: people come too late and too few of them.

## 1. Every home and farm wears out parts

`UPKEEP` in `core/colony/economy/upkeep.ts`. Each home and each farm wears out one control unit, truss, motor, heat exchanger and battery in ten
minutes. The colony bids for new ones on the same order book as everybody, with money from its own treasury, up to 400 credits a minute.
Neutral freighters bring them, and they are used up. When nobody sells any, it goes without.

- No money is made: it is always 75,800 credits in all, checked every minute, and no match had a fault.
- Nobody is promised anything. The colony pays what a part is worth by the cost of its ingredients now, up to 35 % more when it has none left.

### Does a Fabricator II pay for itself then?

`parts` buys a Fabricator II as soon as it can. Its twin `plain` never does and goes on with two Fabricators I. Same seed, 50 minutes, three
rivals of the game, all purchases, carrying and trades real. The number is `parts` less `plain`, in credits that were really paid.

| Seed | 0.22.2 today | Colony buys parts | After 30 min | After 40 min |
|---|---|---|---|---|
| 1 | -1,822 | **+1,737** | -618 | +462 |
| 2 | -1,204 | **+548** | +685 | +1,188 |
| 3 | -3,524 | **+97** | -1,095 | -40 |
| 4 | -2,698 | **-334** | -1,603 | -391 |
| 5 | -2,435 | **-455** | -569 | -406 |
| 6 | -1,372 | **+2,450** | +1,839 | +1,167 |
| Mean | -2,176 | **+674 ± 1,235** | -227 | +330 |

The columns after 30 and 40 minutes are with the change. The company saves up the steel for its Fabricator II on all seeds (`patient=1`). A first
round without that on seeds 1 and 3 gave +681 and +1,942 instead of +1,737 and +97. So a single pair can move by more than 1,000 by chance.

- **It is far better than today,** by 2,850 credits on average, **but no sure payback**: ahead on 4 of 6, and the mean may still be chance.
- Of what the colony paid, 13 % went straight to the company with the Fabricator II (seeds 1 to 3), 1 % to rivals, and the rest to makers and neutral factories.

### Passengers

Ten to twelve settlers, four at a time, cash after 50 minutes:

| Seed | 0.22.2 | Colony buys parts |
|---|---|---|
| 1 | 3,655 | 3,886 |
| 2 | 3,493 | 3,919 |
| 3 | 4,579 | 5,172 |

So it still pays to carry people. Fares stayed as they were: 2,553 credits in a match today and 2,562 with the change, on average.

### What speaks against switching it on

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

## 2. Only homes with people and farms at work

`UPKEEP.lived`. A home wears out parts only while somebody lives in it who is fit to work, and farms only while they grow food. So settlers make
the demand. Everything else is as before: the same parts, at most 400 credits a minute, the same order book, the same freighters.

Parts only get money that is left after food and water for eight minutes and the full fares of everybody on the way and of 30 more people. That
left at least 25,000 credits free for parts from minute 12 on in every match, so money never held it back. A stricter rule was tried first: never to
lower the fare that the colony offers. Then nothing is left from minute 25 on, today as well, because it would like to have 120 people.

| Mean of the 12 matches of the six pairs | After 30 min | After 40 min | After 50 min |
|---|---|---|---|
| People there (today) | 1.0 (1.2) | 3.7 (3.6) | 6.3 (6.0) |
| Homes and farms that wear out parts | 0.9 | 4.0 | 7.1 |
| Paid for parts so far | 91 | 706 | 1,921 |
| Treasury (today) | 49,548 (49,576) | 47,698 (48,338) | 45,675 (47,448) |
| Fabricator II less its twin (today) | -2,151 (-2,146) | -2,357 (-2,270) | -2,282 (-2,176) |

"Today" for people and treasury is from 10 of the 12 matches.

- **The first settler came at minute 23 to 47, and in three matches with a Fabricator II nobody ever came.** Those three went on exactly like today.
- **99 % of the money went to neutral sellers**: makers 54 %, neutral factories 42 %, dealers 3 %, and 1 % to the company with the Fabricator II.
- **Orders a minute** (commands and trades of the script): 10 with a Fabricator II, 12 for its twin, 1 for the passenger ship. When trades of one kind
  within 15 seconds count as one, it is 5 for a Fabricator II and 7 for its twin.

### Passengers

| Seed | Paid at 30, 40, 50 minutes today | With the change | Settlers, today and with it | Paid for parts |
|---|---|---|---|---|
| 1 | 2,415, 2,527, 3,655 | 2,118, 2,195, 3,215 | 12, 12 | 5,960 |
| 2 | 2,962, 2,189, 3,493 | 3,090, 2,527, 3,307 | 10, 20 | 7,387 |
| 3 | 3,300, 3,696, 4,579 | 3,135, 3,047, 3,968 | 20, 20 | 9,188 |

- With a passenger ship there is real demand, 6,000 to 9,000 credits from about minute 17 on, nearly all of it paid to makers and factories, for nobody
  else made parts. **A passenger ship and a parts factory of two people in one match were not played.** The scripts can only play one company.
- The passenger ship itself earned 412 credits less on average, and less on all three seeds. That is within chance.
- **Settlers go thirsty in the last minutes, today as well.** Nobody brings water and the colony cannot order any, though it has over 40,000 credits. It
  ran dry at minute 45, 46 and 44 today and at 45, 42 and 42 with the change. At the end their strength was 58, 66 and 30 % today and 51, 0 and 13 % with the
  change. So demand for parts did not take the money for water, but where more people live, water ends sooner.

## Recommendation

- **Leave both off, and try no more numbers.** What is missing is not money but settlers who come early, and those come only when rivals and people find
  passengers worth it, and when the colony gets water.
- If this is taken up again one day, look at the water first. It hurts the passenger path today, without any of this.
- A cheaper or faster Fabricator II was not tried.

## Prices that two companies make up

By itself, with its tests and nothing else, on the branch `belt-foundry/colony-price-protection`, also from `d12d9a4`. It is off there too, and **it stays
off until Kenneth has decided about the price of it, see below.**

Today makers learn the price of a good from every trade. Two companies that sell each other the same few units at a made-up price push it up,
and then sell to the makers. That brings the two up to 852 credits when each has 1,500 to spend, and up to 1,497 when money is no limit.

`DEAF` in `core/traders.ts` leaves out trades between two companies when makers and dealers learn prices, in Colony only. Trades of a company
with anybody else count as before.

- With it all 35 cases that were tried lose money (90 to 664 credits), and a faked trade changes nothing at all.
- **Trades between two people go on as before.** Right after one, the whole match is the same to the bit with it on or off: money, goods, last price, list of
  trades, chart, and a stop order of a third person that it sets off. Only what makers and dealers believe afterwards differs.
- Makers still learn when outside buyers pay more, and still raise prices when they run out of something.
- Four rivals without people never sold to each other in 15 minutes on seeds 1 to 3, so there it changes nothing, to the cent.

**What it costs: makers no longer follow what people pay each other, also when they mean it.** Two people traded five times in five minutes, up to 8 units
each time, at the middle between the best bid and the best offer. One of them had bought up most of that good before:

| Best bid, as a multiple of the usual price | Before | After, today | After, protected |
|---|---|---|---|
| Steel | 1.68 | 2.59 | 1.68 |
| Motor | 1.35 | 1.55 | 1.35 |
| Control unit | 1.33 | 1.59 | 1.33 |

So today such trades move the market by 15 to 54 %, and protected by nothing. Anybody who wants the market to answer to people gives that up. The loophole
needs two people who work together, and it brings them about 850 credits.

- Not covered: only the last 40 trades of a company are remembered, so someone with more than 40 in five seconds could hide one. One company that
  lures makers with a dear bid of its own was not tried.

## How far to trust this

- Every company here is a script. It does not repair, and people play better and worse than it does.
- Two companies that did much the same, for neither had a Fabricator II, ended 266 to 764 credits apart (seeds 2, 4 and 5), and a small change of the
  script moved a pair by more than 1,000.
- The numbers of `plain` on seeds 1 to 3 today are from the study before, on the same live version.
- On seed 2 the first script never bought a Fabricator II: it wanted all 66 steel on offer at once, and there were never more than 41. With
  `patient=1` it saves them up. A person would do that too, but it shows that **steel for a Fabricator II is hard to get at once.**

## Run it again

```
node --import tsx tests/belt-foundry/colony/trade-roles.ts role=parts patient=1 seed=1 set=budget:400,lived:1
node --import tsx tests/belt-foundry/colony/trade-roles.ts role=plain seed=1 set=budget:400,lived:1
```

`set=budget:400` is the first experiment, with `lived:1` it is the second, and without `set=` it is the game as it is. `cutoffs` in the result has people,
treasury, sellers and orders at minutes 30, 40 and 50.
