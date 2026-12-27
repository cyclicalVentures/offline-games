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
| Three matches of rivals, closed and opened again in the middle of fights, trades and flights, one with shots in the air | end exactly like the same matches without a break |
| Two matches that began with the rivals of 0.15.0 | end exactly as recorded |
| Unit tests, all games in this project | 1,251 pass, none fail, and the 5 with the saved matches of rivals above. 48 are skipped, as in 0.17.0 |
| 80 steel bought at 10 at one depot and sent to the other, match saved and loaded on the way, collected, 30 sold at 14 | earned 420, profit 120, 500 still in goods, 380 less money. On the way they are counted once and cannot be used |
| 1,500 random orders of four companies at both depots, among the traders | goods, money and kept room add up after every step |
| Saved matches from 0.10.1 to 0.15.6: open, play 3 minutes, save, open again | 72 of 72 |
| Saved matches of 0.16.0, 0.16.1 and 0.17.0, the same, one of them with orders waiting at both depots that now meet | 23 of 23 |
| Whole matches between rivals | goods, money and kept room add up at the end of all 18 that were checked for it. 24 starts were played under both 0.17.0 and 0.18.0, see below |
| Browser: buy more than one depot has, the ticket, the freighter on the map, its panel, the arrival. Chromium 844 wide, WebKit 568 wide | 2 of 2 |
| Browser: resources, first match, logistics, a practice match with orders, material shortage, contract, the list of what it takes to win, phone screens, trade and the end of a match over Wi-Fi, a fight between two phones, reloads around an order, both depots (Chromium and WebKit), closing and reopening every browser with one phone (both) and with four | all pass. Six of the scripts had to learn to wait for the freighter. The resume check bought at depot 1 while its ship flew to depot 2, and it fails on 0.17.0 in the same way. The game was right in all of them |
| 0.17.0 and 0.18.0 in one lobby, both ways round | refused with a clear text both ways |

## How much rivals trade

Little, as before. This version opens the market for people, it does not yet make rivals use it.

| Whole matches | 0.18.0, 18 matches |
|---|---|
| Bought by a company in a match | 64 units on average with two companies, 39 with four, 151 at most. 13 of 52 companies bought nothing |
| Bought by one company from another | 0 |
| Carried by freighters in a match | 22 to 109 units, up to 4 freighters at once |

## Length of a match

| Same 24 starts, 75 minutes at most | 0.17.0 | 0.18.0 |
|---|---|---|
| No winner after 75 minutes | 1 | 4 |
| The others | 47 to 68 minutes, half of them under 52.5 | 49 to 71 minutes, half of them under 53.2 |

- 4 against 1 can be chance. Two of the four and the one of 0.17.0 were played on: each ends with a winner, after 77 to 80 minutes. The other two were not played on.
- Such matches get long when a raid shortly before the end shoots away the storage rooms and fabricators of the leader. That also happens in the published version.
- The wish is 30 to 45 minutes. **Neither version reaches it.** That belongs to the balance version.

## Not checked

- A signed build, the update from an installed 0.17.0, and any real phone.

What else is planned is in [remaining-work.md](remaining-work.md).
