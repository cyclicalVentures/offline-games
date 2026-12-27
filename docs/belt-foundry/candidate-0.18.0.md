# Belt Foundry 0.18.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.18.0` on the `cyclicalVentures` fork. It contains the signed 0.17.0 (`94edc28`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, with touches made by the browser, or in the game's own code without a screen.

One thing is new: **there is one market for both depots, and neutral freighters carry what you buy to the depot you choose.**

## What is new

1. **One order book.** Every offer is in it, wherever the goods lie. Up to 0.17.0 each depot had its own, and an order never met the offers at the other one.
2. **You choose where to fetch what you buy**, the nearest depot unless you tap the other one. An order takes the cheapest offers first. At the same price it takes what lies at your depot first.
3. **What lies at the other depot comes with a freighter.** The ticket says it before you order: "3 are there. A freighter brings the other 2 to Depot 1 in about 0:40."
4. A freighter takes 40 units, loads for 10 seconds and flies for 30. More goods take more freighters, one every 10 seconds. It costs nothing extra.
5. **The goods are paid for and yours at once, but nobody can use them before they arrive.** They cannot be sold, fetched or built in on the way. Their room in the depot is kept from the moment of the order.
6. Everybody sees the freighters on the map. They belong to nobody, and nothing can hit, stop or hold them. Tap one to see where it flies and what of it is yours. Nobody sees what others have on board.
7. **My orders, your account and the page of each good show what is on the way** and count down. An alert says when it is there.

- When you sell, the goods lie at one depot, as before. Who buys them and where they go is not your concern.
- Traders have the same money and the same goods as before. Only their offers are no longer split in two.
- Rivals buy by the same rules. They wait for the freighter beside the depot.
- The summary at the end counts goods on the way once, at the price that was paid.
- The way to win, protected zones, rooms, recipes and the map are as in 0.17.0.

## Matches that are already running

- `RULES_VERSION` is 27, `SCHEMA` 12 and `CONTRACT` 12. **Everybody in a match needs 0.18.0.** A phone with 0.17 is told to update when it joins.
- **Every saved match from 0.10.1 on still opens.** Once 0.18.0 has saved it, older versions cannot open it any more.
- A match from 0.16.0 to 0.17.0 has two books. They are joined when it is opened: traders take their offers back and make new ones within ten seconds. Then your orders that waited go into the one book, the oldest first. A buy that meets a cheaper offer at the other depot is filled at that lower price, and a freighter brings the goods. If the only match is your own offer, that buy is cancelled, its money is free again, and an alert tells you.
- A match from before 0.16.0 keeps its one depot. There are no freighters in it.

## What was checked

| What | Result |
|---|---|
| Type check | passes |
| Unit tests | @@UNIT@@ |
| 80 steel bought at 10 at one depot and sent to the other, match saved and loaded on the way, collected, 30 sold at 14 | earned 420, profit 120, 500 still in goods, 380 less money. On the way they are counted once and cannot be used |
| 1,500 random orders of four companies at both depots, among the traders | goods, money and kept room add up after every step |
| Saved matches from 0.10.1 to 0.15.6: open, play 3 minutes, save, open again | @@OLD@@ |
| Saved matches of 0.16.0, 0.16.1 and 0.17.0, the same, one of them with orders waiting at both depots that now meet | 23 of 23 |
| Whole matches between rivals | @@MATCHES@@ |
| Browser: buy more than one depot has, the ticket, the freighter on the map, its panel, the arrival. Chromium 844 wide, WebKit 568 wide | 2 of 2 |
| Browser: @@BROWSERLIST@@ | @@BROWSER@@ |
| 0.17.0 and 0.18.0 in one lobby, both ways round | @@MIXED@@ |

## How much rivals trade

@@TRADE@@

## Not checked

- A signed build, the update from an installed 0.17.0, and any real phone.

What else is planned is in [remaining-work.md](remaining-work.md).
