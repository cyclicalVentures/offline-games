# Colony mode: does making parts pay?

A study on the separate branch `belt-foundry/colony-trade-balance`, from source `013d3a8`. It is not part of any release and nothing waits
for it.

## Outcome

- **A Fabricator II does not pay for itself in 50 minutes, not today and not with the one change that was tried.** In 14 matches where a
  company bought one, 10 on `013d3a8` and 4 on the live version, half of them with that change, it always ended behind its twin that went on with two Fabricators I.
- `MARKET.follows` in `core/colony/market.ts` lets makers pass on what ingredients cost. It gives a batch of parts a profit about twice as
  often, but nobody was shown to end richer by it. **It is in the code and off (0).** With it off a colony match goes on exactly as in `013d3a8`.
- One mistake in the match report is mended for Colony: material that came back from a planned room that was given up was not counted. No
  unit and no cent was ever wrong. A warp race has the same gap and keeps it, so that its states stay the same to the bit.
- Four other changes were tried and are not in it, see below. Two of them looked good until somebody asked where the money came from.

## How it was measured

`tests/belt-foundry/colony/trade-roles.ts` plays one company that earns its money in one way only, against three of the game's own rivals. It
begins with the usual ship, cargo and 600 credits and gets nothing else. It buys every part of every room, its bots carry everything, and all
trades are real orders. Each match is 50 minutes long, on seeds 1 to 6, the same ones with and without a change. After every minute
`problems`, `tallyProblems` and the sum of all money are checked. None was ever wrong, and there are always 75,800 credits in all.

- **Cash at the end** decides a match, so it is what counts here. Goods and rooms are not money.
- **A new ship after a loss brings cargo** that sells for 1,200 to 1,800 credits. That is an old rule. It is taken off under "own work".
- The range behind ± is 95 % for the mean of the pairs. Where it is wider than the difference, the difference may be chance.
- `parts` buys a Fabricator II as soon as it can, and `plain` is the same company that never does. An older role, `works`, hardly ever bought
  one and only looked like a parts factory.

## What each way of earning brings

Mean cash after 50 minutes, seeds 1 to 6, rules of `013d3a8`:

| Company | As it is | With `follows` 1 | Difference | Better on |
|---|---|---|---|---|
| Does nothing after its first sale | 1,841 | 1,838 | -3 ± 2 | 0 of 5 |
| Freight to the colony | 1,684 | 1,900 | +216 ± 492 | 4 of 6 |
| Two Fabricators I and a Fabricator II (`parts`) | 2,628 | 2,886 | +258 ± 1,060 | 3 of 6 |
| Fabricators I, more and more of them (`smelter`) | 2,798 | 3,052 | +254 ± 450 | 5 of 6 |
| Two Fabricators I (`plain`) | 3,944 | 4,321 | +377 ± 1,183 | 3 of 6 |
| Passengers, four at a time | 3,789 | 4,137 | +348 ± 287 | 6 of 6 |
| Digs and refines, own work | 4,360 | 3,451 | -909 ± 2,665 | 1 of 6 |
| Digs, own work | 5,161 | 4,361 | -800 ± 2,171 | 2 of 6 |

- Only the passengers are better by more than chance, and why prices of parts should do that is not known.
- **The two that dig say nothing about prices.** Pirates decide them: on seed 1 a ship lost its holds, reactor and thruster at minute 15 and
  lay there for 35 minutes, because the script does not repair. So nobody can say either that the change does miners no harm.
- Four live rivals among themselves: together the four end with 12,668 credits as it is and 13,539 with the change, seeds 1 to 6. From seed to
  seed that goes from 7,400 to 16,800, so it is no difference.

## Why parts do not pay

1. **A Fabricator II costs five times as much as a Fabricator I and adds no more in a minute.** At usual prices it adds 59 to 93 credits a minute
   and a Fabricator I 52 to 104. What it needs costs 1,182 credits at usual prices, and with a storage room 1,250 to 2,120 were paid in the matches.
2. **Prices of parts stay where they are.** Makers learn only from trades in the same good. Steel, wire and polymer rise to 1.5 to 2.9
   times the usual price, parts stay at 0.6 to 1.2. So the best recipe made a profit at 17 of 54 moments. With `follows` 1 it is 33 of 54.
3. **Few want them.** Makers bid for 10 to 14 units of each part, and a Fabricator II makes 17 to 24 a minute. Five batches at once made a profit at
   4 of 54 moments, and with the change at 5. Only outside contracts, rooms and the growing colony ever use parts up.
4. **Neutral factories** go a step below every other offer, down to the best bid. They reckon with what they pay themselves, so they do
   not sell below cost on purpose.

## What else was tried

| Change | What spoke for it | Why not |
|---|---|---|
| Makers want 30 more of each part, with `follows` 1 | The company called `works` ended with 4,117 and not 2,573 | Tallow Parts Exchange had spent its money by minute 15. Its bids for parts fell from 2,800 credits to 0 to 300, and after that parts lost more than before. The miner's own work brought 2,910 ± 1,613 less. Both seen with 12 settlers as well, but those alone leave Tallow its money |
| Makers value parts 25 or 50 % higher | Direct | Tallow had 320 to 800 credits left on seed 1, the same as above |
| 12 settlers from the start (`OPENING.people`) | A freighter ended with 2,981 and not 1,515, for real food and water | They go hungry by minute 20 when nobody brings water. By minute 25 the fare is 37 credits and not 385. In matches together with the first change fares fell from 2,450 to 640 credits |
| Contracts twice as often | More parts leave the belt | By itself it made parts pay no more often (6 of 18 moments). Too little was played to say more |

## Can the exchange be cheated?

Real orders, with all the money one could want. Buying up a part and selling it back always loses, for one company, also when it buys up the
ingredients first: 90 to 660 credits.

**Two companies that sell to each other at made-up prices can take money out of the makers, and they can do that today.** Makers learn from
those trades. With 1,500 credits more than at the start for each of the two, the best way took 852 credits, and 867 with `follows` 1. So the change neither
opens nor closes that. A cure would be that makers learn only from trades with somebody who is not a company. That is not made or tested.

## On the live version: on paper, ready, and paid

The same companies on 0.22.2 (`d12d9a4`, with depots of 2,000 units and rivals of that version) joined with this branch in a copy that was not
pushed. With `follows` 0 both modes play there bit for bit like 0.22.2. Seeds 1 to 3. Read just before minutes 30, 40 and 50 of one 50-minute match:

- **Paid** is cash from trades that were settled.
- **Ready** is what the goods at the exchange would bring at that moment at the bids of others, best price first.
- **On paper** is the same for all goods, also those aboard, in machines and on freighters. These cannot be sold yet.

With 100 steel, 30 of them ready, and bids for 20 at 8 and 40 at 5, that is 360 on paper with 40 that nobody wants, and 210 ready.

| Company, mean of 3 | Paid at 30 | + ready | on paper | Paid at 40 | + ready | on paper | Paid at 50 | Orders a minute |
|---|---|---|---|---|---|---|---|---|
| Two Fabricators I (`plain`) | 4,048 | 174 | 176 | 4,305 | 200 | 223 | 4,612 | 13 |
| With a Fabricator II (`parts`) | 2,837 | 109 | 262 | 3,028 | 136 | 195 | 3,131 | 11 |
| `plain`, `follows` 1 | 4,436 | 41 | 69 | 4,535 | 64 | 75 | 4,590 | 12 |
| `parts`, `follows` 1 | 2,462 | 360 | 495 | 2,963 | 106 | 183 | 3,129 | 12 |
| Digs and sells ore | 5,438 | 86 | 848 | 6,902 | 120 | 120 | 7,551 | 3 |
| Passengers, four at a time | 2,892 | 0 | 80 | 2,804 | 10 | 1,108 | 3,909 | 1 |

- **Parts do not fail on the way to the exchange. They fail because nobody bids.** What is still aboard at the end is worth 0 to 80 credits. On seed 1 a
  company made 68 truss, and from minute 30 to the end 54 lay ready without a single bid. At the usual price that is 1,460 credits, at the exchange 0.
- **On two of three seeds a Fabricator II was bought**, with `follows` 0 and with 1. Those companies were 1,301 to 3,546 credits behind their twin at the end, and
  were not ahead for good at any minute. On seed 2 no company could afford one, and it still ended 1,684 ahead with 0 and 702 behind with 1. That is how
  much chance alone does.
- **The end of the match matters most for the passenger ship.** At minute 40 it had goods for 1,108 credits aboard, on the way home from the colony, and all but
  10 credits' worth could not be sold. The first fare came in at minute 15. It carried 10 to 12 people in each match.
- It is also by far the calmest: one order a minute, against 9 to 16 for a factory. These are the orders of a script, so only compare them with each other.
- The digger's 7,551 is 4,416 of its own work. The rest is cargo of eight new ships. On seed 2 it earned nothing after minute 10.
- The script knew that the match has 50 minutes. In one of 30 or 40 it would have sold out in time and timed its trips to that, so those two columns are
  what a sudden end would find, and not results of shorter matches. Rivals can also take a bid while a ship unloads. That was not measured apart.

## What would make a Fabricator II worth it

This is a proposal and was not played. It has to win back what it costs and get rid of what it makes:

1. **Make it cheaper or faster in Colony.** In the 10 matches on `013d3a8` it cost about 1,850 credits and
   won back 130 to 290 of them. So half the price alone would not do. That is in the room catalogue and the recipes, which Warp shares, so it needs a decision.
2. **Give parts an end use that lasts**, paid from money that lies idle: outside buyers still have 3,900 to 4,900 of their 9,000 credits at minute 40, and the
   colony has 46,000 to 50,000 of its 50,000. More bids by makers are not that. They pay once.
3. Then switch `follows` on and play `parts` against `plain` again. It is worth it when `parts` ends ahead on at least five of six seeds.

## Not known

- How people play. A script gives orders like a machine and never changes its trade, and rivals do not react to it.
- What a Fabricator II is worth to a company that needs the parts for its own rooms, or that sells to other people at a price they agree on.
- Whether parts pay off in a longer match. There are 50 minutes at most here.
- All of it was played without a phone and without a screen.

## Play it again

```
node --import tsx tests/belt-foundry/colony/trade-roles.ts role=parts seed=1 minutes=50 set=follows:1
```

`KNOBS` in `trade-knobs.ts` lists what `set=` can change. "Makers want more" is only in commit `8dba245`, and higher values for parts were never in the branch.
