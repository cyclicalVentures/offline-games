# Smarter traders in Colony

Base: 0.22.2, `d12d9a4`. Branch: `belt-foundry/colony-smart-makers`. Not released. The code is `core/hearsay.ts`.

## The problem

Traders learn what a good is worth from trades of others. Until 0.22.2 every trade counted, up to 30% of the way to its price each time they looked. Two companies could sell each other the same four motors at three times the usual price, and then sell all they had to the traders at a price they had made up themselves.

The earlier test on `belt-foundry/colony-price-protection` left out all trades between companies. That stopped it, but the market no longer answered to real trades between players either. It stays off and is not part of this.

## What traders do now

Nobody can tell what two companies have in mind, so every pair gets the same say, honest or not.

1. A trade counts by how much of the usual stock it moves. Half of that is a full say. One big order and many small ones count the same.
2. A pair that has said all it can gets 40% of it back each minute. Other pairs have their own say.
3. Goods that come back to where they were count once, also by way of a third company.
4. No single price counts as more than a quarter above or below what the trader believes. A higher price gets there in steps.
5. It is counted when the trade happens, not read from the last 20 trades, so a flood of small trades hides nothing.

A full say moves a trader by up to 7.5%. The price still follows a trader's own stock as before. Food, water, ice, cultures and lattice go by stock alone, as before.

Orders, fills, the price list, the last price, the chart, stop orders and contracts work as they did. Players do not see who had a say.

## Results

Fake trades with goods bought from traders, 2,000 credits each (`npx tsx tests/belt-foundry/colony/economy-fakes.ts [before]`):

| | 0.22.2 | Now |
| --- | --- | --- |
| Of 35 earlier cases, how many pay | 18 | 0 |
| Best result | +925 | -71 |
| Best result over ten minutes | +1,167 | -33 |

Steel is left out: whoever buys all of it at the start and only waits for the first contract earns about 130 anyway. Fakes add 4 to that.

Honest trades: five deals of up to eight units in five minutes between the same two, and how far the traders' idea of the price goes up:

| | 0.22.2 | Now |
| --- | --- | --- |
| Steel | 47% | 13% |
| Motor | 19% | 12% |
| Control unit | 25% | 14% |
| Battery | 17% | 11% |
| Iron, where eight units are very little | 9% | 1% |

When somebody keeps selling new motors at twice the usual price, traders are 25% up after 6 minutes with one buyer and after 5 with three, and 60% up after 15 and 8 minutes. In 0.22.2 it took 2 and 5 minutes, with one buyer or three.

Twelve matched matches of 40 minutes between rivals only (nine with two companies, one with three, two with four):

- Cash per company: 120 less on average, with a standard error of 299. That is no clear difference.
- Traders together end with 1,350 more (standard error 469). They lose less to prices that ran away.
- The highest price idea of any good was 1.5 to 2.4 times the usual one before, and is 1.2 to 1.5 times now.
- The gap between bid and ask (0.20 of the usual price) and the amounts on offer (about 88 units) stay the same.
- No unit and no cent went missing. Time for one tick stays the same. One trade takes under a thousandth of a millisecond to count on this computer.

## What it does not stop

Companies that make parts themselves and also buy up all that traders have can still push the price up by passing them on dearly. For 30 motors that brings about 300 more than honest selling in 5 to 15 minutes and 600 in 30. In 0.22.2 it was 2,600 to 2,900. The other goods tried were control units, steel and power assemblies: 50 to 490 now, 830 to 2,050 before. To a trader this looks the same as a real buyer. Lowering `band` makes it smaller, and honest trades count less by the same measure.

Three companies that pass goods around for ten minutes gain up to about 30 credits with goods bought from traders.

A company that has bought from a trader has also used its say with that trader. Other traders hear it like any other pair.

## Saves and versions

Only colony matches that begin with this version have it. Races and older colony matches play on as they did: both were the same to the bit as 0.22.2 over 10 minutes, with two and four rivals. `RULES_VERSION` is not raised here. Whoever joins this has to raise it, or 0.22.2 would open a new match and play it on differently.

## Not checked

The Colony screen test passes in Chromium on three screen sizes, with the market open and through to the end of the clock. It places no orders. Orders were tested the way the host takes them from a player's phone, with the match closed and opened in between. Nobody has traded by tapping, on a real phone or against other people. All whole matches were played by rivals.

`vite build` bundles everything and then stops with "Release bytes changed", because the release lock is still that of 0.22.2.
