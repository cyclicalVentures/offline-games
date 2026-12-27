# Belt Foundry 0.19.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.19.0` on the `cyclicalVentures` fork. It contains the signed 0.18.0 (`282d38c`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, with touches made by the browser, or in the game's own code without a screen.

One thing is new: **factories and traders that belong to nobody work beside the depots, with limited money and goods, and rivals trade with them.**

## What is new

1. **Factory ships are parked beside the depots**: one in a match alone, two with two companies, three with three or more. They are real ships with the same rooms, bots, recipes and times as yours. Nobody can attack them, and they never build a warp drive.
2. **They have no bonus and no penalty.** They are slower than a good factory of yours only because their rooms are badly placed: long corridors, the machines far from the storage room, the reactor at the wrong end.
3. **They begin with 900 to 1,200 credits and a few goods, and get nothing for free.** They buy what they need in the same market as you, their bots carry it aboard, they make something of it and sell it.
4. **They make what pays best.** When polymer is dear or iron runs out they change over. That takes a Fabricator II 10 seconds and a Fabricator III 30, as it does yours.
5. **Tap a factory ship** to see what it makes now, what it needs and what buyers pay for that. That is what you can sell well.
6. **Four traders with their own ways.** Two dealers always buy and sell, one of them ore, the other parts. One speculator goes by what a good costs to make, the other buys what a contract will want.
7. **Rivals trade when it saves them work.** They used to keep their 600 credits for the whole match. Now they buy finished goods, not only ore, and sell what they do not need yet when somebody pays well, contracts too. They sell early only at one and a half times the usual price or more.
8. **At the end, the Trade page also shows what each factory and trader bought, sold and earned**, cash and goods apart.

- The dealers begin with more ore (180 to 220 instead of 90 of most kinds) and fewer of the simple finished goods. Before that, the factories bought all the ore in ten minutes and then stood still.
- The way to win, protected zones, rooms, recipes, contracts and the map are as in 0.18.0.

## Matches that are already running

- `RULES_VERSION` is 28, `SCHEMA` 13 and `CONTRACT` 13. **Everybody in a match needs 0.19.0.** A phone with 0.18 is told to update when it joins.
- **Every saved match from 0.10.1 on still opens.** Once 0.19.0 has saved it, older versions cannot open it any more.
- A match that is already running gets no factories, and its traders go on as they were. Rivals in it trade the new way, but for those that began with 0.15.0 or before.

## What was checked

| What | Result |
|---|---|
| Type check | passes |
| Unit tests, all games in this project | @@UNIT@@ |
| The same ship and goods, once as a factory of nobody and once as a player's, for each of the three and for a short layout | the same goods made and brought to the depot to the last unit. The short layout brings over 10 percent more, whoever owns it |
| Half an hour in which no company buys or sells | every factory still works and trades in the last ten minutes. Every change of recipe takes the time it takes a player |
| Whole matches between rivals | 24, from the same starts as for 0.18.0: all 24 have a winner within 75 minutes (0.18.0: 20 of 24). Goods and money add up, looked at every minute |
| Three matches of rivals, closed and opened again in the middle of fights, trades and flights | @@RIVALS@@ |
| Saved matches from 0.10.1 to 0.15.6: open, play 3 minutes, save, open again | @@OLD@@ |
| Saved matches of 0.16.0 to 0.18.0, the same, one of them with goods on a freighter and orders waiting | @@NEWER@@ |
| 0.18.0 and 0.19.0 in one lobby, both ways round | @@MIXED@@ |
| Browser: tap every factory, its panel, and it is no target while choosing what to attack | @@FACTORY@@ |
| Browser: @@BROWSERLIST@@ | @@BROWSER@@ |

## What the factories and traders earn

After 40 minutes, in credits, goods counted at their usual price. Three starts, each once with rivals and once with nobody in it who trades:

| | With rivals | Nobody else trades |
|---|---|---|
| Harrow Smelters | +1,330, +1,577, +3,625 | +1,326, +1,439, +3,196 |
| Lowell Components | +971, +709, +889 | +997, +1,020, +1,320 |
| Vesper Power Works, only with four companies | +170 | +339 |
| Orrin Ore & Supply | +1,787, +2,036, +1,778 | +1,834, +1,781, +1,933 |
| Tallow Parts Exchange | +527, +427, +244 | +540, +406, -74 |
| Pike & Daughters | +79, +49, -352 | +61, +144, -251 |
| Halden Futures | +780, +713, -101 | +779, +1,013, +248 |

- Traders can lose money, and some do.
- **@@CARBON@@**

## Trade and length of a match

The same 24 starts, 16 with two rivals and 8 with four, no people in them:

| | 0.18.0 | 0.19.0 |
|---|---|---|
| Have a winner within 75 minutes | 20 of 24 | 24 of 24 |
| Length in the middle, of those with a winner | 53.2 min | 55.3 min |
| Shortest and longest | 48.6 to 71.0 | 49.9 to 70.6 |

- **The length in the middle did not get better.** What got better is that no match drags on without a winner.
- A company bought 47 units on average with two in a match and 36 with four, and at most 107. 8 of 64 companies bought nothing.
- A company sold 28 units on average with two and 48 with four, and at most 279. 20 of 64 sold nothing. The best earned 2,624 credits by it.
- Freighters carried 875 to 1,214 units in a match, up to 8 of them at once. Most of that is for the factories.
- No company traded with another company in any of them.

## Not checked, and known

- A signed build, the update from an installed 0.18.0, and any real phone.
- Companies still do not trade with each other on purpose. They trade with the same factories and dealers.
- Matches still take longer than the 30 to 45 minutes that are wanted. That is the next version.

What else is planned is in [remaining-work.md](remaining-work.md).
